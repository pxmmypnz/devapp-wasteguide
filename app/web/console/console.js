/* Staff console shell: builds the nav and one <section> per admin tab, signs staff in, and routes between tabs.
   Each tab is one module in admin/ that owns its markup, rendering and logic (see admin/README.md). To add a tab, write
   admin/<name>.js and add it to TABS. A tab module exports default { id, label, badge?, html(), init(), show(), refresh? }:
     html()     the tab's markup (inside <section id="v-<id>">), built once after /api/config has loaded
     init()     wire up events, once, after the markup is in the page
     show()     load and draw; called when the tab opens and when the period or sample-data switch changes
     refresh    optional { ms, run }: called every ms while the tab is open (default: show every 8 s) */
import { api } from '../shared/api.js';
import { icon } from '../shared/icons.js';
import { $, C } from './state.js';
import { isSignedIn, initAuth } from './views/auth.js';
import overview from './admin/overview.js';
import districts from './admin/districts.js';
import reports from './admin/reports.js';
import bins from './admin/bins.js';
import wasteTypes from './admin/waste-types.js';
import review from './admin/review.js';

const TABS = [overview, districts, reports, bins, wasteTypes, review];
const ALIASES = { alerts: 'reports', field: 'bins', station: 'review' };   // old links from before the tab rework
let timer = null, current = null;

function build() {
  $('#tabs').innerHTML = TABS.map(t => `<a href="#${t.id}" data-v="${t.id}">${t.label}${t.badge ? ` <span class="badge" id="badge-${t.id}" hidden></span>` : ''}</a>`).join('');
  $('#main').innerHTML = TABS.map(t => `<section id="v-${t.id}" class="view" hidden>${t.html()}</section>`).join('');
  TABS.forEach(t => t.init?.());
}

function route() {
  if (!isSignedIn()) return;
  let id = location.hash.slice(1);
  id = ALIASES[id] || id;
  const tab = TABS.find(t => t.id === id) || TABS[0];
  current = tab;
  TABS.forEach(t => { $('#v-' + t.id).hidden = t !== tab; });
  document.querySelectorAll('#tabs a').forEach(a => a.dataset.v === tab.id ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  requestAnimationFrame(centerTab);
  clearInterval(timer);
  tab.show();
  const r = tab.refresh === undefined ? { ms: 8000, run: tab.show } : tab.refresh;
  if (r) timer = setInterval(r.run, r.ms);
}

/** On phones the tabs are a horizontal strip with faded edges: centre the open tab so it is never cut off.
    On desktop the strip does not scroll, so this does nothing. */
function centerTab() {
  const strip = $('#tabs'), a = strip.querySelector('a[aria-current]');
  if (!a || strip.scrollWidth <= strip.clientWidth) return;
  const s = strip.getBoundingClientRect(), r = a.getBoundingClientRect();
  strip.scrollTo({ left: strip.scrollLeft + r.left - s.left - (s.width - r.width) / 2, behavior: 'smooth' });
}

/** The period switch can sit in several tabs' headers: keep every copy in step and redraw the open tab. */
function onPeriod(e) {
  const b = e.target.closest('.period button'); if (!b) return;
  C.days = +b.dataset.d;
  document.querySelectorAll('.period button').forEach(x => x.setAttribute('aria-pressed', +x.dataset.d === C.days));
  current?.show();
}

(async () => {
  $('#extIcon2').innerHTML = icon('external');
  try { C.cfg = await api('/api/config'); } catch { document.body.innerHTML = '<p style="padding:40px">Cannot reach the server. Start it with python3 app/server.py</p>'; return; }
  build();
  document.addEventListener('click', onPeriod);
  addEventListener('hashchange', route);
  const checkSession = initAuth({ onSignedOut: () => clearInterval(timer), onSignedIn: route });
  await checkSession();
})();
