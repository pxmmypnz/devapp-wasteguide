/* Manual sorting: choose a waste type, take a local-only photo, then find a matching bin. */
import './scan.css';
import { api, esc } from '../../shared/api.js';
import { icon } from '../../shared/icons.js';
import { $, S, t, iname, bname, jpeg, loadImage, toast } from '../state.js';
import { getPosition } from '../geo.js';

const root = () => $('#s-scan');
let selected = null, photo = null, saving = false, suggesting = false;

function home() {
  selected = null;
  photo = null;
  saving = false;
  const groups = Object.entries(S.cfg.bins).map(([binKey, bin]) => {
    const items = Object.entries(S.cfg.items).filter(([, item]) => item.bin === binKey && item.active !== false);
    if (!items.length) return '';
    return `<section class="manual-group" style="--mc:${bin.color};--mi:${bin.ink};--mt:${bin.tint}">
      <h2><span>${icon(bin.icons[0])}</span>${esc(bname(binKey))}</h2>
      <div class="manual-items">${items.map(([key, item]) => `<button type="button" class="manual-item" data-item="${esc(key)}">
        ${icon(item.icon || 'other')}<span>${esc(iname(key))}</span></button>`).join('')}</div>
    </section>`;
  }).join('');
  root().innerHTML = `<div class="manual-home">
    <header><h1>${esc(t(S.kidMode ? 'kids_scan_h' : 'scan_h'))}</h1>
      <p class="sub">${esc(t('manual_scan_sub'))}</p></header>
    <p class="manual-label">${esc(t('trash_types'))}</p>
    <div class="manual-groups">${groups}</div>
    <button class="manual-suggest-link" type="button" id="suggestOpen">${esc(t('suggest_type'))}</button>
    <p class="manual-privacy">${esc(t('local_photo_note'))}</p>
  </div>`;
  $('#suggestOpen').onclick = () => { suggesting = true; renderScan(); };
}

function onItemClick(e) {
  const button = e.target.closest('button[data-item]');
  if (!button) return;
  selected = { key: button.dataset.item, ...S.cfg.items[button.dataset.item] };
  photo = null;
  suggesting = false;
  renderScan();
}

function photoView() {
  const bin = S.cfg.bins[selected.bin];
  const hazard = selected.bin === 'hazardous'
    ? `<p class="manual-hazard" role="note">${icon('warn')}${esc(t(S.kidMode ? 'kids_hazard_help' : 'hazard_help'))}</p>` : '';
  root().innerHTML = `<div class="manual-photo">
    <button type="button" class="manual-back" id="manualBack">${icon('back')}${esc(t('select_another'))}</button>
    <div class="manual-selected" style="--mc:${bin.color};--mi:${bin.ink}">
      <span>${icon(selected.icon || 'other')}</span><div><small>${esc(bname(selected.bin))}</small><h1>${esc(iname(selected.key))}</h1></div>
    </div>
    ${hazard}
    ${photo ? `<img class="manual-preview" src="${photo}" alt="${esc(t('photo_preview'))}">` : `<div class="manual-photo-prompt">${icon('camera', '', 2.4)}<p>${esc(t('take_item_photo'))}</p>` +
      `<div class="manual-photo-actions"><button type="button" class="btn" id="takePhoto">${icon('camera')}${esc(t('take_photo'))}</button>` +
      `<button type="button" class="btn ghost" id="choosePhoto">${icon('photo')}${esc(t('from_gallery'))}</button></div></div>`}
    ${photo ? `<p class="manual-local-note">${esc(t('local_photo_note'))}</p><button type="button" class="btn ghost" id="retakePhoto">${icon('camera')}${esc(t('retake_photo'))}</button>` : ''}
    <button type="button" class="btn manual-find" id="findNearest" ${photo && !saving ? '' : 'disabled'}>
      ${icon('route')}${esc(saving ? t('saving_sort') : t('find_bin'))}</button>
  </div>`;
  $('#manualBack').onclick = () => { selected = null; photo = null; renderScan(); };
  $('#takePhoto')?.addEventListener('click', () => selectFile('#camIn'));
  $('#choosePhoto')?.addEventListener('click', () => selectFile('#galIn'));
  $('#retakePhoto')?.addEventListener('click', () => selectFile('#camIn'));
  $('#findNearest').onclick = saveAndFind;
}

function suggestionView() {
  root().innerHTML = `<div class="manual-photo">
    <button type="button" class="manual-back" id="suggestBack">${icon('back')}${esc(t('select_another'))}</button>
    <h1>${esc(t('suggest_type'))}</h1><p class="sub">${esc(t('suggest_help'))}</p>
    <form class="manual-suggest" id="suggestForm">
      <label>${esc(t('suggest_name'))}<input id="suggestName" maxlength="80" required></label>
      <label>${esc(t('suggest_bin'))}<select id="suggestBin">${Object.entries(S.cfg.bins).map(([key]) =>
        `<option value="${key}">${esc(bname(key))}</option>`).join('')}</select></label>
      <label>${esc(t('suggest_note'))}<textarea id="suggestNote" maxlength="250" rows="3"></textarea></label>
      <button class="btn" type="submit">${esc(t('suggest_send'))}</button>
    </form>
  </div>`;
  $('#suggestBack').onclick = () => { suggesting = false; renderScan(); };
  $('#suggestForm').onsubmit = submitSuggestion;
}

function selectFile(selector) {
  const input = $(selector);
  input.value = '';
  input.click();
}

async function onPhoto(e) {
  const input = e.currentTarget, file = input.files?.[0];
  input.value = '';
  if (!file) return;
  if (!file.type.startsWith('image/')) { toast(t('photo_invalid'), true); return; }
  try {
    const image = await loadImage(file);
    photo = jpeg(image, 1280, 0.8);
    renderScan();
  } catch (error) {
    console.error(error);
    toast(t('photo_invalid'), true);
  }
}

async function saveAndFind() {
  if (!selected || !photo || saving) return;
  saving = true;
  photoView();
  try {
    const position = await getPosition(3000);
    const result = await api('/api/scans', {
      method: 'POST',
      body: {
        item: selected.key,
        source: 'app',
        manual: true,
        ...(position ? { lat: position.lat, lng: position.lng } : {})
      }
    });
    S.scanType = result.bin;
    S.autoSelectNearest = true;
    location.hash = '#map';
  } catch (error) {
    saving = false;
    photoView();
    toast(t('manual_error', { e: error.message }), true);
  }
}

async function submitSuggestion(e) {
  e.preventDefault();
  const button = e.currentTarget.querySelector('button[type=submit]');
  button.disabled = true;
  try {
    await api('/api/waste-type-suggestions', {
      method: 'POST',
      body: { name: $('#suggestName').value, bin: $('#suggestBin').value, note: $('#suggestNote').value }
    });
    suggesting = false;
    renderScan();
    toast(t('suggest_sent'));
  } catch (error) {
    button.disabled = false;
    toast(error.message, true);
  }
}

export function initScan() {
  $('#camIn').onchange = onPhoto;
  $('#galIn').onchange = onPhoto;
  root().onclick = e => {
    const button = e.target.closest('button[data-item]');
    if (button) onItemClick(e);
  };
}

export function renderScan() {
  if (suggesting) return suggestionView();
  if (selected) return photoView();
  home();
}

export function leaveScan() {}
