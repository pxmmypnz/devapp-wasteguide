"""Scans domain: scan capture, staff review, taught examples, photo privacy rules. Owns tables scans and examples."""
from ..core.db import add_columns
from ..core.config import load_config
from .rules import purge_photos
from .routes import ROUTES  # noqa: F401

SCHEMA = """
CREATE TABLE IF NOT EXISTS scans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts TEXT NOT NULL,                 -- local time, ISO 8601
  location TEXT NOT NULL,
  item TEXT NOT NULL,               -- key from config.items, as the AI (or visitor) decided
  label TEXT,                       -- best matching prompt
  bin TEXT NOT NULL,                -- bin shown to the visitor
  corrected_bin TEXT,               -- set by staff review
  confidence REAL,                  -- 0..1, null when the visitor picked the bin
  source TEXT NOT NULL,             -- camera | photo | manual | app
  points INTEGER NOT NULL,
  claim_token TEXT UNIQUE,          -- legacy per-scan QR; points are now claimed per visit (visits table)
  claimed_by TEXT,
  claimed_at TEXT,
  simulated INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS examples (
  id INTEGER PRIMARY KEY AUTOINCREMENT, item TEXT NOT NULL, embedding TEXT NOT NULL,
  thumb TEXT, scan_id INTEGER, ts TEXT NOT NULL);
"""

# lat/lng: where the mobile app took the photo (source='app')
# scan_ms: item first seen by the camera -> result shown (camera scans only)
# district: the Chiang Mai district (from app/districts.geojson) the row's point is in
NEW_SCAN_COLUMNS = {"corrected_item": "TEXT", "corrected_label": "TEXT", "reviewed": "INTEGER NOT NULL DEFAULT 0", "thumb": "TEXT", "embedding": "TEXT",
                    "scan_ms": "INTEGER", "visit_id": "INTEGER",
                    "lat": "REAL", "lng": "REAL", "district": "TEXT"}

MIGRATIONS = [add_columns("scans", NEW_SCAN_COLUMNS),
              lambda c: purge_photos(c, load_config())]   # privacy: drop old photos at every start-up
