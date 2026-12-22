"""Wallet domain (v1 leftovers): wallets, reward redemptions, per-visit QR points. Owns tables wallets, redemptions, visits."""
from .routes import ROUTES  # noqa: F401

SCHEMA = """
CREATE TABLE IF NOT EXISTS wallets (id TEXT PRIMARY KEY, points INTEGER NOT NULL DEFAULT 0, created TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS redemptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT, wallet_id TEXT NOT NULL, shop_id TEXT NOT NULL,
  cost INTEGER NOT NULL, code TEXT NOT NULL, ts TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS visits (           -- one visitor's items at one station; claimed with one QR
  id INTEGER PRIMARY KEY AUTOINCREMENT, token TEXT UNIQUE NOT NULL, location TEXT NOT NULL,
  started TEXT NOT NULL, last TEXT NOT NULL, items INTEGER NOT NULL DEFAULT 0, points INTEGER NOT NULL DEFAULT 0,
  claimed_by TEXT, claimed_at TEXT);
"""
MIGRATIONS = []
