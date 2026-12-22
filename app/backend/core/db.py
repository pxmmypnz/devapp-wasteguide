"""SQLite connections and start-up: runs every domain's SCHEMA and MIGRATIONS (the tables live in the domains)."""
import os
import sqlite3

from .config import DB_PATH


def db():
    c = sqlite3.connect(DB_PATH, timeout=10)
    c.row_factory = sqlite3.Row
    return c


def add_columns(table, columns):
    """A migration for a domain's MIGRATIONS list: add the columns ({name: type}) an older database does not have yet."""
    def migrate(c):
        have = {r["name"] for r in c.execute(f"PRAGMA table_info({table})")}
        for col, typ in columns.items():
            if col not in have:
                c.execute(f"ALTER TABLE {table} ADD COLUMN {col} {typ}")
    return migrate


def init_db():
    from .domains import DOMAINS   # imported here: the domains import this module
    os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)
    with db() as c:
        for d in DOMAINS:
            if d.SCHEMA:
                c.executescript(d.SCHEMA)
        for d in DOMAINS:
            for m in d.MIGRATIONS:
                if callable(m):
                    m(c)
                else:
                    c.execute(m)
