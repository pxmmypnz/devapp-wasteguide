"""Staff domain: console accounts and sign-in sessions. Owns tables staff and sessions."""
from .routes import ROUTES  # noqa: F401

SCHEMA = """
CREATE TABLE IF NOT EXISTS staff (             -- console accounts; created with app/tools/staff.py
  username TEXT PRIMARY KEY, pw_hash TEXT NOT NULL, created TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (        -- staff sign-ins; only a hash of the cookie token is stored
  token_hash TEXT PRIMARY KEY, username TEXT NOT NULL, created TEXT NOT NULL, expires TEXT NOT NULL);
"""
MIGRATIONS = []
