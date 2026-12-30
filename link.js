// The line to the helper on his Mac. Everything LundenOS knows about Claude comes
// through here, and nothing of what was said is ever kept.
//
// Two keys, both made on these glasses and impossible to read out, by this page or any
// other: Home uses the weak one, which can only learn how many are waiting; the Claude
// screens use the full one. Every message is signed, numbered and used once.
// Not connected, or the Mac out of reach: Home hears nothing, and carries on.
import { get, trySet } from './data.js';

const QUICK = 1000, SLOW = 5 * 60000, HOLD = 25000;
export const isHost = (h) => /^[a-z0-9-]{1,63}\.[a-z0-9-]{1,63}\.ts\.net$/.test(h || '');
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))), utf8 = (s) => new TextEncoder().encode(s);
const EC = { name: 'ECDSA', namedCurve: 'P-256' };

const store = async (mode, f) => {
  const db = await new Promise((ok, no) => { const o = indexedDB.open('lundenos-claude', 1); o.onupgradeneeded = () => o.result.createObjectStore('k'); o.onsuccess = () => ok(o.result); o.onerror = () => no(o.error); });
  try { return await new Promise((ok, no) => { const t = db.transaction('k', mode), r = f(t.objectStore('k')); t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => no(t.error); }); } finally { db.close(); }
};

let me = null;                                 // { host, full: {id, priv}, weak: {id, priv} }
let off = 0, seq = 0, cut = false, seen = 0;   // his clock against the Mac's; the last number used; the key no longer counts; last heard from
// Only a note that there is a connection: so nothing at all is opened on glasses that have none.
export const ready = (get('claude:on') ? store('readonly', (s) => s.get('me')).then((v) => { me = v || null; seen = Number(get('claude:seen')) || 0; }, () => {}) : Promise.resolve());

class Lost extends Error {}
async function post(host, op, b, key, ms, signal) {
  const s = seq = Math.max(Date.now() + off, seq + 1), body = JSON.stringify(b);
  const g = key ? b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key.priv, utf8([host, s, op, body].join('\n')))) : '';
  const stop = new AbortController(), end = () => stop.abort(), t = setTimeout(end, ms); signal?.addEventListener('abort', end); if (signal?.aborted) end();
  try {
    const r = await fetch(`https://${host}/`, { method: 'POST', body: JSON.stringify({ k: key?.id, s, op, b: body, g }), signal: stop.signal, credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' });
    if (r.status === 404) return null;         // it says nothing to a key it doesn't know
    if (!r.ok) throw new Lost(); return await r.json();
  } catch { throw new Lost(); } finally { clearTimeout(t); signal?.removeEventListener('abort', end); }
}
// Answers: what the Mac said, or { cut } (key not known any more). Throws when it can't be reached.
export async function send(op, b = {}, o = {}) {
  await ready; if (!me) return { cut: true };
  const key = o.weak ? me.weak : me.full, ms = (b.wait || 0) + (o.ms || 9000); let a = await post(me.host, op, b, key, ms, o.signal);
  if (a?.err === 'clock') { off = a.now - Date.now(); seq = 0; a = await post(me.host, op, b, key, ms, o.signal); }
  if (!a && !o.signal?.aborted) a = await post(me.host, op, b, key, ms, o.signal);      // once more, before believing it
  cut = !a; if (!a) return { cut: true };
  if (Date.now() - seen > 60000) trySet('claude:seen', String(Date.now())); seen = Date.now(); misses = 0;
  if (a.off) { count = NONE; } return a;
}
export const lastSeen = () => seen, connected = () => !!me, HOLD_MS = HOLD;

// Is there a Mac at this address that answers as the helper does (that is: not at all)?
export async function there(host) { try { return await post(host, 'hello', {}, null, 8000) === null; } catch { return false; } }
export async function pair(host, code) {
  const make = async () => { const p = await crypto.subtle.generateKey(EC, false, ['sign', 'verify']), pub = b64(await crypto.subtle.exportKey('spki', p.publicKey)); return { pub, priv: p.privateKey, id: [...new Uint8Array(await crypto.subtle.digest('SHA-256', utf8(pub)))].slice(0, 8).map((x) => x.toString(16).padStart(2, '0')).join('') }; };
  const [full, weak] = [await make(), await make()], next = { host, full: { id: full.id, priv: full.priv }, weak: { id: weak.id, priv: weak.priv } };
  await store('readwrite', (s) => s.put(next, 'next'));    // if it can't be kept, better to know before the code is used up
  const a = await post(host, 'pair', { code, pub: full.pub, weak: weak.pub }, full, 9000); if (!a?.ok) return false;
  off = a.now - Date.now(); if (Math.abs(off) < 2000) off = 0;
  await store('readwrite', (s) => { s.delete('next'); return s.put(next, 'me'); });
  me = await store('readonly', (s) => s.get('me')); cut = false; misses = 0; trySet('claude:on', '1'); navigator.storage?.persist?.().catch(() => {}); return true;
}

// ---- for Home and the dim clock: how many are waiting, and does one need him
const NONE = Object.freeze({ n: 0, need: false });
let count = NONE, last = '', misses = 0, notBefore = 0, version = '';
export const waiting = () => count;
function take(a) {
  const was = count; version = a.v || version; if (a.same) return false;
  count = a.n ? { n: a.n, need: !!a.need, fresh: a.t !== last && (a.n > was.n || (a.need && !was.need)) } : NONE; if (a.t) last = a.t; return true;
}
function miss() { misses++; notBefore = Date.now() + (misses < 2 ? 4000 : SLOW); if (misses >= 2) { count = NONE; version = ''; } }
// His calendar's link (tools/calendar): the Mac holds it until these glasses have it, then forgets it.
export const isCalendar = (u) => /^https:\/\/script\.google\.com\/(?:a\/macros\/[\w.-]+|macros)\/s\/[\w-]{20,}\/exec$/.test(u || '');
let fetching = false;
async function collect(a) {
  if (!a?.cal || fetching) return; fetching = true;
  try { const c = await send('cal'); if (!isCalendar(c.url)) return; if (get('cal:url') !== c.url && !trySet('cal:url', c.url)) return; await send('cal', { got: c.v }); dispatchEvent(new Event('los-calendar')); } catch { /* the next look tries again */ } finally { fetching = false; }
}
// One look, no waiting: at rest, on the clock's own tick. True if it changed.
export async function peek() {
  if (!get('claude:on')) return false; await ready; if (!me || cut || Date.now() < notBefore) return false;
  const was = count; try { const a = await send('home', { v: version }, { weak: true }); if (a.cut || a.off) { count = NONE; version = ''; if (a.off) notBefore = Date.now() + SLOW; return was !== count; } collect(a); return take(a); } catch { miss(); return was !== count; }
}
// While Home is in front: hears of a change as it happens. win: Home's own timers, which stop with it.
export function watch(win, changed) {
  let stop = null, dead = false, turn = 0;
  async function go() {
    if (dead || !get('claude:on')) return; await ready; if (dead || !me || cut || stop) return;
    const left = notBefore - Date.now(); if (left > 0) { clear(); turn = win.setTimeout(go, left + 50); return; }
    const mine = stop = new AbortController(), was = count; let next = QUICK / 4;
    try {
      const a = await send('home', { v: version, wait: HOLD }, { weak: true, signal: mine.signal });
      if (a.cut) { count = NONE; next = 0; } else if (a.off) { version = ''; notBefore = Date.now() + SLOW; } else { collect(a); take(a); }
    } catch { if (mine.signal.aborted) return; miss(); } finally { if (stop === mine) stop = null; }
    if (dead || mine.signal.aborted) return;
    if (count !== was) changed(count, was);
    if (next) { clear(); turn = win.setTimeout(go, next); }
  }
  const clear = () => { if (turn) win.clearTimeout(turn); turn = 0; };
  return { go, hush() { clear(); stop?.abort(); stop = null; }, end() { dead = true; this.hush(); } };
}
// He opened Claude: the Mac is asked at once, whatever happened before.
// What is waiting may be read in a moment, so Home asks anew when he is back.
export function afresh() { misses = 0; notBefore = 0; cut = false; count = NONE; version = ''; }
