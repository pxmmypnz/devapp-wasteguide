"""Staff dashboard: KPIs, one row per district, and alerts from reports and wrong-bin rates."""
from datetime import datetime, timedelta

from ..core.config import load_config
from ..core.db import db
from ..waste_types.types import merge_waste_types
from .districts import all_districts

BLOCKING = ("full", "broken", "missing")


def dashboard(days, sim):
    cfg = merge_waste_types(load_config())
    rules = {"wrong_bin_min_checks": 5, "wrong_bin_below_pct": 50, "problem_open_reports": 3, **cfg.get("dashboard", {})}
    since = (datetime.now() - timedelta(days=days)).isoformat(timespec="seconds")
    simw = "" if sim else " AND simulated=0"
    rows = {d["name"]: {"name": d["name"], "name_th": d["name_th"], "items": 0, "by_bin": {b: 0 for b in cfg["bins"]},
                        "checks": 0, "correct": 0, "correct_pct": None, "co2_kg": 0.0, "weight_kg": 0.0, "diverted_pct": None, "reports_open": 0,
                        "reports_total": 0, "wrong_bin_reports": 0, "blocked_bins": 0} for d in all_districts()}
    with db() as c:
        scans = c.execute(f"SELECT district, COALESCE(corrected_bin,bin) bin, COALESCE(corrected_item,item) item, COUNT(*) n, SUM(simulated) s "
                          f"FROM scans WHERE source='app' AND ts>=?{simw} GROUP BY district, 2, 3", (since,)).fetchall()
        checks = c.execute(f"SELECT district, COUNT(*) n, COALESCE(SUM(correct),0) ok, "
                           f"COALESCE(SUM(CASE WHEN correct=1 THEN co2_g ELSE 0 END),0) co2, COALESCE(SUM(simulated),0) s "
                           f"FROM bin_checks WHERE ts>=?{simw} GROUP BY district", (since,)).fetchall()
        reps = c.execute(f"SELECT r.id, r.district, r.type, r.status, r.ts, r.bin_id, r.photo, r.simulated, b.name bin_name "
                         f"FROM reports r LEFT JOIN bins b ON b.id=r.bin_id WHERE 1=1{simw.replace('simulated', 'r.simulated')} "
                         "ORDER BY r.id DESC").fetchall()
        bins = c.execute("SELECT id FROM bins WHERE active=1").fetchall()
    used_sim = False
    items = 0
    for r in scans:
        items += r["n"]
        used_sim = used_sim or bool(r["s"])
        row = rows.get(r["district"])
        if row:
            row["items"] += r["n"]
            row["weight_kg"] += r["n"] * float(cfg["items"].get(r["item"], {}).get("weight_g", 0)) / 1000
            if r["bin"] in row["by_bin"]:
                row["by_bin"][r["bin"]] += r["n"]
    n_checks = n_ok = 0
    co2_g = 0.0
    for r in checks:
        n_checks += r["n"]; n_ok += r["ok"]; co2_g += r["co2"]
        used_sim = used_sim or bool(r["s"])
        row = rows.get(r["district"])
        if row:
            row["checks"] += r["n"]; row["correct"] += r["ok"]; row["co2_kg"] += r["co2"] / 1000
    active = {b["id"] for b in bins}
    blocked = {}      # active bin id -> district, for bins with an open full/broken/missing report
    open_reports = 0
    for r in reps:
        used_sim = used_sim or bool(r["simulated"])
        is_open = r["status"] != "resolved"
        open_reports += is_open
        if is_open and r["type"] in BLOCKING and r["bin_id"] in active:
            blocked[r["bin_id"]] = r["district"]
        row = rows.get(r["district"])
        if row:
            row["reports_total"] += 1
            row["reports_open"] += is_open
            row["wrong_bin_reports"] += r["type"] == "wrong_type"
    for d in blocked.values():
        if d in rows:
            rows[d]["blocked_bins"] += 1
    for row in rows.values():
        row["co2_kg"] = round(row["co2_kg"], 3)
        row["weight_kg"] = round(row["weight_kg"], 1)
        if row["items"]:
            row["diverted_pct"] = round((row["by_bin"].get("recycle", 0) + row["by_bin"].get("organic", 0)) / row["items"] * 100)
        if row["checks"]:
            row["correct_pct"] = round(row["correct"] / row["checks"] * 100)
    alerts = []
    for r in reps[:200]:
        if r["status"] != "resolved":
            alerts.append({"kind": "report", "id": r["id"], "district": r["district"], "bin_name": r["bin_name"], "type": r["type"],
                           "status": r["status"], "ts": r["ts"], "has_photo": bool(r["photo"])})
    alerts = alerts[:50]
    extra = []
    for row in rows.values():
        if row["checks"] >= rules["wrong_bin_min_checks"] and row["correct_pct"] < rules["wrong_bin_below_pct"]:
            extra.append({"kind": "wrong_bin", "district": row["name"], "checks": row["checks"], "correct_pct": row["correct_pct"]})
        if row["reports_open"] >= rules["problem_open_reports"]:
            extra.append({"kind": "district_problems", "district": row["name"], "count": row["reports_open"]})
    return {"period_days": days, "includes_simulated": bool(sim and used_sim),
            "kpis": {"items_sorted": items, "bin_checks": n_checks, "bin_checks_correct": n_ok,
                     "correct_pct": round(n_ok / n_checks * 100) if n_checks else 0, "co2_saved_kg": round(co2_g / 1000, 3),
                     "open_reports": open_reports, "bins_total": len(active), "bins_blocked": len(blocked)},
            "districts": list(rows.values()), "alerts": (extra + alerts)[:50]}
