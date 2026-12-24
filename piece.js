// The centrepiece: one Gallery piece standing in the ring, large when Home is
// idle, and coming apart into its own light when the lens goes dark.
//
// Nothing about a piece is worked out here: its shape, its place and its points
// come ready from piece/ (tools/pieces.mjs). A filmed piece plays Gallery's own
// file. A piece moves on its own timer at its own speed, never above 24 frames a
// second, and the ring always comes first.
const TAU = Math.PI * 2, clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), smooth = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
const page = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
export const PIECES = ['beer', 'campfire', 'fish-tank', 'ocean', 'fireworks', 'neon-tokyo', 'slot-machines', 'night-city', 'cigarette', 'tree', 'snow-globe', 'fireplace', 'hologram', 'disco-ball', 'cocktail'];
const at = (p) => new URL(p, document.baseURI).href;
// Too thin for the ring as it is: it has a look of its own there, and the app straight behind it stands aside.
export const ALONE = ['cigarette'];
export const filmOf = (id) => at(`./in/gallery/art3d/${id}.reel`);
const CELL = 56, PER = 12, BIG = 480, FLY = 0.4;             // points stand on a 56 by 56 grid; a film is 8 sheets of 12

// ------------------------------------------------------------------ loading. One piece is kept ready per page.
let ready = null;                                          // { id, meta, shape, blobs, sheets, dots, pts }
const loading = new Map();
const get = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`${u} ${r.status}`); return r; };
async function bitmap(blob) {
  if (typeof createImageBitmap === 'function') { try { const b = await createImageBitmap(blob); if (b?.width) return b; } catch { /* below */ } }
  const url = URL.createObjectURL(blob), i = new Image();
  try { i.src = url; await i.decode(); const c = page(i.naturalWidth, i.naturalHeight); c.getContext('2d').drawImage(i, 0, 0); return c; } finally { URL.revokeObjectURL(url); }
}
async function fetchPiece(id) {
  const [meta, shape, ringed, reel] = await Promise.all([get(at(`./piece/${id}.json`)).then((r) => r.json()), get(at(`./piece/${id}.webp`)).then((r) => r.blob()).then(bitmap),
    ALONE.includes(id) ? get(at(`./piece/${id}-ring.webp`)).then((r) => r.blob()).then(bitmap) : null,
    ['tree', 'snow-globe', 'fireplace', 'hologram', 'disco-ball', 'cocktail'].includes(id) ? get(filmOf(id)).then((r) => r.arrayBuffer()) : null]);
  const x = { id, meta, shape, ringed, blobs: null, sheets: [], busy: false };
  if (reel) { const n = new DataView(reel); let o = 32; x.blobs = Array.from({ length: 8 }, (_, k) => { const size = n.getUint32(k * 4, true); o += size; return new Blob([new Uint8Array(reel, o - size, size)], { type: 'image/webp' }); }); }
  // One small soft dot per colour, side by side.
  const D = 16; x.dots = page(D * meta.dots.length, D); const c = x.dots.getContext('2d');
  meta.dots.forEach((k, i) => {
    const g = c.createRadialGradient(i * D + 8, 8, 0, i * D + 8, 8, 8), css = (q, a) => `rgba(${q.map((v) => Math.min(255, v | 0))},${a})`;
    g.addColorStop(0, css(k.map((v) => v + (255 - v) * 0.25), 1)); g.addColorStop(0.28, css(k, 0.9)); g.addColorStop(0.5, css(k, 0.22)); g.addColorStop(1, css(k, 0));
    c.fillStyle = g; c.fillRect(i * D, 0, D, D);
  });
  // When each spot lets go (from the top down), and each point's own way up.
  let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  x.wait = Float32Array.from({ length: CELL * CELL }, (_, n) => 0.5 * clamp(((n / CELL | 0) / CELL - 0.08) / 0.84) + 0.1 * rnd());
  x.pts = meta.pts.map(([i, j, dot], k) => ({ x: (i + 0.5) / CELL, y: (j + 0.5) / CELL, w: x.wait[j * CELL + i], dot, lit: meta.lit?.[k], end: rnd(), end2: rnd(), sway: (rnd() - 0.5) * 2, big: 0.7 + 0.6 * rnd() }));
  return x;
}
async function sheet(x, k) { if (!x.blobs || x.sheets[k]) return; const b = await bitmap(x.blobs[k]); if (x.dropped || x.sheets[k]) b.close?.(); else x.sheets[k] = b; }
// Ready to show frame `f` at once. Resolves to the piece, or null: a piece that can't load is simply not there.
export function loadPiece(id, f = 0) {
  if (!PIECES.includes(id)) return Promise.resolve(null);
  const first = (f / PER) | 0;
  const got = ready?.id === id ? Promise.resolve(ready) : loading.get(id) || (() => { const p = fetchPiece(id).finally(() => loading.delete(id)); loading.set(id, p); return p; })();
  return got.then(async (x) => { x.dropped = false; await sheet(x, first % 8); if (ready && ready !== x) drop(ready); ready = x; return x; }).catch(() => null);
}
export const readyPiece = (id) => (ready?.id === id && (!ready.blobs || ready.sheets.some(Boolean)) ? ready : null);
const drop = (x) => { x.dropped = true; x.sheets.forEach((s) => s?.close?.()); x.sheets = []; };
function trim(x) { for (let k = 1; k < 8; k++) { x.sheets[k]?.close?.(); delete x.sheets[k]; } }   // away from Home, only the first second stays

// ------------------------------------------------------------------ drawing
const small = page(80, 80), sm = small.getContext('2d'), rim = page(80, 80), hole = page(CELL, CELL), hc = hole.getContext('2d'), holes = hc.createImageData(CELL, CELL);
{ // a whole scene fades out at its edges, so it never shows as a box
  const r = rim.getContext('2d'), d = r.createImageData(80, 80);
  for (let j = 0; j < 80; j++) for (let i = 0; i < 80; i++) d.data[(j * 80 + i) * 4 + 3] = 255 * smooth((1 - Math.abs((i + 0.5) / 40 - 1)) / 0.22) * smooth((1 - Math.abs((j + 0.5) / 40 - 1) / 0.75) / 0.13);
  r.putImageData(d, 0, 0);
}
const buf = page(BIG, BIG), bx = buf.getContext('2d');      // the piece as it looks now; made again only when its own frame changes

// o: { still() (no movement: low battery, reduced motion), foot() (the ring's floor, on a 600 px display), ring }
export function createPiece(win, canvas, o) {
  const ctx = canvas.getContext('2d');
  let x = null, f = 0, way = 1, gap = 0, side = BIG, made = '', timer = 0, due = 0, playing = false, last = '', dirty = null, scale = 1;
  let G = 0, S = 0, clock = null, here = 1;
  const n = () => x.meta.frames, wrap = (v) => ((v % n()) + n()) % n(), has = (v) => !x.blobs || !!x.sheets[(wrap(v) / PER) | 0];

  function decode() {                                      // the next sheets of the film, one at a time, off this thread
    if (!x?.blobs || x.busy || !playing) return;
    const now = (f / PER) | 0; let k = -1;
    for (let i = 0; i < 8 && k < 0; i++) if (!x.sheets[(now + i) % 8]) k = (now + i) % 8;
    if (k < 0) return;
    const y = x; y.busy = true;
    sheet(y, k).then(() => { y.busy = false; if (y === x) decode(); }, () => { y.busy = false; });
  }
  function step() {                                        // if the next second isn't decoded yet, it plays back the way it came
    if (!x.blobs) { if (!S) f = (f + 1) % n(); return; }    // coming apart, it holds its picture: the points are that picture's
    if (way < 0 && has(gap)) way = 1;
    if (!has(f + way)) { if (way > 0) gap = f + way; way = -way; }
    if (has(f + way)) f = wrap(f + way);
  }
  function make(g) {
    const G = Math.round(g * 12) / 12;                     // its light changes in steps too small to see, not on every frame
    const key = `${x.id}/${f}/${G}`; if (key === made) return; made = key;
    const m = x.meta; bx.setTransform(1, 0, 0, 1, 0, 0); bx.globalAlpha = 1;
    side = m.film ? Math.round(m.fh / m.scale) : BIG;      // a film in its own pixels, an 8-bit piece in whole ones
    bx.globalCompositeOperation = 'source-over'; bx.clearRect(0, 0, side, side);
    if (m.film) {
      const img = x.sheets[(f / PER) | 0], c = f % PER; if (!img) { made = ''; return; }
      bx.imageSmoothingEnabled = true; bx.drawImage(img, (c % 4) * m.fw, ((c / 4) | 0) * m.fh, m.fw, m.fh, (side - m.fw) / 2, (side - m.fh) / 2 + Math.round(m.dy * side), m.fw, m.fh);
      const k = f >> 1; bx.globalCompositeOperation = 'destination-in'; bx.drawImage(x.shape, (k % 8) * 80, ((k / 8) | 0) * 80, 80, 80, 0, 0, side, side);
    } else {
      bx.imageSmoothingEnabled = false; bx.drawImage(x.shape, (f % 8) * 80, ((f / 8) | 0) * 60, 80, 60, 0, BIG / 8, BIG, BIG * 0.75);
      if (x.ringed && G < 1) { bx.globalAlpha = 1 - G; bx.drawImage(x.ringed, (f % 8) * 80, ((f / 8) | 0) * 60, 80, 60, 0, BIG / 8, BIG, BIG * 0.75); bx.globalAlpha = 1; }
      bx.imageSmoothingEnabled = true;
      if (m.scene && G < 1) { sm.globalCompositeOperation = 'copy'; sm.globalAlpha = 1; sm.fillStyle = `rgba(0,0,0,${G})`; sm.fillRect(0, 0, 80, 80); sm.globalCompositeOperation = 'lighter'; sm.globalAlpha = 1 - G; sm.drawImage(rim, 0, 0); bx.globalCompositeOperation = 'destination-in'; bx.drawImage(small, 0, 0, BIG, BIG); }
    }
    if (G < 1) { bx.globalCompositeOperation = 'source-atop'; bx.fillStyle = `rgba(0,0,0,${(0.2 * (1 - G)).toFixed(3)})`; bx.fillRect(0, 0, side, side); }   // in the ring it is dimmer than the clock, but never see-through
  }
  // Where it stands: the box it is drawn in, from the ring to large.
  function box() {
    const m = x.meta, a = m.ring, w = a * (BIG / a) ** G, y0 = o.foot() - m.up - m.box[3] * a + a / 2;
    return { w, x: 300 - w / 2, y: y0 + (300 - y0) * G - w / 2 };
  }
  function clear() { if (dirty) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(...dirty); dirty = null; } }
  function draw() {
    if (!x) { clear(); last = ''; return; }
    const { w, x: L, y: T } = box(), key = [x.id, f, w.toFixed(2), T.toFixed(2), S.toFixed(4), here.toFixed(3), scale].join(); if (key === last) return; last = key;
    if (S < 0.66) make(G);
    clear();
    ctx.setTransform(scale, 0, 0, scale, 0, 0); ctx.globalCompositeOperation = 'source-over';
    if (here <= 0 || S >= 1) return;
    if (S < 0.66) {
      ctx.globalAlpha = here; ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = w < side * 0.9 ? 'medium' : 'low';
      ctx.drawImage(buf, 0, 0, side, side, L, T, w, w);
      if (S > 0) {
        const d = holes.data, wt = x.wait; for (let i = 0; i < wt.length; i++) d[i * 4 + 3] = 255 * (1 - smooth((S - wt[i]) / 0.07)); hc.putImageData(holes, 0, 0);
        ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'destination-in'; ctx.drawImage(hole, L, T, w, w);
      }
    }
    if (S > 0) rise(L, T, w);
    const e = 2, y = S > 0 ? 0 : T - e;
    dirty = S > 0 ? [0, 0, canvas.width, canvas.height] : [Math.floor((L - e) * scale), Math.floor(y * scale), Math.ceil((w + 2 * e) * scale) + 1, Math.ceil((w + 2 * e) * scale) + 1];
  }
  function rise(L, T, w) {                                 // its light goes up into the clock
    ctx.globalCompositeOperation = 'lighter';
    const c = clock, r0 = (w / CELL) * 1.5, skip = o.ring.late() ? 2 : 1;
    for (let i = 0; i < x.pts.length; i += skip) {
      const q = x.pts[i], u = (S - q.w) / FLY; if (u <= 0 || u >= 1 || (q.lit && !(parseInt(q.lit[f >> 2], 16) >> (f & 3) & 1))) continue;   // only what is really there
      const k = smooth(u) * 0.75 + u * u * 0.25, X = L + q.x * w, Y = T + q.y * w, k2 = k * Math.sqrt(k);
      const px = X + (c.x + q.end * c.w - X) * k2 + Math.sin(Math.PI * u) * q.sway * 34 * (w / BIG), py = Y + (c.y + (0.15 + 0.7 * q.end2) * c.h - Y) * k, r = (r0 + (5 - r0) * k) * q.big;
      ctx.globalAlpha = here * 0.85 * smooth(u / 0.12) * (1 - smooth((u - 0.8) / 0.2)) * (1 - 0.4 * k);
      ctx.drawImage(x.dots, q.dot * 16, 0, 16, 16, px - r, py - r, 2 * r, 2 * r);
    }
    ctx.globalAlpha = 1;
  }

  // ---- its own time
  function tick() {
    timer = 0; if (!playing || !x) return;
    if (o.still()) { playing = false; return; }            // the battery has just run low
    step(); decode();
    if (o.moves() || (o.ring.moving() && o.ring.late())) { /* drawn with the rest of the motion, or skipped: the ring comes first */ } else draw();
    const t = performance.now(), ms = 1000 / Math.min(24, x.meta.fps); due = due + ms < t ? t + ms : due + ms;
    timer = win.setTimeout(tick, Math.max(0, due - t));
  }
  return {
    size(k) { if (k !== scale || !canvas.width || canvas.width !== Math.round(600 * k)) { scale = k; canvas.width = canvas.height = Math.round(600 * k); dirty = null; last = ''; draw(); } },
    use(y, frame = 0) {
      x = y; f = y ? frame % y.meta.frames : 0; way = 1; made = last = '';
      if (y && !has(f)) { const k = y.sheets.findIndex(Boolean); f = k < 0 ? 0 : k * PER + (k < ((f / PER) | 0) ? PER - 1 : 0); }   // the nearest moment that is decoded
    },
    set(g, s, c, h = 1) { G = g; S = s; clock = c; here = h; draw(); },
    play() { if (playing || !x) return; if (o.still()) return; playing = true; due = performance.now() + 1000 / x.meta.fps; decode(); timer = win.setTimeout(tick, 1000 / x.meta.fps); },
    pause() { playing = false; win.clearTimeout(timer); timer = 0; },
    leave() { this.pause(); if (x) trim(x); },
    get on() { return !!x; }, get id() { return x?.id || null; }, get playing() { return playing; }, frame: () => f, canvas,
  };
}
