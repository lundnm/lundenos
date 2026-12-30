// LundenOS offline. The saved copy answers first, so a return is quick on any
// connection; a new version is fetched whole in the background and is used from
// the next start. Only this folder, and only caches named "lundenos-", are ever
// touched: the separate apps at this address have their own.
// Gallery's films, and the openings of Drinks and Laser, are big. They are never
// fetched ahead: each is kept when it is first asked for, in its app's own store,
// which an update leaves alone unless that very art has changed.
// The next lines are written by tools/build.mjs.
/* BUILD */ const VERSION = '52a205a4a6';
const FILES = ["./","./shell.css","./shell.js","./scope.js","./data.js","./rest.js","./home.js","./morning.js","./morning-words.js","./calm.js","./piece.js","./ring.js","./twist.js","./apps.js","./arc.js","./link.js","./claude.js","./claude.css","./books.js","./books.css","./scores-feed.js","./scores.js","./scores.css","./scores-find.js","./scores-teams.js","./font/los.woff2","./favicon.png","./in/status-line.js","./in/notes.js","./in/notes/app.css","./in/gallery.js","./in/gallery/app.css","./in/calc.js","./in/calc/app.css","./in/drinks.js","./in/drinks/app.css","./in/laser.js","./in/laser/app.css"];
const ART = ["./in/drinks/fonts/dc-display.woff2","./in/drinks/fonts/dc-sans.woff2","./in/laser/holo-font.woff2","./in/laser/sfx-burst.ogg","./in/laser/sfx-hit.ogg","./in/laser/sfx-laser.ogg","./in/notes/art/drop.webp","./in/notes/art/orb-0.webp","./in/notes/art/orb-1.webp","./in/notes/art/orb-2.webp","./in/notes/art/orb-3.webp","./in/notes/art/orb-4.webp","./in/notes/art/orb-5.webp","./in/notes/art/orb-6.webp","./in/notes/art/orb-7.webp","./piece/beer.json","./piece/beer.webp","./piece/campfire.json","./piece/campfire.webp","./piece/cigarette-ring.webp","./piece/cigarette.json","./piece/cigarette.webp","./piece/cocktail.json","./piece/cocktail.webp","./piece/disco-ball.json","./piece/disco-ball.webp","./piece/fireplace.json","./piece/fireplace.webp","./piece/fireworks.json","./piece/fireworks.webp","./piece/fish-tank.json","./piece/fish-tank.webp","./piece/hologram.json","./piece/hologram.webp","./piece/neon-tokyo.json","./piece/neon-tokyo.webp","./piece/night-city.json","./piece/night-city.webp","./piece/ocean.json","./piece/ocean.webp","./piece/slot-machines.json","./piece/slot-machines.webp","./piece/snow-globe.json","./piece/snow-globe.webp","./piece/tree.json","./piece/tree.webp"];
const HEAVY = [{"v":"9b4ff6d61b","files":["./in/gallery/art3d/cocktail.reel","./in/gallery/art3d/disco-ball.reel","./in/gallery/art3d/fireplace.reel","./in/gallery/art3d/hologram.reel","./in/gallery/art3d/posters.webp","./in/gallery/art3d/snow-globe.reel","./in/gallery/art3d/tree.reel"]},{"v":"c40f577e54","files":["./in/drinks/intro/back0.webp","./in/drinks/intro/back1.webp","./in/drinks/intro/back2.webp","./in/drinks/intro/back3.webp","./in/drinks/intro/back4.webp","./in/drinks/intro/fore0.webp","./in/drinks/intro/fore1.webp","./in/drinks/intro/fore2.webp","./in/drinks/intro/fore3.webp","./in/drinks/intro/fore4.webp","./in/drinks/intro/head.webp","./in/drinks/intro/mid0.webp","./in/drinks/intro/mid1.webp","./in/drinks/intro/mid2.webp","./in/drinks/intro/mid3.webp","./in/drinks/intro/mid4.webp","./in/drinks/intro/strips.webp"]},{"v":"d984aa91cb","files":["./in/laser/art/bay.webp","./in/laser/art/cab-base.webp","./in/laser/art/cab-earthl.webp","./in/laser/art/cab-earthr.webp","./in/laser/art/cab-fire.webp","./in/laser/art/cab-lit.webp","./in/laser/art/cab-sun.webp","./in/laser/art/earth-cloud.webp","./in/laser/art/earth-dawn.webp","./in/laser/art/earth.webp","./in/laser/art/hatch.webp","./in/laser/art/hull.webp","./in/laser/art/tower.webp","./in/laser/art/vapour.webp","./in/laser/intro.ogg"]}]; /* END */

const PREFIX = 'lundenos-';
const CACHE = PREFIX + VERSION;
const ROOT = self.registration.scope;
const STUDIO = new URL(ROOT).pathname.startsWith('/apps/');   // in the studio's twin, always show the newest edit
const at = (p) => new URL(p, ROOT).href;
const KEEPS = HEAVY.map((h) => `${PREFIX}art-${h.v}`);
const storeOf = (url) => KEEPS[HEAVY.findIndex((h) => h.files.some((p) => at(p) === url))];   // its store's name, or undefined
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
// Some of that art has changed: fetch again what he had of it, and only that.
async function carry() {
  const olds = (await caches.keys()).filter((n) => n.startsWith(`${PREFIX}art-`) && !KEEPS.includes(n));
  for (const n of olds) {
    const left = await Promise.allSettled((await (await caches.open(n)).keys()).map(async ({ url }) => {
      const to = storeOf(url); if (!to) return;
      const now = await caches.open(to); if (!(await now.match(url))) await now.add(new Request(url, { cache: 'reload' }));
    }));
    if (left.every((x) => x.status === 'fulfilled')) await caches.delete(n);   // offline: the old ones still serve, see answer()
  }
}
self.addEventListener('message', (event) => {   // Home, about the piece in the ring (or none)
  if (!event.data || !('keep' in event.data)) return;
  const url = event.data.keep, to = storeOf(url);
  event.waitUntil((async () => { await carry().catch(() => {}); if (!to) return; const c = await caches.open(to); if (!(await c.match(url))) await c.add(url).catch(() => {}); })());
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
  const to = storeOf(known), keep = to && await caches.open(to);
  const hit = await (keep || cache).match(known);
  if (hit && !STUDIO) return hit;
  try {
    const res = await fetch(keep ? known : event.request);      // whole, even if a player asks for a part of a sound
    if (res.ok && keep) event.waitUntil(keep.put(known, res.clone()).catch(() => {}));
    else if (res.ok && ART.some((p) => at(p) === known)) event.waitUntil(cache.put(known, res.clone()).catch(() => {}));
    return res;
  } catch (e) { const old = hit || (keep && await caches.match(known)); if (old) return old; throw e; }
}
