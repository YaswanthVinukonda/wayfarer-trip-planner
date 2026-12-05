/* Wayfarer offline support: app shell cached on install; maps, photos and libraries cached as you use them. */
const SHELL = 'wayfarer-shell-v4', RUNTIME = 'wayfarer-runtime-v1';
const FILES = ['./', 'index.html', 'styles.css', 'core.js', 'import.js', 'app.js', 'trips.js', 'manifest.webmanifest', 'icon.svg'];
self.addEventListener('install', e => { e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== SHELL && k !== RUNTIME).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
const CACHEABLE = /(basemaps\.cartocdn\.com|cdnjs\.cloudflare\.com|fonts\.(googleapis|gstatic)\.com|upload\.wikimedia\.org)/;
async function trim(cache, max) { const keys = await cache.keys(); for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i]); }
self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === location.origin) {
    // network first for the app itself, so updates arrive; cache when offline
    e.respondWith(fetch(req).then(r => { const copy = r.clone(); caches.open(SHELL).then(c => c.put(req, copy)); return r; }).catch(() => caches.match(req).then(r => r || caches.match('index.html'))));
    return;
  }
  if (CACHEABLE.test(url.hostname)) {
    e.respondWith(caches.open(RUNTIME).then(async c => {
      const hit = await c.match(req);
      const net = fetch(req).then(r => { if (r.ok || r.type === 'opaque') { c.put(req, r.clone()); trim(c, 600); } return r; }).catch(() => hit);
      return hit || net;
    }));
  }
});
