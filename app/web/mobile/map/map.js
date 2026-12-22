/* Map tab: your position, bins as pins and a list, and one bottom sheet. The sheet shows a bin (its types, distance,
   Directions and "Report a problem"). The report form opens in the same sheet (report.js), so the user never leaves the map.
   "Report a problem here" reports a place with no bin. Map: Leaflet with OpenStreetMap tiles (no API key, no billing). */
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './map.css';
import { api, esc } from '../../shared/api.js';
import { icon } from '../../shared/icons.js';
import { $, S, t, bname, fmtDist, walkMin, toast } from '../state.js';
import { getPosition, watch, geoError } from '../geo.js';
import * as R from '../report/report.js';

// OpenStreetMap's standard tile server. Its usage policy asks for this attribution and for light use only:
// fine for a prototype, but a real launch needs a tile provider or our own tile server.
const TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors';

/** Opens Google Maps (app or website) with walking directions. Only a link: no key, nothing loaded here. */
const directionsUrl = b => `https://www.google.com/maps/dir/?api=1&destination=${b.lat},${b.lng}&travelmode=walking`;

let map = null, userMarker = null, markers = null, line = null, tilesWarned = false;
let binsLoading = true;   // until the first bins request has answered (success or failure): the sheet shows a skeleton
let bins = [], selId = null, fromCenter = true, lastFetchPos = null, unwatch = null, binsRequest = 0;
/* What the sheet shows. 'bin': a bin's card (the first bin if none is picked). 'form': the report form for formBin
   (null = this spot). 'sent': the confirmation. 'mine': your reports. Unsent drafts are kept per target. */
let mode = 'bin', formBin = null, sentInfo = null, mineRows = null;
/* 'add': the add-a-bin form (draft in addDraft). 'added': its confirmation. */
const newAdd = () => ({ types: [], name: '', sending: false });
let addDraft = newAdd();
const drafts = new Map();

const root = () => $('#s-map');
const origin = () => S.pos || S.cfg.map_default_center;
const ll = p => [p.lat, p.lng];
const typeColors = types => types.map(k => S.cfg.bins[k]?.color).filter(Boolean);
const dots = types => `<span class="tdots">${typeColors(types).map(c => `<i style="background:${c}"></i>`).join('')}</span>`;
const keyOf = b => (b ? b.id : 'spot');
const draftFor = b => {
  const k = keyOf(b);
  if (!drafts.has(k)) drafts.set(k, R.newDraft());
  return drafts.get(k);
};

/* ---------- skeleton (built once, so the map survives re-renders) ---------- */
export function initMap() {
  root().innerHTML = `<div class="map-wrap">
    <div id="lmap" class="lmap" role="region" aria-label="Map"></div>
    <div class="chips-bar" id="mapChips" role="group"></div>
    <button class="fab" id="locate" aria-label="${esc(t('loc_retry'))}" title="${esc(t('loc_retry'))}">${icon('locate')}</button>
    <button class="add-btn" id="addBtn" aria-label="${esc(t('add_here'))}" title="${esc(t('add_here'))}">${icon('plus', '', 2.6)}</button>
    <button class="spot-btn" id="spotBtn" aria-label="${esc(t('report_here'))}" title="${esc(t('report_here'))}">${icon('flag')}</button>
    <div class="sheet" id="sheet"></div>
    <button class="reports-pill" id="reportsPill" hidden>${icon('flag')}${esc(t('your_reports'))}</button></div>`;
  $('#mapChips').onclick = e => {
    const b = e.target.closest('button[data-t]'); if (!b) return;
    S.scanType = b.dataset.t; S.autoSelectNearest = false; selId = null; mode = 'bin'; refresh();
  };
  $('#locate').onclick = locate;
  $('#reportsPill').onclick = openMine;
  $('#spotBtn').onclick = () => openForm(null);
  $('#addBtn').onclick = openAdd;
  $('#sheet').onclick = onSheet;
  // The locate and report buttons ride just above the sheet, so they stay visible and in thumb reach whatever its height.
  const wrap = root().querySelector('.map-wrap');
  const place = () => wrap.style.setProperty('--sh', $('#sheet').offsetHeight + 'px');
  if (window.ResizeObserver) new ResizeObserver(place).observe($('#sheet'));
  place();
  $('#sheet').oninput = e => { if (e.target.id === 'rpNote') draftFor(formBin).note = e.target.value; if (e.target.id === 'addName') addDraft.name = e.target.value; };
  $('#repIn').onchange = onPhoto;
  $('#repGal').onchange = onPhoto;
}

/* "Back to my position": use the live position the watch keeps in S.pos (instant), or ask once if there is none, then centre the map on it. The part of the map above the sheet is what the
   user sees, so the centre is nudged down by half the sheet height to put the blue dot in the middle of that part.
   (Before: this called refresh(), whose showWay() fitted the map to the selected bin and undid the pan.) */
async function locate() {
  const p = S.pos || await getPosition(10000);
  if (!p) { toast(t('loc_off'), true); return; }
  if (map) {
    const z = Math.max(map.getZoom(), 16);
    const c = map.project(ll(p), z).add([0, Math.round($('#sheet').offsetHeight / 2)]);
    map.setView(map.unproject(c, z), z);
  }
  refresh({ fit: false });
}

/* Leaflet needs a visible container to measure, so the map is made the first time the screen is shown. */
function ensureMap() {
  if (map) { map.invalidateSize(); return; }
  map = L.map($('#lmap'), { center: ll(origin()), zoom: 16, zoomControl: false, attributionControl: false,
    touchZoom: true, doubleClickZoom: true });   // no +/- buttons: people pinch or double-tap
  map.on('click', () => { if (mode === 'bin' && selId) { selId = null; sheet(); drawMarkers(); drawWay(); } });   // tap empty map: close the card
  L.control.attribution({ position: 'topleft', prefix: '<a href="https://leafletjs.com" target="_blank" rel="noopener">Leaflet</a>' })
    .addAttribution(ATTRIBUTION).addTo(map);
  L.tileLayer(TILES, { maxZoom: 19, attribution: ATTRIBUTION })
    .on('tileerror', () => { if (!tilesWarned) { tilesWarned = true; toast(t('tiles_offline'), true); } })
    .addTo(map);
  markers = L.layerGroup().addTo(map);
}

function chips() {
  const all = [['', t('all'), '#121514', '#fff'], ...Object.entries(S.cfg.bins).map(([k, b]) => [k, bname(k), b.color, b.ink])];
  $('#mapChips').innerHTML = all.map(([k, label, c, ink]) =>
    `<button data-t="${k}" aria-pressed="${S.scanType === k}" style="--c:${c};--ink:${ink}">${esc(label)}</button>`).join('');
}

/* ---------- data ---------- */
async function refresh({ fit = true } = {}) {
  const requestId = ++binsRequest;
  chips();
  const o = origin();
  const hasUserPosition = !!S.pos;
  fromCenter = !S.pos;
  lastFetchPos = S.pos ? { ...S.pos } : null;
  if (binsLoading) sheet();   // show the skeleton while the first request is out
  let loaded = false;
  try {
    bins = await api(`/api/bins?lat=${o.lat}&lng=${o.lng}${S.scanType ? '&type=' + S.scanType : ''}&limit=40`);
    if (requestId !== binsRequest) return;
    loaded = true;
  } catch (e) {
    if (requestId !== binsRequest) return;
    bins = [];
    toast(t('server_down'), true);
  }
  binsLoading = false;
  if (S.autoSelectNearest && hasUserPosition && S.pos && mode === 'bin' && loaded) {
    selId = bins[0]?.id ?? null;
    mode = 'bin';
    S.autoSelectNearest = false;
  }
  if (mode === 'bin' && !bins.find(b => b.id === selId)) selId = null;   // no card until a bin is tapped
  sheet(); drawMarkers();
  if (fit) showWay(); else drawWay();
}

/* ---------- map drawing ---------- */
function pinIcon(b) {
  const cs = typeColors(b.types), n = cs.length, sel = b.id === selId;
  const bg = n === 1 ? cs[0] : `conic-gradient(${cs.map((c, i) => `${c} ${i / n * 360}deg ${(i + 1) / n * 360}deg`).join(',')})`;
  const s = sel ? 40 : 30;   // the pin is a square turned 45°, so its tip sits about 0.71 * diagonal below the centre
  return L.divIcon({
    className: 'rs-pin', iconSize: [s, s], iconAnchor: [s / 2, Math.round(s / 2 + s * 0.71)],
    html: `<div class="pin${sel ? ' sel' : ''}${b.blocked ? ' blocked' : ''}"><i style="background:${bg}"></i></div>`
  });
}
function drawMarkers() {
  if (!map) return;
  markers.clearLayers();
  for (const b of bins) {
    L.marker([b.lat, b.lng], { icon: pinIcon(b), title: b.name, alt: b.name, zIndexOffset: b.id === selId ? 1000 : 0, keyboard: true })
      .on('click', () => selectBin(b.id))
      .addTo(markers);
  }
  if (S.pos) {
    if (!userMarker) userMarker = L.marker(ll(S.pos), { icon: L.divIcon({ className: 'rs-me', iconSize: [20, 20], html: '<div class="me"></div>' }), zIndexOffset: 2000, interactive: false }).addTo(map);
    else userMarker.setLatLng(ll(S.pos));
  }
}

/* The way to the selected bin: a dashed straight line and a view that fits both ends above the bottom sheet.
   Walking turn-by-turn is the Directions link's job. */
function drawWay() {
  line?.remove(); line = null;
  const b = bins.find(x => x.id === selId);
  if (!b || !map) return null;
  if (S.pos) line = L.polyline([ll(S.pos), [b.lat, b.lng]], { color: '#1A73E8', weight: 4, dashArray: '2 9', lineCap: 'round', interactive: false }).addTo(map);
  return b;
}
function showWay() {
  const b = drawWay();
  if (b) focus(S.pos ? [ll(S.pos), [b.lat, b.lng]] : [[b.lat, b.lng]]);
}
/* Fit points into the part of the map that is not under the filter chips or the bottom sheet. */
function focus(points) {
  const h = root().clientHeight;
  const sheetH = Math.min($('#sheet').offsetHeight || h * 0.5, h * 0.6);
  map.fitBounds(L.latLngBounds(points), { paddingTopLeft: [50, 120], paddingBottomRight: [60, sheetH + 30], maxZoom: 17 });
}

/* ---------- the bottom sheet ---------- */
function sheet() {
  const el = $('#sheet');
  const changed = el.dataset.mode !== mode;   // a new view starts at the top, not where the last one was scrolled to
  el.dataset.mode = mode;
  // Bins are on the map but no card shows until one is tapped. The Your reports pill stands in for the card then.
  const waiting = mode === 'bin' && !selId && bins.length > 0 && !S.autoSelectNearest;
  el.hidden = waiting;
  $('#reportsPill').hidden = !waiting;
  el.classList.toggle('tall', mode === 'form' || mode === 'mine' || mode === 'add');
  el.innerHTML = mode === 'add' ? addView() : mode === 'added' ? addedView() : mode === 'form' ? formView() : mode === 'sent' ? sentView() : mode === 'mine' ? mineView() : binView();
  if (changed) el.scrollTop = 0;
}

function binView() {
  const locNote = fromCenter
    ? `<div class="note warn">${icon('locate')}<span>${esc(geoError === 'insecure' ? t('loc_off') + ' (HTTPS)' : t('loc_off'))} ${esc(t('loc_from_center'))}</span><button class="link" id="locBtn">${esc(t('loc_retry'))}</button></div>`
    : '';
  const myReports = `<button class="btn ghost" id="mineBtn">${icon('flag')}${esc(t('your_reports'))}</button>`;
  if (binsLoading) return `${locNote}<div class="near" aria-busy="true"><i class="skel skel-line" style="width:40%;height:12px"></i>
    <i class="skel skel-line" style="width:70%;height:20px;margin-top:10px"></i><i class="skel skel-line" style="width:50%;margin-top:10px"></i>
    <i class="skel skel-block" style="height:44px;border-radius:12px;margin-top:14px"></i></div>${myReports}`;
  if (!bins.length) return `${locNote}<div class="near empty">${icon('pin')}<p>${esc(t('no_bins_' + (S.scanType || 'all')))}</p></div>${myReports}`;
  if (S.autoSelectNearest && !S.pos) return `${locNote}<div class="near empty">${icon('locate')}<p>${esc(t('loc_enable_nearest'))}</p></div>${myReports}`;
  const b = bins.find(x => x.id === selId) || bins[0];
  const isNearest = !!S.pos && b.id === bins[0].id;
  const title = isNearest ? (S.scanType ? t('nearest_type', { c: bname(S.scanType) }) : t('nearest')) : '';
  const others = bins.filter(x => x.id !== b.id).slice(0, 4);
  return `${locNote}
    <div class="near">
      ${title ? `<small class="eyebrow">${esc(title)}</small>` : ''}
      <h2>${esc(b.name)}</h2>
      ${b.source === 'sample' || b.source === 'user' ? `<span class="srctag">${esc(t('tag_' + b.source))}</span>` : ''}
      <div class="takes">${b.types.map(k => `<span class="tchip" style="--c:${S.cfg.bins[k].color};--ink:${S.cfg.bins[k].ink}">${esc(bname(k))}</span>`).join('')}</div>
      <p class="dist">${icon('walk')}<b>${esc(t('walk', { m: walkMin(b.distance_m) }))}</b><span>· ${esc(fmtDist(b.distance_m))} · ${esc(t('approx'))}</span></p>
      ${b.open_issues.length ? `<div class="note bad">${icon('warn')}<span>${esc(t('has_issue', { p: b.open_issues.map(k => t('p_' + k)).join(', ') }))}</span></div>` : ''}
      <div class="row2">
        <a class="btn" href="${directionsUrl(b)}" target="_blank" rel="noopener">${icon('route')}${esc(t('directions'))}</a>
        <button class="btn danger" id="repBtn" data-id="${b.id}">${icon('flag')}${esc(t('report_bin'))}</button>
      </div>
    </div>
    ${myReports}
    ${others.length ? `<h3>${esc(t('others'))}</h3><ul class="blist">${others.map(x => `<li><button data-id="${x.id}">${dots(x.types)}<span>${esc(x.name)}${x.open_issues.length ? ` <em>${icon('warn')}</em>` : ''}</span><b>${esc(fmtDist(x.distance_m))}</b></button></li>`).join('')}</ul>` : ''}
    ${bins.some(x => x.source === 'osm') ? `<p class="credit">${esc(t('osm_credit'))}</p>` : ''}`;
}

/* The add-a-bin form: the visitor's own position, the bin types here (at least one), an optional name. */
function addView() {
  const d = addDraft, canSave = d.types.length && S.pos && !d.sending;
  const noFix = S.pos ? '' :
    `<div class="note warn">${icon('locate')}<span>${esc(t('add_need_loc'))}${geoError === 'insecure' ? ' (HTTPS)' : ''}</span><button type="button" class="link" id="addLoc">${esc(t('loc_retry'))}</button></div>`;
  return `<div class="rp">
    ${R.headHtml(t('add_h'))}
    <div class="rp-for">${icon('locate')}<div><b>${esc(t('add_at'))}</b>${S.pos ? `<small>±${Math.round(S.pos.acc)} m</small>` : ''}</div></div>
    ${noFix}
    <h3>${esc(t('add_types'))}</h3>
    <div class="add-types">${Object.entries(S.cfg.bins).map(([k, b]) =>
      `<button type="button" class="add-type" data-k="${k}" aria-pressed="${d.types.includes(k)}" style="--c:${b.color};--k:${b.ink}"><i>${icon('check', '', 3)}</i><span>${esc(bname(k))}</span></button>`).join('')}</div>
    ${d.types.length ? '' : `<p class="sub">${esc(t('add_pick'))}</p>`}
    <label class="rp-label" for="addName">${esc(t('add_name'))}</label>
    <input type="text" id="addName" maxlength="80" value="${esc(d.name)}" placeholder="${esc(t('add_name_ph'))}" autocomplete="off">
    <button type="button" class="btn big" id="addSave" ${canSave ? '' : 'disabled'}>${icon('plus', '', 2.6)}${esc(d.sending ? t('sending') : t('add_save'))}</button>
  </div>`;
}

function addedView() {
  return `<div class="rp rp-done">
    <span class="rp-tick">${icon('check', '', 3)}</span>
    <h2>${esc(t('add_done_h'))}</h2>
    <p>${esc(t('add_done'))}</p>
    <button type="button" class="btn big" id="addDone">${esc(t('done'))}</button>
  </div>`;
}

function formView() {
  const target = formBin ? bins.find(x => x.id === formBin.id) || formBin : null;
  return R.formHtml(draftFor(formBin), target);
}

function sentView() {
  const bin = sentInfo.binId != null ? bins.find(x => x.id === sentInfo.binId) : null;
  return R.sentHtml(sentInfo.r, bin);
}

function mineView() {
  return `<div class="rp">${R.headHtml(t('your_reports'))}${R.minesHtml(mineRows)}</div>`;
}

/* One handler for the whole sheet (its content is redrawn often). */
function onSheet(e) {
  const x = e.target.closest('button'); if (!x) return;
  const d = x.dataset;
  if (x.closest('.blist')) return selectBin(+d.id);
  if (x.classList.contains('add-type')) {
    const l = addDraft.types, i = l.indexOf(d.k);
    if (i < 0) l.push(d.k); else l.splice(i, 1);
    return sheet();
  }
  if (x.classList.contains('rp-type')) { draftFor(formBin).type = d.k; return sheet(); }
  switch (x.id) {
    case 'locBtn': case 'rpLoc': return locate();
    case 'repBtn': { const b = bins.find(v => v.id === +d.id); if (b) openForm(b); return; }
    case 'mineBtn': case 'rpMine': return openMine();
    case 'addLoc': return getPosition(8000);
    case 'addSave': return submitAdd();
    case 'addDone': mode = 'bin'; return sheet();
    case 'rpBack': mode = 'bin'; return sheet();
    case 'rpDone': mode = 'bin'; sentInfo = null; return sheet();
    case 'rpCam': return $('#repIn').click();
    case 'rpGal': return $('#repGal').click();
    case 'rpRmPhoto': draftFor(formBin).photo = null; return sheet();
    case 'rpSend': return submit();
  }
}

function selectBin(id) { S.autoSelectNearest = false; selId = id; mode = 'bin'; sheet(); drawMarkers(); showWay(); }

/* b = a bin, or null for this spot. The location comes with the first fix (the watch redraws the sheet). */
function openForm(b) {
  mode = 'form'; formBin = b; selId = b ? b.id : null;
  sheet(); drawMarkers(); showWay();
  if (!b && !S.pos) getPosition(8000);
}

/* The + button: add a bin at the visitor's own position. */
function openAdd() {
  mode = 'add'; addDraft = newAdd();
  sheet();
  if (!S.pos) getPosition(8000);
}

async function submitAdd() {
  const d = addDraft;
  if (d.sending || !d.types.length || !S.pos) return;
  d.sending = true; sheet();
  let bin = null;
  try {
    bin = await api('/api/bins/suggest', { method: 'POST', body: { lat: S.pos.lat, lng: S.pos.lng, types: d.types, name: d.name.trim() } });
    addDraft = newAdd();
    selId = bin.id; mode = 'added'; sheet();
  } catch (e) {
    d.sending = false;
    if (e.status === 409 && e.data?.bin) {   // a bin is already here: show that one
      bin = e.data.bin; toast(t('add_dup')); addDraft = newAdd(); selId = bin.id; mode = 'bin'; sheet();
    } else {
      if (mode === 'add') sheet();
      toast(e.status === 400 && /outside/.test(e.message) ? t('add_outside') : e.status === 429 ? t('add_limit') : t('add_failed', { e: e.message }), true);
      return;
    }
  }
  await refresh();   // reload the bins (the new pin, the selected card)
}

async function openMine() {
  mode = 'mine'; mineRows = null; sheet();
  try { mineRows = await R.loadMine(); } catch { mineRows = false; }
  if (mode === 'mine') sheet();
}

async function submit() {
  const b = formBin, d = draftFor(b);
  if (d.sending || !d.type) return;
  d.sending = true; sheet();
  try {
    const r = await R.send(d, b);
    drafts.delete(keyOf(b));
    sentInfo = { r, binId: b ? b.id : null };
    mode = 'sent'; sheet();
    refresh();   // the bin's pin and card pick up the new problem
  } catch (e) {
    d.sending = false;
    if (mode === 'form') sheet();
    toast(t('send_failed', { e: e.message }), true);
  }
}

/* A photo from the camera or the gallery, for the draft of the form that opened the picker. */
async function onPhoto(e) {
  const input = e.target, file = input.files?.[0], b = formBin;
  input.value = '';
  if (!file) return;
  try { draftFor(b).photo = await R.readPhoto(file); }
  catch { toast(t('photo_failed'), true); return; }
  if (mode === 'form') sheet();
}

/* ---------- screen lifecycle ---------- */
export async function enterMap() {
  chips();
  ensureMap();
  if (S.autoSelectNearest) { mode = 'bin'; selId = null; }
  refresh();   // show bins straight away (from the last known spot or the city centre); the first fix refreshes again
  unwatch?.();
  unwatch = watch(p => {
    if (!p) { sheet(); return; }   // location refused or unavailable: the sheet explains why
    userMarker?.setLatLng(ll(p));
    const moved = !lastFetchPos || Math.hypot(p.lat - lastFetchPos.lat, (p.lng - lastFetchPos.lng) * Math.cos(p.lat * Math.PI / 180)) * 111_000 > 40;
    if (moved) refresh();
  });
  getPosition(6000);
}
/** Open the "Your reports" list in the sheet (the Profile tab links here, after switching to the map). */
export const showMyReports = openMine;
export function leaveMap() { unwatch?.(); unwatch = null; }
export function renderMapText() {
  $('#spotBtn').setAttribute('aria-label', t('report_here'));
  $('#spotBtn').title = t('report_here');
  $('#addBtn').setAttribute('aria-label', t('add_here'));
  $('#addBtn').title = t('add_here');
  $('#locate').title = t('loc_retry');
  $('#locate').setAttribute('aria-label', t('loc_retry'));
  if (S.screen === 'map') { chips(); sheet(); }
}
