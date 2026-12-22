/* AI review tab: scans the AI was unsure about (unsure / all / corrected), the panel to correct one and teach the
   model, and the gallery of taught examples. Data: /api/scans, /api/examples. */
import './review.css';
import './review-examples.css';
import { api, esc, time } from '../../shared/api.js';
import { icon } from '../../shared/icons.js';
import { $, C, toast, binOf, iname, chip, setBadge, skelRows } from '../state.js';

const html = () => `
  <div class="head"><div><h1>AI review</h1><p class="sub">Check unsure scans. Correct one and the AI learns that object.</p></div></div>
  <div class="split">
    <div class="list-col">
      <div class="chips" role="group" aria-label="Filter" id="filters">
        <button data-f="review" aria-pressed="true">Needs review <span id="fCount"></span></button>
        <button data-f="all" aria-pressed="false">All scans</button>
        <button data-f="corrected" aria-pressed="false">Corrected</button>
      </div>
      <div class="table" id="rows"><div style="padding:0 16px">${skelRows(5, 44)}</div></div>
    </div>
    <aside class="card teach" id="teach" aria-label="Teach the model"></aside>
  </div>
  <section class="card"><h2>Taught examples</h2><p class="sub">Objects staff confirmed. The mobile app matches new photos against these first.</p><div class="gallery" id="examples">${skelRows(1, 80)}</div></section>`;

function badge(n) { setBadge('review', n); $('#fCount').textContent = n ? '· ' + n : ''; }

let filter = 'review', rows = [], sel = null, pick = null, otherName = '', otherBin = null;
const OTHER = 'other';

async function loadRows() {
  try {
    rows = await api(`/api/scans?filter=${filter}&limit=60&full=1`);
    if (sel && !rows.find(r => r.id === sel.id)) sel = null;
    renderRows(); renderTeach();
    api('/api/insights?days=1').then(d => badge(d.needs_review)).catch(() => {});
  } catch (e) { $('#rows').innerHTML = `<p class="empty bad" style="padding:16px">${esc(e.message)}</p>`; }
}
function renderRows() {
  if (!rows.length) {
    $('#rows').innerHTML = `<p class="empty" style="padding:18px">${filter === 'review' ? 'Nothing to review. Unsure scans and visitor-chosen bins appear here.' : 'No scans yet.'}</p>`;
    return;
  }
  $('#rows').innerHTML = rows.map(r => {
    const item = r.corrected_item || r.item, bin = r.corrected_bin || r.bin;
    const conf = r.confidence == null ? null : Math.round(r.confidence * 100);
    const what = r.corrected_item === OTHER ? (r.corrected_label || 'Other') : r.item === 'unknown' && !r.corrected_item ? 'Not sure · visitor chose' : iname(item);
    const th = r.thumb ? `<img class="thumb" src="${esc(r.thumb)}" alt="">` : `<div class="thumb">${icon(C.cfg.items[item]?.icon || 'unknown')}</div>`;
    return `<div class="srow ${sel && sel.id === r.id ? 'sel' : ''}">
      ${th}
      <div><div class="t">${esc(what)}${chip(bin)}</div><div class="m">${esc(r.location)} · ${esc(time(r.ts))}${r.corrected_item ? ' · corrected' : r.reviewed ? ' · checked' : ''}${r.simulated ? ' · sample' : ''}</div></div>
      <div class="conf">${conf == null ? '<b>Visitor</b>' : `<b>${conf}% sure</b><div class="tr"><i style="width:${conf}%;background:${conf < C.cfg.review_below * 100 ? 'var(--warn)' : 'var(--org)'}"></i></div>`}</div>
      <button data-id="${r.id}">${r.reviewed ? 'Edit' : 'Fix'}</button></div>`;
  }).join('');
}
function renderTeach() {
  const el = $('#teach');
  if (!sel) {
    el.innerHTML = `<h2>Teach the model</h2><p class="sub">Pick a scan on the left. If the AI got it wrong, choose what it really is and press <b>Save and teach</b>. The app will recognise that object from then on.</p>`;
    return;
  }
  const conf = sel.confidence == null ? null : Math.round(sel.confidence * 100);
  const said = sel.item === 'unknown' ? 'The AI was not sure, so the visitor chose a bin.' : `The AI said <b>${esc(iname(sel.item))}</b> (${conf}% sure).`;
  const isOther = pick === OTHER, b = pick ? C.cfg.bins[isOther ? otherBin : binOf(pick)] : null;
  const ready = pick && (!isOther || (otherName.trim() && otherBin));
  el.innerHTML = `<h2>Teach the model</h2>
    ${sel.thumb ? `<img class="photo" src="${esc(sel.thumb)}" alt="Photo from the scan">` : `<div class="photo">${sel.simulated ? 'No photo (sample data)' : 'No photo kept'}</div>`}
    <div class="sub" style="color:var(--ink)">${said} <span style="color:var(--mute)">What is it really?</span></div>
    <div class="choices">${Object.entries(C.cfg.items).filter(([k]) => k !== 'unknown').map(([k, it]) =>
      `<button data-k="${k}" aria-pressed="${pick === k}">${icon(it.icon)}<span>${esc(it.name.en)}</span></button>`).join('')}
      <button data-k="${OTHER}" aria-pressed="${isOther}">${icon('unknown')}<span>Others</span></button></div>
    ${isOther ? `<div class="other">
      <label for="otherName">What is it?</label>
      <input id="otherName" type="text" maxlength="60" placeholder="e.g. Coconut shell" value="${esc(otherName)}" autocomplete="off">
      <label>Which bin does it go in?</label>
      <div class="binpick">${Object.entries(C.cfg.bins).map(([k, bn]) => `<button data-b="${k}" aria-pressed="${otherBin === k}" style="background:${bn.tint};color:${bn.tint_ink}">${esc(bn.name.en)}</button>`).join('')}</div>
    </div>` : ''}
    ${b ? `<div class="goes" style="background:${b.tint};color:${b.tint_ink}"><span>Goes in</span><b>${esc(b.name.en)} bin</b></div>` : ''}
    <div class="actions">
      <button class="btn" id="saveTeach" ${ready && !isOther && sel.learnable ? '' : 'disabled'}>Save and teach</button>
      <button class="btn ghost" id="saveOnly" ${ready ? '' : 'disabled'}>Save only</button>
    </div>
    ${sel.item !== 'unknown' && !sel.reviewed ? `<div class="right"><button class="btn ghost" id="looksRight">The AI was right</button></div>` : ''}
    ${isOther ? '<p class="sub">Others is saved as a correction with your name for it. Teaching works for the listed items only.</p>' : ''}
    <p class="sub">${sel.learnable ? 'Teaching stores this photo’s AI fingerprint so the app recognises the same object next time. The photo itself is kept with the example, so don’t teach photos that show a person.' : 'This scan has no photo data, so it can be corrected but not taught.'}</p>
    <p class="sub">Privacy: photos are kept only for scans that need review, and are deleted once reviewed or after ${C.cfg.photo_retention_days ?? 7} days.</p>`;
  el.querySelector('.choices').onclick = e => { const x = e.target.closest('button[data-k]'); if (x) { pick = x.dataset.k; renderTeach(); } };
  const on = el.querySelector('#otherName');
  if (on) {
    on.oninput = () => { otherName = on.value; const ok = otherName.trim() && otherBin; $('#saveOnly').disabled = !ok; };
    el.querySelector('.binpick').onclick = e => { const x = e.target.closest('button[data-b]'); if (x) { otherBin = x.dataset.b; renderTeach(); } };
    if (!otherName) on.focus();
  }
  const send = async (teach) => {
    try {
      const r = await api(`/api/scans/${sel.id}/correct`, { method: 'POST', body: isOther ? { item: OTHER, label: otherName.trim(), bin: otherBin, teach } : { item: pick, teach } });
      toast(teach ? `Saved. The model learned this ${iname(r.item).toLowerCase()} (example #${r.example_id}).` : 'Correction saved.');
      sel = null; pick = null; otherName = ''; otherBin = null; loadRows(); if (teach) loadExamples();
    } catch (e) { toast(e.message, true); }
  };
  $('#saveTeach').onclick = () => send(true);
  $('#saveOnly').onclick = () => send(false);
  const lr = $('#looksRight');
  if (lr) lr.onclick = async () => { try { await api(`/api/scans/${sel.id}/confirm`, { method: 'POST', body: {} }); toast('Marked as correct.'); sel = null; loadRows(); } catch (e) { toast(e.message, true); } };
}
/** Called by the 8 s refresh: reload the list unless staff are in the middle of correcting a scan. */
const refreshRows = () => { if (!sel) loadRows(); };

async function loadExamples() {
  try {
    const ex = await api('/api/examples?meta=1');
    $('#examples').innerHTML = ex.length ? ex.map(e => `<div class="ex">${e.thumb ? `<img src="${esc(e.thumb)}" alt="">` : '<img alt="">'}<div><span><b>${esc(iname(e.item))}</b><br><small style="color:var(--mute)">${esc(e.ts.slice(0, 16).replace('T', ' '))}</small></span><button data-id="${e.id}" aria-label="Remove example">${icon('trash')}</button></div></div>`).join('')
      : '<p class="empty">Nothing taught yet. Correct a scan above with <b>Save and teach</b>.</p>';
  } catch (e) { if (e.status !== 401) $('#examples').innerHTML = `<p class="bad">${esc(e.message)}</p>`; }
}

function show() { loadRows(); loadExamples(); }

function init() {
  $('#examples').onclick = async e => {
    const b = e.target.closest('button[data-id]'); if (!b) return;
    b.disabled = true;
    try { await api('/api/examples/' + b.dataset.id, { method: 'DELETE' }); toast('Example removed.'); loadExamples(); } catch (err) { toast(err.message, true); b.disabled = false; }
  };
  $('#rows').onclick = e => { const b = e.target.closest('button[data-id]'); if (!b) return; sel = rows.find(r => r.id === +b.dataset.id); pick = sel.corrected_item || (sel.item !== 'unknown' ? sel.item : null); otherName = sel.corrected_item === OTHER ? sel.corrected_label || '' : ''; otherBin = sel.corrected_item === OTHER ? sel.corrected_bin : null; renderRows(); renderTeach(); };
  $('#filters').onclick = e => { const b = e.target.closest('button'); if (!b) return; filter = b.dataset.f; sel = null; document.querySelectorAll('#filters button').forEach(x => x.setAttribute('aria-pressed', x === b)); loadRows(); };
}

export default { id: 'review', label: 'AI review', badge: true, html, init, show, refresh: { ms: 8000, run: refreshRows } };
