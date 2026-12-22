"""Problem reports about bins: create (with an optional photo), list, change status, serve the photo."""
import base64

from ..core.config import ApiError, now
from ..core.db import db
from ..dashboard.districts import district_for
from ..core.geo import clean_point
from .photo_store import photos

REPORT_TYPES = ("full", "broken", "missing", "dirty", "wrong_type", "other")
STATUSES = ("open", "in_progress", "resolved")
MAX_PHOTO_BYTES = 2_000_000


def save_photo(rid, data_url):
    prefix = "data:image/jpeg;base64,"
    if not isinstance(data_url, str) or not data_url.startswith(prefix):
        raise ApiError(400, "photo must be a JPEG data URL")
    try:
        raw = base64.b64decode(data_url[len(prefix):], validate=True)
    except ValueError:
        raise ApiError(400, "bad photo data")
    if len(raw) > MAX_PHOTO_BYTES or raw[:3] != b"\xff\xd8\xff":
        raise ApiError(400, "photo too large or not a JPEG")
    name = f"{rid}.jpg"
    photos.put(name, raw)          # local folder, or the S3 bucket (see photo_store.py)
    return name


def create_report(body, simulated=False, ts=None):
    typ = body.get("type")
    if typ not in REPORT_TYPES:
        raise ApiError(400, "type must be one of: " + ", ".join(REPORT_TYPES))
    lat, lng = clean_point(body.get("lat"), body.get("lng"))
    acc = body.get("accuracy_m")
    acc = round(float(acc)) if isinstance(acc, (int, float)) and not isinstance(acc, bool) and 0 <= acc < 100_000 else None
    note = str(body.get("note") or "").strip()[:500] or None
    bin_id = body.get("bin_id")
    with db() as c:
        where = (lat, lng)     # the point whose district the report counts under
        if bin_id is not None:
            b = c.execute("SELECT lat,lng FROM bins WHERE id=?", (bin_id,)).fetchone() if isinstance(bin_id, int) else None
            if not b:
                raise ApiError(400, "unknown bin")
            where = (b["lat"], b["lng"])
        elif lat is None:
            raise ApiError(400, "pick a bin or share your location")
        c.execute("BEGIN IMMEDIATE")
        cur = c.execute("INSERT INTO reports(ts,bin_id,type,note,lat,lng,accuracy_m,status,updated,district,simulated)"
                        " VALUES(?,?,?,?,?,?,?,'open',?,?,?)",
                        (ts or now(), bin_id, typ, note, lat, lng, acc, ts or now(), district_for(*where), 1 if simulated else 0))
        rid = cur.lastrowid
        if body.get("photo"):
            c.execute("UPDATE reports SET photo=? WHERE id=?", (save_photo(rid, body["photo"]), rid))
    return get_report(rid)


def _row(r):
    d = dict(r)
    d["has_photo"] = bool(d.pop("photo"))
    return d


def get_report(rid):
    with db() as c:
        r = c.execute("SELECT r.*, b.name bin_name FROM reports r LEFT JOIN bins b ON b.id=r.bin_id WHERE r.id=?", (rid,)).fetchone()
    if not r:
        raise ApiError(404, "report not found")
    return _row(r)


def list_reports(qs):
    """GET /api/reports?status=open&ids=1,2,3&limit=100"""
    where, args = [], []
    st = qs.get("status", [""])[0]
    if st:
        if st not in STATUSES:
            raise ApiError(400, "bad status")
        where.append("r.status=?"); args.append(st)
    ids = qs.get("ids", [""])[0]
    if ids:
        try:
            idl = [int(x) for x in ids.split(",")][:50]
        except ValueError:
            raise ApiError(400, "bad ids")
        where.append(f"r.id IN ({','.join('?' * len(idl))})"); args += idl
    limit = max(1, min(int(qs.get("limit", ["100"])[0]), 500))
    sql = ("SELECT r.*, b.name bin_name FROM reports r LEFT JOIN bins b ON b.id=r.bin_id"
           + (" WHERE " + " AND ".join(where) if where else "") + " ORDER BY r.id DESC LIMIT ?")
    with db() as c:
        return [_row(r) for r in c.execute(sql, (*args, limit))]


def set_status(rid, body):
    st = body.get("status")
    if st not in STATUSES:
        raise ApiError(400, "status must be one of: " + ", ".join(STATUSES))
    with db() as c:
        n = c.execute("UPDATE reports SET status=?, updated=? WHERE id=?", (st, now(), rid)).rowcount
    if not n:
        raise ApiError(404, "report not found")
    return get_report(rid)


def read_photo(rid):
    """The JPEG bytes of a report's photo. Raises ApiError(404) if there is none."""
    with db() as c:
        r = c.execute("SELECT photo FROM reports WHERE id=?", (rid,)).fetchone()
    if not r or not r["photo"]:
        raise ApiError(404, "no photo")
    try:
        return photos.get(r["photo"])
    except OSError:
        raise ApiError(404, "no photo")
