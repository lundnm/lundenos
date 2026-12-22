// Home, and the two small screens LundenOS draws itself. Each is run by
// scope.js like an app, so leaving one stops everything it started.
import { APPS, app } from './apps.js';
import { drawArc, hue } from './arc.js';
import { getJson, trySet } from './data.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const waiting = APPS.filter((a) => !a.ready);

const slot = (a, i) => (a.ready
  ? `<button type="button" class="los-app" id="los-${a.id}" data-app="${a.id}" style="--hue:${a.hue};grid-column:${i + 1}"><i aria-hidden="true"></i>${a.glyph}<b>${a.name}</b></button>`
  : `<span class="los-app off" style="--hue:${a.hue};grid-column:${i + 1}" aria-hidden="true">${a.glyph}</span>`);

const HOME = `<main class="los-home" aria-label="Home">
  <canvas class="los-arc" id="los-arc" aria-hidden="true"></canvas>
  <div class="los-now"><p class="los-time" id="los-time"></p><p class="los-side"><span id="los-temp"></span><span id="los-half"></span></p></div>
  <p class="los-line" id="los-line"></p>
  <div class="los-row" id="los-row">${APPS.map(slot).join('')}${waiting.length ? `<p class="los-soon" style="grid-column:${APPS.length - waiting.length + 1} / -1" aria-label="${waiting.map((a) => a.name).join(', ')}: soon"><span>Soon</span></p>` : ''}</div>
  <div data-sl-host hidden></div>
</main>`;

// shell: { open(id, el), log() }.  from: the app he came from, for focus.
export function home(shell, from) {
  return {
    html: HOME,
    // The shared status line runs here too, out of sight: Home's large time and
    // temperature are that line, drawn bigger (one clock, one weather reading).
    scripts: [{ shared: 'status-line', data: { key: 'lundenos' } }, { run() {
      const win = this, doc = win.document, $ = (id) => doc.getElementById(id);
      const canvas = $('los-arc'), sl = $('status-line');
      let drawn = '';

      function hour(time) { const m = /^(\d+):(\d+) (AM|PM)$/.exec(time); return m ? (m[1] % 12) + (m[3] === 'PM' ? 12 : 0) + m[2] / 60 : 12; }
      function draw(h) {
        const box = canvas.getBoundingClientRect(), u = parseFloat(getComputedStyle(doc.documentElement).getPropertyValue('--los-u')) || 6;
        const dpr = Math.min(window.devicePixelRatio || 1, 2), key = [h, box.width, box.height, dpr].join();
        if (key === drawn || !box.width) return;
        drawn = key;
        drawArc(canvas, h, box.width, box.height, u, dpr);
        doc.querySelector('.los-home').style.setProperty('--now', hue(h).map(Math.round).join(','));
      }
      const text = (el, t) => { if (el.textContent !== t) el.textContent = t; };
      function tick() {                        // once a minute, and when the temperature changes
        const s = win.statusLine.state(), [t, half] = s.time.split(' ');
        text($('los-time'), t); text($('los-half'), half); text($('los-temp'), s.temp);
        $('los-temp').className = s.state;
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

      // On each button, not on the row: Chromium's navigation takes anything with a click handler for a control.
      for (const b of doc.querySelectorAll('.los-app[data-app]')) b.addEventListener('click', () => shell.open(b.dataset.app, b));
      // Swiping up five times on Home shows the quiet record of starts and returns.
      let ups = 0, at = 0;
      doc.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowUp' || e.repeat) { ups = 0; return; }
        const now = performance.now(); ups = now - at < 1500 ? ups + 1 : 1; at = now;
        if (ups === 5) { ups = 0; shell.starts(); }
      });
      ($(`los-${app(from) ? from : 'notes'}`) || doc.querySelector('.los-app[data-app]')).focus({ preventScroll: true });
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
export function starts() {
  const list = (getJson('log') || []).filter((e) => e.e === 'start' || e.e === 'back').slice(-6).reverse();
  const row = (e) => `<li><b>${new Date(e.t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</b><span>${e.e === 'start' ? 'New start' : 'Stayed on'}${e.away ? `, away ${e.near ? 'about ' : ''}${ago(e.away)}` : ''}</span><em>${e.b == null ? '' : `${e.b}%`}</em></li>`;
  const use = battery(getJson('log') || []);
  const sum = (name, u) => (u.ms < 6e4 ? '' : `<li><b>${name}</b><span>${ago(u.ms)}</span><em>${u.drop}% used${u.ms >= 9e5 ? `, ${(u.drop / (u.ms / 36e5)).toFixed(0)}%/h` : ''}</em></li>`);
  return { html: `<main class="los-starts"><h1>Starts and returns</h1><ol>${list.map(row).join('') || '<li><span>None yet</span></li>'}</ol><ol class="use">${sum('Awake', use.awake)}${sum('At rest', use.rest)}</ol></main>`, scripts: [] };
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
