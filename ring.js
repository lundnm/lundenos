// The ring: the apps stand on a level circle at eye height, seen from just
// above. True perspective on two 2D canvases, no WebGL: what is behind the middle
// and what is in front of it, so his centrepiece can stand between them.
//
// Turning is cheap because nothing is drawn from scratch then. Each icon is
// drawn once at a set of angles, in quiet moments, and a frame only lays those
// pictures and the band down in order, far to near. Still, it is the same
// picture as if every line had been drawn there.
//
// Units: the ring's radius is 1. Sizes are for a 600 px display, scaled by `k`.
const NS = 'http://www.w3.org/2000/svg', TAU = Math.PI * 2, RAD = Math.PI / 180;
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const EYE = { tilt: 0, D: 2.4, f: 500, size: 0.385, cy: 273, band: 0.9 };
// Where the ring stands: alone, and with a piece inside (tipped a little more, and lower, so the piece shows).
export const PLACES = { alone: { tilt: 10, cy: 273 }, piece: { tilt: 14, cy: 340 } };
// Eight evenly spaced places hide the second behind the first at each side. The front is spread and the back
// drawn together: one away stands at 60 degrees and two away at 120, as when there were six, three at 150.
export const spread = (th) => th + 0.4469 * Math.sin(th) - 0.0767 * Math.sin(3 * th);
let ct = 1, st = 0;
function aim(at) { EYE.cy = at.cy; if (EYE.tilt !== at.tilt) { EYE.tilt = at.tilt; ct = Math.cos(at.tilt * RAD); st = Math.sin(at.tilt * RAD); } }
const WIDE = 600, ABOVE = 83, HIGH = 230;                   // the part of the display it uses, from ABOVE its centre
const GLOW = 16;                                           // room round each picture for its glow

function project(x, y, z) { const y2 = y * ct - z * st, z2 = z * ct + y * st, k = EYE.f / (EYE.D - z2); return [WIDE / 2 + x * k, EYE.cy - y2 * k, k]; }
const css = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${clamp(a).toFixed(3)})`;
const mix = (a, b, k) => a.map((c, i) => c + (b[i] - c) * k);
const frontness = (c) => Math.exp(-((1 - c) ** 2) * 22);
const page = (w, h) => (typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h }));

// ---- an icon as lines around its centre, in units of its own size
const shapes = new Map();
function shape(svg) {
  if (shapes.has(svg)) return shapes.get(svg);
  const box = document.createElementNS(NS, 'svg'); box.innerHTML = svg.replace(/^<svg[^>]*>|<\/svg>$/g, '');
  box.setAttribute('style', 'position:absolute;visibility:hidden'); document.documentElement.append(box);   // only shapes on the page can be measured
  const out = [];
  for (const el of [...box.children]) {
    const w = Number(el.getAttribute('stroke-width') || 2.4), solid = el.getAttribute('fill') === 'currentColor', d = el.getAttribute('d');
    const parts = d ? d.match(/M[^M]*/g).map((x) => { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', x); box.append(p); return p; }) : [el];
    for (const p of parts) {
      const L = p.getTotalLength(), dot = L < 0.5, n = dot ? 0 : Math.max(16, Math.ceil(L / 1.6)), pts = [];
      for (let i = 0; i <= n; i++) { const q = p.getPointAtLength((L * i) / (n || 1)); pts.push([(q.x - 24) / 48, (24 - q.y) / 48]); }
      const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      if (solid || dot) { const x = (x0 + x1) / 2, y = (y0 + y1) / 2; out.push({ pts: [[x, y], [x + 0.0004, y]], w: solid ? (x1 - x0) / 0.8 : w / 48, dot: true }); continue; }
      const closed = Math.hypot(pts[0][0] - pts[n][0], pts[0][1] - pts[n][1]) < 0.02;
      out.push({ pts, w: w / 48, closed, holds: closed || (x1 - x0 > 0.4 && y1 - y0 > 0.6) });   // an open glass still hides what is behind it
    }
  }
  box.remove();
  shapes.set(svg, out);
  return out;
}

// ---- one icon at one angle. pose: where it stands, how it is turned
function pose(th, lean = 0, nod = 0) {
  const c = Math.cos(th), s = Math.sin(th), front = frontness(c), yaw = 0.72 * s - lean, pitch = nod * front;
  return { c, s, front, near: (c + 1) / 2, cy: Math.cos(yaw), sy: Math.sin(yaw), cp: Math.cos(pitch), sp: Math.sin(pitch), S: EYE.size * (1 + 0.1 * front) };
}
function place(o, q, w) { const y = q[1] * o.S * o.cp - w * o.sp, w2 = w * o.cp + q[1] * o.S * o.sp; return project(o.s + q[0] * o.S * o.cy + w2 * o.sy, y, o.c - q[0] * o.S * o.sy + w2 * o.cy); }
const line = (x, pts, closed) => { x.beginPath(); for (let i = 0; i < pts.length; i++) i ? x.lineTo(pts[i][0], pts[i][1]) : x.moveTo(pts[i][0], pts[i][1]); if (closed) x.closePath(); };

// Unlit is see-through on this display, so a near thing hides a far one only by
// its light being taken away: each picture carries its own black.
function hide(x, P, k0) {
  x.strokeStyle = x.fillStyle = 'rgba(0,0,0,0.95)';
  for (const { g, f, b } of P) for (const q of [b, f]) { line(x, q, g.closed); if (g.holds) x.fill(); x.lineWidth = (g.w + 0.1) * k0; x.stroke(); }
}
function light(x, P, k0, it, o) {
  const l = it.ready ? 0.24 + 0.76 * o.near ** 2 : 0.15 + 0.37 * o.near ** 2, col = it.hue;
  for (const { g, f, b } of P) {                            // the far face, and the walls between: light caught in the thickness
    if (g.dot) { x.beginPath(); x.moveTo(b[0][0], b[0][1]); x.lineTo(f[0][0], f[0][1] + 0.01); x.strokeStyle = css(col, 0.42 * l); x.lineWidth = g.w * k0 * 0.8; x.stroke(); continue; }
    const bucket = [[], [], [], []];
    for (let i = 0; i + 1 < f.length; i++) {
      const dx = g.pts[i + 1][0] - g.pts[i][0], dy = g.pts[i + 1][1] - g.pts[i][1];
      bucket[Math.min(3, (Math.abs((dx * 0.86 - dy * 0.5) / (Math.hypot(dx, dy) || 1)) * 4) | 0)].push(i);
    }
    bucket.forEach((ids, j) => {
      if (!ids.length) return;
      x.beginPath();
      for (const i of ids) { x.moveTo(f[i][0], f[i][1]); x.lineTo(f[i + 1][0], f[i + 1][1]); x.lineTo(b[i + 1][0], b[i + 1][1]); x.lineTo(b[i][0], b[i][1]); x.closePath(); }
      x.fillStyle = css(col, (0.10 + 0.15 * j) * l * (it.ready ? 1 : 0.5)); x.fill();
    });
    line(x, b, g.closed); x.strokeStyle = css(col, 0.34 * l); x.lineWidth = Math.max(0.7, g.w * k0 * 0.28); x.stroke();
  }
  for (const { g, f } of P) {                               // the near face, with a white edge
    line(x, f, g.closed);
    x.strokeStyle = css(col, 0.95 * l); x.lineWidth = Math.max(1.1, g.w * k0 * (g.dot ? 0.8 : it.ready ? 0.58 : 0.46)); x.stroke();
    if (it.ready) { x.strokeStyle = css([255, 255, 255], (0.14 + 0.5 * o.front) * l); x.lineWidth = Math.max(0.6, g.w * k0 * (g.dot ? 0.42 : 0.24)); x.stroke(); }
  }
}

// Glow: the picture shrunk and laid back over itself in soft steps.
let small = [];
function glow(from, w, h, to) {
  const was = small.length && small[0].c.width === w / 2 && small[0].c.height === h / 2;
  if (!was) small = [2, 4, 8, 16].map((d, i) => { const c = small[i]?.c || page(1, 1); c.width = w / d; c.height = h / d; return { c, x: c.getContext('2d') }; });
  let src = from;
  for (const { c, x } of small) { x.globalCompositeOperation = 'copy'; x.drawImage(src, 0, 0, c.width, c.height); src = c; }
  for (let i = 3; i > 0; i--) { const { c, x } = small[i - 1]; x.globalCompositeOperation = 'lighter'; x.globalAlpha = 0.85; x.drawImage(small[i].c, 0, 0, c.width, c.height); x.globalAlpha = 1; }
  to.globalCompositeOperation = 'lighter'; to.globalAlpha = 0.3; to.drawImage(small[0].c, 0, 0, w, h); to.globalAlpha = 1;
}

let ink = null;
function picture(it, o, scale) {                            // -> { img, x, y (its corner), at (the icon's own spot), wide, high }
  const T = 0.17 * o.S * (it.ready ? 1 : 0.55), at = project(o.s, 0, o.c), k0 = at[2] * o.S;
  const P = it.parts.map((g) => ({ g, f: g.pts.map((q) => place(o, q, T / 2)), b: g.pts.map((q) => place(o, q, -T / 2)) }));
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const { f, b } of P) for (const q of [...f, ...b]) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
  const pad = 0.09 * k0 + GLOW, x = Math.floor((x0 - pad) * scale), y = Math.floor((y0 - pad) * scale);
  const w = Math.ceil(((x1 + pad) * scale - x) / 16) * 16, h = Math.ceil(((y1 + pad) * scale - y) / 16) * 16;
  ink ||= page(16, 16);
  ink.width = w; ink.height = h;                            // also clears it
  const out = page(w, h), a = ink.getContext('2d'), z = out.getContext('2d');
  for (const c of [a, z]) { c.setTransform(scale, 0, 0, scale, -x, -y); c.lineCap = c.lineJoin = 'round'; }
  hide(z, P, k0);
  a.globalCompositeOperation = 'lighter'; light(a, P, k0, it, o);
  z.setTransform(1, 0, 0, 1, 0, 0); z.globalCompositeOperation = 'lighter'; z.drawImage(ink, 0, 0);
  glow(ink, w, h, z);
  return { img: out.transferToImageBitmap ? out.transferToImageBitmap() : out, x: x - at[0] * scale, y: y - at[1] * scale, w, h, ...span(o) };
}
function span(o) {                                          // how wide and high it stands, to fit a picture made at a near angle
  const l = place(o, [-0.5, 0], 0), r = place(o, [0.5, 0], 0);
  return { wide: r[0] - l[0], high: project(o.s, 0, o.c)[2] * o.S };
}

// ---- the angles kept: close together near each resting place, where it slows down
const NEAR = [0, 2, -2, 5, -5, 9, -9, 15, -15, 22, -22, 30], FAR = [0, 6, -6, 15, -15, 30];
const APPS = 8, ANGLES = [0, 1, 7, 2, 6, 3, 5, 4].map((i) => spread((i * TAU) / APPS) / RAD).flatMap((s) => (s < 90 || s > 270 ? NEAR : FAR).map((d) => (s + d + 360) % 360));   // eight places
const LOOK = Array.from({ length: 720 }, (_, i) => {         // every half degree -> the kept angles, nearest first
  const far = (a) => { const d = Math.abs(a - i / 2); return Math.min(d, 360 - d); };
  return ANGLES.map((a, j) => [far(a), j]).sort((p, q) => p[0] - q[0]).slice(0, 12).map((p) => p[1]);
});
const kept = new Map();                                     // scale and tilt -> icons: made once per page, not once per visit to Home
function iconsFor(apps, scale, tilt) {
  const key = `${scale}/${tilt}`;
  if (!kept.has(key)) kept.set(key, new Map());
  const set = kept.get(key);
  return apps.map((a) => {
    const k = a.id + !!a.ready;
    if (!set.has(k)) set.set(k, { ready: !!a.ready, hue: a.hue.split(',').map(Number), parts: shape(a.glyph), pics: [] });
    return set.get(k);
  });
}
// In Gallery, where the ring may be about to change its tilt: make its pictures in quiet moments.
let warming = 0;
export function warm(apps, scale, at) {
  warming++; const mine = warming;
  if (!scale || !globalThis.requestIdleCallback) return;
  const icons = iconsFor(apps, scale, at.tilt);
  const some = (t) => {
    if (mine !== warming) return;
    aim(at);
    for (let j = 0; j < ANGLES.length; j++) for (const it of icons) {
      if (it.pics[j]) continue;
      it.pics[j] = picture(it, pose(ANGLES[j] * RAD), scale);
      if (t.timeRemaining() < 5) { requestIdleCallback(some); return; }
    }
  };
  requestIdleCallback(some);
}
export const cool = () => { warming++; };
// The band's points and strengths, for when the ring opens and each frame draws it anew.
const SEG = 120, BAND = Array.from({ length: SEG + 1 }, (_, i) => [Math.sin((i / SEG) * TAU) * EYE.band, Math.cos((i / SEG) * TAU) * EYE.band]);
const SHADES = 9;

export function createRing(win, { far, near }, apps, o) {    // o: { start, at (PLACES), reduced(), onMove(p), onStill() }
  const F = far.getContext('2d'), ctx = near.getContext('2d'), n = apps.length, STEP = TAU / n;
  let scale = 0, tint = null, band = null, bandPlain = null, halo = null, bandAt = 0, icons = [];
  let aside = 0;                                             // 1: the app straight behind the middle isn't drawn
  let open = 0, wide = false, shades = [];                   // how far the ring has opened outward, 0 to 1
  let p = o.start || 0, v = 0, target = p, raf = 0, last = 0, nodAt = 0, nod = 0, making = 0;
  let long = 0, plain = false, strikes = 0;
  let led = false, lead = 0, dip = 0, dipTo = 0;               // following his wrist; the front icon pressed in a little
  const seen = { gap: {}, work: {}, plain: 0 };              // how many frames took how many ms

  function setIcons() { cool(); icons = iconsFor(apps, scale, o.at.tilt); }
  const make = (it, j) => (it.pics[j] ||= picture(it, pose(ANGLES[j] * RAD), scale));

  // The rest of the angles, a few at a time, whenever the page has nothing to do.
  const quiet = win.requestIdleCallback ? (f) => win.requestIdleCallback(f) : (f) => win.setTimeout(() => f({ timeRemaining: () => 5 }), 40);
  function prepare() {
    if (making) return;
    making = quiet((t) => {
      making = 0;
      aim(o.at);
      if (!raf && !open) for (let j = 0; j < ANGLES.length; j++) for (const it of icons) {
        if (it.pics[j]) continue;
        make(it, j);
        if (t.timeRemaining() < 4) { prepare(); return; }
      }
      if (icons.some((it) => { for (let j = 0; j < ANGLES.length; j++) if (!it.pics[j]) return true; return false; })) prepare();
      else for (const k of kept.keys()) if (k !== `${scale}/${o.at.tilt}`) kept.delete(k);   // the other tilt's
    });
  }

  function makeBand() {
    const W = Math.ceil((WIDE * scale) / 16) * 16, H = Math.ceil((HIGH * scale) / 16) * 16, draw = page(W, H), x = draw.getContext('2d');
    bandAt = Math.round((EYE.cy - ABOVE) * scale);
    x.setTransform(scale, 0, 0, scale, 0, -bandAt); x.globalCompositeOperation = 'lighter';
    const shade = (near) => css(mix(tint, [255, 255, 255], 0.45 * near ** 4), 0.9 * (0.13 + 0.87 * near ** 2.2));
    for (let j = 0; j < SEG; j++) {
      const i = (j + SEG / 2) % SEG, a = BAND[i], b = BAND[i + 1], near = (Math.cos(((i + 0.5) / SEG) * TAU) + 1) / 2;
      const A = project(a[0], 0, a[1]), B = project(b[0], 0, b[1]);
      x.beginPath(); x.moveTo(A[0], A[1]); x.lineTo(B[0], B[1]);
      x.strokeStyle = shade(near); x.lineWidth = Math.max(1, A[2] * 0.0062); x.stroke();
    }
    shades = Array.from({ length: SHADES }, (_, i) => shade((i + 0.5) / SHADES));
    const full = page(W, H), z = full.getContext('2d'); z.drawImage(draw, 0, 0); glow(draw, W, H, z);
    halo = page(W, H); glow(draw, W, H, halo.getContext('2d'));
    band = full; bandPlain = draw;
  }
  // The far half goes behind the middle, the near half in front.
  function layBand(img) {
    const cut = Math.round(EYE.cy * scale) - bandAt;
    F.drawImage(img, 0, 0, img.width, cut, 0, bandAt, img.width, cut);
    ctx.drawImage(img, 0, cut, img.width, img.height - cut, 0, bandAt + cut, img.width, img.height - cut);
  }

  function lay(ctx, it, th, lean, spare, press = 1, to = null) {
    // The picture whose turn matches best, moved and sized to exactly where the icon is.
    const c = Math.cos(th); let a = th;
    if (lean) { const q = Math.asin(clamp(Math.sin(th) - lean / 0.72, -1, 1)); a = c >= 0 ? q : Math.PI - q; }
    const near = LOOK[(Math.round((((a / RAD) % 360) + 360) % 360 * 2)) % 720];
    let j = near[0];
    if (!it.pics[j]) { if (spare.n > 0) { spare.n--; make(it, j); } else { j = near.find((x) => it.pics[x]) ?? j; make(it, j); } }
    const g = it.pics[j], o2 = pose(th, lean), m = span(o2), at = project(o2.s, 0, o2.c), sx = m.wide / g.wide * press, sy = m.high / g.high * press;
    if (to) {                                                // on its way out: the same picture, carried along and sized
      const q = to[2] / at[2]; ctx.drawImage(g.img, to[0] * scale + g.x * sx * q, to[1] * scale + g.y * sy * q, g.w * sx * q, g.h * sy * q); return;
    }
    let x = at[0] * scale + g.x * sx, y = at[1] * scale + g.y * sy;
    if (Math.abs(sx - 1) < 1e-6 && Math.abs(sy - 1) < 1e-6) { ctx.drawImage(g.img, Math.round(x), Math.round(y)); return; }
    const e = plain ? Math.floor(GLOW * 0.8 * scale) : 0;
    ctx.drawImage(g.img, e, e, g.w - 2 * e, g.h - 2 * e, x + e * sx, y + e * sy, (g.w - 2 * e) * sx, (g.h - 2 * e) * sy);
  }

  const order = apps.map((_, i) => ({ i, th: 0, c: 0 }));
  const shows = (d) => { if (!aside || d.c > -0.87) return 1; const k = clamp((-0.87 - d.c) / 0.11); return 1 - k * k * (3 - 2 * k); };
  function clear() {
    if (wide) { for (const x of [F, ctx]) x.clearRect(0, 0, near.width, near.height); wide = open > 0; return; }
    const y = Math.floor((EYE.cy - ABOVE) * scale) - 1, h = Math.ceil((HIGH + 50) * scale) + 2;      // tipped further, the front icon reaches lower than the band
    for (const x of [F, ctx]) x.clearRect(0, y, near.width, h);
  }
  function draw() {
    aim(o.at);
    if (open) wide = true;
    clear();
    for (const d of order) { d.th = spread((d.i - p) * STEP) + 0.55 * open; d.c = Math.cos(d.th); }
    order.sort((a, b) => a.c - b.c);
    const lean = clamp(v * 0.012, -0.2, 0.2), spare = { n: raf || v || open ? 2 : 9 };
    if (open) { drawOpen(lean, spare); o.onMove?.(p); return; }
    layBand(plain ? bandPlain : band);
    for (const d of order) {
      const it = icons[d.i], x = d.c > 0 ? ctx : F;
      x.globalAlpha = shows(d);
      if (nod && d.c > 0.99) { const o2 = pose(d.th, 0, nod), g = picture(it, o2, scale), at = project(o2.s, 0, o2.c); x.drawImage(g.img, Math.round(at[0] * scale + g.x), Math.round(at[1] * scale + g.y)); }
      else lay(x, it, d.th, lean, spare, dip && d.c > 0.5 ? 1 - 0.05 * dip * frontness(d.c) : 1);
    }
    F.globalAlpha = 1;
    o.onMove?.(p);
  }
  // Going quiet, the ring tips up and widens past the edges, turning a little as it goes.
  function drawOpen(lean, spare) {
    const k = clamp((open - 0.114) / 0.646), a = 1 - k * k * (3 - 2 * k);
    if (a <= 0.004) return;
    const tilt = (o.at.tilt + 44 * open) * RAD, R = 1 + 1.5 * open, f = EYE.f * (1 + 0.5 * open), D = EYE.D + 0.7 * open, c = Math.cos(tilt), s = Math.sin(tilt);
    const at = (x, z) => { const m = f / (D - R * z * c); return [WIDE / 2 + R * x * m, EYE.cy + R * z * s * m, m]; };
    const air = clamp(open / 0.025);
    if (air < 1) { F.globalAlpha = ctx.globalAlpha = a * (1 - air); layBand(halo); }
    // the band: a few strokes, one for each strength
    const pts = BAND.map((q) => at(q[0], q[1]));
    F.setTransform(scale, 0, 0, scale, 0, 0); ctx.setTransform(scale, 0, 0, scale, 0, 0);
    for (let i = 0; i < SHADES; i++) {
      const x = i < SHADES / 2 ? F : ctx; let on = false, m = 0, wideAt = 0;
      x.beginPath();
      for (let j = 0; j < SEG; j++) {
        const near = (Math.cos(((j + 0.5) / SEG) * TAU) + 1) / 2;
        if (Math.min(SHADES - 1, (near * SHADES) | 0) !== i) { on = false; continue; }
        if (!on) x.moveTo(pts[j][0], pts[j][1]); on = true; x.lineTo(pts[j + 1][0], pts[j + 1][1]); wideAt += pts[j][2]; m++;
      }
      x.strokeStyle = shades[i]; x.globalAlpha = a; x.lineWidth = Math.max(1, (wideAt / m) * 0.0062); x.stroke();
      if (!plain && i > 2) { x.globalAlpha = a * air * 0.12; x.lineWidth = 7; x.stroke(); }
    }
    F.setTransform(1, 0, 0, 1, 0, 0); ctx.setTransform(1, 0, 0, 1, 0, 0);
    F.globalAlpha = ctx.globalAlpha = a;
    for (const d of order) {
      const o2 = pose(d.th, lean), q = at(o2.s, o2.c), r = 0.32 * q[2];
      if (q[0] < -r || q[0] > WIDE + r || q[1] < -r || q[1] > WIDE + r) continue;      // already past the edge
      (d.c > 0 ? ctx : F).globalAlpha = a * shows(d);
      lay(d.c > 0 ? ctx : F, icons[d.i], d.th, lean, spare, 1, q);
    }
    F.globalAlpha = ctx.globalAlpha = 1;
  }

  // ---- weight: a spring solved exactly, so a slow frame changes its smoothness, never where it goes or how long it takes
  const w0 = 26, zeta = 0.87, wd = w0 * Math.sqrt(1 - zeta * zeta), NOD = 0.28;
  function advance(dt) {
    let more = false;
    if (dip !== dipTo) { dip += (dipTo - dip) * (1 - Math.exp(-dt / 0.045)); if (Math.abs(dip - dipTo) < 0.02) dip = dipTo; else more = true; }
    if (led) {                                               // close behind his wrist
      const was = p; p += (lead - p) * (1 - Math.exp(-dt / 0.028));
      if (Math.abs(lead - p) < 0.0008) { p = lead; v = 0; } else { v += (clamp((p - was) / dt, -8, 8) - v) * 0.4; more = true; }
    } else if (p !== target || v) {
      const x = p - target, B = (v + zeta * w0 * x) / wd, e = Math.exp(-zeta * w0 * dt), c = Math.cos(wd * dt), s = Math.sin(wd * dt), y = e * (x * c + B * s);
      v = -zeta * w0 * y + e * wd * (B * c - x * s); p = target + y; more = true;
      if (Math.abs(y) < 0.0015 && Math.abs(v) < 0.05) { p = target; v = 0; more = false; }
    }
    if (nodAt) { nodAt += dt; const k = (nodAt - 1) / NOD; if (k >= 1) nodAt = nod = 0; else { nod = 0.42 * Math.sin(Math.PI * k) * (1 - 0.3 * k); more = true; } }
    return more;
  }
  const count = (into, ms, per = 1) => { const k = Math.min(250, Math.round(ms * per) / per); into[k] = (into[k] || 0) + 1; };
  function frame(t) {
    const t0 = performance.now(), gap = last ? t - last : 0;
    raf = 0;
    const more = advance(gap ? Math.min(0.1, gap / 1000) : 1 / 60);
    if (gap) { count(seen.gap, gap); long = gap > 25 ? long + 1 : 0; if (long > 2 && !plain) { plain = true; strikes++; } }   // running late: glow goes, motion stays
    if (plain) seen.plain++;
    last = more ? t : 0;
    if (more) raf = win.requestAnimationFrame(frame); else { plain = false; long = 0; }
    draw();
    count(seen.work, performance.now() - t0, 10);
    if (!more) { prepare(); o.onStill?.(); }
  }
  const go = () => { if (!raf) { last = 0; plain = strikes > 1; raf = win.requestAnimationFrame(frame); } };
  const fade = () => { for (const c of [far, near]) c.animate?.([{ opacity: 0 }, { opacity: 1 }], 180); };
  const mod = (x) => ((x % n) + n) % n;
  return {
    size(s, color) {                                         // also when the hour's colour changes
      const key = String(color); aim(o.at);
      if (s === scale && key === tint?.join()) return;
      if (s !== scale) { scale = s; for (const c of [far, near]) c.width = c.height = Math.round(WIDE * s); setIcons(); }
      tint = color; makeBand();
      if (!raf) draw();
      prepare();
    },
    // `d` apps along. Every call counts, whatever is still moving.
    turn(d) {
      led = false; target += d;
      if (!o.reduced()) { go(); return; }
      p = target; v = 0; draw();
      fade();
    },
    // Follow the wrist: anywhere, between apps too. It is drawn towards each app a
    // little, so a still hand rests on one. settle() lets it find the nearest.
    lead(at) {
      const pull = at - 0.5 * Math.sin(TAU * at) / TAU, was = target;
      if (Math.abs(at - target) > 0.56) target = Math.round(at);
      if (o.reduced()) { if (target !== was) { p = target; draw(); fade(); } return target !== was; }
      led = true;
      if (Math.abs(pull - lead) > 0.002 || p !== lead) { lead = pull; go(); }
      return target !== was;
    },
    settle() { if (led) { target = Math.round(lead); led = false; go(); } },
    press(on) { if (!o.reduced()) { dipTo = on ? 1 : 0; if (dip !== dipTo) go(); } },
    goal: () => target,
    // How far it has opened outward (0: closed, as he uses it). Drawn at once, or by the turn that is already running.
    open(x) { if (x === open) return; open = x; wide = true; if (!raf) { draw(); if (!x) prepare(); } },
    late: () => long > 0,
    aside(x) { if (+x !== aside) { aside = +x; if (!raf && scale) draw(); } },
    finish() { win.cancelAnimationFrame(raf); raf = 0; nodAt = nod = 0; plain = led = false; if (p !== target || v || dip) { p = target; v = dip = dipTo = 0; draw(); } },
    nod() { if (!o.reduced()) { nodAt = 1; go(); } },
    target: () => mod(target), at: () => p, moving: () => !!raf, seen, scale: () => scale,
    made: () => icons.reduce((s, it) => s + it.pics.filter(Boolean).length, 0) + '/' + icons.length * ANGLES.length,
    bytes: () => icons.reduce((s, it) => s + it.pics.reduce((q, g) => q + (g ? g.w * g.h * 4 : 0), 0), 0),
  };
}
