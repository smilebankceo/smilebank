const CACHE_NAME = 'kb-lite-app-v1';
const urlsToCache = [
  '/kb-lite/',
  '/kb-lite/index.html',
  '/kb-lite/main.js',
  '/kb-lite/styles.css',
  '/kb-lite/manifest.json',
  '/kb-lite/jeonse-detail.html',
  '/kb/icon-192.png',
  '/kb/icon-512.png',
  '/kb/logo.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(urlsToCache))
      .catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames
          .filter((name) => name !== CACHE_NAME)
          .map((name) => caches.delete(name))
      );
    })
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  try {
    const url = new URL(event.request.url);
    if (url.protocol === 'chrome-extension:' || url.protocol === 'chrome:' || url.protocol === 'about:' || url.protocol === 'moz-extension:') return;
  } catch (e) {
    return;
  }
  if (event.request.method !== 'GET') return;
  if (!event.request.url.startsWith('http://') && !event.request.url.startsWith('https://')) return;

  event.respondWith(
    caches.match(event.request).then((response) => {
      if (response) return response;
      return fetch(event.request).then((res) => {
        if (!res || res.status !== 200 || res.type !== 'basic') return res;
        const clone = res.clone();
        caches.open(CACHE_NAME).then((cache) => {
          try { cache.put(event.request, clone); } catch () {}
        }).catch(() => {});
        return res;
      }).catch(() => new Response('Network error', { status: 408 }));
    })
  );
});
