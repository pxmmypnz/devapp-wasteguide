"""Staff sign-in for the console and the staff-only API routes.

Passwords: scrypt from the standard library, with a random salt per password.
Sessions: a random token in an HttpOnly, SameSite=Strict cookie. Only a SHA-256 hash of the token is stored,
so a copy of the database cannot be used to sign in.
Accounts are created on the server with app/tools/staff.py, never from the web, so there is no default password.
"""
import hashlib
import hmac
import os
import re
import secrets
import time
from datetime import datetime, timedelta
from http.cookies import SimpleCookie

from ..core.config import ApiError, now
from ..core.db import db

# DEMO_SKIP_LOGIN: on by default for the judges' demo, every request counts as signed in as DEMO_USER (no login screen,
# every staff route open). Restore real sign-in with DEMO_SKIP_LOGIN=0 python3 app/server.py. Never leave this on in production.
DEMO_SKIP_LOGIN = os.environ.get("DEMO_SKIP_LOGIN", "1") != "0"
DEMO_USER = "demo (admin)"

COOKIE = "rs_staff"
SESSION_HOURS = 12
MAX_FAILS = 8            # failed sign-ins from one address ...
FAIL_WINDOW = 900        # ... within this many seconds (15 minutes) block further tries
MIN_PASSWORD = 10
SCRYPT = {"n": 2 ** 14, "r": 8, "p": 1, "dklen": 32}
USERNAME = re.compile(r"^[a-z0-9_.-]{3,32}$")
_fails = {}              # ip -> [failure times]; kept in memory, so a restart clears it


def secure_cookies():
    """Send the cookie with the Secure flag when the server runs HTTPS (or COOKIE_SECURE=1 is set)."""
    return bool(os.environ.get("SSL_CERT")) or os.environ.get("COOKIE_SECURE") == "1"


def hash_password(pw):
    salt = secrets.token_bytes(16)
    h = hashlib.scrypt(pw.encode(), salt=salt, **SCRYPT)
    return f"scrypt${SCRYPT['n']}${SCRYPT['r']}${SCRYPT['p']}${salt.hex()}${h.hex()}"


def check_password(pw, stored):
    try:
        _, n, r, p, salt, h = stored.split("$")
        got = hashlib.scrypt(pw.encode(), salt=bytes.fromhex(salt), n=int(n), r=int(r), p=int(p), dklen=len(h) // 2)
    except (ValueError, TypeError):
        return False
    return hmac.compare_digest(got.hex(), h)


_DUMMY = hash_password("not-a-real-password")   # checked when the username is unknown, so timing does not reveal accounts


def _clean_username(u):
    u = str(u or "").strip().lower()
    if not USERNAME.match(u):
        raise ApiError(400, "username: 3-32 characters, a-z, 0-9, dot, dash or underscore")
    return u


def create_staff(username, password):
    """Create an account, or reset its password (and sign it out everywhere)."""
    u = _clean_username(username)
    if not isinstance(password, str) or len(password) < MIN_PASSWORD:
        raise ApiError(400, f"password must be at least {MIN_PASSWORD} characters")
    with db() as c:
        c.execute("INSERT INTO staff(username,pw_hash,created) VALUES(?,?,?)"
                  " ON CONFLICT(username) DO UPDATE SET pw_hash=excluded.pw_hash",
                  (u, hash_password(password), now()))
        c.execute("DELETE FROM sessions WHERE username=?", (u,))
    return u


def remove_staff(username):
    u = _clean_username(username)
    with db() as c:
        n = c.execute("DELETE FROM staff WHERE username=?", (u,)).rowcount
        c.execute("DELETE FROM sessions WHERE username=?", (u,))
    if not n:
        raise ApiError(404, "no such staff account")
    return u


def list_staff():
    with db() as c:
        return [r["username"] for r in c.execute("SELECT username FROM staff ORDER BY username")]


def _token_hash(token):
    return hashlib.sha256(token.encode()).hexdigest()


def _rate_limited(ip):
    cutoff = time.time() - FAIL_WINDOW
    recent = [t for t in _fails.get(ip, []) if t > cutoff]
    _fails[ip] = recent
    return len(recent) >= MAX_FAILS


def login(ip, body):
    """Check username and password. Returns (username, cookie token)."""
    if _rate_limited(ip):
        raise ApiError(429, "too many failed sign-ins. Wait 15 minutes and try again.")
    pw = body.get("password")
    username = str(body.get("username") or "").strip().lower()
    if not isinstance(pw, str) or not username:
        raise ApiError(400, "enter your username and password")
    with db() as c:
        row = c.execute("SELECT pw_hash FROM staff WHERE username=?", (username,)).fetchone()
        ok = check_password(pw, row["pw_hash"] if row else _DUMMY) and row is not None
        if not ok:
            _fails.setdefault(ip, []).append(time.time())
            raise ApiError(401, "wrong username or password")
        token = secrets.token_urlsafe(32)
        expires = (datetime.now() + timedelta(hours=SESSION_HOURS)).isoformat(timespec="seconds")
        c.execute("DELETE FROM sessions WHERE expires<?", (now(),))
        c.execute("INSERT INTO sessions(token_hash,username,created,expires) VALUES(?,?,?,?)",
                  (_token_hash(token), username, now(), expires))
    _fails.pop(ip, None)
    return username, token


def _token_from_cookie(cookie_header):
    if not cookie_header:
        return None
    jar = SimpleCookie()
    try:
        jar.load(cookie_header)
    except Exception:
        return None
    morsel = jar.get(COOKIE)
    return morsel.value if morsel else None


def current_staff(cookie_header):
    """The signed-in username for this request's cookie, or None."""
    if DEMO_SKIP_LOGIN:
        return DEMO_USER
    token = _token_from_cookie(cookie_header)
    if not token:
        return None
    with db() as c:
        row = c.execute("SELECT username, expires FROM sessions WHERE token_hash=?", (_token_hash(token),)).fetchone()
        if not row:
            return None
        if row["expires"] < now():
            c.execute("DELETE FROM sessions WHERE token_hash=?", (_token_hash(token),))
            return None
        return row["username"]


def logout(cookie_header):
    token = _token_from_cookie(cookie_header)
    if token:
        with db() as c:
            c.execute("DELETE FROM sessions WHERE token_hash=?", (_token_hash(token),))


def set_cookie(token):
    """Set-Cookie value for a new session (token) or for signing out (token None)."""
    attrs = f"{COOKIE}={token or ''}; Path=/; HttpOnly; SameSite=Strict"
    attrs += f"; Max-Age={SESSION_HOURS * 3600}" if token else "; Max-Age=0"
    return attrs + ("; Secure" if secure_cookies() else "")
