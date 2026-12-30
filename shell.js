// LundenOS: one page, one thing in front at a time, one Back.
//
// History, at most five entries: Home, then the app, then up to two steps of
// the app's own. Every entry is made here, on the page's own history, so the
// glasses see ordinary Back steps. An app's own state rides inside ours.
//
// Leaving the glasses app starts this page over, so each start opens the app he
// was last in, with Home already one Back behind it.
import { runApp } from './scope.js';
import { APPS, app, MARK } from './apps.js';
import * as data from './data.js';
import { peek, waiting } from './link.js';
import { battery as used, chosen, hello, home, reduced, ringTimes, starts } from './home.js';
import { filmOf, loadPiece } from './piece.js';
import { createRest } from './rest.js';
import * as scores from './scores-feed.js';
import { PLACES, warm } from './ring.js';

const T0 = performance.now();
let front = null;                              // { kind: 'home'|'app'|'hello'|'starts', id, run, app }
let depth = 0;                                 // Back steps between here and Home
let ring = null, homeOver = null, homeBusy = null;   // Home's ring; what ends its wrist sensor; is he turning it
let strayed = false;                           // rest is taking him Home, so the Back it makes isn't his
let calm = null;                               // Home's way to idle and dark (home.js, calm.js)
let arriving = null, ringScale = 0;            // the piece he just picked or took away in Gallery; the display's scale
const parked = new Map();                      // apps he left in the middle of something (a Laser run), paused
let shown = 0, pressIn = -1;                   // which showing the press that is down began in (a number: it must not keep an old app in memory)
let dawning = false, lastDawn = null;          // the morning is about to play; its last picture
let opening = false;                           // a glyph is growing: nothing else may start

// ------------------------------------------------------------------ the quiet record
// Starts, returns and battery, kept on these glasses only (see BUILD_NOTES).
let battery = null;
const low = () => !!battery && battery.level < 0.2;
const level = () => (battery ? Math.round(battery.level * 100) : undefined);
function log(e, more) {
  const list = data.getJson('log') || [];
  list.push({ t: Date.now(), e, b: level(), c: battery?.charging || undefined, ...more });
  data.trySet('log', JSON.stringify(list.slice(-400)));
}

// ------------------------------------------------------------------ rest (made first, so it meets every press first)
const MINUTE = 60000;
const busy = () => opening || dawning || (front?.kind === 'home' && homeBusy?.()) || !front || !!front.app?.busy?.(front.run.window);
const rest = createRest({
  limit: () => (front?.kind === 'home' ? 1 : front?.app?.rest || 3) * MINUTE,
  busy,
  holds: () => !!front?.app?.holds?.(front.run.window),
  home: () => { strayed = true; setTimeout(() => { strayed = false; }, 2000); history.go(-Math.max(1, depth)); },
  pause: () => front.run.pause(),
  resume: () => front?.run.resume(),
  lamp: () => (waiting().n ? MARK[waiting().need ? 'needs' : 'replied'] : ''), minute: peek,
  woke: () => setTimeout(greet, 0),
  log, beat: data.seen, calm: () => (front?.kind === 'home' ? calm : null),
  time() {
    const fixed = /^\d{1,2}:\d{2}$/.exec(new URLSearchParams(location.search).get('statusClock') || data.get('status-clock') || '');
    const d = new Date(), [h, m] = fixed ? fixed[0].split(':').map(Number) : [d.getHours(), d.getMinutes()];
    return `${h % 12 || 12}:${String(m).padStart(2, '0')}`;
  },
});

// ------------------------------------------------------------------ what is in front
const css = {};                                // each app's stylesheet applies only while it is in front
const loading = {};
function bring(id) {
  return loading[id] ||= app(id)?.own ? bringOwn(id) : new Promise((ok, no) => {
    const link = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: `./in/${id}/app.css`, media: 'not all' });
    const js = Object.assign(document.createElement('script'), { src: `./in/${id}.js` });
    const failed = () => { delete loading[id]; link.remove(); js.remove(); no(new Error(id)); };
    let left = 2; const one = () => { if (!--left) window.__losApps?.[id] ? ok() : failed(); };   // it arrived, but is it whole?
    link.onload = js.onload = one;
    link.onerror = js.onerror = failed;
    css[id] = link;
    document.head.append(link, js);
  });
}

async function bringOwn(id) {
  const link = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: `./${id}.css`, media: 'not all' });
  try {
    const seen = new Promise((ok, no) => { link.onload = ok; link.onerror = no; }); document.head.append(link);
    const [it] = await Promise.all([import(`./${id}.js`), seen]); css[id] = link; (window.__losApps ||= {})[id] = it;
  } catch (e) { delete loading[id]; link.remove(); throw e; }
}

const state = (id, d, s = null) => ({ los: 1, id, d, s });
const ours = () => (history.state?.los ? history.state : null);
const historyFor = (id) => ({
  pushState(s) { depth++; history.pushState(state(id, depth, s), ''); },
  replaceState(s) { history.replaceState(state(id, depth, s), ''); },
  back: () => history.back(), forward: () => history.forward(), go: (n) => history.go(n),
  get state() { return ours()?.id === id ? ours().s : null; },
  get length() { return history.length; },
});

let noLocation = false;                        // one location question for all of LundenOS
const geolocation = navigator.geolocation && {
  getCurrentPosition(ok, no, o) {
    if (noLocation) { no?.({ code: 1 }); return; }
    navigator.geolocation.getCurrentPosition(ok, (e) => { if (e?.code === 1) noLocation = true; no?.(e); }, o);
  },
  watchPosition: (...a) => navigator.geolocation.watchPosition(...a),
  clearWatch: (id) => navigator.geolocation.clearWatch(id),
};

function clear() {
  if (!front) return;
  try { front.app?.leave?.(front.run.window); } catch (e) { reportError(e); }
  if (front.kind === 'home') { homeOver?.(); calm?.leave(); homeOver = homeBusy = calm = null; }
  const a = front.app;
  if (a?.stay) front.run.pause();              // it pauses itself, as when its page is hidden
  if (a?.stay?.(front.run.window)) { front.run.park(); parked.set(a.id, front); } else front.run.stop();
  if (a) css[a.id].media = 'not all';
  front = null;
}
// The opening of Drinks or Laser: once a day, from 4 am to 4 am, and never on a return.
function plays(a, fresh) {
  if (!a.opening || !fresh) return false;
  const d = new Date(Date.now() - 4 * 3600e3), day = [d.getFullYear(), d.getMonth() + 1, d.getDate()].join('-');
  if (data.get(`opened:${a.id}`) === day) return false;
  return data.trySet(`opened:${a.id}`, day);   // if it can't be remembered it doesn't play, or it would play every time
}
// fresh: he opened it from Home, rather than coming back to it
// pinched: a pinch brought him here, so its double must not count
function show(kind, bundle, a = null, fresh = false, pinched = fresh) {
  clear(); shown++;
  if (kind === 'app') css[a.id].media = 'all';
  const was = kind === 'app' && parked.get(a.id);
  if (was) {
    parked.delete(a.id);
    front = { ...was, guard: pinched && a.guard ? performance.now() + a.guard : 0 };
    document.documentElement.dataset.front = a.id;
    front.run.unpark(); rest.watch(); return;
  }
  const play = kind === 'app' && plays(a, fresh);
  const store = data.storageFor(kind === 'app' ? a.id : '', kind === 'app' ? a.slug : 'lundenos', { keep: a?.keep, join: a?.joins && a.merge, answer: a?.opening && { 'test-intro': () => (play ? null : 'off') } });
  const run = runApp(bundle, {
    base: new URL(kind === 'app' ? `./in/${a.id}/` : './', location.href).href,
    storage: store.api, history: historyFor(a?.id || null), geolocation, shared: window.__losShared, ownClock: a?.ownClock,
  });
  front = { kind, id: a?.id || (kind === 'starts' ? kind : null), run, app: kind === 'app' ? a : null, store, guard: pinched && a?.guard ? performance.now() + a.guard : 0 };
  document.documentElement.dataset.front = a ? a.id : kind;
  try { front.app?.start?.(run.window, { pick, fresh }); } catch (e) { reportError(e); }
  rest.watch();
}

// ------------------------------------------------------------------ good morning (morning.js)
// The first time LundenOS is on his display each day, from 4 am: as it starts, or as the display comes back. The day is
// written down once he has seen some of it, so a start cut short plays again, once. 'off' turns it off. On glasses
// that have never run LundenOS before there is no day before this one, so it waits for tomorrow.
const today = () => { const d = new Date(Date.now() - 4 * 3600e3); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].join('-') + '.2'; };   // .2: the slower one; a new number plays it once more after an update
addEventListener('los-calendar', () => { if (data.get('morning') === 'off') return; data.trySet('morning', ''); if (!rest.resting()) greet(); });   // his calendar has arrived: show him
function firstToday() {
  const was = data.get('morning'), day = today(); if (was === 'off' || was === day) return false;
  if (!was && !(data.getJson('log') || []).length) { data.trySet('morning', day); return false; }
  return true;
}
async function dawn() {                        // Home is one Back behind it; the caller has cleared the way to there
  const day = today(); if (!data.trySet('morning', data.get('morning') === `${day}~` ? day : `${day}~`)) { showHome(); return; }   // if it can't be remembered, it would play every time
  dawning = true;
  try {
    const m = await Promise.race([import('./morning.js'), new Promise((_, no) => setTimeout(no, 4000))]);
    depth = 1; history.pushState(state('morning', 1), ''); data.trySet('front', ''); log('morning');
    show('morning', m.morning({ still: () => reduced() || low(), seen: () => data.trySet('morning', day), hold: (c) => { lastDawn = c; }, done: () => { rest.used(); history.back(); } }));
  } catch { if (front?.kind !== 'morning') showHome(); } finally { dawning = false; }
}
async function greet() {                       // the display has come back to him
  if (!front || document.hidden || busy() || front.kind === 'morning' || front.app?.holds?.(front.run.window) || !firstToday()) return;
  if (depth) { dawning = true; await new Promise((ok) => { settle = ok; setTimeout(ok, 700); history.go(-depth); }); settle = null; dawning = false; }
  depth = 0; dawn();
}
function showHome(from) {
  depth = 0;
  data.trySet('front', '');
  const came = arriving; arriving = null;
  document.documentElement.classList.toggle('los-from-dawn', from === 'morning');
  show('home', home({ open: openApp, starts: openStarts, used: rest.used, low, calm: (c) => { calm = c; }, ring: (r, over, busy) => { ring = r; homeOver = over; homeBusy = busy; } }, from, came));
  keepFilm();
}
function showApp(a, fresh) {
  if (a.hello && !data.get(`hello:${a.id}`)) { show('hello', hello(a, () => released(() => { if (front?.kind === 'hello') show('app', window.__losApps[a.id], a, fresh, true); })), a); return; }
  show('app', window.__losApps[a.id], a, fresh);
}

// After a pinch, wait for the fingers to part (or a moment) before an app takes
// focus, so the end of this pinch can't land on something in the app.
function released(then) {
  let t = 0;
  const go = () => { removeEventListener('keyup', go, true); clearTimeout(t); then(); };
  addEventListener('keyup', go, true);
  t = setTimeout(go, 300);
}

// ------------------------------------------------------------------ his centrepiece, picked in Gallery
// Pinched once: this piece stands in the ring. Pinched again: the ring is empty. Either way, straight Home.
let picking = false;
async function pick(id, now) {                 // now(): the frame Gallery is showing
  if (picking || front?.id !== 'gallery') return;
  picking = true;
  const out = chosen() === id;
  data.trySet('centre', out ? null : id);      // saved before anything moves
  try {
    const wait = new Promise((ok) => setTimeout(ok, 500)), up = new Promise(released);
    await Promise.race([Promise.all([loadPiece(id, now() + 8), up]), wait]);
    if (front?.id !== 'gallery') return;       // he went Back meanwhile
    await Promise.race([loadPiece(id, now()), new Promise((ok) => setTimeout(ok, 120))]);
    if (front?.id !== 'gallery') return;
    arriving = { [out ? 'out' : 'put']: id, frame: now() };
    history.back();
  } finally { picking = false; }
}
// The chosen film is kept for offline, even if it was first fetched before the offline copy was running.
function keepFilm() { const id = chosen(); navigator.serviceWorker?.ready.then((r) => r.active?.postMessage({ keep: id && filmOf(id) })).catch(() => {}); }
// His piece, grown to Gallery's size, stays until Gallery shows its own.
function holdStill(canvas, ms = 180) {
  const c = document.createElement('canvas'); c.width = canvas.width; c.height = canvas.height; c.getContext('2d').drawImage(canvas, 0, 0);
  c.className = 'los-hold'; c.setAttribute('aria-hidden', 'true'); document.documentElement.append(c);
  const t0 = performance.now(), look = () => {
    const root = document.querySelector('#app[data-app="pixel-gallery"]');
    if (root && performance.now() - t0 < 2500 && !/"loadMs":\d/.test(root.dataset.timing || '"loadMs":0')) { setTimeout(look, 30); return; }
    c.animate([{ opacity: 1 }, { opacity: 0 }], ms).onfinish = () => c.remove(); setTimeout(() => c.remove(), ms + 220);
  };
  setTimeout(look, 60);
}

async function openApp(id, spot, fingersUp = false) {
  const a = app(id);
  if (!a || opening) return;
  opening = true;
  try {
    const got = Promise.race([bring(id), new Promise((_, no) => setTimeout(no, 6000))]);   // a dead connection mustn't hold Home
    if (ring) ringScale = ring.scale();
    const grown = id === 'gallery' ? calm?.grow() : null;
    if (!grown) grow(a, spot);
    await Promise.all([got, grown, fingersUp || new Promise(released)]);
    if (front?.kind !== 'home') return;
    if (grown) holdStill(calm.still());
    data.trySet('front', id); data.trySet('last', id);
    depth = 1;
    history.pushState(state(id, 1), '');
    showApp(a, true);
    // The ring may stand another way when he comes back: get its pictures ready while he looks around.
    if (id === 'gallery') front.run.window.setTimeout(() => warm(APPS, ringScale, chosen() ? PLACES.alone : PLACES.piece), 1500);
  } catch {
    calm?.back();
    document.querySelector('.los-home')?.classList.remove('going');
    const l = document.getElementById('los-line'); if (l) l.textContent = `${a.name} didn't open. Try again.`;
  } finally { opening = false; }
}
function openStarts() {
  depth = 1;
  history.pushState(state('starts', 1), '');
  show('starts', starts());
}

// The glyph grows into the app: art only, above everything, never in the way.
function grow(a, spot) {
  const from = spot.getBoundingClientRect();
  document.querySelector('.los-home').classList.add('going');
  if (reduced() || !spot.animate) return;
  const g = document.createElement('div');
  g.className = 'los-grow'; g.setAttribute('aria-hidden', 'true'); g.style.setProperty('--hue', a.hue);
  g.innerHTML = a.glyph;
  Object.assign(g.style, { left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px` });
  document.documentElement.append(g);
  const w = innerWidth, h = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--los-h')) || innerHeight, [x, y, size] = a.into;
  const dx = w * x - (from.left + from.width / 2), dy = h * y - (from.top + from.height / 2), s = (Math.min(w, h) * size) / from.width;
  const anim = g.animate([
    { transform: 'none', opacity: 1 },
    { transform: `translate(${dx * 0.8}px, ${dy * 0.86}px) scale(${1 + (s - 1) * 0.72})`, opacity: 0.85, offset: 0.55 },
    { transform: `translate(${dx}px, ${dy}px) scale(${s})`, opacity: 0 },
  ], { duration: 380, easing: 'cubic-bezier(.3,.1,.2,1)', fill: 'forwards' });
  anim.onfinish = anim.oncancel = () => g.remove();
  setTimeout(() => g.remove(), 700);
}

let settle = null;                             // waiting for a step we asked for ourselves
addEventListener('popstate', (e) => {
  if (strayed) strayed = false; else rest.wake();   // Back wakes it, and still goes back
  if (settle) { settle(); return; }
  const s = e.state?.los ? e.state : null;
  const was = front?.id;
  if (!s?.id) {
    const sun = was === 'morning' && lastDawn; lastDawn = null; if (sun) holdStill(sun, 900);
    showHome(was); return;
  }
  depth = s.d;
  if (s.id === 'starts') { show('starts', starts()); return; }
  if (front?.id === s.id) { if (front.kind === 'app') front.run.popstate(s.s); return; }
  const a = app(s.id);                         // forward, on a desktop browser
  if (!a) { showHome(was); return; }
  data.trySet('front', a.id);
  bring(a.id).then(() => showApp(a), () => showHome());
});

// ------------------------------------------------------------------ size
// The glasses can report a height that is far too small at first. The display is square.
function fit() {
  const de = document.documentElement, v = window.visualViewport;
  const w = Math.max(innerWidth || 0, de.clientWidth || 0, v?.width || 0);
  let h = Math.max(innerHeight || 0, de.clientHeight || 0, v?.height || 0);
  if (!w) return;
  if (h < w * 0.6) h = w;
  de.style.setProperty('--los-h', `${Math.round(h)}px`);
  de.style.setProperty('--los-u', `${(Math.min(w, h) / 100).toFixed(3)}px`);
}
fit();
addEventListener('resize', fit);

// ------------------------------------------------------------------ being used, being left
let beat = 0;
for (const type of ['keydown', 'pointerdown', 'input', 'change']) {
  addEventListener(type, (e) => {
    rest.used();
    const now = Date.now(); if (now - beat > 15000) { beat = now; data.seen(); }
    if (type !== 'keydown') return;
    const eat = () => { e.preventDefault(); e.stopImmediatePropagation(); };
    if (opening) { pressIn = -1; eat(); return; }
    if (e.key !== 'Enter') return;
    // The pinch that opened an app, held on or doubled, is not a press inside it: it must not log a drink.
    if (!e.repeat) { if (front && performance.now() < front.guard) { pressIn = -1; eat(); } else pressIn = shown; } else if (pressIn !== shown) eat();
  }, true);
}
addEventListener('click', (e) => { if (e.isTrusted && front && performance.now() < front.guard) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    hiddenAt = Date.now();
    try { front?.app?.leave?.(front.run.window); } catch (e) { reportError(e); }
    log('hide');
  } else { log('back', { away: hiddenAt ? Date.now() - hiddenAt : 0 }); setTimeout(greet, 0); }
});
addEventListener('pagehide', () => { try { front?.app?.leave?.(front.run.window); } catch (e) { reportError(e); } data.seen(); });

// Another open copy saved something: the app in front hears it under its own name.
addEventListener('storage', (e) => {
  if (!front) return;
  if (e.key === null) return;
  const key = front.store.outside(e.key);
  if (front.kind === 'home') front.run.window.dispatchEvent(new Event('los-data'));
  else if (key) front.run.storage({ type: 'storage', key, newValue: e.newValue, oldValue: e.oldValue, storageArea: front.store.api });
});
function putBack(k) {                          // the second copy answered late with something newer
  const key = front?.store.outside(`lundenos:${k}`);
  if (front?.kind === 'home') dispatchEvent(new Event('los-data'));
  else if (key) front.run.storage({ type: 'storage', key, newValue: data.get(k) });
}

// ------------------------------------------------------------------ for tests and for reading things out
window.lundenos = Object.freeze({
  idle: rest.idle, busy, resting: rest.resting,
  pretendIdle: rest.pretend,                   // as if he had last touched it this many ms ago; every rule still applies
  battery: () => used(data.getJson('log') || []),
  front: () => (front ? { kind: front.kind, id: front.id, depth, running: front.run.count() } : null),
  apps: () => APPS.map(({ id, name, ready }) => ({ id, name, ready: !!ready })),
  log: () => data.getJson('log') || [],
  storage: () => ({ ...data.facts }),
  ring: () => (front?.kind === 'home' && ring ? { at: ring.at(), to: APPS[ring.target()].id, moving: ring.moving(), made: ring.made(), bytes: ring.bytes(), now: ring.seen } : null),
  calm: () => ({ stage: rest.stage(), centre: chosen(), ...(front?.kind === 'home' ? calm?.state() : null) }),
  scores: () => ({ now: scores.now(), games: scores.games(), line: scores.turns(), asked: [...scores.asked], trouble: scores.trouble() }), scoresNow: scores.setNow,
  waiting, ringTimes, wrist: () => data.getJson('wrist'), wristNow: () => (front?.kind === 'home' ? homeBusy?.wrist() : null),
});

// ------------------------------------------------------------------ start
(async () => {
  const kept = ours();                         // the same session reloaded: its earlier entries are still there
  const guess = app(kept ? kept.id : data.get('front'));
  if (guess) bring(guess.id).catch(() => {});
  await data.load(putBack, Object.assign({}, ...APPS.map((x) => x.merge)));
  if (kept && kept.d > 1) {                    // open at the app's first screen, one Back from Home
    await new Promise((ok) => { settle = ok; setTimeout(ok, 500); history.go(1 - kept.d); });
    settle = null;
  }
  const first = firstToday();
  if (first && kept?.id) { await new Promise((ok) => { settle = ok; setTimeout(ok, 500); history.back(); }); settle = null; }
  const a = first ? null : app(kept ? kept.id : data.get('front'));
  if (first || !kept || !kept.id) history.replaceState(state(null, 0), '');
  if (a) {
    try {
      await bring(a.id);
      depth = 1;
      if (kept) history.replaceState(state(a.id, 1), ''); else history.pushState(state(a.id, 1), '');
      showApp(a);
    } catch { if (kept) history.back(); else showHome(a.id); }
  } else if (first) await dawn();
  else if (kept?.id) history.back();         // it was on a small screen of ours: go Home
  else showHome();
  const ready = Math.round(performance.now());

  // Everything below waits until he can already use it.
  const idle = window.requestIdleCallback ? (f) => requestIdleCallback(f, { timeout: 3000 }) : (f) => setTimeout(f, 300);
  idle(async () => {
    try { battery = await navigator.getBattery?.(); } catch { /* not on this browser */ }
    const list = data.getJson('log') || [], last = Math.max(data.facts.seen, list.at(-1)?.t || 0);
    log('start', { away: last ? Date.now() - last : 0, near: 1, app: front?.id || 'home', ms: ready, js: Math.round(T0), nav: performance.getEntriesByType?.('navigation')[0]?.type, put: data.facts.putBack || undefined });
    battery?.addEventListener?.('levelchange', () => log('battery'));
    for (const x of APPS) if (x.ready) bring(x.id).catch(() => {});
    try { if ('serviceWorker' in navigator && isSecureContext) await (await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' })).update(); } catch { /* unavailable */ }
  });
})();
