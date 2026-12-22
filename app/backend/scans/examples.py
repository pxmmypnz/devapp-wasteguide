"""Taught examples: scans staff confirmed, which the mobile app's AI matches first."""
import json

from ..core.config import ApiError, now
from ..core.db import db


def add_example(c, item, embedding, thumb, scan_id):
    cur = c.execute("INSERT INTO examples(item,embedding,thumb,scan_id,ts) VALUES(?,?,?,?,?)", (item, embedding, thumb, scan_id, now()))
    return cur.lastrowid


def list_examples(meta):
    with db() as c:
        if meta:
            return [dict(r) for r in c.execute("SELECT id,item,thumb,ts,scan_id FROM examples ORDER BY id DESC")]
        return [{"id": r["id"], "item": r["item"], "embedding": json.loads(r["embedding"])}
                for r in c.execute("SELECT id,item,embedding FROM examples")]


def delete_example(eid):
    with db() as c:
        if not c.execute("DELETE FROM examples WHERE id=?", (eid,)).rowcount:
            raise ApiError(404, "example not found")
    return {"ok": True}


def examples_version():
    with db() as c:
        r = c.execute("SELECT COUNT(*) n, COALESCE(MAX(id),0) m FROM examples").fetchone()
    return f"{r['n']}-{r['m']}"
