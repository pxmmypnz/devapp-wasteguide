/* Console state and helpers shared by every admin tab (admin/*.js). Nothing here draws a tab.
   C.cfg   /api/config            C.days  the period picked (1, 7 or 30; one period for every tab)
   C.sim   include sample data     C.dash  last /api/dashboard (district rows)   C.ins  last /api/insights (metrics)
   loadData() fetches dashboard + insights together and tells the tabs that listen (onData). */
import { api, esc } from '../shared/api.js';

export const $ = s => document.querySelector(s);
export const C = { cfg: null, days: 7, sim: true, dash: null, ins: null, geo: null, geoErr: null };

export const toast = (msg, err) => { const t = $('#toast'); t.textContent = msg; t.classList.toggle('err', !!err); t.hidden = false; clearTimeout(toast.h); toast.h = setTimeout(() => t.hidden = true, 3200); };
export const binOf = item => C.cfg.items[item]?.bin;
export const iname = item => C.cfg.items[item]?.name.en || item;
export const binName = b => { const n = C.cfg.bins[b]?.name.en || b; return n[0] + n.slice(1).toLowerCase(); };
export const chip = b => b && C.cfg.bins[b] ? `<span class="chip" style="background:${C.cfg.bins[b].tint};color:${C.cfg.bins[b].tint_ink}">${esc(C.cfg.bins[b].name.en)}</span>` : '';
export const pct = (a, b) => b ? Math.round(a / b * 100) + '%' : '–';
export const fmtTs = ts => ts ? ts.replace('T', ' ').slice(0, 16) : '';
export const PERIOD = { 1: 'today', 7: 'last 7 days', 30: 'last 30 days' };
export const PREV = { 1: 'yesterday', 7: 'previous 7 days', 30: 'previous 30 days' };

/** A KPI tile. delta: { text, good } shows a coloured change line under the value. */
export const kpi = ({ label, value, note = '', href, warn, delta }) => `<${href ? `a href="${href}"` : 'div'} class="kpi ${warn ? 'warn' : ''}">
  <span>${esc(label)}</span><b>${esc(value)}</b>${delta ? `<em class="delta ${delta.good == null ? '' : delta.good ? 'up' : 'down'}">${esc(delta.text)}</em>` : ''}<small>${esc(note)}</small></${href ? 'a' : 'div'}>`;

/* Loading placeholders (shared .skel styles): they sit inside a container until the real markup replaces them.
   clearSkel() removes any left in a tab when its first load failed, so no placeholder stays on screen. */
export const skelKpis = n => Array.from({ length: n }, () => `<div class="kpi" data-skel aria-busy="true"><i class="skel skel-line" style="width:55%"></i><i class="skel skel-block" style="width:40%;height:34px;margin:10px 0"></i><i class="skel skel-line" style="width:70%;height:12px"></i></div>`).join('');
export const skelRows = (n, h = 18) => Array.from({ length: n }, (_, i) => `<i class="skel skel-line" data-skel style="height:${h}px;margin:12px 0;width:${100 - (i % 3) * 12}%"></i>`).join('');
export const clearSkel = id => document.querySelectorAll(`#v-${id} [data-skel]`).forEach(e => e.remove());

/** Stacked bars, one column per entry of cols ({ label, v: { bin: n } }), coloured by bin. */
export function stackedBars(cols) {
  const keys = Object.keys(C.cfg.bins), tot = v => keys.reduce((a, k) => a + (v[k] || 0), 0);
  const max = Math.max(1, ...cols.map(c => tot(c.v)));
  return cols.map(c => `<div class="col" title="${esc(c.label)}: ${tot(c.v)}">${keys.map(k => `<i style="height:${(c.v[k] || 0) / max * 100}%;background:${C.cfg.bins[k].color}"></i>`).join('')}</div>`).join('');
}
export const binLegend = () => Object.keys(C.cfg.bins).map(k => `<span><i style="background:${C.cfg.bins[k].color}"></i>${esc(binName(k))}</span>`).join('');

/** The period switch markup. Any tab may put it in its header; console.js keeps every copy in step. */
export const periodSeg = () => `<div class="seg period" role="group" aria-label="Period">${[[1, 'Today'], [7, '7 days'], [30, '30 days']]
  .map(([d, l]) => `<button data-d="${d}" aria-pressed="${d === C.days}">${l}</button>`).join('')}</div>`;

/* nav badges: console.js gives each tab with badge:true a <span id="badge-<tab id>"> */
export function setBadge(tab, n) { const b = document.getElementById('badge-' + tab); if (b) { b.hidden = !n; b.textContent = n; } }

/* shared by Reports and Bins */
export const PROBLEMS = { full: 'Full', broken: 'Broken', missing: 'Missing', dirty: 'Dirty / smelly', wrong_type: 'Wrong bin type', other: 'Other' };
export const STATUS = { open: 'Open', in_progress: 'In progress', resolved: 'Resolved' };

/* ---------- shared data: /api/dashboard + /api/insights (+ district boundaries once) ---------- */
const listeners = [];
let seq = 0;
export const onData = fn => listeners.push(fn);
export async function loadData() {
  const n = ++seq;
  if (!C.geo && !C.geoErr) {
    try { C.geo = await api('/api/geo/districts'); } catch (e) { C.geoErr = e.status === 404 ? 'District boundaries are not installed on the server yet.' : e.message; }
  }
  const q = `days=${C.days}&sim=${C.sim ? 1 : 0}`;
  const [dash, ins] = await Promise.all([api('/api/dashboard?' + q), api('/api/insights?' + q)]);
  if (n !== seq) return;            // a newer request (period changed) already answered
  C.dash = dash; C.ins = ins;
  setBadge('reports', ins.reports.open);
  setBadge('review', ins.needs_review);
  listeners.forEach(f => f());
}
