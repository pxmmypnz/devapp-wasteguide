"""District lookup: which Chiang Mai district (amphoe) is a point in? Uses app/districts.geojson (OpenStreetMap, ODbL).
Everything still works when the file is missing: lookups just return None."""
import json
import os

from ..core.config import ROOT

PATH = os.environ.get("RS_DISTRICTS") or os.path.join(ROOT, "districts.geojson")   # RS_DISTRICTS: another file (tests)
_cache = {"mtime": None, "data": None}


def load():
    """The parsed GeoJSON, cached (reloaded if the file changes), or None when there is no file."""
    try:
        m = os.path.getmtime(PATH)
    except OSError:
        _cache.update(mtime=None, data=None)
        return None
    if _cache["mtime"] != m:
        try:
            with open(PATH, encoding="utf-8") as f:
                gj = json.load(f)
        except (OSError, ValueError):
            _cache.update(mtime=m, data=None)
            return None
        shapes = []
        for ft in gj.get("features", []):
            g, p = ft.get("geometry") or {}, ft.get("properties") or {}
            polys = [g["coordinates"]] if g.get("type") == "Polygon" else g.get("coordinates", []) if g.get("type") == "MultiPolygon" else []
            xs = [pt[0] for poly in polys for ring in poly[:1] for pt in ring]
            ys = [pt[1] for poly in polys for ring in poly[:1] for pt in ring]
            if xs:
                shapes.append({"name": p.get("name_en") or p.get("name_th") or "", "name_th": p.get("name_th") or "",
                               "polys": polys, "bbox": (min(xs), min(ys), max(xs), max(ys))})
        _cache.update(mtime=m, data={"raw": gj, "shapes": shapes})
    return _cache["data"]


def _in_ring(ring, x, y):
    inside = False
    for (x1, y1), (x2, y2) in zip(ring, ring[1:]):
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            inside = not inside
    return inside


def _in_poly(poly, x, y):
    """poly = [outer, hole, hole...]: inside the outer ring and not inside a hole."""
    return _in_ring(poly[0], x, y) and not any(_in_ring(h, x, y) for h in poly[1:])


def find(lat, lng):
    """The shape dict for a point, or None."""
    d = load()
    if not d or lat is None or lng is None:
        return None
    for s in d["shapes"]:
        x0, y0, x1, y1 = s["bbox"]
        if x0 <= lng <= x1 and y0 <= lat <= y1 and any(_in_poly(p, lng, lat) for p in s["polys"]):
            return s
    return None


def district_for(lat, lng):
    """English district name for a point, or None."""
    s = find(lat, lng)
    return s["name"] if s else None


def district_th_for(lat, lng):
    s = find(lat, lng)
    return s["name_th"] if s else None


def all_districts():
    """[{name, name_th}] for every district in the file (empty list without a file)."""
    d = load()
    return [{"name": s["name"], "name_th": s["name_th"]} for s in d["shapes"]] if d else []


def geojson():
    d = load()
    return d["raw"] if d else None
