#!/usr/bin/env python3
"""Import the district (amphoe) boundaries of Chiang Mai province from OpenStreetMap into app/districts.geojson.

Run from the project folder:   python3 app/tools/import_districts.py
                               python3 app/tools/import_districts.py --tolerance 0.0003   (simplify more; degrees, default 0.0002)
                               python3 app/tools/import_districts.py --minutes 15          (keep retrying longer)

It asks the Overpass API for the admin_level=6 boundary relations inside the admin_level=4 province "Chiang Mai",
joins their outer/inner ways into rings, simplifies them (Douglas-Peucker) and writes a GeoJSON FeatureCollection with
properties {name_th, name_en, osm_id}. Nothing is invented: if no server answers, the tool stops and writes nothing.
Safe to re-run: it rewrites the file. Map data © OpenStreetMap contributors, ODbL.
"""
import json
import os
import sys
import time
import urllib.parse
import urllib.request

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "districts.geojson")
SERVERS = [u for u in (os.environ.get("OVERPASS_URL"), "https://overpass-api.de/api/interpreter",
                       "https://overpass.kumi.systems/api/interpreter", "https://overpass.private.coffee/api/interpreter",
                       "https://maps.mail.ru/osm/tools/overpass/api/interpreter") if u]
QUERY = ('[out:json][timeout:180];'
         'rel["boundary"="administrative"]["admin_level"="4"]["name"~"เชียงใหม่"]->.p;'
         '.p map_to_area->.a;'
         'rel(area.a)["boundary"="administrative"]["admin_level"="6"];'
         'out geom;')
ATTRIBUTION = "© OpenStreetMap contributors, ODbL"


def fetch(minutes):
    """Try every mirror in turn, with growing pauses between rounds, until `minutes` have passed."""
    deadline, wait, last, rnd = time.time() + minutes * 60, 10, None, 0
    while True:
        rnd += 1
        for url in SERVERS:
            req = urllib.request.Request(url, data=urllib.parse.urlencode({"data": QUERY}).encode(),
                                         headers={"User-Agent": "recycle-smart-district-import/1.0 (hackathon prototype)"})
            try:
                with urllib.request.urlopen(req, timeout=200) as r:
                    data = json.load(r)
                if data.get("elements"):
                    return data["elements"]
                last = "empty answer"
                print(f"  {url}: {last}")
            except (OSError, ValueError) as e:
                last = e
                print(f"  {url}: {e}")
        if time.time() + wait > deadline:
            sys.exit(f"Could not get the districts from any Overpass server ({last}). Nothing was written. Try again later.")
        print(f"Round {rnd} failed; waiting {wait}s before trying again …")
        time.sleep(wait)
        wait = min(wait * 2, 90)


def join_rings(ways):
    """Stitch way fragments (lists of (lng, lat)) into closed rings."""
    ways = [list(w) for w in ways if len(w) > 1]
    rings = []
    while ways:
        ring = ways.pop()
        grew = True
        while grew and ring[0] != ring[-1]:
            grew = False
            for i, w in enumerate(ways):
                if w[0] == ring[-1]:
                    ring += w[1:]
                elif w[-1] == ring[-1]:
                    ring += w[::-1][1:]
                elif w[-1] == ring[0]:
                    ring = w + ring[1:]
                elif w[0] == ring[0]:
                    ring = w[::-1] + ring[1:]
                else:
                    continue
                ways.pop(i)
                grew = True
                break
        if ring[0] == ring[-1] and len(ring) >= 4:
            rings.append(ring)
    return rings


def simplify(pts, tol):
    """Douglas-Peucker on an open polyline (iterative)."""
    if len(pts) < 3:
        return pts
    keep = [False] * len(pts)
    keep[0] = keep[-1] = True
    stack = [(0, len(pts) - 1)]
    while stack:
        a, b = stack.pop()
        (ax, ay), (bx, by) = pts[a], pts[b]
        dx, dy = bx - ax, by - ay
        norm = (dx * dx + dy * dy) ** 0.5
        far, idx = -1.0, None
        for i in range(a + 1, b):
            px, py = pts[i]
            d = abs(dy * (px - ax) - dx * (py - ay)) / norm if norm else ((px - ax) ** 2 + (py - ay) ** 2) ** 0.5
            if d > far:
                far, idx = d, i
        if idx is not None and far > tol:
            keep[idx] = True
            stack += [(a, idx), (idx, b)]
    return [p for p, k in zip(pts, keep) if k]


def clean_ring(ring, tol):
    out = simplify(ring[:-1], tol)
    if len(out) < 3:
        return None
    return [[round(x, 5), round(y, 5)] for x, y in out] + [[round(out[0][0], 5), round(out[0][1], 5)]]


def area(ring):
    return abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(ring, ring[1:]))) / 2


def contains(ring, pt):
    x, y, inside = pt[0], pt[1], False
    for (x1, y1), (x2, y2) in zip(ring, ring[1:]):
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            inside = not inside
    return inside


def feature(el, tol):
    outers, inners = [], []
    for m in el.get("members", []):
        if m.get("type") == "way" and m.get("geometry"):
            (inners if m.get("role") == "inner" else outers).append([(g["lon"], g["lat"]) for g in m["geometry"]])
    outer = [r for r in (clean_ring(r, tol) for r in join_rings(outers)) if r]
    inner = [r for r in (clean_ring(r, tol) for r in join_rings(inners)) if r]
    if not outer:
        return None
    polys = [[o] for o in outer]
    for h in inner:   # a hole belongs to the outer ring that contains it
        for poly in polys:
            if contains(poly[0], h[0]):
                poly.append(h)
                break
    tags = el.get("tags", {})
    name_en = tags.get("name:en") or tags.get("int_name") or tags.get("name") or ""
    for suffix in (" District", " district"):
        name_en = name_en.removesuffix(suffix)
    geom = {"type": "Polygon", "coordinates": polys[0]} if len(polys) == 1 else {"type": "MultiPolygon", "coordinates": polys}
    return {"type": "Feature", "properties": {"name_th": tags.get("name:th") or tags.get("name") or "", "name_en": name_en,
                                              "osm_id": f"relation/{el['id']}"}, "geometry": geom}


def main():
    tol = float(sys.argv[sys.argv.index("--tolerance") + 1]) if "--tolerance" in sys.argv else 0.0002
    minutes = float(sys.argv[sys.argv.index("--minutes") + 1]) if "--minutes" in sys.argv else 10
    print("Fetching Chiang Mai district boundaries from OpenStreetMap …")
    elements = [e for e in fetch(minutes) if e.get("type") == "relation"]
    feats = [f for f in (feature(e, tol) for e in elements) if f]
    feats.sort(key=lambda f: f["properties"]["name_en"])
    if not feats:
        sys.exit("The answer held no district polygons. Nothing was written.")
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump({"type": "FeatureCollection", "attribution": ATTRIBUTION, "features": feats}, f, ensure_ascii=False, separators=(",", ":"))
    print(f"Wrote {len(feats)} districts to {OUT} ({os.path.getsize(OUT) // 1024} KB):")
    print("  " + ", ".join(f["properties"]["name_en"] for f in feats))
    if len(feats) != 25:
        print(f"Note: expected 25 districts, got {len(feats)}. Check the list above.")
    print("Map data © OpenStreetMap contributors, ODbL.")


if __name__ == "__main__":
    main()
