/* Scan screen: one still photo (phone camera, laptop viewfinder or gallery) -> in-browser AI -> bin.
   Not live video: the AI looks at a single sharp frame, at two crops, and keeps the more confident answer. */
import './scan.css';
import { api, esc } from '../../shared/api.js';
import { icon } from '../../shared/icons.js';
import { $, S, t, iname, bname, jpeg, loadImage, toast } from '../state.js';
import { getPosition, quickPosition } from '../geo.js';
import { getWalletId, recordCheck, showPoints } from '../wallet.js';
import { unlockSound, playDing, playWrong } from '../../shared/sound.js';

const root = () => $('#s-scan');
let stream = null, last = null;   // last: { photo, r, best } of the current result
let facing = 'environment';        // the camera in use: 'environment' (back) or 'user' (front)
let mode = 'item';               // 'item': the next photo is the item; 'bin': it is the bin the item goes in
let binCtx = null;               // the result a bin check belongs to: { item, photo, best, res }

/* ---------- views ---------- */
/* Bin legend: one icon per bin, in a row. Tapping an icon opens its examples in the panel under the row; one bin is open at a time. */
function binCards() {
  return Object.entries(S.cfg.bins).map(([k, b]) => `<div class="legend-bin" role="button" tabindex="0" aria-expanded="false" aria-label="${esc(bname(k))}" data-bin="${esc(k)}" style="--c:${b.color};--ink:${b.ink};--tint:${b.tint};--tink:${b.tint_ink}">
    <span class="lb-dot">${icon(b.icons[0], '', 2)}</span></div>`).join('');
}
function binDetail(k) {
  const b = S.cfg.bins[k];
  return `<div class="ld-head" style="--c:${b.color};--ink:${b.ink};--tink:${b.tint_ink}"><span class="lb-dot">${icon(b.icons[0], '', 2)}</span><b>${esc(bname(k))}</b></div>
    <span class="chips">${(b.chips || []).map(c => `<span class="chip-ex">${icon(c.icon)}<span>${esc(c.name[S.lang] ?? c.name.en)}</span></span>`).join('')}</span>`;
}

/* The examples panel lives on the phone frame (not in the scrolling screen), so it centres on the screen.
   Opening grows it out of the tapped icon, Genie-style; closing shrinks it back into the icon. */
let openCard = null, overlay = null;
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/* The genie: the panel scales toward the tapped icon, with the icon as the transform origin. Scaling about that point
   pulls the panel into the icon with no sideways drift, so the motion stays smooth and the text does not wobble.
   The keyframes are sampled from one easing curve, so the browser only interpolates small, even steps. */
const easeOut = t => 1 - Math.pow(1 - t, 3);   // opening: fast start, soft landing
const easeIn = t => Math.pow(t, 2.4);          // closing: slow start, quick finish
function genieFrames(s, ease, closing) {
  const N = 18, frames = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, k = ease(t);
    // opening: from the icon's size up to full size, fading in early; closing: back down into the icon, fading out late
    const scale = closing ? 1 - (1 - s) * k : s + (1 - s) * k;
    const opacity = closing ? 1 - Math.max(0, (t - 0.5) * 2) : Math.min(1, t * 2.2);
    frames.push({ transform: `scale(${scale.toFixed(4)})`, opacity, offset: t });
  }
  return frames;
}
/* Puts the transform origin on the tapped icon, measured inside the panel's box. */
function originAt(card) {
  const c = card.getBoundingClientRect(), p = overlay.detail.getBoundingClientRect();
  overlay.detail.style.transformOrigin = `${c.left + c.width / 2 - p.left}px ${c.top + c.height / 2 - p.top}px`;
  return c.width / p.width;   // the icon's size relative to the panel
}

function showExamples(card) {
  const d = overlay.detail;
  d.getAnimations().forEach(a => a.cancel());
  overlay.scrim.getAnimations().forEach(a => a.cancel());   // a finished fade-out holds opacity 0 until cancelled
  d.innerHTML = binDetail(card.dataset.bin);
  d.hidden = false;
  overlay.scrim.hidden = false;
  if (reduced()) return;
  const s = originAt(card);
  d.animate(genieFrames(s, easeOut, false), { duration: 430, easing: 'linear' });
  overlay.scrim.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300 });
}

function hideExamples(card) {
  const d = overlay.detail;
  d.getAnimations().forEach(a => a.cancel());
  overlay.scrim.getAnimations().forEach(a => a.cancel());
  const done = () => { d.getAnimations().forEach(a => a.cancel()); overlay.scrim.getAnimations().forEach(a => a.cancel()); d.hidden = true; d.innerHTML = ''; overlay.scrim.hidden = true; };
  if (reduced() || !card?.isConnected) return done();
  const s = originAt(card);
  d.animate(genieFrames(s, easeIn, true), { duration: 330, easing: 'linear', fill: 'forwards' }).onfinish = done;
  overlay.scrim.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, fill: 'forwards' });
}

function closeBin() {
  if (!overlay) return;
  const card = openCard;
  openCard = null;
  root().querySelector('.legend-wrap')?.classList.remove('has-open');
  root().querySelectorAll('.legend-bin.open').forEach(c => { c.classList.remove('open'); c.setAttribute('aria-expanded', 'false'); });
  hideExamples(card);
}

function toggleBin(e) {
  const card = e.target.closest?.('.legend-bin');
  if (!card) return;
  if (openCard === card) return closeBin();   // the same bin again: close
  root().querySelectorAll('.legend-bin.open').forEach(c => { c.classList.remove('open'); c.setAttribute('aria-expanded', 'false'); });
  openCard = card;
  card.classList.add('open');
  card.setAttribute('aria-expanded', 'true');
  root().querySelector('.legend-wrap')?.classList.add('has-open');   // the other bins fade
  showExamples(card);
}

function aiLine() {
  if (S.ai) return `<p class="ai ok">${icon('check')}${esc(t('ai_ready'))}</p>`;
  if (S.ai === false) return `<p class="ai bad">${icon('warn')}${esc(t('ai_failed'))}</p>`;
  return `<p class="ai"><i class="spin"></i>${esc(t('ai_loading'))}</p>`;
}
const CORNERS = '<i class="c tl"></i><i class="c tr"></i><i class="c bl"></i><i class="c br"></i>';
function home() {
  closeBin();
  stopCam();
  mode = 'item';
  root().innerHTML = `<div class="pad scan-home">
    <div class="sh-top"><h1>${esc(t(S.kidMode ? 'kids_scan_h' : 'scan_h'))}</h1><p class="sub">${esc(t(S.kidMode ? 'kids_scan_sub' : 'scan_sub'))}</p>
      <p class="sh-label">${esc(t('trash_types'))}</p><div class="legend-wrap"><div class="legend3">${binCards()}</div></div></div>
    <div class="sh-mid"><div class="vf-wrap"><div class="vf" id="vf">${CORNERS}</div></div><div id="aiLine">${aiLine()}</div></div>
    <div class="cam-row">
      <button class="round-btn side" id="gallery" aria-label="${esc(t('from_gallery'))}" title="${esc(t('from_gallery'))}">${icon('photo', '', 1.8)}</button>
      <button class="round-btn shoot" id="shoot" aria-label="${esc(t('take_photo'))}" title="${esc(t('take_photo'))}">${icon('camera', '', 1.8)}</button>
      <button class="round-btn side flip" id="flip" hidden aria-label="${esc(t('flip_cam'))}" title="${esc(t('flip_cam'))}">${icon('flip', '', 1.8)}</button></div></div>`;
  $('#shoot').onclick = takePhoto;
  $('#gallery').onclick = () => { stopCam(); $('#galIn').click(); };
  $('#flip').onclick = flipCam;
}
export function refreshAiLine() { const el = $('#aiLine'); if (el) el.innerHTML = aiLine(); }

function analysing(photo) {
  root().innerHTML = `<div class="pad"><div class="shot analysing"><img src="${photo}" alt=""><u></u></div>
    <p class="center big">${esc(t('analysing'))}</p></div>`;
}

function result(photo, best, res) {
  const item = best?.item && S.cfg.items[best.item]?.bin ? best.item : null;
  const b = S.cfg.bins[res.bin];
  const pct = best ? Math.round(best.p * 100) : null;
  S.scanType = res.bin;
  mode = 'item';
  const canCheck = !!item && best?.p != null;   // a bin check needs an item the AI was sure about
  binCtx = canCheck ? { item, photo, best, res } : null;
  const hazardHelp = res.bin === 'hazardous'
    ? `<p class="hazard-help" role="note">${icon('warn')}${esc(t(S.kidMode ? 'kids_hazard_help' : 'hazard_help'))}</p>`
    : '';
  root().innerHTML = `<div class="result" style="--c:${b.color};--ink:${b.ink}">
      <div class="r-top"><img class="r-photo" src="${photo}" alt="">
        <div class="r-item">${icon(S.cfg.items[item || 'unknown']?.icon || 'unknown')}<div><b>${esc(item ? iname(item) : bname(res.bin))}</b>
        ${pct != null ? `<span>${esc(t('sure', { n: pct }))}</span>` : ''}${best?.taught ? `<span>${esc(t('learned'))}</span>` : ''}</div></div></div>
      <div class="r-hero">
        <div class="r-bin">${icon(b.icons[0], '', 1.6)}</div>
        <b class="r-name">${esc(bname(res.bin))}</b>
        <p class="r-put">${esc(t('put', { c: b.colour_name[S.lang] ?? b.colour_name.en }))}</p>
        ${hazardHelp}
      </div>
      <div class="r-actions">
        ${canCheck ? `<button class="r-btn primary" id="checkBin">${icon('camera')}${esc(t('check_bin'))}</button>` : ''}
        <button class="r-btn ${canCheck ? 'ghost' : 'primary'}" id="goMap">${icon('route')}${esc(t('find_bin'))}</button>
        <button class="r-btn ghost" id="again">${icon('scan')}${esc(t('scan_again'))}</button>
      </div>
    </div>`;
  $('#goMap').onclick = () => { location.hash = '#map'; };
  $('#again').onclick = takePhoto;   // takePhoto returns to the scan home first
  if (canCheck) $('#checkBin').onclick = binCheckView;
}

function unsure(photo, r) {
  const ranked = (r?.ranked || []).filter(x => S.cfg.items[x.item]?.bin);
  const likelyBins = [...new Set(ranked.map(x => S.cfg.items[x.item].bin))].slice(0, 2);
  const top = ranked[0];
  root().innerHTML = `<div class="pad"><div class="shot small"><img src="${photo}" alt=""></div>
    <h2 class="center">${esc(t('unsure_h'))}</h2>
    ${top ? `<p class="center sub">${esc(t('likely', { i: iname(top.item) }))}</p>` : ''}
    <div class="pick">${Object.entries(S.cfg.bins).map(([k, b]) => `<button data-b="${k}" class="${likelyBins.includes(k) ? 'likely' : ''}" style="--c:${b.color};--ink:${b.ink}">
      ${icon(b.icons[0], '', 2.2)}<b>${esc(bname(k))}</b><small>${esc(k === 'general' ? t('general_hint') : b.hint[S.lang] ?? b.hint.en)}</small></button>`).join('')}</div>
    <button class="btn ghost" id="retake">${icon('camera')}${esc(t('retake'))}</button></div>`;
  root().querySelector('.pick').onclick = e => {
    const x = e.target.closest('button[data-b]'); if (!x) return;
    const chosen = x.dataset.b;
    // Keep the AI's guess if it matches the chosen bin, else record "unknown" with the bin the user picked.
    const guess = ranked.find(g => S.cfg.items[g.item].bin === chosen);
    save(photo, r, guess ? { ...guess, p: null } : null, chosen);
  };
  $('#retake').onclick = takePhoto;
}

/* ---------- capture ---------- */
const coarse = () => matchMedia('(pointer: coarse)').matches;

async function takePhoto() {
  unlockSound();   // this tap is a user gesture: the feedback sounds may play later
  if (!$('#vf')) home();
  if (stream) return shoot($('#vf').querySelector('video'));   // camera already live: this press takes the picture
  // In-page camera on phone and laptop. If it is missing or denied, use the phone's camera app or the gallery.
  if (!(await startCam())) $(coarse() ? '#camIn' : '#galIn').click();
}

/* Starts the live feed inside the frame. Returns false when there is no camera or it was refused. */
async function startCam() {
  const vf = $('#vf');
  if (!vf || !navigator.mediaDevices?.getUserMedia) return false;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: videoOpts(facing), audio: false });
  } catch (e) {
    toast(t('cam_blocked'), true); return false;
  }
  if (!vf.isConnected) { stopCam(); return true; }   // user left the screen while the permission prompt was open
  const v = newVideo(stream);
  vf.classList.add('live'); vf.prepend(v);
  vf.insertAdjacentHTML('beforeend', `<button class="vf-x" id="fCancel" aria-label="${esc(t('cancel'))}" title="${esc(t('cancel'))}">${icon('close', '', 2.4)}</button>`);
  $('#fCancel').onclick = home;
  $('#shoot').setAttribute('aria-label', t('shutter')); $('#shoot').title = t('shutter');
  $('#shoot').classList.add('live');
  showFlip(true);
  await v.play().catch(() => {});
  return true;
}
function newVideo(s) { const v = document.createElement('video'); v.playsInline = true; v.muted = true; v.srcObject = s; return v; }
/* 'ideal' rather than 'exact': a laptop with one webcam still gets a camera instead of an error. */
function videoOpts(f) { return { facingMode: { ideal: f }, width: { ideal: 1920 }, height: { ideal: 1080 } }; }
/* The switch button shows only on phones (touch screens), and only while the camera feed is live. */
function showFlip(on) { const f = $('#flip'); if (f) f.hidden = !(on && coarse()); }
/* Switches between the back and the front camera: the feed in the frame changes, the frame stays. */
async function flipCam() {
  const next = facing === 'environment' ? 'user' : 'environment';
  let s;
  try {
    s = await navigator.mediaDevices.getUserMedia({ video: videoOpts(next), audio: false });
  } catch (e) {
    toast(t('cam_blocked'), true); return;
  }
  stream?.getTracks().forEach(tk => tk.stop());   // stop the old camera (stopCam would also hide the button)
  facing = next; stream = s;
  const old = $('#vf')?.querySelector('video');
  if (!old) return;
  // A fresh element, not a new srcObject on the old one: phones keep the old feed's size and orientation on a reused element.
  const v = newVideo(stream);
  old.replaceWith(v);
  await v.play().catch(() => {});
}
function shoot(v) {
  if (!v || v.readyState < 2 || !v.videoWidth) return;
  // The frame shows the centre square of the feed (object-fit: cover), so that square is the picture.
  const side = Math.min(v.videoWidth, v.videoHeight), c = document.createElement('canvas');
  c.width = c.height = side;
  c.getContext('2d').drawImage(v, (v.videoWidth - side) / 2, (v.videoHeight - side) / 2, side, side, 0, 0, side, side);
  unlockSound();
  stopCam(); captured(c);
}
/* One still photo has been taken: it is either the item or the bin, depending on the mode. */
function captured(src) { return mode === 'bin' ? analyseBin(src) : analyse(src); }
function stopCam() { stream?.getTracks().forEach(tk => tk.stop()); stream = null; showFlip(false); }
export function leaveScan() { stopCam(); closeBin(); }

async function onFile(e) {
  const f = e.target.files?.[0]; e.target.value = '';
  if (!f) return;
  try { captured(await loadImage(f)); } catch { toast('Could not open that picture.', true); }
}

/* ---------- AI ---------- */
async function analyse(src) {
  const photo = jpeg(src, 720, 0.82);
  analysing(photo);
  getPosition();   // start the location fix now, so it is ready when the scan is saved
  await S.aiReady;
  if (!S.ai) return unsure(photo, null);
  let r;
  try {
    // Two looks at the same still: the whole picture and the centre. Keep whichever is more confident.
    const a = await S.ai.classify(src, 1), b = await S.ai.classify(src, 0.6);
    r = (b.best?.p ?? 0) > (a.best?.p ?? 0) ? b : a;
  } catch (err) { console.error(err); return unsure(photo, null); }
  const best = r.best;
  if (!best || best.p < S.cfg.manual_scan_min || !S.cfg.items[best.item]?.bin) return unsure(photo, r);
  save(photo, r, best);
}

/* ---------- bin check: is the bin in the photo the one this item goes in? ---------- */
function binCheckView() {
  mode = 'bin';
  stopCam();
  root().innerHTML = `<div class="pad scan-home">
    <div class="sh-top"><h1>${esc(t('check_h'))}</h1><p class="sub">${esc(t('check_sub'))}</p></div>
    <div class="sh-mid"><div class="vf-wrap"><div class="vf" id="vf">${CORNERS}</div></div></div>
    <div class="cam-row">
      <button class="round-btn side" id="gallery" aria-label="${esc(t('from_gallery'))}" title="${esc(t('from_gallery'))}">${icon('photo', '', 1.8)}</button>
      <button class="round-btn shoot" id="shoot" aria-label="${esc(t('take_photo'))}" title="${esc(t('take_photo'))}">${icon('camera', '', 1.8)}</button>
      <button class="round-btn side flip" id="flip" hidden aria-label="${esc(t('flip_cam'))}" title="${esc(t('flip_cam'))}">${icon('flip', '', 1.8)}</button></div>
    <div class="sh-actions"><button class="btn ghost" id="binBack">${esc(t('cancel'))}</button></div></div>`;
  $('#shoot').onclick = takePhoto;
  $('#gallery').onclick = () => { stopCam(); $('#galIn').click(); };
  $('#flip').onclick = flipCam;
  $('#binBack').onclick = () => { stopCam(); mode = 'item'; if (binCtx) result(binCtx.photo, binCtx.best, binCtx.res); else home(); };
  startCam();   // the camera is live as soon as the bin check opens; no fallback picker here
}

async function analyseBin(src) {
  const photo = jpeg(src, 720, 0.82);
  analysing(photo);
  await S.aiReady;
  let b = null;
  try { b = S.ai ? await S.ai.classifyBin(src, 1) : null; } catch (err) { console.error(err); }
  if (!binCtx) return home();
  if (!b || b.p < S.cfg.bin_check_min) return binUnsure(photo);
  let out;
  try {
    const pos = await getPosition(5000, 120000);   // the visitor is at the bin now: wait a little for a real fix
    out = await api('/api/bin-checks', { method: 'POST', body: { item: binCtx.item, seen_bin: b.bin, confidence: b.p, lat: pos?.lat, lng: pos?.lng, wallet: getWalletId() } });
    recordCheck(out);   // this phone's own history: feeds the Profile counts
    if (out.points != null) showPoints(out.points);
  } catch (e) {
    toast(t('saved_off'), true);
    return result(binCtx.photo, binCtx.best, binCtx.res);
  }
  mode = 'item';
  binOutcome(out);
}

function binUnsure(photo) {
  root().innerHTML = `<div class="result" style="--c:#FFFFFF;--ink:#1A1A1A">
    <div class="r-top"><img class="r-photo" src="${photo}" alt=""></div>
    <div class="r-hero"><div class="r-bin">${icon('unknown', '', 1.6)}</div>
      <p class="r-put">${esc(t('bin_unsure'))}</p></div>
    <div class="r-actions"><button class="r-btn primary" id="again">${icon('camera')}${esc(t('check_again'))}</button>
      <button class="r-btn ghost" id="back">${esc(t('cancel'))}</button></div></div>`;
  $('#again').onclick = binCheckView;
  $('#back').onclick = () => { mode = 'item'; if (binCtx) result(binCtx.photo, binCtx.best, binCtx.res); else home(); };
}

const colourName = k => S.cfg.bins[k]?.colour_name[S.lang] ?? S.cfg.bins[k]?.colour_name.en;

function binOutcome(out) {
  const ok = out.correct;
  if (ok) {
    root().innerHTML = `<div class="result outcome" style="--c:#1FA463;--ink:#04170C">
      <div class="r-hero"><div class="r-bin">${icon('check', '', 1.6)}</div>
        <b class="r-name">${esc(t('ok_h'))}</b>
        <p class="r-put">${esc(out.co2_g > 0 ? t('ok_body', { g: Math.round(out.co2_g) }) : t('ok_body_nog'))}</p>
        <p class="r-put r-stat">${esc(t('ok_stat', { pct: out.today.pct }))}</p>${out.points_earned > 0 ? `<p class="r-put r-stat">${esc(t('points_earned', { n: out.points_earned }))}</p>` : ''}</div>
      <div class="r-actions"><button class="r-btn primary" id="again">${icon('scan')}${esc(t('scan_again'))}</button>
        <button class="r-btn ghost" id="goMap">${icon('route')}${esc(t('find_bin'))}</button></div></div>`;
    $('#again').onclick = takePhoto;
    $('#goMap').onclick = () => { location.hash = '#map'; };
    playDing();
    navigator.vibrate?.(60);
  } else {
    root().innerHTML = `<div class="result outcome" style="--c:#D32F2F;--ink:#FFFFFF">
      <div class="r-hero"><div class="r-bin">${icon('close', '', 1.6)}</div>
        <b class="r-name">${esc(t('wrong_h'))}</b>
        <p class="r-put">${esc(t('wrong_body', { want: bname(out.expected), seen: colourName(out.seen) }))}</p></div>
      <div class="r-actions"><button class="r-btn primary" id="again">${icon('camera')}${esc(t('check_again'))}</button>
        <button class="r-btn ghost" id="goMap">${icon('route')}${esc(t('go_find_bin', { want: bname(out.expected) }))}</button></div></div>`;
    $('#again').onclick = binCheckView;
    $('#goMap').onclick = () => { S.scanType = out.expected; location.hash = '#map'; };
    playWrong();
    navigator.vibrate?.([120, 80, 120]);
  }
}

async function save(photo, r, best, chosenBin) {
  const bin = chosenBin || S.cfg.items[best.item].bin;
  const conf = best && best.p != null ? best.p : null;
  const review = conf == null || conf < S.cfg.review_below;   // privacy: send a photo only when staff need to check
  const pos = await quickPosition();   // location only labels the area on the dashboard; don't make the user wait
  let res = { bin };
  try {
    res = await api('/api/scans', { method: 'POST', body: {
      item: best ? best.item : 'unknown', label: best?.label, confidence: conf, source: 'app', bin: chosenBin,
      lat: pos?.lat, lng: pos?.lng,
      thumb: r && review ? S.ai.thumb(r.canvas) : undefined, embedding: r ? r.embedding : undefined } });
  } catch (e) { console.warn(e); toast(t('saved_off'), true); }
  last = { photo, best, res };
  result(photo, best, res);
}

export function renderScan() {
  if (last && S.screen === 'scan' && root().querySelector('.result')) return result(last.photo, last.best, last.res);   // language change
  home();
}

export function initScan() {
  $('.phone').insertAdjacentHTML('beforeend', '<div class="legend-scrim" hidden></div><div class="legend-detail" hidden></div>');
  overlay = { scrim: $('.phone .legend-scrim'), detail: $('.phone .legend-detail') };
  overlay.scrim.onclick = closeBin;
  overlay.detail.onclick = closeBin;
  root().addEventListener('click', toggleBin);
  root().addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.closest?.('.legend-bin')) { e.preventDefault(); toggleBin(e); } });
  $('#camIn').onchange = onFile;
  $('#galIn').onchange = onFile;
}
