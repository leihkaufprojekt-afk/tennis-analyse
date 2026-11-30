// Service Worker: zuerst aus dem Netz laden (damit Änderungen sofort ankommen),
// ohne Internet die gespeicherte Version verwenden.
const CACHE = 'tennis-analyse-v7';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'manifest.webmanifest',
               'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || !req.url.startsWith(self.location.origin)) return;
  // cache: 'no-cache' = beim Server nachfragen, ob es eine neue Version gibt
  // (sonst würde das iPhone bis zu 10 Minuten eine alte Kopie zeigen)
  e.respondWith(
    fetch(req.url, { cache: 'no-cache' })
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy));
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }))
  );
});
