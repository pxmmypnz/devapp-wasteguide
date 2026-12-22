"""Station settings (name, location) stored in the database."""
from ..core.config import ApiError, load_config
from ..core.db import db


def get_settings():
    cfg = load_config()
    s = {"station_name": "Station 01", "location": cfg["locations"][0]}
    with db() as c:
        s.update({r["key"]: r["value"] for r in c.execute("SELECT key, value FROM settings")})
    if s["location"] not in cfg["locations"]:
        s["location"] = cfg["locations"][0]
    return s


def save_settings(body):
    cfg = load_config()
    upd = {}
    if "location" in body:
        if body["location"] not in cfg["locations"]:
            raise ApiError(400, "unknown location")
        upd["location"] = body["location"]
    if "station_name" in body:
        name = str(body["station_name"]).strip()[:40]
        if not name:
            raise ApiError(400, "station name required")
        upd["station_name"] = name
    with db() as c:
        for k, v in upd.items():
            c.execute("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", (k, v))
    return get_settings()
