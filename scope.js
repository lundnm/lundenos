// Runs one of the apps inside this page without changing the app.
//
// tools/build.mjs wraps each app's own scripts in functions whose parameters
// are the names below, so inside them `window`, `document`, `localStorage`,
// `history`, `setTimeout`... mean this scope. Through it an app sees what it
// would see as the only app on a page, while LundenOS
//   - keeps everything it saves under lundenos: names (data.js),
//   - turns its history steps into the one shared history (shell.js),
//   - knows every timer, frame, listener, sound and worker it started, and
//     stops them all, at once, when he leaves.
// Everything else reaches the real page, so the text composer, speech and
// whatever the glasses add to a page work exactly as in the separate apps.

export const NAMES = ['window', 'self', 'globalThis', 'document', 'navigator', 'localStorage', 'history',
  'addEventListener', 'removeEventListener', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval',
  'requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback', 'matchMedia', 'visualViewport', 'fetch', 'createImageBitmap',
  'ResizeObserver', 'IntersectionObserver', 'MutationObserver', 'Worker', 'Audio', 'AudioContext', 'webkitAudioContext', 'performance'];

const real = window;

// A stand-in for a browser object: our own answers first, the real one after.
function standIn(target, over, onSet) {
  return new Proxy(Object.create(null), {
    get(_, k) {
      if (Object.hasOwn(over, k)) return over[k];
      const v = target[k];
      return typeof v === 'function' && !v.prototype ? v.bind(target) : v; // methods need their real owner; classes don't
    },
    set(_, k, v) { onSet?.(k); target[k] = v; return true; },
    has: (_, k) => (Object.hasOwn(over, k) ? over[k] !== undefined : k in target),
    deleteProperty: (_, k) => delete target[k],
  });
}

// bundle: { html, scripts: [{ shared?, data, run }] } from in/<id>.js
// env: { base, storage, storageEvent(e), history, geolocation, shared, ownClock }
// ownClock: performance.now() counts from when this app opened, as if that were the page's start.
export function runApp(bundle, env) {
  let dead = false;
  let ready = 'loading';
  let current = null;                          // the running script, for document.currentScript
  let resting = false, said = document.hidden; // held still by rest; what the app was last told about being hidden
  let parked = null;                           // left, but kept as it was (park below)
  const offs = new Set();
  const things = new Set();                    // { stop(), hold?(), back?() } for observers, workers, sound, WebGL
  const added = new Set();                     // globals the app put on window (its test hooks)
  const own = { popstate: [], storage: [], DOMContentLoaded: [], load: [], pagehide: [], visibilitychange: [] };
  const guard = (fn) => (...a) => { if (!dead) return typeof fn === 'function' ? fn(...a) : undefined; };

  // ---- everything that would run by itself later. At rest it all waits, with its remaining time.
  const jobs = new Map(); let nextJob = 1;
  function job(kind, fn, ms, args = []) {
    if (dead) return 0;
    const id = nextJob++, j = { kind, ms, left: Number(ms) || 0, h: 0, at: 0, run: (...a) => { if (kind !== 'interval') jobs.delete(id); guard(fn)(...args, ...a); } };
    jobs.set(id, j);
    if (!resting) arm(j);
    return id;
  }
  function arm(j) {
    j.at = performance.now();
    j.h = j.kind === 'timeout' ? real.setTimeout(() => j.run(), j.left) : j.kind === 'interval' ? real.setInterval(() => j.run(), j.ms)
      : j.kind === 'frame' ? real.requestAnimationFrame(j.run) : real.requestIdleCallback(j.run, j.ms);
  }
  function disarm(j) {
    if (j.kind === 'timeout') { real.clearTimeout(j.h); j.left = Math.max(0, j.left - (performance.now() - j.at)); }
    else if (j.kind === 'interval') real.clearInterval(j.h);
    else if (j.kind === 'frame') real.cancelAnimationFrame(j.h);
    else real.cancelIdleCallback(j.h);
  }
  function drop(id) { const j = jobs.get(id); if (j) { disarm(j); jobs.delete(id); } }

  // ---- listeners on the page itself. (Those on the app's own elements go with the elements.)
  const lists = [];                            // so that parking can take them off the page and put them back
  function listen(target, names) {
    const live = [];
    lists.push({ target, live, names });
    return {
      addEventListener(type, fn, opts) {
        if (dead || !fn) return;
        const cap = !!(typeof opts === 'object' ? opts?.capture : opts);
        if (live.some((l) => l.type === type && l.fn === fn && l.cap === cap)) return;
        const l = { type, fn, cap, off: null };
        if (names.includes(type)) {            // these come from LundenOS, not from the page
          own[type].push(fn);
          l.off = () => { own[type] = own[type].filter((f) => f !== fn); };
        } else {
          target.addEventListener(type, fn, opts);
          l.off = () => target.removeEventListener(type, fn, cap);
        }
        live.push(l); offs.add(l.off);
      },
      removeEventListener(type, fn, opts) {
        const cap = !!(typeof opts === 'object' ? opts?.capture : opts);
        const i = live.findIndex((l) => l.type === type && l.fn === fn && l.cap === cap);
        if (i < 0) return;
        live[i].off(); offs.delete(live[i].off); live.splice(i, 1);
      },
    };
  }
  function emit(type, e) {
    for (const fn of [...own[type]]) { try { typeof fn === 'function' ? fn(e) : fn.handleEvent(e); } catch (err) { reportError(err); } }
  }

  // ---- things that keep running unless someone stops them
  const wrap = (Real, stop, more) => Real && class extends Real { constructor(...a) { super(...a); things.add({ stop: () => stop(this), ...more?.(this) }); } };
  // Sound hardware sleeps whenever the app is hidden, resting or parked, and goes on only if it was on.
  const sleeps = (c) => { let was = false; return { hold() { if (c.state === 'running') { was = true; quiet(() => c.suspend()); } }, back() { if (was) { was = false; quiet(() => c.resume()); } } }; };
  const quiet = (fn) => { try { const p = fn(); p?.catch?.(() => {}); } catch { /* already gone */ } };
  const over = {
    localStorage: env.storage, history: env.history,
    setTimeout: (fn, ms, ...a) => job('timeout', fn, ms, a), clearTimeout: drop,
    setInterval: (fn, ms, ...a) => job('interval', fn, ms, a), clearInterval: drop,
    requestAnimationFrame: (fn) => job('frame', fn), cancelAnimationFrame: drop,
    requestIdleCallback: real.requestIdleCallback && ((fn, o) => job('idle', fn, o)), cancelIdleCallback: real.requestIdleCallback && drop,
    // Inline styles and address-relative requests resolve against the app's own folder.
    fetch: (url, o) => real.fetch(typeof url === 'string' ? new URL(url, env.base).href : url, o),
    // Decoded pictures hold a lot of memory: any the app still has are let go when he leaves.
    createImageBitmap: real.createImageBitmap && ((...a) => real.createImageBitmap(...a).then((b) => {
      if (dead) { b.close(); return b; }
      const x = { stop: () => b.close() }, close = b.close.bind(b); things.add(x);
      b.close = () => { things.delete(x); close(); };
      return b;
    })),
    matchMedia(q) { const m = real.matchMedia(q); return standIn(m, listen(m, [])); },
    // Parked elements measure as nothing: the app mustn't hear that.
    ResizeObserver: real.ResizeObserver && wrap(class extends real.ResizeObserver { constructor(fn) { super((...a) => { if (!parked && !dead) fn(...a); }); } }, (o) => o.disconnect()),
    IntersectionObserver: wrap(real.IntersectionObserver, (o) => o.disconnect()),
    MutationObserver: wrap(real.MutationObserver, (o) => o.disconnect()),
    Worker: wrap(real.Worker, (w) => w.terminate()),
    // A sound's address, too, is relative to the app's own folder.
    Audio: wrap(real.Audio && class extends real.Audio { get src() { return super.src; } set src(u) { super.src = new URL(u, env.base).href; } }, (a) => { a.pause(); a.removeAttribute('src'); a.load(); }),
    AudioContext: wrap(real.AudioContext, (c) => quiet(() => c.close()), sleeps),
    webkitAudioContext: wrap(real.webkitAudioContext, (c) => quiet(() => c.close()), sleeps),
    ...listen(real, ['popstate', 'storage', 'DOMContentLoaded', 'load', 'pagehide', 'visibilitychange']),
  };
  const born = performance.now();
  over.performance = env.ownClock ? standIn(real.performance, { now: () => real.performance.now() - born }) : real.performance;
  if (real.visualViewport) over.visualViewport = standIn(real.visualViewport, listen(real.visualViewport, []));

  // ---- the page, as this app sees it
  const parts = [];                            // its elements, still findable for late callbacks after it is gone
  const gone = document.createDocumentFragment();
  const doc = document;
  function canvas(el) {                        // graphics memory is freed at once, not when the browser gets round to it
    const get = el.getContext;
    el.getContext = function (kind, ...a) {
      const c = get.call(this, kind, ...a);
      if (c && /webgl/.test(kind) && !el._los) {
        el._los = true;
        el.addEventListener('webglcontextlost', (e) => { if (dead) e.stopImmediatePropagation(); }, true);
        things.add({ stop: () => c.getExtension('WEBGL_lose_context')?.loseContext() });
      }
      return c;
    };
    return el;
  }
  const docOver = {
    ...listen(doc, ['DOMContentLoaded', 'visibilitychange']),
    getElementById: (id) => (dead ? gone : doc).getElementById(id),
    querySelector: (s) => (dead ? gone : doc).querySelector(s),
    querySelectorAll: (s) => (dead ? gone : doc).querySelectorAll(s),
    createElement: (tag, o) => { const el = doc.createElement(tag, o); return /^canvas$/i.test(tag) ? canvas(el) : el; },
  };
  Object.defineProperty(docOver, 'readyState', { get: () => ready });
  Object.defineProperty(docOver, 'currentScript', { get: () => current });
  Object.defineProperty(docOver, 'hidden', { get: () => resting || doc.hidden });
  Object.defineProperty(docOver, 'visibilityState', { get: () => (resting || doc.hidden ? 'hidden' : 'visible') });
  Object.defineProperty(docOver, 'title', { get: () => doc.title });
  over.document = standIn(doc, docOver);
  // An app's own offline copy is LundenOS's job here, so it finds no service worker to register.
  over.navigator = standIn(navigator, { serviceWorker: undefined, geolocation: env.geolocation });
  const win = standIn(real, over, (k) => { if (!(k in real)) added.add(k); });
  over.window = over.self = over.globalThis = docOver.defaultView = win;

  function tell() {                            // hidden or shown, for real or by rest: said once per change
    const h = resting || doc.hidden;
    if (h !== said) { said = h; emit('visibilitychange', new Event('visibilitychange')); for (const x of things) h ? x.hold?.() : x.back?.(); }
  }
  doc.addEventListener('visibilitychange', tell);
  offs.add(() => doc.removeEventListener('visibilitychange', tell));

  // ---- start
  const html = doc.documentElement, before = { cls: html.className, css: html.style.cssText, bodyCls: doc.body.className, bodyCss: doc.body.style.cssText };
  const mine = new Set(doc.body.children);
  const t = doc.createElement('template');
  t.innerHTML = bundle.html;
  t.content.querySelectorAll('canvas').forEach(canvas);
  // Some apps reach the page through their own element: that must be this page too.
  for (const el of t.content.children) Object.defineProperty(el, 'ownerDocument', { configurable: true, get: () => over.document });
  doc.body.prepend(t.content);
  const args = NAMES.map((n) => over[n]);
  for (const s of bundle.scripts) {
    current = { dataset: s.data || {} };
    try { (s.shared ? env.shared[s.shared] : s.run).apply(win, [...args, env.base]); } catch (err) { reportError(err); }
  }
  current = null;
  ready = 'interactive'; emit('DOMContentLoaded', new Event('DOMContentLoaded'));
  ready = 'complete';
  over.setTimeout(() => emit('load', new Event('load')), 0);

  return {
    window: win,
    popstate(state) { emit('popstate', new PopStateEvent('popstate', { state })); },
    storage(e) { emit('storage', e); },
    pause() { if (dead || resting) return; resting = true; tell(); for (const j of jobs.values()) disarm(j); },
    resume() { if (dead || !resting) return; resting = false; for (const j of jobs.values()) arm(j); tell(); },
    // Left, but to be found exactly as it was: off the page, silent, holding only its memory.
    park() {
      if (dead || parked) return;
      this.pause();
      const css = [...html.style].filter((k) => !before.css.includes(`${k}:`)).map((k) => [k, html.style.getPropertyValue(k)]);
      parked = { cls: [...html.classList].filter((c) => !before.cls.split(/\s+/).includes(c)), css, els: [...doc.body.children].filter((el) => !mine.has(el)), globals: [...added].map((k) => [k, real[k]]) };
      for (const { target, live, names } of lists) for (const l of live) if (!names.includes(l.type)) target.removeEventListener(l.type, l.fn, l.cap);
      doc.removeEventListener('visibilitychange', tell);
      const away = document.createDocumentFragment(); parked.away = away; away.append(...parked.els);
      html.classList.remove(...parked.cls); for (const [k] of css) html.style.removeProperty(k);
      for (const k of added) delete real[k];
    },
    unpark() {
      if (dead || !parked) return;
      const p = parked;
      mine.clear(); for (const el of doc.body.children) mine.add(el);
      before.cls = html.className; before.css = html.style.cssText;
      html.classList.add(...p.cls); for (const [k, v] of p.css) html.style.setProperty(k, v);
      for (const [k, v] of p.globals) real[k] = v;
      doc.body.prepend(p.away);
      for (const { target, live, names } of lists) for (const l of live) if (!names.includes(l.type)) target.addEventListener(l.type, l.fn, l.cap);
      doc.addEventListener('visibilitychange', tell);
      parked = null;
      this.resume();
    },
    count() {
      const n = (kind) => (resting ? 0 : [...jobs.values()].filter((j) => j.kind === kind).length);
      return { listeners: offs.size, timeouts: n('timeout'), intervals: n('interval'), frames: n('frame'), things: things.size, waiting: resting ? jobs.size : 0 };
    },
    stop() {
      if (dead) return;
      emit('pagehide', new Event('pagehide')); // its last chance to pause or save, as when a page closes
      dead = true;
      if (!resting) for (const j of jobs.values()) disarm(j);
      for (const off of offs) off();
      for (const x of things) quiet(x.stop);
      jobs.clear(); offs.clear(); things.clear();
      for (const k in own) own[k] = [];
      quiet(() => real.speechSynthesis?.cancel());
      if (parked) { parked = null; return; }   // already off the page
      // Taking a focused field off the page makes it "lose focus"; the app has already stopped and must not hear it.
      const hush = (e) => e.stopImmediatePropagation(), late = ['blur', 'focusout', 'change'];
      for (const t of late) real.addEventListener(t, hush, true);
      for (const el of [...doc.body.children]) if (!mine.has(el)) { parts.push(el); gone.append(el); }
      for (const t of late) real.removeEventListener(t, hush, true);
      html.className = before.cls; html.style.cssText = before.css;
      doc.body.className = before.bodyCls; doc.body.style.cssText = before.bodyCss;
      for (const k of added) delete real[k];
    },
  };
}
