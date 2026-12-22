"""Checks domain: bin checks (a visitor photographs the bin before throwing an item in). Owns table bin_checks."""
from ..core.db import add_columns
from .routes import ROUTES  # noqa: F401

SCHEMA = """
CREATE TABLE IF NOT EXISTS bin_checks (         -- a visitor photographed the bin they were about to use
  id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL, item TEXT NOT NULL,
  expected_bin TEXT NOT NULL,                   -- the bin the item goes in (from config)
  seen_bin TEXT NOT NULL,                       -- the bin the AI saw in the photo
  correct INTEGER NOT NULL, confidence REAL, co2_g REAL NOT NULL DEFAULT 0, lat REAL, lng REAL);
"""
MIGRATIONS = [add_columns("bin_checks", {"district": "TEXT", "simulated": "INTEGER NOT NULL DEFAULT 0",
                                     "wallet": "TEXT", "points": "INTEGER NOT NULL DEFAULT 0"})]
