// The twist test (AC-19): two feels, a practice and 5 targets each, then
// "did the volume change", "did it let go before you did", and which felt better.
// Swipes do the same job at all times: left and right move 1, up and down 5.

import { Wrist, Dial } from './twist.js';

const COUNT = 40;
// Start, practice, then 5 targets. B is A mirrored, so both have the same distances.
const A = [6, 8, 11, 29, 26, 9, 37];
const PATH = { A, B: A.map((n) => COUNT + 1 - n), S: A };
const NAME = { A: 'Spring', B: 'Re-grip', S: 'Swipes' };
const HOW = {
  A: ['Pinch and hold.', 'Turn a little to move. More is faster.', 'Turn back to stop. Let go to pick.'],
  B: ['Pinch, turn, let go. It stays.', 'Turn your hand back, pinch, turn again.', 'Quick pinch to pick.'],
  S: ['Swipe left or right to move 1.', 'Swipe up or down to move 5.', 'Pinch to pick.'],
};
const RELEASE_MS = 150;       // a release followed by a press this soon is the same pinch (seen on his glasses)
const TAP_MS = 300;
const IDLE_MS = 60e3;         // the wrist sensor stops after this long with nothing happening
const TARGETS = 5;

export function createTwist(h) {
  const { app, page, question, btn, lines, rows, mut, get } = h;
  const T = () => get().tw;
  let mode = 'off';           // off | intro | ready | how | try | said | ask | best | paused | none
  let dial = null, t = null, raf = 0, timer = 0, releaseTimer = 0, idle = 0, watchTurn = null, els = null;

  const wrist = new Wrist({
    onReading(angle, now, ts) {
      if (watchTurn) { const d = Math.abs(((angle - watchTurn.a + 540) % 360) - 180); if (d > 20) { watchTurn = null; if (t) t.quick++; } else if (now > watchTurn.until) watchTurn = null; }
      if (mode === 'try') dial.feed(angle, now, ts);
    },
    onState(s) {
      if (mode === 'ready') { if (s === 'on') next(); else ready(); }
      if (mode === 'try') { if (s !== 'on' && dial.p?.wrist) dial.p.broken = true; paint(); }
    },
  });

  // ---------------------------------------------------------------- the steps
  function open() {
    const w = T();
    if (mode !== 'off') return redraw();
    mode = 'intro';
    if (w?.st === 'done' || w?.st === 'none') return page('Pinch and twist', resultRows(), btn('next', 'Next', { first: 1 }) + btn('twnew', 'Do it again'));
    const going = w && w.st === 'going';
    page('Pinch and twist', `<p class="lead">Two ways to turn a list. Pick 5 numbers with each.</p><p class="note">Wear your Neural Band.${going ? '' : ' Allow the sensor if asked.'}</p>`,
      btn('twgo', going ? `Go on: ${NAME[w.f]}` : 'Start', { first: 1 }) + (going ? btn('twnew', 'Start again') : btn('skip', 'Skip', { v: 'twist' })), 'About 3 minutes');
  }
  function begin(fresh) {
    if (fresh || !T() || T().st !== 'going') mut((s) => { s.tw = { st: 'going', f: 'A', i: 0, tries: [], ask: {}, best: 0, sensor: '' }; delete s.done.twist; });
    if (T().f === 'S' || T().i > TARGETS) return next();
    mode = 'ready'; ready(); wrist.start(); poke();
    if (wrist.state === 'on') next();
  }
  function ready() {
    const s = wrist.state;
    if (s === 'none' || s === 'denied' || s === 'silent') {
      mode = s === 'silent' ? 'ready' : 'none';
      mut((x) => { x.tw.sensor = s; });
      const say = { none: ['Twist isn’t available here', 'LundenOS can’t see your wrist sensor.'], denied: ['Twist is switched off', 'Allow sensors: middle tap, Permissions.'], silent: ['No signal from your band', 'Check it’s on your wrist. Still trying.'] }[s];
      return page('Pinch and twist', `<p class="lead">${say[0]}</p><p class="note">${say[1]}</p>`, btn('twswipe', 'Use swipes', { first: 1 }) + btn('twnone', 'Skip'));
    }
    page('Getting ready', '<div class="pulse"></div><p class="lead">Rest your hand. Don’t turn yet.</p>', s === 'retry' ? btn('twswipe', 'Use swipes instead', { first: 1 }) : '', s === 'retry' ? 'Looking for your band' : 'A few seconds');
  }
  function next() {                                        // what comes after the saved place
    const w = T();
    if (w.i > TARGETS) return ask();
    if (w.f !== 'S' && wrist.state === 'off') return begin();
    if (w.i === 0) { mode = 'how'; return page(NAME[w.f], lines(HOW[w.f]), btn('twtry', 'Practice', { first: 1 }), w.f === 'S' ? '' : `Way ${w.f === 'A' ? 1 : 2} of 2`); }
    tryOne();
  }
  function tryOne() {
    const w = T(), path = PATH[w.f], from = path[w.i], target = path[w.i + 1];
    mode = 'try';
    clearTimeout(timer);
    dial = new Dial(w.f, COUNT, from);
    t = { f: w.f, i: w.i, from, target, t0: 0, over: 0, left: 0, right: 0, early: 0, gaps: 0, spikes: 0, pinches: 0, rejoins: 0, quick: 0, blurs: 0, swipes: 0, ignored: 0, hold: 0, wrong: 0 };
    const ticks = [-60, -45, -30, 30, 45, 60].map((a) => `<line x1="0" y1="-128" x2="0" y2="-116" transform="rotate(${a})"/>`).join('');
    app.innerHTML = `<header class="head tw"><p class="sub">${NAME[w.f]}, ${w.i ? `${w.i} of ${TARGETS}` : 'practice'}</p><h1>Go to ${target}</h1></header>
      <button type="button" class="pad" id="tw-pad" aria-label="List of 40. Go to ${target}" data-first>
        <span class="strip">${Array.from({ length: COUNT }, (_, k) => `<b${k + 1 === target ? ' class="goal"' : ''}>${k + 1}</b>`).join('')}</span><span class="frame"></span>
      </button>
      <div class="gauge${w.f === 'S' ? ' none' : ''}">
        <span class="arrows l"><i>‹</i><i>‹</i><i>‹</i></span>
        <svg viewBox="-150 -140 300 150" aria-hidden="true"><path class="track" d="${arc(-60, 60)}"/><path class="rest" d="${arc(-10, 10)}"/>${ticks}<path class="turn" d=""/><g class="needle"><line x1="0" y1="-60" x2="0" y2="-108"/><circle cx="0" cy="-122" r="9"/></g></svg>
        <span class="arrows r"><i>›</i><i>›</i><i>›</i></span>
      </div>
      <p class="hint" role="status"></p>`;
    els = { title: app.querySelector('h1'), strip: app.querySelector('.strip'), frame: app.querySelector('.frame'), goal: app.querySelector('.goal'), turn: app.querySelector('.turn'), needle: app.querySelector('.needle'), l: app.querySelectorAll('.l i'), r: app.querySelectorAll('.r i'), hint: app.querySelector('.hint'), all: app.querySelectorAll('.strip b'), pos: 0 };
    els.view = from;
    app.querySelector('#tw-pad').focus({ preventScroll: true });
    poke(); paint();
  }
  const pt = (a, r = 122) => `${(r * Math.sin(a * Math.PI / 180)).toFixed(1)} ${(-r * Math.cos(a * Math.PI / 180)).toFixed(1)}`;
  function arc(a, b) { return `M${pt(a)}A122 122 0 0 ${b > a ? 1 : 0} ${pt(b)}`; }

  // ---------------------------------------------------------------- drawing: only while something moves
  function paint() {
    if (mode !== 'try' || !els) return;
    const p = dial.p, want = dial.feel === 'B' && p ? dial.view : dial.pos;
    els.view += (want - els.view) * 0.35;
    if (Math.abs(want - els.view) < 0.01) els.view = want;
    els.strip.style.transform = `translateX(${(-(els.view - 0.5) * 100 / COUNT).toFixed(3)}%)`;
    if (els.pos !== dial.pos) { els.all[els.pos - 1]?.classList.remove('at'); els.all[dial.pos - 1].classList.add('at'); els.pos = dial.pos; els.frame.classList.toggle('hit', dial.pos === t.target); }
    const a = p ? Math.max(-75, Math.min(75, p.sm)) : 0, sp = dial.speed;
    els.needle.setAttribute('transform', `rotate(${a.toFixed(1)})`);
    els.turn.setAttribute('d', Math.abs(a) > 1 ? arc(0, a) : '');
    els.l.forEach((e, i) => e.classList.toggle('on', -sp >= 3 - i)); els.r.forEach((e, i) => e.classList.toggle('on', sp > i));
    const far = p && Math.abs(p.sm) > 55;
    const hint = lost() ? 'Band lost. Swipe, then a quick pinch.' : t.lost ? 'Lost your wrist. Pinch again.' : p && p.stale && now() - p.t0 > 400 ? 'Waiting for your wrist…'
      : t.ignored ? 'Hold the pinch, then turn.' : far ? (dial.feel === 'B' ? 'Let go, turn back, pinch again.' : 'That’s far enough.')
        : dial.pos === t.target ? { A: 'Let go to pick.', B: p ? 'Let go, then a quick pinch.' : 'Quick pinch to pick.', S: 'Pinch to pick.' }[dial.feel] : { A: 'Pinch, hold, turn.', B: 'Pinch, turn, let go.', S: 'Swipe to move.' }[dial.feel];
    const goal = dial.pos < t.target ? `Go to ${t.target} ›` : dial.pos > t.target ? `‹ Go to ${t.target}` : `Go to ${t.target}`;
    if (els.title.textContent !== goal) els.title.textContent = goal;
    if (els.hint.textContent !== hint) els.hint.textContent = hint;
    app.dataset.pos = dial.pos; app.dataset.target = t.target; app.dataset.speed = sp;
    if (!raf && (p || els.view !== want)) raf = requestAnimationFrame(loop);
  }
  function loop() {
    raf = 0;
    if (mode !== 'try') return;
    const before = dial.pos;
    if (!dial.p?.up) dial.tick(now());
    if (dial.pos !== before) track();
    paint();
  }
  const now = () => performance.now();
  const lost = () => dial.feel !== 'S' && ['retry', 'silent', 'denied', 'none'].includes(wrist.state);
  const live = () => dial.feel !== 'S' && wrist.state === 'on';
  function track() { const dir = Math.sign(t.target - t.from); t.over = Math.max(t.over, (dial.pos - t.target) * dir); if (!t.moved && dial.p && (dial.pos - t.from) * dir < 0) t.wrong = 1; t.moved = true; t.ignored = 0; poke(); }

  // ---------------------------------------------------------------- pinches (Enter) and swipes (arrows)
  function press() {
    if (releaseTimer) { clearTimeout(releaseTimer); releaseTimer = 0; t.rejoins++; dial.p.up = 0; return; }   // still the same pinch
    if (dial.p) return;
    const n = now();
    t.t0 ||= n; t.lost = false; t.pinches++;
    dial.down(n, live() ? wrist : null);
    dial.p.wrist = live();
    if (!live()) dial.p.stale = true;
    poke(); paint();
  }
  function release() {
    const p = dial.p;
    if (!p || releaseTimer) return;
    const n = now();
    p.up = n;
    p.lateTurn = live() && !p.stale && Math.abs(p.om) > 50;           // still turning when the glasses said "released"
    // Began with the wrist, but the band has stopped or restarted since: never a pick.
    p.lost = p.wrist && (p.broken || !live() || (n - p.t0 > TAP_MS && (p.raw === null || n - p.at > 250)));
    p.cut = dial.pos;                                                  // what he saw when he let go
    if (n - p.t0 < RELEASE_MS && wrist.angle !== null && live()) watchTurn = { a: wrist.angle, until: n + 1000 };
    p.still = p.steps === 0 && Math.max(p.left, p.right) < 8;
    releaseTimer = setTimeout(settle, RELEASE_MS);
  }
  function add(p) {
    t.left = Math.max(t.left, Math.round(p.left)); t.right = Math.max(t.right, Math.round(p.right));
    t.gaps += p.gaps; t.spikes += p.spikes + p.jumps; t.hold = Math.max(t.hold, Math.round((p.up || now()) - p.t0));
  }
  function settle() {                                                 // the pinch is truly over
    releaseTimer = 0;
    const p = dial.p;
    if (!p) return;
    dial.pos = p.cut;
    dial.end(); add(p); track0();
    const tap = p.up - p.t0 < TAP_MS && p.still;
    if (p.lateTurn) t.early++;
    if (p.lost || (p.wrist && p.broken)) { t.lost = true; return paint(); }            // readings stopped: nothing is picked
    if (!t.moved) { t.ignored++; return paint(); }                    // a pinch that never moved anything picks nothing
    if (tap || dial.feel === 'S' || (dial.feel === 'A' && p.wrist && (p.steps || p.up - p.t0 >= TAP_MS))) return pick();
    paint();
  }
  function track0() { if (dial.pos !== t.from) t.moved = true; }
  function cancel() {                                                 // something covered the page mid-pinch: pick nothing
    clearTimeout(releaseTimer); releaseTimer = 0;
    if (mode === 'try' && dial?.p) { t.blurs++; add(dial.p); dial.end(); paint(); }
  }
  function pick() {
    const ok = dial.pos === t.target;
    const r = { f: t.f, i: t.i, target: t.target, got: dial.pos, ok, ms: Math.round(now() - (t.t0 || now())), over: t.over, left: t.left, right: t.right, early: t.early, gaps: t.gaps, spikes: t.spikes, pinches: t.pinches, rejoins: t.rejoins, quick: t.quick, blurs: t.blurs, swipes: t.swipes, hold: t.hold, wrong: t.wrong };
    mode = 'said';
    mut((s) => { if (r.i > 0) s.tw.tries.push(r); s.tw.i = r.i + 1; if (t.f !== 'S') { s.tw.sensor = 'on'; s.tw.hz = wrist.hz; } });
    els.hint.textContent = ok ? 'Right' : `That was ${r.got}`;
    els.hint.className = `hint said ${ok ? 'ok' : 'no'}`;
    els.frame.classList.add(ok ? 'ok' : 'no');
    clearTimeout(timer);
    timer = setTimeout(() => { if (mode === 'said') next(); }, 1000);
  }
  const KEYS = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: 5, ArrowDown: -5 };
  addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { if (!e.repeat && (mode === 'try' || mode === 'said') && h.active()) { e.preventDefault(); if (mode === 'try') { press(); } } else if (e.repeat && h.active() && mode !== 'off') e.preventDefault(); return; }
    if (!(e.key in KEYS) || (mode !== 'try' && mode !== 'said') || !h.active()) return;
    e.preventDefault();
    if (mode === 'said' || dial.p) return;
    t.t0 ||= now(); t.swipes++;
    if (dial.move(KEYS[e.key])) track();
    paint();
  });
  addEventListener('keyup', (e) => { if (e.key !== 'Enter') return; if (mode === 'try' && h.active()) { e.preventDefault(); release(); } });
  // A pinch that arrives only as a click (no key events) is a quick pinch.
  app.addEventListener('click', (e) => { if (mode === 'try' && e.target.closest('#tw-pad') && !dial.p) { t.t0 ||= now(); if (t.moved) pick(); else { t.ignored++; paint(); } } });

  // ---------------------------------------------------------------- questions
  function ask() {
    const w = T();
    if (w.f === 'S') return finish('none');
    mode = 'ask';
    const a = w.ask[w.f] || {}, k = a.vol === undefined ? 'vol' : a.let === undefined ? 'let' : null;
    if (!k) {
      if (w.f === 'A') { mut((s) => { s.tw.f = 'B'; s.tw.i = 0; }); return next(); }
      mode = 'best'; wrist.stop();
      return question('Which felt better?', '', `<div class="stack">${btn('twbest', 'Spring', { v: '1', id: 'tw-1', first: 1 })}${btn('twbest', 'Re-grip', { v: '2', id: 'tw-2' })}${btn('twbest', 'Neither', { v: '3', id: 'tw-3' })}</div>`, 'Last question');
    }
    question(NAME[w.f], `<p class="lead">${k === 'vol' ? 'Did the volume change?' : 'Did it let go before you did?'}</p>`, btn('twask', 'No', { v: `${k}1`, id: 'tw-no', first: 1 }) + btn('twask', 'Yes', { v: `${k}2`, id: 'tw-yes' }), `${right(w.f)} of ${TARGETS} right`);
  }
  function finish(st) { stop(); mut((s) => { s.tw.st = st; s.done.twist = st === 'done' ? 'ok' : 'skip'; }); mode = 'off'; h.show(); }

  // ---------------------------------------------------------------- the sensor runs only while the test does
  function poke() { clearTimeout(idle); idle = setTimeout(() => { if (['try', 'how', 'ask', 'ready'].includes(mode) && T()?.f !== 'S') pause(); }, IDLE_MS); }
  function pause() {
    stop(); mode = 'paused';
    page('Paused', '<p class="lead">Your place is kept.</p>', btn('twgo', 'Go on', { first: 1 }), NAME[T().f]);
  }
  function stop() { clearTimeout(idle); clearTimeout(timer); clearTimeout(releaseTimer); releaseTimer = 0; if (raf) cancelAnimationFrame(raf); raf = 0; if (dial) dial.p = null; watchTurn = null; wrist.stop(); }
  function redraw() { if (mode === 'paused') pause(); else { mode = 'off'; open(); } }

  // ---------------------------------------------------------------- results
  const tries = (f) => (T()?.tries || []).filter((x) => x.f === f);
  const right = (f) => tries(f).filter((x) => x.ok && (f === 'S' || !x.swipes)).length;   // reached by swiping says nothing about the twist
  const swiped = (f) => tries(f).filter((x) => x.ok && x.swipes).length;
  const WHY = { none: 'no wrist sensor', denied: 'permission denied', silent: 'no signal from the band' };
  const top = (f, k) => tries(f).reduce((m, x) => Math.max(m, k(x)), 0);
  const sum = (f, k) => tries(f).reduce((n, x) => n + k(x), 0);
  const maxTurn = (f) => top(f, (x) => Math.max(x.left, x.right));
  function resultRows() {
    const w = T();
    if (w.st === 'none') return `<p class="lead">${WHY[w.sensor] ? `Twist not tested: ${WHY[w.sensor]}.` : 'Skipped.'}</p>${tries('S').length ? rows([['Swipes', `${right('S')} of ${TARGETS} right`]]) : ''}`;
    return rows(['A', 'B'].flatMap((f) => [[NAME[f], `${right(f)} of ${TARGETS} right${swiped(f) ? `, ${swiped(f)} more by swipe` : ''}`], ['Most turn', `${top(f, (x) => x.left)}° left, ${top(f, (x) => x.right)}° right`], ['Went past', `${sum(f, (x) => x.over)} in all`], ['Let go early', `${sum(f, (x) => x.early)} times`], ...(sum(f, (x) => x.wrong) ? [['Wrong way first', `${sum(f, (x) => x.wrong)} times`]] : [])]).concat([['Better', ['not said', 'Spring', 'Re-grip', 'Neither'][w.best]]]));
  }
  function summary() {
    const w = T();
    if (!w) return 'not tested';
    if (w.st === 'none') return WHY[w.sensor] || 'skipped';
    if (w.st === 'going') return 'not finished';
    return `${['', 'Spring better', 'Re-grip better', 'Neither'][w.best]}. Spring ${right('A')}/5 ${maxTurn('A')}°, Re-grip ${right('B')}/5 ${maxTurn('B')}°`;
  }
  function code() {
    const w = T(), o = { twist: !w ? 0 : w.st === 'done' ? 1 : w.st === 'none' ? { none: 2, denied: 4, silent: 5 }[w.sensor] || 6 : 3, best: w?.best || 0 };
    let drops = 0;
    for (const f of ['A', 'B']) {
      const l = tries(f), a = w?.ask?.[f] || {};
      drops += sum(f, (x) => x.gaps);
      Object.assign(o, { [`${f}right`]: right(f), [`${f}turn`]: Math.ceil(maxTurn(f) / 10), [`${f}over`]: sum(f, (x) => x.over), [`${f}early`]: sum(f, (x) => x.early), [`${f}vol`]: a.vol || 0, [`${f}let`]: a.let || 0, [`${f}time`]: l.length ? sum(f, (x) => x.ms) / l.length / 2000 : 0 });
    }
    o.wrong = sum('A', (x) => x.wrong) + sum('B', (x) => x.wrong) > 4;
    o.drops = drops > 9 ? 3 : drops > 2 ? 2 : drops ? 1 : 0;
    return o;
  }

  return {
    open, cancel, summary, code, wrist, state: () => ({ mode, pos: dial?.pos, target: t?.target, feel: dial?.feel, pinch: !!dial?.p, sm: dial?.p?.sm, sensor: wrist.state, hz: wrist.hz, t }),
    leave() { if (mode !== 'off') { stop(); mode = 'off'; } },
    hide() { if (mode === 'off' || mode === 'intro' || mode === 'none') return; if (mode === 'best') return; if (T()?.f === 'S') return cancel(); pause(); },
    actions: {
      twgo: () => begin(false), twnew: () => begin(true), twtry: () => { poke(); tryOne(); },
      twswipe: () => { const w = wrist.state; wrist.stop(); mut((s) => { if (w === 'retry') s.tw.sensor = 'silent'; s.tw.f = 'S'; s.tw.i = 0; }); next(); },
      twnone: () => { finish('none'); h.done(); },
      twask: (v) => { const k = v.slice(0, 3), f = T().f; mut((s) => { s.tw.ask[f] = { ...s.tw.ask[f], [k]: +v[3] }; }); poke(); next(); },
      twbest: (v) => { mut((s) => { s.tw.best = +v; }); finish('done'); },
    },
  };
}
