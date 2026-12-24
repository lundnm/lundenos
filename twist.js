// Pinch and twist: the wrist sensor, and one control that any list can use.
// Grown from the glasses check (tools/check/twist.js), where Re-grip worked on
// his glasses: pinch, turn, let go, turn back, pinch again, and it carries on.
//
// The band streams only while a page holds a started sensor, so one sensor is
// started once and held; never started per pinch. Nothing here depends on the
// wrist's absolute angle.
const wrap = (a) => { const x = (a + 180) % 360; return (x < 0 ? x + 360 : x) - 180; };   // degrees
const AXIS = 1;                                // the forearm is +Y

export const FEEL = {
  DEG: 18,             // degrees an app: the farthest, three away, is 4 + 54 = 58
  FREE: 4,             // free play before anything moves: the tremor and the small kick of a pinch
  TAP_MS: 500,         // a still pinch longer than this is a hold, and never opens
  KICK_MS: 300, KICK_DEG: 8, // a quick pinch jerks the wrist: this short, and no further than this, still opens
  WAIT_MS: 142,        // after the fingers part: has it really ended, and is the wrist still?
  TAP_DEG: 6,          // a pinch that swung further than this was a turn
  LATE_DEG: 8, ONSET_DEG: 2.5, ONSET_DPS: 60,  // after the fingers part: this far, or this far and still going, is a turn begun.
                       // A hand that only springs back has stopped by then
  CARRY_DPS: 40, CARRY_END: 20, CARRY_MS: 600, // a pinch that ends in full turn: the ring stays with the wrist until it slows
  STALE_MS: 250,       // no reading for this long: stop
};
const F = FEEL;
let denied = false;                            // his answer holds until LundenOS is opened again
export const NOBAND_MS = 700;                   // page time: the sensor's marker is a few hundred ms late; after this, act as if there is none
let mute = false;                              // no band found last time: don't make a pinch wait for one

// ------------------------------------------------------------------ the sensor
export class Wrist {
  // on: { reading(angle, now, ts, ready), state(s), flip() }.  trust(): this band's frame has never flipped after a start
  constructor(on) { this.on = on; this.state = 'off'; this.sensor = null; this.want = false; this.hz = 0; this.at = 0; this.began = 0; this.marked = false; }
  set(s) { if (s !== this.state) { this.state = s; this.on.state(s); } }
  async start() {
    if (this.want) return;
    if (denied) return this.set('denied');
    const id = this.id = (this.id || 0) + 1;
    this.want = true; this.tries = 0; this.began = performance.now(); this.at = 0; this.hz = 0; this.ready = false; this.count = 0;
    this.set('wait');
    // The marker arrives a little after the page does. Without it the sensor would be some other one.
    const have = () => typeof globalThis.RelativeOrientationSensor === 'function' && RelativeOrientationSensor.__imuQuatWrapped === true;
    for (let i = 0; i < 40 && !have(); i++) { await new Promise((r) => setTimeout(r, 100)); if (!this.want || id !== this.id) return; }
    if (!have()) { this.want = false; mute = true; return this.set('none'); }
    this.marked = true;
    this.open();
  }
  open() {
    if (!this.want) return;
    this.count = 0; this.firstAt = 0; this.calmAt = 0; this.q = null; this.ready = false; this.flips = 0;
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
  listen() { clearTimeout(this.quiet); this.quiet = setTimeout(() => this.fail('Silent'), 7000); }   // longer than the platform's own 5 s
  fail(name) {
    if (!this.want) return;
    clearTimeout(this.quiet);
    try { this.sensor?.stop(); } catch { /* not running */ }
    this.ready = false;
    if (name === 'NotAllowedError') { denied = true; this.want = false; return this.set('denied'); }
    this.tries++; mute = true;
    this.set('silent');                                            // and keeps trying, more and more slowly
    clearTimeout(this.again);
    this.again = setTimeout(() => this.open(), Math.min(15000, 1000 * 2 ** (this.tries - 1)));
  }
  read() {
    const raw = this.sensor.quaternion;
    if (!raw || raw.length < 4 || !this.want) return;
    const now = performance.now(), q = RelativeOrientationSensor.__imuQuatOrder === 'xyzw' ? [...raw] : [raw[1], raw[2], raw[3], raw[0]];
    const angle = wrap(2 * Math.atan2(q[AXIS], q[3]) * 180 / Math.PI);
    if (!Number.isFinite(angle)) return;
    if (!this.count || now - this.at > 1000) this.listen(); else if (now - (this.heard || 0) > 1000) { this.heard = now; this.listen(); }
    this.count++; mute = false;
    if (!this.firstAt) { this.firstAt = this.calmAt = now; }
    if (now - this.firstAt > 1000) this.hz = Math.round((this.count - 1) * 1000 / (now - this.firstAt));
    // The frame can flip left to right for a few seconds after start(), until the band's wrist is known.
    if (this.q && now - this.firstAt < 8000) {
      const dot = Math.min(1, Math.abs(q[0] * this.q[0] + q[1] * this.q[1] + q[2] * this.q[2] + q[3] * this.q[3]));
      if (2 * Math.acos(dot) * 180 / Math.PI > Math.max(25, 0.6 * (now - this.at))) { this.calmAt = now; if (++this.flips === 1) this.on.flip(); }
    }
    this.q = q; this.at = now;
    if (!this.ready) {
      const [min, calm] = this.on.trust() ? [500, 400] : [2000, 1000];
      if (this.count > 10 && now - this.firstAt >= min && now - this.calmAt >= calm) { this.ready = true; this.tries = 0; this.took = Math.round(now - this.began); this.set('on'); }
    }
    const ts = Number(this.sensor.timestamp);
    this.on.reading(angle, now, Number.isFinite(ts) ? ts : now, this.ready);
  }
  // Can a pinch still turn out to be a turn? If not, a pinch opens at once, as it always did.
  able() {
    const now = performance.now();
    if (this.state === 'on') return true;
    if (this.count && now - this.at < F.STALE_MS * 2) return true;
    return !mute && this.state === 'wait' && (this.marked ? now - this.began < 3000 : now < NOBAND_MS);
  }
  watched() { return this.ready && !this.flips && performance.now() - this.firstAt > 5000; }     // long enough to know there was no flip
  stop() {
    this.want = false; this.ready = false;
    clearTimeout(this.quiet); clearTimeout(this.again);
    try { this.sensor?.stop(); } catch { /* not running */ }
    this.set('off');
  }
}

// ------------------------------------------------------------------ the pinch
// on: { grip(), turn(items), letGo(), tap(), count(what, value) }
//   grip   a turn has begun             turn   how far since grip, in items, smoothly
//   letGo  it ended: settle             tap    a quick pinch with no turn
export class Grip {
  constructor(on) { this.on = on; this.p = null; this.timer = 0; this.last = 0; }

  down(now, live, hz) {
    clearTimeout(this.timer);
    let p = this.p;
    if (p && p.up && now - p.up < F.WAIT_MS + 8) {                // the same pinch, after a blink: common on his glasses
      p.held += p.up - p.from; p.from = now; p.up = 0; p.nUp = 0; p.blinks++; p.carry = 0;
      if (p.on && p.loose) { p.loose = false; p.zero = p.sm; p.best = 0; this.on.grip(); }
      return;
    }
    if (p) this.end();
    this.p = { t0: now, from: now, up: 0, held: 0, long: 0, blinks: 0, live, hz, n: 0, nUp: 0, broken: false, spent: false,
      raw: null, at: 0, ts: 0, th: 0, sm: 0, slow: 0, hist: [], om: 0, spike: null, peak: 0, atUp: 0,
      ready: false, on: false, zero: 0, best: 0, carry: 0, loose: false };
    this.on.count('pinches');
  }

  up(now) {
    const p = this.p;
    if (!p || p.up) return;
    p.up = now; p.nUp = 0; p.atUp = p.th; p.long = Math.max(p.long, now - p.from);
    if (p.spent) { this.end(); return; }
    if (p.on) {
      p.cut = Math.abs(p.om) > F.CARRY_DPS;                         // the glasses said "released" in full turn
      if (p.cut && now - p.at < F.STALE_MS) p.carry = Math.sign(p.om); else this.loosen();
    }
    this.timer = setTimeout(() => this.decide(performance.now()), F.WAIT_MS);
  }
  loosen() { const p = this.p; if (p.on && !p.loose) { p.loose = true; p.carry = 0; this.on.letGo(); } }

  // The fingers have parted for good. Open, or not?
  verdict(now) {
    const p = this.p, held = p.held + (p.up || now) - p.from;
    if (p.on || p.peak > F.TAP_DEG) {
      const kick = held < F.KICK_MS && !p.blinks && !p.broken && p.nUp && Math.max(p.peak, Math.abs(p.th)) <= F.KICK_DEG && Math.abs(p.fast) < F.ONSET_DPS;
      return kick ? 'tap' : 'turn';
    }
    if (p.live && (p.broken || !(p.hz && p.hz < 15 ? p.n : p.nUp))) return 'lost';          // readings stopped: nobody can tell, so nothing opens
    const late = p.th - p.atUp;
    if (p.n && (Math.abs(late) > F.LATE_DEG || (Math.abs(late) > F.ONSET_DEG && p.fast * Math.sign(late) > F.ONSET_DPS))) return 'begun';
    if (held < F.TAP_MS || (p.blinks && p.long < F.WAIT_MS)) return 'tap';                   // the second: two quick pinches in a row
    return 'held';
  }
  decide(now) {
    const p = this.p;
    if (!p || !p.up) return;
    if (p.on) { if (p.carry) { this.timer = setTimeout(() => this.decide(performance.now()), 60); if (now - p.at > F.STALE_MS || now - p.up > F.CARRY_MS) this.loosen(); else return; } this.end(this.verdict(now)); return; }
    const v = this.verdict(now);
    if ((v === 'begun' || v === 'turn') && p.ready && now - p.at < F.STALE_MS && Math.abs(p.fast) > F.CARRY_DPS) {   // it dropped out as the turn began: go with the wrist
      p.on = true; p.cut = true; p.carry = Math.sign(p.fast); p.zero += p.carry * F.FREE; p.best = 0; this.on.grip(); this.steer(now);
      this.timer = setTimeout(() => this.decide(performance.now()), 60); return;
    }
    this.end(v);
  }
  end(v = null) {
    const p = this.p; if (!p) return;
    clearTimeout(this.timer);
    this.loosen(); this.p = null;
    if (p.on && v !== 'tap') { this.on.count('turns'); this.on.count('most', Math.round(p.far || 0)); if (p.cut || p.blinks) this.on.count('cut'); }
    else if (v === 'turn' || v === 'begun') this.on.count(p.ready ? 'small' : 'early');
    else if (v === 'held' || v === 'lost') this.on.count(v);
    if (v === 'tap') { this.on.count('taps'); this.on.tap(); }
  }
  drop() { const p = this.p; clearTimeout(this.timer); this.p = null; return !!p && !p.on; }
  // Something covered the page, or it is going away: nothing opens.
  cancel() { if (this.p) { this.on.count('lost'); this.end(); } }
  // A swipe came. A finished quick pinch still counts, and first; a held one is over.
  swipe(now) {
    const p = this.p; if (!p) return;
    if (p.up && !p.on) { p.nUp ||= p.n && now - p.at < F.STALE_MS ? 1 : 0; this.end(this.verdict(now)); return; }
    const held = !p.up; this.end();
    if (held) { this.p = { ...p, on: false, spent: true, up: 0 }; }
  }
  broke() { if (this.p) { this.p.broken = true; this.loosen(); } }
  active(now) { const p = this.p; return !!p && !p.spent && now - Math.max(p.t0, this.last) < 20000; }

  // Every reading, settled or not. Unsettled ones can only stop a pinch from opening.
  feed(angle, now, ts, ready) {
    const p = this.p;
    if (!p || p.spent) return;
    p.n++; if (p.up) p.nUp++;
    if (p.raw === null) { p.raw = angle; p.at = now; p.ts = ts; p.ready = ready; p.hist.push([now, 0]); p.fast = 0; return; }
    const gap = now - p.at > F.STALE_MS, dt = Math.max(4, Math.min(200, ts - p.ts || now - p.at)), d = wrap(angle - p.raw);
    if (gap) { this.on.count('gaps'); p.broken = true; }
    if (!gap && Math.abs(d) > Math.max(30, 0.6 * dt)) {             // a reading that can't be a real turn
      if (p.spike !== null && Math.abs(wrap(angle - p.spike)) < 10) { p.raw = angle; p.spike = null; }   // the frame moved: carry on from here
      else p.spike = angle;
      p.at = now; p.ts = ts;
      return;
    }
    p.spike = null; p.raw = angle; p.at = now; p.ts = ts;
    if (!gap) p.th += d;                                            // a gap adds nothing
    p.slow += (1 - Math.exp(-dt / 90)) * (p.th - p.slow);
    p.sm += (1 - Math.exp(-dt / (50 - 32 * Math.min(1, Math.abs(p.om) / 120)))) * (p.th - p.sm);   // steady when slow, close behind when fast
    p.hist.push([now, p.th]);
    while (p.hist.length > 2 && now - p.hist[1][0] > 120) p.hist.shift();
    const over = (ms) => { let i = p.hist.length - 1; while (i > 0 && now - p.hist[i][0] < ms) i--; const [t, a] = p.hist[i]; return now - t > 15 ? (p.th - a) * 1000 / (now - t) : 0; };
    p.om = over(90); p.fast = over(45);                             // degrees a second
    p.peak = Math.max(p.peak, Math.abs(p.sm));
    if (ready && !p.ready) { p.ready = true; p.zero = p.sm; }        // the sensor settled during this pinch: steer from here
    if (ready) this.steer(now);
  }
  steer(now) {
    const p = this.p;
    if (!p.on) {
      if (p.up || Math.abs(p.sm - p.zero) < F.FREE) return;
      p.on = true; p.zero += Math.sign(p.sm - p.zero) * F.FREE; this.on.grip();
    }
    if (p.loose) return;
    let t = p.sm - p.zero;
    p.far = Math.max(p.far || 0, Math.abs(p.sm));
    if (p.up) {                                                     // the pinch has ended, the turn has not
      if (!p.carry) return;
      if (p.best * p.carry < t * p.carry) p.best = t;
      t = p.best;
      if (now - p.up > 60 && (p.om * p.carry < F.CARRY_END || now - p.up > F.CARRY_MS)) { this.on.turn(t / F.DEG); this.loosen(); return; }
    } else p.best = t;
    this.last = now;
    this.on.turn(t / F.DEG);
  }
}
