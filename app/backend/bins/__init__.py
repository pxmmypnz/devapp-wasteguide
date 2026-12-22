"""Bins domain: bin locations (from OpenStreetMap, staff or visitors). Owns table bins."""
from .routes import ROUTES  # noqa: F401

SCHEMA = """
CREATE TABLE IF NOT EXISTS bins (             -- real bin locations: imported from OpenStreetMap, added by staff or by visitors
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, lat REAL NOT NULL, lng REAL NOT NULL,
  types TEXT NOT NULL,                        -- comma list of config.bins keys this bin accepts, e.g. "recycle,general"
  source TEXT NOT NULL,                       -- osm | staff | user (added by a visitor) | sample (demo)
  osm_id TEXT UNIQUE,                         -- e.g. node/123456 for imported bins
  note TEXT, active INTEGER NOT NULL DEFAULT 1, created TEXT NOT NULL, updated TEXT NOT NULL);
"""
MIGRATIONS = []
