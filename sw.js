const CACHE = 'dil-ai-v31';
const V = '?v=31';
// İlk kurulumda hepsi önbelleğe alınır; uygulama internetsiz de açılır
const CORE = ['./', 'index.html', 'style.css' + V, 'core.js' + V, 'app.js' + V, 'extras.js' + V, 'study.js' + V, 'pro.js' + V, 'manifest.json', 'icon-192.png', 'vendor/icons.css' + V,
    'vendor/fa-solid-900.woff2', 'vendor/fa-regular-400.woff2', 'vendor/figtree-latin-wght-normal.woff2', 'vendor/figtree-latin-ext-wght-normal.woff2', 'vendor/literata-latin-wght-normal.woff2', 'vendor/literata-latin-ext-wght-normal.woff2',
    ...['de-a1', 'de-a2', 'de-b1', 'de-b2', 'en-a1', 'en-a2', 'en-b1', 'en-b2', 'es-a1', 'fr-a1'].map(p => 'packs/' + p + '.json')];

self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => Promise.all(CORE.map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => null)))).then(() => self.skipWaiting())));

self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('dil-ai-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));

// Önce ağ (en güncel sürüm); ağ yoksa ya da 4 saniyede gelmezse önbellek
self.addEventListener('fetch', e => {
    const req = e.request;
    if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
    e.respondWith((async () => {
        const net = fetch(req).then(r => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(req, copy)); } return r; });
        const hit = await caches.match(req) || await caches.match(req, { ignoreSearch: true });
        if (!hit) return net;
        net.catch(() => {});
        return Promise.race([net.catch(() => hit), new Promise(r => setTimeout(() => r(hit), 4000))]);
    })());
});
