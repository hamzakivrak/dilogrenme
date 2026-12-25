document.addEventListener('DOMContentLoaded', () => {
    
    // -- TEMA SİSTEMİ --
    const themeSelect = document.getElementById('theme-select');
    themeSelect.value = localStorage.getItem('dil_theme_class') || "";
    themeSelect.addEventListener('change', (e) => {
        localStorage.setItem('dil_theme_class', e.target.value);
        window.applyTheme(e.target.value);
    });

    // --- GLOBAL DEĞİŞKENLER VE HAFIZA ---
    let rawKeys = localStorage.getItem('gemini_api_keys') || "";
    let API_KEYS = U.parseKeys(rawKeys); // Gemini anahtarları başta, Groq sonda

    let nativeLang = localStorage.getItem('nativeLang') || "Türkçe";
    let studyLang = localStorage.getItem('studyLang') || "Almanca";
    
    let vault = JSON.parse(localStorage.getItem('myVault')) || [];
    let storyVault = JSON.parse(localStorage.getItem('myStories')) || []; 
    let notesVault = JSON.parse(localStorage.getItem('dil_notes')) || []; 
    let studySessionsVault = JSON.parse(localStorage.getItem('dil_study_sessions')) || []; 
    
    let draftSessionCards = []; 
    
    let prepMode = 'flashcards';
    let labLang = studyLang;
    let labTitle = "";

    let aiCache = JSON.parse(localStorage.getItem('dil_ai_cache')) || {}; 
    let chatHistoryVault = JSON.parse(localStorage.getItem('dil_chat_history')) || {}; 

    let currentDrawerContext = ""; 
    let currentDrawerAction = ""; 
    let currentStoryAnalysisData = {}; 
    let pendingNoteContent = ""; 

    if (document.getElementById('native-language')) document.getElementById('native-language').value = nativeLang;
    if (document.getElementById('study-language')) document.getElementById('study-language').value = studyLang;

    // YENİ PROMPT KURALI (HTML zorlamasını kaldırdık, yapay zeka serbestçe Markdown tablo yapabilir, biz çevireceğiz)
    const STRICT_PROMPT_RULE = " Gereksiz selamlama, giriş veya kapanış cümleleri KESİNLİKLE KULLANMA. Doğrudan konuya gir, net ve öz ol ama tüm detayları ver.";

    // Açılan pencereler telefonun geri tuşuyla kapanır
    const layers = {};
    const openLayer = (name, el) => { el.classList.remove('hidden'); if (!layers[name]) layers[name] = U.layer(() => { layers[name] = null; el.classList.add('hidden'); }); };
    const closeLayer = (name) => { if (layers[name]) layers[name](); };

    renderStoryList();
    renderNotesList();
    const sameLang = (v) => !v.lang || v.lang === studyLang;
    const saveVault = () => localStorage.setItem('myVault', JSON.stringify(vault));
    const saveSessions = () => {
        // Hafıza dolarsa en eski oturumlardan vazgeç
        while (true) {
            try { localStorage.setItem('dil_study_sessions', JSON.stringify(studySessionsVault)); return; }
            catch (e) { if (!studySessionsVault.length) return; studySessionsVault.pop(); }
        }
    };
    window.__app = {
        getVault: () => vault,
        getLangVault: () => vault.filter(sameLang),
        testKey: async (key) => { const models = U.isGroq(key) ? GROQ_MODELS : modelOrder(); let r; for (const m of models) { r = await askModel(key, m, 'Yalnızca "tamam" yaz.', false); if (['ok', 'key', 'net'].includes(r.state)) break; } return r.state; },
        ai: (cacheKey, prompt, expectJson) => callGemini(cacheKey, prompt, expectJson),
        md: (t) => formatTextToHTML(t),
        setKeys: (raw) => {
            API_KEYS = U.parseKeys(raw); deadKeys.clear(); Object.keys(resting).forEach(k => delete resting[k]);
            const joined = API_KEYS.join(',');
            localStorage.setItem('gemini_api_keys', joined);
            document.getElementById('api-key-input').value = joined;
            document.getElementById('key-summary').textContent = U.keySummary(API_KEYS);
            return API_KEYS.length;
        },
        setStudyLang: (l) => { studyLang = l; localStorage.setItem('studyLang', l); document.getElementById('study-language').value = l; },
        addCards: (cards) => {
            let added = 0;
            cards.forEach(c => {
                if (c && c.frontWord && !vault.some(v => v.frontWord.toLowerCase() === c.frontWord.toLowerCase() && (v.lang || c.lang) === c.lang)) { vault.unshift(c); added++; }
            });
            if (added > 0) saveVault();
            return added;
        },
        updateCard: (id, patch) => { const c = vault.find(v => v.id === id); if (c) { Object.assign(c, patch); saveVault(); } return c; },
        removeCards: (ids) => { vault = vault.filter(v => !ids.includes(v.id)); saveVault(); },
        addStory: (title, content) => {
            storyVault.unshift({ id: Date.now() + Math.floor(Math.random() * 1000), title: title, content: content, lang: studyLang, prompt: 'Kendi metnim', isWorked: false });
            localStorage.setItem('myStories', JSON.stringify(storyVault));
            renderStoryList();
        },
        saveSession: (cards) => {
            const dateStr = new Date().toLocaleDateString('tr-TR', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
            studySessionsVault.unshift({ id: Date.now(), dateStr: dateStr, cards: cards });
            if (studySessionsVault.length > 50) studySessionsVault.pop();
            saveSessions();
        },
        pick: (mode) => { prepMode = mode; openPrepModal(false); },
        pickRandom: (mode) => { prepMode = mode; openPrepModal(true); },
        lab: () => ({ title: labTitle, lang: labLang, text: sessionStorage.getItem('activeLabText') || '' })
    };

    // --- YENİ EKLENEN: MARKDOWN TO HTML PARSER (TABLO ÇÖZÜCÜ) ---
    function formatTextToHTML(text) {
        if (!text) return "";
        let html = text;

        // 1. Markdown Tablolarını Çevirme
        const tableRegex = /\|(.+)\|\n\|([-:| ]+)\|\n((\|.*\|\n?)+)/g;
        html = html.replace(tableRegex, (match, header, separator, body) => {
            const parseRow = (rowStr) => {
                let content = rowStr.trim();
                if (content.startsWith('|')) content = content.substring(1);
                if (content.endsWith('|')) content = content.substring(0, content.length - 1);
                return content.split('|').map(c => c.trim());
            };

            const ths = parseRow(header).map(c => `<th>${c}</th>`).join('');
            const trs = body.trim().split('\n').map(row => {
                if (!row.trim()) return '';
                const tds = parseRow(row).map(c => `<td>${c}</td>`).join('');
                return `<tr>${tds}</tr>`;
            }).join('');

            // Tabloları geçici bir etiketle sarıyoruz ki sonraki <br> işlemi tabloyu bozmasın
            return `__TABLE_START__<div class="table-responsive"><table class="ai-table"><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table></div>__TABLE_END__`;
        });

        // 2. Bold (**) ve İtalik (*) Çevirisi
        html = html.replace(/\*\*(.*?)\*\*/g, '<b>$1</b>');
        html = html.replace(/(?<!\w)\*(.*?)\*(?!\w)/g, '<i>$1</i>'); 

        // 3. Alt satıra geçişleri <br> yap (Tabloların dışındaki alanlarda)
        const parts = html.split(/__TABLE_START__|__TABLE_END__/);
        for (let i = 0; i < parts.length; i++) {
            if (i % 2 === 0) { // Sadece tablo dışı metinlerde \n -> <br> yap
                parts[i] = parts[i].replace(/\n/g, '<br>');
            }
        }
        return U.clean(parts.join(''));
    }

    // --- NAVİGASYON ---
    const navBtns = document.querySelectorAll('.nav-btn');
    const sections = document.querySelectorAll('.tab-section');
    navBtns.forEach(btn => btn.addEventListener('click', () => {
        navBtns.forEach(b => b.classList.remove('active'));
        sections.forEach(s => s.classList.remove('active'));
        btn.classList.add('active');
        const target = btn.getAttribute('data-target');
        document.getElementById(target).classList.add('active');
        
        if (target === 'tab-vocab') document.querySelector('[data-sub="sub-kelimeler"]').click();
        window.scrollTo(0, 0);
    }));

    const subNavBtns = document.querySelectorAll('.sub-nav-btn');
    const subSections = document.querySelectorAll('.sub-section');
    subNavBtns.forEach(btn => btn.addEventListener('click', () => {
        subNavBtns.forEach(b => b.classList.remove('active'));
        subSections.forEach(s => s.classList.add('hidden'));
        btn.classList.add('active');
        document.getElementById(btn.getAttribute('data-sub')).classList.remove('hidden');
    }));

    // --- REHBER MODALI ---
    document.getElementById('btn-open-guide').addEventListener('click', () => { openLayer('guide-modal', document.getElementById('guide-modal')); });
    document.getElementById('btn-close-guide').addEventListener('click', () => { closeLayer('guide-modal'); });

    // --- AYARLAR VE GELİŞMİŞ HAFIZA SİLİCİ ---
    document.getElementById('btn-save-key').addEventListener('click', () => {
        const keysInput = document.getElementById('api-key-input').value.trim();
        if (keysInput) { const n = window.__app.setKeys(keysInput); alert(n ? U.keySummary() + '.' : 'Geçerli anahtar bulunamadı.'); }
    });
    if (rawKeys) document.getElementById('api-key-input').value = rawKeys;
    document.getElementById('key-summary').textContent = U.keySummary(API_KEYS);

    document.getElementById('native-language').addEventListener('change', (e) => { nativeLang = e.target.value; localStorage.setItem('nativeLang', nativeLang); });
    document.getElementById('study-language').addEventListener('change', (e) => { studyLang = e.target.value; localStorage.setItem('studyLang', studyLang); renderStoryList(); if (window.renderPool) window.renderPool(); if (window.renderToday) window.renderToday(); });
    
    document.getElementById('btn-open-delete-modal').addEventListener('click', () => { openLayer('delete-modal', document.getElementById('delete-modal')); });
    document.getElementById('btn-cancel-del').addEventListener('click', () => { closeLayer('delete-modal'); });

    document.getElementById('btn-confirm-del').addEventListener('click', async () => {
        const delCache = document.getElementById('chk-del-cache').checked;
        const delChat = document.getElementById('chk-del-chat').checked;
        const delStories = document.getElementById('chk-del-stories').checked;
        const delVault = document.getElementById('chk-del-vault').checked;
        const delNotes = document.getElementById('chk-del-notes').checked;
        const delSessions = document.getElementById('chk-del-sessions').checked;

        if (!delCache && !delChat && !delStories && !delVault && !delNotes && !delSessions) { alert("Lütfen silmek için listeden en az bir öğe seçin."); return; }

        if (await U.ask("Seçtiğin veriler tamamen silinecek. Bu işlem geri alınamaz.", { title: "Verileri sil?", yes: "Sil", danger: true })) {
            if (delCache) { aiCache = {}; localStorage.setItem('dil_ai_cache', JSON.stringify(aiCache)); }
            if (delChat) { chatHistoryVault = {}; localStorage.setItem('dil_chat_history', JSON.stringify(chatHistoryVault)); }
            if (delStories) { storyVault = []; localStorage.setItem('myStories', JSON.stringify(storyVault)); renderStoryList(); }
            if (delVault) { vault = []; saveVault(); ['dil_srs', 'dil_mistakes'].forEach(k => localStorage.removeItem(k)); if (window.renderPool) window.renderPool(); }
            if (delNotes) { notesVault = []; localStorage.setItem('dil_notes', JSON.stringify(notesVault)); renderNotesList(); }
            if (delSessions) { studySessionsVault = []; localStorage.setItem('dil_study_sessions', JSON.stringify(studySessionsVault)); }
            
            alert("Seçilen veriler cihazınızdan başarıyla silindi!");
            closeLayer('delete-modal');
            document.querySelectorAll('#delete-modal input[type="checkbox"]').forEach(chk => chk.checked = false);
        }
    });

    document.getElementById('chk-select-all').addEventListener('change', (e) => {
        const checkboxes = document.querySelectorAll('.extracted-checkbox');
        checkboxes.forEach(cb => { if(!cb.disabled) cb.checked = e.target.checked; });
    });

    function syncSelectAllCheckbox() {
        const allCheckboxes = document.querySelectorAll('.extracted-checkbox');
        const checkedBoxes = document.querySelectorAll('.extracted-checkbox:checked');
        const chkSelectAll = document.getElementById('chk-select-all');
        if (allCheckboxes.length > 0) chkSelectAll.checked = (allCheckboxes.length === checkedBoxes.length);
        else chkSelectAll.checked = false;
    }

    // --- TTS (SESLENDİRME) YARDIMCISI ---
    window.playAudio = (text, languageName) => U.speak(text, languageName);

    // --- OTOMATİK SEÇİM ÇEVİRİSİ (TOOLTIP) ---
    let selTimer = null;
    document.addEventListener('selectionchange', () => {
        clearTimeout(selTimer);
        selTimer = setTimeout(async () => {
            const tooltip = document.getElementById('selection-tooltip');
            const sel = window.getSelection();
            const text = sel ? sel.toString().trim() : "";
            const node = sel && sel.anchorNode && (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement);
            if (!text || text.length >= 80 || !node || !node.closest('.tl, .sentence-text, .story-text') || node.closest('input, textarea')) { tooltip.classList.add('hidden'); return; }
            if (API_KEYS.length === 0) return;
            const r = sel.getRangeAt(0).getBoundingClientRect();
            tooltip.textContent = "Çevriliyor";
            tooltip.style.left = `${Math.min(Math.max(r.left + r.width / 2, 90), innerWidth - 90) + scrollX}px`;
            tooltip.style.top = `${r.bottom + scrollY + 12}px`;
            tooltip.classList.remove('hidden');
            const trans = await callGemini(`sel_trans_${studyLang}_${text}`, `Lütfen "${text}" kelimesini/ifadesini ${nativeLang} diline çevir. Sadece karşılığını yaz, hiçbir ek açıklama veya noktalama işareti koyma.`, false);
            if (trans && window.getSelection().toString().trim() === text) {
                tooltip.innerHTML = U.esc(trans) + ' ' + U.icon('volume-high');
                tooltip.onclick = () => playAudio(text, studyLang);
            } else tooltip.classList.add('hidden');
        }, 450);
    });

    // --- AKILLI AI MOTORU ---
    // Birinci tercih ayarlardan gelir; model kapatılmış ya da kotası dolmuşsa sıradaki denenir
    const MODELS = ['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-2.5-flash-lite'];
    const modelOrder = () => { const m = localStorage.getItem('dil_model'); return m && MODELS.includes(m) ? [m, ...MODELS.filter(x => x !== m)] : MODELS; };

    function storeCache(cacheKey, resultText) {
        if (!cacheKey) return;
        aiCache[cacheKey] = resultText;
        try { localStorage.setItem('dil_ai_cache', JSON.stringify(aiCache)); }
        catch (e) {
            const ks = Object.keys(aiCache); ks.slice(0, Math.ceil(ks.length * 0.3)).forEach(k => delete aiCache[k]);
            try { localStorage.setItem('dil_ai_cache', JSON.stringify(aiCache)); } catch (e2) { }
        }
    }

    // Groq: yalnızca Gemini tarafı tükenince devreye girer
    const GROQ_MODELS = ['openai/gpt-oss-120b', 'openai/gpt-oss-20b'];
    const resting = {};          // "anahtar|model" -> yeniden denenebileceği an
    const deadKeys = new Set();  // bu oturumda geçersiz çıkan anahtarlar
    let toldGroq = false;

    // Tek anahtar + tek model denemesi. state: ok, quota, key, net, empty, fail
    async function askModel(key, model, prompt, expectJson) {
        const groq = U.isGroq(key);
        let res, data;
        try {
            res = groq
                ? await fetch('https://api.groq.com/openai/v1/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + key }, body: JSON.stringify({ model: model, messages: [{ role: 'user', content: prompt }], reasoning_effort: 'low' }) })
                : await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], ...(expectJson ? { generationConfig: { responseMimeType: 'application/json' } } : {}) }) });
        } catch (e) { return { state: 'net' }; }
        try { data = await res.json(); } catch (e) { return { state: 'fail', msg: 'HTTP ' + res.status }; }
        if (data.error || !res.ok) {
            const msg = String((data.error && data.error.message) || 'HTTP ' + res.status), all = JSON.stringify(data.error || '');
            if (res.status === 429 || /quota|rate limit/i.test(msg)) return { state: 'quota', msg, wait: /per ?day|\bTPD\b|\bRPD\b/i.test(all) ? 36e5 : 6e4 };
            if (res.status === 401 || /api key/i.test(msg)) return { state: 'key', msg };
            return { state: 'fail', msg };
        }
        const text = groq
            ? (((data.choices || [])[0] || {}).message || {}).content || ''
            : ((((data.candidates || [])[0] || {}).content || {}).parts || []).filter(p => p.text && !p.thought).map(p => p.text).join('');
        if (!text.trim() || (expectJson && !U.parseJson(text))) return { state: 'empty' };
        return { state: 'ok', text };
    }

    // Sıra: Gemini modelleri ve anahtarları, ardından Groq modelleri ve anahtarları
    async function callGemini(cacheKey, prompt, expectJson = false) {
        if (cacheKey && aiCache[cacheKey]) return aiCache[cacheKey];
        if (API_KEYS.length === 0) { alert("Yapay zeka için önce Ayarlar'dan API anahtarını ekle."); return null; }
        if (!navigator.onLine) { alert("İnternet bağlantısı yok."); return null; }

        const pairs = (keys, models) => models.flatMap(m => keys.map(k => [k, m]));
        const plan = [...pairs(API_KEYS.filter(k => !U.isGroq(k)), modelOrder()), ...pairs(API_KEYS.filter(U.isGroq), GROQ_MODELS)];
        const ready = plan.filter(([k, m]) => !deadKeys.has(k) && !(resting[k + '|' + m] > Date.now()));
        const seen = {}, skipModel = new Set(), downSide = new Set();
        let lastMsg = "";

        for (const [key, model] of (ready.length ? ready : plan)) {
            const groq = U.isGroq(key);
            if (skipModel.has(model) || downSide.has(groq) || (deadKeys.has(key) && ready.length)) continue;
            const r = await askModel(key, model, prompt, expectJson);
            if (r.state === 'ok') {
                deadKeys.delete(key); delete resting[key + '|' + model];
                if (groq && !toldGroq && API_KEYS.some(k => !U.isGroq(k))) { toldGroq = true; alert("Gemini şu an yanıt vermiyor, Groq ile devam ediliyor."); }
                storeCache(cacheKey, r.text); return r.text;
            }
            seen[r.state] = true;
            if (r.state === 'quota') resting[key + '|' + model] = Date.now() + r.wait;
            else if (r.state === 'key') deadKeys.add(key);
            else if (r.state === 'net') downSide.add(groq);
            else { skipModel.add(model); if (r.msg) lastMsg = r.msg; } // model kapalı, yoğun ya da boş yanıt
        }
        alert(seen.quota || (!Object.keys(seen).length) ? "Bütün anahtarlarının kotası dolu. Biraz sonra tekrar dene ya da Ayarlar'dan yeni anahtar ekle."
            : seen.net ? "Bağlantı kurulamadı. Tekrar dene."
            : seen.key && !lastMsg && !seen.empty ? "API anahtarların kabul edilmedi. Ayarlar'da “Anahtarları dene”ye bas."
            : lastMsg ? "Yapay zeka şu an yanıt vermiyor: " + lastMsg
            : "Yapay zeka bu isteğe yanıt vermedi. Farklı bir ifadeyle dene.");
        return null;
    }

    // --- STÜDYO: HİKAYE ÜRETİMİ ---
    document.getElementById('btn-generate-story').addEventListener('click', async () => {
        const input = document.getElementById('story-prompt').value.trim();
        const count = document.getElementById('story-count').value || 1;
        const btn = document.getElementById('btn-generate-story');
        if (!input) { document.getElementById('story-prompt').focus(); alert("Önce bir konu yaz ya da önerilerden birine dokun."); return; }
        if (!U.needKey()) return;

        btn.innerText = "Üretiliyor"; btn.disabled = true;
        const _lvl = document.getElementById('pro-lv').value || 'A1-A2';
        const _lenMap = { kisa: 'yaklaşık 100 kelimelik kısa', orta: 'yaklaşık 200 kelimelik orta uzunlukta', uzun: 'yaklaşık 350 kelimelik uzun' };
        const _len = _lenMap[localStorage.getItem('dil_len')] || 'kısa';
        const _useWords = document.getElementById('chk-use-words');
        const _words = _useWords && _useWords.checked && window.storyWords ? window.storyWords() : [];
        const _wordRule = _words.length ? ` Hikayelerde şu kelimeleri doğal biçimde geçir: ${_words.join(', ')}.` : "";
        const prompt = `Lütfen "${input}" konusunda, ${studyLang} dilinde ${_lvl} seviyesinde ${count} adet farklı ${_len} hikaye yaz.${_wordRule} SADECE JSON formatında bir dizi döndür. Format: [{"title": "Hikaye Başlığı", "content": "Hikaye metni..."}]`;

        const responseText = await callGemini(null, prompt, true);
        btn.innerText = "Hikaye üret"; btn.disabled = false;

        if (!responseText) return;
        try {
            let stories = U.parseJson(responseText); if (!Array.isArray(stories)) stories = [stories];
            stories = stories.filter(x => x && x.content); if (!stories.length) throw new Error('empty');
            stories.forEach(story => {
                storyVault.unshift({ id: Date.now() + Math.floor(Math.random() * 1000), title: story.title, content: story.content, lang: studyLang, level: _lvl, prompt: input, isWorked: false });
            });
            localStorage.setItem('myStories', JSON.stringify(storyVault));
            renderStoryList();
            alert(stories.length > 1 ? `${stories.length} hikaye kütüphanene eklendi.` : "Hikaye kütüphanene eklendi.");
            if (window.renderToday) window.renderToday();
        } catch(e) { alert("Hikaye okunamadı. Tekrar üretmeyi dene."); }
    });

    function renderStoryList() {
        const box = document.getElementById('story-list-container');
        const list = storyVault.filter(s => !s.lang || s.lang === studyLang), other = storyVault.length - list.length;
        if (!list.length) box.innerHTML = '<div class="empty">' + U.icon('book-open') + '<b>Kütüphanen boş</b><span>Yukarıya bir konu yaz, sana uygun seviyede hikaye üretilsin.</span></div>';
        else box.innerHTML = list.map(s => {
            const n = String(s.content).trim().split(/\s+/).length;
            return `<article class="story-item${s.isWorked ? ' worked' : ''}">
                <div class="story-header" onclick="toggleStory(${s.id})">
                    <div class="story-item-title"><span class="tl">${U.esc(s.title)}</span><small>${s.level ? U.esc(s.level) + ', ' : ''}${n} kelime${s.isWorked ? ', okundu' : ''}</small></div>
                    ${U.icon('chevron-down')}
                </div>
                <div class="story-content-box hidden" id="story-content-${s.id}">
                    <p class="story-text">${U.esc(s.content).replace(/\n+/g, '<br><br>')}</p>
                    <button class="btn primary wide" onclick="sendToLab(${s.id})">Lab'da oku ve incele</button>
                    <div class="row2"><button class="linkbtn" onclick="showPrompt(${s.id})">Konu bilgisi</button><button class="linkbtn danger" onclick="deleteStory(${s.id})">Sil</button></div>
                </div>
            </article>`;
        }).join('');
        if (other) box.insertAdjacentHTML('beforeend', `<p class="muted small center">Başka dillerde ${other} hikayen daha var. Görmek için Ayarlar'dan öğrenilen dili değiştir.</p>`);
    }

    window.toggleStory = (id) => {
        const contentBox = document.getElementById(`story-content-${id}`);
        if (contentBox.classList.contains('hidden')) {
            document.querySelectorAll('.story-content-box').forEach(el => el.classList.add('hidden')); 
            contentBox.classList.remove('hidden'); 
        } else {
            contentBox.classList.add('hidden');
        }
    };

    window.sendToLab = (id) => {
        const story = storyVault.find(s => s.id === id);
        if(story) {
            story.isWorked = true; localStorage.setItem('myStories', JSON.stringify(storyVault)); renderStoryList(); 
            document.querySelector('[data-target="tab-lab"]').click(); prepareLabText(story.content, false, story.title, story.lang);
        }
    };

    window.showPrompt = (id) => { const st = storyVault.find(x => x.id === id); alert("Konu: " + ((st && st.prompt) || "Bilgi yok.")); };
    window.deleteStory = async (id) => { if (await U.ask("Bu hikaye kütüphanenden kaldırılacak.", { title: "Hikayeyi sil?", yes: "Sil", danger: true })) { storyVault = storyVault.filter(s => s.id !== id); localStorage.setItem('myStories', JSON.stringify(storyVault)); renderStoryList(); } };

    // --- LAB: CÜMLE ANALİZİ ---
    let showTrans = localStorage.getItem('dil_lab_trans') === '1';
    let readingAll = false;

    async function paintTranslation(sent) {
        const b = [...document.querySelectorAll('#text-container .sentence-block')].find(x => x.dataset.sent === sent);
        const d = currentStoryAnalysisData[sent]; if (!b) return;
        let t = b.querySelector('.sentence-tr');
        if (!t) { t = document.createElement('p'); t.className = 'sentence-tr'; b.querySelector('.sentence-text').after(t); }
        if (d && d.translation) { t.textContent = d.translation; return; }
        t.textContent = 'Çevriliyor';
        const r = await callGemini(`trans_${labLang}_${hashStr(sent)}`, `Şu ${labLang} cümlesini ${nativeLang} diline çevir: "${sent}"` + STRICT_PROMPT_RULE, false);
        if (r) t.textContent = r; else t.remove();
    }

    function toggleTranslation(sent, block) {
        const t = block.querySelector('.sentence-tr');
        if (t) t.remove(); else paintTranslation(sent);
    }

    // Kelimeye dokununca: önce hazır analize, sonra havuza, en son yapay zekaya bakar
    async function openWord(token, sent) {
        const key = U.low(token), words = (currentStoryAnalysisData[sent] || {}).words || [];
        const strip = w => { const a = U.article(w, labLang); return U.low(a ? a.rest : w); };
        const stem = w => strip(w).slice(0, Math.max(3, Math.min(strip(w).length, key.length) - 2));
        let hit = words.find(w => w && w.word && strip(w.word) === key) || words.find(w => w && w.word && key.length > 3 && strip(w.word).length > 3 && key.startsWith(stem(w.word)));
        if (!hit) { const v = vault.find(v => (v.lang || labLang) === labLang && (strip(v.frontWord) === key || U.low(v.blank) === key)); if (v) hit = { word: v.frontWord, translation: v.backTranslation, pos: v.pos, details: v.regularity, example: v.example, example_tr: v.backExample }; }
        const s = U.sheet(token, '');
        const draw = (w) => {
            const have = vault.some(v => (v.lang || labLang) === labLang && U.low(v.frontWord) === U.low(w.word));
            s.body.innerHTML = `<div class="word-head"><button class="listen" aria-label="Dinle">${U.icon('volume-high')}</button><div><div class="word-big tl">${U.wordHTML(w.word, labLang)}</div><div class="muted">${U.esc(w.pos || '')}</div></div></div>
                <p class="word-tr">${U.esc(w.translation || '')}</p>${w.details ? `<div class="rich word-det">${formatTextToHTML(w.details)}</div>` : ''}
                <button class="btn primary wide" ${have ? 'disabled' : ''}>${have ? 'Havuzunda var' : 'Havuza ekle'}</button>`;
            s.q('.listen').onclick = () => U.speak(w.word, labLang);
            s.q('.btn').onclick = () => {
                window.__app.addCards([{ id: Date.now(), lang: labLang, frontWord: w.word, pos: w.pos, regularity: w.details, example: sent, backTranslation: w.translation, backExample: (currentStoryAnalysisData[sent] || {}).translation || '-', blank: token }]);
                s.close(); alert(`“${w.word}” havuza eklendi.`);
            };
        };
        if (hit) { draw(hit); return; }
        if (!API_KEYS.length) { s.body.innerHTML = '<p class="muted">Bu kelimenin çevirisi için Ayarlar\'dan API anahtarını ekle.</p>'; return; }
        s.body.innerHTML = '<p class="muted loading">Anlamı getiriliyor</p>';
        const r = U.parseJson(await callGemini(`word_${labLang}_${key}_${hashStr(sent)}`, `${labLang} "${sent}" cümlesindeki "${token}" kelimesini açıkla. SADECE JSON nesnesi döndür: {"word":"sözlük hali (isimse artikeliyle, fiilse mastar)","translation":"${nativeLang} karşılığı, en fazla 4 kelime","pos":"kelime türü","details":"en fazla 2 kısa cümle dilbilgisi notu"}`, true));
        if (!s.open()) return;
        const w = Array.isArray(r) ? r[0] : r;
        if (w && w.word) draw(w); else s.body.innerHTML = '<p class="muted">Anlam getirilemedi. Tekrar dokunarak dene.</p>';
    }

    function readAll() {
        const blocks = [...document.querySelectorAll('#text-container .sentence-block')], btn = document.getElementById('lab-play');
        const stop = () => { readingAll = false; U.hush(); blocks.forEach(b => b.classList.remove('reading')); btn.innerHTML = U.icon('play') + ' Dinle'; };
        if (readingAll) return stop();
        readingAll = true; btn.innerHTML = U.icon('stop') + ' Durdur';
        let i = 0;
        const step = () => {
            blocks.forEach(b => b.classList.remove('reading'));
            if (!readingAll || i >= blocks.length || !blocks[i].isConnected) return stop();
            const b = blocks[i++]; b.classList.add('reading'); b.scrollIntoView({ block: 'center', behavior: 'smooth' });
            U.speak(b.dataset.sent, labLang, { end: () => { if (readingAll) setTimeout(step, 250); } });
        };
        step();
    }

    async function prepareLabText(text, isRestore = false, title = '', lang = studyLang) {
        if (readingAll) { readingAll = false; U.hush(); }
        labLang = lang || studyLang; labTitle = title || '';
        sessionStorage.setItem('activeLabText', text); sessionStorage.setItem('activeLabTitle', labTitle); sessionStorage.setItem('activeLabLang', labLang);
        currentStoryAnalysisData = {};
        const box = document.getElementById('text-container');
        const code = (U.LANGS[labLang] || {}).code || 'de';
        box.innerHTML = `${labTitle ? `<h3 class="lab-title tl" lang="${code}">${U.esc(labTitle)}</h3>` : ''}
            <div class="lab-tools hscroll"><button class="chip" id="lab-play">${U.icon('play')} Dinle</button><button class="chip${showTrans ? ' on' : ''}" id="lab-trans">${U.icon('language')} Çeviriler</button><button class="chip" id="lab-words">${U.icon('list-check')} Tüm kelimeler</button><button class="chip" id="lab-quiz">${U.icon('circle-question')} Anladın mı?</button></div>`;
        document.getElementById('lab-play').onclick = readAll;
        document.getElementById('lab-words').onclick = () => openDrawer(text, 'extract-all');
        document.getElementById('lab-quiz').onclick = () => window.textQuiz && window.textQuiz(text, labLang);
        document.getElementById('lab-trans').onclick = (e) => {
            showTrans = !showTrans; localStorage.setItem('dil_lab_trans', showTrans ? '1' : '0'); e.currentTarget.classList.toggle('on', showTrans);
            document.querySelectorAll('.sentence-block').forEach(b => { const t = b.querySelector('.sentence-tr'); if (!showTrans) { if (t) t.remove(); } else if (currentStoryAnalysisData[b.dataset.sent]) paintTranslation(b.dataset.sent); });
        };

        U.sentences(text).forEach((sent) => {
            const block = document.createElement('div'); block.className = 'sentence-block'; block.dataset.sent = sent;
            const p = document.createElement('p'); p.className = 'sentence-text'; p.lang = code;
            // Her sözcük dokunulabilir
            sent.split(/([\p{L}\p{M}]+(?:['’-][\p{L}\p{M}]+)*)/u).forEach((part, i) => {
                if (i % 2) { const w = document.createElement('span'); w.className = 'w'; w.textContent = part; w.onclick = () => { if (!String(getSelection()).trim()) openWord(part, sent); }; p.appendChild(w); }
                else if (part) p.appendChild(document.createTextNode(part));
            });
            block.appendChild(p);
            const row = document.createElement('div'); row.className = 'sentence-actions';
            [['volume-high', 'Dinle', () => U.speak(sent, labLang)], ['language', 'Çevir', () => toggleTranslation(sent, block)], ['magnifying-glass', 'İncele', () => openDrawer(sent, 'grammar')], ['list-check', 'Ayıkla', () => openDrawer(sent, 'extract')]].forEach(([ic, label, fn]) => {
                const b = document.createElement('button'); b.className = 'act'; b.innerHTML = U.icon(ic) + '<span>' + label + '</span>'; b.onclick = fn; row.appendChild(b);
            });
            block.appendChild(row); box.appendChild(block);
        });
        autoAnalyzeFullStory(text);
    }

    let analysisRun = 0;
    const hashStr = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
    const normSent = (s) => (s || '').replace(/\s+/g, ' ').trim().toLowerCase();
    const sleepMs = (ms) => new Promise(r => setTimeout(r, ms));

    // Hikayeyi 4'er cümlelik parçalara bölüp sırayla analiz eder; hazır olan cümlelerin butonları anında açılır
    async function autoAnalyzeFullStory(fullText) {
        const run = ++analysisRun;
        const sentences = U.sentences(fullText);
        const blockOf = {};
        document.querySelectorAll('#text-container .sentence-block').forEach(b => { const t = b.querySelector('.sentence-text'); if (t) blockOf[b.dataset.sent] = b; });
        const setBlock = (sent, ready) => {
            const b = blockOf[sent]; if (!b) return;
            b.classList.toggle('pending-analysis', !ready);
        };
        sentences.forEach(s => setBlock(s, false));

        const statusBadge = document.getElementById('analysis-status');
        let done = 0, failed = 0;
        const show = () => {
            statusBadge.classList.remove('hidden', 'success');
            statusBadge.innerHTML = `<i class="fa-solid fa-spinner"></i> <span>Analiz hazırlanıyor, ${done}/${sentences.length} cümle hazır. Bu sırada okuyabilirsin.</span>`;
        };
        show();

        const chunks = [];
        for (let i = 0; i < sentences.length; i += 4) chunks.push(sentences.slice(i, i + 4));

        for (let ci = 0; ci < chunks.length; ci++) {
            if (run !== analysisRun) return;
            const chunk = chunks[ci];
            const cacheKey = `chunk_${labLang}_${hashStr(chunk.join('|'))}`;
            const cached = !!aiCache[cacheKey];

            if (!cached && API_KEYS.length === 0) { chunk.forEach(s => setBlock(s, true)); failed += chunk.length; continue; }

            const prompt = `Şu ${labLang} dilindeki cümleleri SIRASIYLA ve her birini ayrı ayrı analiz et: ${JSON.stringify(chunk)}. 
            SADECE JSON formatında, verdiğim cümle sayısı kadar elemanlı bir dizi döndür. 
            DİKKAT: 'grammar' ve 'details' alanlarında metni maddeler halinde çok detaylı organize et. JSON bozulmaması için özelliklere style vb. yazarken SADECE TEK TIRNAK kullan.
            Format şu şekilde olmalı: 
            [
              {
                "sentence": "Orijinal cümle (aynen)", "translation": "${nativeLang} çevirisi",
                "grammar": "ÖĞRETMEN GİBİ ÇOK DETAYLI ANALİZ.",
                "words": [ {"word": "İsimse ARTIKELİYLE. Fiilse mastar.", "translation": "Türkçesi", "pos": "isim/fiil/edat vs.", "details": "ÇOK DETAYLI.", "example": "Kelimenin geçtiği örnek cümle", "example_tr": "Örnek cümlenin Türkçe çevirisi"} ]
              }
            ]`;

            let arr = null;
            for (let t = 0; t < 2 && !arr; t++) {
                if (t > 0) await sleepMs(2000);
                if (run !== analysisRun) return;
                const resp = await callGemini(cacheKey, prompt, true);
                if (run !== analysisRun) return;
                try { const p = U.parseJson(resp); if (Array.isArray(p) && p.length) arr = p; } catch (e) { }
                if (!arr) delete aiCache[cacheKey];
            }

            chunk.forEach((s, i) => {
                let item = null;
                if (arr) item = arr.find(x => x && normSent(x.sentence) === normSent(s)) || (arr.length === chunk.length ? arr[i] : null);
                if (item) { currentStoryAnalysisData[s] = item; done++; if (showTrans) paintTranslation(s); } else { failed++; }
                setBlock(s, true);
            });
            show();
            if (!cached && ci < chunks.length - 1) await sleepMs(1200);
        }

        if (run !== analysisRun) return;
        statusBadge.classList.add('success');
        statusBadge.innerHTML = failed > 0
            ? `<i class="fa-solid fa-check"></i> <span>Analiz bitti (${failed} cümle butona basınca hazırlanır)</span>`
            : '<i class="fa-solid fa-check"></i> <span>Analiz hazır. Kelimelere dokunabilirsin.</span>';
        setTimeout(() => statusBadge.classList.add('hidden'), 3000);
    }
    const savedLabText = sessionStorage.getItem('activeLabText');
    if (savedLabText) prepareLabText(savedLabText, true, sessionStorage.getItem('activeLabTitle') || '', sessionStorage.getItem('activeLabLang') || studyLang);

    // --- AI ÇEKMECESİ VE GERİ TUŞU KONTROLÜ ---
    const drawer = document.getElementById('ai-drawer');
    const chatContainer = document.getElementById('chat-container');
    const extractionContainer = document.getElementById('extraction-container');
    const chatContent = document.getElementById('ai-response-content');
    const extractionList = document.getElementById('extraction-list');
    
    async function openDrawer(sentence, action) {
        currentDrawerContext = sentence;
        currentDrawerAction = action; 
        
        if (drawer.classList.contains('hidden')) {
            openLayer('drawer', drawer);
        }

        const preData = currentStoryAnalysisData[sentence];
        const hasPreData = preData !== undefined;

        document.getElementById('drawer-title').innerText = action === 'extract-all' ? (labTitle || "Hikayenin tamamı") : sentence;

        if (action === 'extract' || action === 'extract-all') {
            document.getElementById('drawer-action-name').innerText = action === 'extract-all' ? "Bütün kelimeler" : "Cümledeki kelimeler";
            chatContainer.classList.add('hidden'); extractionContainer.classList.remove('hidden');
            
            document.getElementById('btn-save-extracted').classList.add('hidden'); 
            document.getElementById('extract-header-actions').classList.add('hidden');
            const chkSelectAll = document.getElementById('chk-select-all');
            if (chkSelectAll) chkSelectAll.checked = false;

            if (action === 'extract-all') {
                let allWords = []; let wordSet = new Set();
                for (const [sent, data] of Object.entries(currentStoryAnalysisData)) {
                    if (data && data.words) {
                        data.words.forEach(w => {
                            let key = w.word.toLowerCase().trim();
                            if (!wordSet.has(key)) { 
                                wordSet.add(key); let cloneW = {...w};
                                if (!cloneW.example) cloneW.example = sent;
                                allWords.push(cloneW);
                            }
                        });
                    }
                }
                if (allWords.length > 0) { renderExtractionList(JSON.stringify(allWords), "Tüm Hikaye"); } 
                else { extractionList.innerHTML = "<div style='padding:20px; text-align:center;'>Kelime bulunamadı veya analiz henüz tamamlanmadı. Analizin bitmesini bekleyip tekrar dene.</div>"; }
            }
            else if (hasPreData && preData.words) { renderExtractionList(JSON.stringify(preData.words), sentence); } 
            else {
                extractionList.innerHTML = "<div style='padding:20px; text-align:center;'>Derin analiz yapılıyor, lütfen bekleyin...</div>";
                const cacheKey = `extract_${labLang}_${sentence.substring(0,30)}_${hashStr(sentence)}`;
                const prompt = `Şu ${labLang} cümlesindeki tüm kelimeleri yeni başlayan biri için DETAYLI analiz et: "${sentence}". SADECE JSON dizisi döndür. Format: [{"word": "İsimse ARTIKELİYLE, Fiilse mastar", "translation": "Türkçesi", "pos": "isim/fiil vs.", "details": "Açıklama", "example": "Örnek", "example_tr": "Çevirisi"}]`;
                const response = await callGemini(cacheKey, prompt, true);
                renderExtractionList(response, sentence);
            }
        } else {
            extractionContainer.classList.add('hidden'); chatContainer.classList.remove('hidden'); chatContent.innerHTML = ''; 
            let mainResponseAdded = false;

            if (action === 'translate') {
                document.getElementById('drawer-action-name').innerText = "Cümle Çevirisi";
                if (hasPreData && preData.translation) { addChatMessage(preData.translation, 'ai'); mainResponseAdded = true; }
            } else {
                document.getElementById('drawer-action-name').innerText = "Gramer analizi";
                if (hasPreData && preData.grammar) { addChatMessage(preData.grammar, 'ai'); mainResponseAdded = true; }
            }
            
            if (!mainResponseAdded) {
                let prompt = ""; let cacheKey = "";
                if (action === 'translate') {
                    cacheKey = `trans_${labLang}_${sentence.substring(0,30)}_${hashStr(sentence)}`; prompt = `Şu ${labLang} cümlesini ${nativeLang} diline çevir: "${sentence}"` + STRICT_PROMPT_RULE;
                } else {
                    cacheKey = `gram_${labLang}_${sentence.substring(0,30)}_${hashStr(sentence)}`; prompt = `Şu cümlenin dilbilgisini yeni başlayan bir öğrenci için ÇOK DETAYLI Türkçe açıkla. Fiil varsa zamanını ve tüm zamirlere göre çekimini yaz. İsimlerin artikellerini belirt. Edat varsa durumunu açıkla: "${sentence}"` + STRICT_PROMPT_RULE;
                }
                addChatMessage("Öğretmen analiz ediyor...", 'ai');
                const response = await callGemini(cacheKey, prompt, false);
                chatContent.innerHTML = ''; addChatMessage(response || "Hata oluştu.", 'ai');
            }

            const oldChats = chatHistoryVault[sentence] || {};
            [...(oldChats.translate || []), ...(oldChats.grammar || [])].forEach(chat => { addChatMessage(chat.q, 'user'); addChatMessage(chat.a, 'ai'); });
        }
    }

    document.getElementById('close-drawer').addEventListener('click', () => closeLayer('drawer'));

    function renderExtractionList(jsonString, contextText) {
        if (!jsonString) { extractionList.innerHTML = "Veri çekilemedi."; return; }
        try {
            const words = (U.parseJson(jsonString) || []).filter(w => w && w.word);
            extractionList.innerHTML = '';
            
            if (words.length > 0) {
                document.getElementById('extract-header-actions').classList.remove('hidden');
                document.getElementById('btn-save-extracted').classList.remove('hidden');
            }
            
            words.forEach(item => {
                const row = document.createElement('div'); row.className = 'extracted-row';
                const safeExample = item.example || (contextText.length > 100 ? "Metinden örnek" : contextText);

                const safeData = encodeURIComponent(JSON.stringify({
                    id: Date.now() + Math.floor(Math.random()*1e6), lang: labLang, frontWord: item.word, pos: item.pos,
                    regularity: item.details, example: safeExample, backTranslation: item.translation, backExample: item.example_tr || "-"
                }));

                row.innerHTML = `
                    <input type="checkbox" class="extracted-checkbox" value="${safeData}">
                    <div class="extracted-info">
                        <div><span class="ext-word tl">${U.wordHTML(item.word, labLang)}</span> <span class="ext-trans">${U.esc(item.translation)}</span></div>
                        <span class="ext-pos">${U.esc(item.pos || '')}</span>
                        <div class="ext-details-box rich">${formatTextToHTML(item.details)}</div>
                    </div>
                `;
                
                row.addEventListener('click', (e) => {
                    if(e.target.type !== 'checkbox') { const cb = row.querySelector('.extracted-checkbox'); cb.checked = !cb.checked; }
                    syncSelectAllCheckbox();
                });
                row.querySelector('.extracted-checkbox').addEventListener('change', () => { syncSelectAllCheckbox(); });

                extractionList.appendChild(row);
            });
            
        } catch (e) { extractionList.innerHTML = "Analiz formatı hatalı."; }
    }

    document.getElementById('btn-save-extracted').addEventListener('click', () => {
        const checkboxes = document.querySelectorAll('.extracted-checkbox:checked');
        if (checkboxes.length === 0) { alert("En az bir kelime seçin."); return; }
        
        let addedCount = 0;
        checkboxes.forEach(cb => {
            const cardData = JSON.parse(decodeURIComponent(cb.value));
            addedCount += window.__app.addCards([cardData]);
        });

        if(addedCount > 0) {
            alert(`${addedCount} kelime havuza eklendi.`);
            document.getElementById('close-drawer').click(); 
        } else { alert("Seçtiğin kelimeler havuzda mevcut."); }
    });

    document.getElementById('btn-drawer-send').addEventListener('click', async () => {
        const inputEl = document.getElementById('drawer-chat-input'); const question = inputEl.value.trim();
        if (!question) return;
        addChatMessage(question, 'user'); inputEl.value = '';

        const prompt = `Cümle: "${currentDrawerContext}". Soru: "${question}". Yeni başlayan öğrenciye açıklar gibi cevap ver.` + STRICT_PROMPT_RULE;
        const loadingDiv = document.createElement('div'); loadingDiv.className = 'chat-msg chat-ai'; loadingDiv.innerText = "...";
        chatContent.appendChild(loadingDiv); chatContent.scrollTop = chatContent.scrollHeight;

        const answer = await callGemini(null, prompt, false); 
        loadingDiv.remove(); if (!drawer.classList.contains('hidden')) addChatMessage(answer || "Yanıt alınamadı.", 'ai');

        if (answer) {
            if (!chatHistoryVault[currentDrawerContext]) chatHistoryVault[currentDrawerContext] = {};
            if (!chatHistoryVault[currentDrawerContext][currentDrawerAction]) chatHistoryVault[currentDrawerContext][currentDrawerAction] = [];
            
            chatHistoryVault[currentDrawerContext][currentDrawerAction].push({ q: question, a: answer });
            localStorage.setItem('dil_chat_history', JSON.stringify(chatHistoryVault));
        }
    });

    function addChatMessage(text, sender) {
        const msgContainer = document.createElement('div');
        msgContainer.style.display = "flex"; msgContainer.style.flexDirection = "column"; msgContainer.style.maxWidth = "90%"; msgContainer.style.marginBottom = "20px";
        if (sender === 'user') { msgContainer.style.alignSelf = "flex-end"; } else { msgContainer.style.alignSelf = "flex-start"; }

        const msgDiv = document.createElement('div');
        msgDiv.className = `chat-msg chat-${sender}`; msgDiv.style.marginBottom = "5px"; msgDiv.style.maxWidth = "100%"; 
        
        // DEĞİŞEN KISIM: Gelen metni parser'dan geçirip basıyoruz
        msgDiv.innerHTML = formatTextToHTML(text); 
        msgContainer.appendChild(msgDiv);

        if (sender === 'ai' && text !== "Hata oluştu." && !text.includes("Analiz ediliyor") && !text.includes("Öğretmen analiz ediyor") && text !== "...") {
            const btnSaveNote = document.createElement('button');
            btnSaveNote.className = "btn-action-sm"; btnSaveNote.style.alignSelf = "flex-start"; btnSaveNote.style.marginLeft = "10px"; btnSaveNote.style.color = "var(--secondary-color)";
            btnSaveNote.innerHTML = '<i class="fa-regular fa-bookmark"></i> Notlara ekle';
            btnSaveNote.onclick = () => window.openNoteModal(text); // Tıklandığında raw text modal'a yollanır
            msgContainer.appendChild(btnSaveNote);
        }

        chatContent.appendChild(msgContainer); chatContent.scrollTop = chatContent.scrollHeight;
    }

    // --- MANUEL NOT EKLEME ---
    document.getElementById('btn-add-manual-note').addEventListener('click', () => {
        const title = document.getElementById('manual-note-title').value.trim();
        const content = document.getElementById('manual-note-content').value.trim();
        
        if (!title || !content) { alert("Lütfen başlık ve içerik alanlarını doldurun."); return; }
        
        // DEĞİŞEN KISIM: Kendi eklediğin notlar da Markdown kontrolünden geçecek
        const formattedContent = formatTextToHTML(content); 
        notesVault.unshift({ id: Date.now(), title: title, content: formattedContent, lang: studyLang });
        localStorage.setItem('dil_notes', JSON.stringify(notesVault)); 
        renderNotesList();
        
        document.getElementById('manual-note-title').value = "";
        document.getElementById('manual-note-content').value = "";
        alert("Not başarıyla havuza eklendi!");
    });

    // --- OTOMATİK NOT KAYIT MODÜLÜ ---
    window.openNoteModal = (content, title) => {
        pendingNoteContent = content; document.getElementById('note-title-input').value = title || ""; openLayer('note-title-modal', document.getElementById('note-title-modal'));
    };

    document.getElementById('btn-cancel-note').addEventListener('click', () => { closeLayer('note-title-modal'); });

    document.getElementById('btn-save-note-confirm').addEventListener('click', () => {
        const title = document.getElementById('note-title-input').value.trim();
        if (!title) { alert("Lütfen notun için bir başlık belirle."); return; }
        
        // DEĞİŞEN KISIM: Kaydedilirken parser'dan geçirilerek havuza atılır
        notesVault.unshift({ id: Date.now(), title: title, content: formatTextToHTML(pendingNoteContent), lang: studyLang });
        localStorage.setItem('dil_notes', JSON.stringify(notesVault)); renderNotesList();
        closeLayer('note-title-modal'); alert("Not başarıyla havuza kaydedildi!");
    });

    function renderNotesList() {
        const container = document.getElementById('notes-list-container');
        if (notesVault.length === 0) { container.innerHTML = '<div class="empty">' + U.icon('bookmark') + '<b>Henüz notun yok</b><span>Gramer açıklamalarında “Notlara ekle”ye dokunarak burada biriktirebilirsin.</span></div>'; return; }
        container.innerHTML = notesVault.map(note => `<article class="story-item">
                <div class="story-header" onclick="toggleNote(${note.id})">
                    <div class="story-item-title"><span>${U.esc(note.title)}</span><small>${U.esc(note.lang || '')}</small></div>${U.icon('chevron-down')}
                </div>
                <div class="story-content-box note-content-box hidden" id="note-content-${note.id}"><div class="rich">${U.clean(note.content)}</div><button class="linkbtn danger" onclick="deleteNote(${note.id})">Notu sil</button></div>
            </article>`).join('');
    }

    window.toggleNote = (id) => {
        const contentBox = document.getElementById(`note-content-${id}`);
        if (contentBox.classList.contains('hidden')) {
            document.querySelectorAll('.note-content-box').forEach(el => el.classList.add('hidden')); 
            contentBox.classList.remove('hidden'); 
        } else { contentBox.classList.add('hidden'); }
    };

    window.deleteNote = async (id) => {
        if (await U.ask("Bu not kalıcı olarak silinecek.", { title: "Notu sil?", yes: "Sil", danger: true })) { notesVault = notesVault.filter(n => n.id !== id); localStorage.setItem('dil_notes', JSON.stringify(notesVault)); renderNotesList(); }
    };

    document.getElementById('btn-clear-all-notes').addEventListener('click', async () => {
        if (await U.ask("Bütün notların kalıcı olarak silinecek.", { title: "Tüm notları sil?", yes: "Sil", danger: true })) { notesVault = []; localStorage.setItem('dil_notes', JSON.stringify(notesVault)); renderNotesList(); }
    });


    // --- KELİME LİSTESİ MODALI (HAMBURGER) ---
    document.getElementById('btn-open-word-list').addEventListener('click', () => {
        renderModalVaultList();
        openLayer('wordList', document.getElementById('word-list-modal'));
    });

    document.getElementById('btn-close-word-list').addEventListener('click', () => {
        closeLayer('wordList');
    });

    document.getElementById('chk-select-all-words').addEventListener('change', (e) => {
        const checkboxes = document.querySelectorAll('.modal-vault-checkbox');
        checkboxes.forEach(cb => cb.checked = e.target.checked);
    });

    function syncModalVaultCheckbox() {
        const all = document.querySelectorAll('.modal-vault-checkbox');
        const checked = document.querySelectorAll('.modal-vault-checkbox:checked');
        const chkAll = document.getElementById('chk-select-all-words');
        if(all.length > 0) chkAll.checked = (all.length === checked.length);
        else chkAll.checked = false;
    }

    function renderModalVaultList() {
        const list = document.getElementById('modal-vault-list');
        document.getElementById('chk-select-all-words').checked = false;

        if (vault.length === 0) { list.innerHTML = '<p class="muted center">Havuz boş.</p>'; return; }
        
        list.innerHTML = '';
        vault.forEach(item => {
            const row = document.createElement('div'); row.className = 'extracted-row';
            row.innerHTML = `
                <input type="checkbox" class="modal-vault-checkbox" value="${item.id}">
                <div class="extracted-info">
                    <div><span class="ext-word tl">${U.wordHTML(item.frontWord, item.lang)}</span> <span class="ext-trans">${U.esc(item.backTranslation)}</span></div>
                    <span class="ext-pos">${U.esc(item.pos || '')}${item.lang && item.lang !== studyLang ? ' (' + U.esc(item.lang) + ')' : ''}</span>
                </div>
            `;
            row.addEventListener('click', (e) => {
                if(e.target.type !== 'checkbox') { const cb = row.querySelector('.modal-vault-checkbox'); cb.checked = !cb.checked; }
                syncModalVaultCheckbox();
            });
            row.querySelector('.modal-vault-checkbox').addEventListener('change', syncModalVaultCheckbox);
            list.appendChild(row);
        });
    }

    document.getElementById('btn-delete-selected-words').addEventListener('click', async () => {
        const checked = document.querySelectorAll('.modal-vault-checkbox:checked');
        if(checked.length === 0) { alert("Silmek için kelime seçin."); return; }
        
        if (await U.ask(`${checked.length} kelime havuzundan silinecek.`, { title: "Kelimeleri sil?", yes: "Sil", danger: true })) {
            const idsToDelete = Array.from(checked).map(cb => parseInt(cb.value));
            vault = vault.filter(v => !idsToDelete.includes(v.id));
            localStorage.setItem('myVault', JSON.stringify(vault));
            renderModalVaultList();
            if (window.renderPool) window.renderPool();
        }
    });

    // --- ÇALIŞMA: kelime seçimi (oynatıcı study.js içinde) ---
    function openPrepModal(isRandom) {
        const own = window.__app.getLangVault();
        if (own.length === 0) { alert("Havuz boş. Önce kelime ekle ya da hazır paket yükle."); return; }
        draftSessionCards = isRandom ? U.shuffle(own).slice(0, 20) : own;
        document.getElementById('prep-modal-desc').innerText = isRandom ? "Rastgele seçilen kelimeler. İstemediklerinin işaretini kaldır." : "Çalışmak istediğin kelimeleri seç.";
        document.getElementById('btn-prep-replace').classList.toggle('hidden', !isRandom);
        renderPrepList(isRandom);
        openLayer('prep', document.getElementById('session-prep-modal'));
    }

    function renderPrepList(selectAll = true) {
        const list = document.getElementById('prep-word-list');
        list.innerHTML = '';
        draftSessionCards.forEach((item, index) => {
            const row = document.createElement('div'); row.className = 'extracted-row';
            row.innerHTML = `
                <input type="checkbox" class="prep-checkbox" value="${item.id}" ${selectAll ? 'checked' : ''}>
                <div class="extracted-info">
                    <div><span class="ext-word tl">${U.wordHTML(item.frontWord, item.lang)}</span> <span class="ext-trans">${U.esc(item.backTranslation)}</span></div>
                </div>
            `;
            row.addEventListener('click', (e) => {
                if(e.target.type !== 'checkbox') { const cb = row.querySelector('.prep-checkbox'); cb.checked = !cb.checked; }
                syncPrepCheckbox();
            });
            row.querySelector('.prep-checkbox').addEventListener('change', syncPrepCheckbox);
            list.appendChild(row);
        });
        document.getElementById('chk-prep-select-all').checked = selectAll;
    }

    document.getElementById('chk-prep-select-all').addEventListener('change', (e) => {
        const checkboxes = document.querySelectorAll('.prep-checkbox');
        checkboxes.forEach(cb => cb.checked = e.target.checked);
    });

    function syncPrepCheckbox() {
        const all = document.querySelectorAll('.prep-checkbox');
        const checked = document.querySelectorAll('.prep-checkbox:checked');
        const chkAll = document.getElementById('chk-prep-select-all');
        if(all.length > 0) chkAll.checked = (all.length === checked.length);
        else chkAll.checked = false;
    }

    if(document.getElementById('btn-prep-replace')) {
        document.getElementById('btn-prep-replace').addEventListener('click', () => {
            const checkboxes = document.querySelectorAll('.prep-checkbox');
            const unselectedIndexes = [];
            checkboxes.forEach((cb, index) => { if (!cb.checked) unselectedIndexes.push(index); });

            if (unselectedIndexes.length === 0) { alert("Değiştirmek için bazı kelimelerin seçimini kaldırmalısınız."); return; }

            const currentIds = draftSessionCards.map(c => c.id);
            let availableWords = window.__app.getLangVault().filter(v => !currentIds.includes(v.id));

            if (availableWords.length === 0) { alert("Havuzda değiştirecek başka yeni kelime kalmadı!"); return; }

            availableWords = availableWords.sort(() => 0.5 - Math.random());

            unselectedIndexes.forEach(idx => {
                if (availableWords.length > 0) { draftSessionCards[idx] = availableWords.pop(); }
            });
            renderPrepList(true);
        });
    }

    document.getElementById('btn-prep-close').addEventListener('click', () => {
        closeLayer('prep');
    });

    document.getElementById('btn-prep-start').addEventListener('click', () => {
        const checkedBoxes = document.querySelectorAll('.prep-checkbox:checked');
        if (checkedBoxes.length === 0) { alert("En az bir kelime seçmelisin."); return; }
        
        const selectedIds = Array.from(checkedBoxes).map(cb => parseInt(cb.value));
        const finalSelection = draftSessionCards.filter(c => selectedIds.includes(c.id));

        closeLayer('prep');
        
        Study.open(finalSelection, { mode: prepMode });
    });

    // GEÇMİŞ OTURUMLAR MODALI
    document.getElementById('btn-open-past-sessions').addEventListener('click', () => {
        renderPastSessions(); 
        openLayer('pastSessions', document.getElementById('past-sessions-modal'));
    });
    document.getElementById('btn-close-past-sessions').addEventListener('click', () => { 
        closeLayer('pastSessions');
    });

    function renderPastSessions() {
        const container = document.getElementById('past-sessions-list');
        if (studySessionsVault.length === 0) {
            container.innerHTML = '<p class="muted center">Henüz tamamlanan çalışman yok.</p>'; return;
        }
        container.innerHTML = '';
        studySessionsVault.forEach(session => {
            const div = document.createElement('div'); div.className = 'session-history-item';
            div.innerHTML = `
                <div class="session-info">
                    <span class="session-date"><i class="fa-regular fa-calendar-check"></i> ${session.dateStr}</span>
                    <span class="session-count">${session.cards.length} Kelime</span>
                </div>
                <div style="display:flex; gap:5px;">
                    <button class="btn primary sm" onclick="startPastSession(${session.id})">Çalış</button>
                    <button class="icon-btn" aria-label="Sil" onclick="deletePastSession(${session.id})">${U.icon('trash-can')}</button>
                </div>
            `;
            container.appendChild(div);
        });
    }

    window.startPastSession = (id) => {
        const session = studySessionsVault.find(s => s.id === id);
        if (session) { 
            closeLayer('pastSessions');
            Study.open(session.cards, { mode: 'flashcards' });
        }
    };
    window.deletePastSession = async (id) => {
        if (await U.ask("Bu oturum geçmişinden kaldırılacak. Kelimelerin silinmez.", { title: "Oturumu sil?", yes: "Sil", danger: true })) {
            studySessionsVault = studySessionsVault.filter(s => s.id !== id);
            localStorage.setItem('dil_study_sessions', JSON.stringify(studySessionsVault)); renderPastSessions();
        }
    };

    // HAVUZ: kaydırarak Kelimeler / Notlar geçişi
    let touchstartX = 0; let touchendX = 0;
    const vocabTab = document.getElementById('tab-vocab');
    
    vocabTab.addEventListener('touchstart', e => { touchstartX = e.changedTouches[0].screenX; }, {passive: true});
    vocabTab.addEventListener('touchend', e => {
        
        // YENİ EKLENEN KOD: Eğer parmak bir not kutusunun veya tablonun içindeyse bizim sekme değiştirme kodumuzu çalıştırma.
        if (e.target.closest('.note-content-box') || e.target.closest('.table-responsive, .hscroll')) return;

        touchendX = e.changedTouches[0].screenX;
        const currentSubTab = document.querySelector('.sub-nav-btn.active').getAttribute('data-sub');
               
        {
            if (touchendX < touchstartX - 60) {
                if (currentSubTab === 'sub-kelimeler') document.querySelector('[data-sub="sub-notlar"]').click(); 
            }
            if (touchendX > touchstartX + 60) {
                if (currentSubTab === 'sub-notlar') document.querySelector('[data-sub="sub-kelimeler"]').click(); 
            }
        }
    }, {passive: true});

    // Öğrenme ilerlemesi de yedeğe girer
    const PROGRESS_KEYS = ['dil_srs', 'dil_daily', 'dil_mistakes', 'dil_level', 'dil_goal', 'dil_exam', 'dil_exam_log', 'dil_writing'];
    const restoreProgress = (pr, merge) => {
        if (!pr) return;
        PROGRESS_KEYS.forEach(k => {
            if (pr[k] === undefined || pr[k] === null) return;
            const old = localStorage.getItem(k);
            if (merge && old) {
                try { const a = JSON.parse(old), b = JSON.parse(pr[k]); if (a && b && typeof a === 'object' && !Array.isArray(a) && k !== 'dil_exam') localStorage.setItem(k, JSON.stringify({ ...b, ...a })); } catch (e) { }
            } else localStorage.setItem(k, pr[k]);
        });
    };

    document.getElementById('btn-export-vault').addEventListener('click', () => {
        const fullBackup = {
            vault: vault, storyVault: storyVault, aiCache: aiCache, chatHistoryVault: chatHistoryVault, notesVault: notesVault, studySessionsVault: studySessionsVault, progress: Object.fromEntries(PROGRESS_KEYS.map(k => [k, localStorage.getItem(k)]).filter(x => x[1] !== null)),
            settings: { nativeLang: nativeLang, studyLang: studyLang, theme: localStorage.getItem('dil_theme_class') || "" }
        };
        const url = URL.createObjectURL(new Blob([JSON.stringify(fullBackup)], { type: 'application/json' }));
        const a = document.createElement('a'); a.href = url; a.download = `dil_ai_yedek_${U.dkey()}.json`; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
        alert("Yedek indirildi. API anahtarın dosyaya yazılmadı.");
    });

    document.getElementById('import-vault').addEventListener('change', (event) => {
        const file = event.target.files[0]; if (!file) return;
        
        // YENİ: Checkbox işaretli mi kontrol et
        const mergeCheckbox = document.getElementById('chk-merge-backup');
        const isMerge = mergeCheckbox ? mergeCheckbox.checked : false; 
        
        const reader = new FileReader();
        reader.onload = async (e) => {
            try {
                const importedData = JSON.parse(e.target.result);
                
                if (Array.isArray(importedData)) {
                    // --- ESKİ TİP YEDEK YÜKLEME ---
                    if (await U.ask(isMerge ? "Yedekteki kelimeler mevcut kelimelerine eklenecek." : "Mevcut kelimelerin silinip yedektekiler yüklenecek.", { title: "Yedeği yükle?", yes: "Yükle", danger: !isMerge })) {
                        if (isMerge) {
                            importedData.forEach(item => {
                                // Aynı kelime havuzda yoksa ekle
                                if(!vault.some(v => v.frontWord.toLowerCase() === item.frontWord.toLowerCase())) vault.unshift(item);
                            });
                        } else {
                            vault = importedData;
                        }
                        saveVault(); if (window.renderPool) window.renderPool();
                        alert("Eski tip kelime yedeği başarıyla " + (isMerge ? "eklendi!" : "yüklendi!"));
                    }
                } else if (importedData.vault !== undefined) {
                    // --- YENİ TİP TAM YEDEK YÜKLEME ---
                    const confirmMsg = isMerge 
                        ? "Yedekteki veriler mevcut kayıtlarına eklenecek. Aynı kelime ve hikayeler atlanır."
                        : "Mevcut bütün verilerin silinecek ve yalnızca yedektekiler kalacak.";

                    if (await U.ask(confirmMsg, { title: 'Yedeği yükle?', yes: 'Yükle', danger: !isMerge })) {
                        if (isMerge) {
                            // 1. KELİME HAVUZUNU BİRLEŞTİR
                            const importedVault = importedData.vault || [];
                            importedVault.forEach(newCard => {
                                if(!vault.some(v => v.frontWord.toLowerCase() === newCard.frontWord.toLowerCase())) vault.unshift(newCard);
                            });
                            localStorage.setItem('myVault', JSON.stringify(vault));

                            // 2. HİKAYELERİ BİRLEŞTİR
                            const importedStories = importedData.storyVault || [];
                            importedStories.forEach(newStory => {
                                if(!storyVault.some(s => s.title === newStory.title)) storyVault.unshift(newStory);
                            });
                            localStorage.setItem('myStories', JSON.stringify(storyVault));

                            // 3. NOTLARI BİRLEŞTİR
                            const importedNotes = importedData.notesVault || [];
                            importedNotes.forEach(newNote => {
                                if(!notesVault.some(n => n.title === newNote.title)) notesVault.unshift(newNote);
                            });
                            localStorage.setItem('dil_notes', JSON.stringify(notesVault));

                            // 4. ÇALIŞMA GEÇMİŞİNİ BİRLEŞTİR
                            const importedSessions = importedData.studySessionsVault || [];
                            importedSessions.forEach(newSession => {
                                if(!studySessionsVault.some(s => s.id === newSession.id)) studySessionsVault.unshift(newSession);
                            });
                            localStorage.setItem('dil_study_sessions', JSON.stringify(studySessionsVault));

                            // 5. SOHBET VE ÖNBELLEĞİ BİRLEŞTİR (Mevcut olanı koruyup yeniyi üstüne ekler)
                            chatHistoryVault = { ...(importedData.chatHistoryVault || {}), ...chatHistoryVault };
                            localStorage.setItem('dil_chat_history', JSON.stringify(chatHistoryVault));
                            
                            aiCache = { ...(importedData.aiCache || {}), ...aiCache };
                            localStorage.setItem('dil_ai_cache', JSON.stringify(aiCache));

                            restoreProgress(importedData.progress, true);
                            alert("Yedek mevcut kayıtlarına eklendi.");
                            setTimeout(() => location.reload(), 700);

                        } else {
                            // TAMAMEN ÜZERİNE YAZ (ESKİ MANTIK)
                            localStorage.setItem('myVault', JSON.stringify(importedData.vault || []));
                            localStorage.setItem('myStories', JSON.stringify(importedData.storyVault || []));
                            localStorage.setItem('dil_ai_cache', JSON.stringify(importedData.aiCache || {}));
                            localStorage.setItem('dil_chat_history', JSON.stringify(importedData.chatHistoryVault || {}));
                            localStorage.setItem('dil_notes', JSON.stringify(importedData.notesVault || []));
                            localStorage.setItem('dil_study_sessions', JSON.stringify(importedData.studySessionsVault || []));
                            if (importedData.settings) {
                                if (importedData.settings.apiKeys) window.__app.setKeys([...API_KEYS, ...U.parseKeys(importedData.settings.apiKeys)].join(','));
                                localStorage.setItem('nativeLang', importedData.settings.nativeLang || "Türkçe");
                                localStorage.setItem('studyLang', importedData.settings.studyLang || "Almanca");
                                localStorage.setItem('dil_theme_class', importedData.settings.theme || "");
                            }
                            restoreProgress(importedData.progress, false);
                            alert("Yedek yüklendi."); 
                            setTimeout(() => location.reload(), 700); 
                        }
                    }
                } else { alert("Geçersiz yedek dosyası!"); }
            } catch(err) { alert("Dosya okuma hatası: " + err.message); }
            
            // YENİ: Kullanıcı aynı yedeği art arda iki kez seçebilsin diye dosya girdisini sıfırlıyoruz
            event.target.value = ''; 
        };
        reader.readAsText(file);
    });

});
