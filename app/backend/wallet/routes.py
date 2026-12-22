"""Wallet and visit routes (all public)."""
from ..core.http import Route
from .visits import visit_status
from .wallet import claim, get_wallet, new_wallet, redeem


ROUTES = [
    Route("POST", "/api/wallets", lambda req: new_wallet()),
    Route("GET", "/api/wallets/{id}", lambda req: get_wallet(req.params["id"])),
    Route("GET", "/api/visits/{id}", lambda req: visit_status(req.params["id"])),
    Route("POST", "/api/claim", lambda req: claim(req.body())),
    Route("POST", "/api/redeem", lambda req: redeem(req.body())),
]
