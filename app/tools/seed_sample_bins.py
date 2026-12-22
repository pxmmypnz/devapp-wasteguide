#!/usr/bin/env python3
"""Sample bins for the demo: a few example bins around the map centre, so the map has something to show.

Run from the project folder:   python3 app/tools/seed_sample_bins.py            (adds or refreshes the sample bins)
                               python3 app/tools/seed_sample_bins.py --remove   (deletes them)

Sample bins are stored with source='sample' and a name starting "Sample: ", and the app labels them "Sample".
They are not real bins: real bins come from OpenStreetMap (import_osm_bins.py) or are added by users and staff.
Re-running replaces the sample bins rather than duplicating them. Uses the database in RS_DB, or the default one.

Layout around config/places.json map_default_center (18.7884, 98.9853): RECYCLE, GENERAL, one mixed bin and one HAZARDOUS bin are present,
and NO active bin accepts ORGANIC, so the ORGANIC filter shows its empty state. Re-run after editing SAMPLE_BINS.
"""
import argparse
import os
import sys

APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CENTER = (18.7884, 98.9853)   # config/places.json map_default_center

# (name, lat, lng, types, active)
SAMPLE_BINS = [
    ("Sample: recycle bin (north)",     18.7899, 98.9853, "recycle", 1),
    ("Sample: recycle bin (east)",      18.7884, 98.9883, "recycle", 1),
    ("Sample: recycle bin (south)",     18.7824, 98.9853, "recycle", 1),
    ("Sample: general bin (west)",      18.7870, 98.9833, "general", 1),
    ("Sample: general bin (north-east)", 18.7940, 98.9900, "general", 1),
    ("Sample: recycle + general (mixed)", 18.7860, 98.9880, "recycle,general", 1),
    ("Sample: hazardous bin (centre)",  18.7889, 98.9858, "hazardous", 1),
    ("Sample: recycle bin (far, inactive)", 18.8100, 99.0100, "recycle", 0),
]


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--remove", action="store_true", help="delete the sample bins instead")
    args = ap.parse_args()
    sys.path.insert(0, APP)
    from backend.core.config import DB_PATH, now  # noqa: E402
    from backend.core.db import db, init_db  # noqa: E402
    from backend.core.geo import distance_m  # noqa: E402

    init_db()
    with db() as c:
        c.execute("DELETE FROM bins WHERE source='sample'")
        if args.remove:
            print(f"Removed sample bins from {DB_PATH}.")
            return
        for name, lat, lng, types, active in SAMPLE_BINS:
            c.execute("INSERT INTO bins(name,lat,lng,types,source,note,active,created,updated) VALUES(?,?,?,?,'sample','Sample bin for the demo, not a real bin',?,?,?)",
                      (name, lat, lng, types, active, now(), now()))
    print(f"Wrote {len(SAMPLE_BINS)} sample bins to {DB_PATH}")
    for name, lat, lng, types, active in SAMPLE_BINS:
        print(f"  {name:38} {types:18} {round(distance_m(*CENTER, lat, lng)):5} m  {'active' if active else 'INACTIVE'}")
    print("No active sample bin accepts 'organic', so the ORGANIC filter is empty on purpose.")


if __name__ == "__main__":
    main()
