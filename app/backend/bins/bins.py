"""Bin locations: list nearest first (with open problems), add and edit. Bins come from OpenStreetMap, staff, or visitors."""
import time

from ..core.config import ApiError, load_config, now
from ..core.db import db
from ..core.geo import clean_point, distance_m

# Reports of these kinds mean "don't send people here right now": such bins are ranked after working ones.
BLOCKING = ("full", "broken", "missing")


def clean_types(cfg, types):
    if isinstance(types, str):
        types = [t for t in types.split(",") if t]
    if not isinstance(types, list) or not types or any(t not in cfg["bins"] for t in types):
        raise ApiError(400, "types must be a non-empty list of: " + ", ".join(cfg["bins"]))
    return ",".join(t for t in cfg["bins"] if t in types)   # config order, no duplicates


def row_out(r, open_issues=None):
    d = dict(r)
    d["types"] = d["types"].split(",")
    d["active"] = bool(d["active"])
    if open_issues is not None:
        d["open_issues"] = open_issues
        d["blocked"] = any(i in BLOCKING for i in open_issues)
    return d


def open_issues_by_bin(c):
    out = {}
    for r in c.execute("SELECT bin_id, type FROM reports WHERE bin_id IS NOT NULL AND status!='resolved'"):
        out.setdefault(r["bin_id"], [])
        if r["type"] not in out[r["bin_id"]]:
            out[r["bin_id"]].append(r["type"])
    return out


def list_bins(qs):
    """GET /api/bins?lat=&lng=&type=recycle&limit=20. With lat/lng: nearest first, bins with an open
    full/broken/missing report after the others, and distance_m on each."""
    cfg = load_config()
    lat, lng = clean_point(qs.get("lat", [None])[0], qs.get("lng", [None])[0])
    typ = qs.get("type", [""])[0]
    if typ and typ not in cfg["bins"]:
        raise ApiError(400, "unknown bin type")
    limit = max(1, min(int(qs.get("limit", ["50"])[0]), 500))
    with_inactive = qs.get("all", ["0"])[0] == "1"
    with db() as c:
        rows = c.execute("SELECT * FROM bins" + ("" if with_inactive else " WHERE active=1") + " ORDER BY id").fetchall()
        issues = open_issues_by_bin(c)
    out = [row_out(r, issues.get(r["id"], [])) for r in rows]
    if typ:
        out = [b for b in out if typ in b["types"]]
    if lat is not None:
        for b in out:
            b["distance_m"] = round(distance_m(lat, lng, b["lat"], b["lng"]))
        out.sort(key=lambda b: (b["blocked"], b["distance_m"]))
    return out[:limit]


def create_bin(body):
    cfg = load_config()
    lat, lng = clean_point(body.get("lat"), body.get("lng"), required=True)
    name = str(body.get("name") or "").strip()[:80] or "Bin"
    types = clean_types(cfg, body.get("types"))
    note = str(body.get("note") or "").strip()[:200] or None
    with db() as c:
        cur = c.execute("INSERT INTO bins(name,lat,lng,types,source,note,active,created,updated) VALUES(?,?,?,?,?,?,1,?,?)",
                        (name, lat, lng, types, "staff", note, now(), now()))
        r = c.execute("SELECT * FROM bins WHERE id=?", (cur.lastrowid,)).fetchone()
    return row_out(r, [])


def update_bin(bid, body):
    cfg = load_config()
    upd = {}
    if "name" in body:
        upd["name"] = str(body["name"]).strip()[:80] or "Bin"
    if "types" in body:
        upd["types"] = clean_types(cfg, body["types"])
    if "lat" in body or "lng" in body:
        upd["lat"], upd["lng"] = clean_point(body.get("lat"), body.get("lng"), required=True)
    if "active" in body:
        upd["active"] = 1 if body["active"] else 0
    if "note" in body:
        upd["note"] = str(body["note"] or "").strip()[:200] or None
    if not upd:
        raise ApiError(400, "nothing to change")
    upd["updated"] = now()
    with db() as c:
        if not c.execute("SELECT 1 FROM bins WHERE id=?", (bid,)).fetchone():
            raise ApiError(404, "bin not found")
        c.execute("UPDATE bins SET " + ",".join(f"{k}=?" for k in upd) + " WHERE id=?", (*upd.values(), bid))
        r = c.execute("SELECT * FROM bins WHERE id=?", (bid,)).fetchone()
        issues = open_issues_by_bin(c).get(bid, [])
    return row_out(r, issues)


_suggest_log = {}   # ip -> times (time.time()) of recent bin suggestions, in memory like the sign-in attempts in staff/auth.py
HOUR = 3600
OUTSIDE = "outside Chiang Mai"


def suggest_bin(ip, body):
    """POST /api/bins/suggest (public): a visitor adds a bin they found. Saved as source 'user', active at once.
    Checks, in order: inside the Chiang Mai box, valid types, no active bin within duplicate_radius_m (409 with that bin),
    and at most max_suggestions_per_hour per IP address."""
    cfg = load_config()
    lim = cfg["user_bins"]
    lat, lng = clean_point(body.get("lat"), body.get("lng"), required=True)
    south, west, north, east = cfg["osm_import_bbox"]
    if not (south <= lat <= north and west <= lng <= east):
        raise ApiError(400, OUTSIDE)
    types = clean_types(cfg, body.get("types"))
    name = str(body.get("name") or "").strip()[:80] or "Bin added by a user"
    with db() as c:
        for r in c.execute("SELECT * FROM bins WHERE active=1"):
            if distance_m(lat, lng, r["lat"], r["lng"]) <= lim["duplicate_radius_m"]:
                raise ApiError(409, "a bin is already here", bin=row_out(r, open_issues_by_bin(c).get(r["id"], [])))
        recent = [t for t in _suggest_log.get(ip, []) if t > time.time() - HOUR]
        _suggest_log[ip] = recent
        if len(recent) >= lim["max_suggestions_per_hour"]:
            raise ApiError(429, "too many bins added, try again later")
        cur = c.execute("INSERT INTO bins(name,lat,lng,types,source,note,active,created,updated) VALUES(?,?,?,?,?,NULL,1,?,?)",
                        (name, lat, lng, types, "user", now(), now()))
        r = c.execute("SELECT * FROM bins WHERE id=?", (cur.lastrowid,)).fetchone()
    recent.append(time.time())
    return row_out(r, [])

