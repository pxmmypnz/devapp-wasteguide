"""Sample-data routes (staff only)."""
from ..core.http import Route
from .demo import add_demo_data, remove_demo_data


def _add(req):
    return add_demo_data()


ROUTES = [
    Route("POST", "/api/demo-data", _add, staff=True),
    Route("DELETE", "/api/demo-data", lambda req: remove_demo_data(), staff=True),
]
