// This page's own record. Two copies, both under this app's name only:
//  1. localStorage "lundenos:check": written at once on every event.
//  2. IndexedDB "lundenos:check": the same record with strict durability,
//     because localStorage reaches disk a little later. The newer one wins at
//     start, and the difference is itself a result ("lost").
// The regular "still here" beat goes only to IndexedDB, so it never adds to
// the localStorage writes this address shares with the other apps.
// Nothing here writes, moves or deletes any key without the lundenos: prefix.

const KEY = 'lundenos:check';
const DB = 'lundenos:check';
export const LOG_KEEP = 150;

export let S = null;           // the record; always read it through this binding
export const flags = { ls: true, idb: false };

function fresh() {
  return { v: 1, seq: 0, run: 0, first: Date.now(), last: null, log: [], n: { alive: 0, over: 0, gap: 0, cover: 0 }, kinds: { fresh: 0, same: 0 },
    trip: null, trips: {}, done: {}, hour: null, bt: null, link: null, gfx: null, tw: null, data: null, space: null,
    bat: { last: null, on: { ms: 0, drop: 0 }, off: { ms: 0, drop: 0 } }, lost: 0 };
}
const parse = (raw) => { try { const o = JSON.parse(raw); return o && o.v === 1 && Number.isFinite(o.seq) ? o : null; } catch { return null; } };
function readLS() { try { return parse(localStorage.getItem(KEY)); } catch { return null; } }

let db = null;
function openDb() {
  return new Promise((ok) => {
    try {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => { db = r.result; flags.idb = true; ok(db); };
      r.onerror = () => ok(null);
    } catch { ok(null); }
  });
}
function idbGet(k) {
  return new Promise((ok) => {
    try { const r = db.transaction('kv').objectStore('kv').get(k); r.onsuccess = () => ok(r.result); r.onerror = () => ok(undefined); } catch { ok(undefined); }
  });
}
function idbPut(k, v, durability) {
  return new Promise((ok) => {
    try {
      const tx = db.transaction('kv', 'readwrite', { durability });
      tx.objectStore('kv').put(v, k);
      tx.oncomplete = () => ok(true); tx.onerror = tx.onabort = () => ok(false);
    } catch { ok(false); }
  });
}
const within = (p, ms) => Promise.race([p, new Promise((ok) => setTimeout(ok, ms))]);

export async function load() {
  const a = readLS();
  let b = null, beat = 0;
  const got = await within(openDb().then(async (d) => d && [await idbGet('state'), await idbGet('beat')]), 1200);
  if (got) { b = parse(got[0]); beat = Number(got[1]) || 0; }
  S = a && (!b || a.seq >= b.seq) ? a : b || fresh();
  if (b && (!a || a.seq < b.seq)) S.lost = (S.lost || 0) + 1;
  return beat;
}

let writing = null, again = false;
function mirror() {
  if (!db) return Promise.resolve(false);
  if (writing) { again = true; return writing; }
  writing = (async () => {
    let ok;
    do { again = false; ok = await idbPut('state', JSON.stringify(S), 'strict'); } while (again);
    writing = null;
    return ok;
  })();
  return writing;
}

// Every change goes through here. If another open copy of this page saved
// something newer, that is picked up first instead of being overwritten.
export function mut(fn) {
  const cur = readLS();
  if (cur && cur.seq > S.seq) S = cur;
  fn(S);
  S.seq++;
  if (S.log.length > LOG_KEEP) S.log.splice(0, S.log.length - LOG_KEEP);
  try { localStorage.setItem(KEY, JSON.stringify(S)); flags.ls = true; } catch { flags.ls = false; }
  return mirror();
}
export const beat = () => { if (db) idbPut('beat', Date.now(), 'relaxed'); };

// ---------------------------------------------------------------- his other apps: READ ONLY, counts only
export const APPS = [
  ['example-quick-notes', 'Notes'], ['calculator', 'Calculator'], ['live-translate', 'Translate'],
  ['drink-counter', 'Drinks'], ['pixel-gallery', 'Gallery'], ['laser-shooter', 'Laser'],
];
export async function countApps() {
  const out = { t: Date.now(), ok: true, apps: {}, notes: null, nights: null, offline: null };
  try {
    const keys = [];
    for (let i = 0; i < localStorage.length; i++) keys.push(localStorage.key(i));
    for (const [slug] of APPS) out.apps[slug] = keys.filter((k) => k && k.startsWith(`${slug}:`)).length;
    // A number, null when that key isn't there, or 'bad' when it can't be read.
    const size = (k, list) => { const raw = localStorage.getItem(k); if (raw === null) return null; try { const v = list(JSON.parse(raw)); return Array.isArray(v) ? v.length : 'bad'; } catch { return 'bad'; } };
    out.notes = size('example-quick-notes:notes', (v) => v);                                 // a plain list
    out.nights = size('drink-counter:nights', (v) => (v.v === 1 ? v.nights.filter((n) => n && Number.isFinite(n.start)) : null)); // {v:1, nights:[…]}
  } catch { out.ok = false; }
  try {
    const names = await caches.keys();       // names only; no other app's cache is opened
    out.offline = APPS.filter(([slug]) => names.some((n) => n.startsWith(`${slug}-`))).length;
  } catch { /* unknown */ }
  return out;
}
