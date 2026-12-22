/* Mobile app state and small helpers shared by the screens. */
import { store, tr } from '../shared/api.js';
import { STR } from './strings/index.js';

export const $ = (s, root = document) => root.querySelector(s);

export const S = {
  cfg: null,                 // /api/config
  lang: store.get('rs.lang', 'en'),
  kidMode: store.get('rs.kids', 'false') === 'true',
  ai: null, aiReady: null,   // classifier, and a promise that resolves when it is loaded (null result = failed)
  screen: 'scan',
  scanType: '',              // bin type the last scan pointed to; the map filters on it
  pos: null                  // last known position {lat, lng, acc, ts}
};

export const t = (k, vars = {}) => Object.entries(vars).reduce((s, [a, b]) => s.replaceAll('{' + a + '}', b), tr(STR[k], S.lang) || k);
export const iname = item => tr(S.cfg.items[item]?.name, S.lang);
export const bname = b => tr(S.cfg.bins[b]?.name, S.lang);

export function fmtDist(m) {
  if (m == null) return '';
  return m < 1000 ? `${Math.round(m / 10) * 10 || m} m` : `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} km`;
}
export const walkMin = m => Math.max(1, Math.round(m / 75));   // about 4.5 km/h

export function toast(msg, err) {
  const el = $('#toast'); el.textContent = msg; el.classList.toggle('err', !!err); el.hidden = false;
  clearTimeout(toast.h); toast.h = setTimeout(() => { el.hidden = true; }, 3800);
}

/* Downscale a picture (img, canvas or bitmap) to at most `max` px on the long side and return a JPEG data URL. */
export function jpeg(src, max = 1280, quality = 0.8) {
  const w = src.naturalWidth || src.videoWidth || src.width, h = src.naturalHeight || src.videoHeight || src.height;
  const k = Math.min(1, max / Math.max(w, h));
  const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', quality);
}

export async function loadImage(file) {
  const img = new Image();
  img.src = URL.createObjectURL(file);
  try { await img.decode(); } finally { setTimeout(() => URL.revokeObjectURL(img.src), 0); }
  return img;
}
