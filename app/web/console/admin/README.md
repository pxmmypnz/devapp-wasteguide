# Staff console: who owns what

One file per admin tab. Each tab module owns its own markup, rendering, events and CSS, so two people can work on
different tabs without touching the same file.

| Tab | Module (markup + logic) | Styles | Data it reads |
|---|---|---|---|
| Overview | `admin/overview.js` | `admin/overview.css` | `C.ins` (`/api/insights`) via `loadData()`; sample-data buttons (`/api/demo-data`) |
| Districts | `admin/districts.js` | `admin/districts.css` | `C.dash` (`/api/dashboard`), `C.ins.zones`, `C.geo` (`/api/geo/districts`) |
| Reports | `admin/reports.js` | `admin/reports.css` | `C.ins.reports`, `C.ins.worst_bins`; `/api/reports` list and status changes |
| Bins | `admin/bins.js` | `admin/bins.css` | `/api/bins` (list, type toggles, hide/show, add) |
| AI review | `admin/review.js` | `admin/review.css`, `admin/review-examples.css` | `/api/scans`, `/api/examples` |

Shared, not owned by a tab (change with care, tell the other dev):

- `console.html`: the page shell only (nav container, `<main id="main">`, sign-in dialog, toast).
- `console.js`: builds the nav and one `<section id="v-<id>">` per tab from the `TABS` list, routes between tabs, keeps
  the period switch in step, runs each tab's refresh timer.
- `state.js`: shared state (`C.cfg`, `C.days`, `C.sim`, `C.dash`, `C.ins`, `C.geo`), helpers (`kpi`, `stackedBars`,
  `periodSeg`, `setBadge`, …) and `loadData()` / `onData()`, the one loader for `/api/dashboard` + `/api/insights`.
- `console.css`: shell, cards, KPI tiles, buttons, chips, fields.
- `views/auth.js`: staff sign-in and sign-out.
- Backend: `app/backend/dashboard/insights.py` (`/api/insights`, the Overview/Reports metrics),
  `app/backend/dashboard/dashboard.py` (`/api/dashboard`, district rows), `app/backend/demo/demo.py` (sample data).

## Tab module contract

```js
export default {
  id: 'reports', label: 'Reports',   // hash route #reports and the nav text
  badge: true,                       // optional: nav badge <span id="badge-reports">, set with setBadge('reports', n)
  html() { return `...`; },          // the tab's markup, built once after /api/config has loaded (C.cfg is ready)
  init() {},                         // wire events once, after the markup is in the page
  show() {},                         // load + draw; runs when the tab opens and when the period / sample switch changes
  refresh: { ms: 8000, run: show }   // optional; default is show() every 8 s, null for no timer
};
```

To add a tab: create `admin/<name>.js` (+ `.css`), import it in `console.js` and add it to `TABS`. Prefix element ids
with something tab-specific (`ov…`, `d…`, `r…`, `b…`) so tabs never clash.

Sample data is always flagged `simulated=1` and labelled "sample" in the console. Weight and CO₂ figures are estimates
from placeholder values in `app/config/items.json`, never measurements.
