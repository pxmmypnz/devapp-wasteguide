# WasteGuide: deployment plan

Status: the deploy is built and in use for the prototype. The demo runs on a temporary public link (a Cloudflare quick tunnel) while the team tests it. No domain and no Caddy are used. The open items are listed in section 4. Last reviewed 2026-12-03 on the `v2` branch.

## 1. What we are deploying

One Python process (`app/server.py`, standard library plus boto3 for optional S3 photos) that serves:

- the built pages from `app/dist` (the mobile app `/app`, the staff console `/console`, the points page `/wallet`), built by Vite;
- the JSON API under `/api/...`;
- the in-browser AI model and its files from `app/web/public/vendor` (about 110 MB, committed in git).

Data lives on disk, outside the code:

| What | Where | Notes |
|---|---|---|
| SQLite database (scans, bins, reports, wallets, staff accounts, sessions) | `RS_DB` (in the container: `/data/recycle_smart.db`) | Gitignored. Created on first start. |
| Report photos | `reports/` next to the database, or an S3-compatible bucket when `S3_BUCKET` is set | Gitignored. |

Phones only allow location and camera on HTTPS (or localhost), so a public URL needs a certificate. The app is not a PWA yet, so there is no install step.

## 2. What is built

```
git push to v2 (or "Run workflow" by hand)
   -> GitHub Actions (.github/workflows/deploy.yml): build the Docker image, sign in to AWS with OIDC
   -> Amazon ECR: the image, tagged with the commit and "latest"
   -> AWS Systems Manager (no SSH port) runs deploy/remote-deploy.sh on the EC2 instance
   -> the container listens on 127.0.0.1:8000 and the data folder is mounted at /data
   -> health check on /api/config; if it fails, the previous image is put back
```

- **Image:** `Dockerfile` (Node build stage, Python runtime). `.dockerignore` keeps local data, media and docs out of it.
- **Settings:** `/etc/wasteguide.env` on the instance, root-only, never in git. Start from `deploy/wasteguide.env.example`. The container sets `COOKIE_SECURE=1`.
- **Public link:** `deploy/demo-up.sh` is the manual path used for the demo. Run on the instance, it starts the container and a Cloudflare quick tunnel, which gives a temporary HTTPS address. The address changes when the tunnel restarts, so it is for testing, not for a permanent site.
- **Staff accounts:** created on the server with `tools/staff.py` (the password is typed at the prompt).

## 3. Decisions for later

1. **Permanent address:** a domain with a proper HTTPS setup, or keep the tunnel for demos only.
2. **Public or private:** public for judges and testers with the staff console behind sign-in, or a private link only.
3. **Judges' staff access:** one shared demo account whose password is sent privately, not printed in slides.
4. **Live data:** real bins from OpenStreetMap (`app/tools/import_osm_bins.py`) plus the demo-spot bins added in the console. Sample history for the dashboard, labelled "simulated" (`app/backend/demo/demo.py`).
5. **Who holds the server login and the cloud account** (one named person plus one backup).

## 4. Open items before a wider launch

| Item | Why | Where |
|---|---|---|
| `DEMO_SKIP_LOGIN` defaults to on in the code | The container and the env example set it to 0, but a bare `python3 app/server.py` leaves every staff route open. | `app/backend/staff/auth.py` |
| `/api/config` returns `lan_url` (the server's LAN address) | Nothing in the web app reads it. On a public server it leaks the internal address. | `app/backend/settings/routes.py` |
| Privacy (PDPA) | The app stores report photos, coordinates, scan history and wallet IDs. It needs a short privacy notice, a contact for deletion requests and a retention rule. | policy, not code |
| Rate limits | Staff sign-in and bin suggestions are limited. Scan, bin check and report routes are not. | `app/backend` |
| Map tiles | The free OpenStreetMap tile server is for light use ([policy](https://operations.osmfoundation.org/policies/tiles/)). A real launch needs its own tile provider. | `app/web/mobile/map/` |
| Backups | The database and photos are on one disk. Copy them off the instance and test one restore. | instance |

## 5. Check after a deploy

On a real phone on mobile data, not Wi-Fi:

- `https://<address>/app` loads with a padlock. The location prompt appears and the map centres on you. The camera opens and a photo gets a result.
- A bin check updates points. A bin report with a photo is saved and appears in the console.
- `https://<address>/console` shows the sign-in form, and `/api/dashboard` returns 401 without a cookie.
- From outside, port 8000 does not answer.

## 6. Risks

| Risk | Likelihood | Mitigation |
|---|---|---|
| Staff routes open because `DEMO_SKIP_LOGIN` is on | High if forgotten | Keep `DEMO_SKIP_LOGIN=0` in the env file and check `/api/dashboard` after each deploy. |
| Database or photos lost if the instance is rebuilt | Medium | Backups and a tested restore. |
| The tunnel address changes when it restarts | High | Re-run `deploy/demo-up.sh` and share the new link. |
| OpenStreetMap import blocked or slow | Medium | Run it early. If it fails, add the bins by hand in the console. |

## 7. Options considered

These were weighed before the deploy was built. They were not chosen.

| Option | Fit | What it would take |
|---|---|---|
| A. Small Linux VM with Caddy and systemd | Keeps data on one disk we control. Caddy gets a free Let's Encrypt certificate for a domain. Python would bind to 127.0.0.1 only, with one release folder per deploy and a symlink for rollback. | A domain, about half a day of setup, a deploy script, and Caddy in front. The Caddyfile example was removed from the repo when the tunnel was chosen. |
| B. Platform host (Railway or Render) with a persistent volume | Less server work. | Check the volume survives redeploys. Less control over the Python process. |
| C. Laptop with a Cloudflare quick tunnel | A stopgap that gives an HTTPS URL in minutes. | The laptop must stay on and awake, and the URL changes on every restart. |

What we use now is a container on EC2 (rolled out by CI) with the Cloudflare quick tunnel from option C in front of it, instead of Caddy.
