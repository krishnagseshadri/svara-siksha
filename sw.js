// Svara Śikṣā offline support. The app is one HTML file; keep a copy so it opens with no network.
// Pages: network first (always re-checked with the server, so every update arrives on the next open), cached copy when offline.
// The speech model for “Listen by words” (cache ss-speech-test) is kept by the app itself and never removed here.
// Fonts: cached the first time they load. The practice-log sync (script.google.com) is never cached;
// the app queues it and sends it when the network is back.
const CACHE = 'svara-v1';
const CORE = ['./', './index.html', './svara-siksha.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && !k.startsWith('ss-speech')).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
// the pages may use several processor cores for the speech model
const cores = res => { if (res.type === 'opaqueredirect' || res.redirected) return res; const h = new Headers(res.headers); h.set('Cross-Origin-Opener-Policy', 'same-origin'); h.set('Cross-Origin-Embedder-Policy', 'credentialless'); return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h }); };
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET') return;
  if (u.origin === location.origin && u.pathname.endsWith('/speech-live.html')) { e.respondWith(fetch(r, { cache: 'no-cache' }).then(cores)); return; }
  if (u.origin === location.origin) {
    e.respondWith(fetch(r, { cache: 'no-cache' }).then(res => { if (res.ok) { const cp = res.clone(); caches.open(CACHE).then(c => c.put(r, cp)); } return res; })
      .catch(() => caches.match(r, { ignoreSearch: true }).then(m => m || caches.match('./index.html'))).then(res => r.mode === 'navigate' && res ? cores(res) : res));
  } else if (/fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) {
    e.respondWith(caches.open(CACHE).then(c => c.match(r).then(m => { const f = fetch(r).then(res => { if (res.ok || res.type === 'opaque') c.put(r, res.clone()); return res; }).catch(() => m); return m || f; })));
  }
});
