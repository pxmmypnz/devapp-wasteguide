/* The visitor's wallet on this phone: the wallet id (created on first use), the points balance, redeeming at partner
   shops, and the bin checks this phone has made (for the Profile). Shared by Reward, Profile and the scan flow. */
import { api, store } from '../shared/api.js';

const KEY = 'rs.wallet', CHECKS = 'rs.checks', MAX_CHECKS = 500;

export const getWalletId = () => store.get(KEY, '') || '';

let pending = null;
/** Make sure this phone has a wallet (creates one on the first call). Returns the wallet id, or '' if the server is unreachable. */
export function ensureWallet() {
  if (!pending) pending = (async () => {
    let id = getWalletId();
    try {
      if (id) { try { await api('/api/wallets/' + encodeURIComponent(id)); } catch (e) { if (e.status === 404) id = ''; } }   // 404: a new database
      if (!id) { id = (await api('/api/wallets', { method: 'POST', body: {} })).id; store.set(KEY, id); }
    } catch { id = getWalletId(); }
    return id;
  })().finally(() => { pending = null; });
  return pending;
}

/** The wallet from the server ({id, points, redemptions, ...}), or null if there is none or the server is unreachable. */
export async function loadWallet() {
  const id = await ensureWallet();
  if (!id) return null;
  try { return await api('/api/wallets/' + encodeURIComponent(id)); } catch { return null; }
}

/** Redeem a partner shop's reward. Resolves to {code, shop, wallet}; rejects with the server's error (409: not enough points). */
export const redeem = async shop => api('/api/redeem', { method: 'POST', body: { wallet: await ensureWallet(), shop } });

/* Bin checks made on this phone: [{ts, correct, co2_g}], newest last, capped. */
function readChecks() {
  try { const a = JSON.parse(store.get(CHECKS, '[]')); return Array.isArray(a) ? a : []; } catch { return []; }
}
/** Remember one bin check result (the response of POST /api/bin-checks). */
export function recordCheck(result) {
  if (!result) return;
  const a = readChecks();
  a.push({ ts: Date.now(), correct: !!result.correct, bin: result.expected || null, co2_g: result.correct ? Number(result.co2_g) || 0 : 0 });
  store.set(CHECKS, JSON.stringify(a.slice(-MAX_CHECKS)));
}
/** What this phone has sorted correctly, optionally only in the last `days` days (null = all time):
    {checks, correct, co2_g, byBin: {recycle: n, organic: n, ...}} */
export function checkStats(days = null) {
  const since = days ? Date.now() - days * 864e5 : 0;
  const a = readChecks().filter(x => x.ts >= since), ok = a.filter(x => x.correct);
  const byBin = {};
  for (const x of ok) if (x.bin) byBin[x.bin] = (byBin[x.bin] || 0) + 1;
  return { checks: a.length, correct: ok.length, co2_g: ok.reduce((s, x) => s + (x.co2_g || 0), 0), byBin };
}

/* The points counter in the top bar, on every screen. Hidden when there is no wallet. */
export function showPoints(n) {
  const el = document.querySelector('.pts');
  if (!el) return;
  el.hidden = n == null;
  el.querySelector('b').textContent = n ?? '';
}
export async function refreshPoints() {
  const w = await loadWallet();
  showPoints(w ? w.points : null);
}
