"""Reports domain: problem reports about bins, with an optional photo (app/data/reports/). Owns table reports."""
from ..core.db import add_columns
from .routes import ROUTES  # noqa: F401

SCHEMA = """
CREATE TABLE IF NOT EXISTS reports (          -- problems users report about a bin (or a place with no bin)
  id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL, bin_id INTEGER,
  type TEXT NOT NULL,                         -- full | broken | missing | dirty | wrong_type | other
  note TEXT, photo TEXT,                      -- photo: file name in data/reports/
  lat REAL, lng REAL, accuracy_m INTEGER,
  status TEXT NOT NULL DEFAULT 'open',        -- open | in_progress | resolved
  updated TEXT NOT NULL);
"""
# district: the Chiang Mai district the report's point is in; simulated: sample data
MIGRATIONS = [add_columns("reports", {"district": "TEXT", "simulated": "INTEGER NOT NULL DEFAULT 0"})]
