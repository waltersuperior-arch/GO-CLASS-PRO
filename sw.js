const CACHE_NAME = 'go-class-v1.3-cache-15';
const APP_SHELL = [
  './',
  './index.html',
  './styles.css',
  './manifest.webmanifest',
  './assets/icon.svg',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/ibc-logo.png',
  './assets/listen.mp3',
  './assets/listen-hola.mp3',
  './assets/listen-escuchame.mp3',
  './assets/listen-mira.mp3',
  './assets/listen-listo.mp3',
  './assets/listen-genial.mp3',
  './assets/hero-classroom.svg',
  './js/icons.js',
  './js/qr.js',
  './js/jsqr.min.js',
  './js/time-engine.js',
  './js/file-store.js',
  './js/data-adapter.js',
  './js/gemini-adapter.js',
  './js/schedule-generator.js',
  './js/print-export.js',
  './js/views-admin.js',
  './js/listen-mascot.js',
  './js/views-wizard.js',
  './js/views-schedule.js',
  './js/views-director.js',
  './js/views-teacher.js',
  './js/views-student.js',
  './js/app.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      cache.addAll(APP_SHELL.map((u) => new Request(u, { cache: 'reload' })))
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) {
    // External APIs (Supabase / Google Gemini / OAuth) always hit network
    return;
  }

  const isHtmlNav =
    request.mode === 'navigate' ||
    url.pathname.endsWith('/') ||
    url.pathname.endsWith('/index.html');

  if (isHtmlNav) {
    // HTML: network-first so new app versions (?v=N) arrive cleanly
    event.respondWith(
      fetch(request, { cache: 'no-cache' })
        .then((response) => {
          if (response && response.status === 200) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.match(request))
    );
    return;
  }

  // Static versioned assets: cache-first to minimize mobile data usage
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response && response.status === 200) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      });
    })
  );
});
