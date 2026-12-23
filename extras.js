/* Bildirimler, yükleniyor çubuğu, aralıklı tekrar kaydı, arama, görünüm ayarları */
(() => {
  'use strict';
  const { $, LS, DAY, jget, jset, low } = U;

  // ---- Bildirim (alert yerine) ----
  const wrap = Object.assign(document.createElement('div'), { id: 'toast-wrap' });
  wrap.setAttribute('role', 'status'); document.body.appendChild(wrap);
  window.toast = (msg, o = {}) => {
    [...wrap.children].forEach(t => { if (t.dataset.m === msg) t.remove(); });
    while (wrap.children.length > 1) wrap.firstChild.remove();
    const t = document.createElement('div'); t.className = 'toast'; t.dataset.m = msg;
    const s = document.createElement('span'); s.textContent = msg; t.appendChild(s);
    if (o.action) { const b = document.createElement('button'); b.textContent = o.label || 'Tamam'; b.onclick = () => { o.action(); t.remove(); }; t.appendChild(b); }
    t.onclick = () => t.remove();
    wrap.appendChild(t); setTimeout(() => t.remove(), o.ms || 3500);
  };
  window.alert = m => window.toast(String(m), { ms: 4500 });

  // ---- Yükleniyor çubuğu ----
  const bar = Object.assign(document.createElement('div'), { id: 'top-loader' });
  const off = Object.assign(document.createElement('div'), { id: 'offline-bar', textContent: 'Çevrimdışısın. Kayıtlı içerikler açık, yapay zeka çalışmaz.' });
  document.body.append(bar, off);
  let pending = 0;
  const origFetch = window.fetch.bind(window);
  window.fetch = async (url, opt) => {
    if (!String(url).includes('generativelanguage.googleapis.com')) return origFetch(url, opt);
    if (!navigator.onLine) { toast('İnternet bağlantısı yok.'); throw new Error('offline'); }
    pending++; bar.classList.add('on');
    try { return await origFetch(url, opt); }
    catch (e) { toast('Bağlantı kurulamadı. Tekrar dene.'); throw e; }
    finally { if (--pending <= 0) { pending = 0; bar.classList.remove('on'); } }
  };
  const net = () => { off.style.display = navigator.onLine ? 'none' : 'block'; };
  addEventListener('online', net); addEventListener('offline', net); net();

  // ---- Aralıklı tekrar (Leitner kutuları) ----
  const GAP = [0, 1, 2, 4, 8, 16];
  window.__srs = (w, ok) => {
    const s = jget('dil_srs', {}), k = low(w), box = s[k] ? s[k].box : 0;
    const nb = ok ? Math.min(box + 1, 5) : 0;
    s[k] = { box: nb, due: Date.now() + GAP[nb] * DAY };
    jset('dil_srs', s);
  };

  // ---- Arama kutuları ----
  function addSearch(listId, ph) {
    const l = $(listId); if (!l) return;
    const i = Object.assign(document.createElement('input'), { type: 'search', placeholder: ph, className: 'field' });
    i.setAttribute('aria-label', ph); l.before(i);
    const f = () => { i.hidden = l.querySelectorAll('.story-item,.extracted-row').length < 4 && !i.value; const q = low(i.value); [...l.children].forEach(c => { c.style.display = (!q || low(c.textContent).includes(q)) ? '' : 'none'; }); };
    i.addEventListener('input', f); new MutationObserver(f).observe(l, { childList: true }); f();
  }
  document.addEventListener('DOMContentLoaded', () => { addSearch('story-list-container', 'Hikayelerde ara'); addSearch('notes-list-container', 'Notlarda ara'); addSearch('modal-vault-list', 'Kelimelerde ara'); });

  // ---- Görünüm ayarları ----
  const fs = $('fs-select'), na = $('chk-noanim'), rt = $('rate-select');
  fs.value = LS.getItem('dil_fs') || ''; na.checked = LS.getItem('dil_noanim') === '1'; rt.value = LS.getItem('dil_rate') || '1';
  const ap = () => { if (fs.value) document.documentElement.style.setProperty('--read-fs', fs.value); else document.documentElement.style.removeProperty('--read-fs'); document.body.classList.toggle('no-anim', na.checked); };
  fs.onchange = () => { LS.setItem('dil_fs', fs.value); ap(); }; na.onchange = () => { LS.setItem('dil_noanim', na.checked ? '1' : '0'); ap(); }; rt.onchange = () => LS.setItem('dil_rate', rt.value);
  ap();

  // ---- Yedek hatırlatma ----
  const ex = $('btn-export-vault'); ex.addEventListener('click', () => LS.setItem('dil_last_backup', Date.now()));
  setTimeout(() => {
    const last = +LS.getItem('dil_last_backup') || 0, v = window.__app ? window.__app.getVault().length : 0;
    if (last && v && Date.now() - last > 14 * DAY && !document.getElementById('study')) toast('İki haftadır yedek almadın.', { label: 'Yedekle', ms: 9000, action: () => ex.click() });
  }, 4000);

  // ---- Yeni sürüm bildirimi ----
  if ('serviceWorker' in navigator) navigator.serviceWorker.getRegistration().then(r => r && r.addEventListener('updatefound', () => {
    const w = r.installing; w && w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) toast('Yeni sürüm hazır.', { label: 'Yenile', ms: 20000, action: () => location.reload() }); });
  })).catch(() => {});
})();
