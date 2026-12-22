/* Staff-managed waste types and review of visitor suggestions. */
import './waste-types.css';
import { api, esc } from '../../shared/api.js';
import { $, C, toast } from '../state.js';

let types = [], suggestions = [], editingKey = null, suggestionId = null;

const binOptions = selected => Object.entries(C.cfg.bins)
  .map(([key, bin]) => `<option value="${key}" ${key === selected ? 'selected' : ''}>${esc(bin.name.en)}</option>`).join('');

const html = () => `
  <div class="head"><div><h1>Waste types</h1><p class="sub">Manage items visitors can choose manually and the bin type each item maps to.</p></div></div>
  <div class="cards">
    <section class="card wt-wide"><h2>Configured types</h2><p class="hint">Only active types appear in the mobile sorting list.</p>
      <div id="wtRows" class="wt-list"><p class="empty">Loading…</p></div></section>
    <form class="card wt-form" id="wtForm">
      <h2 id="wtFormTitle">Add a waste type</h2>
      <p class="hint" id="wtFormHint">Names are required in all four app languages.</p>
      <label class="field">English name<input id="wtEn" maxlength="80" required></label>
      <label class="field">Thai name<input id="wtTh" maxlength="80" required></label>
      <label class="field">Chinese name<input id="wtZh" maxlength="80" required></label>
      <label class="field">Korean name<input id="wtKo" maxlength="80" required></label>
      <label class="field">Goes in<select id="wtBin">${binOptions('recycle')}</select></label>
      <label class="field">Icon<select id="wtIcon">
        ${['bottle', 'glass', 'can', 'carton', 'peel', 'food', 'bag', 'cup', 'foam', 'straw', 'tissue', 'towel', 'mask', 'battery', 'bulb', 'spray', 'other']
          .map(icon => `<option value="${icon}">${icon}</option>`).join('')}
      </select></label>
      <label class="wt-active"><input id="wtActive" type="checkbox" checked> Active in the mobile app</label>
      <input id="wtSuggestion" type="hidden">
      <div class="wt-buttons"><button class="btn" type="submit" id="wtSave">Add type</button><button class="btn ghost" type="button" id="wtCancel" hidden>Cancel edit</button></div>
    </form>
    <section class="card wt-wide"><h2>Visitor suggestions</h2><p class="hint">Use a suggestion to prefill the form, add translations, then save to approve it.</p>
      <div id="wtSuggestions" class="wt-list"><p class="empty">Loading…</p></div></section>
  </div>`;

function renderTypes() {
  $('#wtRows').innerHTML = types.length ? types.map(type => `
    <article class="wt-row ${type.active ? '' : 'inactive'}">
      <div class="wt-names"><b>${esc(type.name.en)}</b><small>${esc(type.name.th)} · ${esc(type.name.zh)} · ${esc(type.name.ko)}</small></div>
      <span class="chip" style="background:${C.cfg.bins[type.bin].tint};color:${C.cfg.bins[type.bin].tint_ink}">${esc(C.cfg.bins[type.bin].name.en)}</span>
      <span class="wt-state">${type.active ? 'Active' : 'Inactive'}</span>
      <div class="wt-actions"><button class="btn ghost" data-act="edit" data-key="${esc(type.key)}">Edit</button>
        <button class="btn ghost" data-act="toggle" data-key="${esc(type.key)}">${type.active ? 'Deactivate' : 'Activate'}</button></div>
    </article>`).join('') : '<p class="empty">No waste types configured.</p>';
}

function renderSuggestions() {
  const pending = suggestions.filter(s => s.status === 'open');
  const history = suggestions.filter(s => s.status !== 'open');
  const row = s => `<article class="wt-row wt-suggestion">
    <div class="wt-names"><b>${esc(s.name)}</b><small>${esc(s.note || 'No note')} · ${esc(s.created)}</small></div>
    <span class="chip" style="background:${C.cfg.bins[s.bin_type].tint};color:${C.cfg.bins[s.bin_type].tint_ink}">${esc(C.cfg.bins[s.bin_type].name.en)}</span>
    <span class="wt-state">${esc(s.status)}</span>
    ${s.status === 'open' ? `<div class="wt-actions"><button class="btn" data-act="use" data-id="${s.id}">Create type</button><button class="btn ghost" data-act="reject" data-id="${s.id}">Reject</button></div>` : ''}
  </article>`;
  $('#wtSuggestions').innerHTML = suggestions.length
    ? [...pending, ...history].map(row).join('')
    : '<p class="empty">No suggestions yet.</p>';
}

function resetForm() {
  editingKey = null;
  suggestionId = null;
  $('#wtSuggestion').value = '';
  $('#wtForm').reset();
  $('#wtBin').value = 'recycle';
  $('#wtIcon').value = 'other';
  $('#wtActive').checked = true;
  $('#wtFormTitle').textContent = 'Add a waste type';
  $('#wtFormHint').textContent = 'Names are required in all four app languages.';
  $('#wtSave').textContent = 'Add type';
  $('#wtCancel').hidden = true;
}

async function show() {
  try {
    [types, suggestions] = await Promise.all([
      api('/api/waste-types?all=1'),
      api('/api/waste-type-suggestions')
    ]);
    renderTypes();
    renderSuggestions();
  } catch (e) {
    $('#wtRows').innerHTML = `<p class="bad">${esc(e.message)}</p>`;
    $('#wtSuggestions').innerHTML = `<p class="bad">${esc(e.message)}</p>`;
  }
}

function fillForm(type) {
  editingKey = type.key;
  suggestionId = null;
  $('#wtEn').value = type.name.en;
  $('#wtTh').value = type.name.th;
  $('#wtZh').value = type.name.zh;
  $('#wtKo').value = type.name.ko;
  $('#wtBin').value = type.bin;
  $('#wtIcon').value = type.icon;
  $('#wtActive').checked = type.active;
  $('#wtFormTitle').textContent = `Edit ${type.name.en}`;
  $('#wtFormHint').textContent = `Key: ${type.key}`;
  $('#wtSave').textContent = 'Save changes';
  $('#wtCancel').hidden = false;
  $('#wtEn').focus();
}

function init() {
  $('#wtRows').onclick = async e => {
    const button = e.target.closest('button[data-act]');
    if (!button) return;
    const type = types.find(item => item.key === button.dataset.key);
    if (!type) return;
    if (button.dataset.act === 'edit') return fillForm(type);
    try {
      await api('/api/waste-types/' + encodeURIComponent(type.key), {
        method: 'POST',
        body: { name: type.name, bin: type.bin, icon: type.icon, active: !type.active }
      });
      toast(type.active ? 'Waste type deactivated.' : 'Waste type activated.');
      show();
    } catch (err) { toast(err.message, true); }
  };
  $('#wtSuggestions').onclick = async e => {
    const button = e.target.closest('button[data-act]');
    if (!button) return;
    const suggestion = suggestions.find(item => item.id === +button.dataset.id);
    if (!suggestion) return;
    if (button.dataset.act === 'use') {
      resetForm();
      suggestionId = suggestion.id;
      $('#wtSuggestion').value = String(suggestion.id);
      $('#wtEn').value = suggestion.name;
      $('#wtBin').value = suggestion.bin_type;
      $('#wtFormHint').textContent = 'Complete all language names, then save to approve this suggestion.';
      $('#wtEn').focus();
      return;
    }
    if (button.dataset.act === 'reject') {
      try {
        await api(`/api/waste-type-suggestions/${suggestion.id}`, { method: 'POST', body: { status: 'rejected' } });
        toast('Suggestion rejected.');
        show();
      } catch (err) { toast(err.message, true); }
    }
  };
  $('#wtCancel').onclick = resetForm;
  $('#wtForm').onsubmit = async e => {
    e.preventDefault();
    const body = {
      name: { en: $('#wtEn').value, th: $('#wtTh').value, zh: $('#wtZh').value, ko: $('#wtKo').value },
      bin: $('#wtBin').value,
      icon: $('#wtIcon').value
    };
    if (editingKey) {
      body.active = $('#wtActive').checked;
    } else if (suggestionId) {
      body.suggestion_id = suggestionId;
    }
    try {
      const path = editingKey ? `/api/waste-types/${encodeURIComponent(editingKey)}` : '/api/waste-types';
      await api(path, { method: 'POST', body });
      toast(editingKey ? 'Waste type updated.' : 'Waste type added.');
      resetForm();
      show();
    } catch (err) { toast(err.message, true); }
  };
}

export default { id: 'types', label: 'Waste types', html, init, show, refresh: null };
