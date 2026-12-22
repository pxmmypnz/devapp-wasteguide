"""Staff-managed waste types and public type suggestions."""
from .routes import ROUTES  # noqa: F401
from .types import seed_waste_types

SCHEMA = """
CREATE TABLE IF NOT EXISTS waste_types (
  key TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  bin_type TEXT NOT NULL,
  icon TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created TEXT NOT NULL,
  updated TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS waste_type_suggestions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  bin_type TEXT NOT NULL,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'open',
  created TEXT NOT NULL,
  reviewed TEXT
);
CREATE INDEX IF NOT EXISTS idx_waste_type_suggestions_status
  ON waste_type_suggestions(status, created);
"""
MIGRATIONS = [seed_waste_types]
