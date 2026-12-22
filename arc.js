// The day line: the edge of the world seen from above, with the day's light
// on it. One still picture, worked out pixel by pixel (no WebGL) and drawn
// again only when the minute changes.
//
// The arc runs from midnight (left) over noon (top) to midnight (right). The
// part of the day that has passed glows; what is left is a thread. A point of
// light sits at now, and lights the air near it.

// The colour of each hour: soft violet, rose at dawn, clear white, amber, violet.
const HOURS = [[0, 138, 112, 255], [4.6, 146, 110, 255], [5.6, 214, 104, 214], [6.6, 255, 112, 142], [8, 255, 188, 170], [9.8, 236, 246, 255],
  [14.8, 240, 247, 255], [16.6, 255, 224, 168], [18.3, 255, 164, 66], [19.6, 255, 118, 88], [20.8, 196, 100, 190], [22, 142, 110, 255], [24, 138, 112, 255]];
export function hue(h) {
  const x = Math.max(0, Math.min(23.999, h));
  let i = 0; while (HOURS[i + 1][0] <= x) i++;
  const a = HOURS[i], b = HOURS[i + 1], k = (x - a[0]) / (b[0] - a[0]), s = k * k * (3 - 2 * k);
  return [1, 2, 3].map((c) => a[c] + (b[c] - a[c]) * s);
}

// Where the arc is on a display `w` by `h` CSS px, with u = 1% of the short side.
const HALF = 0.76;                             // half the day, in radians along the circle
export function shape(w, u) {
  const r = (43 * u) / Math.sin(HALF);
  return { cx: w / 2, cy: 9.5 * u + r, r, half: HALF };
}
export function pointAt(hour, w, u) {
  const s = shape(w, u), a = (hour / 12 - 1) * s.half;
  return { x: s.cx + s.r * Math.sin(a), y: s.cy - s.r * Math.cos(a) };
}

export function drawArc(canvas, hour, w, h, u, dpr) {
  const W = Math.round(w * dpr), H = Math.round(h * dpr), k = 1 / dpr;
  if (!W || !H) return;
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(W, H), px = img.data;
  const { cx, cy, r, half } = shape(w, u), un = u / 6;
  const an = (hour / 12 - 1) * half, now = hue(hour);
  const sx = cx + r * Math.sin(an), sy = cy - r * Math.cos(an);
  // Colours along the line, once: each hour's own, leaning to the colour of now.
  const N = 512, line = new Float32Array(N * 4), tail = 0.12, full = half + tail;
  for (let i = 0; i < N; i++) {
    const a = ((i / (N - 1)) * 2 - 1) * full, t = (a / half + 1) * 12;
    const c = hue(t), lean = 0.5, d = (a - an) * r / un;
    for (let j = 0; j < 3; j++) line[i * 4 + j] = ((c[j] * (1 - lean) + now[j] * lean) / 255) ** 1.6;
    const edge = Math.max(0, Math.min(1, (full - Math.abs(a)) / (tail + 0.16)));
    const past = 1 / (1 + Math.exp(d / 5));    // 1 behind now, 0 ahead
    line[i * 4 + 3] = edge * edge * (3 - 2 * edge) * (0.17 + 0.6 * past + 0.42 * past * Math.exp(d / 110));
  }
  const nc = now.map((c) => (c / 255) ** 1.6);
  const out = 78 * un, inn = 64 * un;
  let seed = 7;
  for (let y = 0; y < H; y++) {
    const dy = (y + 0.5) * k - cy, dyn = (y + 0.5) * k - sy;
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 4; px[o + 3] = 255;
      const dx = (x + 0.5) * k - cx, dxn = (x + 0.5) * k - sx;
      const s = Math.sqrt(dx * dx + dy * dy) - r;
      if (s > out || s < -inn) continue;
      const a = Math.atan2(dx, -dy);
      if (a > full || a < -full) { if (dxn * dxn + dyn * dyn > 1e4 * un * un) continue; }
      const i = Math.max(0, Math.min(N - 1, ((a / full + 1) * 0.5 * (N - 1) + 0.5) | 0)) * 4, b = line[i + 3];
      const q = s / un, d = Math.abs(a - an) * r / un, dist = Math.sqrt(dxn * dxn + dyn * dyn) / un;
      const ends = Math.max(0, Math.min(1, (full - Math.abs(a)) / tail)), near = Math.exp(-d / 34), mid = Math.exp(-d / 92);
      const core = Math.exp(-(q * q) / 1.9);
      // Air: thin inside the line, deeper outside, and lit by the point.
      const air = q > 0 ? 0.30 * Math.exp(-q / 4.2) + 0.085 * Math.exp(-q / 15) : 0.30 * Math.exp(q / 2.6);
      const own = b * (core * 1.25 + air) + b * air * 1.5 * mid;
      const lit = ends * near * (core * 1.5 + (q > 0 ? 0.42 * Math.exp(-q / 11) : 0.4 * Math.exp(q / 4))) + 0.5 * Math.exp(-dist / 9) + 0.10 * Math.exp(-dist / 26);
      const white = 2.6 * Math.exp(-(dist * dist) / 21) + ends * 0.8 * near * near * core + 0.12 * b * core;
      seed = (seed * 16807) % 2147483647;      // a grain finer than one step of brightness: no bands in the glow
      const g = seed / 2147483647 - 0.5;
      for (let j = 0; j < 3; j++) {
        const v = line[i + j] * own + nc[j] * lit + white;
        px[o + j] = 255 * (1 - Math.exp(-1.35 * v)) - 1.6 + g;   // the last trace of glow falls to true black
      }
    }
  }
  ctx.putImageData(img, 0, 0);
}
