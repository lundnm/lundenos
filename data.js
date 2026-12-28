// Everything LundenOS saves. All names start with "lundenos:".
//
// Two copies: localStorage (at once, and what the apps read) and IndexedDB with
// strict durability, because after a sudden stop localStorage can lose its last
// moments. Each write takes the next number, so at start we can tell which copy
// is ahead and put back anything localStorage lost.
const P = 'lundenos:';
const COUNT = `${P}n`;
const GONE = `${P}~gone`, HELD = '~held:';
const NOT_OURS = new Set([COUNT, GONE, `${P}check`]);   // "check" is the old glasses check's own record: left alone
let db = null, opened = false, answered = false;
let queue = new Map();
const before = new Map();                      // while the second copy hasn't answered: what each name held before we first wrote it
// Words localStorage refused because it was full. Each refusal is kept by itself, under an id of its own and never
// under the name it was for: { id, v, base: what that name held then }. The second copy has them too.
// One rule: refused words go only when they are stored, or when someone who had them in hand replaced or
// deleted them; then their id is on the gone list. Whatever else happens to that name, they are joined to it
// when it is read, or saved beside it.
const parts = new Map();                       // name -> its refusals, oldest first
const dead = new Set();
const others = (() => { try { return new BroadcastChannel(`${P}held`); } catch { return null; } })();
const tell = (m) => { try { others?.postMessage(m); } catch { /* the gone list says it too */ } };
let onBack = () => {}, merges = {};
export const facts = { putBack: 0, seen: 0, mirror: false };

const ls = localStorage;
const number = () => { try { return Number(ls.getItem(COUNT)) || 0; } catch { return 0; } };

const joiner = (k) => merges[k] || merges[k.replace(/[^:]+$/, '*')];
function held(k) {
  const l = parts.get(k); if (!l) return [];
  const gone = ls.getItem(GONE) || '', live = l.filter((p) => !dead.has(p.id) && !gone.includes(p.id));
  if (live.length) parts.set(k, live); else parts.delete(k);
  return live;
}
// What the name holds with these refused words in it. apart: they can't both be there, so save them under this name instead.
function meet(k, p, now) {
  if (now === p.base || now === p.v) return { v: p.v };
  const j = joiner(k)?.(p.base, now, p.v, k);
  return j === undefined ? { v: p.v } : j?.apart ? { v: now, apart: j.apart } : { v: j };
}
export function get(k) { try { let v = ls.getItem(P + k); for (const p of held(k)) v = meet(k, p, v).v; return v; } catch { return null; } }
export function getJson(k) { try { return JSON.parse(get(k)); } catch { return null; } }
// Throws when the browser refuses, as localStorage does: the caller says "Not saved".
export function put(k, v) {
  if (!answered && !before.has(k)) before.set(k, get(k));
  v === null ? ls.removeItem(P + k) : ls.setItem(P + k, v);
  release(k, held(k)); note(k, v);
}
// stored: what takes their place is in localStorage too, so that can say they are gone. Always the same length: it must fit when nothing else does.
function release(k, list, stored = true, part) {
  if (!list.length && !part) return;
  const ids = list.map((p) => p.id);
  for (const id of ids) { dead.add(id); queue.set(HELD + id, null); }
  if (stored && ids.length) try { ls.setItem(GONE, (ids.join('') + (ls.getItem(GONE) || '')).slice(0, 240).padEnd(240, '.')); } catch { /* the others are told, and the second copy forgets them */ }
  tell({ k, gone: ids, part }); flush();
}
const newId = () => (Math.random().toString(36).slice(2) + '0000000000').slice(0, 10);
const oldId = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 + s.charCodeAt(i)) >>> 0; return `o${h.toString(36)}`.padEnd(10, '0'); };   // the same in every copy
const keep = (k, p) => { queue.set(HELD + p.id, { k, id: p.id, v: p.v, base: p.base, n: number(), only: true }); };
// For words he would otherwise lose: if localStorage is full, the second copy keeps them.
export function hold(k, v) {
  if (trySet(k, v) || get(k) === v) return;
  const was = held(k), p = { id: newId(), v, base: ls.getItem(P + k) };
  parts.set(k, [p]); keep(k, p); release(k, was, false, p);
}
others?.addEventListener('message', ({ data: m }) => {
  for (const id of m.gone || []) dead.add(id);
  if (m.part && !held(m.k).some((p) => p.id === m.part.id)) parts.set(m.k, [...held(m.k), m.part]);
  if (opened) onBack(m.k);
});
// Is there room now? True when nothing that starts like this is waiting any more.
export function retry(start) {
  for (const k of [...parts.keys()].filter((x) => x.startsWith(start))) {
    let now = ls.getItem(P + k);
    for (const p of held(k)) {
      const m = meet(k, p, now); now = m.v; if (!m.apart) continue;
      hold(...m.apart); release(k, [p], ls.getItem(P + m.apart[0]) === m.apart[1]); if (opened) onBack(k);
    }
    if (held(k).length) { if (now === ls.getItem(P + k)) release(k, held(k)); else trySet(k, now); }
  }
  return !refused(start).length;
}
// The names we hold that start like this, and which of them have words waiting that localStorage refused.
export function keys(start) { const out = new Set([...parts.keys()].filter((k) => k.startsWith(start) && get(k) !== null)); for (let i = 0; i < ls.length; i++) { const k = ls.key(i); if (k?.startsWith(P + start)) out.add(k.slice(P.length)); } return [...out]; }
export const refused = (start) => [...parts.keys()].filter((k) => k.startsWith(start) && held(k).length && get(k) !== ls.getItem(P + k));
export function trySet(k, v) { try { put(k, v); return true; } catch { return false; } }

function note(k, v) {
  const n = number() + 1;
  try { ls.setItem(COUNT, String(n)); } catch { /* the second copy still gets it */ }
  queue.set(k, { v, n });
  flush();
}

let writing = false;
function flush() {
  if (!db || writing || !queue.size) return;
  const batch = queue; queue = new Map(); writing = true;
  const done = () => { writing = false; flush(); };
  try {
    const tx = db.transaction('kv', 'readwrite', { durability: 'strict' });
    for (const [k, row] of batch) row ? tx.objectStore('kv').put(row, k) : tx.objectStore('kv').delete(k);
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
const all = (d) => new Promise((ok) => {      // in one go: Books keeps a record for each note
  try {
    const s = d.transaction('kv').objectStore('kv'), names = s.getAllKeys(), rows = s.getAll();
    rows.onsuccess = () => ok(new Map(rows.result.map((v, i) => [names.result[i], v])));
    names.onerror = rows.onerror = () => ok(new Map());
  } catch { ok(new Map()); }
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
    if (r.only) {
      if (!k.startsWith(HELD)) {               // refused in an older version, under the name itself: give it a place of its own
        const now = before.has(k) ? before.get(k) : ls.getItem(P + k), p = { id: oldId(`${k} ${r.v}`), v: r.v, base: r.was === undefined ? now : r.was };
        if (now !== r.v) { r.k = k; Object.assign(r, p); keep(k, p); }
        queue.has(k) || queue.set(k, { v: ls.getItem(P + k), n: number() }); if (now === r.v) continue;
      }
      const { k: name, id, v, base } = r; if (dead.has(id) || (ls.getItem(GONE) || '').includes(id)) { queue.set(HELD + id, null); continue; }
      if (!held(name).some((p) => p.id === id)) parts.set(name, [...held(name), { id, v, base }]);
      if (opened) onBack(name); continue;
    }
    if (!(r.n > mine)) continue;
    top = Math.max(top, r.n);
    if (get(k) === r.v) continue;
    if (before.has(k)) { late.push([k, r.v]); continue; }        // written since: join the two below
    // The second copy is ahead: put back what localStorage lost.
    try { r.v === null ? ls.removeItem(P + k) : ls.setItem(P + k, r.v); } catch { hold(k, r.v); }
    facts.putBack++;
    if (opened) onBack(k);
  }
  try { if (top > number()) ls.setItem(COUNT, String(top)); } catch { /* full: the next write counts on */ }
  answered = true;
  for (const [k, theirs] of late) {
    const joined = joiner(k)?.(before.get(k), theirs, get(k), k);
    if (joined === undefined) continue;        // no way to join: what he did last stands
    facts.putBack++;
    if (joined?.apart) { hold(...joined.apart); hold(k, theirs); } else hold(k, joined);
    onBack(k);
  }
  before.clear();
  // And the other way: anything the second copy missed.
  for (let i = 0; i < ls.length; i++) {
    const full = ls.key(i);
    if (!full?.startsWith(P) || NOT_OURS.has(full)) continue;
    const k = full.slice(P.length), v = ls.getItem(full);
    if (rows.get(k)?.v !== v && !queue.has(k)) queue.set(k, { v, n: number() });
  }
  db = d; facts.mirror = true;
  flush();
}

// Ready when the copies agree, or after a short wait: a slow disk must not hold him up.
export async function load(whenPutBack, joiners) {
  onBack = whenPutBack; merges = joiners;
  try { if (!ls.getItem(GONE)) ls.setItem(GONE, '.'.repeat(240)); } catch { /* full */ }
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
