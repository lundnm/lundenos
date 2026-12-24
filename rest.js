// Rest: left alone, the lens clears to a small dim clock.
//
// The display never sleeps while LundenOS is open, so this is its job. What was
// in front is told it is hidden (every app already stops for that), then held
// still under black, which on this display is nothing at all. The first swipe,
// pinch or Back brings it back untouched; that swipe or pinch does nothing else.
//
// Watching costs one sleeping timer. At rest there is one clock tick a minute.
const LATE = 30000;                            // a timer this late means the page itself was stopped: he has just come back

// o: { limit() ms, busy(), pause(), resume(), log(kind, more), time(), beat(), art? }
// Slice 2: `art(host)` starts his last gallery piece and returns a stop function;
// it plays on Home for up to two minutes before the clock (see rest()).
export function createRest(o) {
  const html = document.documentElement;
  let last = Date.now();                       // the last sign of him
  let since = 0;                               // resting since, or 0
  let el = null, watching = 0, due = 0, ticking = 0;
  let eaten = null;                            // the press that woke it, until it ends

  const used = () => { last = Date.now(); };
  const idle = () => { const d = Date.now() - last; if (d < 0) used(); return Math.max(0, d); };

  function wait(ms) { clearTimeout(watching); due = Date.now() + ms; watching = setTimeout(check, ms); }
  function watch() { if (since || document.hidden) clearTimeout(watching); else wait(Math.max(0, o.limit() - idle())); }
  function check() {
    if (since || document.hidden) return;
    if (Date.now() - due > LATE) used();
    if (idle() < o.limit()) watch();
    else if (o.busy()) wait(15000);            // a note under way, a run, a conversation: look again later
    else rest();
  }

  function rest() {
    since = Date.now();
    o.pause();
    html.classList.add('los-resting');
    el = document.createElement('div');
    el.className = 'los-rest'; el.id = 'los-rest';
    el.innerHTML = '<p id="los-rest-time"></p>';
    html.append(el);
    // (Slice 2, on Home: play o.art here, and call tick() when it ends.)
    tick();
    void el.offsetWidth; el.classList.add('on');
    o.log('rest');
  }
  function tick(planned) {
    clearTimeout(ticking);
    if (planned && Date.now() - planned > LATE) { wake(); return; }
    el.firstChild.textContent = o.time();
    if (planned && new Date().getMinutes() % 5 === 0) o.beat();   // so a restart knows how long it rested
    const ms = 60000 - (Date.now() % 60000) + 30, at = Date.now() + ms;
    ticking = setTimeout(() => tick(at), ms);
  }

  function wake() {
    if (!since) { used(); return false; }
    const ms = Date.now() - since, gone = el;
    since = 0; el = null;
    clearTimeout(ticking);
    used();
    html.classList.remove('los-resting');
    o.resume();
    gone.classList.remove('on'); gone.classList.add('off');
    setTimeout(() => gone.remove(), 180);
    watch();
    o.log('wake', { rest: ms });
    return true;
  }

  // ---- the press that wakes it goes no further
  const eat = (e) => { e.preventDefault(); e.stopImmediatePropagation(); };
  for (const type of ['keydown', 'keypress', 'keyup', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'click']) {
    addEventListener(type, (e) => {
      const now = performance.now(), down = type === 'keydown' || type === 'pointerdown';
      if (since) {
        if (type === 'keyup' || type === 'keypress' || type === 'pointerup' || type === 'mouseup' || type === 'touchend') { eat(e); return; }
        wake();
        eaten = { key: e.key, at: now, up: type === 'click' ? now : 0 };
        eat(e); return;
      }
      if (!eaten) return;
      if (down) {
        // Still the same press if it repeats, or comes again at once without having ended.
        // On his glasses a held pinch can end and come back in a blink, mostly while the wrist turns.
        const blink = eaten.up && eaten.up - eaten.at > 250 && now - eaten.up < 150;
        const same = e.repeat || (type === 'keydown' && e.key === eaten.key && (blink || (!eaten.up && now - eaten.at < 120)));
        if (same) { if (blink) eaten.up = 0; eat(e); } else eaten = null;   // a new press: his, and it counts
        return;
      }
      if (eaten.up && now - eaten.up > 80) { eaten = null; return; }
      if (type === 'keyup' || type === 'pointerup') eaten.up ||= now;
      eat(e);
    }, { capture: true, passive: false });
  }

  // ---- coming back counts as being here: he sees his screen, not the clock
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { clearTimeout(ticking); clearTimeout(watching); } else { wake(); watch(); }
  });
  addEventListener('pageshow', () => { wake(); });
  for (const type of ['blur', 'focus']) addEventListener(type, (e) => { if (e.target === window) wake(); });

  return { idle, used, watch, wake, resting: () => (since ? Date.now() - since : 0), check, pretend(ms) { last = Date.now() - ms; due = Date.now(); check(); } };
}
