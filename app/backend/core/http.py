"""HTTP: the request handler, the route table, the staff gate, static files and page aliases.

Domains declare their own routes (a Route list in each domain package); this file only matches and serves them."""
import json
import os
import sys
import traceback
from dataclasses import dataclass
from http.server import SimpleHTTPRequestHandler
from typing import Callable, Union
from urllib.parse import parse_qs, urlparse

from .config import STATIC, VENDOR, ApiError

PAGES = {"/": "/app.html", "/app": "/app.html", "/console": "/console.html", "/wallet": "/wallet.html"}


@dataclass
class Route:
    """One API route. path may hold {name} segments (each matches one path segment, read from request.params).
    handler(request) returns a JSON-able object (or Raw), and may raise ApiError.
    staff: True = needs a staff sign-in; or a function(request) -> bool for rules that depend on the query string."""
    method: str
    path: str
    handler: Callable
    staff: Union[bool, Callable] = False

    def needs_staff(self, request):
        return self.staff(request) if callable(self.staff) else self.staff


@dataclass
class Raw:
    """A non-JSON answer (a photo): returned by a handler instead of an object."""
    data: bytes
    content_type: str


_routes = None


def all_routes():
    global _routes
    if _routes is None:
        from .domains import DOMAINS   # imported here: the domains import this module
        _routes = [r for d in DOMAINS for r in d.ROUTES]
    return _routes


def find_route(method, path):
    """The first Route matching method and path, and its {name} parts: (route, params) or (None, {})."""
    parts = path.split("/")
    for r in all_routes():
        want = r.path.split("/")
        if r.method != method or len(want) != len(parts):
            continue
        params = {}
        for w, got in zip(want, parts):
            if w.startswith("{") and w.endswith("}"):
                params[w[1:-1]] = got
            elif w != got:
                break
        else:
            return r, params
    return None, {}


def current_staff(cookie_header):
    from ..staff.auth import current_staff as check   # imported here: the staff domain imports this module
    return check(cookie_header)


class Handler(SimpleHTTPRequestHandler):
    cookie_out = None   # Set-Cookie for this response, when signing in or out
    qs = {}             # the parsed query string and the {name} parts of the path, set by route()
    params = {}

    def __init__(self, *a, **kw):
        super().__init__(*a, directory=STATIC, **kw)

    def log_message(self, fmt, *args):
        # args[0] is the request line for normal logs, but an HTTPStatus for error logs (e.g. a 404 for /favicon.ico).
        # Treating it as a string crashed the handler and the browser got an empty reply.
        line = str(args[0]) if args else ""
        if "/api/" in line:
            sys.stderr.write("%s %s\n" % (self.log_date_time_string(), fmt % args))

    def translate_path(self, path):
        # /vendor/... comes straight from app/web/public/vendor (not copied into dist). Reuses the standard path checks.
        if urlparse(path).path.startswith("/vendor/"):
            saved, self.directory = self.directory, os.path.dirname(VENDOR)
            try:
                return super().translate_path(path)
            finally:
                self.directory = saved
        return super().translate_path(path)

    def end_headers(self):
        p = self.path
        self.send_header("Cache-Control", "no-store" if p.startswith("/api/") else
                         "public, max-age=86400" if p.startswith("/vendor/") else "no-cache")
        super().end_headers()

    def guess_type(self, path):
        if str(path).endswith((".mjs", ".js")):
            return "text/javascript"
        if str(path).endswith(".wasm"):
            return "application/wasm"
        return super().guess_type(path)

    def send_json(self, obj, status=200):
        data = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        if self.cookie_out:
            self.send_header("Set-Cookie", self.cookie_out)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def body(self, limit=400_000):
        n = int(self.headers.get("Content-Length") or 0)
        if n > limit:
            raise ApiError(413, "too large")
        try:
            body = json.loads(self.rfile.read(n) or b"{}")
        except json.JSONDecodeError:
            raise ApiError(400, "bad json")
        if not isinstance(body, dict):
            raise ApiError(400, "body must be a JSON object")
        return body

    def route(self, method):
        u = urlparse(self.path)
        p, self.qs = u.path.rstrip("/") or "/", parse_qs(u.query)
        route, self.params = find_route(method, p)
        if route is None:
            if method == "DELETE" and not current_staff(self.headers.get("Cookie")):
                raise ApiError(401, "sign in as staff first")   # as before: any DELETE needs staff, even on an unknown path
            raise ApiError(404, "not found")
        if route.needs_staff(self) and not current_staff(self.headers.get("Cookie")):
            raise ApiError(401, "sign in as staff first")
        return route.handler(self)

    def handle_api(self, method):
        try:
            out = self.route(method)
            if isinstance(out, Raw):
                self.send_response(200)
                self.send_header("Content-Type", out.content_type)
                self.send_header("Content-Length", str(len(out.data)))
                self.end_headers()
                self.wfile.write(out.data)
            else:
                self.send_json(out)
        except ApiError as e:
            self.send_json({"error": e.msg, **e.extra}, e.status)
        except (ValueError, TypeError) as e:
            self.send_json({"error": f"bad request: {e}"}, 400)
        except Exception:  # anything unexpected: answer 500 instead of dropping the connection, and log it
            traceback.print_exc()
            self.send_json({"error": "server error"}, 500)

    def do_GET(self):
        p = urlparse(self.path).path
        if p.startswith("/api/"):
            return self.handle_api("GET")
        if p.startswith("/claim/"):  # QR target: forward to the wallet page with the token
            self.send_response(302)
            self.send_header("Location", "/wallet.html?claim=" + p.split("/", 2)[2])
            self.end_headers()
            return
        key = p.rstrip("/") or "/"
        if key in PAGES:
            self.path = PAGES[key] + ("?" + urlparse(self.path).query if urlparse(self.path).query else "")
        return super().do_GET()

    def do_POST(self):
        self.handle_api("POST")

    def do_DELETE(self):
        self.handle_api("DELETE")
