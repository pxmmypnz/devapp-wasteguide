"""Scans: create, list and staff review."""
from ..core.config import ApiError, load_config, now
from ..core.geo import OTHER_AREA, area_for, clean_point
from ..core.db import db
from ..dashboard.districts import district_for
from .examples import add_example
from .rules import clean_embedding, clean_thumb, item_bin, needs_review, purge_photos
from ..settings.settings import get_settings
from ..wallet.visits import open_visit
from ..waste_types.types import list_waste_types, merge_waste_types


def create_scan(body, simulated=False, ts=None, point=None):
    cfg = merge_waste_types(load_config())
    item = body.get("item")
    source = body.get("source", "camera")
    if source not in ("camera", "photo", "manual", "app"):
        raise ApiError(400, "bad source")
    manual = body.get("manual") is True
    if manual and source != "app":
        raise ApiError(400, "manual selections must come from the mobile app")
    if manual and any(body.get(field) is not None for field in ("confidence", "thumb", "embedding")):
        raise ApiError(400, "manual selections do not accept classifier data or photos")
    if manual and not any(x["key"] == item for x in list_waste_types()):
        raise ApiError(400, "choose an active waste type")
    bin_ = item_bin(cfg, item, body.get("bin"))
    app = source == "app"   # v2 mobile app: no station, no visit or points; the area comes from where the photo was taken
    lat, lng = clean_point(body.get("lat"), body.get("lng")) if app else (None, None)
    district = district_for(lat, lng) if app else None
    location = area_for(cfg, lat, lng) if app else body.get("location") or get_settings()["location"]
    if location not in cfg["locations"] and not (app and location == OTHER_AREA):
        raise ApiError(400, "unknown location")
    conf = body.get("confidence")
    if conf is not None:
        conf = max(0.0, min(1.0, float(conf)))
    label = str(body.get("label") or "")[:120] or None
    thumb = clean_thumb(body.get("thumb")) if needs_review(cfg, conf) else None   # confident scans keep no photo
    ms = body.get("scan_ms")
    ms = int(ms) if isinstance(ms, (int, float)) and not isinstance(ms, bool) and 0 <= ms <= 600_000 else None
    ts = ts or now()
    pts = 0 if app else int(cfg["points_per_scan"])
    with db() as c:
        c.execute("BEGIN IMMEDIATE")
        visit = None
        if not simulated and not app:  # sample data and app scans have no visits
            visit = open_visit(c, cfg, body.get("visit"), location, ts)
            if visit["items"] >= int(cfg.get("max_point_items_per_visit", 5)):
                pts = 0  # cap per visit, so re-waving items does not farm points
        cur = c.execute(
            "INSERT INTO scans(ts,location,item,label,bin,confidence,source,points,simulated,thumb,embedding,scan_ms,visit_id,lat,lng,district,reviewed)"
            " VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (ts, location, item, label, bin_, conf, source, pts, 1 if simulated else 0,
             thumb, clean_embedding(body.get("embedding")), ms if source == "camera" else None, visit and visit["id"], lat, lng, district, 1 if manual else 0),
        )
        sid = cur.lastrowid
        if visit:
            c.execute("UPDATE visits SET items=items+1, points=points+?, last=? WHERE id=?", (pts, ts, visit["id"]))
        purge_photos(c, cfg)
    out = {"id": sid, "bin": bin_, "points": pts, "location": location}
    if visit:
        out["visit"] = {"token": visit["token"], "items": visit["items"] + 1, "points": visit["points"] + pts}
    return out


def review_scan(sid, body, confirm=False):
    """Staff review: confirm the AI was right, or correct the item. Optionally teach the model."""
    cfg = merge_waste_types(load_config())
    with db() as c:
        s = c.execute("SELECT id,item,bin,thumb,embedding FROM scans WHERE id=?", (sid,)).fetchone()
        if not s:
            raise ApiError(404, "scan not found")
        if confirm:
            item, b = s["item"], s["bin"]
            c.execute("UPDATE scans SET reviewed=1, thumb=NULL WHERE id=?", (sid,))
        else:
            item = body.get("item")
            label = None
            if item == "other":   # staff typed what it is: free-text name plus the bin it goes in
                label = str(body.get("label") or "").strip()[:60]
                b = body.get("bin")
                if not label:
                    raise ApiError(400, "type what the item is")
                if b not in cfg["bins"]:
                    raise ApiError(400, "pick the bin for this item")
                if body.get("teach"):
                    raise ApiError(400, "custom items can be saved but not taught yet")
            else:
                b = item_bin(cfg, item, body.get("bin"))
            c.execute("UPDATE scans SET corrected_item=?, corrected_label=?, corrected_bin=?, reviewed=1, thumb=NULL WHERE id=?", (item, label, b, sid))
        ex = None
        if body.get("teach"):
            if not s["embedding"]:
                raise ApiError(409, "this scan has no image data to learn from")
            if item == "unknown":
                raise ApiError(400, "pick what the item is before teaching")
            ex = add_example(c, item, s["embedding"], s["thumb"], sid)
    return {"ok": True, "item": item, "bin": b, "example_id": ex}


def list_scans(qs):
    cfg = load_config()
    flt = qs.get("filter", ["all"])[0]
    limit = min(int(qs.get("limit", ["50"])[0]), 200)
    full = qs.get("full", ["0"])[0] == "1"
    where = {
        "review": f"simulated=0 AND reviewed=0 AND (confidence IS NULL OR confidence < {float(cfg['review_below'])})",
        "corrected": "corrected_item IS NOT NULL OR corrected_bin IS NOT NULL",
        "all": "1=1",
    }.get(flt)
    if where is None:
        raise ApiError(400, "bad filter")
    cols = "id,ts,location,item,label,bin,corrected_item,corrected_label,corrected_bin,confidence,source,simulated,reviewed," \
           "claimed_at IS NOT NULL AS claimed, embedding IS NOT NULL AS learnable" + (",thumb" if full else "")
    with db() as c:
        rows = c.execute(f"SELECT {cols} FROM scans WHERE {where} ORDER BY id DESC LIMIT ?", (limit,)).fetchall()
    return [dict(r) for r in rows]


def needs_review_count(c, cfg):
    return c.execute(f"SELECT COUNT(*) n FROM scans WHERE simulated=0 AND reviewed=0 AND (confidence IS NULL OR confidence < ?)",
                     (float(cfg["review_below"]),)).fetchone()["n"]
