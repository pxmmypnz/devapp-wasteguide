"""Dashboard numbers: counts, insights and time to bin."""
from datetime import datetime, timedelta

from ..core.config import load_config
from ..core.db import db
from ..settings.settings import get_settings


def stats(days, include_sim):
    from ..scans.scans import needs_review_count   # imported here: scans imports districts from this domain, so a top-level import would be circular
    cfg = load_config()
    today = datetime.now().date()
    start = (today - timedelta(days=days - 1)).isoformat()
    conds = ["substr(ts,1,10)>=?"] + ([] if include_sim else ["simulated=0"])
    where = "WHERE " + " AND ".join(conds)
    eff_bin, eff_item = "COALESCE(corrected_bin, bin)", "COALESCE(corrected_item, item)"
    with db() as c:
        q = lambda sql: c.execute(sql, (start,)).fetchall()
        total = q(f"SELECT COUNT(*) n FROM scans {where}")[0]["n"]
        by_bin = {r["b"]: r["n"] for r in q(f"SELECT {eff_bin} b, COUNT(*) n FROM scans {where} GROUP BY b")}
        by_item = [dict(r) for r in q(f"SELECT {eff_item} item, COUNT(*) n FROM scans {where} GROUP BY item ORDER BY n DESC")]
        by_loc = {}
        for r in q(f"SELECT location l, {eff_bin} b, COUNT(*) n FROM scans {where} GROUP BY l, b"):
            by_loc.setdefault(r["l"], {})[r["b"]] = r["n"]
        hours = [{b: 0 for b in cfg["bins"]} for _ in range(24)]
        for r in q(f"SELECT CAST(substr(ts,12,2) AS INTEGER) h, {eff_bin} b, COUNT(*) n FROM scans {where} GROUP BY h,b"):
            hours[r["h"]][r["b"]] = r["n"]
        dayrows = {(today - timedelta(days=days - 1 - i)).isoformat(): {b: 0 for b in cfg["bins"]} for i in range(days)}
        for r in q(f"SELECT substr(ts,1,10) d, {eff_bin} b, COUNT(*) n FROM scans {where} GROUP BY d,b"):
            if r["d"] in dayrows:
                dayrows[r["d"]][r["b"]] = r["n"]
        p = q(f"SELECT COALESCE(SUM(points),0) issued, COALESCE(SUM(CASE WHEN claimed_at IS NOT NULL THEN points END),0) claimed,"
              f" COALESCE(SUM(corrected_item IS NOT NULL AND corrected_item<>item),0) wrong, AVG(confidence) avgconf FROM scans {where}")[0]
        sim_count = c.execute("SELECT COUNT(*) n FROM scans WHERE simulated=1").fetchone()["n"]
        review = needs_review_count(c, cfg)
        n_examples = c.execute("SELECT COUNT(*) n FROM examples").fetchone()["n"]
        last = c.execute("SELECT ts FROM scans WHERE simulated=0 ORDER BY id DESC LIMIT 1").fetchone()
        redeemed = c.execute("SELECT COUNT(*) n FROM redemptions").fetchone()["n"]
        # Insights for the dashboard (Track 1: what tourists throw away, where, and how well the station copes).
        top = {}
        for r in q(f"SELECT location l, {eff_item} item, COUNT(*) n FROM scans {where} GROUP BY l, item ORDER BY l, n DESC, item"):
            top.setdefault(r["l"], {"location": r["l"], "item": r["item"], "n": r["n"]})
        u = q(f"SELECT COALESCE(SUM(source='manual' OR confidence IS NULL OR confidence<{float(cfg['review_below'])}),0) unsure,"
              f" COALESCE(SUM(reviewed=1),0) reviewed FROM scans {where}")[0]
        vis = c.execute("SELECT COUNT(*) n, AVG(items) avg_items, COALESCE(SUM(claimed_by IS NOT NULL),0) claimed"
                        " FROM visits WHERE substr(started,1,10)>=?", (start,)).fetchone()  # visits are real scans only
        # Time to bin: real camera scans only. Sample data never has timings, so this number is always measured.
        times = sorted(r["scan_ms"] for r in c.execute(
            "SELECT scan_ms FROM scans WHERE substr(ts,1,10)>=? AND simulated=0 AND source='camera' AND scan_ms IS NOT NULL", (start,)))
    return {
        "time_to_bin": {"median_ms": median(times), "n": len(times)},
        "insights": {
            "top_by_location": [{**t, "total": sum(by_loc.get(t["location"], {}).values())} for t in top.values()],
            "unsure": u["unsure"], "reviewed": u["reviewed"],
            "visits": {"n": vis["n"], "avg_items": vis["avg_items"], "claimed": vis["claimed"]},
        },
        "days": days, "total": total, "by_bin": by_bin, "by_item": by_item, "by_location": by_loc,
        "by_hour": hours, "by_day": [{"date": d, **v} for d, v in dayrows.items()],
        "points_issued": p["issued"], "points_claimed": p["claimed"], "corrections": p["wrong"],
        "avg_confidence": p["avgconf"], "simulated_count": sim_count, "include_simulated": include_sim,
        "needs_review": review, "examples": n_examples, "last_scan": last["ts"] if last else None,
        "redemptions": redeemed, "settings": get_settings(),
    }


def median(xs):
    if not xs:
        return None
    m = len(xs) // 2
    return xs[m] if len(xs) % 2 else (xs[m - 1] + xs[m]) / 2
