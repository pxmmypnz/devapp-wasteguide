/* Rewards tab: the points balance and the partner shops. Redeeming spends points and shows the shop code. */
import './reward.css';
import { esc, tr, qrSvg } from '../../shared/api.js';
import { icon } from '../../shared/icons.js';
import { $, S, t, toast } from '../state.js';
import { loadWallet, redeem, showPoints } from '../wallet.js';
import { unlockSound, playSuccess } from '../../shared/sound.js';

let wallet = null, loaded = false, armed = null, shown = null;   // armed: shop waiting for a second tap; shown: {code, shop}

const root = () => $('#s-reward');
const txt = v => (typeof v === 'string' ? v : tr(v, S.lang));   // shop names may be plain text or per-language

export function initReward() {
  root().onclick = async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.id === 'rwDone') { shown = null; return render(); }
    unlockSound();   // this tap is a user gesture: the chime may play when the redemption goes through
    const id = b.dataset.shop; if (!id || b.disabled) return;
    if (armed !== id) { armed = id; return render(); }
    b.disabled = true;
    try {
      const r = await redeem(id);
      wallet = r.wallet; shown = { code: r.code, shop: r.shop }; armed = null;
      showPoints(wallet.points);
      playSuccess();
      navigator.vibrate?.(40);
    } catch (err) {
      armed = null;
      toast(t('rw_fail'), true);
      wallet = await loadWallet() || wallet;
    }
    render();
  };
}

export async function enterReward() {
  armed = null;
  render();
  wallet = await loadWallet(); loaded = true;
  if (S.screen === 'reward') render();
}

export function renderRewardText() { if (S.screen === 'reward') render(); }

/* Placeholder with the same layout as the real screen, shown until the wallet request has answered (success or not). */
function skeleton() {
  const card = `<section class="group shop"><div class="skel skel-block" style="height:150px;border-radius:0"></div>
    <div class="row"><div class="txt"><i class="skel skel-line" style="width:60%"></i><i class="skel skel-line" style="width:40%"></i></div>
    <i class="skel skel-block" style="width:84px;height:34px;border-radius:17px"></i></div></section>`;
  root().innerHTML = `<div class="page rw" aria-busy="true"><h1 class="large">${esc(t('tab_reward'))}</h1>
    <p class="lead">${esc(t('rw_earn', { n: S.cfg.points_per_bin_check }))}</p>
    <section class="group"><div class="row"><i class="skel skel-line" style="width:35%"></i><i class="skel skel-block" style="width:44px;height:20px"></i></div></section>
    <div class="sec"><i class="skel skel-line" style="width:90px;height:12px"></i></div>${card.repeat(3)}</div>`;
}

function render() {
  if (!loaded) return skeleton();
  const shops = S.cfg.shops || [], pts = wallet ? wallet.points : 0;
  // Proof of concept: the QR code just carries the coupon code. Nothing checks it yet.
  const code = shown && `<section class="group code-card" role="status">
      <div class="qr">${qrSvg('RS-' + shown.code, t('rw_code'))}</div>
      <b class="mono code">${esc(shown.code)}</b>
      <span class="lead">${esc(t('rw_show'))}</span>
      <span class="muted">${esc(txt(shown.shop.name))} · ${esc(txt(shown.shop.reward))}</span>
      <button class="pill solid" id="rwDone">${esc(t('rw_done'))}</button></section>`;
  root().innerHTML = `<div class="page rw">
    <h1 class="large">${esc(t('tab_reward'))}</h1>
    <p class="lead">${esc(t('rw_earn', { n: S.cfg.points_per_bin_check }))}</p>
    <section class="group"><div class="row"><span>${esc(t('rw_points'))}</span><b class="val">${wallet ? pts : '–'}</b></div></section>
    ${loaded && !wallet ? `<section class="group"><div class="row">${icon('warn')}<span>${esc(t('rw_offline'))}</span></div></section>` : ''}
    ${code || ''}
    <h3 class="sec">${esc(t('rw_shops'))}${S.cfg.shops_are_samples ? `<em class="tag">${esc(t('rw_sample'))}</em>` : ''}</h3>
    ${shops.map(s => shopCard(s, pts)).join('')}</div>`;
}

function shopCard(s, pts) {
  const short = s.cost - pts, can = !!wallet && short <= 0, ask = armed === s.id;
  const btn = can
    ? `<button class="pill${ask ? ' solid' : ''}" data-shop="${esc(s.id)}">${esc(t(ask ? 'rw_confirm' : 'rw_redeem'))}</button>`
    : `<button class="pill" data-shop="${esc(s.id)}" disabled>${esc(wallet ? t('rw_need', { n: short }) : t('rw_redeem'))}</button>`;
  const name = txt(s.name);
  const picture = s.photo
    ? `<figure class="shop-fig"><img class="shop-img" src="${esc(s.photo)}" alt="${esc(name)}" loading="lazy">${s.photo_credit ? `<figcaption>${esc(s.photo_credit)}</figcaption>` : ''}</figure>`
    : `<div class="shop-img ph" role="img" aria-label="${esc(name)}">${icon('gift', '', 1.6)}<span>${esc(t('rw_photo_soon'))}</span></div>`;
  const maps = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(name + ', Chiang Mai, Thailand')}`;
  return `<section class="group shop">${picture}
    <div class="row"><div class="txt"><b>${esc(name)}</b><span>${esc(txt(s.reward))}</span></div>${btn}</div>
    <a class="row maps" href="${esc(maps)}" target="_blank" rel="noopener">${icon('pin')}<span>${esc(t('rw_maps'))}</span>${icon('external', 'chev')}</a></section>`;
}
