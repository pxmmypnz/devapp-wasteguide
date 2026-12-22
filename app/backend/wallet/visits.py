"""Visits: one visitor's items at one station, collected with one QR."""
import secrets
from datetime import datetime

from ..core.config import ApiError
from ..core.db import db


def open_visit(c, cfg, token, location, ts):
    """Continue the wallet visit if it is still open, else start a new one."""
    if token:
        v = c.execute("SELECT * FROM visits WHERE token=?", (str(token),)).fetchone()
        if v and not v["claimed_by"] and v["location"] == location and \
                (datetime.fromisoformat(ts) - datetime.fromisoformat(v["last"])).total_seconds() <= int(cfg.get("visit_gap_seconds", 45)):
            return v
    tok = secrets.token_urlsafe(9)
    c.execute("INSERT INTO visits(token,location,started,last) VALUES(?,?,?,?)", (tok, location, ts, ts))
    return c.execute("SELECT * FROM visits WHERE token=?", (tok,)).fetchone()


def visit_status(token):
    with db() as c:
        v = c.execute("SELECT items,points,claimed_by FROM visits WHERE token=?", (token,)).fetchone()
    if not v:
        raise ApiError(404, "visit not found")
    return {"items": v["items"], "points": v["points"], "claimed": v["claimed_by"] is not None}
