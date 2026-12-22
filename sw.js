// LundenOS offline shell. Network first with a short wait, saved copy as the
// fallback. It answers only for files inside this app's own folder, and opens,
// fills and deletes only caches whose names start with "lundenos-". The other
// apps at this address have their own workers and caches; this never touches them.
const PREFIX = 'lundenos-';
const CACHE = `${PREFIX}check-v1`;       // bump on every deploy that changes a file below
const SHELL = ['./', './style.css', './app.js', './store.js', './code.js', './twist.js', './twist-ui.js', './gfx.js', './favicon.png'];
const TIMEOUT_MS = 3500;
const scoped = (p) => new URL(p, self.registration.scope).href;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((p) => new Request(scoped(p), { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((names) => Promise.all(names.filter((n) => n.startsWith(PREFIX) && n !== CACHE).map((n) => caches.delete(n)))));
});
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || !req.url.startsWith(self.registration.scope)) return;
  event.respondWith(answer(event));
});
async function answer(event) {
  const req = event.request, page = req.mode === 'navigate';
  const key = page && new URL(req.url).pathname === new URL(self.registration.scope).pathname ? scoped('./') : req.url;
  try {
    const res = await Promise.race([fetch(req, page ? undefined : { cache: 'no-cache' }), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), TIMEOUT_MS))]);
    if (res.ok && SHELL.some((p) => scoped(p) === key)) { const copy = res.clone(); event.waitUntil(caches.open(CACHE).then((c) => c.put(key, copy)).catch(() => {})); }
    return res;
  } catch {
    return (await (await caches.open(CACHE)).match(key, { ignoreSearch: true })) || Response.error();
  }
}
