/* Profile tab: this phone's points, correct bin checks, CO2 estimate, wallet code, and a link to Your reports. */
import './profile.css';
import { esc, store } from '../../shared/api.js';
import { icon } from '../../shared/icons.js';
import { $, S, t, bname, toast } from '../state.js';
import { checkStats, getWalletId, loadWallet } from '../wallet.js';

let wallet = null, loaded = false;
const RANGES = [{ k: '1D', days: 1 }, { k: '1W', days: 7 }, { k: '1M', days: 30 }, { k: '1Y', days: 365 }];
let range = store.get('rs.range', '1W');
if (!RANGES.some(r => r.k === range)) range = '1W';
const root = () => $('#s-profile');

export function initProfile() {
  root().onclick = async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.range) { range = b.dataset.range; store.set('rs.range', range); return render(); }
    if (b.id === 'pfReports') { S.wantReports = true; location.hash = '#map'; }
    else if (b.id === 'pfKids') {
      S.kidMode = !S.kidMode;
      store.set('rs.kids', String(S.kidMode));
      document.documentElement.classList.toggle('kid-mode', S.kidMode);
      render();
    }
    else if (b.id === 'pfCopy') {
      try { await navigator.clipboard.writeText(getWalletId()); toast(t('pf_copied')); }
      catch { toast(getWalletId()); }   // no clipboard (plain http): show the full code to copy by hand
    }
  };
}

export async function enterProfile() {
  render();
  wallet = await loadWallet(); loaded = true;   // loadWallet never throws: null means offline, shown as '–'
  if (S.screen === 'profile') render();
}
export function renderProfileText() { if (S.screen === 'profile') render(); }

const fmtCo2 = g => g >= 1000 ? (g / 1000).toFixed(1) + ' kg' : Math.round(g) + ' g';

/* Trash sorted: the correct checks on this phone in the chosen period, split by bin. */
function trashCard() {
  const days = RANGES.find(r => r.k === range).days;
  const st = checkStats(days), keys = Object.keys(S.cfg.bins);
  const max = Math.max(1, ...keys.map(k => st.byBin[k] || 0));
  const rows = keys.map(k => {
    const n = st.byBin[k] || 0;
    return `<div class="bar-row" style="--c:${S.cfg.bins[k].color}"><i class="dot"></i><span>${esc(bname(k))}</span>
      <div class="track"><i class="fill" style="width:${(n / max * 100).toFixed(1)}%"></i></div><b class="val">${n}</b></div>`;
  }).join('');
  return `<section class="group trash">
    <div class="row"><span>${esc(t('pf_trash'))}</span><b class="val">${st.correct}</b></div>
    <div class="seg" role="group" aria-label="${esc(t('pf_period'))}">${RANGES.map(r => `<button data-range="${r.k}" aria-pressed="${r.k === range}">${r.k}</button>`).join('')}</div>
    ${st.correct ? rows : `<div class="row muted">${esc(t('pf_none'))}</div>`}
  </section>`;
}

/* Placeholder with the same layout as the screen, shown until the first wallet request has answered. */
function skeleton() {
  const row = `<div class="row"><i class="skel skel-line" style="width:45%"></i><i class="skel skel-block" style="width:44px;height:20px"></i></div>`;
  root().innerHTML = `<div class="page pf" aria-busy="true"><h1 class="large">${esc(t('tab_profile'))}</h1>
    <section class="group"><div class="row"><i class="skel skel-circle" style="width:40px"></i>
      <div class="txt"><i class="skel skel-line" style="width:50%"></i><i class="skel skel-line" style="width:30%"></i></div></div></section>
    <section class="group">${row}${row}${row}${row}</section>
    <section class="group">${row}${row}</section></div>`;
}

function render() {
  if (!loaded) return skeleton();
  const st = checkStats(), id = getWalletId();
  root().innerHTML = `<div class="page pf">
    <h1 class="large">${esc(t('tab_profile'))}</h1>
    <section class="group"><div class="row"><span class="avatar">${icon('user', '', 1.8)}</span>
      <div class="txt"><b>${esc(t('pf_wallet'))}</b><span class="mono">${esc(id.slice(0, 8) || '–')}</span></div>
      ${id ? `<button class="link" id="pfCopy">${esc(t('pf_copy'))}</button>` : ''}</div></section>
    ${trashCard()}
    <section class="group">
      <div class="row"><span>${esc(t('pf_points'))}</span><b class="val">${wallet ? wallet.points : '–'}</b></div>
      <div class="row"><span>${esc(t('pf_co2'))}<em class="tag">${esc(t('pf_estimate'))}</em></span><b class="val">${esc(fmtCo2(st.co2_g))}</b></div>
    </section>
    <section class="group kids-setting">
      <div class="row"><div class="txt"><b>${esc(t('pf_kids_mode'))}</b><span>${esc(t('pf_kids_hint'))}</span></div>
        <button type="button" class="kids-switch" id="pfKids" role="switch" aria-checked="${S.kidMode}" aria-label="${esc(t('pf_kids_mode'))}">
          <span></span></button></div>
    </section>
    <section class="group"><button class="row" id="pfReports"><span>${esc(t('your_reports'))}</span>${icon('chevron', 'chev')}</button></section>
    <p class="foot">${esc(t('pf_note'))}</p></div>`;
}
