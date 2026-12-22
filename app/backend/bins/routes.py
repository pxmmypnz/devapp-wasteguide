"""Bin routes."""
from ..core.http import Route
from .bins import create_bin, list_bins, suggest_bin, update_bin


def _list(req):
    return list_bins(req.qs)


def _create(req):
    return create_bin(req.body())


def _suggest(req):
    return suggest_bin(req.client_address[0], req.body())


def _update(req):
    return update_bin(int(req.params["id"]), req.body())


ROUTES = [
    Route("GET", "/api/bins", _list, staff=lambda req: req.qs.get("all") == ["1"]),   # inactive bins are staff-only
    Route("POST", "/api/bins", _create, staff=True),
    Route("POST", "/api/bins/suggest", _suggest),   # public: a visitor adds a bin (source 'user')
    Route("POST", "/api/bins/{id}", _update, staff=True),
]
