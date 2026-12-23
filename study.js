/* Tam ekran çalışma modu.
   Study.open(kartlar, { mode }) — modlar:
   lesson (akıllı ders), flashcards (kartlar + yazılı sınav), mcq, write, cloze, listen, article, speak */
window.Study = (() => {
  'use strict';
  const { $, esc, low, shuffle, icon, LANGS, wordHTML, article, jget, sheet, ask, say, speak, hush, layer, cat } = U;
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const NAMES = { lesson: 'Akıllı ders', flashcards: 'Kartlar', mcq: 'Test', write: 'Yazma', cloze: 'Cümle tamamlama', listen: 'Dinle ve yaz', article: 'Artikel', speak: 'Telaffuz' };

  const langOf = c => c.lang || U.studyLang();
  const plain = s => String(s == null ? '' : s).replace(/<[^>]*>/g, '');
  const rx = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  /* Örnek cümlede gizlenecek parça: tam sözcük olarak ilk geçtiği yer */
  function clozeOf(c) {
    if (!c.example) return null;
    const a = article(c.frontWord, langOf(c)), tries = [c.blank, c.frontWord, a && a.rest].filter(Boolean);
    for (const t of tries) {
      const m = plain(c.example).match(new RegExp('(?<![\\p{L}\\p{N}])' + rx(t) + '(?![\\p{L}\\p{N}])', 'iu'));
      if (m) return { before: plain(c.example).slice(0, m.index), hit: m[0], after: plain(c.example).slice(m.index + m[0].length) };
    }
    return null;
  }

  /* ---- Cevap denetimi ---- */
  const base = s => low(s).replace(/[.,!?;:"“”„’'()¿¡]/g, '').replace(/\s+/g, ' ').trim();
  const fold = s => base(s).replace(/ß/g, 'ss').replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/œ/g, 'oe').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const bare = s => base(s).replace(/ß/g, 'ss').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  function dist(a, b) {
    let p = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) { const c = [i]; for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; }
    return p[b.length];
  }
  function judge(input, answer, lang) {
    const x = base(input), y = base(answer);
    if (x === y || fold(x) === fold(y)) return { ok: true };
    if (bare(x) === bare(y)) return { ok: true, note: 'Harflere dikkat: ' + answer };
    const ay = article(answer, lang);
    if (ay) {
      const ax = article(input, lang), rest = ax ? ax.rest : input;
      if (fold(rest) === fold(ay.rest)) return { ok: false, note: ax ? 'Kelime doğru, artikel yanlış.' : 'Kelime doğru, artikeli eksik.' };
      if (ax && ax.art !== ay.art) return { ok: false };
    }
    if (y.length >= 6 && dist(fold(x), fold(y)) === 1) return { ok: true, note: 'Küçük bir yazım hatası. Doğrusu: ' + answer };
    return { ok: false };
  }

  /* ---- Durum ---- */
  let S = null;

  const pool = c => window.__app.getVault().filter(v => langOf(v) === langOf(c));
  const canMcq = c => new Set(pool(c).map(v => low(v.backTranslation))).size >= 4;
  const box = c => { const x = jget('dil_srs', {})[low(c.frontWord)]; return x ? x.box : -1; };

  function plan(cards, mode) {
    const it = (card, type) => ({ card, type });
    const typed = { write: () => 'write', listen: () => 'listen', mcq: c => canMcq(c) ? 'mcq' : 'write', cloze: c => clozeOf(c) ? 'cloze' : null, article: c => article(c.frontWord, langOf(c)) ? 'article' : null, speak: () => 'speak' };
    if (mode === 'flashcards') return [...cards.map(c => it(c, 'card')), ...shuffle(cards).map(c => it(c, 'write'))];
    if (typed[mode]) return cards.map(c => it(c, typed[mode](c))).filter(x => x.type);
    const out = [];
    for (let i = 0; i < cards.length; i += 4) {
      const part = cards.slice(i, i + 4);
      part.filter(c => box(c) < 0).forEach(c => out.push(it(c, 'card')));
      shuffle(part).forEach(c => {
        const b = box(c), cz = clozeOf(c);
        let t = b <= 0 ? 'mcq' : b === 1 ? (cz ? 'cloze' : 'mcq') : b === 2 ? 'listen' : 'write';
        if (t === 'mcq' && !canMcq(c)) t = 'write';
        out.push(it(c, t));
      });
    }
    return out;
  }

  async function open(cards, o = {}) {
    const mode = o.mode === 'sentence-quiz' ? 'cloze' : (o.mode || 'lesson');
    cards = (cards || []).filter(c => c && c.frontWord);
    if (mode === 'speak' && !SR) { say('Bu tarayıcı konuşma tanımayı desteklemiyor. Chrome ile deneyebilirsin.'); return; }
    const items = plan(cards, mode);
    if (!items.length) { say(mode === 'article' ? 'Artikelli isim yok. Önce isim içeren bir paket yükle.' : mode === 'cloze' ? 'Örnek cümlesi olan kelime yok. Hazır paket yükleyebilirsin.' : 'Çalışılacak kelime yok.'); return; }
    if (S) S.exit();
    S = { mode, cards, items, i: 0, seen: new Map(), state: 'ask' };
    const el = document.createElement('div');
    el.id = 'study'; el.className = 'study';
    el.innerHTML = '<header class="study-top"><button class="icon-btn" id="st-x" aria-label="Çalışmayı kapat">' + icon('xmark') + '</button><div class="study-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100"><i></i></div><button class="icon-btn" id="st-ai" aria-label="Kart asistanına sor">' + icon('comment-dots') + '</button></header><main class="study-main" id="st-main"></main><footer class="study-foot" id="st-foot"></footer>';
    const tw = $('toast-wrap'); if (tw) tw.innerHTML = '';
    document.body.appendChild(el); document.body.classList.add('locked');
    const me = S;
    me.el = el;
    me.exit = layer(() => { hush(); if (me.rec) try { me.rec.abort(); } catch (e) {} el.remove(); document.body.classList.remove('locked'); if (S === me) S = null; if (window.renderPool) window.renderPool(); if (window.renderToday) window.renderToday(); });
    $('st-x').onclick = async () => {
      if (me.done || !me.seen.size) return me.exit();
      if (await ask('Şimdiye kadarki cevapların kaydedildi. Kalan sorular atlanacak.', { title: 'Çalışmayı bitir?', yes: 'Bitir' })) me.exit();
    };
    $('st-ai').onclick = assistant;
    let sx = 0, sy = 0;
    const main = $('st-main');
    main.addEventListener('touchstart', e => { sx = e.changedTouches[0].clientX; sy = e.changedTouches[0].clientY; }, { passive: true });
    main.addEventListener('touchend', e => {
      const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
      if (!S || !S.items[S.i] || S.items[S.i].type !== 'card' || Math.abs(dx) < 60 || Math.abs(dy) > 50) return;
      if (dx < 0) next(); else prev();
    }, { passive: true });
    render();
  }

  const cur = () => S.items[S.i];
  function bar() { const p = Math.round(S.i / S.items.length * 100), b = S.el.querySelector('.study-bar'); b.firstChild.style.width = p + '%'; b.setAttribute('aria-valuenow', p); }
  function next() { if (!S) return; hush(); S.i++; S.state = 'ask'; render(); }
  function prev() { if (S.i > 0 && S.items[S.i - 1].type === 'card') { S.i--; render(); } }

  const listenBtn = (cls) => '<button class="listen ' + (cls || '') + '" data-say aria-label="Dinle">' + icon('volume-high') + '</button>';
  const wireSay = (text, lang) => S.el.querySelectorAll('[data-say]').forEach(b => b.onclick = e => { e.stopPropagation(); speak(text, lang); });
  const instr = t => '<p class="instr">' + t + '</p>';

  function render() {
    if (S.i >= S.items.length) return result();
    bar();
    const it = cur(), c = it.card, L = langOf(c), main = $('st-main'), foot = $('st-foot');
    main.scrollTop = 0; foot.className = 'study-foot';
    ({ card: rCard, mcq: rMcq, write: rWrite, listen: rWrite, cloze: rWrite, article: rArticle, speak: rSpeak })[it.type](it, c, L, main, foot);
  }

  function rCard(it, c, L, main, foot) {
    const isNew = S.mode === 'lesson', last = !S.items[S.i + 1] || S.items[S.i + 1].type !== 'card';
    main.innerHTML = instr(isNew ? 'Yeni kelime' : 'Anlamını hatırla, sonra karta dokun') +
      '<div class="flash' + (isNew ? ' flipped' : '') + '" tabindex="0" role="button" aria-label="Kartı çevir">' + listenBtn() +
      '<div class="flash-word">' + wordHTML(c.frontWord, L) + '</div><div class="flash-pos">' + esc(c.pos || '') + '</div>' +
      (c.example ? '<p class="flash-ex">' + esc(plain(c.example)) + '</p>' : '') +
      '<div class="flash-back"><div class="flash-tr">' + esc(plain(c.backTranslation)) + '</div>' + (c.backExample && c.backExample !== '-' ? '<p class="flash-extr">' + esc(plain(c.backExample)) + '</p>' : '') +
      (c.regularity ? '<div class="flash-det rich">' + window.__app.md(c.regularity) + '</div>' : '') + '</div><div class="flash-hint">Çeviriyi görmek için dokun</div></div>';
    const f = main.querySelector('.flash');
    f.onclick = e => { if (!e.target.closest('.flash-det')) f.classList.toggle('flipped'); };
    f.onkeydown = e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); f.classList.toggle('flipped'); } };
    const canPrev = S.i > 0 && S.items[S.i - 1].type === 'card';
    foot.innerHTML = '<div class="rowbtn">' + (canPrev ? '<button class="btn ghost" id="st-prev" aria-label="Önceki kart">' + icon('arrow-left') + '</button>' : '') + '<button class="btn primary grow" id="st-next">' + (last ? (isNew ? 'Alıştırmaya geç' : 'Sınava geç') : 'Sonraki kart') + '</button></div>';
    if (canPrev) $('st-prev').onclick = prev;
    $('st-next').onclick = next;
    wireSay(plain(c.frontWord), L); if (isNew) speak(plain(c.frontWord), L);
  }

  function rMcq(it, c, L, main, foot) {
    if (it.rev === undefined) it.rev = Math.random() < 0.4;
    const show = x => it.rev ? x.frontWord : plain(x.backTranslation), key = low(show(c)), used = new Set([key]), opts = [c];
    const others = shuffle(pool(c)).sort((a, b) => (b.pos === c.pos) - (a.pos === c.pos));
    for (const v of others) { if (opts.length >= 4) break; const k = low(show(v)); if (!used.has(k) && low(v.frontWord) !== low(c.frontWord) && low(v.backTranslation) !== low(c.backTranslation)) { used.add(k); opts.push(v); } }
    main.innerHTML = instr(it.rev ? 'Karşılığını seç' : 'Anlamını seç') + '<div class="ask">' + (it.rev ? '<div class="ask-tr">' + esc(plain(c.backTranslation)) + '</div>' : listenBtn() + '<div class="ask-word">' + wordHTML(c.frontWord, L) + '</div>') + '</div><div class="opts">' +
      shuffle(opts).map(o => '<button class="opt' + (it.rev ? ' tl' : '') + '" data-ok="' + (o === c ? 1 : 0) + '">' + (it.rev ? wordHTML(o.frontWord, L) : esc(show(o))) + '</button>').join('') + '</div>';
    foot.innerHTML = '';
    if (!it.rev) { wireSay(plain(c.frontWord), L); speak(plain(c.frontWord), L); }
    choose(main, () => plain(c.frontWord));
  }

  function choose(main, sound) {
    main.querySelectorAll('.opt').forEach(b => b.onclick = () => {
      if (S.state !== 'ask') return;
      const ok = b.dataset.ok === '1';
      main.querySelectorAll('.opt').forEach(x => { x.disabled = true; if (x.dataset.ok === '1') x.classList.add('ok'); else if (x === b) x.classList.add('bad'); });
      settle(ok, '', b.textContent, sound());
    });
  }

  function rArticle(it, c, L, main, foot) {
    const a = article(c.frontWord, L), arts = LANGS[L].arts;
    main.innerHTML = instr('Doğru artikeli seç') + '<div class="ask"><div class="ask-word">' + esc(a.rest) + '</div><div class="ask-sub">' + esc(plain(c.backTranslation)) + '</div></div><div class="opts arts">' +
      Object.keys(arts).map(k => '<button class="opt tl art-' + arts[k] + '" data-ok="' + (k === a.art ? 1 : 0) + '">' + k + '</button>').join('') + '</div>';
    foot.innerHTML = ''; choose(main, () => plain(c.frontWord));
  }

  function rWrite(it, c, L, main, foot) {
    const cz = it.type === 'cloze' ? clozeOf(c) : null, keys = (LANGS[L] || {}).keys || '';
    const answer = cz ? cz.hit : plain(c.frontWord);
    const head = it.type === 'cloze' ? instr('Boşluğu doldur') + '<div class="ask"><p class="ask-sent">' + esc(cz.before) + '<span class="gap"></span>' + esc(cz.after) + '</p><div class="ask-sub">' + esc(plain(c.backExample && c.backExample !== '-' ? c.backExample : c.backTranslation)) + '</div><div class="ask-hint">İpucu: ' + esc(plain(c.backTranslation)) + '</div></div>'
      : it.type === 'listen' ? instr('Dinle ve duyduğunu yaz') + '<div class="ask">' + listenBtn('big') + '<button class="linkbtn" id="st-slow">Yavaş dinle</button></div>'
      : instr((LANGS[L].arts && article(c.frontWord, L) ? 'Artikeliyle birlikte yaz' : L + ' karşılığını yaz')) + '<div class="ask"><div class="ask-tr">' + esc(plain(c.backTranslation)) + '</div><div class="ask-sub">' + esc(c.pos || '') + '</div></div>';
    main.innerHTML = head + '<input class="answer" id="st-in" lang="' + LANGS[L].code + '" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done" placeholder="Cevabın" aria-label="Cevabın">' +
      (keys ? '<div class="keys">' + [...keys].map(k => '<button type="button" data-k="' + k + '">' + k + '</button>').join('') + '</div>' : '');
    foot.innerHTML = '<div class="rowbtn"><button class="btn ghost" id="st-skip">Bilmiyorum</button><button class="btn primary grow" id="st-check">Kontrol et</button></div>';
    const inp = $('st-in');
    main.querySelectorAll('[data-k]').forEach(b => { b.onpointerdown = e => e.preventDefault(); b.onclick = () => { const s = inp.selectionStart, e = inp.selectionEnd; inp.setRangeText(b.dataset.k, s, e, 'end'); inp.focus(); }; });
    const go = skip => {
      if (S.state !== 'ask' || (!skip && !inp.value.trim())) return;
      const r = skip ? { ok: false } : judge(inp.value, answer, L);
      inp.disabled = true; inp.classList.add(r.ok ? 'ok' : 'bad');
      const g = main.querySelector('.gap'); if (g) { g.textContent = cz.hit; g.classList.add('filled'); }
      settle(r.ok, r.note, skip ? '' : inp.value.trim(), cz ? plain(c.example) : answer, answer);
    };
    inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); go(false); } };
    $('st-check').onclick = () => go(false); $('st-skip').onclick = () => go(true);
    if (it.type === 'listen') { wireSay(plain(c.frontWord), L); $('st-slow').onclick = () => speak(plain(c.frontWord), L, { rate: 0.55 }); speak(plain(c.frontWord), L); }
    setTimeout(() => inp.isConnected && inp.focus({ preventScroll: true }), 60);
  }

  function rSpeak(it, c, L, main, foot) {
    const text = plain(c.example && c.example.length > 3 ? c.example : c.frontWord), words = text.split(/\s+/);
    main.innerHTML = instr('Dinle, sonra yüksek sesle oku') + '<div class="ask">' + listenBtn() + '<p class="ask-sent" id="st-words">' + words.map(w => '<span>' + esc(w) + '</span>').join(' ') + '</p><div class="ask-sub">' + esc(plain(c.example && c.backExample !== '-' ? c.backExample : c.backTranslation)) + '</div></div><div class="heard" id="st-heard" aria-live="polite"></div>';
    foot.innerHTML = '<div class="rowbtn"><button class="btn ghost" id="st-skip">Geç</button><button class="btn primary grow" id="st-mic">' + icon('microphone') + ' Konuş</button></div>';
    wireSay(text, L); speak(text, L);
    $('st-skip').onclick = next;
    const mic = $('st-mic');
    mic.onclick = () => {
      if (S.rec) { S.rec.stop(); return; }
      hush();
      const rec = new SR(); S.rec = rec; rec.lang = LANGS[L].speech; rec.maxAlternatives = 3;
      mic.classList.add('rec'); mic.innerHTML = icon('stop') + ' Dinliyorum';
      rec.onend = () => { if (S) S.rec = null; if (mic.isConnected) { mic.classList.remove('rec'); mic.innerHTML = icon('microphone') + ' Tekrar dene'; } };
      rec.onerror = e => { if (e.error !== 'aborted') say(e.error === 'not-allowed' ? 'Mikrofon izni kapalı. Tarayıcı ayarlarından aç.' : 'Ses algılanamadı. Tekrar dene.'); };
      rec.onresult = e => {
        if (!main.isConnected || !$('st-words')) return;
        let best = null;
        for (const alt of e.results[0]) {
          const said = alt.transcript.split(/\s+/).map(fold), hit = words.map(w => { const f = fold(w), k = said.findIndex(s => s === f || (f.length > 4 && dist(s, f) <= 1)); if (k < 0) return false; said.splice(k, 1); return true; });
          const n = hit.filter(Boolean).length; if (!best || n > best.n) best = { n, hit, t: alt.transcript };
        }
        [...$('st-words').children].forEach((s, i) => { s.className = best.hit[i] ? 'said' : 'missed'; });
        const pct = Math.round(best.n / words.length * 100);
        $('st-heard').innerHTML = '<b>%' + pct + ' anlaşıldı</b><span>Duyulan: ' + esc(best.t) + '</span>';
        if (!it.counted) { it.counted = true; S.seen.set(it.card, { ok: pct >= 70, said: best.t }); if (window.__daily) window.__daily(pct >= 70); }
        const sk = $('st-skip'); if (sk) { sk.textContent = 'Devam'; sk.className = 'btn primary'; mic.className = 'btn ghost grow'; }
      };
      try { rec.start(); } catch (e) { S.rec = null; }
    };
  }

  /* ---- Cevap sonrası ---- */
  function settle(ok, note, given, sound, answer) {
    S.state = 'done';
    const it = cur(), c = it.card, L = langOf(c), foot = $('st-foot');
    if (!it.retry) { S.seen.set(c, { ok, said: given }); if (window.__srs) window.__srs(c.frontWord, ok); }
    if (!ok && (it.tries || 0) < 2) S.items.push({ card: c, type: it.type, retry: true, tries: (it.tries || 0) + 1 });
    bar();
    foot.className = 'study-foot ' + (ok ? 'good' : 'wrong');
    foot.innerHTML = '<div class="verdict"><b>' + icon(ok ? 'circle-check' : 'circle-xmark') + ' ' + (ok ? 'Doğru' : 'Yanlış') + '</b>' +
      (note ? '<p>' + esc(note) + '</p>' : '') + (!ok ? '<p class="right">' + (answer && answer !== plain(c.frontWord) ? esc(answer) : wordHTML(plain(c.frontWord), L)) + ' <span>' + esc(plain(c.backTranslation)) + '</span></p>' : '') +
      (!ok && it.type !== 'cloze' && c.example ? '<p class="vex">' + esc(plain(c.example)) + '</p>' : '') + '</div><button class="btn ' + (ok ? 'good' : 'bad') + ' wide" id="st-go">Devam</button>';
    speak(sound, L);
    const b = $('st-go'); b.onclick = next; setTimeout(() => b.isConnected && b.focus({ preventScroll: true }), 30);
    if (ok && navigator.vibrate) try { navigator.vibrate(15); } catch (e) {}
  }

  function result() {
    S.i = S.items.length; bar(); S.done = true;
    const all = [...S.seen.entries()], good = all.filter(([, r]) => r.ok).length, bad = all.filter(([, r]) => !r.ok).map(([c]) => c);
    const pct = all.length ? Math.round(good / all.length * 100) : 0;
    if (all.length) window.__app.saveSession(S.cards);
    $('st-ai').style.visibility = 'hidden';
    $('st-main').innerHTML = '<div class="result">' + cat(all.length ? Math.max(.15, pct / 100) : .1) + '<h2>' + (pct >= 90 ? 'Harika iş' : pct >= 60 ? 'İyi gidiyorsun' : 'Bir tur daha iyi gelir') + '</h2><p class="muted">' + all.length + ' kelimeden ' + good + ' tanesini ilk denemede bildin.</p></div>' +
      (all.length ? '<div class="reslist">' + all.sort((a, b) => a[1].ok - b[1].ok).map(([c, r]) => '<div class="resrow ' + (r.ok ? 'ok' : 'bad') + '">' + icon(r.ok ? 'check' : 'xmark') + '<span class="tl">' + wordHTML(plain(c.frontWord), langOf(c)) + '</span><span class="muted">' + esc(plain(c.backTranslation)) + '</span></div>').join('') + '</div>' : '');
    const f = $('st-foot'); f.className = 'study-foot';
    const mode = S.mode === 'flashcards' ? 'write' : S.mode;
    f.innerHTML = '<div class="rowbtn">' + (bad.length ? '<button class="btn ghost grow" id="st-again">Yanlışları tekrarla</button>' : '') + '<button class="btn primary grow" id="st-end">Bitir</button></div>';
    $('st-end').onclick = () => S.exit();
    if (bad.length) $('st-again').onclick = () => open(bad, { mode });
  }

  /* ---- Kart asistanı ---- */
  function assistant() {
    const it = S && cur(); if (!it) return;
    if (!U.needKey()) return;
    askAbout(it.card, S.state === 'ask' && it.type !== 'card');
  }
  function askAbout(c, hide) {
    const word = plain(c.frontWord);
    const s = sheet(hide ? 'Kart asistanı' : word, '<div class="chat" aria-live="polite"></div><div class="chips quick">' + (hide ? ['İpucu ver'] : ['Örnek cümleler ver', 'Eş ve zıt anlamlıları', 'Nasıl aklımda tutarım?']).map(x => '<button class="chip">' + x + '</button>').join('') + '</div><div class="inputrow"><input class="field" placeholder="Bu kelime hakkında sor" aria-label="Sorun"><button class="btn primary sq" aria-label="Gönder">' + icon('paper-plane') + '</button></div>');
    const chat = s.q('.chat'), inp = s.q('input');
    const send = async q => {
      q = (q || inp.value).trim(); if (!q) return; inp.value = '';
      chat.insertAdjacentHTML('beforeend', '<div class="msg me">' + esc(q) + '</div><div class="msg ai wait">Yazıyor</div>'); chat.scrollTop = 1e6;
      const w = chat.lastChild, rule = q === 'İpucu ver' ? ' Cevabı ASLA söyleme, yalnızca kısa bir ipucu ver.' : '';
      const a = await window.__app.ai(null, 'Şu an çalıştığım ' + langOf(c) + ' kelimesi: "' + word + '" (' + plain(c.backTranslation) + '). Örnek cümle: "' + plain(c.example) + '". Sorum: "' + q + '". Yeni başlayan bir öğrenciye Türkçe, kısa ve net yanıt ver. Selamlama yazma.' + rule, false);
      if (!w.isConnected) return;
      w.classList.remove('wait');
      if (!a) { w.textContent = 'Yanıt alınamadı. Bağlantını kontrol edip tekrar dene.'; return; }
      w.innerHTML = '<div class="rich">' + window.__app.md(a) + '</div>';
      const b = document.createElement('button'); b.className = 'linkbtn'; b.textContent = 'Notlara ekle'; b.onclick = () => window.openNoteModal(a, word); w.appendChild(b); chat.scrollTop = 1e6;
    };
    s.q('.btn').onclick = () => send(); inp.onkeydown = e => { if (e.key === 'Enter') { e.stopPropagation(); send(); } };
    s.all('.chip').forEach(b => b.onclick = () => send(b.textContent));
  }

  return { open, askAbout, clozeOf, judge, NAMES, canSpeak: !!SR };
})();
