// The wrist: one sensor for the whole test, and the two feels.
// Position never depends on the wrist's absolute angle (brief, Quote 7).

const wrap = (a) => { const x = (a + 180) % 360; return (x < 0 ? x + 360 : x) - 180; };   // degrees
const AXIS = 1;                                                    // the forearm is +Y

// ------------------------------------------------------------------ the sensor
// Lessons from the calculator branch and Meta's wrist docs: detect with the
// __imuQuatWrapped marker (it arrives late), honour __imuQuatOrder, start once
// and hold it, throw away unsettled readings, retry NotReadableError, and
// keep a silence timer longer than the platform's own 5 s.
export class Wrist {
  constructor({ onReading, onState }) {
    this.onReading = onReading; this.onState = onState;
    this.state = 'off'; this.sensor = null; this.want = false;
    this.angle = null; this.at = 0; this.hz = 0;
  }
  set(s) { if (s !== this.state) { this.state = s; this.onState(s); } }
  async start() {
    if (this.want) return;
    const id = this.id = (this.id || 0) + 1;
    this.want = true; this.tries = 0;
    this.set('wait');
    const have = () => typeof globalThis.RelativeOrientationSensor === 'function' && RelativeOrientationSensor.__imuQuatWrapped === true;
    for (let i = 0; i < 20 && !have(); i++) { await new Promise((r) => setTimeout(r, 200)); if (!this.want || id !== this.id) return; }
    if (!have()) { this.want = false; return this.set('none'); }
    this.open();
  }
  open() {
    if (!this.want) return;
    this.count = 0; this.firstAt = 0; this.calmAt = 0; this.angle = null; this.settled = false;
    try {
      if (!this.sensor) {
        this.sensor = new RelativeOrientationSensor({ sensorId: 'emg-wrist' });
        this.sensor.addEventListener('reading', () => this.read());
        this.sensor.addEventListener('error', (e) => this.fail(e?.error?.name || 'Error'));
      }
      this.sensor.start();
    } catch (e) { return this.fail(e?.name || 'Error'); }
    this.listen();
  }
  listen() {
    clearTimeout(this.quiet);
    this.quiet = setTimeout(() => this.fail('Silent'), 7000);
  }
  fail(name) {
    if (!this.want) return;
    clearTimeout(this.quiet);
    try { this.sensor?.stop(); } catch { /* not running */ }
    this.settled = false; this.why = name;
    if (name === 'NotAllowedError') { this.want = false; return this.set('denied'); }
    this.tries++;
    this.set(this.tries >= 3 ? 'silent' : 'retry');                // keeps trying either way
    clearTimeout(this.again);
    this.again = setTimeout(() => this.open(), Math.min(15000, 1000 * 2 ** (this.tries - 1)));
  }
  read() {
    const q = this.sensor.quaternion;
    if (!q || q.length < 4 || !this.want) return;
    const now = performance.now();
    const [x, y, z, w] = RelativeOrientationSensor.__imuQuatOrder === 'xyzw' ? q : [q[1], q[2], q[3], q[0]];
    const angle = wrap(2 * Math.atan2([x, y, z][AXIS], w) * 180 / Math.PI);
    if (!Number.isFinite(angle)) return;
    this.listen();
    this.count++;
    if (!this.firstAt) { this.firstAt = this.calmAt = now; }
    if (now - this.firstAt > 1000) this.hz = Math.round((this.count - 1) * 1000 / (now - this.firstAt));
    if (!this.settled) {
      // The frame can still flip left/right for a few seconds after start().
      if (this.angle !== null && Math.abs(wrap(angle - this.angle)) > 25) this.calmAt = now;
      this.angle = angle; this.at = now;
      if (this.count > 10 && now - this.firstAt > 2000 && now - this.calmAt > 1000) { this.settled = true; this.tries = 0; this.set('on'); }
      return;
    }
    this.angle = angle; this.at = now;
    const ts = Number(this.sensor.timestamp);
    this.onReading(angle, now, Number.isFinite(ts) ? ts : now);
  }
  stop() {
    this.want = false; this.settled = false;
    clearTimeout(this.quiet); clearTimeout(this.again);
    try { this.sensor?.stop(); } catch { /* not running */ }
    this.set('off');
  }
}

// ------------------------------------------------------------------ the feels
export const FEEL = {
  STALE_MS: 250,          // no reading for this long: stop moving
  DEAD_IN: 10, DEAD_OUT: 7,                    // spring: degrees to start / to stop
  HOLD_MS: 450,           // spring: pause after the first step
  RATE_MIN: 2.2, RATE_ADD: 12, FULL_AT: 45,    // spring: items a second, and degrees past DEAD_IN for full speed
  BACK_DPS: 30, CALM_DPS: 14, CALM_MS: 250,    // spring: turning back stops; holding still again resumes
  GRIP_DEG: 10, GRIP_FREE: 4, GRIP_HYST: 0.25, // re-grip: degrees per item, free play, extra to cross an item edge
};
const F = FEEL;

export class Dial {
  constructor(feel, count, pos) { this.feel = feel; this.count = count; this.pos = pos; this.view = pos; this.p = null; }
  rate(deg) { const t = Math.max(0, Math.min(1, (Math.abs(deg) - F.DEAD_IN) / F.FULL_AT)); return F.RATE_MIN + F.RATE_ADD * t ** 1.5; }

  down(now, wrist) {
    const ok = wrist && wrist.angle !== null && now - wrist.at < F.STALE_MS;
    this.p = { t0: now, raw: ok ? wrist.angle : null, at: ok ? wrist.at : 0, ts: 0, th: 0, sm: 0, slow: 0, hist: [], om: 0,
      spike: null, spikes: 0, jumps: 0, gaps: 0, stale: !ok, left: 0, right: 0, steps: 0,
      on: 0, next: 0, back: false, calm: 0, base: this.pos, free: 0, fpos: this.pos };
  }
  end() { const p = this.p; this.p = null; this.view = this.pos; return p; }

  // One settled reading. Degrees are measured from where the pinch began.
  feed(angle, now, ts) {
    const p = this.p;
    if (!p) return;
    if (p.raw === null) { p.raw = angle; p.at = now; p.ts = ts; p.stale = false; return; }
    const gap = now - p.at > F.STALE_MS;
    const dt = Math.max(4, Math.min(200, p.ts ? ts - p.ts : now - p.at));
    const d = wrap(angle - p.raw);
    if (!gap && Math.abs(d) > Math.max(30, 0.6 * dt)) {             // a reading that can't be a real turn
      if (p.spike !== null && Math.abs(wrap(angle - p.spike)) < 10) { p.raw = angle; p.spike = null; p.jumps++; }  // the frame moved: carry on from here
      else { p.spike = angle; p.spikes++; }
      p.at = now; p.ts = ts;
      return;
    }
    p.spike = null; p.raw = angle; p.at = now; p.ts = ts; p.stale = false;
    if (!gap || this.feel === 'A') p.th += d;                       // spring: the real turn counts; re-grip: a gap adds nothing
    p.sm += (1 - Math.exp(-dt / 50)) * (p.th - p.sm);
    p.slow += (1 - Math.exp(-dt / 90)) * (p.th - p.slow);
    p.hist.push([now, p.slow]);
    while (p.hist.length > 2 && now - p.hist[1][0] > 120) p.hist.shift();
    const [t0, s0] = p.hist[0];
    p.om = now - t0 > 40 ? (p.slow - s0) * 1000 / (now - t0) : 0;   // degrees a second
    p.left = Math.max(p.left, -p.sm); p.right = Math.max(p.right, p.sm);
    if (this.feel === 'B') this.grip();
  }
  move(n) {
    const to = Math.max(1, Math.min(this.count, this.pos + n));
    if (to === this.pos) return false;
    this.pos = to; if (this.p) this.p.steps++;
    return true;
  }
  grip() {
    const p = this.p;
    if (!p.free) { if (Math.abs(p.sm) < F.GRIP_FREE) return; p.free = Math.sign(p.sm) * F.GRIP_FREE; }
    let f = p.base + (p.sm - p.free) / F.GRIP_DEG;
    if (f > this.count) { p.base -= f - this.count; f = this.count; }   // turning past an end never winds up
    if (f < 1) { p.base += 1 - f; f = 1; }
    p.fpos = this.view = f;
    const edge = 0.5 + F.GRIP_HYST;
    while (f > this.pos + edge && this.move(1));
    while (f < this.pos - edge && this.move(-1));
  }
  // Every frame while pinching. Spring moves by time, so it lives here.
  tick(now) {
    const p = this.p;
    if (!p) return;
    if (p.raw === null || now - p.at > F.STALE_MS) {
      if (!p.stale) { p.stale = true; p.gaps++; }
      p.on = 0;
      return;
    }
    if (this.feel !== 'A') return;
    const a = Math.abs(p.sm), dir = Math.sign(p.sm);
    if (p.on && (a < F.DEAD_OUT || dir !== p.on)) p.on = 0;
    if (!p.on) {
      if (a < F.DEAD_IN) return;
      p.on = dir; p.back = false; p.calm = 0; p.next = now + F.HOLD_MS;
      this.move(dir);
      return;
    }
    const out = p.om * dir;
    if (out < -F.BACK_DPS) { p.back = true; p.calm = 0; }
    else if (p.back) {
      if (out > F.CALM_DPS) p.back = false;
      else if (Math.abs(out) < F.CALM_DPS) { p.calm ||= now; if (now - p.calm > F.CALM_MS) { p.back = false; p.next = now; } }
      else p.calm = 0;
    }
    if (!p.back && now >= p.next) { this.move(dir); p.next = now + 1000 / this.rate(a); }
  }
  // 0 to 3, signed: what the arrows show.
  get speed() {
    const p = this.p;
    if (!p || p.stale) return 0;
    if (this.feel === 'B') return Math.abs(p.om) > 12 ? Math.sign(p.om) * (Math.abs(p.om) > 90 ? 3 : Math.abs(p.om) > 45 ? 2 : 1) : 0;
    if (!p.on || p.back) return 0;
    const r = this.rate(p.sm);
    return p.on * (r > 9 ? 3 : r > 4.5 ? 2 : 1);
  }
}
