"""Dashboard, stats and district-boundary routes."""
from ..core.config import ApiError
from ..core.http import Route
from .dashboard import dashboard
from .districts import geojson
from .insights import insights
from .stats import stats


def _stats(req):
    days = int(req.qs.get("days", ["1"])[0])
    if days not in (1, 7, 30):
        raise ApiError(400, "days must be 1, 7 or 30")
    return stats(days, req.qs.get("sim", ["1"])[0] != "0")


def _dashboard(req):
    days = int(req.qs.get("days", ["7"])[0])
    if days not in (1, 7, 30):
        raise ApiError(400, "days must be 1, 7 or 30")
    return dashboard(days, req.qs.get("sim", ["0"])[0] == "1")


def _insights(req):
    days = int(req.qs.get("days", ["7"])[0])
    if days not in (1, 7, 30):
        raise ApiError(400, "days must be 1, 7 or 30")
    return insights(days, req.qs.get("sim", ["0"])[0] == "1")


def _districts(req):
    gj = geojson()
    if gj is None:
        raise ApiError(404, "no district boundaries (run app/tools/import_districts.py)")
    return gj


ROUTES = [
    Route("GET", "/api/stats", _stats, staff=True),
    Route("GET", "/api/dashboard", _dashboard, staff=True),
    Route("GET", "/api/insights", _insights, staff=True),
    Route("GET", "/api/geo/districts", _districts),
]
