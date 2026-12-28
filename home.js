// Home, and the two small screens LundenOS draws itself. Each is run by
// scope.js like an app, so leaving one stops everything it started.
import { APPS, app, MARK } from './apps.js';
import { waiting, watch } from './link.js';
import { drawArc, hue } from './arc.js';
import { get, getJson, trySet } from './data.js';
import { createCalm } from './calm.js';
import { ALONE, createPiece, loadPiece, PIECES, readyPiece } from './piece.js';
import { createRing, PLACES, spread } from './ring.js';
import * as scores from './scores-feed.js';
import { Grip, NOBAND_MS, Wrist } from './twist.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const HOME = `<main class="los-home" aria-label="Home">
  <canvas class="los-arc" id="los-arc" aria-hidden="true"></canvas>
  <div class="los-now"><p class="los-time" id="los-time"></p><p class="los-side"><span id="los-temp"></span><span id="los-half"></span></p></div>
  <p class="los-date" id="los-date"></p>
  <p class="los-line" id="los-line"></p>
  <canvas class="los-ring" id="los-far" aria-hidden="true"></canvas><canvas class="los-ring" id="los-piece" aria-hidden="true"></canvas><canvas class="los-ring" id="los-ring" aria-hidden="true"></canvas><canvas class="los-ring" id="los-glint" aria-hidden="true" width="1" height="1"></canvas>
  <button type="button" class="los-front"><i class="los-spot" aria-hidden="true"></i><span class="los-name" id="los-name"></span></button>
  <i class="los-lamp" id="los-lamp" aria-hidden="true"></i>
  <div data-sl-host hidden></div>
</main>`;

// His centrepiece, or null. A name we don't know is nobody: the ring is simply empty.
export const chosen = () => { const id = get('centre'); return PIECES.includes(id) ? id : null; };
const forIdle = () => chosen() || [get('gallery:last')].find((id) => PIECES.includes(id)) || PIECES[0];

// shell: { open(id, spot, released), starts(), used(), ring(ring, stop, busy), calm(it), low() }.
// from: the app he came from, for focus.  arrive: { put } or { out }, a piece he just picked or took away in Gallery.
export function home(shell, from, arrive = null) {
  const mine0 = chosen();
  return {
    html: HOME.replace('class="los-home"', `class="los-home${mine0 ? ' with' : ''}${arrive ? ' here' : ''}"`),
    // The shared status line runs here too, out of sight: Home's large time and
    // temperature are that line, drawn bigger (one clock, one weather reading).
    scripts: [{ shared: 'status-line', data: { key: 'lundenos' } }, { run() {
      const win = this, doc = win.document, $ = (id) => doc.getElementById(id);
      const canvas = $('los-arc'), sl = $('status-line');
      let drawn = '', shown = -1;
      const front = doc.querySelector('.los-front'), name = $('los-name'), N = APPS.length;

      // One button, always the app in front. It is renamed the moment he swipes, so
      // a pinch in mid-turn opens the app he is turning to; the name he reads
      // follows the picture.
      function rename() { const a = APPS[ring.target()]; front.id = `los-${a.id}`; front.dataset.app = a.id; front.setAttribute('aria-label', a.ready ? a.name : `${a.name}, soon`); }
      const last = [from, get('last'), 'notes'].find((id) => app(id));
      const ring = createRing(win, { far: $('los-far'), near: $('los-ring') }, APPS, {
        at: mine0 ? PLACES.piece : PLACES.alone, start: APPS.findIndex((a) => a.id === last), reduced,
        onMove(p) {
          const near = Math.round(p), i = ((near % N) + N) % N, off = p - near;
          if (i !== shown) { shown = i; name.innerHTML = APPS[i].name + (APPS[i].ready ? '' : '<small>Soon</small>'); }
          name.style.opacity = off ? Math.max(0, 1 - Math.abs(off) * 3.2).toFixed(3) : '';
          place0 = p; glint();
          name.style.transform = off ? `translateX(${(-off * 25).toFixed(2)}vmin)` : '';
        },
      });
      rename(); ring.aside(ALONE.includes(mine0));
      // ---- the piece in the middle, and how Home goes quiet
      let calm = null;
      // ---- what Claude has waiting for him: its icon lit, one short line, and at rest a small light by the clock
      const CL = APPS.findIndex((a) => a.id === 'claude'), veil = $('los-glint'), lampAt = $('los-lamp'), place = mine0 ? PLACES.piece : PLACES.alone;
      let place0 = Math.max(0, APPS.findIndex((a) => a.id === last)), k = 0, litAt = -9e3, drawnLit = false, swell = 0;
      const ease = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
      // A glow behind it and a spark at its corner, standing where the ring stands its pictures.
      function glint() {
        const lit = waiting().n && k ? 1 - ease((calm ? calm.at()[0] : 0) * 5) : 0; if (!lit && !drawnLit) return;
        if (veil.width !== Math.round(600 * k)) veil.width = veil.height = Math.round(600 * k);
        const x = veil.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, veil.width, veil.height); drawnLit = !!lit; if (!lit) return;
        const th = spread(((CL - place0) * Math.PI * 2) / N), T = (place.tilt * Math.PI) / 180, c = Math.cos(th), s = Math.sin(th), d = 500 / (2.4 - c * Math.cos(T)), X = 300 + s * d, Y = place.cy + c * Math.sin(T) * d, size = 0.385 * d * (c > 0.9 ? 1.08 : 1);
        const u = Math.min(1, (performance.now() - litAt) / 1500), sw = u < 1 ? Math.sin(Math.PI * u) : 0, a = lit * (0.35 + 0.65 * ((c + 1) / 2) ** 2) * ease(u * 3), hue = APPS[CL].hue;
        x.setTransform(k, 0, 0, k, 0, 0); x.globalCompositeOperation = 'lighter';
        const G = (gx, gy, r, i) => { const g = x.createRadialGradient(gx, gy, 0, gx, gy, r); g.addColorStop(0, `rgba(${hue},${i})`); g.addColorStop(0.45, `rgba(${hue},${i * 0.4})`); g.addColorStop(1, `rgba(${hue},0)`); x.fillStyle = g; x.fillRect(gx - r, gy - r, 2 * r, 2 * r); };
        G(X, Y, size * (0.78 + 0.3 * sw), 0.3 * a + 0.2 * sw);
        const dx = X + size * 0.43 * Math.cos(0.72 * s) - size * 0.03 * Math.abs(s), dy = Y - size * 0.375, r = size * 0.058 * (1 + 0.7 * sw);
        G(dx, dy, r * 3.4, 0.7 * a); x.globalCompositeOperation = 'source-over'; x.fillStyle = `rgba(236,255,244,${a})`; x.beginPath(); x.arc(dx, dy, r, 0, 7); x.fill();
      }
      function lamp(G, S, c) {                 // where the moving clock is
        const u = (parseFloat(getComputedStyle(doc.documentElement).getPropertyValue('--los-u')) || 6) / 6;
        lampAt.style.opacity = waiting().n ? (ease((G - 0.55) / 0.4) * (1 - 0.35 * ease((S - 0.7) / 0.3))).toFixed(3) : 0; lampAt.style.transform = `translate(${((c.x - 25) * u).toFixed(2)}px,${((c.y + c.h / 2 + 0.5) * u).toFixed(2)}px)`; glint();
      }
      function grown() { glint(); if (performance.now() - litAt < 1600) swell = win.requestAnimationFrame(grown); else swell = 0; }
      const news = watch(win, () => {
        const w = waiting(); if (w.fresh && !reduced()) { litAt = performance.now(); if (!swell) grown(); }
        if (calm.state === 'active') line(w.fresh); else { line(); lampAt.classList.toggle('swell', !!w.fresh); if (calm.state === 'idle' && !calm.moving()) lampAt.style.opacity = w.n ? 1 : 0; } glint();
      });
      win.addEventListener('pagehide', () => news.end());
      const piece = createPiece(win, $('los-piece'), { ring, foot: () => (mine0 ? PLACES.piece : PLACES.alone).cy + 46, still: () => reduced() || shell.low(), moves: () => !!calm?.moving() });
      calm = createCalm(win, { home: doc.querySelector('.los-home'), time: $('los-time'), temp: $('los-temp'), half: $('los-half'), date: $('los-date'), front, line: $('los-line'), arc: canvas }, { ring, piece: { get on() { return piece.on; }, use: piece.use, set(G, S, c, h) { piece.set(G, S, c, h); lamp(G, S, c); } }, reduced });
      calm.chosen(!!mine0);
      const slide = () => { if (reduced()) name.animate?.([{ opacity: 0 }, { opacity: 1 }], 180); };
      function turn(d) { ring.turn(d); rename(); if (reduced()) name.animate?.([{ opacity: 0 }, { opacity: 1 }], 180); }
      function keepTimes() {                    // for the record: how smoothly it has turned
        keepWrist();
        const s = ring.seen; if (!Object.keys(s.work).length) return;
        const all = getJson('ring') || { gap: {}, work: {}, plain: 0 };
        for (const k of ['gap', 'work']) for (const ms in s[k]) all[k][ms] = (all[k][ms] || 0) + s[k][ms];
        all.plain += s.plain; s.gap = {}; s.work = {}; s.plain = 0;
        trySet('ring', JSON.stringify(all));
      }

      function hour(time) { const m = /^(\d+):(\d+) (AM|PM)$/.exec(time); return m ? (m[1] % 12) + (m[3] === 'PM' ? 12 : 0) + m[2] / 60 : 12; }
      function draw(h) {
        const box = canvas.getBoundingClientRect(), u = parseFloat(getComputedStyle(doc.documentElement).getPropertyValue('--los-u')) || 6;
        const dpr = Math.min(window.devicePixelRatio || 1, 2), key = [h, box.width, box.height, dpr].join();
        if (key === drawn || !box.width) return;
        drawn = key;
        const now = hue(h).map(Math.round);
        drawArc(canvas, h, box.width, box.height, u, dpr);
        doc.querySelector('.los-home').style.setProperty('--now', now.join(','));
        ring.size((u / 6) * dpr, now); piece.size((u / 6) * dpr); k = (u / 6) * dpr; glint();
      }
      const text = (el, t) => { if (el.textContent !== t) el.textContent = t; };
      // "Thu, Dec 24". Looked at whenever the time is, so it has no timer of its own.
      const today = () => { const f = /^(\d{4})-(\d\d)-(\d\d)$/.exec(new URLSearchParams(location.search).get('statusDate') || get('status-date') || ''); return (f ? new Date(+f[1], f[2] - 1, +f[3]) : new Date()).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }); };
      function tick() {                        // once a minute, and when the temperature changes
        const s = win.statusLine.state(), [t, half] = s.time.split(' ');
        const was = $('los-time').textContent + $('los-temp').textContent;
        text($('los-time'), t); text($('los-half'), half); text($('los-temp'), s.temp);
        $('los-temp').className = s.state;
        text($('los-date'), today());
        if (was !== t + s.temp) calm.measure();
        draw(hour(s.time));
        line();                                // a night may have ended
      }
      // The scores of games he follows, while they are on: 6 s each, one soft change. A request of Claude's keeps the
      // line; an answer takes its turn with them. "UNC 45, Duke 41 \u00b7 2nd 8:32", with letters for names that don't fit.
      const TURN = 6000, bar = $('los-line'), sc = { on: false, at: '', drawn: '', html: '', timer: 0, awake: false, fading: false, keys: [], say: null };
      function turns(all, w, words, kind, fresh) {
        const keys = [...all.map((g) => g.k), ...(w.n ? ['claude'] : [])], had = sc.at;
        if (fresh && w.n) sc.at = 'claude'; else if (!keys.includes(sc.at)) sc.at = keys[Math.max(0, sc.keys.indexOf(sc.at)) % keys.length];
        sc.keys = keys; if (sc.at !== had || keys.length < 2) stopTurn();
        if (keys.length > 1 && !sc.timer && sc.awake) sc.timer = win.setTimeout(() => { sc.timer = 0; sc.at = sc.keys[(sc.keys.indexOf(sc.at) + 1) % sc.keys.length]; line(); }, TURN);
        sc.say = () => {
          const g = all.find((x) => x.k === sc.at), put = (n, t = g.t) => `<span class="los-sc">${esc(n[0])} <b>${g.n[0]}</b>, ${esc(n[1])} <b>${g.n[1]}</b> \u00b7 ${esc(t)}</span>`, h = g ? put(g.names) : MARK[kind] + words, same = sc.drawn === sc.at;
          sc.drawn = sc.at; if (same && sc.html === h) return; sc.html = h; const was = same ? [...bar.querySelectorAll('b')].map((b) => b.textContent) : []; bar.dir = 'ltr'; bar.innerHTML = h;
          // Too long: letters for the names, then only "Delayed", then W for women.
          for (const [n, t] of g ? [[g.letters, g.t], [g.letters, g.t.split(', ')[0]], [g.letters.map((x) => x.replace(' women', ' W')), g.t.split(', ')[0]]] : []) { if (bar.scrollWidth <= bar.clientWidth) break; bar.innerHTML = put(n, t); }
          if (was.length && !reduced()) bar.querySelectorAll('b').forEach((b, i) => { if (was[i] !== b.textContent) b.classList.add('turned'); });   // a new score turns over, like a card on a scoreboard
        };
        if (sc.fading) return; const soft = sc.awake && !reduced() && bar.animate, come = () => { if (soft) bar.animate([{ opacity: 0, transform: 'translateY(20%)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'ease-out' }); };
        if (!sc.on || sc.drawn === sc.at || !soft) { const first = !sc.on; sc.on = true; sc.say(); if (first) come(); return; }
        sc.fading = true; const out = bar.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-20%)' }], { duration: 220, easing: 'ease-in', fill: 'forwards' });
        out.onfinish = () => { if (!sc.fading) return; sc.fading = false; sc.say(); out.cancel(); come(); };
      }
      const stopTurn = () => { win.clearTimeout(sc.timer); sc.timer = 0; };
      function endTurns() { if (!sc.on) return; stopTurn(); sc.on = sc.fading = false; sc.at = sc.drawn = sc.html = ''; sc.keys = []; bar.getAnimations?.().forEach((a) => a.cancel()); marked = null; }
      let marked = '', lampSays = '';
      function line(fresh) {                   // the most urgent wins: Claude, live scores (sharing with an answer of Claude's), tonight's drinks, his pinned note
        const w = waiting(), kind = !w.n ? '' : w.need ? 'needs' : 'replied', words = !w.n ? '' : w.n === 1 ? (w.need ? 'Claude needs you' : 'Claude replied') : `Claude${w.need ? ' needs you' : ''} · ${w.n} waiting`;
        if (words !== lampSays) { lampSays = words; lampAt.innerHTML = kind ? MARK[kind] : ''; }
        const on = w.need ? [] : scores.turns(); if (on.length) { turns(on, w, words, kind, fresh); return; } endTurns();
        if (words !== marked) { marked = words; $('los-line').innerHTML = kind ? MARK[kind] + words : ''; $('los-line').dir = 'ltr'; if (fresh && kind) { $('los-line').firstChild.classList.add('swell'); $('los-line').animate?.([{ opacity: 0 }, { opacity: 1 }], 320); } }
        if (words) return;
        const t = [...APPS].sort((a, b) => !!b.ahead - !!a.ahead).map((a) => a.ready && a.line?.()).find(Boolean) || '';
        text($('los-line'), t);
        // By its first real letter, as text usually reads: Hebrew and Arabic scripts start from the right.
        $('los-line').dir = /^[\u0590-\u08ff\ufb1d-\ufefc]/.test(t.replace(/^[^\p{L}]+/u, '')) ? 'rtl' : 'ltr';
      }
      const watchGames = scores.watch(win, () => line()), goGames = () => { sc.awake = true; watchGames.go(); line(); }, hushGames = () => { sc.awake = false; stopTurn(); watchGames.hush(); };
      win.addEventListener('pagehide', hushGames);
      tick(); line();
      new win.MutationObserver(tick).observe(sl, { childList: true, characterData: true, subtree: true, attributes: true });
      win.addEventListener('resize', () => { tick(); calm.measure(); });
      for (const t of ['storage', 'los-data']) win.addEventListener(t, () => { line(); if (sc.awake) watchGames.again(); });

      function choose(released) {
        const a = APPS[ring.target()];
        if (!a.ready) { ring.nod(); return false; }
        ring.finish(); keepTimes();
        shell.open(a.id, front.querySelector('.los-spot'), released);
        return true;
      }

      // He just came from a pick in Gallery. A second pinch on its heels was meant for Gallery, not for
      // the app in front here: a pinch that begins now opens nothing. Swipes and turns count as always.
      const deafTill = arrive ? performance.now() + 700 : 0;
      let began = 0, ended = 0, stray = false;
      const early = (now) => now < deafTill || (began && began < deafTill && (!ended || now - ended < 300));
      const down = (e) => { if (e.type === 'keydown' && (e.key !== 'Enter' || e.repeat)) return; began = performance.now(); ended = 0; };
      const up = (e) => { if (e.type !== 'keyup' || e.key === 'Enter') ended = performance.now(); };
      if (arrive) for (const [t, f] of [['keydown', down], ['pointerdown', down], ['keyup', up], ['pointerup', up]]) win.addEventListener(t, f, true);

      // ---- pinch and twist. The sensor runs while Home is awake and in front, and only then.
      const mine = { ...(getJson('wrist') || {}) }; mine.n ||= {};
      let from0 = 0, over = 0, opened = false;
      const wrist = new Wrist({
        trust: () => mine.clean >= 3,
        flip() { mine.clean = 0; mine.n.flips = (mine.n.flips || 0) + 1; },
        state(s) { if (s !== 'off') mine.state = s; if (s === 'on') mine.took = wrist.took; if (s === 'silent' || s === 'denied') grip.broke(); },
        reading: (angle, now, ts, ready) => grip.feed(angle, now, ts, ready),
      });
      const grip = new Grip({
        grip() { from0 = ring.goal(); shell.used(); },
        turn(n) { shell.used(); if (ring.lead(from0 + n)) { rename(); slide(); } },
        letGo() { ring.settle(); rename(); },
        tap() { asked = false; if (stray) return; opened = choose(true); },
        count(k, v) { mine.n[k] = k === 'most' ? Math.max(mine.n[k] || 0, v) : (mine.n[k] || 0) + 1; },
      });
      function keepWrist() { if (wrist.hz) mine.hz = wrist.hz; if (mine.state) trySet('wrist', JSON.stringify(mine)); }
      // Pinched in the page's first moment, and no sensor ever showed itself: open, as without a band.
      let noBand = 0;
      const ifNoBand = (now) => { clearTimeout(noBand); if (!wrist.marked) noBand = setTimeout(() => { if (!wrist.marked && asked) { asked = false; const long = grip.p && performance.now() - grip.p.t0 > 300; grip.drop(); ring.press(false); if (!stray) choose(long); } }, Math.max(0, NOBAND_MS - now)); };
      let asked = false;                        // a pinch still waiting for that answer
      function rest() {                         // leaving Home, hidden, or the lens at rest
        if (wrist.watched()) mine.clean = (mine.clean || 0) + 1;
        asked = false; clearTimeout(noBand); grip.cancel(); ring.press(false); keepTimes(); wrist.stop(); hushGames();
      }
      win.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        if (e.repeat) { e.preventDefault(); return; }
        if (!grip.p) stray = early(performance.now());
        if (!grip.p && !wrist.able()) { if (stray) e.preventDefault(); return; }   // no band, or not allowed: a pinch opens at once, as before
        e.preventDefault();
        const now = performance.now();
        grip.down(now, !!wrist.count && now - wrist.at < 250, wrist.hz); if (!stray) ring.press(true);
        asked = !wrist.marked; ifNoBand(now);
      });
      win.addEventListener('keyup', (e) => {
        if (e.key !== 'Enter' || !grip.p) return;
        e.preventDefault(); over = performance.now(); ring.press(false); grip.up(over);
      });
      // A pinch that arrives as a bare click opens at once; one that belongs to the pinch above doesn't count twice.
      front.addEventListener('click', () => { const now = performance.now(); if (!grip.p && now - over > 300 && !early(now)) choose(); });
      win.addEventListener('blur', (e) => { if (e.target === window) { grip.cancel(); ring.press(false); } });

      win.addEventListener('keydown', (e) => {  // a swipe turns the ring; focus stays where it is
        const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (!d) return;
        e.preventDefault();
        asked = false;
        if (grip.p) { opened = false; grip.swipe(performance.now()); ring.press(false); if (opened) return; }
        turn(d);
        if (doc.activeElement !== front) front.focus({ preventScroll: true });
      });
      doc.addEventListener('visibilitychange', () => {   // rest says this too
        if (!doc.hidden) { tick(); wrist.start(); piece.play(); news.go(); if (!calm.state || calm.state === 'active') goGames(); return; }
        rest(); piece.pause(); news.hush();
        if (document.hidden) calm.reset();      // really hidden: he comes back to Home as he uses it
      });
      // Swiping up five times on Home shows the quiet record of starts and returns.
      let ups = 0, at = 0;
      doc.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowUp' || e.repeat) { ups = 0; return; }
        const now = performance.now(); ups = now - at < 1500 ? ups + 1 : 1; at = now;
        if (ups === 5) { ups = 0; keepTimes(); shell.starts(); }
      });
      // ---- for rest.js: may the art play, and the ways between the three states
      const dark = () => shell.low();           // battery low: straight to the clock
      shell.calm({
        async ready() {
          if (dark()) return false;
          const y = piece.on ? true : await Promise.race([loadPiece(forIdle()), new Promise((ok) => win.setTimeout(ok, 3000))]);
          if (y && y !== true && !piece.on) piece.use(y);
          return !!y && !dark();
        },
        idle() { rest(); calm.idle(); piece.play(); },
        dark(then) { if (calm.state === 'active') rest(); calm.dark(() => { piece.pause(); then(); }); },
        wake() { calm.wake(); wrist.start(); goGames(); piece.play(); if (!mine0 && piece.on) win.setTimeout(() => { if (calm.state === 'active') { piece.pause(); piece.use(null); calm.measure(); } }, 400); },
        // Opening Gallery on the piece that stands here: it grows into Gallery's own.
        grow: () => (mine0 && piece.on && get('gallery:last') === mine0 && !reduced() ? calm.open() : null),
        back: () => { calm.back(); piece.play(); },
        still: () => piece.canvas, leave: () => piece.leave(), state: () => ({ state: calm.state, at: calm.at(), piece: piece.id, frame: piece.frame(), playing: piece.playing, moving: calm.moving(), scale: ring.scale() }),
      });
      if (arrive) {
        const y = readyPiece(arrive.put || arrive.out);
        if (y) piece.use(y, arrive.frame);
        calm.arrive(!!arrive.out); if (!doc.hidden) piece.play();
      }
      if (mine0 && !piece.on) loadPiece(mine0).then((y) => { if (!y) ring.aside(false); if (!y || piece.on || !win.document.getElementById('los-piece')) return; piece.use(y); if (calm.state === 'active' && !calm.moving()) calm.appear(); if (!doc.hidden) piece.play(); });

      front.focus({ preventScroll: true });
      shell.ring(ring, rest, Object.assign(() => grip.active(performance.now()), { wrist: () => wrist.state }));
      if (!doc.hidden) { wrist.start(); news.go(); goGames(); }
    } }],
  };
}

// Said once, the first time he opens an app that he also has on its own.
export function hello(a, done) {
  return {
    html: `<main class="los-say" style="--hue:${a.hue}"><div>${a.glyph}<h1>${esc(a.hello[0])}</h1><p>${esc(a.hello[1])}</p></div></main>`,
    scripts: [{ run() {
      // The pinch that brought it here, doubled, must not wipe it unread: pinches count from 0.85 s after it is on the display. Swipes and Back at once.
      let over = false, seen = Infinity;
      this.requestAnimationFrame(() => this.requestAnimationFrame(() => { seen = performance.now(); }));
      const go = (e) => { e.preventDefault(); e.stopImmediatePropagation(); if (over || e.repeat || (!/^Arrow/.test(e.key) && !(performance.now() - seen >= 850))) return; over = true; trySet(`hello:${a.id}`, '1'); done(e); };
      this.addEventListener('keydown', go, true);
      this.addEventListener('pointerdown', go, true);
    } }],
  };
}

const ago = (ms) => (ms < 6e4 ? `${Math.max(1, Math.round(ms / 1000))} s` : ms < 36e5 ? `${Math.round(ms / 6e4)} min` : ms < 864e5 ? `${(ms / 36e5).toFixed(1)} h` : `${Math.round(ms / 864e5)} days`);
// How the ring has run on these glasses: the usual and the worst time between
// frames, and the work in one. 17 ms is as smooth as the display goes.
export function ringTimes() {
  const all = getJson('ring'); if (!all) return null;
  const at = (h) => { const e = Object.entries(h).map(([ms, n]) => [Number(ms), n]).sort((a, b) => a[0] - b[0]), sum = e.reduce((s, x) => s + x[1], 0); let c = 0; return { usual: e.find((x) => (c += x[1]) >= sum / 2)?.[0] ?? 0, worst: e.at(-1)?.[0] ?? 0, frames: sum }; };
  return { gap: at(all.gap), work: at(all.work), plain: all.plain };
}
const turned = () => { const r = ringTimes(); return r ? `<li><b>Ring</b><span>${r.gap.usual} ms usual</span><em>${r.gap.worst} ms worst${r.plain ? ', no glow' : ''}</em></li><li><b>Its work</b><span>${r.work.usual} ms usual</span><em>${r.work.worst} ms worst</em></li>` : ''; };
// One line to read aloud: is the wrist seen, readings a second, turns, turns whose pinch
// was cut short, pinches the glasses took or whose readings stopped, and the largest turn.
const SAY = { on: 'on', wait: 'not ready', none: 'not available', denied: 'not allowed', silent: 'no signal' };
export function wristLine() {
  const m = getJson('wrist'); if (!m) return '';
  const n = m.n || {};
  return `${SAY[m.state] || m.state}${m.hz ? `, ${m.hz}/s` : ''}, ${n.turns || 0} turns, ${n.cut || 0} cut, ${n.lost || 0} lost, ${n.most || 0}°`;
}
export function starts() {
  const list = (getJson('log') || []).filter((e) => e.e === 'start' || e.e === 'back').slice(-3).reverse();
  const row = (e) => `<li><b>${new Date(e.t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</b><span>${e.e === 'start' ? 'New start' : 'Stayed on'}${e.away ? `, away ${e.near ? 'about ' : ''}${ago(e.away)}` : ''}</span><em>${e.b == null ? '' : `${e.b}%`}</em></li>`;
  const use = battery(getJson('log') || []);
  const sum = (name, u) => (u.ms < 6e4 ? '' : `<li><b>${name}</b><span>${ago(u.ms)}</span><em>${u.drop}% used${u.ms >= 9e5 ? `, ${(u.drop / (u.ms / 36e5)).toFixed(0)}%/h` : ''}</em></li>`);
  return { html: `<main class="los-starts"><h1>Starts and returns</h1><ol>${list.map(row).join('') || '<li><span>None yet</span></li>'}</ol><ol class="use">${sum('Awake', use.awake)}${sum('At rest', use.rest)}${turned()}${wristLine() ? `<li class="wrist"><b>Wrist</b><span>${wristLine()}</span></li>` : ''}</ol></main>`, scripts: [] };
}
// Battery used awake and at rest, over the kept record. Time away, charging, and
// stretches that ended without a word (he left) are not counted.
export function battery(log) {
  const out = { awake: { ms: 0, drop: 0 }, rest: { ms: 0, drop: 0 } };
  let resting = false, away = false;
  for (let i = 0; i < log.length; i++) {
    const a = log[i], z = log[i + 1];
    if (a.e === 'rest') resting = true; else if (a.e === 'wake' || a.e === 'start' || a.e === 'back') resting = away = false;
    if (a.e === 'hide') away = true;
    if (!z || away || z.e === 'start' || a.c || z.c || a.b == null || z.b == null || z.t < a.t) continue;
    const u = resting ? out.rest : out.awake; u.ms += z.t - a.t; u.drop += Math.max(0, a.b - z.b);
  }
  return out;
}
export { reduced };
