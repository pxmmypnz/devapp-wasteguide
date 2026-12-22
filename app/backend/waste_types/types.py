"""Database-backed waste types and visitor suggestions."""
import json
import re
import time
import unicodedata

from ..core.config import ApiError, load_config, now
from ..core.db import db

_suggestions = {}
HOUR = 3600
MAX_SUGGESTIONS_PER_HOUR = 5
LANGUAGES = ("en", "th", "zh", "ko")


def seed_waste_types(c):
    """Add configured item types once, without overwriting staff-managed records."""
    cfg = load_config()
    stamp = now()
    for key, item in cfg["items"].items():
        if item.get("bin") not in cfg["bins"]:
            continue
        c.execute(
            "INSERT OR IGNORE INTO waste_types(key,name,bin_type,icon,active,created,updated) "
            "VALUES(?,?,?,?,1,?,?)",
            (key, json.dumps(item["name"], ensure_ascii=False), item["bin"], item.get("icon", "other"), stamp, stamp),
        )


def _row_out(row):
    return {
        "key": row["key"],
        "name": json.loads(row["name"]),
        "bin": row["bin_type"],
        "icon": row["icon"],
        "active": bool(row["active"]),
    }


def list_waste_types(include_inactive=False):
    with db() as c:
        rows = c.execute(
            "SELECT key,name,bin_type,icon,active FROM waste_types"
            + ("" if include_inactive else " WHERE active=1")
            + " ORDER BY key"
        ).fetchall()
    return [_row_out(row) for row in rows]


def merge_waste_types(cfg):
    """Overlay staff-managed mappings while retaining configured analytics metadata."""
    for item in list_waste_types(include_inactive=True):
        merged = dict(cfg["items"].get(item["key"], {}))
        merged.update({"name": item["name"], "bin": item["bin"], "icon": item["icon"], "active": item["active"]})
        cfg["items"][item["key"]] = merged
    return cfg


def _validated_type(body, cfg):
    names = body.get("name")
    if not isinstance(names, dict):
        raise ApiError(400, "provide names in English, Thai, Chinese, and Korean")
    clean_names = {}
    for lang in LANGUAGES:
        value = names.get(lang)
        if not isinstance(value, str) or not value.strip():
            raise ApiError(400, "provide names in English, Thai, Chinese, and Korean")
        clean_names[lang] = value.strip()[:80]
    bin_type = body.get("bin")
    if bin_type not in cfg["bins"]:
        raise ApiError(400, "choose a valid bin type")
    icon = body.get("icon")
    if not isinstance(icon, str) or not re.fullmatch(r"[a-z0-9_-]{1,32}", icon):
        raise ApiError(400, "choose a valid icon")
    return clean_names, bin_type, icon


def _key_for(name):
    ascii_name = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode("ascii").lower()
    key = re.sub(r"[^a-z0-9]+", "_", ascii_name).strip("_")
    if not key:
        raise ApiError(400, "English name must contain letters or numbers")
    return key[:64]


def create_waste_type(body):
    cfg = load_config()
    names, bin_type, icon = _validated_type(body, cfg)
    key = _key_for(names["en"])
    suggestion_id = body.get("suggestion_id")
    if suggestion_id is not None and (isinstance(suggestion_id, bool) or not isinstance(suggestion_id, int) or suggestion_id < 1):
        raise ApiError(400, "invalid suggestion id")
    stamp = now()
    with db() as c:
        c.execute("BEGIN IMMEDIATE")
        if c.execute("SELECT 1 FROM waste_types WHERE key=?", (key,)).fetchone():
            raise ApiError(409, "a waste type with this English name already exists")
        if suggestion_id is not None:
            suggestion = c.execute(
                "SELECT id,status FROM waste_type_suggestions WHERE id=?", (int(suggestion_id),)
            ).fetchone()
            if not suggestion:
                raise ApiError(404, "suggestion not found")
            if suggestion["status"] != "open":
                raise ApiError(409, "suggestion has already been reviewed")
        c.execute(
            "INSERT INTO waste_types(key,name,bin_type,icon,active,created,updated) VALUES(?,?,?,?,1,?,?)",
            (key, json.dumps(names, ensure_ascii=False), bin_type, icon, stamp, stamp),
        )
        if suggestion_id is not None:
            c.execute("UPDATE waste_type_suggestions SET status='approved',reviewed=? WHERE id=?", (stamp, int(suggestion_id)))
        row = c.execute("SELECT key,name,bin_type,icon,active FROM waste_types WHERE key=?", (key,)).fetchone()
    return _row_out(row)


def update_waste_type(key, body):
    cfg = load_config()
    names, bin_type, icon = _validated_type(body, cfg)
    if "active" not in body or not isinstance(body["active"], bool):
        raise ApiError(400, "active must be true or false")
    with db() as c:
        cur = c.execute(
            "UPDATE waste_types SET name=?,bin_type=?,icon=?,active=?,updated=? WHERE key=?",
            (json.dumps(names, ensure_ascii=False), bin_type, icon, int(body["active"]), now(), key),
        )
        if cur.rowcount == 0:
            raise ApiError(404, "waste type not found")
        row = c.execute("SELECT key,name,bin_type,icon,active FROM waste_types WHERE key=?", (key,)).fetchone()
    return _row_out(row)


def list_suggestions():
    with db() as c:
        rows = c.execute(
            "SELECT id,name,bin_type,note,status,created,reviewed FROM waste_type_suggestions ORDER BY "
            "CASE status WHEN 'open' THEN 0 ELSE 1 END, id DESC LIMIT 200"
        ).fetchall()
    return [dict(row) for row in rows]


def suggest_waste_type(ip, body):
    cfg = load_config()
    name = body.get("name")
    if not isinstance(name, str) or not name.strip():
        raise ApiError(400, "enter the item's name")
    name = name.strip()[:80]
    bin_type = body.get("bin")
    if bin_type not in cfg["bins"]:
        raise ApiError(400, "choose a bin type")
    note = str(body.get("note") or "").strip()[:250] or None
    recent = [stamp for stamp in _suggestions.get(ip, []) if stamp > time.time() - HOUR]
    if len(recent) >= MAX_SUGGESTIONS_PER_HOUR:
        raise ApiError(429, "too many suggestions, try again later")
    with db() as c:
        cur = c.execute(
            "INSERT INTO waste_type_suggestions(name,bin_type,note,status,created) VALUES(?,?,?,'open',?)",
            (name, bin_type, note, now()),
        )
        suggestion_id = cur.lastrowid
    recent.append(time.time())
    _suggestions[ip] = recent
    return {"id": suggestion_id, "status": "open"}


def reject_suggestion(suggestion_id):
    with db() as c:
        cur = c.execute(
            "UPDATE waste_type_suggestions SET status='rejected',reviewed=? WHERE id=? AND status='open'",
            (now(), suggestion_id),
        )
        if cur.rowcount == 0:
            exists = c.execute("SELECT 1 FROM waste_type_suggestions WHERE id=?", (suggestion_id,)).fetchone()
            if not exists:
                raise ApiError(404, "suggestion not found")
            raise ApiError(409, "suggestion has already been reviewed")
    return {"ok": True}
