// Lets phones install the app (Samsung Internet asks for a service worker) and open it without a connection.
// Always asks the network first, so an update is never hidden behind an old copy; the saved copy is only the fallback.
const CACHE = 'palimpsest-page-v1';
const FONTS = ['https://fonts.googleapis.com', 'https://fonts.gstatic.com'];

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  const own = url.href.startsWith(self.registration.scope);
  if (req.method !== 'GET' || req.headers.has('range') || !(own || FONTS.includes(url.origin)) || url.pathname.endsWith('/version.json')) return;
  // Every page address (with or without "?…") is the same page, kept once.
  const key = req.mode === 'navigate' ? self.registration.scope : req;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // Built files and font files have their version in the name, so a saved one is always right.
    const fixed = url.origin === FONTS[1] || (own && url.pathname.includes('/assets/'));
    const kept = fixed ? await cache.match(key) : undefined;
    if (kept) return kept;
    try {
      const res = await fetch(req);
      if (res.ok || res.type === 'opaque') e.waitUntil(keep(cache, key, url, res.clone()));
      return res;
    } catch (err) {
      const old = await cache.match(key);
      if (old) return old;
      throw err;
    }
  })());
});

/** Save a copy, and drop the earlier versions of the app's script and styles. */
async function keep(cache, key, url, res) {
  await cache.put(key, res);
  const built = /\/assets\/index-[^/]+(\.js|\.css)$/.exec(url.pathname);
  if (!built) return;
  for (const r of await cache.keys()) {
    const p = new URL(r.url).pathname;
    if (p !== url.pathname && /\/assets\/index-[^/]+$/.test(p) && p.endsWith(built[1])) await cache.delete(r);
  }
}
