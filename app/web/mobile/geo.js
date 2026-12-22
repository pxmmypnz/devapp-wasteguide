/* The user's location: one-off reads and a watch, shared by the screens. Location needs HTTPS or localhost. */
import { S } from './state.js';

const listeners = new Set();
let watchId = null;
export let geoError = '';   // '' | 'denied' | 'unavailable' | 'insecure'

function set(p) {
  S.pos = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, ts: Date.now() };
  geoError = '';
  listeners.forEach(f => f(S.pos));
}
function fail(e) {
  geoError = !window.isSecureContext ? 'insecure' : e && e.code === 1 ? 'denied' : 'unavailable';
  listeners.forEach(f => f(null));
}

/** Current position, or null if it can't be had within `timeout` ms. Uses a recent fix when there is one. */
let pending = null;   // one request at a time; later callers share it
export function getPosition(timeout = 8000, maxAge = 60000) {
  if (S.pos && Date.now() - S.pos.ts < maxAge) return Promise.resolve(S.pos);
  if (!navigator.geolocation || !window.isSecureContext) { fail(); return Promise.resolve(null); }
  if (pending) return pending;
  return pending = new Promise(res => {
    const done = setTimeout(() => res(S.pos), timeout + 500);
    navigator.geolocation.getCurrentPosition(p => { clearTimeout(done); set(p); res(S.pos); },
      e => { clearTimeout(done); fail(e); res(null); },
      { enableHighAccuracy: true, timeout, maximumAge: maxAge });
  }).finally(() => { pending = null; });
}

/** Position if it arrives within `ms`, else the last known one (or null). Never holds the user up for long. */
export const quickPosition = (ms = 1500) => Promise.race([getPosition(), new Promise(r => setTimeout(() => r(S.pos), ms))]);

/** Keep S.pos fresh while a screen needs it; returns a function that stops listening. */
export function watch(fn) {
  listeners.add(fn);
  if (watchId == null && navigator.geolocation && window.isSecureContext) {
    watchId = navigator.geolocation.watchPosition(set, fail, { enableHighAccuracy: true, maximumAge: 10000 });
  }
  return () => {
    listeners.delete(fn);
    if (!listeners.size && watchId != null) { navigator.geolocation.clearWatch(watchId); watchId = null; }
  };
}
