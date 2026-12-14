// Fateh POS — simpan fail app dalam peranti supaya boleh dibuka tanpa internet.
// Bila upload versi baru ke GitHub, tukar nombor versi di bawah (v1 → v2 → v3 ...).
const CACHE = 'fateh-pos-v2';
const FILES = ['./', './index.html', './app.js', './config.js', './manifest.json', './logo.png', './logored.png',
  './icon-180.png', './icon-192.png', './icon-512.png', './fonts/Poppins-Medium.ttf', './fonts/Poppins-Bold.ttf'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)));
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== CACHE).map(x => caches.delete(x)))));
  self.clients.claim();
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // Supabase terus ke internet
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(hit => {
    const net = fetch(e.request).then(res => {
      if (res && res.ok) { const c = res.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); }
      return res;
    }).catch(() => hit);
    return hit || net;
  }));
});
