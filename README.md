# WasteGuide

WasteGuide is a mobile web app that helps tourists in Chiang Mai sort their waste. It was built for the CMU Zero-Waste Hackathon 2026, challenge C01 (Digital and Waste-Smart Tourism).

## What it does

There is no hardware. The app works with the ordinary bins already in place.

1. **Choose the waste type and take a photo.** Visitors select the item from the managed list. The photo stays on the device; the active sorting flow does not use AI or upload the photo.
2. **Find a matching bin.** The selected waste type maps to one of the four bin types. The map selects the nearest matching bin and provides a link to Google Maps for directions.
3. **Report a problem.** At a bin, visitors can report that it is full, broken, missing, dirty or the wrong type. The location is filled in automatically.

Visitors can suggest missing waste types for staff review and add bin locations on the map. Staff manage waste types, bin locations and reports in the console. The app also has a rewards screen with sample partner shops. Data that is not real yet is labelled "simulated" or "sample".

The interface uses icons and colours first, and text second. It is available in Thai, English, Chinese and Korean.

## The four bins

| Bin | Colour | Takes |
|---|---|---|
| RECYCLE | Yellow | Bottles, cans |
| ORGANIC | Green | Food, peels |
| GENERAL | Blue | Everything else |
| HAZARDOUS | Red | Batteries, light bulbs and tubes, aerosol cans, household chemicals |

The colours follow the Thai four-colour bin scheme.

## How it works

```
+------------------------------+      +------------------------------+
| Mobile app (phone)           |      | Staff console (laptop)       |
| app/web/mobile               |      | app/web/console              |
| Waste types + local photo    |      | Overview, Districts,         |
| Nearest-bin map              |      | Reports, Bins, Waste types   |
+------------------------------+      +------------------------------+
               |                                     |
               +------------------+------------------+
                                  |
                                  v
+----------------------------------------------------------------+
| Python server (app/server.py)                                  |
| standard library only, one route table per domain              |
+----------------------------------------------------------------+
               |                                     |
               v                                     v
+------------------------------+      +------------------------------+
| SQLite                       |      | Report photos                |
| one database file            |      | on disk, or in an S3-        |
| app/data/recycle_smart.db    |      | compatible bucket, if set    |
+------------------------------+      +------------------------------+

Optional deploy path (see Deployment):
GitHub Actions --> Amazon ECR --> AWS EC2 (rolled out with AWS Systems Manager)
```

- The app sends the selected waste type and available location/time metadata to the server. Sorting photos stay on the phone and are not uploaded.
- The staff console talks to the same server. It needs a staff sign-in.
- The server keeps scans, bins and reports in SQLite. Report photos go to disk, or to an S3-compatible bucket when one is set.
- See the [database schema diagram](docs/database-schema.md) for the tables and their logical relationships.

## Tech stack

| Layer | Technology | Why |
|---|---|---|
| Mobile app | HTML, CSS and JavaScript modules, built with Vite | Simple, and it works in a phone browser |
| Sorting | User-selected item mapped to a bin type in SQLite | Simple, transparent, and does not send photos to a model |
| Map | Leaflet with OpenStreetMap tiles | Free, no API key, no billing |
| Staff console | Same stack as the app, one module per tab | Each tab can change without touching the others |
| Server | Python 3, standard library only | Nothing to install. boto3 is needed only for S3 photos |
| Database | SQLite | One file, no setup, enough for a prototype |
| Packaging | Docker (Node build stage, Python runtime) | The same image runs locally and on the server |
| Deploy | GitHub Actions, Amazon ECR, AWS EC2, AWS Systems Manager | Rolls out without opening an SSH port |

## Quick start

You need Node.js 20.19 or newer (or 22.12 or newer) and Python 3.

```bash
npm install     # once
npm start       # builds the pages and starts the server
```

Then open:

- **http://localhost:8000/app** for the mobile app (it shows in a phone frame on a laptop)
- **http://localhost:8000/console** for the staff console (sign in with a staff account)

To create a staff account, and for everything else (the step-by-step checks, the phone test, bin import and troubleshooting), see [docs/running-locally.md](docs/running-locally.md).

## Project layout

| Folder | What it holds |
|---|---|
| `app/web` | Front-end code: the mobile app (`mobile/`), the staff console (`console/`), shared code, the retained classifier (`ai/`, not loaded by the current sort flow), the wallet page (`wallet/`) and static files in `public/` |
| `app/backend` | The Python server code, one package per domain (scans, bins, reports, checks, dashboard, staff, and so on) |
| `app/config` | Settings as JSON, including the initial waste-type seed list, places, bins and wallet points |
| `app/tools` | Command-line tools: staff accounts, OSM bin import, district import and sample bins |
| `app/dist` | The built pages (made by `npm run build`, not in git) |
| `app/data` | The local database and report photos (not in git) |
| `deploy` | Scripts that run on the EC2 instance (rollout, demo tunnel) and an env file example |
| `docs` | The competition handbook and forms, the business model, the deployment plan and the detailed run guide |
| `.github/workflows` | The GitHub Actions deploy workflow |

`app/server.py` is the server entry point.

## Deployment

The app ships as one Docker image. GitHub Actions builds the image from the Dockerfile and pushes it to Amazon ECR. It then deploys the image to an AWS EC2 instance through AWS Systems Manager. The deploy runs a health check, and if the new container does not answer it rolls back to the previous image.

For the demo, `deploy/demo-up.sh` starts the container behind a temporary Cloudflare tunnel, which gives a public HTTPS link. There is no domain and no Caddy. What is built, the open items and the options considered are in [docs/deployment-plan.md](docs/deployment-plan.md).

## Limitations

- The current sort flow is manual; the retained AI classifier is not loaded or used.
- The CO₂ and weight figures are estimates, not measurements.
- The bins come from OpenStreetMap plus sample bins. Most OpenStreetMap litter bins do not say which waste they take.
- Demo data is simulated and labelled as such in the app and the console.
- The app runs on one server with one disk.
- The Thai, Chinese and Korean text needs review by native speakers.

The full list of known limits is in [docs/running-locally.md](docs/running-locally.md#known-limits).

## Data sources and credits

- **OpenStreetMap:** bin locations (imported from the Overpass API), the map tiles, and the Chiang Mai district boundaries in `app/districts.geojson`. Map data is © OpenStreetMap contributors, licensed under the ODbL. See [openstreetmap.org](https://www.openstreetmap.org).
- **Wikimedia Commons:** three sample shop photos. Authors and licences are listed in [app/web/public/vendor/shops/CREDITS.txt](app/web/public/vendor/shops/CREDITS.txt).
- **MobileCLIP-S0 (retained, inactive):** model files are in `app/web/public/vendor/models/`. The current app does not load them. Check the model licence before reactivating or publicly releasing it.
- **Other libraries:** Leaflet (see [package.json](package.json)), Transformers.js and ONNX Runtime Web (in `app/web/public/vendor/transformers/`), and the fonts in `app/web/public/vendor/fonts/`.

## Team and competition

Built by the team for the CMU Zero-Waste Hackathon 2026, where it won 1st place.

## Status

Prototype. A demo runs on a temporary public link while the team tests it, so the address can change. This is the `v2` branch. The `main` and `v1` branches hold the earlier camera-station concept.
