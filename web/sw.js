// Offline režim: nejdřív síť (ať jsou písně aktuální), při slabém signálu po 3 s mezipaměť.
const CACHE = 'zpevnik-__BUILT__';
const SHELL = [
  './', 'app.css', 'songs.json', 'manifest.webmanifest',
  'js/app.js', 'js/akordy.js', 'js/sazba.js', 'js/ulozeni.js', 'js/sync.js', 'js/qrcode.js',
  'icons/icon.svg', 'icons/icon-192.png',
  ...['courier-prime-latin-400', 'courier-prime-latin-700', 'courier-prime-latin-ext-400', 'courier-prime-latin-ext-700', 'alfa-slab-one-latin-400', 'alfa-slab-one-latin-ext-400'].map((f) => `fonts/${f}-normal.woff2`),
];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })));
    const { images } = await (await c.match('songs.json')).json();
    await Promise.allSettled(images.map((i) => c.add('pisne/' + i.split('/').map(encodeURIComponent).join('/'))));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('zpevnik-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(e.request, { ignoreSearch: true });
    if (hit && /\/(pisne|fonts|icons)\//.test(url.pathname)) return hit;
    const net = fetch(e.request, { cache: 'no-cache' }).then((r) => {
      if (r.ok) cache.put(e.request, r.clone());
      return r;
    });
    if (!hit) return net;
    net.catch(() => {});
    return Promise.race([
      net.then((r) => (r.ok ? r : hit)).catch(() => hit),
      new Promise((ok) => setTimeout(ok, 3000, hit)),
    ]);
  })());
});
