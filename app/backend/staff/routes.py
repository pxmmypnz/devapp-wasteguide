"""Sign-in routes. (The staff gate itself is in core/http.py: it asks current_staff() from here.)"""
from ..core.config import ApiError
from ..core.http import Route
from .auth import current_staff, login, logout, set_cookie


def _login(req):
    user, token = login(req.client_address[0], req.body())
    req.cookie_out = set_cookie(token)
    return {"username": user}


def _logout(req):
    logout(req.headers.get("Cookie"))
    req.cookie_out = set_cookie(None)
    return {"ok": True}


def _me(req):
    user = current_staff(req.headers.get("Cookie"))
    if not user:
        raise ApiError(401, "not signed in")
    return {"username": user}


ROUTES = [
    Route("POST", "/api/login", _login),
    Route("POST", "/api/logout", _logout),
    Route("GET", "/api/me", _me),
]
