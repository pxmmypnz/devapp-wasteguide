"""Settings and config routes."""
import os

from ..core.config import PORT, lan_ip, load_config
from ..core.http import Route
from ..waste_types.types import merge_waste_types
from .settings import get_settings, save_settings


def _config(req):
    cfg = merge_waste_types(load_config())
    for item in cfg["items"].values():
        item.pop("prompts", None)
    cfg.pop("background_prompts", None)
    cfg["lan_url"] = f"{'https' if os.environ.get('SSL_CERT') else 'http'}://{lan_ip()}:{PORT}"
    cfg["settings"] = get_settings()
    return cfg


def _get(req):
    return get_settings()


def _save(req):
    return save_settings(req.body())


ROUTES = [
    Route("GET", "/api/config", _config),
    Route("GET", "/api/settings", _get, staff=True),
    Route("POST", "/api/settings", _save, staff=True),
]
