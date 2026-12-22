"""Scan and taught-example routes."""
from ..core.config import ApiError
from ..core.http import Route
from .examples import delete_example, list_examples
from .scans import create_scan, list_scans, review_scan


def _list(req):
    return list_scans(req.qs)


def _create(req):
    return create_scan(req.body())


def _review(req):
    action = req.params["action"]
    if action not in ("correct", "confirm"):
        raise ApiError(404, "not found")
    return review_scan(int(req.params["id"]), req.body(), confirm=action == "confirm")


def _examples(req):
    return list_examples(req.qs.get("meta", ["0"])[0] == "1")


def _delete_example(req):
    return delete_example(int(req.params["id"]))


ROUTES = [
    Route("GET", "/api/scans", _list, staff=True),
    Route("POST", "/api/scans", _create),                                   # the app saves a scan: public
    Route("POST", "/api/scans/{id}/{action}", _review, staff=True),         # review: correct | confirm
    Route("GET", "/api/examples", _examples, staff=lambda req: req.qs.get("meta") == ["1"]),   # the app reads them without meta
    Route("DELETE", "/api/examples/{id}", _delete_example, staff=True),
]
