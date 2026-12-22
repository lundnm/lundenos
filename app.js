// LundenOS, stage 0: the glasses check. It watches what the glasses do to a
// page that is left, walks him through a short list, and ends with one screen
// of results and a short code. Nothing is sent anywhere. See BUILD_NOTES.md.
//
// store.js  the saved record, and read-only counts of the other apps' data
// twist.js  the wrist sensor and the two feels     twist-ui.js  the twist test
// gfx.js    the graphics test                      code.js      the short code

import { S, load, mut, beat, countApps, APPS, flags } from './store.js';
import { encode, TRIP_IDS } from './code.js';
import { runGfx } from './gfx.js';
import { createTwist } from './twist-ui.js';

// A plain public page at ANOTHER address. Empty = the link
// step is left out of the list. The local studio can set it with ?link=.
let LINK_URL = 'https://example.com/';
const LOCAL = ['localhost', '127.0.0.1'].includes(location.hostname);
if (LOCAL) LINK_URL = new URLSearchParams(location.search).get('link') || LINK_URL;

const app = document.getElementById('app');
const $ = (s) => app.querySelector(s);
const now = () => Date.now();

// ------------------------------------------------------------------ the list
// min: his effort in minutes. need: how long he must be away, in ms. ask: what
// he must confirm before a return counts. waits: the thing may take hours to
// come, so a plain display sleep in between is likely.
const STEPS = [
  { id: 'data', name: 'Your saved data', min: 0.2 },
  { id: 'gfx', name: 'Graphics', min: 0.5 },
  { id: 'twist', name: 'Pinch and twist', min: 3 },
  { id: 'link', name: 'Open a link', min: 0.3 },
  { id: 'exit', name: 'Close and reopen', min: 1.5 },
  { id: 'menu', name: 'Menu and Resume', min: 0.2, how: ['Middle tap.', 'Choose Resume.'], ask: 'Did you use the menu and Resume?' },
  { id: 'sleep1', name: 'Display off, 1 min', min: 1, need: 50e3, how: ['Let the display turn off.', 'Wait 1 minute, then wake it.'], ask: 'Was the display off all that time?' },
  { id: 'applist', name: 'Home, then back', min: 0.3, how: ['Open the quick switcher.', 'Go to Home.', 'Open LundenOS from your apps.'], ask: 'Did you go Home and open it again?' },
  { id: 'music', name: 'Pause music', min: 0.5, how: ['Play a song first.', 'Switcher, control page, pause.', 'Come back with the switcher.'], ask: 'Did you pause the music?', waits: true },
  { id: 'hour', name: 'One hour, left open', min: 0.1 },
  { id: 'text', name: 'Answer a text', min: 0.5, how: ['When a text comes in, answer it.', 'Then come back here.'], ask: 'Did you answer a text?', waits: true },
  { id: 'call', name: 'Take a call', min: 0.5, how: ['When a call comes in, take it.', 'Then come back here.'], ask: 'Did you take a call?', waits: true },
  { id: 'sleep10', name: 'Display off, 10 min', min: 0.1, need: 9.5 * 60e3, how: ['Let the display turn off.', 'Leave it for 10 minutes.', 'Then wake it.'], ask: 'Was the display off all that time?' },
  { id: 'sleep60', name: 'Display off, 1 hour', min: 0.1, need: 57 * 60e3, how: ['Let the display turn off.', 'Leave it for an hour.', 'Then wake it.'], ask: 'Was the display off all that time?' },
  { id: 'restart', name: 'Restart the glasses', min: 1, how: ['Turn the glasses off and on.', 'Open LundenOS.'], ask: 'Did you restart the glasses?' },
];
const steps = () => STEPS.filter((s) => s.id !== 'link' || LINK_URL);
const byId = (id) => STEPS.find((s) => s.id === id);
const isTrip = (id) => TRIP_IDS.includes(id);
const left = () => steps().filter((s) => !S.done[s.id]);
const todo = () => left().filter((s) => s.id !== 'hour' || !S.hour || S.hour.end);   // the hour runs by itself
const HOUR = 60 * 60e3;

// ------------------------------------------------------------------ words
export function ago(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} sec`;
  const m = Math.floor(s / 60);
  if (m < 10 && s % 60) return `${m} min ${s % 60} sec`;
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} hr${m % 60 ? ` ${m % 60} min` : ''}`;
}
const clock = (t) => new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
const WORD = { over: 'Started over', alive: 'Stayed on', gap: 'Stayed on, frozen', cover: 'Stayed on, covered' };
const TRIP_WORD = ['', 'Stayed on', 'Started over', 'Stayed on, never hidden'];
const away = (ms, approx) => (ms === null || ms === undefined ? 'time away not known' : ms < 1000 ? 'away only a moment' : `away ${ago(ms)}${approx ? ' (about)' : ''}`);
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

// ------------------------------------------------------------------ the recorder
let shownAt = now(), hiddenAt = 0, blurAt = 0, lastTick = now(), battery = null, busyUntil = 0, closing = false, hidLate = false;

function sampleBattery(st, at = now()) {                 // st: how the time UNTIL NOW was spent is in bat.last.st
  if (!battery) return;
  const l = Math.round(battery.level * 100), c = battery.charging;
  mut((s) => {
    const p = s.bat.last;
    if (p && !p.c && !c && l <= p.l && at > p.t) { const b = p.st === 'v' ? s.bat.on : s.bat.off; b.ms += at - p.t; b.drop += p.l - l; }
    s.bat.last = { t: at, l, c, st };
  });
}
const log = (s, k, more = {}) => s.log.push({ k, t: now(), ...more });

// Every way back to this page ends here. kind: over | alive | gap | cover.
// ms is null when the time away isn't known. A clock set back makes it unknown.
function returned(s, kind, ms, more = {}) {
  asking = false;
  if (ms !== null && ms < 0) ms = null;
  log(s, kind, { away: ms, ...more });
  if (more.link) return;                                  // the link test keeps its own result
  s.n[kind]++;
  if (s.hour && !s.hour.end) s.hour[kind === 'over' ? 'over' : 'alive']++;
  // The first return on "Close and reopen" is the one that counts. If the page
  // stayed alive, only he knows whether he had closed it.
  if (s.trip?.id === 'exit' && s.bt && kind !== 'over' && !s.bt.reopen && !s.bt.ask) s.bt.ask = { away: ms, approx: more.approx };
  if (s.trip) {
    s.trip[kind]++; s.trip.at = 0;
    s.trip.rets = [...(s.trip.rets || []), { r: { over: 2, alive: 1 }[kind] || 3, away: ms, approx: more.approx, nav: more.nav }].slice(-6);
    if (more.nav !== undefined) s.trip.nav = more.nav;
  }
}
function checkHour() {
  const h = S.hour;
  if (!h || h.end || now() - h.t < HOUR) return;
  sampleBattery('v');
  mut((s) => {
    const x = s.hour, b = s.bat;
    x.end = now(); x.onMs = b.on.ms - x.b0.onMs; x.onDrop = b.on.drop - x.b0.onDrop; x.offMs = b.off.ms - x.b0.offMs; x.offDrop = b.off.drop - x.b0.offDrop;
    s.done.hour = 'ok';
  });
}

function onHide() {
  if (hiddenAt) return;
  // A hide event that comes late means the page was frozen first: it was last
  // known to be running at the last tick.
  const late = now() - lastTick > 13e3 && now() > busyUntil;
  hiddenAt = late ? lastTick : now(); hidLate = late; blurAt = 0;
  if (late && S.bat.last) mut((s) => { s.bat.last.st = 'h'; });
  sampleBattery('h');
  mut((s) => { log(s, 'hide'); s.last = { t: hiddenAt, st: 'h', run: s.run }; });
  twist.hide();
}
function onShow(more = {}) {
  if (!hiddenAt) return;
  const ms = now() - hiddenAt; hiddenAt = 0; lastTick = shownAt = now();
  sampleBattery('v');
  mut((s) => {
    // Only a page that was really left (pagehide) and handed back by the browser counts.
    if (s.link?.st === 'going' && s.link.left && more.kept) { s.link = { st: 'done', r: 1 }; s.done.link = 'ok'; more.link = true; }
    returned(s, 'alive', ms, hidLate ? { ...more, approx: true } : more); s.last = { t: now(), st: 'v', run: s.run };
  });
  checkHour();
  afterReturn();
}
function onTick() {
  const t = now(), gap = t - lastTick;
  if (hiddenAt) return;
  if (gap > 25e3 && t > busyUntil) {                      // the page was frozen and never told
    if (S.bat.last) mut((s) => { s.bat.last.st = 'h'; });
    sampleBattery('v');
    mut((s) => { returned(s, 'gap', gap, { approx: true }); s.last = { t, st: 'v', run: s.run }; });
    blurAt = 0;
    checkHour(); afterReturn();
  }
  lastTick = t;
  beat();
  if (S.hour && !S.hour.end && t - S.hour.t >= HOUR) { checkHour(); if (cur.screen === 'home') show(); }
}
function watch() {
  document.addEventListener('visibilitychange', () => { if (!closing) (document.hidden ? onHide : onShow)(); });
  addEventListener('pagehide', () => { const seen = !hiddenAt; if (seen) onHide(); closing = true; mut((s) => { if (s.link?.st === 'going' && seen && !s.link.asked) s.link.left = true; s.last = { t: hiddenAt, st: 'c', run: s.run }; }); });
  addEventListener('pageshow', (e) => { closing = false; if (e.persisted) onShow({ kept: true }); });
  addEventListener('blur', () => { blurAt = now(); twist.cancel(); });
  addEventListener('focus', () => {
    const ms = blurAt ? now() - blurAt : 0; blurAt = 0;
    if (ms < 700 || hiddenAt || document.hidden || now() - shownAt < 1500) return;
    mut((s) => returned(s, 'cover', ms));
    afterReturn();
  });
  setInterval(onTick, 10e3);
  navigator.getBattery?.().then((b) => {
    battery = b;
    sampleBattery(document.hidden ? 'h' : 'v');
    for (const ev of ['levelchange', 'chargingchange']) b.addEventListener(ev, () => sampleBattery(document.hidden ? 'h' : 'v'));
  }).catch(() => {});
}

// ------------------------------------------------------------------ screens and Back
// Screens are history entries. After a restart the page may start on a trip
// screen with nothing behind it; it never adds an entry on its own there,
// because whether that works is one of the things being measured.
let cur = { screen: 'home', d: 0 };
function go(screen, more = {}) {
  history.replaceState({ ...cur, focus: document.activeElement?.id || null }, '');
  cur = { screen, d: cur.d + 1, ...more };
  history.pushState(cur, '');
  show();
}
function swap(screen, more = {}) { cur = { screen, d: cur.d, ...more }; history.replaceState(cur, ''); show(); }
let homing = false;                                         // whatever the first entry was, land on Home
function home() { if (cur.d > 0) { homing = true; history.go(-cur.d); } else swap('home'); }

addEventListener('popstate', (e) => {
  if (bt.live) return btBack(e);
  cur = e.state?.screen ? e.state : { screen: 'home', d: 0 };
  if (homing) { homing = false; return swap('home'); }
  show();
});
// After coming back alive: if a trip is being recorded, show how it went.
function afterReturn() {
  if (bt.live) return;
  // Mid-test, the question about this return waits until he leaves that screen.
  if (cur.screen === 'twist' || cur.screen === 'gfx') { owed = true; return; }
  if (cur.screen === 'link' && S.link?.st === 'going') { owed = true; cur.focus = null; return show(); }
  if (cur.screen === 'btswipe' || cur.screen === 'btask') return show();
  // A result screen picks its own safe focus; elsewhere keep his place.
  cur.focus = cur.screen === 'trip' || cur.screen === 'link' ? null : document.activeElement?.id || null;
  if (S.trip?.id === 'exit') { if (cur.screen === 'exit') return show(); return cur.d < 3 ? go('exit') : swap('exit'); }
  if (unanswered() && cur.screen !== 'trip') return cur.d < 3 ? go('trip') : swap('trip');
  show();
}
let owed = false;
const unanswered = () => S.trip && S.trip.id !== 'exit' && S.trip.rets?.length;

const VIEWS = {};
function show() {
  if (cur.screen !== 'twist') twist.leave();
  if (owed && !['twist', 'gfx', 'link'].includes(cur.screen)) { owed = false; if (unanswered() && cur.screen !== 'trip') return cur.d < 3 ? go('trip') : swap('trip'); }
  const v = VIEWS[cur.screen] || VIEWS.home;
  app.dataset.screen = cur.screen;
  v();
  if (cur.focus && !safe) document.getElementById(cur.focus)?.focus();
}
const btn = (a, text, o = {}) => `<button type="button" class="btn ${o.cls || ''}" id="${o.id || `b-${a}`}" data-a="${a}"${o.v ? ` data-v="${o.v}"` : ''}${o.first ? ' data-first' : ''}>${text}</button>`;
// A question focuses no answer for its first second, so a pinch meant for the
// screen before can't answer it. A swipe in that second is a choice: it counts.
let safe = null, safeTimer = 0;
const ready = () => { const e = safe; safe = null; clearTimeout(safeTimer); e?.focus({ preventScroll: true }); };
addEventListener('keydown', (e) => {                        // move from the safe answer, as if it had been lit
  if (!safe || !e.key.startsWith('Arrow')) return;
  e.preventDefault();
  const step = (safe.closest('.stack') ? { ArrowDown: 1, ArrowUp: -1 } : { ArrowRight: 1, ArrowLeft: -1 })[e.key] || 0, all = [...$('.foot').querySelectorAll('.btn')];
  safe = all[all.indexOf(safe) + step] || safe;
  ready();
}, true);
app.addEventListener('focusin', () => { safe = null; clearTimeout(safeTimer); });
const question = (title, body, foot, sub) => { page(title, body, foot, sub, true); };
const page = (title, body, foot = '', sub = '', asks = false) => { safe = null; clearTimeout(safeTimer); app.innerHTML = `<header class="head"><h1>${title}</h1>${sub ? `<p class="sub">${sub}</p>` : ''}</header><div class="body">${body}</div><footer class="foot">${foot}</footer>`; safe = $('[data-first]') || $('button'); if (asks) safeTimer = setTimeout(ready, 1000); else ready(); };
const lines = (list) => `<ol class="how">${list.map((x) => `<li>${x}</li>`).join('')}</ol>`;
const rows = (list) => `<dl class="rows">${list.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;

const ACT = {};
app.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (b) (ACT[b.dataset.a] || (() => {}))(b.dataset.v); });
Object.assign(ACT, { home, list: () => go('list'), results: () => go('results'), code: () => go('code'), log: () => go('log', { p: 0 }), step: (id) => openStep(id) });

VIEWS.home = () => {
  const l = left(), all = steps().length, done = all - l.length, next = todo()[0];
  const mins = Math.max(1, Math.round(l.reduce((n, s) => n + s.min, 0)));
  const h = S.hour && !S.hour.end ? `Hour running: ${ago(HOUR - (now() - S.hour.t))} left` : '';
  const r = [...S.log].reverse().find((x) => WORD[x.k]);
  const live = S.trip ? byId(S.trip.id) : null;
  const note = !flags.ls && !flags.idb ? 'Can’t save here. Results will be lost.' : h || (r ? `Last time: ${WORD[r.k].toLowerCase()}, ${away(r.away, r.approx)}` : 'Nothing leaves your glasses.');
  page('Glasses check', `
    <div class="dots" role="img" aria-label="${done} of ${all} done">${steps().map((s) => `<i class="${S.done[s.id] === 'ok' ? 'ok' : S.done[s.id] ? 'skip' : s === next ? 'next' : ''}"></i>`).join('')}</div>
    <p class="count">${l.length ? `<b>${l.length}</b> left, about ${mins} min of your time` : 'All done'}</p>
    ${live ? btn('trip', `<small>Recording</small>${live.name}`, { cls: 'big on', first: 1 }) : next ? btn('step', `<small>Next</small>${next.name}`, { cls: 'big', first: 1, v: next.id }) : btn('results', `<small>${l.length ? 'So far' : 'Read these out'}</small>Results`, { cls: 'big', first: 1, id: 'b-res1' })}
    <p class="note">${note}</p>`,
  btn('list', 'All steps') + btn('results', 'Results'));
};
ACT.trip = () => go(S.trip?.id === 'exit' ? 'exit' : 'trip');

const mark = (id) => { const d = S.done[id]; return d === 'ok' ? '✓ done' : d ? 'skipped' : S.trip?.id === id || (id === 'hour' && S.hour && !S.hour.end) ? 'recording' : ''; };
VIEWS.list = () => {
  page('All steps', `<div class="list">${steps().map((s) => `<button type="button" class="row" id="s-${s.id}" data-a="step" data-v="${s.id}"${s === todo()[0] ? ' data-first' : ''}><span>${s.name}</span><em class="${S.done[s.id] === 'ok' ? 'ok' : ''}">${mark(s.id)}</em></button>`).join('')}</div>`, '', `${left().length} left of ${steps().length}`);
};

function openStep(id) {
  if (isTrip(id) && id !== 'exit') { arm(id); return go('trip'); }
  if (id === 'exit') return go('exit');
  go(id);
}
function finish(id, how = 'ok') { mut((s) => { s.done[id] = how; }); }
const nextStep = home;
ACT.next = nextStep;
ACT.skip = (id) => { mut((s) => { s.done[id] = s.done[id] || 'skip'; if (s.trip?.id === id) s.trip = null; if (id === 'exit') s.bt = null; }); bt.live = null; nextStep(); };

// ------------------------------------------------------------------ trips
let saved = null, asking = false;                          // asking: he says he did it, but no leave was seen
function arm(id) {
  if (S.trip?.id === id) return;
  asking = false;
  saved = mut((s) => { s.trip = { id, t: now(), over: 0, alive: 0, gap: 0, cover: 0, rets: [], at: 0 }; log(s, 'trip', { id }); });
}
// A return is only described here. It becomes a result when he says the thing
// he was asked to do is what happened.
VIEWS.trip = () => {
  const t = S.trip;
  if (!t) { cur = { ...cur, screen: 'home' }; return VIEWS.home(); }
  const s = byId(t.id), rets = t.rets || [], x = rets.at(-1 - (t.at || 0));
  if (asking) return question(s.name, `<p class="lead">${s.waits ? s.ask : 'Did you leave LundenOS and come back?'}</p><p class="note">LundenOS didn’t notice you leave.</p>`, btn('manualno', 'Not yet', { first: 1 }) + btn('manualyes', 'Yes, I did'));
  if (!x) {
    page(s.name, `${lines(s.how)}<p class="note" id="saved">Saving…</p>`, btn('manual', 'I did it', { first: 1 }) + btn('home', 'Later', { id: 'b-later' }) + btn('skip', 'Skip', { v: s.id }), 'Recording. Do this, then look here.');
    (saved || mut(() => {})).then(() => { const e = $('#saved'); if (e) e.textContent = 'Saved. Go ahead.'; });
    return;
  }
  const short = s.need && x.away !== null && x.away + (x.approx ? 12e3 : 0) < s.need, prev = rets.at(-2 - (t.at || 0));
  const mixed = prev && (prev.r !== x.r || (s.need && (x.away ?? 0) < s.need && (prev.away ?? 0) >= s.need));
  // The safe answer is focused when a plain display sleep is as likely as the real thing.
  const unsure = short || (!x.told && (s.waits || s.id === 'menu' || s.id === 'applist' || (s.id === 'restart' ? x.r !== 2 : !s.need && (x.away === null || x.away > 2 * 60e3))));
  question(s.name, `<p class="verdict r${x.r}">${x.told ? 'LundenOS didn’t notice' : TRIP_WORD[x.r]}</p>
    <p class="lead">${cap(away(x.away, x.approx))}</p>
    ${short ? `<p class="note">Too short. It needs ${ago(Math.ceil(s.need / 60e3) * 60e3)}.</p>` : x.told ? '' : `<p class="lead ask">${s.ask}</p>`}
    ${mixed ? `<p class="note">Before that: ${TRIP_WORD[prev.r].toLowerCase()}, ${away(prev.away, prev.approx)}.</p>` : ''}`,
  btn('tripdone', short ? 'Keep it anyway' : x.told ? 'Keep it' : 'Yes, keep it', { first: !unsure, v: s.id })
    + (s.waits ? btn('tripwait', 'Not yet', { first: unsure }) : btn('tripagain', 'Do it again', { first: unsure, v: s.id }))
    + (mixed ? btn('tripprev', 'The one before') : ''));
};
ACT.manual = () => { asking = true; show(); };
ACT.manualno = () => { asking = false; show(); };
ACT.manualyes = () => { asking = false; mut((s) => { s.trip.at = 0; s.trip.rets = [...(s.trip.rets || []), { r: 3, away: null, told: true }].slice(-6); }); show(); };
ACT.tripwait = () => { saved = mut((s) => { s.trip.rets = []; s.trip.at = 0; }); show(); };       // those returns were something else
ACT.tripprev = () => { mut((s) => { s.trip.at = (s.trip.at || 0) + 1; }); show(); };
ACT.tripagain = (id) => { mut((s) => { s.trip = null; }); arm(id); show(); };
ACT.tripdone = (id) => {
  mut((s) => { const t = s.trip, x = t.rets.at(-1 - (t.at || 0)); s.trips[id] = { r: x.r, away: x.away, approx: x.approx, told: x.told, nav: x.nav, t: now() }; s.done[id] = 'ok'; s.trip = null; });
  nextStep();
};

// ------------------------------------------------------------------ close and reopen, with the Back test
// Three questions, each on a real fresh start:
// A  a Back step added at startup, then Back with no input first
// B  a Back step added at startup, then one swipe, then Back
// C  (only if B fails) a Back step added at the first swipe, then Back
const bt = { live: null };                                 // { q, touched, added }
const BACK_WORD = ['not tested', 'stays here', 'opens Meta', 'unclear'];
VIEWS.exit = () => {
  if (!S.bt) mut((s) => { s.bt = { q: 'A', r: {}, wait: false }; });
  arm('exit');
  if (S.bt.ask) return question('Close and reopen', `<p class="verdict r1">Stayed on</p><p class="lead">${cap(away(S.bt.ask.away, S.bt.ask.approx))}</p><p class="lead ask">Had you closed it?</p>`, btn('closedno', 'No', { first: 1 }) + btn('closedyes', 'Yes'));
  const b = S.bt, stayed = S.trip.alive + S.trip.gap + S.trip.cover > (b.seen || 0), n = b.q === 'A' ? 1 : b.q === 'B' ? 2 : 3;
  page('Close and reopen', `${stayed
    ? lines(['LundenOS stayed on, so:', 'Middle tap.', 'Choose Restart.'])
    : lines(['Press Back until LundenOS closes.', 'Open it again.', '<b>Then keep your hand still.</b>'])}<p class="note" id="saved">Saving…</p>`,
  btn('exitlater', 'Later', { first: 1, id: 'b-home' }) + btn('skip', 'Skip', { v: 'exit' }), `Round ${n} of ${Math.max(2, n)}`);
  mut(() => {}).then(() => { const e = $('#saved'); if (e) e.textContent = 'Saved. Go ahead.'; });
};
ACT.closedyes = () => { mut((s) => { s.bt.reopen = 1; s.bt.ask = null; }); show(); };
ACT.closedno = () => { mut((s) => { s.bt.ask = null; s.bt.seen = s.trip.alive + s.trip.gap + s.trip.cover; }); show(); };
function btStart() {                                       // a fresh start while the Back test is on
  const b = S.bt;
  if (b.wait) return swap('btask');
  // Long after the card was opened, this start may not be the close he was asked for.
  if (now() - S.trip.t > 10 * 60e3) { mut((s) => { s.trip = null; s.bt.seen = 0; s.bt.ask = null; }); return swap('exit'); }
  const len = history.length;
  let added = null;
  if (b.q !== 'C') { history.replaceState({ screen: 'home', d: 0 }, ''); history.pushState({ screen: 'exit', d: 1 }, ''); added = history.length > len; cur = { screen: 'bt', d: 1 }; }
  else cur = { screen: 'bt', d: 0 };
  bt.live = { q: b.q, touched: false, added };
  bt.added = added;
  mut((s) => { s.bt.wait = true; if (!s.bt.reopen && !s.bt.ask) s.bt.reopen = 2; });
  show();
}
VIEWS.bt = () => {
  const q = bt.live?.q || S.bt?.q, ready = q === 'A' || bt.live?.touched;
  page('Back test', `<p class="verdict">${ready ? 'Press Back once' : 'Swipe once, any way'}</p><p class="note">${ready ? `${q === 'A' ? 'Don’t swipe first. ' : ''}If Meta’s exit screen opens, stay in LundenOS, then choose Meta’s screen opened.` : 'Then I’ll say what’s next.'}</p>`,
    btn('btredo', 'Try again', { first: 1 }) + (ready ? btn('btmeta', 'Meta’s screen opened') : ''), q === 'A' ? 'Before you touch anything' : 'After one swipe');
};
addEventListener('keydown', (e) => {
  if (!bt.live || !e.key.startsWith('Arrow')) return;
  const L = bt.live;
  if (L.touched) return;
  L.touched = true;
  if (L.q === 'C') { const len = history.length; history.replaceState({ screen: 'home', d: 0 }, ''); cur = { screen: 'bt', d: 1 }; history.pushState({ screen: 'exit', d: 1 }, ''); L.added = history.length > len; }
  e.preventDefault();
  // He may be on his way to "Meta's screen opened", or have swiped by mistake.
  if (L.q === 'A') { bt.live = null; mut((s) => { s.bt.wait = false; }); return swap('btswipe'); }
  show();
}, true);
function btBack(e) {
  cur = { screen: 'bt', d: e.state?.d || 0 };
  if (bt.live.q !== 'A' && !bt.live.touched) { bt.live = null; mut((s) => { s.bt.wait = false; }); return swap('btredo'); }   // Back before the swipe: not this question
  btSave(1);
}
function btSave(r) {
  const q = S.bt.q, added = bt.live ? bt.live.added : bt.added;
  bt.live = null;
  mut((s) => {
    const b = s.bt;
    b.r[q] = r; if (added === false) b.refused = true;
    b.wait = false; b.seen = s.trip ? s.trip.alive + s.trip.gap + s.trip.cover : 0;
    b.q = q === 'A' ? 'B' : q === 'B' && r !== 1 ? 'C' : 'end';
    s.back = { ...b.r, refused: b.refused };
    if (b.q === 'end') { const t = s.trip; s.trips.exit = { r: b.reopen || 1, unsure: !b.reopen, nav: t?.nav, t: now() }; s.done.exit = 'ok'; s.trip = null; s.bt = null; }
  });
  swap(S.bt ? 'btnext' : 'btend');
}
ACT.btmeta = () => btSave(2);
ACT.exitlater = () => { mut((s) => { s.trip = null; if (s.bt) s.bt.seen = 0; }); home(); };   // closing it later for another reason is not this test
ACT.btredo = () => { bt.live = null; mut((s) => { if (s.trip) s.trip.t = now(); s.bt.wait = false; s.bt.seen = s.trip ? s.trip.alive + s.trip.gap + s.trip.cover : 0; }); swap('exit'); };
VIEWS.btredo = () => page('Back test', `<p class="verdict">You pressed Back first</p><p class="note">No problem. Close it and open it once more.</p>`, btn('btredo', 'OK', { first: 1 }));
VIEWS.btswipe = () => question('Back test', '<p class="note">You swiped first.</p><p class="lead">Did Meta’s screen open before you swiped?</p>', btn('btredo', 'No, try again', { first: 1 }) + btn('btmeta', 'Yes'));
VIEWS.btnext = () => page('Got it', `<p class="lead">${S.back[S.bt.q === 'B' ? 'A' : 'B'] === 1 ? 'Back stayed in LundenOS.' : 'Back opened Meta’s screen.'}</p><p class="note">One more round.</p>`, btn('btredo', 'Next round', { first: 1 }) + btn('btwrong', 'That’s wrong'));
ACT.btwrong = () => { mut((s) => { s.bt.q = s.bt.q === 'C' ? 'B' : 'A'; }); ACT.btredo(); };
VIEWS.btend = () => {
  const x = S.trips.exit || {}, un = x.unsure;               // it stayed alive once, he never said whether he had closed it
  (un ? question : page)('Back test done', rows([['Before you touch', BACK_WORD[S.back?.A || 0]], ['After a swipe', BACK_WORD[S.back?.B || 0]], ...(S.back?.C ? [['Added at the swipe', BACK_WORD[S.back.C]]] : []), ['When reopened', TRIP_WORD[x.r || 0] || 'not known']]) + (un ? '<p class="note">It stayed on once. Had you closed it that time?</p>' : ''),
    un ? btn('unclosed', 'No', { first: 1 }) + btn('wasclosed', 'Yes', { id: 'b-next' }) : btn('next', 'Next', { first: 1 }));
};
ACT.unclosed = () => { mut((s) => { delete s.trips.exit; }); show(); };   // then nothing shows what reopening does
ACT.wasclosed = () => { mut((s) => { s.trips.exit.unsure = false; }); home(); };
VIEWS.btask = () => question('Back test', '<p class="lead">Last time you pressed Back, did Meta’s screen open?</p>', btn('btredo', 'No, try again', { first: 1 }) + btn('btmeta', 'Yes'));

// ------------------------------------------------------------------ one hour
VIEWS.hour = () => {
  const h = S.hour;
  if (h?.end) return page('One hour', rows([['Came back', plural(h.alive + h.over, 'time')], ['Started over', plural(h.over, 'time')], ['Battery, in use', rate(h.onDrop, h.onMs)], ['Battery, away', rate(h.offDrop, h.offMs)]]), btn('next', 'Next', { first: 1 }) + btn('hourgo', 'Run it again'));
  if (h) return page('One hour', `<p class="verdict">${ago(HOUR - (now() - h.t))} left</p><p class="note">Carry on with your day. Do other steps meanwhile.</p>`, btn('home', 'OK', { first: 1 }) + btn('hourskip', 'Stop'));
  page('One hour', lines(['Leave LundenOS open.', 'Use your glasses as usual.', 'Don’t charge them.']) + '<p class="note">You can do other steps in this hour.</p>', btn('hourgo', 'Start the hour', { first: 1 }) + btn('skip', 'Skip', { v: 'hour' }));
};
ACT.hourgo = () => {
  sampleBattery('v');
  mut((s) => { s.hour = { t: now(), alive: 0, over: 0, b0: { onMs: s.bat.on.ms, onDrop: s.bat.on.drop, offMs: s.bat.off.ms, offDrop: s.bat.off.drop } }; delete s.done.hour; log(s, 'hour'); });
  show();
};
ACT.hourskip = () => { mut((s) => { s.hour = null; s.done.hour = 'skip'; }); home(); };

// ------------------------------------------------------------------ saved data
VIEWS.data = () => {
  page('Your saved data', '<p class="lead">Counting…</p>');
  Promise.all([countApps(), space()]).then(([d]) => {
    mut((s) => { s.data = d; if (d.ok) s.done.data = 'ok'; });
    if (cur.screen !== 'data') return;
    page('Your saved data', rows(APPS.map(([slug, name]) => [name, dataWord(slug, d)]).concat([['Space', spaceWord()]])) + '<p class="note">Counts only. Nothing was changed.</p>', btn('next', 'Next', { first: 1 }), d.ok ? 'What LundenOS can see here' : 'This page can’t read saved data');
  });
};
async function space() {
  try { const e = await navigator.storage.estimate(); mut((s) => { s.space = { quota: e.quota || 0, used: e.usage || 0 }; }); } catch { /* unknown */ }
}
const size = (b) => (b >= 1e9 ? `${Math.round(b / 1e9)} GB` : b >= 1e6 ? `${Math.round(b / 1e6)} MB` : 'under 1 MB');
const spaceWord = () => (S.space?.quota ? `${size(S.space.used)} used of ${size(S.space.quota)}` : 'not known');
function dataWord(slug, d) {
  const n = d.apps[slug] || 0;
  if (!n) return '<span class="dim">none found</span>';
  const k = slug === 'example-quick-notes' ? ['notes', 'note', ''] : slug === 'drink-counter' ? ['nights', 'night', ' saved'] : null;
  if (k) return d[k[0]] === 'bad' ? `found, but can’t count ${k[0]}` : d[k[0]] === null ? `found, no ${k[0]} yet` : plural(d[k[0]], k[1]) + k[2];
  return `found, ${plural(n, 'item')}`;
}

// ------------------------------------------------------------------ graphics
VIEWS.gfx = () => {
  const g = S.gfx;
  if (!g || g.st === 'ready') return page('Graphics', '<p class="lead">Times one small drawing.</p><p class="note warn">The page may pause for a moment. If it closes, just open it again.</p>', btn('gfxgo', 'Start', { first: 1 }) + btn('skip', 'Skip', { v: 'gfx' }), 'About 5 seconds');
  const word = { done: 'Finished', stopped: 'The page stopped', failed: g.why || 'Didn’t work' }[g.st] || 'Running';
  page('Graphics', `<p class="verdict r${g.st === 'done' ? 1 : 2}">${word}</p>` + rows([['WebGL2', g.webgl === undefined ? 'unknown' : g.webgl ? 'yes' : 'no'], ['Background compile', g.parallel === undefined ? 'unknown' : g.parallel ? 'yes' : 'no'], ['Getting ready', g.compile ? `${g.compile} ms` : g.at === 'compile' ? 'stopped here' : 'not reached'], ['Drawing', g.fps ? `${g.fps} a second, worst wait ${g.worst} ms` : g.at === 'draw' ? 'stopped here' : 'not reached']]), btn('next', 'Next', { first: 1 }) + btn('gfxgo', 'Run again'));
};
ACT.gfxgo = async () => {
  page('Graphics', '<canvas id="gl" width="300" height="300" aria-label="Test drawing"></canvas><p class="note">Hold on…</p>', '', 'Testing');
  busyUntil = now() + 60e3;
  let first = true;
  await runGfx($('#gl'), (patch) => mut((s) => { s.gfx = first ? { ...patch } : { ...s.gfx, ...patch }; first = false; }));
  busyUntil = 0; lastTick = now();
  if (S.gfx.why !== 'Interrupted') finish('gfx');
  if (cur.screen === 'gfx') show();
};

// ------------------------------------------------------------------ link
VIEWS.link = () => {
  const k = S.link, r = k?.st === 'done' ? k.r : 0;
  if (r) return page('Open a link', `<p class="verdict r${r === 1 ? 1 : 2}">${['', 'Back returned, stayed on', 'Back returned, started over', 'Back didn’t return', 'It didn’t open'][r]}</p>${r < 3 ? '<p class="note">Saw an error instead of a page? Try again.</p>' : ''}`, btn('next', 'Next', { first: 1 }) + btn('linkgo', 'Try again'));
  if (k?.st === 'offline') return page('Open a link', '<p class="lead">No internet right now.</p><p class="note">This step needs it.</p>', btn('linkgo', 'Try again', { first: 1 }) + btn('home', 'Later'));
  if (k?.st === 'going' && k.opened) return question('Open a link', '<p class="lead">Did Back bring you here?</p>', btn('linkback', 'No', { v: '0', id: 'b-linkb0', first: 1 }) + btn('linkback', 'Yes', { v: '1', id: 'b-linkb1' }));
  if (k?.st === 'going') return question('Open a link', '<p class="lead">Did the other page open?</p>', btn('linkno', 'It didn’t open', { first: 1 }) + btn('linkyes', 'It opened'));
  page('Open a link', lines(['Open a plain white page. It’s bright.', 'Press Back once.', 'Stuck there? Close it and reopen LundenOS.']), btn('linkgo', 'Open it', { first: 1 }) + btn('skip', 'Skip', { v: 'link' }));
};
ACT.linkgo = async () => {
  if (navigator.onLine === false) { mut((s) => { s.link = { st: 'offline' }; }); return show(); }
  await Promise.race([mut((s) => { s.link = { st: 'going', t: now() }; }), new Promise((ok) => setTimeout(ok, 800))]);
  location.href = LINK_URL;
  setTimeout(() => { if (S.link?.st !== 'going') return; mut((s) => { s.link.asked = true; }); if (cur.screen === 'link' && !hiddenAt) show(); }, 7000);
};
ACT.linkno = () => { mut((s) => { s.link = { st: 'done', r: 4 }; s.done.link = 'ok'; }); show(); };
ACT.linkyes = () => { mut((s) => { if (s.link.over) { s.link = { st: 'done', r: 3 }; s.done.link = 'ok'; } else s.link.opened = true; }); show(); };
ACT.linkback = (v) => { mut((s) => { s.link = { st: 'done', r: v === '0' ? 3 : 1 }; s.done.link = 'ok'; }); show(); };

// ------------------------------------------------------------------ twist
const twist = createTwist({ app, page, question, btn, lines, rows, mut, get: () => S, show: () => show(), done: () => nextStep(), active: () => cur.screen === 'twist' && !bt.live });
VIEWS.twist = () => twist.open();
Object.assign(ACT, twist.actions);

// ------------------------------------------------------------------ results
function rate(drop, ms) { return ms < 15 * 60e3 ? 'too soon to say' : `${Math.round(drop / (ms / HOUR))}% an hour`; }
const hr = (b) => (b.ms < 15 * 60e3 ? '–' : `${Math.round(b.drop / (b.ms / HOUR))}%/hr`);
const per = (b, step) => (b.ms < 15 * 60e3 ? 31 : Math.min(30, Math.round(b.drop / (b.ms / HOUR) / step)));
function verdict() {
  // Leaving without closing it: does the page start over?
  const r = ['menu', 'sleep1', 'applist', 'music', 'text', 'call', 'sleep10', 'sleep60'].map((id) => S.trips[id]?.r).filter(Boolean);
  if (r.length < 2) return 'not enough yet';
  const o = r.filter((x) => x === 2).length;
  if (!o) return S.trips.exit?.r === 2 ? 'Only when closed' : `Not so far, in ${r.length} ways of leaving`;
  return o === r.length ? `Every time, ${o} of ${o} ways` : `${o} of ${r.length} ways of leaving`;
}
const cnt = (n) => (n === 'bad' ? 'unreadable' : n ?? 'no');
const BK = ['–', 'stays', 'Meta', 'unclear'];
const tw = (id) => ['–', 'stayed', 'over', 'stayed'][S.trips[id]?.r || 0];
VIEWS.results = () => {
  const n = S.n, b = S.back || {}, d = S.data, g = S.gfx, w = S.tw;
  page('Results', rows([
    ['Starts over', verdict()],
    ['Coming back', `${n.over} started over, ${n.alive + n.gap} stayed on`],
    ['Display off', `1 min ${tw('sleep1')}, 10 min ${tw('sleep10')}, 1 hr ${tw('sleep60')}`],
    ['Left for', `music ${tw('music')}, text ${tw('text')}, call ${tw('call')}`],
    ['Reopened', `apps ${tw('applist')}, menu ${tw('menu')}, restart ${tw('restart')}`],
    ['Back', b.A || b.B ? `no touch ${BK[b.A || 0]}, after swipe ${BK[b.B || 0]}${b.C ? `, late ${BK[b.C]}` : ''}` : 'not tested'],
    ['Your data', d ? `${cnt(d.notes)} notes, ${cnt(d.nights)} nights, ${APPS.filter(([s]) => d.apps[s]).length} of 6 apps` : 'not counted'],
    ['Twist', twist.summary()],
    ['Graphics', g ? (g.fps ? `ready in ${g.compile} ms, ${g.fps} a second` : g.st === 'stopped' ? 'the page stopped' : 'didn’t work') : 'not tested'],
    ['Battery', S.bat.on.ms + S.bat.off.ms < 15 * 60e3 ? 'too soon to say' : `${hr(S.bat.on)} in use, ${hr(S.bat.off)} away`],
    ...(LINK_URL ? [['Link', ['not tested', 'Back returned', 'Back returned', 'Back didn’t return', 'didn’t open'][S.link?.r || 0]]] : []),
  ]), btn('code', 'Show the code', { first: 1 }) + btn('log', 'Every trip'));
};
function values() {
  const n = S.n, b = S.back || {}, d = S.data, g = S.gfx || {}, q = S.space?.quota || 0;
  const o = { version: 2, alive: n.alive + n.gap, over: n.over, overKind: (S.kinds.fresh ? 1 : 0) + (S.kinds.same ? 2 : 0), backA: b.A, backB: b.B, backC: b.C, link: S.link?.st === 'done' ? S.link.r : 0,
    notes: d?.notes, nights: d?.nights, unread: d?.notes === 'bad' || d?.nights === 'bad', apps: d ? APPS.reduce((m, [s], i) => m | (d.apps[s] ? 1 << (5 - i) : 0), 0) : 0,
    space: !q ? 0 : q < 50e6 ? 1 : q < 1e9 ? 2 : 3, webgl: g.webgl, parallel: g.parallel, software: g.software,
    gfx: { done: 1, stopped: 2, failed: 3 }[g.st] || 0, compile: g.compile ? Math.min(15, 1 + Math.ceil(Math.log2(g.compile))) : 0, fps: g.fps ? Math.min(15, g.fps / 6) : 0,
    batOn: per(S.bat.on, 2), batOff: per(S.bat.off, 1), lost: S.lost ? 1 : 0, ...twist.code() };
  for (const id of TRIP_IDS) o[id] = S.trips[id]?.unsure ? 0 : S.trips[id]?.r || 0;
  return o;
}
VIEWS.code = () => {
  const g = encode(values()).split(' ');
  page('The code', `<ol class="code">${g.map((x) => `<li>${x}</li>`).join('')}</ol><p class="note">No letter O or I: those are zero and one.</p>`, btn('home', 'Done', { first: 1 }), 'Type or read these out, in order');
};

// ------------------------------------------------------------------ every trip, in words
const PER = 6;
VIEWS.log = () => {
  const list = S.log.filter((x) => WORD[x.k] || x.k === 'hide').reverse();
  const pages = Math.max(1, Math.ceil(list.length / PER)), p = Math.min(cur.p || 0, pages - 1);
  const text = (x) => (x.k === 'hide' ? 'Hidden' : x.k === 'alive' ? `Shown again, ${x.away === null ? 'time away not known' : x.away < 1000 ? 'at once' : `after ${ago(x.away)}${x.approx ? ' or so' : ''}`}` : `${WORD[x.k]}, ${away(x.away, x.approx)}${x.warn ? '*' : ''}`);
  page('Every trip', list.length ? `<ul class="log">${list.slice(p * PER, p * PER + PER).map((x) => `<li class="${x.k}"><time>${clock(x.t)}</time><span>${text(x)}</span></li>`).join('')}</ul>${list.some((x) => x.warn) ? '<p class="note">* closed without telling the page</p>' : ''}` : '<p class="lead">Nothing yet.</p>',
    (p < pages - 1 ? btn('older', 'Older', { first: 1 }) : '') + (p > 0 ? btn('newer', 'Newer', { first: p === pages - 1 }) : '') + (pages === 1 ? btn('home', 'Done', { first: 1 }) : ''), `Newest first, page ${p + 1} of ${pages}`);
};
ACT.older = () => swap('log', { p: (cur.p || 0) + 1 });
ACT.newer = () => swap('log', { p: Math.max(0, (cur.p || 0) - 1) });

// ------------------------------------------------------------------ start
async function start() {
  const wasBeat = await load();
  const nav = performance.getEntriesByType?.('navigation')?.[0]?.type || '';
  let same = null;
  try { same = sessionStorage.getItem('lundenos:check') === '1'; sessionStorage.setItem('lundenos:check', '1'); } catch { /* unknown */ }
  const p = S.last;
  mut((s) => {
    s.run++;
    if (p) {
      const at = p.st === 'v' ? Math.max(p.t, wasBeat) : p.t;
      const quiet = p.st === 'v', more = { warn: quiet, approx: quiet, same, nav };
      if (s.link?.st === 'going') {
        if (nav === 'back_forward') { s.link = { st: 'done', r: 2 }; s.done.link = 'ok'; more.link = true; }
        else s.link.over = s.link.asked = true;            // reopened, not by Back. Whether the page had opened, only he knows
      }
      if (s.bat.last && p.st === 'v') s.bat.last.st = at > now() - 60e3 ? 'v' : 'h';
      if (!more.link && same !== null) s.kinds[same ? 'same' : 'fresh']++;
      // No hide event and no beat to go by: he may have left long before, or just now.
      returned(s, 'over', quiet && !wasBeat && now() - at > 15e3 ? null : now() - at, more);
    }
    s.last = { t: now(), st: document.hidden ? 'h' : 'v', run: s.run };
    if (['open', 'compile', 'draw'].includes(s.gfx?.st)) { 
      // Left or hidden during the test is not a crash, and not a result.
      if (p?.st === 'v') { s.gfx = { ...s.gfx, at: s.gfx.st, st: 'stopped' }; s.done.gfx = 'ok'; } else s.gfx = { ...s.gfx, at: s.gfx.st, st: 'failed', why: 'You left during it' };
    }
  });
  if (document.hidden) hiddenAt = now();
  lastTick = shownAt = now();
  watch(); beat(); checkHour();
  space();
  cur = { screen: 'home', d: Number.isInteger(history.state?.d) ? history.state.d : 0 };
  if (S.trip?.id === 'exit' && S.bt) return btStart();
  swap(S.trip ? 'trip' : S.link?.st === 'going' ? 'link' : p && S.link?.st === 'done' && history.state?.screen === 'link' ? 'link' : 'home');
}
start();

try { if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('./sw.js').catch(() => {}); } catch { /* unavailable */ }
// The simulated wrist, sleep and code hooks exist only in the local studio.
if (LOCAL) import('./tools/sim.js').then((m) => m.install({ get: () => S, values, twist })).catch(() => {});
