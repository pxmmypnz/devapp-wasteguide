# WasteGuide: running and checking it locally

This is the detailed guide. It covers the run and check steps, the phone test, staff accounts, the bin import, troubleshooting and the known limits. For the short overview, see the [README](../README.md).

Contents:

- [The flow](#the-flow)
- [Services used](#services-used)
- [Staff accounts](#staff-accounts)
- [Load real bins (once, needs internet)](#load-real-bins-once-needs-internet)
- [Command-line tools](#command-line-tools)
- [Run and check each flow](#run-and-check-each-flow)
- [Testing on a real phone](#testing-on-a-real-phone)
- [Mobile app files](#mobile-app-files)
- [Stop it, and live reload](#stop-it-and-live-reload)
- [When something goes wrong](#when-something-goes-wrong)
- [Branches](#branches)
- [Legacy classifier](#legacy-classifier)
- [Known limits](#known-limits)

## The flow

v2 changes the concept. There is no camera station and no auto-sorting hardware any more. The app works with the ordinary bins already in place. For the hackathon prototype the app is a **web app shown in a phone-sized viewport**.

1. **Sort.** The user selects an item from the managed list, then takes a photo for reference. The photo stays on the device; it is not uploaded or analyzed by AI. The item maps to yellow RECYCLE, green ORGANIC, blue GENERAL or red HAZARDOUS.
2. **Find the bin.** A map (OpenStreetMap) shows the user's position and the nearest bin that takes this type of waste, with the distance, a line to the bin and a **Directions** button that opens Google Maps for turn-by-turn walking directions.
3. **Report a problem.** At a bin, the user can report an issue: full, broken, missing, dirty or wrong bin type, with an optional photo and note. The location is filled in automatically and the report appears on the staff dashboard.

Icons and colours first, text second. Languages: TH / EN / 中文 / 한국어. Every manual sort and report is logged (material, location and time); manual sorts have no confidence score.

## Services used

| Flow | Service | Key or account |
|---|---|---|
| Sorting | User selects a waste type; photo remains local and is not analyzed or uploaded | none |
| Map | **Leaflet** (bundled from npm) with **OpenStreetMap** tiles from `tile.openstreetmap.org` | none |
| Turn-by-turn | "Directions" is a plain link that opens the Google Maps app or website. Nothing from Google is loaded in the app. | none |
| Bin locations | **OpenStreetMap** via the Overpass API (imported once), plus bins staff add in the console | none |
| Scans, bins, reports, report photos | The Python server + **SQLite** (`app/data/recycle_smart.db`, photos in `app/data/reports/`) | none |

For a local run, no API keys, accounts or billing are needed. The optional S3 photo store needs keys (see `deploy/wasteguide.env.example`).

The map needs internet for its tiles; without it the bins are still listed with distances and the app says the map pictures need internet. OpenStreetMap's tile server is free under its [tile usage policy](https://operations.osmfoundation.org/policies/tiles/) (light use, attribution shown on the map). That's fine for the prototype and demo; a real launch with many users needs a tile provider or our own tile server.

## Staff accounts

The staff console and its data need a sign-in. There is no default password: create an account on the machine that runs the server, and type the password at the prompt:

```bash
python3 app/tools/staff.py add <username>      # create an account, or reset its password
python3 app/tools/staff.py list                # show the accounts
python3 app/tools/staff.py remove <username>   # delete an account and sign it out everywhere
```

Sessions last 12 hours. After 8 failed sign-ins from one address, sign-in pauses for 15 minutes. The public app (sorting, the map, the report form and the visitor wallet) needs no sign-in. Staff-only: dashboard data, bin editing, waste-type management, suggestion review, report status and report photos. Each route says `staff=True` or not in its domain's `routes.py` (`app/backend/<domain>/routes.py`).

## Load real bins (once, needs internet)

```bash
python3 app/tools/import_osm_bins.py            # litter bins + recycling points from OpenStreetMap, area set in app/config/places.json
```

OpenStreetMap has few bins in Chiang Mai (19 in the test area, 5 recycling, 0 organic) and usually doesn't say which waste a litter bin takes (they come in as GENERAL). For the demo spot, add the real bins and their types in the console under **Bins & reports**. Visitors can also add a bin with the green **+** button on the map (`POST /api/bins/suggest`, public, limits in `app/config/bins_users.json`); it shows "Added by a user" and staff can edit or deactivate it. Run with `--dry-run` to preview, `--update` to refresh. If it says the servers are busy, try again in a few minutes.

## Command-line tools

All are in `app/tools/` and run with `python3` from the repo root (they use the local database, or `RS_DB` if set).

| Tool | What it does |
|---|---|
| `staff.py` | Staff accounts (see above) |
| `import_osm_bins.py` | Imports litter bins and recycling points from OpenStreetMap |
| `seed_sample_bins.py` | Adds labelled "Sample" bins for the demo area |
| `import_districts.py` | Imports the district boundaries (`app/districts.geojson`) used by the district map |

## Run and check each flow

```bash
npm install     # once
npm start       # builds the pages and starts the server
```

Open **http://localhost:8000/app** in Chrome or Safari on the laptop. It shows inside a phone frame (on a phone it fills the screen). Allow **location** when the browser asks. Staff console: **http://localhost:8000/console** (sign in with a staff account, see [Staff accounts](#staff-accounts)).

**1 · Sort**
1. Tap an item type (for example **Plastic bottle**), then take a photo or choose one from the gallery.
2. Expected: the photo preview and selected item/bin. The photo stays on the device; the app does not load AI or send the photo to the server.
3. Tap **Find the nearest bin**. The app logs the selected type and location metadata, then opens the map filtered to the matching bin type.
4. Check: console > **Overview** counts the manual sort under the area where it was taken ("Other area" outside the four named spots).

**2 · Find the bin**
1. From the selected item, tap **Find the nearest bin**. The filter chip is set to the mapped bin type.
2. Expected: an OpenStreetMap map ("© OpenStreetMap contributors" at the top left) with your blue dot, matching bin pins, a dashed line to the nearest suitable bin, and a card with walking minutes and distance (straight-line estimate), the types it takes and **Directions** (opens Google Maps with the walking route). Bins with an open full/broken/missing report are ranked after working ones.
3. Tap another pin or a bin in "Other bins nearby" to select it.

**3 · Report a problem**
1. On a bin card tap **Report a problem** (or the **Report** tab and pick a nearby bin, or "No bin here" to report your current spot).
2. Choose what's wrong, optionally add a photo and a note, then **Send report**.
3. Expected: "Thank you! Report #N…" and the report under **Your reports** with its status.
4. Check: console > **Bins & reports** shows it with the photo; change its status there and the app's "Your reports" list follows. On the map, that bin now shows the problem.

## Testing on a real phone

Phones only allow location (and the in-page camera) on **HTTPS** pages. The photo button still works over plain HTTP because it opens the phone's camera app, but the map can't find you. To test fully on a phone on the same Wi-Fi:

```bash
brew install mkcert && mkcert -install
mkcert -cert-file app/data/cert.pem -key-file app/data/key.pem localhost 127.0.0.1 $(ipconfig getifaddr en0)
SSL_CERT=app/data/cert.pem SSL_KEY=app/data/key.pem npm start
```

Then open the `https://<laptop-ip>:8000/app` address the server prints. The phone must trust the mkcert root (see mkcert's README, "Mobile devices").

## Mobile app files

| Part | Where |
|---|---|
| Page, styles, wiring | `app/web/mobile/app.html`, `app.css`, `ui.css`, `app.js` (shared: `app/web/shared/`) |
| Screens | `app/web/mobile/scan/`, `map/` (Leaflet map), `report/`, `reward/`, `profile/` (each with its own `.css`) |
| Location, text, shared state | `app/web/mobile/geo.js`, `strings/` (one file per area), `state.js` |
| Backend | `app/backend/waste_types/`, `bins/`, `reports/`, `core/geo.py` (+ app scans in `scans/`) |
| OSM import | `app/tools/import_osm_bins.py` |
| Areas, map centre, import box | `app/config/places.json` (`location_areas`, `map_default_center`, `osm_import_bbox`) |

New API: `GET /api/waste-types`, staff-only `POST /api/waste-types` and `POST /api/waste-types/{key}`, public `POST /api/waste-type-suggestions` with staff review, `GET /api/bins?lat=&lng=&type=&limit=`, `POST /api/bins`, `POST /api/bins/{id}`, `GET|POST /api/reports`, `GET /api/reports/{id}`, `POST /api/reports/{id}/status`, `GET /api/reports/{id}/photo`. `POST /api/scans` logs the selected item with `source: "app"` and `manual: true`, plus `lat`/`lng` when available. Photos are never included.

Any data shown before real use is labelled "simulated" or "sample".

## Stop it, and live reload

Press `Ctrl+C` in the Terminal window running the server. Your data is kept. Another port: `PORT=8080 npm start`.

For development, run `python3 app/server.py` (the API; build once with `npm run build` first) and `npm run dev` (pages with live reload at http://localhost:5173) in two windows, and edit files in `app/web/`.

## When something goes wrong

| Problem | Fix |
|---|---|
| "Cannot reach the WasteGuide server" | The server isn't running. Run `npm start`. |
| "The web pages are not built yet" | Run `npm install` once, then `npm start`. |
| `Address already in use` | An old server is still running. Press `Ctrl+C` in its window, or use `PORT=8080 npm start`. |
| Camera blocked | Allow the camera for the site in the browser, or use **Choose from gallery**. |
| Map shows no pictures | The map tiles need internet. |
| The map has no matching bin | Add/import a bin location that accepts the selected bin type, then retry. Sample locations can be loaded with `python3 app/tools/seed_sample_bins.py`. |
| Start from zero | Stop the server, delete `app/data/recycle_smart.db`, start again (re-run the bin import). |

## Branches

- `main` and `v1`: the camera-station concept (kiosk).
- `v2`: this concept (mobile app). The kiosk is removed on this branch.

## Legacy classifier

The MobileCLIP-S0 assets and classifier code remain in the repository for historical work, but the current app does not load them. Waste-type names and bin mappings are seeded from `app/config/items.json` into SQLite. Staff manage active types in the console; visitors can suggest additions for approval. Existing historical AI scans and the review tab are retained, but they are not part of the manual sorting flow.

## Known limits

- Manual sorting depends on the visitor choosing the correct item; no classifier confidence is produced.
- Staff accounts are local to the database. Sign-in is only as safe as the HTTPS in front of the server: set `SSL_CERT` and `SSL_KEY` (or `COOKIE_SECURE=1`) so the session cookie is sent only over HTTPS.
- The visitor wallet and its points are v1 leftovers and are not protected. The app's own-report list (`/api/reports?ids=`) is public, so anyone who knows a report number can read that report. Accounts for visitors would fix that.
- The visitor wallet and partner shops are optional legacy/stretch features. Sample data must remain labelled as sample.
- The map shows a straight line to the bin; real walking directions open in Google Maps.
- OpenStreetMap's free tile server is for light use only.
