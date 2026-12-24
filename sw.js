// LundenOS offline. The saved copy answers first, so a return is quick on any
// connection; a new version is fetched whole in the background and is used from
// the next start. Only this folder, and only caches named "lundenos-", are ever
// touched: the separate apps at this address have their own.
// Gallery's films are big. They are never fetched ahead: one is kept when it is
// first asked for, in a store of its own that an update leaves alone.
// The next lines are written by tools/build.mjs.
/* BUILD */ const VERSION = '9a6db91941';
const FILES = ["./","./shell.css","./shell.js","./scope.js","./data.js","./rest.js","./home.js","./calm.js","./piece.js","./ring.js","./twist.js","./apps.js","./arc.js","./font/los.woff2","./favicon.png","./in/status-line.js","./in/notes.js","./in/notes/app.css","./in/gallery.js","./in/gallery/app.css"];
const ART = ["./in/notes/art/drop.webp","./in/notes/art/orb-0.webp","./in/notes/art/orb-1.webp","./in/notes/art/orb-2.webp","./in/notes/art/orb-3.webp","./in/notes/art/orb-4.webp","./in/notes/art/orb-5.webp","./in/notes/art/orb-6.webp","./in/notes/art/orb-7.webp","./piece/beer.json","./piece/beer.webp","./piece/campfire.json","./piece/campfire.webp","./piece/cigarette-ring.webp","./piece/cigarette.json","./piece/cigarette.webp","./piece/cocktail.json","./piece/cocktail.webp","./piece/disco-ball.json","./piece/disco-ball.webp","./piece/fireplace.json","./piece/fireplace.webp","./piece/fireworks.json","./piece/fireworks.webp","./piece/fish-tank.json","./piece/fish-tank.webp","./piece/hologram.json","./piece/hologram.webp","./piece/neon-tokyo.json","./piece/neon-tokyo.webp","./piece/night-city.json","./piece/night-city.webp","./piece/ocean.json","./piece/ocean.webp","./piece/slot-machines.json","./piece/slot-machines.webp","./piece/snow-globe.json","./piece/snow-globe.webp","./piece/tree.json","./piece/tree.webp"];
const HEAVY = ["./in/gallery/art3d/cocktail.reel","./in/gallery/art3d/disco-ball.reel","./in/gallery/art3d/fireplace.reel","./in/gallery/art3d/hologram.reel","./in/gallery/art3d/posters.webp","./in/gallery/art3d/snow-globe.reel","./in/gallery/art3d/tree.reel"], HEAVY_VERSION = '9b4ff6d61b'; /* END */

const PREFIX = 'lundenos-';
const CACHE = PREFIX + VERSION;
const KEEP = `${PREFIX}art-${HEAVY_VERSION}`;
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
// The films themselves have changed: fetch again the ones he had, and only those.
async function carry() {
  const olds = (await caches.keys()).filter((n) => n.startsWith(`${PREFIX}art-`) && n !== KEEP);
  if (!olds.length) return;
  const now = await caches.open(KEEP), had = new Set();
  for (const n of olds) for (const r of await (await caches.open(n)).keys()) had.add(r.url);
  const left = await Promise.allSettled([...had].filter((u) => HEAVY.some((p) => at(p) === u)).map((u) => now.add(new Request(u, { cache: 'reload' }))));
  if (left.every((x) => x.status === 'fulfilled')) for (const n of olds) await caches.delete(n);   // offline: the old ones still serve, see answer()
}
self.addEventListener('message', (event) => {   // Home, about the piece in the ring
  const url = event.data?.keep; if (!HEAVY.some((p) => at(p) === url)) return;
  event.waitUntil((async () => { await carry().catch(() => {}); const c = await caches.open(KEEP); if (!(await c.match(url))) await c.add(url).catch(() => {}); })());
});
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const n of await caches.keys()) if (n.startsWith(PREFIX) && n !== CACHE && !n.startsWith(`${PREFIX}art-`)) await caches.delete(n);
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
  const heavy = HEAVY.some((p) => at(p) === known), keep = heavy && await caches.open(KEEP);
  const hit = heavy ? await keep.match(known) || await caches.match(known) : await cache.match(known);
  if (hit && !STUDIO) return hit;
  try {
    const res = await fetch(event.request);
    if (res.ok && heavy) event.waitUntil(keep.put(known, res.clone()).catch(() => {}));
    else if (res.ok && ART.some((p) => at(p) === known)) event.waitUntil(cache.put(known, res.clone()).catch(() => {}));
    return res;
  } catch (e) { if (hit) return hit; throw e; }
}
