/* Visitor wallet: claims a scan's QR token, shows balance, redeems at partner shops. */
import { esc, api, store, tr } from '../shared/api.js';
import { icon } from '../shared/icons.js';

{
  const $ = s => document.querySelector(s);
  const S = {
    your: { en: 'Your points', th: 'คะแนนของคุณ', zh: '我的积分', ko: '내 포인트' },
    shops: { en: 'Spend at local shops', th: 'ใช้คะแนนที่ร้านค้าท้องถิ่น', zh: '在本地商店使用', ko: '동네 상점에서 사용하기' },
    hist: { en: 'History', th: 'ประวัติ', zh: '记录', ko: '내역' },
    note: { en: 'Your points stay on this phone.', th: 'คะแนนจะถูกเก็บไว้ในโทรศัพท์เครื่องนี้', zh: '积分保存在此手机上。', ko: '포인트는 이 휴대폰에 저장됩니다.' },
    sample: { en: 'Sample partner shops.', th: 'ร้านค้าตัวอย่าง', zh: '示例合作商店。', ko: '예시 제휴 상점입니다.' },
    added: { en: '+{n} points', th: '+{n} คะแนน', zh: '+{n} 积分', ko: '+{n} 포인트' },
    thanks: { en: '{n} items sorted. Thank you!', th: 'แยกขยะ {n} ชิ้น ขอบคุณ!', zh: '已分类 {n} 件，谢谢！', ko: '{n}개를 분리배출했어요. 감사합니다!' },
    used: { en: 'This code was already used.', th: 'โค้ดนี้ถูกใช้ไปแล้ว', zh: '此二维码已被使用。', ko: '이미 사용된 코드입니다.' },
    bad: { en: 'This code is not valid.', th: 'โค้ดไม่ถูกต้อง', zh: '二维码无效。', ko: '유효하지 않은 코드입니다.' },
    oops: { en: 'Could not add points', th: 'เพิ่มคะแนนไม่สำเร็จ', zh: '无法添加积分', ko: '포인트를 추가하지 못했어요' },
    next: { en: '{n} more for <b>{r}</b>', th: 'อีก {n} คะแนน รับ <b>{r}</b>', zh: '再积 {n} 分可得 <b>{r}</b>', ko: '<b>{r}</b>까지 {n}포인트' },
    all: { en: 'You can use every reward. Nice work!', th: 'แลกได้ทุกรางวัลแล้ว เยี่ยมมาก!', zh: '所有奖励都可兑换，太棒了！', ko: '모든 리워드를 사용할 수 있어요!' },
    use: { en: 'Use {n}', th: 'ใช้ {n}', zh: '使用 {n}', ko: '{n} 사용' },
    pts: { en: '{n} pts', th: '{n} คะแนน', zh: '{n} 分', ko: '{n}P' },
    empty: { en: 'Nothing yet. Sort an item at a WasteGuide station.', th: 'ยังไม่มี ลองแยกขยะที่สถานี WasteGuide', zh: '暂无记录。去 WasteGuide 站分类垃圾吧。', ko: '아직 없어요. WasteGuide 스테이션에서 분리배출해 보세요.' },
    sorted: { en: 'Sorted', th: 'แยกขยะ', zh: '分类', ko: '분리배출' },
    reward: { en: 'Your reward', th: 'รางวัลของคุณ', zh: '你的奖励', ko: '내 리워드' },
    show: { en: 'Show this code to the staff', th: 'ให้พนักงานดูรหัสนี้', zh: '请向店员出示此码', ko: '직원에게 이 코드를 보여주세요' },
    spent: { en: '−{n} points used', th: 'ใช้ไป {n} คะแนน', zh: '已用 {n} 积分', ko: '{n}포인트 사용' },
    left: { en: '{n} left', th: 'เหลือ {n}', zh: '剩余 {n}', ko: '{n} 남음' },
    done: { en: 'Done', th: 'เสร็จ', zh: '完成', ko: '완료' },
    nosrv: { en: 'Cannot reach the station. Are you on the same Wi-Fi?', th: 'เชื่อมต่อสถานีไม่ได้ อยู่ใน Wi-Fi เดียวกันหรือไม่', zh: '无法连接站点，请连接同一 Wi-Fi。', ko: '스테이션에 연결할 수 없어요. 같은 Wi-Fi인가요?' }
  };
  const LANGS = { en: 'EN', th: 'ไทย', zh: '中文', ko: '한국어' };
  let lang = store.get('rs.wlang', (navigator.language || 'en').slice(0, 2)); if (!LANGS[lang]) lang = 'en';
  let cfg = null, wallet = null, lastClaim = null;
  const t = (k, v = {}) => Object.entries(v).reduce((s, [a, b]) => s.split('{' + a + '}').join(b), tr(S[k], lang));
  const iname = k => tr(cfg.items[k]?.name, lang) || k;

  function banner(kind, title, text) {
    const b = $('#banner'); b.hidden = !kind; if (!kind) return;
    b.className = 'banner ' + kind;
    b.innerHTML = `<div class="ic">${icon(kind === 'ok' ? 'check' : 'close', '', 2.6)}</div><div><b>${esc(title)}</b><span>${esc(text || '')}</span></div>`;
  }
  function render() {
    document.documentElement.lang = lang;
    $('#t-your').textContent = t('your'); $('#t-shops').textContent = t('shops'); $('#t-hist').textContent = t('hist');
    if (!wallet || !cfg) return;
    $('#t-note').textContent = (cfg.shops_are_samples ? t('sample') + ' ' : '') + t('note');
    $('#bal').textContent = wallet.points;
    const next = cfg.shops.filter(s => s.cost > wallet.points).sort((a, b) => a.cost - b.cost)[0];
    if (next) { $('#next').innerHTML = t('next', { n: next.cost - wallet.points, r: esc(next.reward) }); $('#bar').style.width = Math.min(100, wallet.points / next.cost * 100) + '%'; $('#barWrap').hidden = false; }
    else { $('#next').textContent = t('all'); $('#barWrap').hidden = true; }
    $('#shops').innerHTML = cfg.shops.map(s => `<div class="shop"><div><b>${esc(s.reward)}</b><span>${esc(s.name)}</span></div>${wallet.points >= s.cost
      ? `<button data-s="${esc(s.id)}">${esc(t('use', { n: s.cost }))}</button>` : `<span class="lock">${esc(t('pts', { n: s.cost }))}</span>`}</div>`).join('');
    const hist = [
      ...wallet.claims.map(c => ({ ts: c.ts, text: `${t('sorted')}: ${iname(c.item)}`, d: `+${c.points}` })),
      ...wallet.redemptions.map(r => ({ ts: r.ts, text: `${cfg.shops.find(s => s.id === r.shop_id)?.name || r.shop_id} · ${r.code}`, d: `−${r.cost}` }))
    ].sort((a, b) => b.ts.localeCompare(a.ts));
    $('#hist').innerHTML = hist.length ? hist.map(h => `<li><span>${esc(h.text)}<br><small>${esc(h.ts.replace('T', ' ').slice(0, 16))}</small></span><b>${esc(h.d)}</b></li>`).join('') : `<li>${esc(t('empty'))}</li>`;
    if (lastClaim) banner('ok', t('added', { n: lastClaim.added }), t('thanks', { n: lastClaim.items }));
  }
  function showReward(r) {
    const el = $('#reward');
    el.innerHTML = `<main>
      <div class="rhead"><button id="rBack" aria-label="Back">${icon('back', '', 2.4)}</button>${esc(t('reward'))}</div>
      <div class="ticket">
        <div><div style="font-size:16px;font-weight:700">${esc(r.shop.name)}</div><h1>${esc(r.shop.reward)}</h1></div>
        <hr>
        <div class="code"><div style="font-size:16px;font-weight:700">${esc(t('show'))}</div><b>${esc(r.code.slice(0, 3) + ' ' + r.code.slice(3))}</b></div>
        <div class="tfoot"><span>${esc(t('spent', { n: r.shop.cost }))}</span><span>${esc(t('left', { n: r.wallet.points }))}</span></div>
      </div>
      <button class="done" id="rDone">${esc(t('done'))}</button></main>`;
    el.hidden = false;
    const close = () => { el.hidden = true; };
    $('#rBack').onclick = close; $('#rDone').onclick = close;
  }

  $('#lang').innerHTML = Object.entries(LANGS).map(([k, v]) => `<option value="${k}" ${k === lang ? 'selected' : ''}>${v}</option>`).join('');
  $('#lang').onchange = e => { lang = e.target.value; store.set('rs.wlang', lang); render(); };
  $('#shops').onclick = async e => {
    const b = e.target.closest('button[data-s]'); if (!b) return;
    b.disabled = true;
    try { const r = await api('/api/redeem', { method: 'POST', body: { wallet: wallet.id, shop: b.dataset.s } }); wallet = r.wallet; lastClaim = null; banner(null); render(); showReward(r); }
    catch (err) { banner('err', err.message); b.disabled = false; }
  };

  async function ensureWallet() {
    const id = store.get('rs.wallet', '');
    if (id) { try { return await api('/api/wallets/' + encodeURIComponent(id)); } catch (e) { if (e.status !== 404) throw e; } }
    const w = await api('/api/wallets', { method: 'POST' });
    store.set('rs.wallet', w.id);
    return w;
  }
  (async () => {
    render();
    try {
      cfg = await api('/api/config');
      wallet = await ensureWallet();
      const token = new URLSearchParams(location.search).get('claim');
      if (token) {
        try { const r = await api('/api/claim', { method: 'POST', body: { token, wallet: wallet.id } }); wallet = r.wallet; lastClaim = r; }
        catch (err) { banner('err', t('oops'), err.status === 409 ? t('used') : t('bad')); }
        history.replaceState(null, '', '/wallet');
      }
    } catch (e) { banner('err', t('oops'), t('nosrv')); $('#bal').textContent = '–'; $('#shops').innerHTML = ''; $('#hist').innerHTML = ''; }   // no skeleton is left behind
    render();
  })();
}
