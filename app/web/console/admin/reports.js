/* Reports tab: how the report backlog is doing (open, waiting too long, time to fix), what gets reported, which bins
   cause the most trouble, and the report list with a status picker. Replaces the old Alerts tab and the report half of
   "Bins & reports". Data: C.ins.reports / C.ins.worst_bins (loadData) and /api/reports for the list. */
import './reports.css';
import { api, esc } from '../../shared/api.js';
import { icon } from '../../shared/icons.js';
import { $, C, toast, kpi, periodSeg, onData, loadData, fmtTs, skelKpis, skelRows, clearSkel, PROBLEMS, STATUS, PERIOD } from '../state.js';

let filter = 'open';

const html = () => `
  <div class="head">
    <div><h1>Reports</h1><p class="sub">Problems visitors report at bins. <span class="sample" id="rSim" hidden>Includes sample data</span></p></div>
    ${periodSeg()}
  </div>
  <div class="kpis five" id="rKpis">${skelKpis(5)}</div>
  <div class="cards">
    <section class="card"><h2>What gets reported</h2><p class="sub" id="rTypesSub"></p><div id="rTypes">${skelRows(4)}</div></section>
    <section class="card"><h2>Bins with the most problems</h2><p class="sub">Open reports first, then reports this period</p><div id="rWorst">${skelRows(4)}</div></section>
  </div>
  <section class="card">
    <div class="head"><h2>Problem reports</h2>
      <div class="chips" role="group" aria-label="Report status" id="rFilters">${[['open', 'Open'], ['in_progress', 'In progress'], ['resolved', 'Resolved'], ['', 'All']]
        .map(([k, l]) => `<button data-s="${k}" aria-pressed="${k === filter}">${l}</button>`).join('')}</div></div>
    <div class="table" id="rRows"><div style="padding:0 14px">${skelRows(4, 44)}</div></div>
  </section>`;

function renderSummary() {
  if (!C.ins) return;
  const r = C.ins.reports;
  $('#rSim').hidden = !C.ins.includes_simulated;
  $('#rKpis').innerHTML = [
    kpi({ label: 'Open', value: r.open, warn: r.open > 0, note: 'not picked up yet' }),
    kpi({ label: 'In progress', value: r.in_progress, note: 'someone is on it' }),
    kpi({ label: 'Waiting over 48 h', value: r.overdue, warn: r.overdue > 0, note: r.overdue ? 'oldest first below' : 'none' }),
    kpi({ label: 'Time to fix', value: r.median_fix_h == null ? '–' : r.median_fix_h + ' h', note: `median, ${r.resolved} fixed ${PERIOD[C.days]}` }),
    kpi({ label: 'New reports', value: r.new, note: PERIOD[C.days] })
  ].join('');
  const types = Object.entries(r.by_type).sort((a, b) => b[1] - a[1]), max = Math.max(1, ...types.map(t => t[1]));
  $('#rTypesSub').textContent = `${r.new} reports ${PERIOD[C.days]}`;
  $('#rTypes').innerHTML = types.length ? types.map(([t, n]) => `<div class="trow"><span>${icon(t in PROBLEMS ? t : 'other')}${esc(PROBLEMS[t] || t)}</span><div class="meter"><i style="width:${n / max * 100}%"></i></div><b>${n}</b></div>`).join('')
    : '<p class="empty">No reports in this period.</p>';
  $('#rWorst').innerHTML = C.ins.worst_bins.length ? C.ins.worst_bins.map(b => `<div class="kv"><span><b style="color:var(--ink)">${esc(b.name || 'Bin')} #${b.id}</b> · ${esc(b.district || 'unknown district')}</span>
      <span>${b.open ? `<b class="bad">${b.open} open</b> · ` : ''}${b.total} this period</span></div>`).join('')
    : '<p class="empty">No bin has a report yet.</p>';
}

async function loadList() {
  try {
    let rows = await api('/api/reports?limit=200' + (filter ? '&status=' + filter : ''));
    if (!C.sim) rows = rows.filter(r => !r.simulated);
    if (filter === 'open') rows.sort((a, b) => a.ts < b.ts ? -1 : 1);   // oldest open report first: that is the one to deal with
    $('#rRows').innerHTML = rows.length ? rows.map(r => `<div class="rrow ${r.status === 'resolved' ? 'done' : ''}">
      ${r.has_photo ? `<a href="/api/reports/${r.id}/photo" target="_blank" rel="noopener"><img src="/api/reports/${r.id}/photo" alt="Photo of report ${r.id}" loading="lazy"></a>` : `<div class="noph">${icon(r.type in PROBLEMS ? r.type : 'other')}</div>`}
      <div><div class="t">#${r.id} · ${esc(PROBLEMS[r.type] || r.type)} · ${esc(r.bin_name || 'No bin / not on the map')}${r.bin_id ? ` #${r.bin_id}` : ''}${r.simulated ? ' <span class="sample">sample</span>' : ''}</div>
        <div class="m">${esc(r.district || 'Unknown district')} · ${esc(fmtTs(r.ts))}${r.status !== 'open' ? ` · updated ${esc(fmtTs(r.updated))}` : ''}</div>
        ${r.note && !r.simulated ? `<div>${esc(r.note)}</div>` : ''}</div>
      <select data-id="${r.id}" aria-label="Status of report ${r.id}">${Object.entries(STATUS).map(([k, l]) => `<option value="${k}" ${k === r.status ? 'selected' : ''}>${l}</option>`).join('')}</select></div>`).join('')
      : `<p class="empty" style="padding:14px">${filter === 'open' ? 'No open reports.' : 'No reports.'} Reports sent from the mobile app appear here.</p>`;
  } catch (e) { if (e.status !== 401) $('#rRows').innerHTML = `<p class="bad" style="padding:14px">${esc(e.message)}</p>`; }
}

async function show() { loadList(); try { await loadData(); } catch { clearSkel('reports'); /* the KPI row keeps its last numbers */ } }

function init() {
  onData(renderSummary);
  $('#rFilters').onclick = e => { const b = e.target.closest('button'); if (!b) return; filter = b.dataset.s; document.querySelectorAll('#rFilters button').forEach(x => x.setAttribute('aria-pressed', x === b)); loadList(); };
  $('#rRows').onchange = async e => {
    const s = e.target.closest('select[data-id]'); if (!s) return;
    try { await api(`/api/reports/${s.dataset.id}/status`, { method: 'POST', body: { status: s.value } }); toast(`Report #${s.dataset.id}: ${STATUS[s.value]}`); show(); }
    catch (err) { toast(err.message, true); loadList(); }
  };
}

export default { id: 'reports', label: 'Reports', badge: true, html, init, show };
