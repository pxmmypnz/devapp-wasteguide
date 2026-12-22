/* Bins tab: bin health at a glance, the bins on the mobile app's map (problems first, type toggles, hide/show), and
   the add-bin form. Data: /api/bins. Bins are real only (OpenStreetMap import or added here), never sample data. */
import './bins.css';
import { api, esc } from '../../shared/api.js';
import { $, C, toast, kpi, PROBLEMS, skelKpis, skelRows, clearSkel } from '../state.js';

let all = [];
const mapLink = (lat, lng) => lat == null ? '' : ` · <a href="https://www.google.com/maps/search/?api=1&query=${lat},${lng}" target="_blank" rel="noopener">map</a>`;

const html = () => `
  <div class="head"><div><h1>Bins</h1><p class="sub">The bins the mobile app's map shows. Imported from OpenStreetMap (<code>python3 app/tools/import_osm_bins.py</code>) or added here.</p></div></div>
  <div class="kpis" id="bKpis">${skelKpis(4)}</div>
  <div class="cards">
    <section class="card span2"><h2>All bins <span class="sub" id="bCount"></span></h2>
      <p class="sub">Bins with open problems come first. Check the types: OpenStreetMap often only says "litter bin".</p>
      <div class="table" id="bRows"><div style="padding:0 14px">${skelRows(5, 44)}</div></div></section>
    <form class="card" id="bForm">
      <h2>Add a bin</h2>
      <label class="field">Name<input id="bName" maxlength="80" placeholder="e.g. Tha Phae Gate, north side" required></label>
      <div class="field">Takes<div class="checks">${Object.entries(C.cfg.bins).map(([k, b]) => `<label><input type="checkbox" name="bType" value="${k}" ${k === 'general' ? 'checked' : ''}> ${esc(b.name.en)}</label>`).join('')}</div></div>
      <div class="ll"><label class="field">Latitude<input id="bLat" inputmode="decimal" required></label><label class="field">Longitude<input id="bLng" inputmode="decimal" required></label></div>
      <button class="btn ghost" type="button" id="bHere">Use this device's location</button>
      <p class="sub">Tip: in Google Maps, long-press the spot and copy the numbers.</p>
      <button class="btn" type="submit">Add bin</button>
      <p class="sub" id="bMsg"></p>
    </form>
  </div>`;

function render() {
  const on = all.filter(b => b.active), blocked = on.filter(b => b.blocked), issues = on.filter(b => b.open_issues.length);
  const takes = t => on.filter(b => b.types.includes(t)).length;
  $('#bKpis').innerHTML = [
    kpi({ label: 'Bins on the map', value: on.length, note: all.length > on.length ? `${all.length - on.length} hidden` : 'all shown' }),
    kpi({ label: "Can't be used", value: blocked.length, warn: blocked.length > 0, note: 'full, broken or missing' }),
    kpi({ label: 'With any open problem', value: issues.length, warn: issues.length > 0, note: 'see Reports', href: '#reports' }),
    kpi({ label: 'Take recyclables', value: takes('recycle'), note: `${takes('organic')} take organic waste` })
  ].join('');
  $('#bCount').textContent = `· ${on.length} active`;
  const rows = [...all].sort((a, b) => (b.active - a.active) || (b.blocked - a.blocked) || (b.open_issues.length - a.open_issues.length) || a.id - b.id);
  $('#bRows').innerHTML = rows.length ? rows.map(b => `<div class="brow ${b.active ? '' : 'off'}">
    <div><b>${esc(b.name)}</b> <span class="mute">#${b.id}</span><div class="m">${b.source === 'osm' ? 'OpenStreetMap' : b.source === 'sample' ? 'Sample (simulated)' : b.source === 'user' ? 'Added by a user' : 'Staff'}${b.open_issues.length ? ` · <span class="bad">${esc(b.open_issues.map(i => PROBLEMS[i] || i).join(', '))}</span>` : ''}${mapLink(b.lat, b.lng)}</div></div>
    <div class="tps">${Object.entries(C.cfg.bins).map(([k, x]) => `<button data-id="${b.id}" data-t="${k}" aria-pressed="${b.types.includes(k)}" style="background:${x.color};color:${x.ink}" title="Toggle ${esc(x.name.en)}">${esc(x.name.en)}</button>`).join('')}</div>
    <button class="btn ghost" data-act="${b.id}">${b.active ? 'Hide' : 'Show'}</button></div>`).join('')
    : '<p class="empty" style="padding:14px">No bins yet. Import them from OpenStreetMap or add them on the right.</p>';
}

async function show() {
  try { all = await api('/api/bins?all=1&limit=500'); render(); }
  catch (e) { if (e.status !== 401) { clearSkel('bins'); $('#bRows').innerHTML = `<p class="bad" style="padding:14px">${esc(e.message)}</p>`; } }
}

function init() {
  $('#bRows').onclick = async e => {
    const tb = e.target.closest('button[data-t]'), ab = e.target.closest('button[data-act]');
    try {
      if (tb) {
        const b = all.find(x => x.id === +tb.dataset.id), k = tb.dataset.t;
        const types = b.types.includes(k) ? b.types.filter(x => x !== k) : [...b.types, k];
        if (!types.length) return toast('A bin must take at least one type.', true);
        await api('/api/bins/' + b.id, { method: 'POST', body: { types } }); show();
      }
      if (ab) { const b = all.find(x => x.id === +ab.dataset.act); await api('/api/bins/' + b.id, { method: 'POST', body: { active: !b.active } }); show(); }
    } catch (err) { toast(err.message, true); }
  };
  $('#bHere').onclick = () => {
    if (!navigator.geolocation) return toast('This browser has no location.', true);
    navigator.geolocation.getCurrentPosition(p => { $('#bLat').value = p.coords.latitude.toFixed(6); $('#bLng').value = p.coords.longitude.toFixed(6); },
      err => toast('Location not available: ' + err.message, true), { enableHighAccuracy: true, timeout: 10000 });
  };
  $('#bForm').onsubmit = async e => {
    e.preventDefault();
    const types = [...document.querySelectorAll('#bForm input[name=bType]:checked')].map(x => x.value);
    try {
      const b = await api('/api/bins', { method: 'POST', body: { name: $('#bName').value, lat: $('#bLat').value, lng: $('#bLng').value, types } });
      $('#bMsg').textContent = `Added bin #${b.id}.`; $('#bName').value = ''; show();
    } catch (err) { $('#bMsg').textContent = err.message; }
  };
}

export default { id: 'bins', label: 'Bins', html, init, show, refresh: { ms: 15000, run: show } };
