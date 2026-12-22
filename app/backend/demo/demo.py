"""Sample data for pitching before real scans exist. Always flagged simulated=1 and always labelled "sample" in the console.

It is shaped like two months of real use in Chiang Mai so the admin dashboard has something to show: most activity in the
four tourist zones (config/places.json) inside Mueang Chiang Mai, a thinner spread over the neighbouring districts,
weekend and evening peaks, slowly growing use, different habits per zone, and problem reports on the real bins in the
database that staff then work through (some resolved, some still waiting). None of it is measured."""
import math
import random
from datetime import datetime, timedelta

from ..checks.bin_checks import create_bin_check
from ..core.config import load_config
from ..core.db import db
from ..dashboard.districts import district_for, load as load_districts
from ..reports.reports import create_report
from ..scans.scans import create_scan

# How busy each district is, relative to the others (names as in districts.geojson). Others get OTHER_WEIGHT.
DISTRICT_WEIGHTS = {"Mueang Chiang Mai": 40, "Mae Rim": 9, "Hang Dong": 8, "San Sai": 6, "San Kamphaeng": 5, "Saraphi": 4,
                    "Doi Saket": 3, "Mae On": 2, "San Pa Tong": 2, "Mae Taeng": 2, "Mae Wang": 1, "Chom Thong": 1, "Samoeng": 1}
OTHER_WEIGHT = 0.2
ZONE_WEIGHTS = {"Old City": 3, "Nimman": 3, "Night Bazaar": 2.2, "Doi Suthep": 2}
# What people scan in each zone (item -> weight) and how often the bin they pick is right. Made-up habits for the demo.
PROFILES = {
    "Old City": ({"plastic_bottle": 6, "can": 3, "food": 4, "cup": 5, "plastic_bag": 3, "paper_box": 2, "fruit_peel": 2,
                  "foam_box": 2, "glass_bottle": 1, "straw": 2, "tissue": 2}, 0.80),
    "Nimman": ({"cup": 8, "plastic_bottle": 5, "can": 3, "paper_box": 3, "straw": 4, "food": 2, "glass_bottle": 2, "plastic_bag": 2}, 0.84),
    "Night Bazaar": ({"food": 7, "foam_box": 5, "plastic_bag": 5, "cup": 4, "fruit_peel": 3, "plastic_bottle": 4, "straw": 3, "can": 2}, 0.46),
    "Doi Suthep": ({"plastic_bottle": 7, "can": 3, "food": 3, "fruit_peel": 3, "paper_box": 2, "plastic_bag": 3, "tissue": 2, "mask": 1}, 0.68),
}
DEFAULT_PROFILE = ({"plastic_bottle": 6, "can": 3, "food": 3, "cup": 3, "plastic_bag": 3, "paper_box": 2, "fruit_peel": 2, "glass_bottle": 1,
                    "foam_box": 1, "tissue": 1, "straw": 1}, 0.72)
# Items that look recyclable but are not (or the reverse) get sorted wrong more often.
TRICKY = {"cup": 0.8, "foam_box": 0.75, "straw": 0.8, "paper_box": 0.85, "fruit_peel": 0.92}
HOUR_W = [0, 0, 0, 0, 0, 1, 2, 4, 6, 8, 9, 10, 10, 9, 8, 8, 9, 11, 13, 14, 12, 8, 4, 1]
REPORT_W = {"full": 40, "dirty": 15, "wrong_type": 17, "broken": 10, "missing": 8, "other": 10}


def _point_in(shape, rng):
    """A random point inside one district polygon (rejection sampling in its bounding box, checked with district_for)."""
    x0, y0, x1, y1 = shape["bbox"]
    for _ in range(500):
        lat, lng = round(rng.uniform(y0, y1), 6), round(rng.uniform(x0, x1), 6)
        if district_for(lat, lng) == shape["name"]:
            return lat, lng
    return None


def _point_near(area, rng):
    """A random point within 90% of a zone's radius."""
    r, a = area.get("radius_m", 1000) * 0.9 * math.sqrt(rng.random()), rng.uniform(0, 2 * math.pi)
    return round(area["lat"] + r * math.cos(a) / 111_320, 6), round(area["lng"] + r * math.sin(a) / (111_320 * math.cos(math.radians(area["lat"]))), 6)


def _hours_after(rng, median_h):
    return max(0.3, rng.lognormvariate(math.log(median_h), 0.7))


def _add_reports(rng, cfg, n, nowdt, days):
    """Reports on the real bins (so the bin list and 'blocked bins' light up), then a status that fits how old each one is."""
    with db() as c:
        bins = [dict(r) for r in c.execute("SELECT id FROM bins WHERE active=1")]
    if not bins:
        return 0
    made = 0
    for _ in range(n):
        age_h = rng.uniform(0.5, days * 24)
        ts = nowdt - timedelta(hours=age_h)
        if rng.random() < 0.3:                     # a few bins collect most of the complaints
            b = bins[rng.randrange(min(4, len(bins)))]
        else:
            b = rng.choice(bins)
        typ = rng.choices(list(REPORT_W), weights=list(REPORT_W.values()))[0]
        rep = create_report({"type": typ, "bin_id": b["id"], "note": "simulated"}, simulated=True, ts=ts.isoformat(timespec="seconds"))
        if age_h < 24:
            st = rng.choices(["open", "in_progress"], weights=[70, 30])[0]
        elif age_h < 72:
            st = rng.choices(["open", "in_progress", "resolved"], weights=[25, 25, 50])[0]
        else:
            st = rng.choices(["resolved", "in_progress", "open"], weights=[95, 3, 2])[0]
        if st != "open":
            upd = min(nowdt, ts + timedelta(hours=_hours_after(rng, 14 if st == "resolved" else 4)))
            with db() as c:
                c.execute("UPDATE reports SET status=?, updated=? WHERE id=?", (st, upd.isoformat(timespec="seconds"), rep["id"]))
        made += 1
    return made


def add_demo_data(days=60, per_day=40):
    """Insert `days` days of simulated app scans (about per_day a day, growing over the period), bin checks and reports.
    Everything is flagged simulated=1. Without app/districts.geojson the district column stays empty."""
    cfg = load_config()
    rng = random.Random()
    nowdt = datetime.now()
    zones = {n: a for n, a in cfg.get("location_areas", {}).items() if n in ZONE_WEIGHTS}
    shapes = (load_districts() or {}).get("shapes") or []
    dw = [DISTRICT_WEIGHTS.get(s["name"], OTHER_WEIGHT) for s in shapes]
    made = 0
    for day in range(days):
        progress = day / max(1, days - 1)                                 # 0 = oldest day, 1 = today
        date = (nowdt - timedelta(days=days - 1 - day)).date()
        volume = per_day * (0.6 + 0.7 * progress) * (1.35 if date.weekday() >= 5 else 1) * rng.uniform(0.85, 1.15)
        for _ in range(int(volume)):
            ts = datetime(date.year, date.month, date.day, rng.choices(range(24), weights=HOUR_W)[0], rng.randrange(60), rng.randrange(60))
            if ts > nowdt:
                continue
            zone = None
            if zones and (not shapes or rng.random() < 0.72):
                zone = rng.choices(list(zones), weights=[ZONE_WEIGHTS[z] for z in zones])[0]
                pt = _point_near(zones[zone], rng)
            else:
                pt = _point_in(rng.choices(shapes, weights=dw)[0], rng)
            if not pt:
                continue
            weights, acc = PROFILES.get(zone, DEFAULT_PROFILE)
            item = rng.choices(list(weights), weights=list(weights.values()))[0]
            stamp = ts.isoformat(timespec="seconds")
            create_scan({"item": item, "source": "app", "label": "simulated", "lat": pt[0], "lng": pt[1],
                         "confidence": round(rng.uniform(0.6, 0.99), 3)}, simulated=True, ts=stamp)
            made += 1
            if rng.random() < 0.55:                                       # a bit over half of the scans have a bin check
                expected = cfg["items"][item]["bin"]
                p_ok = min(0.97, (acc + 0.07 * progress) * TRICKY.get(item, 1.05))
                seen = expected if rng.random() < p_ok else rng.choice([b for b in cfg["bins"] if b != expected])
                create_bin_check({"item": item, "seen_bin": seen, "lat": pt[0], "lng": pt[1], "confidence": 0.8}, simulated=True, ts=stamp)
                made += 1
    made += _add_reports(rng, cfg, max(8, round(days * 1.3)), nowdt, days)
    return {"added": made}


def remove_demo_data():
    with db() as c:
        n = c.execute("DELETE FROM scans WHERE simulated=1").rowcount
        n += c.execute("DELETE FROM bin_checks WHERE simulated=1").rowcount
        n += c.execute("DELETE FROM reports WHERE simulated=1").rowcount
    return {"removed": n}
