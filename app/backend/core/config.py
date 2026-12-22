"""Paths, settings from the environment, the merged config (app/config/*.json), and small shared helpers."""
import json
import os
import socket
from datetime import datetime

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))  # the app/ folder
CONFIG_DIR = os.path.join(ROOT, "config")
STATIC = os.path.join(ROOT, "dist")                    # pages built by Vite from app/web (npm run build)
VENDOR = os.path.join(ROOT, "web", "public", "vendor")  # model, transformers.js, fonts: served as-is at /vendor/


DB_PATH = os.environ.get("RS_DB") or os.path.join(ROOT, "data", "recycle_smart.db")  # RS_DB: use another database file (tests)
PORT = int(os.environ.get("PORT", "8000"))
HOST = os.environ.get("HOST", "0.0.0.0")


def load_config():
    """Merge app/config/*.json (one file per concern) into one dict. A key may live in one file only."""
    cfg = {}
    for name in sorted(os.listdir(CONFIG_DIR)):
        if not name.endswith(".json"):
            continue
        with open(os.path.join(CONFIG_DIR, name), encoding="utf-8") as f:
            part = json.load(f)
        dup = cfg.keys() & part.keys()
        if dup:
            raise ValueError(f"config/{name}: keys already defined in another config file: {sorted(dup)}")
        cfg.update(part)
    return cfg


def now():
    return datetime.now().isoformat(timespec="seconds")


def lan_ip():
    """Best guess at this machine's Wi-Fi/LAN address (no packets are sent)."""
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("10.255.255.255", 1))
        return s.getsockname()[0]
    except OSError:
        return "127.0.0.1"
    finally:
        s.close()


class ApiError(Exception):
    def __init__(self, status, msg, **extra):
        super().__init__(msg)
        self.status, self.msg, self.extra = status, msg, extra   # extra: more JSON fields for the reply (e.g. the bin in a 409)
