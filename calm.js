// Home's three states: active, idle (his piece large, a small clock) and dark
// (the clock alone, dim). They are one motion, not three screens: everything is
// worked out from two numbers, so it can turn round at any instant without a jump.
//   g   0: Home as he uses it.   1: the ring gone past the edges, the piece large, the clock small at the top
//   s   0: the piece whole.      1: all its light gone up into the clock, and the clock dim
// Picking in Gallery uses the same motion backwards: his piece is already large.
const clamp = (x) => Math.max(0, Math.min(1, x)), smooth = (x) => { x = clamp(x); return x * x * (3 - 2 * x); }, part = (x, a, b) => clamp((x - a) / (b - a)), mix = (a, b, k) => a + (b - a) * k;

// From wherever it is, at the speed it has, to a new place in T seconds.
class Num {
  constructor() { this.put(0); }
  put(x) { this.x0 = this.to = x; this.v0 = this.a0 = this.T = this.t0 = 0; }
  at(t) {
    const T = this.T, u = t - this.t0; if (!T || u >= T) return [this.to, 0, 0]; if (u < 0) return [this.x0, this.v0, this.a0];
    const { x0, v0, a0 } = this, h = this.to - x0, T2 = T * T, c3 = (20 * h - 12 * v0 * T - 3 * a0 * T2) / (2 * T2 * T), c4 = (-30 * h + 16 * v0 * T + 3 * a0 * T2) / (2 * T2 * T2), c5 = (12 * h - 6 * v0 * T - a0 * T2) / (2 * T2 * T2 * T);
    return [x0 + u * (v0 + u * (a0 / 2 + u * (c3 + u * (c4 + u * c5)))), v0 + u * (a0 + u * (3 * c3 + u * (4 * c4 + u * 5 * c5))), a0 + u * (6 * c3 + u * (12 * c4 + u * 20 * c5))];
  }
  go(t, to, T, push = 0) { const [x, v, a] = this.at(t); if (x === to && !v) { this.put(to); return; } this.x0 = x; this.v0 = v; this.a0 = push ? (push * (to - x)) / (T * T) : a; this.to = to; this.t0 = t; this.T = T; }
  moving(t) { return this.T > 0 && t < this.t0 + this.T; }
}

// els: { home, time, temp, half, date, front, line, arc }.  o: { ring, piece, reduced(), used() }
export function createCalm(win, els, o) {
  const { ring, piece } = o, g = new Num(), s = new Num(), here = new Num();
  let raf = 0, done = null, base = null, u = 6, state = 'active', alone = false, styled = false, weight = -1, shown = 1, t = 0;
  here.put(1);

  // Where the clock stands as he uses it, and how wide its digits are. Read once, not while it moves.
  function measure() {
    const { time, temp } = els, w = weight; time.style.fontWeight = '';
    const at = (e) => { let x = 0, y = 0; for (let n = e; n && n !== els.home; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; } return { x, y, w: e.offsetWidth, h: e.offsetHeight }; };
    u = els.home.clientWidth ? parseFloat(win.getComputedStyle(els.home).getPropertyValue('--los-u')) || 6 : 6;
    base = { time: at(time), temp: temp.textContent ? at(temp) : null, wide: els.home.clientWidth };
    base.time.f = parseFloat(win.getComputedStyle(time).fontSize); if (base.temp) base.temp.f = parseFloat(win.getComputedStyle(temp).fontSize);
    time.style.fontWeight = 400; base.time.w4 = time.offsetWidth; time.style.fontWeight = w > 0 ? 300 + w * 20 : '';
  }
  function bare() {                                        // nothing of ours left on it: exactly the page's own look
    if (!styled) return; styled = false; weight = -1;
    for (const e of Object.values(els)) if (e !== els.home) for (const k of ['transform', 'opacity', 'color', 'fontWeight', 'textShadow', 'transformOrigin', 'willChange']) e.style[k] = '';
  }
  // The clock is one thing all the way: large, small, then dim.
  function clock(G, S) {
    if (!base) measure();
    const { time: b, temp: m, wide } = base, end = Math.max(24, u * 4.6), k = G, sc = (end / b.f) ** k, top = u * 2.2 + end * 0.1;
    const step = Math.round(k * 5), tw = mix(b.w, b.w4, step / 5) * sc, off = smooth(part(S, 0.45, 0.8));
    const tf = m ? mix(m.f, end, k) : 0, gap = m ? mix(m.x - b.x - b.w, u * 2.2, k) : 0, w2 = m ? (m.w * tf) / m.f : 0, all = b.w4 * (end / b.f) + (m ? u * 2.2 + (m.w * end) / m.f : 0) * (1 - off);
    const mid = mix(b.x + b.w / 2, wide / 2 - all / 2 + (b.w4 * (end / b.f)) / 2, k), x = mid - tw / 2, y = mix(b.y, top, k);
    const E = els.time.style;
    if (!styled) { styled = true; for (const e of [els.time, els.temp]) e.style.transformOrigin = '0 0'; els.arc.style.transformOrigin = `${wide / 2}px ${u * 50}px`; els.arc.style.willChange = 'transform, opacity'; }
    E.transform = `translate(${(x - b.x).toFixed(2)}px,${(y - b.y).toFixed(2)}px) scale(${sc.toFixed(5)})`;
    if (step !== weight) { weight = step; E.fontWeight = 300 + step * 20; E.textShadow = step === 5 ? 'none' : ''; }
    const dim = smooth(part(S, 0.72, 1)), up = S > 0 && S < 1 ? 22 * Math.sin(Math.PI * part(S, 0.3, 0.95)) : 0, c = (a, q) => Math.min(255, Math.round(mix(mix(255, a, k), q, dim) + up));
    E.color = `rgb(${c(208, 122)},${c(210, 126)},${c(216, 134)})`;
    if (m) { const q = els.temp.style; q.transform = `translate(${(x + tw + gap - m.x).toFixed(2)}px,${(mix(m.y, top, k) - m.y).toFixed(2)}px) scale(${(tf / m.f).toFixed(5)})`; q.opacity = off ? (1 - off).toFixed(3) : ''; }
    const gone = 1 - smooth(part(k, 0, 0.3)), lift = `translateY(${(-u * 4 * k).toFixed(2)}px)`;
    els.half.style.opacity = gone.toFixed(3); els.half.style.transform = els.date.style.transform = lift; els.date.style.opacity = gone.toFixed(3);
    const low = 1 - smooth(part(G, 0, 0.07)); els.front.style.opacity = els.line.style.opacity = low.toFixed(3);
    els.arc.style.opacity = (1 - smooth(part(k, 0.02, 0.62))).toFixed(3); els.arc.style.transform = `scale(${(1 + 0.55 * k).toFixed(4)})`;
    return { x: x / (u / 6), y: (y + end * 0.14) / (u / 6), w: tw / (u / 6), h: (b.f * sc * 0.72) / (u / 6) };
  }
  function draw() {
    const G = clamp(g.at(t)[0]), S = clamp(s.at(t)[0]), H = clamp(here.at(t)[0]);
    let c = null;
    if (G || S && !alone) c = clock(G, alone ? 0 : S); else bare();
    ring.open(Math.min(1, G / 0.95));
    // Nothing chosen: the piece comes out of the middle as the ring opens, and goes back into it.
    piece.set(G, S, c || { x: 240, y: 20, w: 120, h: 40 }, H * (shown ? 1 : smooth(part(G, 0.2, 0.75))));
  }
  function frame(ms) {
    raf = 0; t = ms / 1000; draw();
    if (g.moving(t) || s.moving(t) || here.moving(t)) { raf = win.requestAnimationFrame(frame); return; }
    const f = done; done = null; f?.();
  }
  function run(then) { done = then || null; if (!raf) raf = win.requestAnimationFrame(frame); }
  const now = () => { t = performance.now() / 1000; return t; };
  // With reduced motion: down, change, up. Nothing travels.
  let fading = null;
  function fade(G, S, down, up, then) {
    fading?.cancel(); g.put(G); s.put(S); done = null;
    const turn = () => { now(); draw(); fading = els.home.animate([{ opacity: 0 }, { opacity: 1 }], up); fading.onfinish = () => { fading = null; then?.(); }; };
    if (!down) { turn(); return; }
    fading = els.home.animate([{ opacity: 1 }, { opacity: 0 }], down); fading.onfinish = turn;
  }

  return {
    measure() { base = null; if (styled) { measure(); draw(); } },
    get state() { return state; },
    moving: () => !!raf,
    at: () => [g.at(now())[0], s.at(t)[0]],
    chosen(y) { shown = y ? 1 : 0; },
    appear() { if (o.reduced()) { here.put(1); now(); draw(); return; } here.put(0); here.go(now(), 1, 0.35); run(); },
    idle() { state = 'idle'; if (o.reduced()) { fade(1, 0, 400, 500); return; } g.go(now(), 1, 1.7); run(); },
    dark(then) {
      state = 'dark'; if (o.reduced()) { fade(1, 1, 500, 700, then); return; }
      now(); if (g.to !== 1) g.go(t, 1, 1.7); s.go(t, 1, 2.5, 7); run(then);
    },
    // Quick: everything back in place within 200 ms.
    wake() {
      if (state === 'active') return; state = 'active'; done = null;
      if (o.reduced()) { fade(0, 0, 0, 160); return; }
      g.go(now(), 0, 0.24, 24); s.go(t, 0, 0.23, 24); run();
    },
    // From Gallery: his piece is already large. `out` is the one he took away: its light goes up as Home comes in.
    arrive(out) {
      const end = () => { if (alone) { alone = false; s.put(0); piece.use(null); draw(); } };
      alone = !!out; g.put(1); s.put(0); now();
      if (o.reduced()) { if (out) { piece.use(null); alone = false; } fade(0, 0, 0, 200); return; }
      draw(); g.go(t, 0, 0.7, 7); if (out) s.go(t, 1, 0.8, 8); run(end);
    },
    open() { if (o.reduced()) return Promise.resolve(); return new Promise((ok) => { state = 'opening'; g.go(now(), 1, 0.45, 12); run(ok); }); },
    back() { state = 'idle'; this.wake(); },               // Gallery didn't open after all
    reset() { win.cancelAnimationFrame(raf); raf = 0; done = null; fading?.cancel(); fading = null; state = 'active'; if (alone) { alone = false; piece.use(null); } g.put(0); s.put(0); here.put(1); draw(); },
  };
}
