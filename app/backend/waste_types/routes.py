"""Waste type and suggestion routes."""
from ..core.config import ApiError
from ..core.http import Route
from .types import create_waste_type, list_suggestions, list_waste_types, reject_suggestion, suggest_waste_type, update_waste_type


def _list(req):
    return list_waste_types(include_inactive=req.qs.get("all") == ["1"])


def _create(req):
    return create_waste_type(req.body())


def _update(req):
    return update_waste_type(req.params["key"], req.body())


def _suggestions(req):
    return list_suggestions()


def _suggest(req):
    return suggest_waste_type(req.client_address[0], req.body())


def _review_suggestion(req):
    body = req.body()
    if body.get("status") != "rejected":
        raise ApiError(400, "approve a suggestion by creating a waste type from it")
    return reject_suggestion(int(req.params["id"]))


ROUTES = [
    Route("GET", "/api/waste-types", _list, staff=lambda req: req.qs.get("all") == ["1"]),
    Route("POST", "/api/waste-types", _create, staff=True),
    Route("POST", "/api/waste-types/{key}", _update, staff=True),
    Route("GET", "/api/waste-type-suggestions", _suggestions, staff=True),
    Route("POST", "/api/waste-type-suggestions", _suggest),
    Route("POST", "/api/waste-type-suggestions/{id}", _review_suggestion, staff=True),
]
