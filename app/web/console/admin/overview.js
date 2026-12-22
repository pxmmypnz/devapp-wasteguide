/* Overview tab: five headline numbers with the change since the period before, a short "needs attention" list,
   items sorted over time, tourist zones, mis-sorted items, what people scan, estimated impact, and the sample-data bar.
   Data: C.ins (/api/insights) via loadData() in state.js. */
import './overview.css';
import { api, esc } from '../../shared/api.js';
import { $, C, toast, iname, binOf, binName, kpi, stackedBars, binLegend, periodSeg, onData, loadData, PERIOD, PREV, skelKpis, skelRows, clearSkel } from '../state.js';

const html = () => `
  <div class="head">
    <div><h1>Overview</h1><p class="sub">Chiang Mai · <span id="ovSub"></span> <span class="sample" id="ovSim" hidden>Includes sample data</span></p></div>
    ${periodSeg()}
  </div>
  <div class="kpis five" id="ovKpis" aria-label="Key figures">${skelKpis(5)}</div>
  <section class="card" aria-labelledby="attnT"><h2 id="attnT">Needs attention</h2><ul class="todo" id="ovAttn"><li data-skel>${skelRows(2, 40)}</li></ul></section>
  <div class="cards">
    <section class="card span2"><h2 id="ovTrendT">Items sorted</h2><p class="sub">Scans in the mobile app, by bin type</p>
      <div class="bars" id="ovTrend">${skelRows(1, 120)}</div><div class="axis" id="ovAxis"></div><div class="legend" id="ovLegend"></div></section>
    <section class="card"><h2>Tourist zones</h2><p class="sub">Items sorted, and the share put in the right bin</p><div id="ovZones">${skelRows(4)}</div></section>
    <section class="card"><h2>Most mis-sorted items</h2><p class="sub">Share of bin checks where the wrong bin was used</p><div id="ovMis">${skelRows(4)}</div></section>
    <section class="card"><h2>What people scan</h2><p class="sub">Most common items</p><div id="ovItems">${skelRows(4)}</div></section>
    <section class="card"><h2>Estimated impact</h2><p class="sub">From typical item weights, not measured. A pilot bin audit will replace these.</p><div id="ovImpact">${skelRows(4)}</div></section>
  </div>
  <div class="demo">
    <label><input type="checkbox" id="incSim" ${C.sim ? 'checked' : ''}> Include sample data</label>
    <button class="btn ghost" id="addDemo">Add sample data</button>
    <button class="btn ghost" id="rmDemo">Remove sample data</button>
    <span class="hint">Sample data is two months of made-up use, for pitching before real scans exist. It is always labelled.</span>
  </div>`;

/** Change against the previous period: percent for counts, points for percentages. */
function delta(now, prev, kind) {
  if (now == null || prev == null || (kind === 'count' && !prev)) return { text: `no data for ${PREV[C.days]}`, good: null };
  const d = kind === 'count' ? Math.round((now - prev) / prev * 100) : now - prev;
  const unit = kind === 'count' ? '%' : ' pts';
  return { text: `${d > 0 ? '▲' : d < 0 ? '▼' : '='} ${Math.abs(d)}${unit} vs ${PREV[C.days]}`, good: d === 0 ? null : d > 0 };
}

function render() {
  if (!$('#ovKpis') || !C.ins) return;
  const s = C.ins, n = s.now, p = s.prev, r = s.reports;
  $('#ovSub').textContent = PERIOD[C.days];
  $('#ovSim').hidden = !s.includes_simulated;
  $('#ovKpis').innerHTML = [
    kpi({ label: 'Items sorted', value: n.items.toLocaleString(), delta: delta(n.items, p.items, 'count'), note: 'photos scanned in the app' }),
    kpi({ label: 'Sorted correctly', value: n.accuracy_pct == null ? '–' : n.accuracy_pct + '%', delta: delta(n.accuracy_pct, p.accuracy_pct, 'pts'),
      note: n.checks ? `of ${n.checks.toLocaleString()} bin checks` : 'no bin checks yet' }),
    kpi({ label: 'Kept out of general waste', value: n.diverted_pct == null ? '–' : n.diverted_pct + '%', delta: delta(n.diverted_pct, p.diverted_pct, 'pts'),
      note: 'recycle + organic share' }),
    kpi({ label: 'Open reports', value: r.open + r.in_progress, href: '#reports', warn: r.overdue > 0,
      note: r.overdue ? `${r.overdue} waiting over 48 h` : r.median_fix_h != null ? `fixed in ${r.median_fix_h} h (median)` : 'none fixed yet' }),
    kpi({ label: "Bins that can't be used", value: r.blocked_bins, href: '#bins', warn: r.blocked_bins > 0, note: `of ${r.bins_total} bins on the map` })
  ].join('');

  $('#ovAttn').innerHTML = s.attention.length
    ? s.attention.map(a => `<li class="${a.severity}"><a href="${a.href}"><b>${esc(a.title)}</b><span>${esc(a.detail)}</span></a></li>`).join('')
    : '<li class="ok"><b>All clear</b><span>No blocked bins, overdue reports or low-accuracy zones.</span></li>';

  const t = s.trend.points;
  $('#ovTrend').innerHTML = stackedBars(t.map(x => ({ label: x.label, v: x })));
  if (s.trend.kind === 'hour') $('#ovAxis').innerHTML = ['00:00', '06:00', '12:00', '18:00', '23:00'].map(x => `<span>${x}</span>`).join('');
  else { const step = t.length > 7 ? 7 : 1; $('#ovAxis').innerHTML = t.filter((_, i) => i % step === 0).map(x => `<span>${x.label.slice(5).replace('-', '/')}</span>`).join(''); }
  $('#ovTrendT').textContent = n.items ? `${n.items.toLocaleString()} items sorted ${s.trend.kind === 'hour' ? 'today, by hour' : 'per day'}` : 'No items sorted in this period yet';
  $('#ovLegend').innerHTML = binLegend();

  const keys = Object.keys(C.cfg.bins);
  $('#ovZones').innerHTML = s.zones.some(z => z.items) ? s.zones.map(z => `<div class="zrow">
      <span>${esc(z.name)}</span>
      <div class="stack" title="${keys.map(k => `${binName(k)} ${z.by_bin[k] || 0}`).join(' · ')}">${keys.map(k => `<i style="width:${z.items ? (z.by_bin[k] || 0) / z.items * 100 : 0}%;background:${C.cfg.bins[k].color}"></i>`).join('')}</div>
      <b>${z.items}</b><em class="${z.accuracy_pct != null && z.accuracy_pct < 60 ? 'bad' : ''}">${z.accuracy_pct == null ? '–' : z.accuracy_pct + '%'}</em></div>`).join('')
      + (s.other_area_items ? `<p class="hint">${s.other_area_items} more items outside these zones (see Districts).</p>` : '')
    : '<p class="empty">No scans in the tourist zones yet.</p>';

  $('#ovMis').innerHTML = s.misplaced.length ? s.misplaced.map(m => `<div class="mrow"><span>${esc(iname(m.item))}<small>goes in ${esc(binName(m.bin))}</small></span>
      <div class="meter"><i style="width:${m.wrong_pct}%"></i></div><b>${m.wrong_pct}%</b></div>`).join('')
    : '<p class="empty">Not enough bin checks yet.</p>';

  const total = s.top_items.reduce((a, x) => a + x.n, 0) || 1;
  $('#ovItems').innerHTML = s.top_items.length ? s.top_items.map(x => `<div class="dotrow"><i style="background:${C.cfg.bins[binOf(x.item)]?.color || '#9BA59F'}"></i><span>${esc(iname(x.item))}</span><b>${x.n}</b></div>`).join('')
    + `<p class="hint">Top ${s.top_items.length} items are ${Math.round(total / Math.max(1, n.items) * 100)}% of all scans.</p>` : '<p class="empty">No scans yet.</p>';

  $('#ovImpact').innerHTML = [
    ['Waste sorted', `≈ ${n.weight_kg.toLocaleString()} kg`],
    ['CO₂e avoided (correct bin only)', `≈ ${n.co2_kg.toLocaleString()} kg`],
    ['Recyclables collected', `${(n.by_bin.recycle || 0).toLocaleString()} items`],
    ['Food waste kept out of landfill', `${(n.by_bin.organic || 0).toLocaleString()} items`]
  ].map(([k, v]) => `<div class="kv"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('');
}

async function show() {
  try { await loadData(); }
  catch (e) { if (e.status !== 401) { clearSkel('overview'); $('#ovKpis').innerHTML = `<p class="bad">Could not load the overview: ${esc(e.message)}</p>`; } }
}

function init() {
  onData(render);
  $('#incSim').onchange = e => { C.sim = e.target.checked; show(); };
  const demo = (method, verb) => async e => {
    e.target.disabled = true;
    try { const r = await api('/api/demo-data', { method }); toast(`${verb} ${(r.added ?? r.removed).toLocaleString()} sample rows`); await show(); }
    catch (err) { toast(err.message, true); }
    finally { e.target.disabled = false; }
  };
  $('#addDemo').onclick = demo('POST', 'Added');
  $('#rmDemo').onclick = demo('DELETE', 'Removed');
}

export default { id: 'overview', label: 'Overview', html, init, show, refresh: { ms: 10000, run: show } };
