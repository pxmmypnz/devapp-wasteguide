"""Admin insights: the few numbers staff act on, for the mobile app only (scans with source 'app', bin checks, reports).

Each number is compared with the period before it, tourist zones get their own rows, and a short "needs attention" list
says what to do next. Weight and CO2 are ESTIMATES from per-item placeholder values in config/items.json: the page
labels them that way and never presents them as measured."""
from collections import Counter, defaultdict
from datetime import datetime, timedelta
from statistics import median

from ..core.config import load_config
from ..core.db import db
from ..core.geo import OTHER_AREA, area_for
from ..waste_types.types import merge_waste_types

BLOCKING = ("full", "broken", "missing")
DIVERTED = ("recycle", "organic")          # bins whose content is not sent to general waste


def _hours_between(a, b):
    try:
        return (datetime.fromisoformat(b) - datetime.fromisoformat(a)).total_seconds() / 3600
    except (TypeError, ValueError):
        return None


def _pct(a, b):
    return round(a / b * 100) if b else None


def insights(days, sim):
    from ..scans.scans import needs_review_count   # imported here: scans imports districts from this domain (circular otherwise)
    cfg = merge_waste_types(load_config())
    rules = {"wrong_bin_min_checks": 5, "wrong_bin_below_pct": 60, "overdue_hours": 48, **cfg.get("dashboard", {})}
    items_cfg, bins_cfg = cfg["items"], list(cfg["bins"])
    now = datetime.now()
    t0 = now - timedelta(days=days)
    t_prev = now - timedelta(days=2 * days)
    iso = lambda t: t.isoformat(timespec="seconds")
    sw = "" if sim else " AND simulated=0"
    with db() as c:
        scans = c.execute(f"SELECT ts, COALESCE(corrected_item,item) item, COALESCE(corrected_bin,bin) bin, location, district "
                          f"FROM scans WHERE source='app' AND ts>=?{sw}", (iso(t_prev),)).fetchall()
        checks = c.execute(f"SELECT ts, item, correct, co2_g, lat, lng, district FROM bin_checks WHERE ts>=?{sw}", (iso(t_prev),)).fetchall()
        reps = c.execute("SELECT r.id, r.ts, r.updated, r.type, r.status, r.bin_id, r.lat, r.lng, r.district, r.simulated, "
                         "b.name bin_name, b.lat blat, b.lng blng, b.active bactive FROM reports r LEFT JOIN bins b ON b.id=r.bin_id "
                         + ("" if sim else "WHERE r.simulated=0"),).fetchall()
        n_bins = c.execute("SELECT COUNT(*) n FROM bins WHERE active=1").fetchone()["n"]
        review = needs_review_count(c, cfg)
        used_sim = bool(sim and (c.execute("SELECT 1 FROM scans WHERE simulated=1 AND source='app' LIMIT 1").fetchone()
                                 or c.execute("SELECT 1 FROM reports WHERE simulated=1 LIMIT 1").fetchone()))

    cur_s = [s for s in scans if s["ts"] >= iso(t0)]
    prev_s = [s for s in scans if s["ts"] < iso(t0)]
    cur_c = [k for k in checks if k["ts"] >= iso(t0)]
    prev_c = [k for k in checks if k["ts"] < iso(t0)]

    def summary(ss, cs):
        n = len(ss)
        div = sum(1 for s in ss if s["bin"] in DIVERTED)
        ok = sum(k["correct"] for k in cs)
        return {"items": n, "diverted_pct": _pct(div, n), "checks": len(cs), "accuracy_pct": _pct(ok, len(cs))}

    now_s, prev = summary(cur_s, cur_c), summary(prev_s, prev_c)
    grams = sum(float(items_cfg.get(s["item"], {}).get("weight_g", 0)) for s in cur_s)
    by_bin = Counter(s["bin"] for s in cur_s)
    now_s.update(weight_kg=round(grams / 1000, 1), co2_kg=round(sum(k["co2_g"] for k in cur_c) / 1000, 2),
                 by_bin={b: by_bin.get(b, 0) for b in bins_cfg})

    # trend: per hour for "Today", per day otherwise
    if days == 1:
        kind, keys = "hour", [f"{h:02d}:00" for h in range(24)]
        slot = lambda ts: f"{ts[11:13]}:00"
    else:
        kind = "day"
        keys = [(now.date() - timedelta(days=days - 1 - i)).isoformat() for i in range(days)]
        slot = lambda ts: ts[:10]
    trend = {k: {b: 0 for b in bins_cfg} for k in keys}
    for s in cur_s:
        k = slot(s["ts"])
        if k in trend and s["bin"] in trend[k]:
            trend[k][s["bin"]] += 1

    # tourist zones (the named areas in config/places.json); scans carry the zone, checks and reports are placed by position
    zones = {n: {"name": n, "lat": a["lat"], "lng": a["lng"], "radius_m": a.get("radius_m", 1000), "items": 0,
                 "by_bin": {b: 0 for b in bins_cfg}, "checks": 0, "correct": 0, "wrong_items": Counter(), "open_reports": 0}
             for n, a in cfg.get("location_areas", {}).items()}
    for s in cur_s:
        z = zones.get(s["location"])
        if z:
            z["items"] += 1
            if s["bin"] in z["by_bin"]:
                z["by_bin"][s["bin"]] += 1
    for k in cur_c:
        z = zones.get(area_for(cfg, k["lat"], k["lng"]))
        if z:
            z["checks"] += 1; z["correct"] += k["correct"]
            if not k["correct"]:
                z["wrong_items"][k["item"]] += 1
    for r in reps:
        if r["status"] != "resolved":
            lat, lng = (r["blat"], r["blng"]) if r["blat"] is not None else (r["lat"], r["lng"])
            z = zones.get(area_for(cfg, lat, lng)) if lat is not None else None
            if z:
                z["open_reports"] += 1
    zone_rows = []
    for z in zones.values():
        top_wrong = z["wrong_items"].most_common(1)
        zone_rows.append({**{k: z[k] for k in ("name", "lat", "lng", "radius_m", "items", "by_bin", "checks", "open_reports")},
                          "accuracy_pct": _pct(z["correct"], z["checks"]),
                          "top_mistake": top_wrong[0][0] if top_wrong else None})
    zone_rows.sort(key=lambda z: -z["items"])

    # what people scan, and what they get wrong
    top_items = [{"item": i, "n": n, "bin": items_cfg.get(i, {}).get("bin")} for i, n in Counter(s["item"] for s in cur_s).most_common(6)]
    per_item = defaultdict(lambda: [0, 0])
    for k in cur_c:
        per_item[k["item"]][0] += 1
        per_item[k["item"]][1] += 1 - k["correct"]
    misplaced = sorted(({"item": i, "checks": n, "wrong": w, "wrong_pct": _pct(w, n), "bin": items_cfg.get(i, {}).get("bin")}
                        for i, (n, w) in per_item.items() if n >= 3 and w), key=lambda x: (-x["wrong_pct"], -x["wrong"]))[:5]

    # reports: backlog now, plus how fast staff fix things
    open_r = [r for r in reps if r["status"] != "resolved"]
    overdue = [r for r in open_r if (_hours_between(r["ts"], iso(now)) or 0) > rules["overdue_hours"]]
    fix_h = [h for r in reps if r["status"] == "resolved" and r["updated"] >= iso(t0)
             and (h := _hours_between(r["ts"], r["updated"])) is not None and h >= 0]
    new_r = [r for r in reps if r["ts"] >= iso(t0)]
    blocked = {r["bin_id"]: r for r in open_r if r["type"] in BLOCKING and r["bin_id"] and r["bactive"]}
    per_bin = defaultdict(lambda: {"open": 0, "total": 0})
    for r in new_r:
        if r["bin_id"]:
            per_bin[r["bin_id"]]["total"] += 1
    names = {r["bin_id"]: (r["bin_name"], r["district"]) for r in reps if r["bin_id"]}
    for r in open_r:
        if r["bin_id"]:
            per_bin[r["bin_id"]]["open"] += 1
    worst = sorted(({"id": b, "name": names[b][0], "district": names[b][1], **v} for b, v in per_bin.items() if v["total"] or v["open"]),
                   key=lambda x: (-x["open"], -x["total"]))[:5]
    reports = {"open": sum(r["status"] == "open" for r in reps), "in_progress": sum(r["status"] == "in_progress" for r in reps),
               "resolved": sum(1 for r in reps if r["status"] == "resolved" and r["updated"] >= iso(t0)), "new": len(new_r),
               "median_fix_h": round(median(fix_h), 1) if fix_h else None, "overdue": len(overdue),
               "blocked_bins": len(blocked), "bins_total": n_bins,
               "by_type": dict(Counter(r["type"] for r in new_r))}

    # what to do next, most urgent first
    todo = []
    if blocked:
        nm = ", ".join(f"{r['bin_name'] or 'Bin'} #{b}" for b, r in sorted(blocked.items())[:3])
        todo.append({"severity": "high", "title": f"{len(blocked)} bin{'s' if len(blocked) > 1 else ''} can't be used",
                     "detail": f"Reported full, broken or missing: {nm}{'…' if len(blocked) > 3 else ''}", "href": "#reports"})
    if overdue:
        todo.append({"severity": "high", "title": f"{len(overdue)} report{'s' if len(overdue) > 1 else ''} waiting over {rules['overdue_hours']} h",
                     "detail": "Not yet resolved. Open the list and assign or close them.", "href": "#reports"})
    for z in zone_rows:
        if z["checks"] >= rules["wrong_bin_min_checks"] and z["accuracy_pct"] < rules["wrong_bin_below_pct"]:
            mis = f" Most mistaken item: {items_cfg[z['top_mistake']]['name']['en'].lower()}." if z["top_mistake"] in items_cfg else ""
            todo.append({"severity": "med", "title": f"{z['name']}: only {z['accuracy_pct']}% sorted correctly",
                         "detail": f"{z['checks']} bin checks.{mis} Clearer signs may help.", "href": "#districts"})
    if now_s["accuracy_pct"] is not None and prev["accuracy_pct"] is not None and now_s["accuracy_pct"] <= prev["accuracy_pct"] - 5:
        todo.append({"severity": "med", "title": f"Accuracy fell {prev['accuracy_pct'] - now_s['accuracy_pct']} points",
                     "detail": f"{prev['accuracy_pct']}% before, {now_s['accuracy_pct']}% now.", "href": "#overview"})
    if review:
        todo.append({"severity": "low", "title": f"{review} scan{'s' if review > 1 else ''} the AI was unsure about",
                     "detail": "Check them to improve the AI.", "href": "#review"})

    return {"period_days": days, "includes_simulated": used_sim, "now": now_s, "prev": prev,
            "trend": {"kind": kind, "points": [{"label": k, **v} for k, v in trend.items()]},
            "zones": zone_rows, "other_area_items": sum(1 for s in cur_s if s["location"] == OTHER_AREA),
            "top_items": top_items, "misplaced": misplaced, "reports": reports, "worst_bins": worst,
            "attention": todo[:5], "needs_review": review}
