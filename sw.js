// LundenOS offline. The saved copy answers first, so a return is quick on any
// connection; a new version is fetched whole in the background and is used from
// the next start. Only this folder, and only caches named "lundenos-", are ever
// touched: the separate apps at this address have their own.
// The next three lines are written by tools/build.mjs.
/* BUILD */ const VERSION = '93e34a1737';
const FILES = ["./","./shell.css","./shell.js","./scope.js","./data.js","./rest.js","./home.js","./ring.js","./twist.js","./apps.js","./arc.js","./font/los.woff2","./favicon.png","./in/status-line.js","./in/notes.js","./in/notes/app.css"];
const ART = ["./in/notes/art/drop.webp","./in/notes/art/orb-0.webp","./in/notes/art/orb-1.webp","./in/notes/art/orb-2.webp","./in/notes/art/orb-3.webp","./in/notes/art/orb-4.webp","./in/notes/art/orb-5.webp","./in/notes/art/orb-6.webp","./in/notes/art/orb-7.webp"]; /* END */

const PREFIX = 'lundenos-';
const CACHE = PREFIX + VERSION;
const ROOT = self.registration.scope;
const STUDIO = new URL(ROOT).pathname.startsWith('/apps/');   // in the studio's twin, always show the newest edit
const at = (p) => new URL(p, ROOT).href;
const fresh = (p) => new Request(at(p), { cache: 'reload' });

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(FILES.map(fresh));
    // Pictures don't hold an update back; any that fail are kept when first asked for.
    Promise.allSettled(ART.map((p) => cache.add(fresh(p))));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const n of await caches.keys()) if (n.startsWith(PREFIX) && n !== CACHE) await caches.delete(n);
  })());
});
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method === 'GET' && req.url.startsWith(ROOT)) event.respondWith(answer(event));
});

async function answer(event) {
  const url = event.request.url.replace(/[?#].*$/, '');
  const known = url === ROOT || url === at('index.html') ? ROOT : url;
  const cache = await caches.open(CACHE);
  const hit = await cache.match(known);
  if (hit && !STUDIO) return hit;
  try {
    const res = await fetch(event.request);
    if (res.ok && ART.some((p) => at(p) === known)) event.waitUntil(cache.put(known, res.clone()).catch(() => {}));
    return res;
  } catch (e) { if (hit) return hit; throw e; }
}
