"""Settings domain: station name and location, and the public GET /api/config. Owns table settings."""
from .routes import ROUTES  # noqa: F401

SCHEMA = """
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
"""
MIGRATIONS = []
