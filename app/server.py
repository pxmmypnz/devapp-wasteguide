#!/usr/bin/env python3
"""WasteGuide local server: static files + JSON API + SQLite. Standard library only.

Run:  python3 app/server.py   then open http://localhost:8000/app (mobile app) and http://localhost:8000/console (staff)
Env:  PORT (default 8000), HOST (default 0.0.0.0 so phones on the same Wi-Fi can reach the wallet page)
      SSL_CERT, SSL_KEY: paths to a certificate and key (e.g. made with mkcert) to serve HTTPS. Phones only allow
      location and camera access on HTTPS pages (or on localhost), so set these to test the mobile app on a real phone.

The code lives in backend/, one package per domain (each owns its tables, routes and logic):
  core/       config, db, geo, http (handler, route table, staff gate), domains (the one list of domains)
  scans/ bins/ reports/ checks/ dashboard/ staff/ settings/ wallet/ demo/
The settings live in app/config/*.json (one file per concern). Tools are in app/tools/.
"""
from http.server import ThreadingHTTPServer

import os
import ssl
import sys

from backend.core.config import DB_PATH, HOST, PORT, STATIC, lan_ip
from backend.core.db import init_db
from backend.core.http import Handler


def main():
    if not os.path.exists(os.path.join(STATIC, "app.html")):
        sys.exit("The web pages are not built yet. Run:  npm install  (once, needs internet)  then  npm start")
    init_db()
    srv = ThreadingHTTPServer((HOST, PORT), Handler)
    scheme = "http"
    cert, key = os.environ.get("SSL_CERT"), os.environ.get("SSL_KEY")
    if cert and key:
        ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        ctx.load_cert_chain(cert, key)
        srv.socket = ctx.wrap_socket(srv.socket, server_side=True)
        scheme = "https"
    ip = lan_ip()
    print(f"WasteGuide running.\n  Mobile app:     {scheme}://localhost:{PORT}/app\n  Staff console:  {scheme}://localhost:{PORT}/console\n"
          f"  Phones on the same Wi-Fi: {scheme}://{ip}:{PORT}/app  (location needs HTTPS on a phone, see README)\n"
          f"  Data: {DB_PATH}\nPress Ctrl+C to stop.")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")


if __name__ == "__main__":
    main()
