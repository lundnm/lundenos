// Home, and the two small screens LundenOS draws itself. Each is run by
// scope.js like an app, so leaving one stops everything it started.
import { APPS, app } from './apps.js';
import { drawArc, hue } from './arc.js';
import { get, getJson, trySet } from './data.js';
import { createRing } from './ring.js';
import { Grip, NOBAND_MS, Wrist } from './twist.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const HOME = `<main class="los-home" aria-label="Home">
  <canvas class="los-arc" id="los-arc" aria-hidden="true"></canvas>
  <div class="los-now"><p class="los-time" id="los-time"></p><p class="los-side"><span id="los-temp"></span><span id="los-half"></span></p></div>
  <p class="los-date" id="los-date"></p>
  <p class="los-line" id="los-line"></p>
  <canvas class="los-ring" id="los-ring" aria-hidden="true"></canvas>
  <button type="button" class="los-front"><i class="los-spot" aria-hidden="true"></i><span class="los-name" id="los-name"></span></button>
  <div data-sl-host hidden></div>
</main>`;

// shell: { open(id, spot, released), starts(), used(), ring(ring, stop, busy) }.  from: the app he came from, for focus.
export function home(shell, from) {
  return {
    html: HOME,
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
      const ring = createRing(win, $('los-ring'), APPS, {
        start: APPS.findIndex((a) => a.id === last), reduced,
        onMove(p) {
          const near = Math.round(p), i = ((near % N) + N) % N, off = p - near;
          if (i !== shown) { shown = i; name.innerHTML = APPS[i].name + (APPS[i].ready ? '' : '<small>Soon</small>'); }
          name.style.opacity = off ? Math.max(0, 1 - Math.abs(off) * 3.2).toFixed(3) : '';
          name.style.transform = off ? `translateX(${(-off * 25).toFixed(2)}vmin)` : '';
        },
      });
      rename();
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
        ring.size((u / 6) * dpr, now);
      }
      const text = (el, t) => { if (el.textContent !== t) el.textContent = t; };
      // "Thu, Dec 24". Looked at whenever the time is, so it has no timer of its own.
      const today = () => { const f = /^(\d{4})-(\d\d)-(\d\d)$/.exec(new URLSearchParams(location.search).get('statusDate') || get('status-date') || ''); return (f ? new Date(+f[1], f[2] - 1, +f[3]) : new Date()).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }); };
      function tick() {                        // once a minute, and when the temperature changes
        const s = win.statusLine.state(), [t, half] = s.time.split(' ');
        text($('los-time'), t); text($('los-half'), half); text($('los-temp'), s.temp);
        $('los-temp').className = s.state;
        text($('los-date'), today());
        draw(hour(s.time));
      }
      function line() {
        const t = APPS.map((a) => a.ready && a.line?.()).find(Boolean) || '';
        text($('los-line'), t);
        // By its first real letter, as text usually reads: Hebrew and Arabic scripts start from the right.
        $('los-line').dir = /^[\u0590-\u08ff\ufb1d-\ufefc]/.test(t.replace(/^[^\p{L}]+/u, '')) ? 'rtl' : 'ltr';
      }
      tick(); line();
      new win.MutationObserver(tick).observe(sl, { childList: true, characterData: true, subtree: true, attributes: true });
      win.addEventListener('resize', tick);
      win.addEventListener('storage', line);
      win.addEventListener('los-data', line);

      function choose(released) {
        const a = APPS[ring.target()];
        if (!a.ready) { ring.nod(); return false; }
        ring.finish(); keepTimes();
        shell.open(a.id, front.querySelector('.los-spot'), released);
        return true;
      }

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
        tap() { asked = false; opened = choose(true); },
        count(k, v) { mine.n[k] = k === 'most' ? Math.max(mine.n[k] || 0, v) : (mine.n[k] || 0) + 1; },
      });
      function keepWrist() { if (wrist.hz) mine.hz = wrist.hz; if (mine.state) trySet('wrist', JSON.stringify(mine)); }
      // Pinched in the page's first moment, and no sensor ever showed itself: open, as without a band.
      let noBand = 0;
      const ifNoBand = (now) => { clearTimeout(noBand); if (!wrist.marked) noBand = setTimeout(() => { if (!wrist.marked && asked) { asked = false; const long = grip.p && performance.now() - grip.p.t0 > 300; grip.drop(); ring.press(false); choose(long); } }, Math.max(0, NOBAND_MS - now)); };
      let asked = false;                        // a pinch still waiting for that answer
      function rest() {                         // leaving Home, hidden, or the lens at rest
        if (wrist.watched()) mine.clean = (mine.clean || 0) + 1;
        asked = false; clearTimeout(noBand); grip.cancel(); ring.press(false); keepTimes(); wrist.stop();
      }
      win.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        if (e.repeat) { if (grip.p) e.preventDefault(); return; }
        if (!grip.p && !wrist.able()) return;   // no band, or not allowed: a pinch opens at once, as before
        e.preventDefault();
        const now = performance.now();
        grip.down(now, !!wrist.count && now - wrist.at < 250, wrist.hz); ring.press(true);
        asked = !wrist.marked; ifNoBand(now);
      });
      win.addEventListener('keyup', (e) => {
        if (e.key !== 'Enter' || !grip.p) return;
        e.preventDefault(); over = performance.now(); ring.press(false); grip.up(over);
      });
      // A pinch that arrives as a bare click opens at once; one that belongs to the pinch above doesn't count twice.
      front.addEventListener('click', () => { if (!grip.p && performance.now() - over > 300) choose(); });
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
      doc.addEventListener('visibilitychange', () => { if (doc.hidden) rest(); else { tick(); wrist.start(); } });   // rest says this too
      // Swiping up five times on Home shows the quiet record of starts and returns.
      let ups = 0, at = 0;
      doc.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowUp' || e.repeat) { ups = 0; return; }
        const now = performance.now(); ups = now - at < 1500 ? ups + 1 : 1; at = now;
        if (ups === 5) { ups = 0; keepTimes(); shell.starts(); }
      });
      front.focus({ preventScroll: true });
      shell.ring(ring, rest, Object.assign(() => grip.active(performance.now()), { wrist: () => wrist.state }));
      if (!doc.hidden) wrist.start();
    } }],
  };
}

// Said once, the first time he opens an app that he also has on its own.
export function hello(a, done) {
  return {
    html: `<main class="los-say" style="--hue:${a.hue}"><div>${a.glyph}<h1>${esc(a.hello[0])}</h1><p>${esc(a.hello[1])}</p></div></main>`,
    scripts: [{ run() {
      let over = false;
      const go = (e) => { e.preventDefault(); e.stopImmediatePropagation(); if (over || e.repeat) return; over = true; trySet(`hello:${a.id}`, '1'); done(e); };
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
