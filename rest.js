// Rest: left alone, the lens clears to a small dim clock.
//
// The display never sleeps while LundenOS is open, so this is its job. What was
// in front is told it is hidden (every app already stops for that), then held
// still under black, which on this display is nothing at all. The first swipe,
// pinch or Back brings it back untouched; that swipe or pinch does nothing else.
//
// Left alone inside an app, it goes Home first, by the same way as Back, and
// rests from there: the ring for a moment, his art, then the clock. An app that
// holds something he would lose by leaving (o.holds) rests where it is instead.
//
// On Home it goes quiet in two steps (calm.js): a minute of his gallery art, then
// the clock. The clock is Home's own, shrunk and dimmed; the cover goes on once it
// has arrived, in the same place, so nothing is left running under it.
//
// Watching costs one sleeping timer. At rest there is one clock tick a minute.
const ART = 60000;                             // how long the art plays
const PASS = 1500;                             // how long Home stands before its art, when an app was left alone
const LATE = 30000;                            // a timer this late means the page itself was stopped: he has just come back

// o: { limit() ms, busy(), holds(), home(), pause(), resume(), log(kind, more), time(), beat(), calm(), lamp(), minute(), woke() }
// home(): go Home from an app, where the limit is a minute.
// lamp(): the small light beside the clock, if something waits for him. minute(): look again; true if that changed.
// calm(): Home's { ready(), idle(), dark(then), wake() } while Home is in front, else null
export function createRest(o) {
  const html = document.documentElement;
  let last = Date.now();                       // the last sign of him
  let since = 0;                               // resting since, or 0
  let calm = null, asking = false, stage = 0; // Home on its way to rest; is its art ready?; the timer that ends the art
  let el = null, watching = 0, due = 0, ticking = 0;
  let homing = false;                          // left alone in an app, and on the way Home
  let eaten = null;                            // the press that woke it, until it ends

  const used = () => { last = Date.now(); homing = false; };
  const idle = () => { const d = Date.now() - last; if (d < 0) used(); return Math.max(0, d); };

  function wait(ms) { clearTimeout(watching); due = Date.now() + ms; watching = setTimeout(check, ms); }
  function watch() { if (since || document.hidden) clearTimeout(watching); else wait(Math.max(0, o.limit() - idle())); }
  function check() {
    if (since || document.hidden) return;
    if (Date.now() - due > LATE) used();
    if (idle() < o.limit()) watch();
    else if (o.busy()) wait(15000);            // a note under way, a run, a conversation: look again later
    else if (o.calm()) quiet(o.calm());
    else if (homing || o.holds()) rest();      // it couldn't get Home, or mustn't: the clock, here
    else goHome();
  }

  // Home's own minute counts as nearly over, so its art comes next. If Home isn't there by then, check() rests here.
  function goHome() {
    homing = true; last = Date.now() - ART + PASS; o.log('home'); o.home();
    clearTimeout(watching); due = Date.now() + 3000; watching = setTimeout(() => { if (homing && !since && !o.calm()) rest(); else watch(); }, 3000);
  }

  // Home: idle, then dark.
  async function quiet(c) {
    if (asking) return;
    asking = true; const art = await c.ready(); asking = false;
    if (since || document.hidden || o.calm() !== c) return;
    if (idle() < o.limit() || o.busy()) { watch(); return; }        // he did something meanwhile
    homing = false; since = Date.now(); calm = c;
    const left = o.limit() + ART - idle();
    const dark = () => { stage = 0; o.log('rest'); c.dark(() => { if (calm === c) cover(true); }); };
    if (!art || left <= 0) { dark(); return; }
    o.log('idle'); c.idle();
    const at = Date.now() + left;
    stage = setTimeout(() => { if (Date.now() - at > LATE) wake(); else dark(); }, left);
  }
  function rest() { homing = false; since = Date.now(); cover(false); o.log('rest'); }
  function cover(now) {                        // now: Home's clock is already there
    o.pause();
    html.classList.add('los-resting');
    el = document.createElement('div');
    el.className = now ? 'los-rest now' : 'los-rest'; el.id = 'los-rest';
    el.innerHTML = '<p id="los-rest-time"><span><b></b><i class="los-lamp"></i></span></p>';
    html.append(el);
    tick();
    if (!now) void el.offsetWidth;
    el.classList.add('on');
  }
  function tick(planned) {
    clearTimeout(ticking);
    if (planned && Date.now() - planned > LATE) { wake(); return; }
    el.querySelector('b').textContent = o.time();
    if (!planned) lamp(); else { const mine = el; o.minute?.().then((y) => { if (y && el === mine) lamp(true); }); }
    if (planned && new Date().getMinutes() % 5 === 0) o.beat();   // so a restart knows how long it rested
    const ms = 60000 - (Date.now() % 60000) + 30, at = Date.now() + ms;
    ticking = setTimeout(() => tick(at), ms);
  }

  function lamp(fresh) { const i = el.querySelector('i'), was = i.innerHTML; i.innerHTML = o.lamp?.() || ''; i.classList.toggle('swell', !!fresh && !!i.innerHTML && i.innerHTML !== was); }

  function wake() {
    if (!since) { used(); return false; }
    const ms = Date.now() - since, gone = el, c = calm;
    since = 0; el = calm = null;
    clearTimeout(ticking); clearTimeout(stage);
    used();
    html.classList.remove('los-resting');
    if (gone) o.resume();
    if (c) { gone?.remove(); c.wake(); }
    else { gone.classList.remove('on'); gone.classList.add('off'); setTimeout(() => gone.remove(), 180); }
    watch();
    o.log('wake', { rest: ms }); o.woke?.();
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
    if (document.hidden) { clearTimeout(ticking); clearTimeout(watching); clearTimeout(stage); } else { wake(); watch(); }
  });
  addEventListener('pageshow', () => { wake(); });
  for (const type of ['blur', 'focus']) addEventListener(type, (e) => { if (e.target === window) wake(); });

  return { idle, used, watch, wake, resting: () => (since ? Date.now() - since : 0), stage: () => (!since ? 'active' : el ? 'dark' : calm.state().state), check, pretend(ms) { last = Date.now() - ms; due = Date.now(); check(); } };
}
