/* Bugün ekranı, Havuz, paketler, hedefler, deneme, konuşma, yazma, kurulum */
(() => {
  'use strict';
  const { $, LS, DAY, jget, jset, esc, dkey, low, shuffle, icon, LANGS, studyLang, wordHTML, article, sheet, say, nav, parseJson, needKey, cat, speak } = U;
  const app = () => window.__app;
  const LEVELS = ['A1', 'A2', 'B1', 'B2'];
  const LEVEL_INFO = { A1: 'Selamlaşma, aile, yiyecek, günlük hayat', A2: 'Alışveriş, seyahat, sağlık, planlar', B1: 'İş hayatı, fikir bildirme, haberler', B2: 'Tartışma, soyut konular, resmî dil' };
  const PACKS = { de: LEVELS, en: LEVELS, es: ['A1'], fr: ['A1'] };
  const EXAMS = { 'Almanca': ['Goethe', 'TELC', 'TestDaF', 'ÖSD'], 'İngilizce': ['IELTS', 'TOEFL', 'YDS', 'YÖKDİL', 'Cambridge'], 'İspanyolca': ['DELE', 'SIELE'], 'Fransızca': ['DELF', 'DALF', 'TCF'] };
  const level = () => LS.getItem('dil_level') || '';
  const goal = () => parseInt(LS.getItem('dil_goal') || '10', 10);
  const vault = () => (app() ? app().getLangVault() : []);
  const plain = s => String(s == null ? '' : s).replace(/<[^>]*>/g, '');

  /* ---------- Günlük sayaç ve hata defteri ---------- */
  window.__daily = ok => {
    const d = jget('dil_daily', {}), k = dkey(), e = d[k] || { n: 0, ok: 0 }, was = e.n;
    e.n++; if (ok) e.ok++; d[k] = e;
    Object.keys(d).sort().slice(0, -366).forEach(x => delete d[x]);
    jset('dil_daily', d);
    if (was < goal() && e.n >= goal()) say('Günlük hedefini tamamladın.');
  };
  const origSrs = window.__srs;
  window.__srs = (w, ok) => {
    origSrs(w, ok); window.__daily(ok);
    const m = jget('dil_mistakes', {}), k = low(w);
    if (!ok) { const x = m[k] || { w, miss: 0 }; x.miss++; x.ok = 0; x.last = Date.now(); m[k] = x; }
    else if (m[k]) { m[k].ok++; if (m[k].ok >= 2) delete m[k]; }
    jset('dil_mistakes', m);
  };
  const mistakes = () => { const m = jget('dil_mistakes', {}); return vault().filter(c => m[low(c.frontWord)]); };
  const lessonCards = () => {
    const s = jget('dil_srs', {}), now = Date.now(), v = vault();
    const due = v.filter(c => { const x = s[low(c.frontWord)]; return x && x.due <= now; }).sort((a, b) => s[low(a.frontWord)].due - s[low(b.frontWord)].due);
    const fresh = v.filter(c => !s[low(c.frontWord)]);
    const cards = due.slice(0, 12); cards.push(...fresh.slice(0, Math.max(0, Math.min(6, 14 - cards.length))));
    return { cards, due: due.length, fresh: Math.min(fresh.length, cards.length - Math.min(due.length, 12)) };
  };
  const streak = () => {
    const days = new Set(Object.entries(jget('dil_daily', {})).filter(([, v]) => v.n > 0).map(([k]) => k));
    jget('dil_study_sessions', []).forEach(x => days.add(dkey(new Date(x.id))));
    const d = new Date(); let n = 0;
    if (!days.has(dkey(d))) d.setDate(d.getDate() - 1);
    while (days.has(dkey(d))) { n++; d.setDate(d.getDate() - 1); }
    return n;
  };
  window.storyWords = () => { const m = mistakes(), l = lessonCards().cards; return [...new Set([...m, ...l].map(c => plain(c.frontWord)))].slice(0, 8); };

  /* ---------- Paketler ---------- */
  async function loadPack(lv) {
    const lang = studyLang(), tag = LANGS[lang].code + '-' + lv;
    try {
      const r = await fetch('packs/' + tag.toLowerCase() + '.json'); if (!r.ok) throw 0;
      const base = Date.now(), cards = (await r.json()).cards.map((c, i) => ({ id: base + i, lang, frontWord: c[0], backTranslation: c[1], pos: c[2], regularity: c[3], example: c[4], backExample: c[5] || '-', blank: c[6] || undefined, level: lv, pack: tag }));
      const n = app().addCards(shuffle(cards));
      say(n ? n + ' kelime havuza eklendi.' : 'Bu paketin kelimeleri zaten havuzunda.');
      return n;
    } catch (e) { say('Paket indirilemedi. Bağlantını kontrol edip tekrar dene.'); return 0; }
  }
  function packSheet() {
    const lang = studyLang(), code = LANGS[lang].code, s = sheet(lang + ' paketleri', '');
    const draw = () => {
      const v = vault();
      s.body.innerHTML = '<div class="rows">' + PACKS[code].map(lv => { const have = v.some(c => c.pack === code + '-' + lv); return '<div class="rowitem"><span class="lv">' + lv + '</span><div><b>' + lang + ' ' + lv + '</b><span>' + LEVEL_INFO[lv] + '</span></div>' + (have ? '<span class="muted small">Havuzunda</span>' : '<button class="btn primary sm" data-lv="' + lv + '">Ekle</button>') + '</div>'; }).join('') + '</div>' +
        '<h3 class="sub">Konuya göre paket</h3><p class="muted">Bir konu yaz, yapay zeka seviyene uygun kelimeleri örnek cümleleriyle hazırlasın.</p>' +
        '<input class="field" id="pk-topic" placeholder="Örn. doktorda, iş güvenliği, futbol"><div class="grid2"><select class="field" id="pk-lv" aria-label="Seviye">' + LEVELS.concat('C1').map(x => '<option' + (x === (level() || 'A1') ? ' selected' : '') + '>' + x + '</option>').join('') + '</select><select class="field" id="pk-n" aria-label="Kelime sayısı"><option value="10">10 kelime</option><option value="20" selected>20 kelime</option><option value="30">30 kelime</option></select></div><button class="btn primary wide" id="pk-go">Paketi hazırla</button>';
      s.all('[data-lv]').forEach(b => b.onclick = async () => { b.disabled = true; await loadPack(b.dataset.lv); refresh(); if (s.open()) draw(); });
      s.q('#pk-go').onclick = async () => {
        const topic = s.q('#pk-topic').value.trim(), lv = s.q('#pk-lv').value, n = s.q('#pk-n').value, b = s.q('#pk-go');
        if (!topic) { s.q('#pk-topic').focus(); return; } if (!needKey()) return;
        b.disabled = true; b.textContent = 'Hazırlanıyor';
        const have = v.slice(0, 150).map(c => plain(c.frontWord)).join(', ');
        const r = parseJson(await app().ai(null, '"' + topic + '" konusunda ' + lv + ' seviyesinde ' + n + ' adet kullanışlı ' + lang + ' kelime seç. Şunları tekrar etme: ' + have + '. SADECE JSON dizisi döndür: [{"word":"isimse artikeliyle, fiilse mastar","tr":"Türkçe karşılığı, kısa","pos":"isim/fiil/sıfat vb. Türkçe","note":"çoğul veya çekim bilgisi, kısa","ex":"' + lv + ' seviyesinde kısa örnek cümle","ex_tr":"cümlenin Türkçesi","blank":"kelimenin örnek cümlede geçen tam biçimi"}]', true));
        const list = (Array.isArray(r) ? r : []).filter(x => x && x.word && x.tr), base = Date.now();
        if (s.open()) { b.disabled = false; b.textContent = 'Paketi hazırla'; }
        if (!list.length) { say('Paket hazırlanamadı. Tekrar dene.'); return; }
        const added = app().addCards(list.map((x, i) => ({ id: base + i, lang, frontWord: x.word, backTranslation: x.tr, pos: x.pos, regularity: x.note, example: x.ex, backExample: x.ex_tr || '-', blank: x.blank, level: lv, pack: 'ai:' + topic })));
        say(added + ' kelime havuza eklendi: ' + topic); refresh(); if (s.open()) s.close();
      };
    };
    draw();
  }

  /* ---------- Hedefler ---------- */
  function goalsForm(box, onSave, o = {}) {
    const exam = jget('dil_exam', {}), chips = (n, arr, cur) => '<div class="chips" data-g="' + n + '">' + arr.map(x => '<button type="button" class="chip' + (String(x) === String(cur) ? ' on' : '') + '" data-v="' + esc(x) + '">' + esc(x) + '</button>').join('') + '</div>';
    box.innerHTML = (o.withLang ? '<span class="label">Öğrenmek istediğin dil</span>' + chips('lang', Object.keys(LANGS), studyLang()) : '') + '<span class="label">Seviyen</span>' + chips('level', LEVELS, level() || 'A1') + '<span class="label">Günde kaç soru?</span>' + chips('goal', [5, 10, 20, 30, 50], goal()) +
      '<div class="grid2"><label><span class="label">Sınav</span><select class="field" data-ex></select></label><label><span class="label">Sınav tarihi</span><input class="field" type="date" data-dt value="' + esc(exam.date || '') + '"></label></div><button class="btn primary wide" data-save>' + (o.saveLabel || 'Kaydet') + '</button>';
    const q = s => box.querySelector(s), pick = n => { const x = q('[data-g="' + n + '"] .on'); return x ? x.dataset.v : null; }, sel = q('[data-ex]');
    const fill = () => { sel.innerHTML = '<option value="">Yok</option>' + (EXAMS[pick('lang') || studyLang()] || []).concat('Diğer').map(x => '<option' + (exam.name === x ? ' selected' : '') + '>' + x + '</option>').join(''); };
    const dt = () => { q('[data-dt]').disabled = !sel.value; };
    fill(); dt(); sel.onchange = dt;
    box.querySelectorAll('.chips').forEach(g => g.onclick = e => { const b = e.target.closest('.chip'); if (!b) return; g.querySelectorAll('.chip').forEach(x => x.classList.remove('on')); b.classList.add('on'); if (g.dataset.g === 'lang') { fill(); dt(); } });
    q('[data-save]').onclick = () => {
      const lg = pick('lang'); if (lg && lg !== studyLang()) { const s = $('study-language'); s.value = lg; s.dispatchEvent(new Event('change')); }
      LS.setItem('dil_level', pick('level') || 'A1'); LS.setItem('dil_goal', pick('goal') || '10');
      if (sel.value) jset('dil_exam', { name: sel.value, date: q('[data-dt]').value || '' }); else LS.removeItem('dil_exam');
      $('pro-lv').value = level(); onSave();
    };
  }
  function goalsSheet() { const s = sheet('Hedeflerim', ''); goalsForm(s.body, () => { s.close(); say('Hedeflerin kaydedildi.'); refresh(); }); }

  /* ---------- Sorular: mini deneme ve okuduğunu anlama ---------- */
  async function quiz(title, prompt, o) {
    if (!needKey()) return;
    const s = sheet(title, '<p class="muted loading">Sorular hazırlanıyor</p>');
    const data = parseJson(await app().ai(null, prompt, true)); if (!s.open()) return;
    const qs = ((data && data.questions) || []).filter(q => q && q.q && Array.isArray(q.options) && q.options.length > 1 && Number.isInteger(q.answer) && q.options[q.answer] !== undefined);
    if (qs.length < 3) { s.body.innerHTML = '<p class="muted">Sorular hazırlanamadı.</p><button class="btn primary wide">Tekrar dene</button>'; s.q('.btn').onclick = () => { s.close(); quiz(title, prompt, o); }; return; }
    let i = 0, score = 0;
    const show = () => {
      if (i >= qs.length) {
        if (o.log) { const l = jget('dil_exam_log', []); l.push({ t: Date.now(), lv: o.lv, lang: o.lang, s: score, n: qs.length }); jset('dil_exam_log', l.slice(-30)); }
        s.body.innerHTML = '<div class="result">' + cat(score / qs.length) + '<h2>' + score + ' / ' + qs.length + '</h2><p class="muted">' + (score === qs.length ? 'Hepsi doğru. Bir üst seviyeyi deneyebilirsin.' : 'Yanlışların açıklamalarını okumak en çok burada işe yarar.') + '</p></div><div class="row2"><button class="btn ghost" data-a>Yeni sorular</button><button class="btn primary" data-b>Bitir</button></div>';
        s.q('[data-a]').onclick = () => { s.close(); quiz(title, prompt, o); }; s.q('[data-b]').onclick = () => s.close(); refresh(); return;
      }
      const q = qs[i], pass = data.passage && (o.log ? i < 3 : false);
      s.body.innerHTML = '<div class="study-bar thin"><i style="width:' + Math.round(i / qs.length * 100) + '%"></i></div>' + (pass ? '<div class="passage tl">' + esc(data.passage) + '</div>' : '') + '<p class="q tl">' + esc(q.q) + '</p><div class="opts">' + q.options.map((x, k) => '<button class="opt" data-k="' + k + '">' + esc(x) + '</button>').join('') + '</div><div data-r></div>';
      s.body.scrollTop = 0;
      s.all('.opt').forEach(b => b.onclick = () => {
        const k = +b.dataset.k, ok = k === q.answer; if (ok) score++; window.__daily(ok);
        s.all('.opt').forEach((x, j) => { x.disabled = true; if (j === q.answer) x.classList.add('ok'); else if (j === k) x.classList.add('bad'); });
        s.q('[data-r]').innerHTML = (q.explain ? '<p class="explain">' + esc(q.explain) + '</p>' : '') + '<button class="btn primary wide">' + (i === qs.length - 1 ? 'Sonucu gör' : 'Devam') + '</button>';
        const n = s.q('[data-r] .btn'); n.onclick = () => { i++; show(); }; n.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      });
    };
    show();
  }
  const QF = '"questions":[{"q":"soru","options":["a","b","c","d"],"answer":0,"explain":"Türkçe, en fazla 2 cümle açıklama"}]}. "answer" doğru seçeneğin 0-3 arası sırasıdır, doğru seçeneğin yerini sorudan soruya değiştir. Her sorunun tam olarak bir doğru cevabı olsun.';
  function miniTest() {
    const lang = studyLang(), lv = level() || 'A2', ex = jget('dil_exam', null);
    quiz('Mini deneme', lang + ' dilinde ' + lv + ' seviyesinde' + (ex && ex.name && ex.name !== 'Diğer' ? ', ' + ex.name + ' sınavı tarzında' : '') + ' özgün bir mini deneme hazırla. SADECE JSON döndür: {"passage":"90-140 kelimelik ' + lang + ' okuma metni",' + QF + ' Toplam 8 soru: ilk 3 soru metinle ilgili (' + lang + '), son 5 soru dilbilgisi ve kelime bilgisi, boşluk ___ ile. Konu tohumu: ' + Math.floor(Math.random() * 1e4), { log: true, lv, lang });
  }
  window.textQuiz = (text, lang) => quiz('Anladın mı?', 'Şu ' + lang + ' metin için okuduğunu anlama soruları hazırla: "' + text.slice(0, 6000) + '". SADECE JSON döndür: {' + QF + ' 5 soru olsun; soru ve seçenekler basit ' + lang + ' dilinde olsun.', {});

  /* ---------- Yazma alıştırması ---------- */
  function writing() {
    const lang = studyLang(), lv = level() || 'A2', topics = { A1: ['Kendini tanıt', 'Bir günün nasıl geçiyor?', 'Aileni anlat'], A2: ['Geçen hafta sonu ne yaptın?', 'Bir arkadaşını yemeğe davet et', 'Yaşadığın şehri anlat'], B1: ['Bir ürün için şikâyet e-postası yaz', 'Uzaktan çalışmanın iyi ve kötü yanları', 'Unutamadığın bir yolculuk'], B2: ['Sosyal medya gençleri nasıl etkiliyor?', 'Şehir merkezinde araba yasaklanmalı mı?', 'Bir iş başvurusu ön yazısı yaz'] }[lv];
    const s = sheet('Yazma', ''), draft = LS.getItem('dil_writing') || '';
    s.body.innerHTML = '<p class="muted">' + lang + ' birkaç cümle yaz. Yanlışların tek tek düzeltilir ve nedeni açıklanır.</p><div class="chips" data-t>' + topics.map((t, i) => '<button class="chip' + (i ? '' : ' on') + '">' + t + '</button>').join('') + '</div><textarea class="field tl" rows="7" lang="' + LANGS[lang].code + '" placeholder="Buraya yaz">' + esc(draft) + '</textarea><button class="btn primary wide">Düzelt</button><div data-r></div>';
    const ta = s.q('textarea'), b = s.q('.btn');
    ta.oninput = () => LS.setItem('dil_writing', ta.value);
    s.q('[data-t]').onclick = e => { const c = e.target.closest('.chip'); if (!c) return; s.all('[data-t] .chip').forEach(x => x.classList.remove('on')); c.classList.add('on'); };
    b.onclick = async () => {
      const t = ta.value.trim(); if (t.split(/\s+/).length < 5) { say('En az bir iki cümle yaz.'); return; } if (!needKey()) return;
      b.disabled = true; b.textContent = 'Okunuyor';
      const topic = s.q('[data-t] .on').textContent;
      const r = parseJson(await app().ai(null, 'Sen ' + lang + ' öğretmenisin. ' + lv + ' seviyesindeki öğrenci "' + topic + '" konusunda şunu yazdı: """' + t.slice(0, 4000) + '""". Dürüstçe değerlendir. SADECE JSON döndür: {"level":"metnin gerçek CEFR seviyesi","summary":"Türkçe 2 cümle: iyi yanı ve en önemli eksiği","corrected":"metnin düzeltilmiş hali, öğrencinin üslubunu koru","errors":[{"wrong":"yanlış parça","right":"doğrusu","why":"Türkçe kısa neden"}]}. Hata yoksa errors boş dizi olsun.', true));
      if (!s.open()) return; b.disabled = false; b.textContent = 'Düzelt';
      if (!r || !r.corrected) { say('Değerlendirme alınamadı. Yazın duruyor, tekrar dene.'); return; }
      window.__daily(true);
      const er = (r.errors || []).filter(e => e && e.right);
      s.q('[data-r]').innerHTML = '<h3 class="sub">Değerlendirme</h3><p>' + (r.level ? '<b>' + esc(r.level) + ' düzeyi.</b> ' : '') + esc(r.summary || '') + '</p>' + (er.length ? '<div class="errs">' + er.map(e => '<div><p class="tl"><del>' + esc(e.wrong) + '</del> <ins>' + esc(e.right) + '</ins></p><p class="muted">' + esc(e.why || '') + '</p></div>').join('') + '</div>' : '<p class="muted">Düzeltilecek hata yok.</p>') + '<h3 class="sub">Düzeltilmiş metin</h3><p class="passage tl">' + esc(r.corrected) + '</p><button class="linkbtn">Notlara ekle</button>';
      s.q('[data-r] .linkbtn').onclick = () => window.openNoteModal('**' + topic + '**\n' + r.corrected + '\n\n' + er.map(e => '- ' + e.wrong + ' yerine **' + e.right + '**: ' + (e.why || '')).join('\n'), topic);
      s.q('[data-r]').scrollIntoView({ behavior: 'smooth' });
    };
  }

  /* ---------- Konuşma pratiği ---------- */
  function talk() {
    if (!needKey()) return;
    const lang = studyLang(), L = LANGS[lang], lv = level() || 'A2', SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const sc = ['Tanışma', 'Restoranda sipariş', 'Doktor randevusu', 'Havalimanı ve otel', 'Alışveriş', 'İş görüşmesi', 'Sınav sözlüsü', 'Serbest sohbet'];
    let rec = null; const s = sheet('Konuşma pratiği', '', { onClose: () => { U.hush(); if (rec) rec.abort(); } });
    const pickScene = () => {
      s.body.innerHTML = '<p class="muted">Bir durum seç. Yapay zeka ' + lang + ' konuşur, hatalarını Türkçe düzeltir.</p><div class="rows">' + sc.map(x => '<button class="rowitem go"><div><b>' + x + '</b></div>' + icon('chevron-right') + '</button>').join('') + '</div>';
      s.all('.rowitem').forEach((b, i) => b.onclick = () => start(sc[i]));
    };
    const start = scene => {
      const hist = [];
      s.body.innerHTML = '<div class="chat tall" aria-live="polite"></div><div class="inputrow"><input class="field" lang="' + L.code + '" placeholder="' + lang + ' yaz' + (SR ? ' veya konuş' : '') + '" enterkeyhint="send">' + (SR ? '<button class="btn ghost sq" data-m aria-label="Konuş">' + icon('microphone') + '</button>' : '') + '<button class="btn primary sq" data-s aria-label="Gönder">' + icon('paper-plane') + '</button></div>';
      const chat = s.q('.chat'), inp = s.q('input'); let busy = false;
      const add = (cls, t) => { const d = document.createElement('div'); d.className = cls; d.textContent = t; chat.appendChild(d); chat.scrollTop = 1e6; return d; };
      const turn = async (text) => {
        busy = true; const w = add('msg ai wait', 'Yazıyor');
        const raw = await app().ai(null, 'Sen sabırlı bir ' + lang + ' öğretmenisin, ' + lv + ' seviyesindeki öğrenciyle "' + scene + '" durumunda rol yapıyorsun. 1) SADECE ' + lang + ' dilinde, seviyeye uygun, en fazla 2 kısa cümle yaz ve bir soruyla sürdür. 2) Yeni satıra "---" yaz. 3) Öğrencinin son cümlesinde hata varsa Türkçe çok kısa düzelt (doğrusu ve nedeni), yoksa hiçbir şey yazma. ' + (text ? 'Geçmiş:\n' + hist.slice(-10).join('\n') : 'Konuşmayı sen başlat.'), false);
        busy = false; if (!w.isConnected) return; if (!raw) { w.remove(); return; }
        const [a, n] = raw.split(/\n\s*-{3,}\s*\n?/), reply = a.replace(/-{3,}\s*$/, '').trim();
        if (n && n.trim()) chat.insertBefore(Object.assign(document.createElement('div'), { className: 'fix', textContent: n.trim() }), w);
        w.classList.remove('wait'); w.textContent = reply; w.classList.add('tl'); w.onclick = () => speak(reply, lang);
        hist.push('Öğretmen: ' + reply); chat.scrollTop = 1e6; speak(reply, lang);
      };
      const send = () => { const t = inp.value.trim(); if (!t || busy) return; inp.value = ''; add('msg me tl', t); hist.push('Öğrenci: ' + t); window.__daily(true); turn(t); };
      s.q('[data-s]').onclick = send; inp.onkeydown = e => { if (e.key === 'Enter') send(); };
      const m = s.q('[data-m]'); if (m) m.onclick = () => {
        if (rec) { rec.stop(); return; } U.hush();
        rec = new SR(); rec.lang = L.speech; m.classList.add('rec');
        rec.onend = () => { rec = null; m.classList.remove('rec'); };
        rec.onerror = e => { if (e.error !== 'aborted') say(e.error === 'not-allowed' ? 'Mikrofon izni kapalı. Tarayıcı ayarlarından aç.' : 'Ses algılanamadı. Tekrar dene.'); };
        rec.onresult = e => { inp.value = e.results[0][0].transcript; send(); };
        try { rec.start(); } catch (e) { rec = null; }
      };
      turn('');
    };
    pickScene();
  }

  /* ---------- Bugün ---------- */
  function renderToday() {
    const host = $('tab-today'); if (!app()) return;
    const v = vault(), g = goal(), d = jget('dil_daily', {}), dk = dkey(), t = d[dk] || { n: 0, ok: 0 }, L = lessonCards(), mis = mistakes(), st = streak(), lang = studyLang(), lv = level();
    const exam = jget('dil_exam', null), last = jget('dil_exam_log', []).filter(x => x.lang === lang).pop();
    const left = Math.max(0, g - t.n);
    const line = !v.length ? 'Önce birkaç kelime ekleyelim.' : t.n >= g ? 'Bugünkü hedefin tamam.' : t.n ? 'Hedefe ' + left + ' soru kaldı.' : 'Bugün ' + g + ' soru seni bekliyor.';
    const sub = !v.length ? 'Hazır paketler örnek cümleleriyle gelir.' : L.cards.length ? [L.due ? L.due + ' tekrar' : '', L.fresh ? L.fresh + ' yeni kelime' : ''].filter(Boolean).join(' ve ') + ' hazır.' : 'Tekrar edilecek kelimen kalmadı.';
    let examHtml = '';
    if (exam && exam.name) {
      const n = exam.date ? Math.round((new Date(exam.date + 'T00:00:00') - new Date(dk + 'T00:00:00')) / DAY) : null;
      examHtml = '<button class="exam" id="t-exam"><b>' + esc(exam.name === 'Diğer' ? 'Sınavın' : exam.name) + '</b><span>' + (n === null ? 'Tarih eklemek için dokun' : n > 0 ? n + ' gün kaldı' : n === 0 ? 'Bugün' : 'Tarihi geçti') + '</span>' + (last ? '<span>Son deneme ' + last.s + '/' + last.n + '</span>' : '') + '</button>';
    }
    const ws = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'], days = [];
    for (let i = 6; i >= 0; i--) { const x = new Date(); x.setDate(x.getDate() - i); days.push({ k: dkey(x), l: ws[x.getDay()] }); }
    const mx = Math.max(g, ...days.map(x => (d[x.k] || {}).n || 0));
    const row = (id, ic, ti, de, n) => '<button class="rowitem go" id="' + id + '">' + icon(ic) + '<div><b>' + ti + '</b><span>' + de + '</span></div>' + (n ? '<span class="count">' + n + '</span>' : icon('chevron-right')) + '</button>';
    host.innerHTML = '<div class="head"><div><h2>Bugün</h2></div><button class="langbtn" id="t-goals">' + esc(lang) + (lv ? ' ' + lv : '') + icon('sliders') + '</button></div>' +
      '<div class="hero">' + cat(t.n / g) + '<div class="hero-tx"><h1>' + line + '</h1><p>' + sub + '</p></div>' +
      '<button class="btn primary wide" id="t-cta">' + (!v.length ? 'Kelime paketi seç' : L.cards.length ? 'Derse başla' : 'Fazladan çalış') + '</button>' +
      '<div class="hero-foot"><span><b>' + t.n + '</b>/' + g + ' soru</span><span><b>' + st + '</b> gün seri</span><span><b>' + v.length + '</b> kelime</span></div></div>' + examHtml +
      '<h3 class="sub">Alıştırmalar</h3><div class="rows">' +
      (mis.length ? row('t-mis', 'rotate-left', 'Hata defteri', 'Yanlış yaptığın kelimeler', mis.length) : '') +
      row('t-talk', 'comments', 'Konuşma', 'Yapay zekayla karşılıklı konuş') + row('t-write', 'pen', 'Yazma', 'Yaz, düzeltmeleri gör') + row('t-test', 'file-lines', 'Mini deneme', 'Okuma ve dilbilgisi soruları') +
      row('t-story', 'book-open', 'Yeni hikaye', 'Seviyene uygun okuma metni') + row('t-packs', 'box-open', 'Kelime paketleri', 'Hazır veya konuya göre') + '</div>' +
      '<h3 class="sub">Son 7 gün</h3><div class="week" role="img" aria-label="Son yedi günde çözülen soru sayısı">' + days.map(x => { const n = (d[x.k] || {}).n || 0; return '<div class="' + (n >= g ? 'full' : n ? 'some' : '') + (x.k === dk ? ' now' : '') + '"><em>' + (n || '') + '</em><i style="height:' + Math.max(4, Math.round(n / mx * 64)) + 'px"></i><span>' + x.l + '</span></div>'; }).join('') + '</div>';
    const on = (id, fn) => { const e = $(id); if (e) e.onclick = fn; };
    on('t-goals', goalsSheet); on('t-exam', goalsSheet); on('t-packs', packSheet); on('t-test', miniTest); on('t-talk', talk); on('t-write', writing);
    on('t-story', () => { nav('tab-studio'); $('story-prompt').focus(); });
    on('t-mis', () => Study.open(shuffle(mis).slice(0, 20), { mode: 'lesson' }));
    on('t-cta', () => !v.length ? packSheet() : Study.open(L.cards.length ? L.cards : shuffle(v).slice(0, 12), { mode: 'lesson' }));
  }

  /* ---------- Havuz ---------- */
  const F = { q: '', f: 'all', max: 60 };
  const MODES = [['flashcards', 'clone', 'Kartlar'], ['mcq', 'list-ul', 'Test'], ['cloze', 'i-cursor', 'Boşluk'], ['listen', 'headphones', 'Dinle, yaz'], ['write', 'keyboard', 'Yazma'], ['article', 'tag', 'Artikel'], ['speak', 'microphone', 'Telaffuz']];
  const boxOf = (s, c) => { const x = s[low(c.frontWord)]; return x ? x.box : -1; };
  function renderPool() {
    const host = $('sub-kelimeler'), v = vault();
    if (!v.length) {
      host.innerHTML = '<div class="empty">' + icon('layer-group') + '<b>Havuzunda kelime yok</b><span>Hazır bir paketle başla ya da Lab\'da okurken kelimelere dokunup ekle.</span><button class="btn primary" id="p-packs">Paketleri gör</button><button class="linkbtn" id="p-add">Tek kelime ekle</button></div>';
      $('p-packs').onclick = packSheet; $('p-add').onclick = () => editCard(); return;
    }
    const hasArt = v.some(c => article(c.frontWord, c.lang)), scope = LS.getItem('dil_scope') || 'smart';
    host.innerHTML = '<div class="modes hscroll">' + MODES.filter(m => m[0] !== 'article' || hasArt).map(m => '<button data-m="' + m[0] + '">' + icon(m[1]) + '<span>' + m[2] + '</span></button>').join('') + '</div>' +
      '<label class="scope"><span>Hangi kelimeler?</span><select class="field" id="p-scope"><option value="smart">Bana göre 20 kelime</option><option value="random">Rastgele 20</option><option value="pick">Kendim seçeyim</option></select></label>' +
      '<div class="poolbar"><input type="search" class="field" id="p-q" placeholder="Kelimelerde ara" aria-label="Kelimelerde ara"><button class="btn ghost sq" id="p-add" aria-label="Kelime ekle">' + icon('plus') + '</button></div><div class="chips hscroll" id="p-f"></div><div id="p-list" class="words"></div>';
    $('p-scope').value = scope; $('p-scope').onchange = e => LS.setItem('dil_scope', e.target.value);
    $('p-q').value = F.q; $('p-q').oninput = e => { F.q = e.target.value; F.max = 60; list(); };
    $('p-add').onclick = () => editCard();
    host.querySelectorAll('[data-m]').forEach(b => b.onclick = () => {
      const m = b.dataset.m, sc = $('p-scope').value;
      if (sc === 'pick') return app().pick(m); if (sc === 'random') return app().pickRandom(m);
      let c = v; if (m === 'article') c = v.filter(x => article(x.frontWord, x.lang)); if (m === 'cloze') c = v.filter(x => Study.clozeOf(x));
      const s = jget('dil_srs', {}), now = Date.now(), rank = x => { const y = s[low(x.frontWord)]; return !y ? 1 : y.due <= now ? 0 : 2 + y.box; };
      Study.open(shuffle(c).sort((a, b) => rank(a) - rank(b)).slice(0, 20), { mode: m });
    });
    list();
  }
  function list() {
    const v = vault(), s = jget('dil_srs', {}), m = jget('dil_mistakes', {});
    const is = { all: () => true, fresh: c => boxOf(s, c) < 0, learn: c => { const b = boxOf(s, c); return b >= 0 && b < 4; }, known: c => boxOf(s, c) >= 4, miss: c => !!m[low(c.frontWord)] };
    $('p-f').innerHTML = [['all', 'Tümü'], ['fresh', 'Yeni'], ['learn', 'Öğreniliyor'], ['known', 'Öğrenildi'], ['miss', 'Yanlışlar']].map(x => '<button class="chip' + (F.f === x[0] ? ' on' : '') + '" data-f="' + x[0] + '">' + x[1] + ' ' + v.filter(is[x[0]]).length + '</button>').join('');
    $('p-f').querySelectorAll('button').forEach(b => b.onclick = () => { F.f = b.dataset.f; F.max = 60; list(); });
    const q = low(F.q), r = v.filter(is[F.f]).filter(c => !q || low(c.frontWord).includes(q) || low(c.backTranslation).includes(q));
    $('p-list').innerHTML = r.length ? r.slice(0, F.max).map(c => { const b = Math.max(0, boxOf(s, c)); return '<button class="word" data-id="' + esc(c.id) + '"><span class="tl">' + wordHTML(plain(c.frontWord), c.lang) + '</span><span class="tr">' + esc(plain(c.backTranslation)) + '</span><span class="dots" aria-label="Pekişme ' + b + '/5">' + [1, 2, 3, 4, 5].map(i => '<i class="' + (i <= b ? 'on' : '') + '"></i>').join('') + '</span></button>'; }).join('') + (r.length > F.max ? '<button class="linkbtn" id="p-more">' + (r.length - F.max) + ' kelime daha göster</button>' : '') : '<p class="muted center">' + (q ? 'Bu aramaya uyan kelime yok.' : 'Bu grupta kelime yok.') + '</p>';
    $('p-list').querySelectorAll('.word').forEach(b => b.onclick = () => { const c = v.find(x => String(x.id) === b.dataset.id); if (c) wordSheet(c); });
    if ($('p-more')) $('p-more').onclick = () => { F.max += 100; list(); };
  }
  function wordSheet(c) {
    const s = sheet('Kelime', ''), x = jget('dil_srs', {})[low(c.frontWord)], L = c.lang || studyLang();
    const when = !x ? 'Henüz çalışılmadı' : x.due <= Date.now() ? 'Tekrar zamanı geldi' : 'Sonraki tekrar: ' + new Date(x.due).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' });
    s.body.innerHTML = '<div class="word-head"><button class="listen" aria-label="Dinle">' + icon('volume-high') + '</button><div><div class="word-big tl">' + wordHTML(plain(c.frontWord), L) + '</div><div class="muted">' + esc(c.pos || '') + '</div></div></div><p class="word-tr">' + esc(plain(c.backTranslation)) + '</p>' +
      (c.regularity ? '<div class="rich word-det">' + app().md(c.regularity) + '</div>' : '') + (c.example ? '<button class="exbox" data-ex><span class="tl">' + esc(plain(c.example)) + '</span>' + (c.backExample && c.backExample !== '-' ? '<span class="muted">' + esc(plain(c.backExample)) + '</span>' : '') + '</button>' : '') + '<p class="muted small">' + when + '</p>' +
      '<div class="row2"><button class="btn ghost" data-ai>Asistana sor</button><button class="btn primary" data-st>Bu kelimeyi çalış</button></div><div class="row2"><button class="linkbtn" data-ed>Düzenle</button><button class="linkbtn danger" data-del>Sil</button></div>';
    s.q('.listen').onclick = () => speak(plain(c.frontWord), L); if (s.q('[data-ex]')) s.q('[data-ex]').onclick = () => speak(plain(c.example), L);
    s.q('[data-ai]').onclick = () => { if (needKey()) Study.askAbout(c); };
    s.q('[data-st]').onclick = () => { s.close(); Study.open([c], { mode: 'flashcards' }); };
    s.q('[data-ed]').onclick = () => { s.close(); editCard(c); };
    s.q('[data-del]').onclick = async () => { if (await U.ask('“' + plain(c.frontWord) + '” havuzundan silinecek.', { title: 'Kelimeyi sil?', yes: 'Sil', danger: true })) { s.close(); app().removeCards([c.id]); refresh(); } };
  }
  function editCard(c) {
    const lang = (c && c.lang) || studyLang(), s = sheet(c ? 'Kelimeyi düzenle' : 'Kelime ekle', ''), f = [['frontWord', lang + ' kelime' + (Object.keys(LANGS[lang].arts).length ? ' (isimse artikeliyle)' : '')], ['backTranslation', 'Anlamı'], ['pos', 'Türü'], ['regularity', 'Dilbilgisi notu'], ['example', 'Örnek cümle'], ['backExample', 'Örneğin çevirisi']];
    s.body.innerHTML = f.map((x, i) => '<label><span class="label">' + x[1] + '</span><input class="field" data-k="' + x[0] + '" value="' + esc(c ? plain(c[x[0]] === '-' ? '' : c[x[0]]) : '') + '"></label>' + (i === 0 && !c ? '<button class="linkbtn" data-fill>Kalanını yapay zeka doldursun</button>' : '')).join('') + '<button class="btn primary wide" data-ok>' + (c ? 'Kaydet' : 'Havuza ekle') + '</button>';
    const val = k => s.q('[data-k="' + k + '"]');
    if (!c) s.q('[data-fill]').onclick = async e => {
      const w = val('frontWord').value.trim(), b = e.currentTarget; if (!w) { val('frontWord').focus(); return; } if (!needKey()) return;
      b.disabled = true; b.textContent = 'Dolduruluyor';
      const r = parseJson(await app().ai(null, '"' + w + '" ' + lang + ' kelimesi için SADECE JSON nesnesi döndür: {"frontWord":"yazımı düzeltilmiş, isimse artikeliyle","backTranslation":"Türkçe, kısa","pos":"Türkçe kelime türü","regularity":"çoğul veya çekim bilgisi, kısa","example":"kısa örnek cümle","backExample":"cümlenin Türkçesi"}', true));
      if (!s.open()) return; b.disabled = false; b.textContent = 'Kalanını yapay zeka doldursun';
      if (r) f.forEach(x => { if (r[x[0]]) val(x[0]).value = r[x[0]]; });
    };
    s.q('[data-ok]').onclick = () => {
      const o = {}; f.forEach(x => { o[x[0]] = val(x[0]).value.trim(); });
      if (!o.frontWord || !o.backTranslation) { say('Kelimeyi ve anlamını yaz.'); return; }
      if (!o.backExample) o.backExample = '-';
      if (c) {
        // Kelime metni değişse de ilerlemesi korunur
        const s1 = jget('dil_srs', {}), a = low(c.frontWord), b = low(o.frontWord); if (a !== b && s1[a]) { s1[b] = s1[a]; delete s1[a]; jset('dil_srs', s1); }
        if (o.example !== plain(c.example) || a !== b) o.blank = undefined;
        ['regularity', 'example'].forEach(k => { if (o[k] === plain(c[k])) delete o[k]; });
        app().updateCard(c.id, o);
      } else if (!app().addCards([{ id: Date.now(), lang, ...o }])) { say('Bu kelime zaten havuzunda.'); return; }
      s.close(); refresh(); say(c ? 'Kelime güncellendi.' : 'Kelime havuza eklendi.');
    };
  }

  /* ---------- Anki ---------- */
  function exportAnki() {
    const v = vault(); if (!v.length) { say('Havuzunda kelime yok.'); return; }
    const cl = s => plain(s).replace(/[\t\r\n]+/g, ' ').trim();
    const rows = v.map(c => [cl(c.frontWord), [cl(c.backTranslation), cl(c.example), c.backExample !== '-' ? cl(c.backExample) : ''].filter(Boolean).join('<br>')].join('\t'));
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['#separator:tab\n#html:true\n' + rows.join('\n')], { type: 'text/plain;charset=utf-8' })); a.download = 'anki_' + LANGS[studyLang()].code + '.txt'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000); say('Dosya indirildi. Anki\'de Dosya > İçe aktar ile aç.');
  }

  /* ---------- İlk kurulum ---------- */
  function onboarding() {
    const s = sheet('Hoş geldin', '', { locked: true, onClose: () => { LS.setItem('dil_onboarded', '1'); refresh(); } });
    const step = (n, html) => { s.body.innerHTML = '<div class="study-bar thin"><i style="width:' + n * 33.4 + '%"></i></div>' + html; s.body.scrollTop = 0; };
    step(1, '<div data-f></div>'); goalsForm(s.q('[data-f]'), two, { withLang: true, saveLabel: 'Devam' });
    function two() {
      const lang = studyLang(), lv = PACKS[LANGS[lang].code].includes(level()) ? level() : 'A1';
      step(2, '<div class="result">' + cat(.6) + '<h2>İlk kelimelerin hazır</h2><p class="muted">' + lang + ' ' + lv + ' paketi temel kelimeleri örnek cümleleriyle içerir. Anahtar gerekmez, hemen çalışabilirsin.</p></div><button class="btn primary wide" data-y>Paketi ekle</button><button class="linkbtn" data-n>Şimdilik geç</button>');
      s.q('[data-y]').onclick = async e => { e.currentTarget.disabled = true; await loadPack(lv); three(); }; s.q('[data-n]').onclick = three;
    }
    function three() {
      step(3, '<h2>Yapay zekayı bağla</h2><p class="muted">Hikaye, konuşma ve yazma düzeltmesi Google Gemini ile çalışır. Ücretsiz kotası vardır. İstersen sonra da ekleyebilirsin.</p><ol class="steps"><li><a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noopener">Google AI Studio</a> sayfasını aç</li><li>“Create API key” ile anahtar oluştur ve kopyala</li><li>Buraya yapıştır</li></ol><input class="field" type="password" autocomplete="off" placeholder="API anahtarı" value="' + esc(LS.getItem('gemini_api_keys') || '') + '"><p class="muted small">Anahtar yalnızca bu cihazda durur, yedeğe yazılmaz.</p><button class="btn primary wide" data-y>Başla</button><button class="linkbtn" data-file>Anahtarları txt dosyasından yükle</button>');
      s.q('[data-file]').onclick = () => U.keyFile(() => s.close());
      s.q('[data-y]').onclick = () => { const k = s.q('input').value.trim(); if (k) app().setKeys(k); s.close(); };
    }
  }

  const refresh = () => { renderToday(); renderPool(); };
  window.renderToday = renderToday; window.renderPool = renderPool;

  /* ---------- Başlat ---------- */
  document.addEventListener('DOMContentLoaded', () => {
    // Stüdyo
    const lv = $('pro-lv'), ln = $('pro-len');
    lv.innerHTML = '<option value="A1-A2">A1-A2</option>' + LEVELS.concat('C1').map(x => '<option>' + x + '</option>').join('');
    lv.value = level() || 'A1-A2'; ln.value = LS.getItem('dil_len') || 'kisa';
    // Hikaye seviyesi ayrı saklanır; genel seviyeni değiştirmez
    lv.onchange = () => LS.setItem('dil_story_level', lv.value); if (LS.getItem('dil_story_level')) lv.value = LS.getItem('dil_story_level');
    ln.onchange = () => LS.setItem('dil_len', ln.value);
    const ideas = ['Kafede bir tanışma', 'Kayıp bavul', 'Yeni işte ilk gün', 'Gizemli komşu', 'Hafta sonu pazarı', 'Uzayda bir gün', 'Konuşan kedi', 'Yanlış tren'];
    $('story-ideas').innerHTML = shuffle(ideas).slice(0, 5).map(x => '<button class="chip">' + x + '</button>').join('');
    $('story-ideas').onclick = e => { const b = e.target.closest('.chip'); if (b) $('story-prompt').value = b.textContent; };
    $('story-prompt').onkeydown = e => { if (e.key === 'Enter') $('btn-generate-story').click(); };
    $('pro-own-add').onclick = () => {
      const t = $('pro-own-title').value.trim() || 'Metnim', c = $('pro-own-text').value.trim(); if (c.length < 20) { say('Metin çok kısa.'); return; }
      app().addStory(t, c); $('pro-own-title').value = $('pro-own-text').value = ''; $('pro-own-add').closest('details').open = false; say('Metin kütüphanene eklendi.');
    };
    // Ayarlar
    $('pro-s-goals').onclick = goalsSheet; $('pro-s-packs').onclick = packSheet; $('pro-s-anki').onclick = exportAnki; $('pro-s-intro').onclick = onboarding;
    $('model-select').value = LS.getItem('dil_model') || ''; $('model-select').onchange = e => LS.setItem('dil_model', e.target.value);
    $('btn-key-file').onclick = () => U.keyFile();
    $('btn-key-clear').onclick = async () => { if (await U.ask('Bu cihazda kayıtlı bütün API anahtarları silinecek.', { title: 'Anahtarları sil?', yes: 'Sil', danger: true })) { app().setKeys(''); say('Anahtarlar silindi.'); } };
    $('btn-test-key').onclick = async e => {
      const b = e.currentTarget, typed = $('api-key-input').value.trim(); if (!typed) { say('Önce anahtar yapıştır ya da txt dosyası yükle.'); return; }
      app().setKeys(typed); const keys = U.storedKeys();
      const s = sheet('Anahtar denetimi', '<div class="rows">' + keys.map(k => '<div class="rowitem"><div><b>' + (U.isGroq(k) ? 'Groq' : 'Gemini') + '</b><span>Son dört hanesi ' + esc(k.slice(-4)) + '</span></div><span class="muted small" data-st>Bekliyor</span></div>').join('') + '</div>');
      const st = s.all('[data-st]'); b.disabled = true;
      for (let n = 0; n < keys.length && s.open(); n++) { st[n].textContent = 'Deneniyor'; st[n].textContent = { ok: 'Çalışıyor', quota: 'Kotası dolu', key: 'Geçersiz', net: 'Bağlanamadı' }[await app().testKey(keys[n])] || 'Yanıt vermedi'; }
      b.disabled = false;
    };
    ['drawer-chat-input', 'btn-drawer-send'].reduce((i, b) => { $(i).addEventListener('keydown', e => { if (e.key === 'Enter') $(b).click(); }); });
    refresh();
    document.querySelectorAll('.nav-btn').forEach(b => b.addEventListener('click', () => { if (b.dataset.target === 'tab-today') renderToday(); if (b.dataset.target === 'tab-vocab') renderPool(); }));
    document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('study')) renderToday(); });
    if (!LS.getItem('dil_onboarded')) {
      if (app().getVault().length || (LS.getItem('gemini_api_keys') || '').trim() || jget('myStories', []).length) LS.setItem('dil_onboarded', '1'); else setTimeout(onboarding, 300);
    }
  });
})();
