"""Bin check routes."""
from ..core.http import Route
from .bin_checks import create_bin_check


def _create(req):
    return create_bin_check(req.body())


ROUTES = [Route("POST", "/api/bin-checks", _create)]
