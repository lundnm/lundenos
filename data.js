// Everything LundenOS saves. All names start with "lundenos:".
//
// Two copies: localStorage (at once, and what the apps read) and IndexedDB with
// strict durability, because after a sudden stop localStorage can lose its last
// moments. Each write takes the next number, so at start we can tell which copy
// is ahead and put back anything localStorage lost.
const P = 'lundenos:';
const COUNT = `${P}n`;
const NOT_OURS = new Set([COUNT, `${P}check`]);   // "check" is the old glasses check's own record: left alone
let db = null, opened = false, answered = false;
let queue = new Map();
const before = new Map();                      // while the second copy hasn't answered: what each name held before we first wrote it
const aside = new Map();                       // values only the second copy could take, because localStorage was full
let onBack = () => {}, merges = {};
export const facts = { putBack: 0, seen: 0, mirror: false };

const ls = localStorage;
const number = () => { try { return Number(ls.getItem(COUNT)) || 0; } catch { return 0; } };

export function get(k) { try { return aside.has(k) ? aside.get(k) : ls.getItem(P + k); } catch { return null; } }
export function getJson(k) { try { return JSON.parse(get(k)); } catch { return null; } }
// Throws when the browser refuses, as localStorage does: the caller says "Not saved".
export function put(k, v) {
  if (!answered && !before.has(k)) before.set(k, get(k));
  v === null ? ls.removeItem(P + k) : ls.setItem(P + k, v);
  aside.delete(k);
  note(k, v);
}
// For words he would otherwise lose: if localStorage is full, the second copy keeps them.
export function hold(k, v) { if (trySet(k, v)) return; aside.set(k, v); note(k, v, true); }
export function trySet(k, v) { try { put(k, v); return true; } catch { return false; } }

function note(k, v, only = false) {
  const n = number() + 1;
  try { ls.setItem(COUNT, String(n)); } catch { /* the second copy still gets it */ }
  queue.set(k, only ? { v, n, only } : { v, n });
  flush();
}

let writing = false;
function flush() {
  if (!db || writing || !queue.size) return;
  const batch = queue; queue = new Map(); writing = true;
  const done = () => { writing = false; flush(); };
  try {
    const tx = db.transaction('kv', 'readwrite', { durability: 'strict' });
    for (const [k, row] of batch) tx.objectStore('kv').put(row, k);
    tx.oncomplete = tx.onabort = done;
  } catch { db = null; writing = false; }
}
// "Still here at", for telling how long he was away. Second copy only.
export function seen() { try { db?.transaction('kv', 'readwrite', { durability: 'relaxed' }).objectStore('kv').put(Date.now(), '~seen'); } catch { /* optional */ } }

const open = () => new Promise((ok) => {
  try {
    const r = indexedDB.open(`${P}data`, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); db = null; }; ok(r.result); };
    r.onerror = r.onblocked = () => ok(null);
  } catch { ok(null); }
});
const all = (d) => new Promise((ok) => {
  const rows = new Map();
  try {
    const c = d.transaction('kv').objectStore('kv').openCursor();
    c.onsuccess = () => { const x = c.result; if (!x) return ok(rows); rows.set(x.key, x.value); x.continue(); };
    c.onerror = () => ok(rows);
  } catch { ok(rows); }
});

async function compare(mine) {
  const d = await open();
  if (!d) { answered = true; before.clear(); return; }
  const rows = await all(d);
  facts.seen = Number(rows.get('~seen')) || 0; rows.delete('~seen');
  let top = mine;
  const late = [];
  for (const [k, r] of rows) {
    if (!r) continue;
    if (r.only && !before.has(k)) { aside.set(k, r.v); if (opened) onBack(k); continue; }
    if (!(r.n > mine)) continue;
    top = Math.max(top, r.n);
    if (get(k) === r.v) continue;
    if (before.has(k)) { late.push([k, r.v]); continue; }        // written since: join the two below
    // The second copy is ahead: put back what localStorage lost.
    try { r.v === null ? ls.removeItem(P + k) : ls.setItem(P + k, r.v); } catch { aside.set(k, r.v); }
    facts.putBack++;
    if (opened) onBack(k);
  }
  try { if (top > number()) ls.setItem(COUNT, String(top)); } catch { /* full: the next write counts on */ }
  answered = true;
  for (const [k, theirs] of late) {
    const joined = merges[k]?.(before.get(k), theirs, get(k));
    if (joined === undefined) continue;        // no way to join: what he did last stands
    facts.putBack++;
    if (trySet(k, joined)) onBack(k);
  }
  before.clear();
  // And the other way: anything the second copy missed.
  for (let i = 0; i < ls.length; i++) {
    const full = ls.key(i);
    if (!full?.startsWith(P) || NOT_OURS.has(full)) continue;
    const k = full.slice(P.length), v = ls.getItem(full);
    if (!aside.has(k) && rows.get(k)?.v !== v && !queue.has(k)) queue.set(k, { v, n: number() });
  }
  db = d; facts.mirror = true;
  flush();
}

// Ready when the copies agree, or after a short wait: a slow disk must not hold him up.
export async function load(whenPutBack, joiners) {
  onBack = whenPutBack; merges = joiners;
  const work = compare(number()).catch(() => {});
  await Promise.race([work, new Promise((ok) => setTimeout(ok, 700))]);
  opened = true;
}

// ---- what an app inside sees as localStorage.
// "example-quick-notes:notes" is kept as "lundenos:notes:notes". The time and
// weather names are the same for every app, so there is one reading.
const SHARED = ['status-weather', 'status-demo', 'status-clock'];
// o.keep: names whose value must not be lost even when the browser refuses it: the second copy
// takes it, and the app still hears the refusal, so it says so.  o.answer: { name: () => text } to
// tell the app something without saving anything.  o.join: { name: join } for an app that keeps
// its own copy in memory: a save is joined to whatever another copy saved since this one last
// read or wrote that name, so an old copy can't overwrite it.
export function storageFor(id, slug, o = {}) {
  const held = new Map();                      // what this app has in memory, as far as we can tell: last read or written
  const inside = (key) => {
    const k = String(key);
    if (!k.startsWith(`${slug}:`)) return id ? `${id}:~${k}` : k;
    const rest = k.slice(slug.length + 1);
    return SHARED.includes(rest) || !id ? rest : `${id}:${rest}`;
  };
  const outside = (full) => {                  // the app's name for one of our keys, or null
    if (!full?.startsWith(P)) return null;
    const k = full.slice(P.length);
    if (SHARED.includes(k)) return `${slug}:${k}`;
    if (!id || !k.startsWith(`${id}:`)) return null;
    const rest = k.slice(id.length + 1);
    return rest.startsWith('~') ? rest.slice(1) : `${slug}:${rest}`;
  };
  const names = () => { const out = []; for (let i = 0; i < ls.length; i++) { const k = outside(ls.key(i)); if (k) out.push(k); } return out; };
  return {
    outside,
    api: {
      getItem: (k) => { const own = o.answer?.[String(k).slice(slug.length + 1)]; if (own) return own(); const n = inside(k), v = get(n); if (o.join?.[n]) held.set(n, v); return v; },
      setItem(k, v) {
        const n = inside(k), join = o.join?.[n]; let text = String(v);
        if (join) {
          const now = get(n), was = held.get(n) ?? null;
          held.set(n, text);                   // not the joined text: the app doesn't have the rest in memory yet
          if (now !== null && now !== was) text = join(was, now, text) ?? text;
        }
        try { put(n, text); } catch (e) { if (o.keep?.includes(n)) hold(n, text); throw e; }
      },
      removeItem: (k) => { if (get(inside(k)) !== null) put(inside(k), null); },
      key: (i) => names()[i] ?? null,
      get length() { return names().length; },
      clear() { for (const k of names()) put(inside(k), null); },
    },
  };
}
