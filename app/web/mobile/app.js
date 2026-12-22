/* WasteGuide mobile app (v2): four tabs: Scan, Map, Rewards, Profile. This file wires the screens together.
   The work is in mobile/:
     state.js  shared state + helpers      strings/  text in every language, one file per area    geo.js  the user's location
     scan/     photo -> AI -> bin           map/      Leaflet + OpenStreetMap map, bin sheet, nearest bin
     report/   the problem report form, shown in the map's sheet */
import { createClassifier } from '../ai/classifier.js';
import { api, esc, store } from '../shared/api.js';
import { icon } from '../shared/icons.js';
import { $, S, t } from './state.js';
import { initScan, renderScan, refreshAiLine, leaveScan } from './scan/scan.js';
import { initMap, enterMap, leaveMap, renderMapText, showMyReports } from './map/map.js';
import { initReward, enterReward, renderRewardText } from './reward/reward.js';
import { initProfile, enterProfile, renderProfileText } from './profile/profile.js';
import { ensureWallet, refreshPoints } from './wallet.js';

const SCREENS = ['scan', 'map', 'reward', 'profile'];

/* The language picker: a button and a list in the app's style (not the browser's native select). */
const langBtn = $('#lang'), langList = $('#langList');
function renderLang() {
  langBtn.textContent = S.cfg.language_names[S.lang];
  langList.innerHTML = S.cfg.languages.map(l => `<li role="option" tabindex="-1" data-l="${l}" aria-selected="${l === S.lang}">${esc(S.cfg.language_names[l])}${l === S.lang ? icon('check', '', 2.6) : ''}</li>`).join('');
}
function openLang() {
  langList.hidden = false;
  langBtn.setAttribute('aria-expanded', 'true');
  (langList.querySelector('[aria-selected=true]') || langList.firstElementChild).focus();
}
function closeLang(returnFocus) {
  langList.hidden = true;
  langBtn.setAttribute('aria-expanded', 'false');
  if (returnFocus) langBtn.focus();
}
function chooseLang(l) {
  S.lang = l; store.set('rs.lang', l); chrome();
  if (S.screen === 'scan') renderScan();
  renderMapText(); renderRewardText(); renderProfileText();
  closeLang(true);
}
langBtn.onclick = () => (langList.hidden ? openLang() : closeLang(true));
langBtn.onkeydown = e => { if (e.key === 'ArrowDown') { e.preventDefault(); openLang(); } };
langList.onclick = e => { const li = e.target.closest('li[data-l]'); if (li) chooseLang(li.dataset.l); };
langList.onkeydown = e => {
  const items = [...langList.querySelectorAll('li')], i = items.indexOf(document.activeElement);
  if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length].focus(); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
  else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); chooseLang(document.activeElement.dataset.l); }
  else if (e.key === 'Escape') closeLang(true);
};
document.addEventListener('pointerdown', e => { if (!langList.hidden && !e.target.closest('.lang-pick')) closeLang(false); });

function chrome() {
  document.documentElement.lang = S.lang;
  document.documentElement.classList.toggle('kid-mode', S.kidMode);
  renderLang();
  $('.pts').setAttribute('aria-label', t('pf_points'));
  document.querySelectorAll('[data-k]').forEach(el => { el.textContent = t(el.dataset.k); });
}

function route() {
  const s = SCREENS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'scan';
  const prev = S.screen;
  S.screen = s;
  SCREENS.forEach(x => { $('#s-' + x).hidden = x !== s; });
  document.querySelectorAll('.tabs a').forEach(a => a.toggleAttribute('aria-current', a.dataset.s === s));
  if (prev === 'map' && s !== 'map') leaveMap();
  if (prev === 'scan' && s !== 'scan') leaveScan();
  if (s === 'scan' && (prev !== 'scan' || !$('#s-scan').innerHTML)) renderScan();
  if (s === 'map') { enterMap(); if (S.wantReports) { S.wantReports = false; showMyReports(); } }
  if (s === 'reward') enterReward();
  if (s === 'profile') enterProfile();
  refreshPoints();   // the top-bar counter is current on every tab
}


(async () => {
  document.querySelectorAll('[data-i]').forEach(el => { el.innerHTML = icon(el.dataset.i); });
  try { S.cfg = await api('/api/config'); }
  catch { document.body.innerHTML = '<p style="padding:32px;font:18px system-ui">Cannot reach the WasteGuide server. Start it with: npm start</p>'; return; }
  if (!S.cfg.languages.includes(S.lang)) S.lang = 'en';
  chrome();
  initScan(); initMap(); initReward(); initProfile();
  ensureWallet().then(refreshPoints);   // every phone gets a wallet on first launch; the top bar shows its points
  // Load the AI in the background; the scan screen waits for it only when a photo is taken.
  S.aiReady = createClassifier(S.cfg).then(ai => { S.ai = ai; return ai; })
    .catch(e => { console.error(e); S.ai = false; return null; })
    .finally(refreshAiLine);
  // Taught examples from staff (console > Review & teach) help the AI too.
  S.aiReady.then(ai => ai && api('/api/examples').then(ex => ai.setExamples(ex)).catch(() => {}));
  addEventListener('hashchange', route);
  route();
})();
