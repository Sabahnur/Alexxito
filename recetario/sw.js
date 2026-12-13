// Service worker: guarda la app para que funcione sin conexión.
const CACHE = 'recetario-v2';
const SHELL = [
  './', './index.html', './styles.css', './manifest.webmanifest',
  './js/app.js', './js/db.js', './js/parser.js', './js/store.js', './js/firebase-config.js',
  './vendor/firebase.js',
  './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // Red primero (para recibir actualizaciones), caché si no hay conexión.
  // Las peticiones de "Compartir" (?share=…) se sirven con la página principal.
  const key = url.searchParams.has('share') ? './index.html' : e.request;
  e.respondWith(
    fetch(e.request)
      .then(res => {
        if (res.ok && !url.searchParams.has('share')) {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(e.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(key, { ignoreSearch: true })),
  );
});
