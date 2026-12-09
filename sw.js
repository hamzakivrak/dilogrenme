const CACHE_NAME = 'dil-ai-v6';

// Çekirdek dosyalar: ilk kurulumda önbelleğe alınır, böylece uygulama çevrimdışı da açılır.
const CORE = [
    './', 'index.html', 'style.css', 'extras.css', 'pro.css',
    'app.js', 'extras.js', 'pro.js', 'manifest.json', 'icon-192.png'
];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) =>
            // Tek bir dosya hata verse bile kurulum bozulmasın
            Promise.all(CORE.map((u) => cache.add(u).catch(() => null)))
        ).then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((cacheNames) => {
            return Promise.all(
                cacheNames.map((cacheName) => {
                    if (cacheName !== CACHE_NAME) {
                        return caches.delete(cacheName);
                    }
                })
            );
        }).then(() => self.clients.claim())
    );
});

// AĞ-ÖNCELİKLİ (Network-First) STRATEJİ: Her zaman en güncel kodu çeker, internet yoksa önbelleği kullanır.
self.addEventListener('fetch', (event) => {
    const req = event.request;
    // Sadece GET istekleri; Gemini API (POST) ve diğer API çağrıları SW'ye hiç girmesin
    if (req.method !== 'GET' || req.url.includes('generativelanguage.googleapis.com')) return;

    event.respondWith(
        fetch(req).then((response) => {
            if (response && (response.ok || response.type === 'opaque')) {
                const copy = response.clone();
                caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
            }
            return response;
        }).catch(() => {
            // Sadece internet yoksa hafızadan kullan (?v=21 gibi sürüm eklerini yok say)
            return caches.match(req, { ignoreSearch: true });
        })
    );
});
