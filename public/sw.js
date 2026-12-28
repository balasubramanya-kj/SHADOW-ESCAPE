// SHADOW ESCAPE service worker — versioned cache, tolerant install.
const VERSION = '2.4.0';
const CACHE = 'shadow-escape-v' + VERSION;
const ASSETS = [
  '.', 'index.html', 'css/style.css?v=' + VERSION, 'manifest.webmanifest',
  'icons/icon.svg',
  'js/main.js?v=' + VERSION, 'js/game.js', 'js/world.js', 'js/monster.js',
  'js/data.js', 'js/audio.js', 'js/network.js', 'js/progression.js',
];
self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // Cache individually so one failure never blocks install/activation.
    await Promise.allSettled(ASSETS.map(a => cache.add(a)));
    self.skipWaiting();
  })());
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  // Never cache multiplayer/API traffic.
  if (url.pathname.startsWith('/socket.io') || url.pathname.startsWith('/api') || url.pathname === '/health') return;
  if (e.request.method !== 'GET') return;
  e.respondWith((async () => {
    try {
      const fresh = await fetch(e.request);
      if (fresh.ok && url.origin === location.origin) {
        const cache = await caches.open(CACHE);
        cache.put(e.request, fresh.clone());
      }
      return fresh;
    } catch {
      const cached = await caches.match(e.request, { ignoreSearch: true });
      if (cached) return cached;
      if (e.request.mode === 'navigate') return caches.match('index.html');
      throw new Error('offline');
    }
  })());
});
