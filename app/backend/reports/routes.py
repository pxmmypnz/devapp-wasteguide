"""Report routes."""
from ..core.config import ApiError
from ..core.http import Raw, Route
from .reports import create_report, get_report, list_reports, read_photo, set_status


def _list(req):
    return list_reports(req.qs)


def _create(req):
    return create_report(req.body(limit=3_000_000))   # may carry a photo (about 2.7 MB as base64 at most)


def _get(req):
    return get_report(int(req.params["id"]))


def _status(req):
    if req.params["action"] != "status":
        raise ApiError(404, "not found")
    return set_status(int(req.params["id"]), req.body())


def _photo(req):
    rid = req.params["id"]
    if not rid.isdigit():
        raise ApiError(404, "not found")
    return Raw(read_photo(int(rid)), "image/jpeg")


ROUTES = [
    Route("GET", "/api/reports", _list, staff=lambda req: "ids" not in req.qs),   # the app lists its own reports by id
    Route("POST", "/api/reports", _create),
    Route("GET", "/api/reports/{id}/photo", _photo, staff=True),                  # report photos are for staff only
    Route("GET", "/api/reports/{id}", _get, staff=True),
    Route("POST", "/api/reports/{id}/{action}", _status, staff=lambda req: req.params["action"] == "status"),   # change status
]
