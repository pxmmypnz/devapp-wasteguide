#!/usr/bin/env python3
"""Import real bin locations from OpenStreetMap (Overpass API, free, no key) into the app database.

Run from the project folder:   python3 app/tools/import_osm_bins.py            (area: config/places.json osm_import_bbox)
                               python3 app/tools/import_osm_bins.py --dry-run  (show what would be imported)
                               python3 app/tools/import_osm_bins.py --update   (also refresh bins imported before)

What it fetches: amenity=waste_basket (litter bins), amenity=recycling (recycling points) and
amenity=waste_disposal (large bins). Which bin types each accepts comes from the OSM tags; a litter bin
with no waste tag is counted as GENERAL. Bins added or edited by staff are never touched.
Map data © OpenStreetMap contributors, ODbL.
"""
import json
import os
import sys
import urllib.parse
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from backend.core.config import load_config, now  # noqa: E402
from backend.core.db import db, init_db  # noqa: E402

# Public Overpass servers, tried in order (they are sometimes busy). OVERPASS_URL puts your own first.
SERVERS = [u for u in (os.environ.get("OVERPASS_URL"), "https://overpass-api.de/api/interpreter",
                       "https://overpass.kumi.systems/api/interpreter", "https://overpass.private.coffee/api/interpreter") if u]

RECYCLE_KEYS = {"plastic_bottles", "plastic", "plastic_packaging", "cans", "glass_bottles", "glass", "paper",
                "cardboard", "beverage_cartons", "aluminium", "scrap_metal", "pet_drink_bottles"}
ORGANIC_KEYS = {"organic", "green_waste", "food_waste", "compost"}
WASTE_VALUES = {"trash": "general", "organic": "organic", "food_waste": "organic", "recycling": "recycle",
                "plastic": "recycle", "plastic_bottles": "recycle", "cans": "recycle", "glass": "recycle", "paper": "recycle"}
SKIP_WASTE = {"dog_excrement", "cigarettes"}
DEFAULT_NAMES = {"waste_basket": "Litter bin", "recycling": "Recycling point", "waste_disposal": "Waste bin"}


def types_for(tags):
    amenity, types = tags.get("amenity"), set()
    for v in (tags.get("waste") or "").split(";"):
        v = v.strip()
        if v in WASTE_VALUES:
            types.add(WASTE_VALUES[v])
    if amenity == "recycling":
        for k, v in tags.items():
            if k.startswith("recycling:") and v == "yes":
                key = k.split(":", 1)[1]
                if key in RECYCLE_KEYS:
                    types.add("recycle")
                elif key in ORGANIC_KEYS:
                    types.add("organic")
                elif key in ("waste", "general"):
                    types.add("general")
        types = types or {"recycle"}
    if not types:
        waste = set((tags.get("waste") or "").split(";"))
        if waste and waste <= SKIP_WASTE:
            return None
        types = {"general"}
    return [t for t in ("recycle", "organic", "general") if t in types]


def fetch(bbox):
    s, w, n, e = bbox
    q = (f"[out:json][timeout:60];("
         f'node["amenity"~"^(waste_basket|recycling|waste_disposal)$"]({s},{w},{n},{e});'
         f'way["amenity"~"^(recycling|waste_disposal)$"]({s},{w},{n},{e}););out center tags;')
    last = None
    for url in SERVERS:
        req = urllib.request.Request(url, data=urllib.parse.urlencode({"data": q}).encode(),
                                     headers={"User-Agent": "recycle-smart-bin-import/1.0"})
        try:
            with urllib.request.urlopen(req, timeout=90) as r:
                return json.load(r)["elements"]
        except (OSError, ValueError, KeyError) as e:   # URLError/HTTPError are OSErrors
            print(f"  {url}: {e}; trying the next server")
            last = e
    sys.exit(f"Could not reach any Overpass server ({last}). Check the internet connection and try again later.")


def main():
    dry, update = "--dry-run" in sys.argv, "--update" in sys.argv
    cfg = load_config()
    bbox = cfg["osm_import_bbox"]
    print(f"Fetching bins from OpenStreetMap for {bbox} …")
    elements = fetch(bbox)
    rows = []
    for el in elements:
        tags = el.get("tags", {})
        lat, lng = (el.get("lat"), el.get("lon")) if el["type"] == "node" else (el.get("center", {}).get("lat"), el.get("center", {}).get("lon"))
        types = types_for(tags)
        if lat is None or not types:
            continue
        name = tags.get("name:en") or tags.get("name") or DEFAULT_NAMES.get(tags.get("amenity"), "Bin")
        rows.append((f"{el['type']}/{el['id']}", name[:80], round(lat, 6), round(lng, 6), ",".join(types)))
    by_type = {}
    for r in rows:
        for t in r[4].split(","):
            by_type[t] = by_type.get(t, 0) + 1
    print(f"Found {len(rows)} usable bins ({', '.join(f'{k}: {v}' for k, v in sorted(by_type.items())) or 'none'}).")
    if dry:
        for r in rows[:30]:
            print("  ", r)
        return
    init_db()
    added = updated = 0
    with db() as c:
        for osm_id, name, lat, lng, types in rows:
            old = c.execute("SELECT id FROM bins WHERE osm_id=?", (osm_id,)).fetchone()
            if old is None:
                c.execute("INSERT INTO bins(name,lat,lng,types,source,osm_id,active,created,updated) VALUES(?,?,?,?,'osm',?,1,?,?)",
                          (name, lat, lng, types, osm_id, now(), now()))
                added += 1
            elif update:
                c.execute("UPDATE bins SET name=?,lat=?,lng=?,types=?,updated=? WHERE id=? AND source='osm'",
                          (name, lat, lng, types, now(), old["id"]))
                updated += 1
    print(f"Added {added} new bins" + (f", refreshed {updated}" if update else "") + ". Map data © OpenStreetMap contributors.")


if __name__ == "__main__":
    main()
