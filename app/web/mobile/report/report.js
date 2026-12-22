/* Report a problem. The map's bottom sheet (map.js) draws these views and calls send(); nothing here owns the screen.
   A report is POST /api/reports with a bin id, or with the user's position for a place with no bin. */
import './report.css';
import { api, esc, store } from '../../shared/api.js';
import { icon } from '../../shared/icons.js';
import { S, t, bname, fmtDist, jpeg, loadImage } from '../state.js';
import { getPosition, quickPosition, geoError } from '../geo.js';

export const TYPES = ['full', 'broken', 'missing', 'dirty', 'wrong_type', 'other'];
// Colour per problem type: [strong (icon disc, border), light tint (selected background)].
const COLOUR = {
  full: ['#B85C00', '#FDEBD8'], broken: ['#B3261E', '#FBE4E2'], missing: ['#6E3FC4', '#ECE4FA'],
  dirty: ['#7A5230', '#F1E7DC'], wrong_type: ['#0B63CE', '#DFEBFB'], other: ['#4A5350', '#E7EAE8']
};
const MINE = 'rs.reports';   // ids of the reports this phone sent, oldest first (the prototype has no accounts)

export const newDraft = () => ({ type: null, note: '', photo: null, sending: false });

/* The header row with a back button, shared by the form and the list. */
export function headHtml(title) {
  return `<div class="rp-head"><button type="button" class="rp-back" id="rpBack" aria-label="${esc(t('back'))}">${icon('back', '', 2.2)}</button><h2>${esc(title)}</h2></div>`;
}

/* The form. d = the draft; target = the bin (from the bin list), or null for "this spot". */
export function formHtml(d, target) {
  const spot = !target;
  const where = spot
    ? `<b>${esc(t('here_target'))}</b><small>${esc(t('at_my_location'))}${S.pos ? ` (±${Math.round(S.pos.acc)} m)` : ''}</small>`
    : `<b>${esc(target.name)}</b><small>${target.types.map(k => esc(bname(k))).join(' · ')}${target.distance_m != null ? ' · ' + esc(fmtDist(target.distance_m)) : ''}</small>`;
  const noFix = spot && !S.pos
    ? `<div class="note warn">${icon('locate')}<span>${esc(t('need_loc'))}${geoError === 'insecure' ? ' (HTTPS)' : ''}</span><button type="button" class="link" id="rpLoc">${esc(t('loc_retry'))}</button></div>`
    : '';
  const canSend = d.type && !d.sending && (!spot || S.pos);
  return `<div class="rp">
    ${headHtml(t('report_h'))}
    <div class="rp-for">${icon(spot ? 'locate' : 'pin')}<div>${where}</div></div>
    ${noFix}
    <h3>${esc(t('what_wrong'))}</h3>
    <div class="rp-types">${TYPES.map(k => `<button type="button" class="rp-type" data-k="${k}" aria-pressed="${d.type === k}" style="--c:${COLOUR[k][0]};--t:${COLOUR[k][1]}"><i>${icon(k, '', 2)}</i><span>${esc(t('p_' + k))}</span></button>`).join('')}</div>
    <h3>${esc(t('photo_opt'))}</h3>
    ${d.photo
      ? `<div class="rp-pic"><img src="${d.photo}" alt=""><button type="button" class="link" id="rpRmPhoto">${esc(t('remove_photo'))}</button></div>`
      : `<div class="rp-photos"><button type="button" class="rp-btn" id="rpCam">${icon('camera')}<span>${esc(t('take_photo'))}</span></button><button type="button" class="rp-btn" id="rpGal">${icon('photo')}<span>${esc(t('from_gallery'))}</span></button></div>`}
    <label class="rp-label" for="rpNote">${esc(t('note'))}</label>
    <textarea id="rpNote" maxlength="500" rows="2" placeholder="${esc(t('note_ph'))}">${esc(d.note)}</textarea>
    ${d.type ? '' : `<p class="sub">${esc(t('pick_type'))}</p>`}
    <button type="button" class="btn big" id="rpSend" ${canSend ? '' : 'disabled'}>${icon('flag')}${esc(d.sending ? t('sending') : t('send'))}</button>
  </div>`;
}

/* The confirmation. bin = the bin as it is now on the map (its open problems include this report). */
export function sentHtml(r, bin) {
  const mark = bin && bin.open_issues.length
    ? `<p class="rp-mark">${icon('warn')}<span>${esc(t('has_issue', { p: bin.open_issues.map(k => t('p_' + k)).join(', ') }))}</span></p>`
    : '';
  return `<div class="rp rp-done">
    <span class="rp-tick">${icon('check', '', 3)}</span>
    <h2>${esc(t('sent_h'))}</h2>
    <p>${esc(t('sent_sub', { n: r.id }))}</p>
    <span class="status s-${r.status}">${esc(t('s_' + r.status))}</span>
    ${mark}
    <button type="button" class="btn big" id="rpDone">${esc(t('done'))}</button>
    <button type="button" class="btn ghost" id="rpMine">${icon('flag')}${esc(t('your_reports'))}</button>
  </div>`;
}

/* The list. rows = null while loading, false if it failed, else the reports (newest first). */
export function minesHtml(rows) {
  if (rows === null) return `<p class="sub">${esc(t('loading'))}</p>`;
  if (rows === false) return `<p class="sub">${esc(t('server_down'))}</p>`;
  if (!rows.length) return `<p class="sub">${esc(t('mine_empty'))}</p>`;
  return `<ul class="rp-list">${rows.map(r => `<li>${icon(r.type)}<span><b>${esc(t('p_' + r.type))}</b><small>#${r.id} · ${esc(r.bin_name || t('here_target'))} · ${esc(r.ts.slice(5, 16).replace('T', ' '))}</small></span><em class="status s-${r.status}">${esc(t('s_' + r.status))}</em></li>`).join('')}</ul>`;
}

export async function loadMine() {
  const ids = (store.get(MINE, '') || '').split(',').filter(Boolean);
  return ids.length ? api('/api/reports?ids=' + ids.slice(-10).join(',')) : [];
}

/* A picture from the camera or gallery, scaled down to fit the server's limit (2 MB). */
export async function readPhoto(file) {
  const img = await loadImage(file);
  let q = 0.8, url = jpeg(img, 1280, q);
  while (url.length > 2_500_000 && q > 0.4) { q -= 0.15; url = jpeg(img, 1024, q); }
  return url;
}

/* Sends the draft. For a bin, the bin id is the place (the position is extra detail); for this spot, the position is. */
export async function send(d, bin) {
  const pos = bin ? await quickPosition() : await getPosition(8000);
  if (!bin && !pos) throw new Error(t('need_loc'));
  const r = await api('/api/reports', { method: 'POST', body: {
    bin_id: bin ? bin.id : null, type: d.type, note: d.note || undefined, photo: d.photo || undefined,
    lat: pos?.lat, lng: pos?.lng, accuracy_m: pos?.acc } });
  store.set(MINE, [...(store.get(MINE, '') || '').split(',').filter(Boolean), r.id].slice(-30).join(','));
  return r;
}
