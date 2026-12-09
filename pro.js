/* ==========================================================
   PRO KATMANI (app.js ve extras.js'e dokunmadan çalışır)
   - Bugün ekranı, günlük hedef, seri, haftalık grafik
   - Hazır CEFR paketleri (packs/*.json)
   - Hata defteri, mini deneme, konuşma pratiği
   - İlk açılış sihirbazı, hedefler, Anki dışa aktarma
   ========================================================== */

// Yeni kullanıcılar için varsayılan tema (app.js okumadan önce ayarlanır)
try { if (localStorage.getItem('dil_theme_class') === null) localStorage.setItem('dil_theme_class', 'theme-pro'); } catch (e) {}

(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const LS = localStorage, DAY = 864e5;
  const jget = (k, d) => { try { const v = JSON.parse(LS.getItem(k)); return v === null || v === undefined ? d : v; } catch (e) { return d; } };
  const jset = (k, v) => { try { LS.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const dkey = (d = new Date()) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const say = (m, o) => (window.toast ? window.toast(m, o) : console.log(m));

  const LANGS = {
    'Almanca': { code: 'de', speech: 'de-DE' },
    'İngilizce': { code: 'en', speech: 'en-US' },
    'İspanyolca': { code: 'es', speech: 'es-ES' },
    'Fransızca': { code: 'fr', speech: 'fr-FR' }
  };
  const LEVELS = ['A1', 'A2', 'B1', 'B2'];
  const LEVEL_INFO = {
    A1: 'Başlangıç: selamlaşma, sayılar, aile, yiyecek, günlük rutin',
    A2: 'Temel: alışveriş, seyahat, geçmiş zaman, sağlık, hava durumu',
    B1: 'Orta: fikir bildirme, iş hayatı, haberler, plan ve deneyim anlatma',
    B2: 'Orta üstü: soyut konular, tartışma, medya, eğitim, çevre'
  };
  const EXAMS = {
    'Almanca': ['Goethe', 'TELC', 'TestDaF', 'ÖSD'],
    'İngilizce': ['IELTS', 'TOEFL', 'YDS', 'YÖKDİL', 'Cambridge'],
    'İspanyolca': ['DELE', 'SIELE'],
    'Fransızca': ['DELF', 'DALF', 'TCF']
  };
  const studyLang = () => LS.getItem('studyLang') || 'Almanca';
  const level = () => LS.getItem('dil_level') || '';
  const goal = () => parseInt(LS.getItem('dil_goal') || '10', 10);
  const app = () => window.__app;
  const vault = () => (app() ? app().getVault() : []);
  const navTo = id => { const b = document.querySelector('.nav-btn[data-target="' + id + '"]'); if (b) b.click(); };

  /* ---------- Günlük istatistik + hata defteri (quiz cevaplarını dinler) ---------- */
  const origSrs = window.__srs;
  window.__srs = (w, ok) => {
    if (origSrs) origSrs(w, ok);
    const d = jget('dil_daily', {}), k = dkey(), e = d[k] || { n: 0, ok: 0 };
    e.n++; if (ok) e.ok++; d[k] = e;
    const keys = Object.keys(d).sort();
    if (keys.length > 120) keys.slice(0, keys.length - 120).forEach(x => delete d[x]);
    jset('dil_daily', d);

    const m = jget('dil_mistakes', {}), wk = String(w || '').toLowerCase();
    if (!ok) { const x = m[wk] || { w: w, miss: 0, ok: 0 }; x.miss++; x.ok = 0; x.last = Date.now(); m[wk] = x; }
    else if (m[wk]) { m[wk].ok++; if (m[wk].ok >= 2) delete m[wk]; }
    jset('dil_mistakes', m);
    soon();
  };

  const mistakeCards = () => {
    const m = jget('dil_mistakes', {});
    return vault().filter(c => m[String(c.frontWord).toLowerCase()]);
  };
  const reviewList = () => {
    const s = jget('dil_srs', {}), v = vault(), now = Date.now();
    const due = v.filter(c => { const x = s[String(c.frontWord).toLowerCase()]; return x && x.due <= now; });
    const fresh = v.filter(c => !s[String(c.frontWord).toLowerCase()]).slice(0, 10);
    return [...due, ...fresh];
  };
  const streak = () => {
    const days = new Set(Object.entries(jget('dil_daily', {})).filter(([, v]) => v.n > 0).map(([k]) => k));
    jget('dil_study_sessions', []).forEach(x => days.add(dkey(new Date(x.id))));
    let n = 0, d = new Date();
    if (!days.has(dkey(d))) d = new Date(Date.now() - DAY);
    while (days.has(dkey(d))) { n++; d = new Date(d.getTime() - DAY); }
    return n;
  };

  /* ---------- Bottom sheet ---------- */
  function sheet(title, html) {
    const old = $('pro-sheet'); if (old) old.remove();
    const o = document.createElement('div');
    o.id = 'pro-sheet'; o.className = 'modal-overlay';
    o.innerHTML = '<div class="pro-sheet-box"><div class="pro-sheet-head"><h3>' + esc(title) + '</h3><button class="pro-icon-btn" data-x aria-label="Kapat"><i class="fa-solid fa-xmark"></i></button></div><div data-body>' + (html || '') + '</div></div>';
    o.addEventListener('click', e => { if (e.target === o || e.target.closest('[data-x]')) o.remove(); });
    document.body.appendChild(o);
    return o.querySelector('[data-body]');
  }
  const closeSheet = () => { const o = $('pro-sheet'); if (o) o.remove(); };

  /* ---------- Hazır paketler ---------- */
  async function loadPack(lv) {
    const lang = studyLang(), L = LANGS[lang];
    if (!L) { say('Bu dil için paket yok.'); return 0; }
    const tag = L.code + '-' + lv;
    try {
      const r = await fetch('packs/' + tag.toLowerCase() + '.json', { cache: 'no-cache' });
      if (!r.ok) throw new Error('yok');
      const data = await r.json();
      const base = Date.now();
      const cards = (data.cards || []).map((c, i) => ({
        id: base + i, lang: lang, frontWord: c[0], backTranslation: c[1], pos: c[2], regularity: c[3],
        example: c[4], backExample: c[5] || '-', blank: c[6] || undefined, level: lv, pack: tag
      }));
      const n = app().addCards(cards);
      say(n ? n + ' kelime havuza eklendi.' : 'Bu paket zaten havuzunda.');
      return n;
    } catch (e) {
      say(lang + ' ' + lv + ' paketi henüz hazır değil.');
      return 0;
    }
  }

  function packSheet() {
    const lang = studyLang(), L = LANGS[lang];
    const body = sheet('Hazır Paketler · ' + lang, '');
    const draw = () => {
      const v = vault();
      body.innerHTML = '<p class="pro-muted" style="margin-bottom:12px">Seviyene uygun kelime, örnek cümle ve çeviriler tek dokunuşla Havuz\'a eklenir. Dil değiştirmek için Ayarlar\'dan "Öğrenilen Dil"i seç.</p>' +
        LEVELS.map(lv => {
          const have = L ? v.filter(c => c.pack === L.code + '-' + lv).length : 0;
          return '<div class="pro-pack"><div class="lv">' + lv + '</div><div class="tx"><b>' + lang + ' ' + lv + '</b><span>' + esc(LEVEL_INFO[lv]) + '</span></div>' +
            '<button class="action-btn mini" data-lv="' + lv + '">' + (have ? 'Yüklendi ✓' : 'Yükle') + '</button></div>';
        }).join('');
      body.querySelectorAll('[data-lv]').forEach(b => b.onclick = async () => { b.disabled = true; await loadPack(b.dataset.lv); draw(); soon(); });
    };
    draw();
  }

  /* ---------- Hedeflerim (seviye, günlük hedef, sınav) ---------- */
  function goalsForm(container, onSave, opts = {}) {
    const lang = studyLang();
    const exam = jget('dil_exam', {});
    const chips = (name, arr, cur) => '<div class="pro-chips" data-g="' + name + '">' + arr.map(x => '<button type="button" class="pro-chip' + (String(x) === String(cur) ? ' on' : '') + '" data-v="' + esc(x) + '">' + esc(x) + '</button>').join('') + '</div>';
    container.innerHTML =
      (opts.withLang ? '<label class="pro-label">Öğrenmek istediğin dil</label>' + chips('lang', Object.keys(LANGS), lang) : '') +
      '<label class="pro-label">Seviyen</label>' + chips('level', LEVELS, level() || 'A1') +
      '<label class="pro-label">Günlük hedef (cevaplanan soru)</label>' + chips('goal', [5, 10, 20, 30], goal()) +
      '<label class="pro-label">Sınav hazırlığı (isteğe bağlı)</label>' +
      '<select class="pro-field" id="pro-exam-name"></select>' +
      '<input class="pro-field" type="date" id="pro-exam-date" value="' + esc(exam.date || '') + '">' +
      '<button class="action-btn pro-cta" id="pro-goals-save">' + (opts.saveLabel || 'Kaydet') + '</button>';

    const sel = $('pro-exam-name');
    const fillExams = () => {
      const l = (container.querySelector('[data-g="lang"] .on') || {}).dataset;
      const cur = l ? l.v : lang;
      sel.innerHTML = '<option value="">Sınav yok</option>' + (EXAMS[cur] || []).concat(['Diğer']).map(x => '<option value="' + esc(x) + '"' + (exam.name === x ? ' selected' : '') + '>' + esc(x) + '</option>').join('');
    };
    fillExams();
    container.querySelectorAll('.pro-chips').forEach(g => g.addEventListener('click', e => {
      const b = e.target.closest('.pro-chip'); if (!b) return;
      g.querySelectorAll('.pro-chip').forEach(x => x.classList.remove('on')); b.classList.add('on');
      if (g.dataset.g === 'lang') fillExams();
    }));
    $('pro-goals-save').onclick = () => {
      const pick = n => { const x = container.querySelector('[data-g="' + n + '"] .on'); return x ? x.dataset.v : null; };
      const lg = pick('lang');
      if (lg && lg !== studyLang()) {
        const s = $('study-language'); if (s) { s.value = lg; s.dispatchEvent(new Event('change')); } else LS.setItem('studyLang', lg);
      }
      LS.setItem('dil_level', pick('level') || 'A1');
      LS.setItem('dil_goal', pick('goal') || '10');
      const nm = sel.value, dt = $('pro-exam-date').value;
      if (nm) jset('dil_exam', { name: nm, date: dt || '' }); else LS.removeItem('dil_exam');
      syncStudioLevel();
      if (onSave) onSave();
    };
  }
  function goalsSheet() {
    const body = sheet('Hedeflerim', '');
    goalsForm(body, () => { closeSheet(); say('Hedeflerin kaydedildi.'); soon(); });
  }

  /* ---------- Mini deneme (okuma + dilbilgisi) ---------- */
  function parseJson(t) {
    if (!t) return null;
    try { return JSON.parse(t); } catch (e) {}
    try { return JSON.parse(String(t).replace(/^```(?:json)?/i, '').replace(/```$/, '').trim()); } catch (e) { return null; }
  }
  async function miniTest() {
    const lang = studyLang(), lv = level() || 'A2', ex = jget('dil_exam', null);
    const body = sheet('Mini Deneme · ' + lang + ' ' + lv, '<p class="pro-muted"><i class="fa-solid fa-spinner fa-spin"></i> Yapay zeka sorularını hazırlıyor, birkaç saniye sürebilir…</p>');
    const prompt = lang + ' dilinde ' + lv + ' seviyesinde' + (ex && ex.name ? ', ' + ex.name + ' sınav formatına uygun' : '') + ' bir mini deneme hazırla. SADECE JSON döndür. ' +
      'Format: {"title":"kısa başlık","passage":"' + lv + ' seviyesine uygun 90-140 kelimelik ' + lang + ' okuma metni","questions":[{"q":"soru metni","options":["seçenek 1","seçenek 2","seçenek 3","seçenek 4"],"answer":0,"explain":"Türkçe, en fazla 2 cümlelik açıklama"}]}. ' +
      'Toplam 6 soru olsun: ilk 3 soru metne dair okuduğunu anlama (soru ve seçenekler ' + lang + ' dilinde), son 3 soru ' + lang + ' dilbilgisi boşluk doldurma (cümlede ___ kullan). ' +
      '"answer" doğru seçeneğin 0 ile 3 arasındaki sırası olsun. Her sorunun tam olarak bir doğru cevabı olsun.';
    const raw = await app().ai(null, prompt, true);
    const data = parseJson(raw);
    const qs = data && Array.isArray(data.questions) ? data.questions.filter(q => q && q.q && Array.isArray(q.options) && q.options.length >= 2 && Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.options.length) : [];
    if (!data || qs.length < 3) { body.innerHTML = '<p>Deneme hazırlanamadı. API anahtarını ve bağlantını kontrol edip tekrar dene.</p><button class="action-btn pro-cta" id="pro-retry">Tekrar dene</button>'; const r = $('pro-retry'); if (r) r.onclick = miniTest; return; }

    let i = 0, score = 0;
    const show = () => {
      if (i >= qs.length) {
        const log = jget('dil_exam_log', []); log.push({ t: Date.now(), lv: lv, lang: lang, s: score, n: qs.length }); jset('dil_exam_log', log.slice(-30));
        body.innerHTML = '<div class="pro-big">' + score + ' / ' + qs.length + '</div><p class="pro-muted">' + (score === qs.length ? 'Kusursuz! Bir üst seviyeye geçmeyi düşünebilirsin.' : score >= qs.length * 0.6 ? 'İyi gidiyorsun. Yanlışlarını Lab\'da incele.' : 'Sorun değil, bu seviyedeki kelimeleri paketlerden tekrar etmek iyi bir başlangıç.') + '</p><button class="action-btn pro-cta" id="pro-again">Yeni deneme</button>';
        $('pro-again').onclick = miniTest; soon(); return;
      }
      const q = qs[i];
      body.innerHTML = (i === 0 && data.passage ? '<div class="pro-passage">' + esc(data.passage) + '</div>' : '') +
        '<div class="pro-muted" style="margin-bottom:6px">Soru ' + (i + 1) + ' / ' + qs.length + '</div><div style="font-weight:700;margin-bottom:10px">' + esc(q.q) + '</div>' +
        q.options.map((o, k) => '<button class="pro-opt" data-k="' + k + '">' + esc(o) + '</button>').join('') + '<div id="pro-ex"></div>';
      let done = false;
      body.querySelectorAll('.pro-opt').forEach(b => b.onclick = () => {
        if (done) return; done = true;
        const k = +b.dataset.k;
        body.querySelectorAll('.pro-opt').forEach((x, j) => { if (j === q.answer) x.classList.add('ok'); else if (j === k) x.classList.add('bad'); });
        if (k === q.answer) score++;
        $('pro-ex').innerHTML = (q.explain ? '<div class="pro-explain">' + esc(q.explain) + '</div>' : '') + '<button class="action-btn pro-cta" id="pro-next">' + (i === qs.length - 1 ? 'Sonucu gör' : 'Sonraki') + '</button>';
        $('pro-next').onclick = () => { i++; show(); };
      });
    };
    show();
  }

  /* ---------- Konuşma pratiği ---------- */
  function talk() {
    const lang = studyLang(), L = LANGS[lang] || LANGS['Almanca'], lv = level() || 'A2';
    const scenarios = ['Tanışma ve selamlaşma', 'Restoranda sipariş', 'Doktor randevusu', 'Havalimanı ve otel', 'Alışveriş', 'İş mülakatı', 'Serbest sohbet'];
    const body = sheet('Konuşma Pratiği · ' + lang, '');
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    let scenario = scenarios[0], hist = [];
    body.innerHTML = '<label class="pro-label">Senaryo</label><div class="pro-chips" id="pro-sc">' + scenarios.map((s, k) => '<button class="pro-chip' + (k === 0 ? ' on' : '') + '" data-s="' + esc(s) + '">' + esc(s) + '</button>').join('') + '</div>' +
      '<div class="pro-chat" id="pro-chat"></div>' +
      '<div class="pro-inputrow"><input class="pro-field" id="pro-say" placeholder="' + lang + ' yaz veya konuş…">' + (SR ? '<button id="pro-mic" aria-label="Konuş"><i class="fa-solid fa-microphone"></i></button>' : '') + '<button id="pro-send" aria-label="Gönder"><i class="fa-solid fa-paper-plane"></i></button></div>' +
      '<p class="pro-muted" style="margin-top:8px">Yapay zeka sana ' + lang + ' cevap verir, hatalarını Türkçe kısaca düzeltir.</p>';
    const chat = $('pro-chat'), input = $('pro-say');
    const add = (cls, txt) => { const d = document.createElement('div'); d.className = cls; d.textContent = txt; chat.appendChild(d); chat.scrollTop = chat.scrollHeight; return d; };

    async function turn(userText, first) {
      const h = hist.slice(-8).map(x => x.r + ': ' + x.t).join('\n');
      const prompt = 'Sen sabırlı bir ' + lang + ' öğretmenisin ve ' + lv + ' seviyesinde bir öğrenciyle "' + scenario + '" konusunda rol yapma konuşma pratiği yapıyorsun. ' +
        'Kurallar: 1) Yanıtını SADECE ' + lang + ' dilinde, ' + lv + ' seviyesine uygun, en fazla 2 kısa cümle yaz ve bir soruyla konuşmayı sürdür. ' +
        '2) Ardından yeni satırda sadece "---" yaz. 3) Sonra öğrencinin son cümlesinde hata varsa Türkçe çok kısa düzeltme yaz (doğru hali ve nedeni), hata yoksa sadece "Harika!" yaz. ' +
        (first ? 'Konuşmayı sen başlat, düzeltme kısmına "Hadi başlayalım!" yaz.' : 'Konuşma geçmişi:\n' + h + '\nÖğrencinin son cümlesi: ' + userText);
      const wait = add('pro-msg ai', '…');
      const raw = await app().ai(null, prompt, false);
      if (!raw) { wait.remove(); return; }
      const parts = String(raw).split(/\n\s*-{3,}\s*\n?/);
      const reply = parts[0].trim(), note = (parts[1] || '').trim();
      wait.textContent = reply; hist.push({ r: 'Öğretmen', t: reply });
      if (note) add('pro-note', note);
      chat.scrollTop = chat.scrollHeight;
      if (window.playAudio) window.playAudio(reply, lang);
    }
    function send() {
      const t = input.value.trim(); if (!t) return;
      input.value = ''; add('pro-msg me', t); hist.push({ r: 'Öğrenci', t: t }); turn(t, false);
    }
    $('pro-send').onclick = send;
    input.addEventListener('keydown', e => { if (e.key === 'Enter') send(); });
    $('pro-sc').addEventListener('click', e => {
      const b = e.target.closest('.pro-chip'); if (!b) return;
      $('pro-sc').querySelectorAll('.pro-chip').forEach(x => x.classList.remove('on')); b.classList.add('on');
      scenario = b.dataset.s; hist = []; chat.innerHTML = ''; turn('', true);
    });
    const mic = $('pro-mic');
    if (mic && SR) {
      let rec = null, on = false;
      mic.onclick = () => {
        if (on && rec) { rec.stop(); return; }
        rec = new SR(); rec.lang = L.speech; rec.interimResults = false; rec.maxAlternatives = 1;
        rec.onstart = () => { on = true; mic.classList.add('rec'); };
        rec.onend = () => { on = false; mic.classList.remove('rec'); };
        rec.onerror = () => say('Mikrofon kullanılamadı. Tarayıcı iznini kontrol et.');
        rec.onresult = e => { input.value = e.results[0][0].transcript; send(); };
        try { rec.start(); } catch (e) {}
      };
    }
    turn('', true);
  }

  /* ---------- Anki / CSV dışa aktarma ---------- */
  function exportAnki() {
    const v = vault(); if (!v.length) { say('Havuz boş.'); return; }
    const cl = s => String(s == null ? '' : s).replace(/[\t\r\n]+/g, ' ').trim();
    const rows = v.map(c => [cl(c.frontWord), cl(c.backTranslation) + (c.example ? '<br>' + cl(c.example) : '') + (c.backExample && c.backExample !== '-' ? '<br>' + cl(c.backExample) : ''), cl((c.level || '') + ' ' + (c.pos || '')).replace(/\s+/g, '_')].join('\t'));
    const blob = new Blob(['\ufeff' + rows.join('\n')], { type: 'text/tab-separated-values;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'dil_ai_anki.txt'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    say('Anki dosyası indirildi. Anki\'de Dosya > İçe Aktar ile yükle.');
  }

  /* ---------- Bugün ekranı ---------- */
  let timer = null;
  function soon() { clearTimeout(timer); timer = setTimeout(renderToday, 80); }

  function renderToday() {
    const host = $('tab-today'); if (!host || !app()) return;
    const v = vault(), g = goal(), dk = dkey(), d = jget('dil_daily', {});
    const today = d[dk] || { n: 0, ok: 0 }, review = reviewList(), mis = mistakeCards();
    const pct = Math.min(today.n / g, 1), C = 2 * Math.PI * 34;
    const exam = jget('dil_exam', null), log = jget('dil_exam_log', []), last = log[log.length - 1];
    const hour = new Date().getHours();
    const hello = hour < 6 ? 'İyi geceler' : hour < 12 ? 'Günaydın' : hour < 18 ? 'İyi günler' : 'İyi akşamlar';
    const lang = studyLang(), lv = level();

    let cta, ctaId;
    if (!v.length) { cta = 'Hazır paketle başla'; ctaId = 'packs'; }
    else if (review.length) { cta = 'Bugün çalış (' + review.length + ' kart)'; ctaId = 'review'; }
    else { cta = 'Rastgele 10 kelime çalış'; ctaId = 'random'; }

    const ws = ['Pz', 'Pt', 'Sa', 'Ça', 'Pe', 'Cu', 'Ct'];
    const days = []; for (let i = 6; i >= 0; i--) { const x = new Date(Date.now() - i * DAY); days.push({ k: dkey(x), l: ws[x.getDay()] }); }
    const mx = Math.max(g, ...days.map(x => (d[x.k] || {}).n || 0));
    const bars = days.map(x => { const n = (d[x.k] || {}).n || 0; return '<div class="pro-bar' + (n ? '' : ' zero') + (x.k === dk ? ' today' : '') + '"><div style="height:' + Math.max(3, Math.round(n / mx * 100)) + '%"></div><span>' + x.l + '</span></div>'; }).join('');

    let examHtml = '';
    if (exam && exam.name) {
      let left = '';
      if (exam.date) { const n = Math.ceil((new Date(exam.date + 'T00:00:00') - Date.now()) / DAY); left = n > 0 ? n + ' gün kaldı' : n === 0 ? 'Sınav bugün!' : 'Tarih geçti'; }
      examHtml = '<div class="pro-card"><h4><span>SINAV · ' + esc(exam.name) + '</span><span style="font-weight:400">' + esc(left) + '</span></h4>' +
        '<div class="pro-muted">' + (last ? 'Son mini deneme: <b>' + last.s + '/' + last.n + '</b> (' + esc(last.lv) + ')' : 'Henüz mini deneme çözmedin.') + '</div></div>';
    }

    const key = !!(LS.getItem('gemini_api_keys') || '').trim();
    const checks = [
      [key, 'Yapay zeka anahtarını ekle', 'Ayarlar sekmesi'],
      [v.length > 0, 'İlk kelimelerini havuza ekle', 'Hazır paket veya Lab'],
      [jget('myStories', []).length > 0, 'İlk hikayeni üret', 'Stüdyo sekmesi'],
      [!!LS.getItem('dil_last_backup'), 'İlk yedeğini al', 'Ayarlar > Yedekle']
    ];
    const allDone = checks.every(c => c[0]);
    const checkHtml = (allDone || LS.getItem('dil_check_hide')) ? '' :
      '<div class="pro-card"><h4><span>BAŞLANGIÇ LİSTESİ</span><button class="pro-chip" id="pro-hide-check" style="padding:4px 10px;font-size:12px">Gizle</button></h4>' +
      checks.map(c => '<div class="pro-check' + (c[0] ? ' done' : '') + '"><i class="fa-solid ' + (c[0] ? 'fa-circle-check' : 'fa-circle') + '"></i><span>' + esc(c[1]) + ' <span class="pro-muted">· ' + esc(c[2]) + '</span></span></div>').join('') + '</div>';

    host.innerHTML =
      '<div class="pro-head"><div><h2>' + hello + '</h2><div class="pro-sub">' + esc(lang) + (lv ? ' · ' + lv : '') + '</div></div><button class="pro-icon-btn" id="pro-goals" aria-label="Hedeflerim"><i class="fa-solid fa-sliders"></i></button></div>' +
      '<div class="pro-card"><div class="pro-hero">' +
        '<div class="pro-ring"><svg viewBox="0 0 84 84"><circle class="bg" cx="42" cy="42" r="34"/><circle class="fg" cx="42" cy="42" r="34" stroke-dasharray="' + C.toFixed(1) + '" stroke-dashoffset="' + (C * (1 - pct)).toFixed(1) + '"/></svg><div class="num"><b>' + today.n + '</b><span>/ ' + g + '</span></div></div>' +
        '<div class="pro-hero-text"><div class="big">' + (today.n >= g ? 'Günlük hedef tamam!' : 'Günlük hedef') + '</div><div class="pro-muted">' + (today.n ? 'Bugün ' + today.ok + '/' + today.n + ' doğru.' : 'Bugün henüz soru çözmedin.') + '</div>' +
        '<div class="pro-meta"><span class="pro-pill">🔥 ' + streak() + ' gün seri</span><span class="pro-pill">' + v.length + ' kelime</span></div></div>' +
      '</div><button class="action-btn pro-cta" id="pro-cta">' + esc(cta) + '</button></div>' +
      '<div class="pro-grid">' +
        '<button class="pro-tile" id="pro-t-mis"><i class="fa-solid fa-book-skull"></i><b>Hata Defteri</b><span>' + (mis.length ? mis.length + ' kelime seni bekliyor' : 'Şu an boş') + '</span></button>' +
        '<button class="pro-tile" id="pro-t-cloze"><i class="fa-solid fa-pen-clip"></i><b>Cümle Tamamlama</b><span>Boşluk doldurma</span></button>' +
        '<button class="pro-tile" id="pro-t-test"><i class="fa-solid fa-graduation-cap"></i><b>Mini Deneme</b><span>Okuma + dilbilgisi (AI)</span></button>' +
        '<button class="pro-tile" id="pro-t-talk"><i class="fa-solid fa-comments"></i><b>Konuşma Pratiği</b><span>AI öğretmenle sohbet</span></button>' +
        '<button class="pro-tile" id="pro-t-packs"><i class="fa-solid fa-layer-group"></i><b>Hazır Paketler</b><span>A1 - B2 kelime ve cümle</span></button>' +
        '<button class="pro-tile" id="pro-t-story"><i class="fa-solid fa-book-open"></i><b>Yeni Hikaye</b><span>Seviyene göre üret</span></button>' +
      '</div>' +
      examHtml + checkHtml +
      '<div class="pro-card"><h4><span>SON 7 GÜN</span></h4><div class="pro-bars">' + bars + '</div></div>';

    const on = (id, fn) => { const e = $(id); if (e) e.onclick = fn; };
    on('pro-goals', goalsSheet);
    on('pro-hide-check', () => { LS.setItem('dil_check_hide', '1'); soon(); });
    on('pro-t-packs', packSheet);
    on('pro-t-test', miniTest);
    on('pro-t-talk', talk);
    on('pro-t-story', () => { navTo('tab-studio'); const p = $('story-prompt'); if (p) setTimeout(() => p.focus(), 200); });
    on('pro-t-mis', () => {
      if (!mis.length) { say('Hata defterin boş. Harika gidiyorsun!'); return; }
      navTo('tab-vocab'); app().start(mis);
    });
    on('pro-t-cloze', () => {
      const ok = vault().filter(c => c.example && c.example.length > 5 && c.example.toLowerCase().includes(String(c.blank || c.frontWord).toLowerCase()));
      if (ok.length < 5) { say('Cümle tamamlama için en az 5 örnek cümleli kelime gerekir. Hazır paket yükleyebilirsin.'); return; }
      navTo('tab-vocab'); app().startSentences(ok.sort(() => Math.random() - 0.5).slice(0, 20));
    });
    on('pro-cta', () => {
      if (ctaId === 'packs') return packSheet();
      const list = ctaId === 'review' ? review : vault().slice().sort(() => Math.random() - 0.5).slice(0, 10);
      navTo('tab-vocab'); app().start(list);
    });
  }

  /* ---------- İlk açılış sihirbazı ---------- */
  function onboarding() {
    const body = sheet('Hoş geldin', '');
    const x = document.querySelector('#pro-sheet [data-x]'); if (x) x.style.display = 'none';
    const st = n => '<div class="pro-steps">' + [1, 2, 3].map(i => '<i class="' + (i <= n ? 'on' : '') + '"></i>').join('') + '</div>';
    const finish = () => { LS.setItem('dil_onboarded', '1'); closeSheet(); soon(); };

    const s1 = () => {
      body.innerHTML = st(1) + '<div class="pro-big">Hedefini belirleyelim</div><p class="pro-muted" style="margin-bottom:8px">Dil, seviye ve günlük hedefin. Bunları sonra Bugün ekranından değiştirebilirsin.</p><div id="pro-ob-form"></div>';
      goalsForm($('pro-ob-form'), () => s2(), { withLang: true, saveLabel: 'Devam' });
    };
    const s2 = () => {
      const key = (LS.getItem('gemini_api_keys') || '').trim();
      body.innerHTML = st(2) + '<div class="pro-big">Yapay zeka anahtarı</div>' +
        '<p class="pro-muted" style="margin-bottom:10px">Hikaye üretimi, analiz, deneme ve konuşma için Google Gemini anahtarı gerekir (ücretsiz kotası vardır).</p>' +
        '<ol class="pro-muted" style="margin:0 0 12px 18px;line-height:1.7"><li>aistudio.google.com/app/apikey adresini aç</li><li>"Create API key" ile anahtar oluştur</li><li>Kopyala ve aşağıya yapıştır</li></ol>' +
        '<input class="pro-field" id="pro-ob-key" type="password" placeholder="Anahtarı yapıştır (isteğe bağlı)" value="' + esc(key) + '">' +
        '<p class="pro-muted">Anahtar yalnızca bu cihazda saklanır, yedek dosyasına yazılmaz. Anahtarsız da hazır paketlerle çalışabilirsin.</p>' +
        '<button class="action-btn pro-cta" id="pro-ob-next">Devam</button>';
      $('pro-ob-next').onclick = () => {
        const k = $('pro-ob-key').value.trim();
        if (k) { LS.setItem('gemini_api_keys', k); const i = $('api-key-input'); if (i) i.value = k; }
        s3();
      };
    };
    const s3 = () => {
      const lv = level() || 'A1';
      body.innerHTML = st(3) + '<div class="pro-big">İlk kelimelerin hazır</div><p class="pro-muted" style="margin-bottom:12px">' + esc(studyLang()) + ' ' + lv + ' paketini şimdi Havuz\'a ekleyelim mi? (Yaklaşık 50 kelime, örnek cümle ve çevirileriyle)</p>' +
        '<button class="action-btn pro-cta" id="pro-ob-load" style="margin-top:0">' + lv + ' paketini yükle</button>' +
        '<button class="pro-chip" id="pro-ob-skip" style="width:100%;margin-top:10px">Şimdilik atla</button>';
      $('pro-ob-load').onclick = async () => { $('pro-ob-load').disabled = true; await loadPack(lv); finish(); };
      $('pro-ob-skip').onclick = finish;
    };
    s1();
  }

  /* ---------- Stüdyo ve Ayarlar eklemeleri ---------- */
  function syncStudioLevel() { const s = $('pro-lv'); if (s) s.value = level() || 'A1-A2'; }

  function enhanceStudio() {
    const p = $('story-prompt'); if (!p || $('pro-lv')) return;
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:10px;margin-top:10px';
    row.innerHTML = '<select class="pro-field" id="pro-lv" style="margin:0;flex:1" aria-label="Seviye"><option value="A1-A2">Seviye: A1-A2</option>' + LEVELS.concat(['C1']).map(x => '<option value="' + x + '">Seviye: ' + x + '</option>').join('') + '</select>' +
      '<select class="pro-field" id="pro-len" style="margin:0;flex:1" aria-label="Uzunluk"><option value="kisa">Kısa</option><option value="orta">Orta</option><option value="uzun">Uzun</option></select>';
    p.after(row);
    const lv = $('pro-lv'), ln = $('pro-len');
    lv.value = level() || 'A1-A2'; ln.value = LS.getItem('dil_len') || 'kisa';
    lv.onchange = () => LS.setItem('dil_level', lv.value);
    ln.onchange = () => LS.setItem('dil_len', ln.value);

    const grp = document.querySelector('#tab-studio .ai-input-group');
    if (grp) {
      const det = document.createElement('details');
      det.className = 'pro-card'; det.style.marginTop = '14px';
      det.innerHTML = '<summary style="cursor:pointer;font-weight:600"><i class="fa-solid fa-paste"></i> Kendi metnini ekle</summary>' +
        '<input class="pro-field" id="pro-own-title" placeholder="Başlık" style="margin-top:12px">' +
        '<textarea class="pro-field" id="pro-own-text" rows="5" placeholder="Makale, haber, şarkı sözü veya ders metni yapıştır…"></textarea>' +
        '<button class="action-btn" id="pro-own-add" style="width:100%">Kütüphaneye ekle</button>';
      grp.after(det);
      $('pro-own-add').onclick = () => {
        const t = $('pro-own-title').value.trim() || 'Metnim', c = $('pro-own-text').value.trim();
        if (c.length < 20) { say('Metin çok kısa.'); return; }
        app().addStory(t, c); $('pro-own-title').value = ''; $('pro-own-text').value = ''; det.open = false; say('Metin kütüphaneye eklendi. Açıp Lab\'a aktarabilirsin.'); soon();
      };
    }
  }

  function enhanceSettings() {
    const st = $('tab-settings'); if (!st || $('pro-set-card')) return;
    const c = document.createElement('div'); c.className = 'stat-card'; c.id = 'pro-set-card';
    c.innerHTML = '<div style="font-weight:700;margin-bottom:10px">Hedefler ve veri</div>' +
      '<button class="action-btn" id="pro-s-goals" style="width:100%;margin-bottom:8px">Hedeflerim (seviye, günlük hedef, sınav)</button>' +
      '<button class="action-btn" id="pro-s-packs" style="width:100%;margin-bottom:8px">Hazır paketler</button>' +
      '<button class="action-btn" id="pro-s-anki" style="width:100%;margin-bottom:8px">Kelimeleri Anki için dışa aktar</button>' +
      '<button class="action-btn" id="pro-s-intro" style="width:100%;background:rgba(128,128,128,.3)">Kurulum sihirbazını yeniden aç</button>';
    st.appendChild(c);
    $('pro-s-goals').onclick = goalsSheet; $('pro-s-packs').onclick = packSheet; $('pro-s-anki').onclick = exportAnki; $('pro-s-intro').onclick = onboarding;
  }

  /* ---------- Başlat ---------- */
  document.addEventListener('DOMContentLoaded', () => {
    enhanceStudio(); enhanceSettings(); renderToday();
    document.querySelectorAll('.nav-btn').forEach(b => b.addEventListener('click', () => { if (b.dataset.target === 'tab-today') setTimeout(renderToday, 30); }));
    const exp = $('btn-export-vault'); if (exp) exp.addEventListener('click', () => setTimeout(soon, 100));
    const saveKey = $('btn-save-key'); if (saveKey) saveKey.addEventListener('click', () => setTimeout(soon, 100));

    // Yeni kullanıcı: kelimesi, anahtarı ve geçmişi yoksa sihirbazı göster. Mevcut kullanıcıyı rahatsız etme.
    if (!LS.getItem('dil_onboarded')) {
      const existing = vault().length > 0 || (LS.getItem('gemini_api_keys') || '').trim() || jget('myStories', []).length > 0;
      if (existing) LS.setItem('dil_onboarded', '1'); else setTimeout(onboarding, 400);
    }
  });
})();
