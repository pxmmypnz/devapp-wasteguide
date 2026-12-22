"""Rules shared by scans and the database: review, photo privacy, input checks, item -> bin."""
import json
from datetime import datetime, timedelta

from ..core.config import ApiError


def needs_review(cfg, confidence):
    """A scan needs staff review when the AI was unsure or the visitor picked the bin."""
    return confidence is None or confidence < float(cfg["review_below"])


def purge_photos(c, cfg):
    """Privacy: keep scan photos only while they wait for review, and never past photo_retention_days."""
    cutoff = (datetime.now() - timedelta(days=int(cfg.get("photo_retention_days", 7)))).isoformat(timespec="seconds")
    c.execute("UPDATE scans SET thumb=NULL WHERE thumb IS NOT NULL AND"
              " (reviewed=1 OR (confidence IS NOT NULL AND confidence>=?) OR ts<?)", (float(cfg["review_below"]), cutoff))


def clean_embedding(e):
    if e is None:
        return None
    if not isinstance(e, list) or not 64 <= len(e) <= 2048 or not all(isinstance(x, (int, float)) for x in e):
        raise ApiError(400, "bad embedding")
    return json.dumps([round(float(x), 5) for x in e])


def clean_thumb(t):
    if t is None:
        return None
    if not isinstance(t, str) or not t.startswith("data:image/jpeg;base64,") or len(t) > 200_000:
        raise ApiError(400, "bad thumbnail")
    return t


def item_bin(cfg, item, fallback=None):
    if item not in cfg["items"]:
        raise ApiError(400, "unknown item")
    b = cfg["items"][item]["bin"] or fallback
    if b not in cfg["bins"]:
        raise ApiError(400, "bin required for this item")
    return b
