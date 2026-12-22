"""Bin checks: a visitor photographs the bin before throwing an item in. The app judges the bin photo;
this module decides whether it matches the item's bin, logs the check, and returns the outcome."""
from ..core.config import ApiError, load_config, now
from ..core.db import db
from ..dashboard.districts import district_for, district_th_for
from ..core.geo import clean_point
from ..scans.rules import item_bin
from ..wallet.wallet import credit_wallet


def create_bin_check(body, simulated=False, ts=None):
    cfg = load_config()
    item = body.get("item")
    expected = item_bin(cfg, item)                  # the bin this item goes in (raises for unknown items)
    seen = body.get("seen_bin")
    if seen not in cfg["bins"]:
        raise ApiError(400, "seen_bin must be one of: " + ", ".join(cfg["bins"]))
    conf = body.get("confidence")
    conf = max(0.0, min(1.0, float(conf))) if isinstance(conf, (int, float)) and not isinstance(conf, bool) else None
    lat, lng = clean_point(body.get("lat"), body.get("lng"))
    if lat is not None:
        lat, lng = round(lat, 3), round(lng, 3)    # privacy: store about 110 m, not the exact spot
    district, district_th = district_for(lat, lng), district_th_for(lat, lng)
    correct = seen == expected
    co2 = float(cfg["items"][item].get("co2_saved_g", 0)) if correct else 0.0
    ts = ts or now()
    wid = body.get("wallet") if isinstance(body.get("wallet"), str) else None
    with db() as c:
        c.execute("BEGIN IMMEDIATE")
        earned, points = 0, None
        if correct and wid and not simulated:
            # Points for a correct check, up to a daily cap per wallet. An unknown wallet earns nothing (no error).
            done = c.execute("SELECT COALESCE(SUM(points),0) FROM bin_checks WHERE wallet=? AND substr(ts,1,10)=?", (wid, ts[:10])).fetchone()[0]
            earned = max(0, min(int(cfg.get("points_per_bin_check", 0)), int(cfg.get("max_bin_check_points_per_day", 0)) - done))
            points = credit_wallet(c, wid, earned)
            if points is None:
                earned, wid = 0, None
        c.execute("INSERT INTO bin_checks(ts,item,expected_bin,seen_bin,correct,confidence,co2_g,lat,lng,district,simulated,wallet,points) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
                  (ts, item, expected, seen, 1 if correct else 0, conf, co2, lat, lng, district, 1 if simulated else 0, wid, earned))
        n, ok = c.execute("SELECT COUNT(*), COALESCE(SUM(correct),0) FROM bin_checks WHERE substr(ts,1,10)=?", (ts[:10],)).fetchone()
    return {"correct": correct, "expected": expected, "seen": seen, "co2_g": co2, "district": district, "district_th": district_th or None,
            "today": {"correct": ok, "total": n, "pct": round(ok / n * 100) if n else 0},
            "points_earned": earned, "points": points}
