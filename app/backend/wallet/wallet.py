"""Visitor wallets: claim a visit's points, redeem rewards at partner shops."""
import secrets

from ..core.config import ApiError, load_config, now
from ..core.db import db


def new_wallet():
    wid = secrets.token_urlsafe(12)
    with db() as c:
        c.execute("INSERT INTO wallets(id,points,created) VALUES(?,?,?)", (wid, 0, now()))
    return get_wallet(wid)


def credit_wallet(c, wid, points):
    """Add points to a wallet on an open connection. Returns the new balance, or None if there is no such wallet."""
    if not isinstance(wid, str) or not c.execute("SELECT 1 FROM wallets WHERE id=?", (wid,)).fetchone():
        return None
    c.execute("UPDATE wallets SET points=points+? WHERE id=?", (points, wid))
    return c.execute("SELECT points FROM wallets WHERE id=?", (wid,)).fetchone()["points"]


def get_wallet(wid):
    with db() as c:
        w = c.execute("SELECT id,points FROM wallets WHERE id=?", (wid,)).fetchone()
        if not w:
            raise ApiError(404, "wallet not found")
        claims = c.execute("SELECT COALESCE(corrected_item,item) item, COALESCE(corrected_bin,bin) bin, points, claimed_at ts"
                           " FROM scans WHERE claimed_by=? ORDER BY claimed_at DESC LIMIT 30", (wid,)).fetchall()
        reds = c.execute("SELECT shop_id,cost,code,ts FROM redemptions WHERE wallet_id=? ORDER BY id DESC LIMIT 30", (wid,)).fetchall()
    return {"id": w["id"], "points": w["points"], "claims": [dict(r) for r in claims], "redemptions": [dict(r) for r in reds]}


def claim(body):
    """Claim a whole visit (all items scanned in it) into a wallet."""
    token, wid = str(body.get("token") or ""), body.get("wallet")
    with db() as c:
        c.execute("BEGIN IMMEDIATE")
        if not c.execute("SELECT 1 FROM wallets WHERE id=?", (wid,)).fetchone():
            raise ApiError(404, "wallet not found")
        v = c.execute("SELECT id,items,points,claimed_by FROM visits WHERE token=?", (token,)).fetchone()
        if not v:
            raise ApiError(404, "unknown code")
        if v["claimed_by"]:
            raise ApiError(409, "already claimed")
        t = now()
        c.execute("UPDATE visits SET claimed_by=?, claimed_at=? WHERE id=?", (wid, t, v["id"]))
        c.execute("UPDATE scans SET claimed_by=?, claimed_at=? WHERE visit_id=?", (wid, t, v["id"]))
        c.execute("UPDATE wallets SET points=points+? WHERE id=?", (v["points"], wid))
    return {"added": v["points"], "items": v["items"], "wallet": get_wallet(wid)}


def redeem(body):
    cfg = load_config()
    shop = next((s for s in cfg["shops"] if s["id"] == body.get("shop")), None)
    if not shop:
        raise ApiError(404, "unknown shop")
    wid = body.get("wallet")
    code = "".join(secrets.choice("ABCDEFGHJKLMNPQRSTUVWXYZ23456789") for _ in range(6))
    with db() as c:
        c.execute("BEGIN IMMEDIATE")
        w = c.execute("SELECT points FROM wallets WHERE id=?", (wid,)).fetchone()
        if not w:
            raise ApiError(404, "wallet not found")
        if w["points"] < shop["cost"]:
            raise ApiError(409, "not enough points")
        c.execute("UPDATE wallets SET points=points-? WHERE id=?", (shop["cost"], wid))
        c.execute("INSERT INTO redemptions(wallet_id,shop_id,cost,code,ts) VALUES(?,?,?,?,?)", (wid, shop["id"], shop["cost"], code, now()))
    return {"code": code, "shop": shop, "wallet": get_wallet(wid)}
