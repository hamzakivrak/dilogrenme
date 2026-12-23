/* Ortak yardımcılar: diğer tüm dosyalardan önce yüklenir. */
window.U = (() => {
  'use strict';
  const LS = localStorage, DAY = 864e5;
  const $ = id => document.getElementById(id);
  const jget = (k, d) => { try { const v = JSON.parse(LS.getItem(k)); return v === null || v === undefined ? d : v; } catch (e) { return d; } };
  const jset = (k, v) => { try { LS.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const dkey = (d = new Date()) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const low = s => String(s == null ? '' : s).trim().toLowerCase();
  const shuffle = a => { const r = a.slice(); for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } return r; };
  const icon = (n, reg) => '<i class="fa-' + (reg ? 'regular' : 'solid') + ' fa-' + n + '" aria-hidden="true"></i>';

  const LANGS = {
    'Almanca': { code: 'de', speech: 'de-DE', keys: 'äöüß', arts: { der: 'm', die: 'f', das: 'n' } },
    'İngilizce': { code: 'en', speech: 'en-US', keys: '', arts: {} },
    'İspanyolca': { code: 'es', speech: 'es-ES', keys: 'áéíóúñü', arts: { el: 'm', la: 'f' } },
    'Fransızca': { code: 'fr', speech: 'fr-FR', keys: 'éèêàçùôîœ', arts: { le: 'm', la: 'f' } }
  };
  const studyLang = () => LS.getItem('studyLang') || 'Almanca';

  // Yapay zekadan veya yedekten gelen HTML: yalnızca biçim etiketleri kalır
  const OK = new Set('B,I,U,STRONG,EM,UL,OL,LI,BR,P,DIV,SPAN,TABLE,THEAD,TBODY,TR,TH,TD,H3,H4,SMALL,CODE,HR'.split(','));
  function clean(html) {
    const doc = new DOMParser().parseFromString('<body>' + String(html == null ? '' : html) + '</body>', 'text/html');
    doc.body.querySelectorAll('script,style,iframe,object,embed,link,meta,form,input,button,svg,math,template,noscript,textarea,select').forEach(e => e.remove());
    [...doc.body.querySelectorAll('*')].forEach(e => {
      if (!OK.has(e.tagName)) { e.replaceWith(...e.childNodes); return; }
      [...e.attributes].forEach(a => { if (a.name !== 'class' && a.name !== 'colspan') e.removeAttribute(a.name); });
    });
    return doc.body.innerHTML;
  }

  // "der Tisch" -> { art:'der', rest:'Tisch', g:'m' }
  function article(word, lang) {
    const L = LANGS[lang || studyLang()], m = String(word || '').trim().match(/^(\S+)\s+(.+)$/);
    const g = L && m && L.arts[m[1].toLowerCase()];
    return g ? { art: m[1].toLowerCase(), rest: m[2], g } : null;
  }
  const wordHTML = (word, lang) => { const a = article(word, lang); return a ? '<span class="art art-' + a.g + '">' + esc(a.art) + '</span> ' + esc(a.rest) : esc(word); };

  const sentences = t => (String(t || '').match(/[^.!?]+[.!?]+["”“»’']*|[^.!?]+$/g) || [String(t || '')]).map(s => s.trim()).filter(s => /[\p{L}\p{N}]/u.test(s));

  function parseJson(t) {
    if (!t) return null;
    try { return JSON.parse(t); } catch (e) {}
    const m = String(t).match(/[\[{][\s\S]*[\]}]/);
    try { return m ? JSON.parse(m[0]) : null; } catch (e) { return null; }
  }

  /* ---- Geri tuşu: açık katmanlar sırayla kapanır ---- */
  // Geçmiş kaydı sayısı, açık katman sayısına eşitlenir (eşzamanlı aç/kapa güvenli)
  const stack = []; let depth = 0, moving = false, timer = 0;
  try { history.replaceState(null, ''); } catch (e) {}
  function sync() {
    timer = 0; if (moving) return;
    if (stack.length < depth) { moving = true; history.go(stack.length - depth); }
    else while (depth < stack.length) history.pushState({ d: ++depth }, '');
  }
  const later = () => { if (!timer) timer = setTimeout(sync, 0); };
  window.addEventListener('popstate', e => {
    depth = (e.state && e.state.d) || 0;
    if (moving) moving = false;
    else while (stack.length > depth) stack.pop().close();
    later();
  });
  function layer(close) {
    const me = { close }; stack.push(me); later();
    return () => { const i = stack.indexOf(me); if (i < 0) return; stack.splice(i, 1); close(); later(); };
  }

  /* ---- Alttan açılan panel ---- */
  function sheet(title, html, o = {}) {
    const ov = document.createElement('div');
    ov.className = 'sheet-overlay';
    ov.innerHTML = '<div class="sheet" role="dialog" aria-modal="true"><div class="sheet-head"><h3>' + esc(title) + '</h3>' + (o.locked ? '' : '<button class="icon-btn" data-x aria-label="Kapat">' + icon('xmark') + '</button>') + '</div><div class="sheet-body">' + (html || '') + '</div></div>';
    document.body.appendChild(ov);
    const close = layer(() => { ov.remove(); if (o.onClose) o.onClose(); });
    ov.addEventListener('click', e => { if (!o.locked && (e.target === ov || e.target.closest('[data-x]'))) close(); });
    const body = ov.querySelector('.sheet-body');
    return { body, close, el: ov, q: s => body.querySelector(s), all: s => [...body.querySelectorAll(s)], open: () => ov.isConnected };
  }

  const ask = (msg, o = {}) => new Promise(res => {
    let val = false;
    const s = sheet(o.title || 'Emin misin?', '<p class="muted pre">' + esc(msg) + '</p><div class="row2"><button class="btn ghost" data-n>Vazgeç</button><button class="btn ' + (o.danger ? 'danger' : 'primary') + '" data-y>' + esc(o.yes || 'Devam et') + '</button></div>', { onClose: () => res(val) });
    s.q('[data-n]').onclick = () => s.close();
    s.q('[data-y]').onclick = () => { val = true; s.close(); };
  });

  const say = (m, o) => (window.toast ? window.toast(m, o) : 0);
  const nav = id => { const b = document.querySelector('.nav-btn[data-target="' + id + '"]'); if (b) b.click(); };

  /* ---- Yapay zeka anahtarı yoksa yönlendir ---- */
  function needKey() {
    if ((LS.getItem('gemini_api_keys') || '').trim()) return true;
    const s = sheet('Yapay zeka anahtarı gerekli', '<p class="muted">Bu bölüm Google Gemini ile çalışır. Anahtarı bir kez eklemen yeterli.</p><ol class="steps"><li><a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noopener">Google AI Studio</a> sayfasını aç</li><li>“Create API key” ile anahtar oluştur ve kopyala</li><li>Buraya yapıştır</li></ol><input class="field" type="password" placeholder="API anahtarı" autocomplete="off"><p class="muted small">Anahtar yalnızca bu cihazda durur.</p><button class="btn primary wide">Kaydet</button>');
    s.q('.btn').onclick = () => { const k = s.q('input').value.trim(); if (!k) return; window.__app.setKeys(k); s.close(); say('Anahtar kaydedildi. Şimdi tekrar dene.'); };
    return false;
  }

  /* ---- Kedi: günlük hedef ilerledikçe gözlerini açar ---- */
  let cid = 0;
  function cat(p, cls) {
    p = Math.max(0, Math.min(1, p || 0)); const id = 'ce' + (++cid), ry = (1.6 + 11.4 * p).toFixed(1), pw = (2.6 + 4 * p).toFixed(1);
    const eye = x => '<circle cx="' + x + '" cy="56" r="13" class="iris"/><ellipse cx="' + x + '" cy="56" rx="' + pw + '" ry="9.5" class="pupil"/><circle cx="' + (x + 4) + '" cy="51" r="2.4" fill="#fff"/>';
    return '<svg class="cat ' + (cls || '') + '" viewBox="0 0 120 104" aria-hidden="true"><defs><clipPath id="' + id + '"><ellipse cx="39" cy="56" rx="13" ry="' + ry + '"/><ellipse cx="81" cy="56" rx="13" ry="' + ry + '"/></clipPath></defs>' +
      '<path class="fur" d="M14 60 16 13q1-8 8-4l22 15q14-3 28 0L96 9q7-4 8 4l2 47q0 40-46 40T14 60Z"/><path class="ear" d="m24 20 13 9q-8 4-12 11Zm72 0-13 9q8 4 12 11Z"/>' +
      '<g clip-path="url(#' + id + ')">' + eye(39) + eye(81) + '</g><path class="nose" d="M55 72h10l-5 6Z"/><path class="line" d="M60 78q-1 7-8 6m8-6q1 7 8 6M26 76 8 73m18 10L10 87m84-11 18-3m-18 10 16 4"/></svg>';
  }

  /* ---- Seslendirme ---- */
  let voices = []; const lv = () => { try { voices = speechSynthesis.getVoices(); } catch (e) {} };
  if ('speechSynthesis' in window) { lv(); speechSynthesis.addEventListener && speechSynthesis.addEventListener('voiceschanged', lv); }
  function speak(text, lang, o = {}) {
    if (!text || !('speechSynthesis' in window)) { if (o.end) o.end(); return; }
    const L = LANGS[lang] || LANGS[studyLang()], u = new SpeechSynthesisUtterance(text);
    u.lang = L.speech; u.rate = o.rate || parseFloat(LS.getItem('dil_rate') || '1');
    const c = voices.filter(v => v.lang.replace('_', '-').toLowerCase().startsWith(L.code));
    const v = c.find(v => /natural|neural|google|premium|enhanced/i.test(v.name)) || c[0]; if (v) u.voice = v;
    if (o.end) { u.onend = o.end; u.onerror = o.end; }
    speechSynthesis.cancel(); speechSynthesis.speak(u);
  }
  const hush = () => { try { speechSynthesis.cancel(); } catch (e) {} };

  return { $, LS, DAY, jget, jset, esc, dkey, low, shuffle, icon, LANGS, studyLang, clean, article, wordHTML, sentences, parseJson, layer, sheet, ask, say, nav, needKey, cat, speak, hush };
})();

/* Tema: ilk boyamadan önce uygulanır */
window.applyTheme = t => {
  const b = document.body, keep = b.classList.contains('no-anim');
  const real = t === 'theme-auto' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'theme-pro-light' : 'theme-pro') : t;
  b.className = real || 'theme-night'; if (keep) b.classList.add('no-anim');
  const m = document.querySelector('meta[name="theme-color"]'); if (m) m.content = getComputedStyle(b).getPropertyValue('--bar').trim() || '#1b212c';
};
try { if (localStorage.getItem('dil_theme_class') === null) localStorage.setItem('dil_theme_class', 'theme-auto'); } catch (e) {}
window.applyTheme(localStorage.getItem('dil_theme_class') || '');
matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => { if (localStorage.getItem('dil_theme_class') === 'theme-auto') window.applyTheme('theme-auto'); });
