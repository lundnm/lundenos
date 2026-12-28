// The games he follows today, and how they stand. Home's line and the Scores app both read from here.
//
// One record a game (scores:g:<league>:<id>), so two open copies never overwrite each other's choices.
// The scores come from ESPN's public feed, which is not an official service and may change or stop: every
// field is checked, and whatever doesn't look right counts as no answer. Nothing about him is sent.
// Nothing is asked unless a game he follows is on, and Home or Scores is in front and awake.
import { get, getJson, hold, keys, retry, trySet } from './data.js';

export const G = 'scores:g:', DAY = 864e5, MIN = 60000;
const LIVE = 30000, OLD = 3 * MIN, STAYS = 15 * MIN;       // asked again while live; too old for the line; a final stays
export const LEAGUES = {                       // the sport's name, short and whole, and the seconds in one period
  'football/nfl': { s: 'Football', len: 900 }, 'football/college-football': { s: 'Football', len: 900 },
  'basketball/nba': { s: 'Basketball', len: 720 }, 'basketball/wnba': { s: 'Basketball', len: 600 },
  'basketball/mens-college-basketball': { s: 'Men\u2019s', n: 'Men\u2019s basketball', len: 1200 }, 'basketball/womens-college-basketball': { s: 'Women\u2019s', n: 'Women\u2019s basketball', len: 600 },
  'baseball/mlb': { s: 'Baseball' }, 'hockey/nhl': { s: 'Hockey', len: 1200 }, 'soccer/usa.1': { s: 'Soccer', len: 2700 },
};

// ------------------------------------------------------------------ the clock, and where answers come from
// For tests only: `scores-now` sets the time Scores believes it is, `scores-from` a folder at this same address that
// holds recorded answers. Neither can send him anywhere else.
const REAL = 'https://site.api.espn.com/apis/site/v2/sports/';
let shift = 0; { const t = Date.parse(get('scores-now') || ''); if (t) shift = t - Date.now(); }
export const now = () => Date.now() + shift;
export const setNow = (t) => { shift = t - Date.now(); };
const from = () => { const p = get('scores-from'); return p && /^\/(?!\/)[\w./-]*\/$/.test(p) ? location.origin + p : REAL; };
export const asked = [];                       // the last addresses asked, for tests
export async function ask(path, ms = 8000, raw = false) {
  asked.push(path); if (asked.length > 200) asked.shift();
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), ms);
  try {
    let r; try { r = await fetch(from() + path, { signal: stop.signal, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' }); } catch { throw Object.assign(new Error('no answer'), { line: navigator.onLine === false }); }   // a page can't tell a refusal from silence: only without any connection is it the line's fault
    if (!r.ok) throw new Error(`answer ${r.status}`);
    return raw ? await r.text() : await r.json();
  } finally { clearTimeout(t); }
}

// ------------------------------------------------------------------ days: his run from 4 am to 4 am
const p2 = (n) => String(n).padStart(2, '0');
export const day = (t = now()) => { const d = new Date(t - 4 * 36e5); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
export const hour = (t) => { const d = new Date(t); return `${d.getHours() % 12 || 12}:${p2(d.getMinutes())} ${d.getHours() < 12 ? 'AM' : 'PM'}`; };
export const date = (t) => new Date(t).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

// ------------------------------------------------------------------ one game's answer -> how it stands, or null at any doubt
// { st: pre, in, post, off;  t: what to say;  a, h: points;  ball: a team's id;  part: [periods done, of, share of this one] }
const nth = (n) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : { 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th'}`;
const whole = (v) => (typeof v === 'number' || (typeof v === 'string' && /^\d{1,3}$/.test(v)) ? Number(v) : NaN);
const points = (v) => { const n = whole(v && typeof v === 'object' ? v.value : v); return Number.isInteger(n) && n >= 0 && n < 400 ? n : null; };
const plain = (s, n = 18) => (typeof s === 'string' ? s.replace(/[^\w :.'+/-]/g, '').trim().slice(0, n) : '');
export function said(l, s, of, type2) {        // the source's status -> { st, t }
  const k = s?.type, name = String(k?.name || ''), state = k?.state, per = Number.isInteger(s?.period) ? s.period : 0, sport = l.split('/')[0];
  if (!['pre', 'in', 'post'].includes(state)) return null;
  for (const [re, t] of [[/POSTPONED/, 'Postponed'], [/CANCEL/, 'Canceled'], [/SUSPENDED/, 'Suspended'], [/ABANDONED/, 'Abandoned'], [/FORFEIT/, 'Forfeit']]) if (re.test(name)) return { st: 'off', t };
  const extra = per - of, ot = sport === 'soccer' ? 'Extra time' : extra > 1 ? `${extra}OT` : 'OT', short = plain(k.shortDetail);
  if (state === 'post') {
    if (!k.completed) return { st: 'off', t: plain(k.description) || 'Not finished' };
    if (/PEN/.test(name) || /pen/i.test(short)) return { st: 'post', t: 'Final, penalties' };
    if (/AET/.test(name) || /AET/.test(short)) return { st: 'post', t: 'Final, extra time' };
    const m = /^(?:Final|F)\/(\d*(?:OT|SO)|\d+)$/.exec(short); return { st: 'post', t: m ? `Final, ${m[1] === 'SO' ? 'shootout' : /^\d+$/.test(m[1]) ? `${m[1]} innings` : m[1]}` : 'Final' };
  }
  if (state === 'pre') return { st: 'pre', t: /DELAY/.test(name) ? 'Delayed' : '' };
  const inning = /^(Top|Bot|Bottom|Mid|Middle|End)(?: of)?(?: the)? (\d{1,2})(?:st|nd|rd|th)?$/i.exec(short), at = inning ? `${{ bottom: 'Bot', middle: 'Mid' }[inning[1].toLowerCase()] || inning[1]} ${nth(+inning[2])}` : '';
  const where = sport === 'baseball' ? at || (per ? nth(per) : '') : sport === 'soccer' ? '' : extra > 0 ? ot : per ? nth(per) : '';
  if (/DELAY/.test(name)) return { st: 'in', t: where ? `Delayed, ${where}` : 'Delayed' };
  if (/HALFTIME/.test(name)) return { st: 'in', t: 'Halftime' };
  if (/SHOOTOUT/.test(name) || (sport === 'hockey' && type2 && extra > 1)) return { st: 'in', t: sport === 'soccer' ? 'Penalties' : 'Shootout' };
  if (sport === 'baseball') return where ? { st: 'in', t: where } : { st: 'in', t: 'Live' };
  const c = String(s.displayClock ?? '');
  if (sport === 'soccer') return { st: 'in', t: /^\d{1,3}'(\+\d{1,2}'?)?$/.test(c) ? c : 'Live' };
  if (!where) return { st: 'in', t: 'Live' };
  if (/END_PERIOD/.test(name) || /^End/.test(short) || /^0?:?0?0(\.0|:00)?$/.test(c)) return { st: 'in', t: `End ${where}` };
  const secs = /^(\d{1,2})(?:\.\d)?$/.exec(c), clock = /^\d{1,2}:\d\d$/.test(c) ? c : secs ? `0:${p2(secs[1])}` : '';
  return { st: 'in', t: clock ? `${where} ${clock}` : where };
}
export function read(j, g) {
  const c = j?.competitions?.[0], s = c?.status || j?.status, two = c?.competitors;
  if (String(j?.id) !== g.id || !Array.isArray(two) || two.length !== 2) return null;
  const of = Number(c.format?.regulation?.periods) || { baseball: 9, soccer: 2, hockey: 3 }[g.l.split('/')[0]] || (g.l === 'basketball/mens-college-basketball' ? 2 : 4);
  const w = said(g.l, s, of, j.season?.type === 2); if (!w) return null;
  const side = (id) => two.find((x) => String(x?.team?.id ?? x?.id) === id), a = side(g.a[0]), h = side(g.h[0]); if (!a || !h) return null;
  const out = { ...w, a: points(a.score), h: points(h.score) };
  if (w.st === 'in' || w.st === 'post') { if (out.a === null || out.h === null) return null; } else if (w.st === 'pre' || /^(Postponed|Canceled)$/.test(w.t) || !(out.a || out.h)) out.a = out.h = null;   // never played: 0 to 0 would be a made-up score
  const ball = String(c.situation?.possession ?? ''); if (w.st === 'in' && [g.a[0], g.h[0]].includes(ball)) out.ball = ball;
  if (w.st === 'in' && Number.isInteger(s.period) && s.period > 0) {
    const len = LEAGUES[g.l].len, sec = Number(s.clock), base = g.l === 'soccer/usa.1';
    const share = /^(End|Halftime)/.test(w.t) ? 1 : g.l === 'baseball/mlb' ? { Top: 0.25, Mid: 0.5, Bot: 0.75 }[w.t.slice(0, 3)] ?? 0.5 : !Number.isFinite(sec) ? 0.5 : base ? (sec - (s.period - 1) * len) / len : 1 - sec / len;
    out.part = [s.period - 1, of, Math.max(0, Math.min(1, share))];
  }
  if (w.st === 'pre') { const t = Date.parse(c.date || j.date); if (t && c.timeValid !== false) out.at0 = t; }
  return out;
}

// ------------------------------------------------------------------ the games he follows
// { l, id, d: the day he chose it, at: it starts, tv: is that time known, me: his team, a, h: [id, name, letters],
//   s: how it stood, with `at`: when we last knew, end: when it ended (0: before he chose it) }
const name = (g) => `${G}${g.l}:${g.id}`;
const ok = (g) => !!g && typeof g === 'object' && g.l in LEAGUES && /^\d{1,12}$/.test(g.id) && Number.isFinite(g.at) && [g.a, g.h].every((x) => Array.isArray(x) && x.length === 3 && x.every((y) => typeof y === 'string'));
const same = (x) => { const r = getJson(x); return ok(r) ? { ...r, k: `${r.l}:${r.id}` } : null; };
const on = (g) => g.s?.st === 'in';
export function games() {
  const t = now(), d = day(t), out = [];
  for (const k of keys(G)) {
    const g = same(k); if (!g) { trySet(k, null); continue; }
    // Yesterday's go at 4 am. One still being played stays until it ends, and then its 15 minutes.
    const late = on(g) ? t - (g.s.at || 0) < 14 * 36e5 : g.end ? t - g.end < STAYS : (!g.s || g.s.st === 'pre') && g.at < t && t - g.at < 6 * 36e5;
    if (g.d !== d && !late) { trySet(k, null); continue; }
    out.push(g);
  }
  return out.sort((x, y) => x.at - y.at || (x.id < y.id ? -1 : 1));
}
export const follows = (g) => !!same(name(g));
export function track(g, s = null) {           // true if the glasses could keep it
  const { k, ...r } = g, rec = { ...r, d: day(), ...(s ? { s: { ...s, at: s.at || now() } } : {}) }; if (s?.st === 'post') rec.end = 0;
  if (follows(g)) return true; hold(name(g), JSON.stringify(rec)); return follows(g);
}
export const drop = (g) => trySet(name(g), null);
export const again = () => retry(G);
const change = (g, more) => { const r = getJson(name(g)); if (!ok(r)) return; trySet(name(g), JSON.stringify({ ...r, ...more })); };   // he may have stopped it meanwhile: then it stays stopped

// ------------------------------------------------------------------ asking how they stand
const tried = new Map(), odd = new Map();      // when each was last asked; a final that turned live again, seen once
let bad = null, since = 0;                     // why the last try failed; what the line shows must be newer than this
export const trouble = () => bad;
// When was the last thing written down in this game? Only for one whose end we didn't see.
async function endOf(g) {
  try { const t = await ask(`${g.l}/summary?event=${g.id}`, 8000, true); let top = 0; for (const m of t.matchAll(/"wallclock":"([^"]{10,40})"/g)) { const x = Date.parse(m[1]); if (x > top) top = x; } if (top && top <= now() + MIN && top > g.at) return top; } catch { /* then it counts from now */ }
  return now();
}
export async function look(g) {                // asks about one game; true if anything he'd see has changed
  const t = now(); tried.set(g.k, t); let s;
  try { s = read(await ask(`${g.l}/scoreboard/${g.id}`), g); if (!s) throw new Error('unread'); bad = null; } catch (e) { bad = e.line ? 'line' : 'feed'; return false; }
  const was = same(name(g)); if (!was) return false;
  if (was.s?.st === 'post' && s.st !== 'post' && !odd.get(g.k)) { odd.set(g.k, 1); return false; }   // an old answer from one of their servers, unless it says so twice
  odd.delete(g.k); s.at = now(); const more = { s }, w = was.s; if (s.at0) { more.at = s.at0; more.tv = 1; } delete s.at0;
  if (s.st === 'post' && was.end === undefined) more.end = w?.st === 'in' && s.at - w.at < OLD ? s.at : await endOf(g);
  const fresh = !w || w.st !== s.st || w.t !== s.t || w.a !== s.a || w.h !== s.h || w.ball !== s.ball || more.end !== undefined || (more.at && more.at !== was.at);
  if (fresh || s.at - w.at > 25000) change(g, more);
  return !!fresh;
}
const next = (g, t) => {                       // when to ask about it again, or Infinity: never
  const st = g.s?.st, last = tried.get(g.k) ?? -Infinity;
  if (st === 'post') return Infinity; if (st === 'off') return g.s.t === 'Suspended' ? last + 5 * MIN : Infinity;
  if (st === 'in') return Math.max(last, Math.min(g.s.at, t)) + LIVE;
  return g.tv ? Math.max(g.at, last + MIN) : last + 10 * MIN;
};
// While Home or Scores is in front and awake. win: its own timers, which stop with it.
export function watch(win, changed) {
  let timer = 0, awake = false, busy = false;
  async function step() {
    win.clearTimeout(timer); timer = 0; if (!awake || busy) return; busy = true;
    const t = now(), due = games().filter((g) => next(g, t) <= t); let news = false;
    if (due.length) { const got = await Promise.all(due.map(look)); news = got.some(Boolean); }
    busy = false; if (!awake) return; changed(news);
    const t2 = now(), all = games(), times = all.flatMap((g) => [next(g, t2), on(g) ? g.s.at + OLD : 0, g.end ? g.end + STAYS : 0]).filter((x) => x > t2 && x < Infinity);
    if (all.some((g) => next(g, t2) <= t2)) times.push(t2 + 5000);
    if (times.length) timer = win.setTimeout(step, Math.min(Math.max(250, Math.min(...times) - t2 + 30), 2 ** 30));
  }
  return { go() { awake = true; since = now() - MIN; for (const g of games()) if (on(g) && g.s.at < since) tried.delete(g.k); step(); }, again: step, hush() { awake = false; win.clearTimeout(timer); timer = 0; } };
}

// ------------------------------------------------------------------ the line under the ring
export const fresh = (g) => on(g) && now() - g.s.at < OLD && g.s.at >= since;
export const his = (g) => (g.me === g.h[0] ? ['h', 'a'] : ['a', 'h']);   // his team first
export function turns() {
  const t = now();
  return games().filter((g) => fresh(g) || (g.s?.st === 'post' && g.end && t - g.end < STAYS)).map((g) => {
    const [x, y] = his(g), w = g.l === 'basketball/womens-college-basketball' ? ' women' : '';
    return { k: g.k, names: [g[x][1] + w, g[y][1]], letters: [g[x][2] + w, g[y][2]], n: [g.s[x], g.s[y]], t: g.s.st === 'post' ? 'Final' : g.s.t };
  });
}
