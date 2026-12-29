// Books: his place in every book he is reading, and the notes and quotes he makes in them.
// Run by scope.js like an app, so leaving stops everything here.
//
// One record a book (books:b:<id>) and one a note (books:n:<id>), each under a name of its own.
// A save writes only its own record, read afresh just before, so a second open copy of LundenOS
// can't overwrite anything with an old list. Words are written on the first sign of them from the
// composer. If the browser refuses, the second copy keeps them (data.js, hold) and he is told.
import { get, getJson, hold, keys, refused, retry, trySet } from './data.js';
import { FEEL, Grip, Wrist } from './twist.js';

const B = 'books:b:', N = 'books:n:', DAY = 864e5, MAX = { ch: 999, pg: 9999 };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const svg = (inner, w = 2.4) => `<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
const DOTS = svg('<path d="M10 24h.01M24 24h.01M38 24h.01"/>', 7), PLUS = svg('<path d="M24 9v30M9 24h30"/>', 4), TICK = svg('<path d="M9 25l10 10 20-22"/>', 5), CARE = svg('<path d="M24 7L43 40H5z"/><path d="M24 19v10M24 34.6v.1"/>', 4);
const UP = svg('<path d="M12 31l12-13 12 13"/>', 4), DOWN = svg('<path d="M12 17l12 13 12-13"/>', 4), PEN = svg('<path d="M9 39l2-9L32 9l7 7-21 21z"/>', 3.4);
const MARKS = svg('<path d="M19 13c-6 2-9 7-9 14v7h10V24h-8M39 13c-6 2-9 7-9 14v7h10V24h-8"/>', 3.4);
export const BOOK = 'M24 13.5C19 9 12 8 5 9.5v27c7-1.5 14-.5 19 4c5-4.5 12-5.5 19-4v-27c-7-1.5-14-.5-19 4z';
export const RIBBON = 'M30 10.4v13l3.7-3.4 3.7 3.4V8.8';

// ------------------------------------------------------------------ a number, spoken or written
// "142", "page one forty two", "chapter three, page one hundred and five". -> { ch?, pg? }, or null
// whenever there is any doubt: his place must never jump to something he didn't say.
const UNIT = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'], TEEN = ['ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'], TENS = ['twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const BEFORE = new Set(['i\'m', 'im', 'i', 'am', 'now', 'on', 'at', 'the', 'number', 'no', 'go', 'to', 'it\'s', 'its', 'set', 'in', 'up']);
const under100 = (w) => {                      // [value, how many words] of "seven", "fourteen", "forty", "forty two"
  const t = TENS.indexOf(w[0] === 'fourty' ? 'forty' : w[0]);
  if (t >= 0) { const u = UNIT.indexOf(w[1]); return u > 0 ? [(t + 2) * 10 + u, 2] : [(t + 2) * 10, 1]; }
  if (TEEN.includes(w[0])) return [TEEN.indexOf(w[0]) + 10, 1];
  const u = UNIT.indexOf(w[0]); return u > 0 ? [u, 1] : null;
};
function value(w) {
  if (w.length === 1 && /^\d{1,4}$/.test(w[0])) return Number(w[0]);
  if (!w.length || w.some((x) => /\d/.test(x))) return null;
  if (w.some((x) => x === 'hundred' || x === 'thousand')) {   // "a thousand two hundred and six"
    let rest = [...w], sum = 0, last = Infinity;
    for (const [word, by] of [['thousand', 1000], ['hundred', 100]]) {
      const i = rest.indexOf(word); if (i < 0) continue;
      const head = rest.slice(0, i), n = head.length === 1 && head[0] === 'a' ? [1, 1] : under100(head);
      if (!n || n[1] !== head.length || (last === 1000 && n[0] > 9)) return null;
      sum += n[0] * by; last = by; rest = rest.slice(i + 1);
    }
    if (rest[0] === 'and') { rest.shift(); if (!rest.length) return null; }
    if (rest.length) { const n = under100(rest); if (!n || n[1] !== rest.length) return null; sum += n[0]; }
    return sum;
  }
  const digits = w.map((x) => (x === 'oh' || x === 'o' ? 0 : UNIT.indexOf(x)));
  if (w.length > 2 && w.length < 5 && digits[0] > 0 && digits.every((d) => d >= 0)) return Number(digits.join(''));   // "one four two"
  const a = under100(w); if (!a) return null; if (a[1] === w.length) return a[0];
  if (a[0] > 9) return null;                   // "ten fifteen", "twenty twenty": not surely one number
  const more = w.slice(a[1]);
  if (more.length === 2 && ['oh', 'o', 'zero'].includes(more[0]) && UNIT.indexOf(more[1]) > 0) return a[0] * 100 + UNIT.indexOf(more[1]);   // "one oh five"
  const b = under100(more); return b && b[1] === more.length && b[0] > 9 ? a[0] * 100 + b[0] : null;                                       // "one forty two"
}
export function place(text, lit = 'pg') {
  const s = text.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/(\d),(?=\d{3}(\D|$))/g, '$1').replace(/([a-z])-(?=[a-z])/g, '$1 ').replace(/[.!]+\s*$/, '').replace(/,(?=\s)|,$/g, ' ').trim();
  if (!s || /[^a-z0-9' ]/.test(s)) return null;
  const parts = [], out = {}; let now = { u: null, w: [] };
  for (const w of s.split(/\s+/)) {
    const u = /^(page|pg|p)$/.test(w) ? 'pg' : /^(chapter|ch)$/.test(w) ? 'ch' : null;
    if (u) { if (now.u && !now.w.length) return null; if (now.w.length) { if (now.w.at(-1) === 'and') now.w.pop(); parts.push(now); } now = { u, w: [] }; continue; }
    if (!now.w.length && BEFORE.has(w)) continue;
    now.w.push(w);
  }
  parts.push(now);
  if (parts.length > 2) return null;
  for (const p of parts) { const u = p.u || (parts.length > 1 ? null : lit), n = value(p.w); if (!u || u in out || !n || n > MAX[u]) return null; out[u] = n; }
  return out;
}

// ------------------------------------------------------------------ what is saved
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const whole = (n, k) => (Number.isInteger(n) && n > 0 ? Math.min(n, MAX[k]) : 1);
const book = (id) => { const r = getJson(B + id); return r && typeof r === 'object' ? { ...r, id, t: typeof r.t === 'string' && r.t ? r.t : 'Unnamed book', ch: whole(r.ch, 'ch'), pg: whole(r.pg, 'pg'), at: Number(r.at) || 0 } : null; };
const note = (id) => { const r = getJson(N + id); return r && typeof r === 'object' && typeof r.x === 'string' ? { ...r, id, at: Number(r.at) || 0 } : null; };
const save = (k, v) => { const s = JSON.stringify(v); if (trySet(k, s)) return true; hold(k, s); return false; };
const again = () => retry('books:');   // is there room now?
const bin = new Map();                         // books just deleted, whole, until he leaves that screen
// Changes only what is named, on what is stored now. A book deleted meanwhile in another copy comes back rather than lose this.
function change(id, more) {
  const r = getJson(B + id), was = r && !r.del ? r : seenBooks.get(id) || { t: 'Unnamed book', ch: 1, pg: 1, at: Date.now() };
  const { id: _, del, ...v } = { ...was, ...more }; for (const k in v) if (v[k] === undefined) delete v[k];
  const ok = save(B + id, v); seenBooks.set(id, v); return ok;
}
const seenBooks = new Map();

let composing = false, turning = () => false, leaving = () => {}, unsaved = () => false;
export const busy = () => composing || turning();
export const leave = () => leaving();
export const holds = () => unsaved();             // words there was no room for: they stay in front of him
export const html = '<main class="bk" aria-label="Books"><div data-sl-host hidden></div><canvas id="bk-art" aria-hidden="true"></canvas><p class="clock" id="bk-clock"></p><section id="bk"></section></main>';
export const scripts = [{ shared: 'status-line', data: { key: 'books' } }, { run() {
  const win = this, doc = win.document, $ = (id) => doc.getElementById(id), box = $('bk'), later = (f, ms) => win.setTimeout(f, ms), still = () => win.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const sl = $('status-line'), clock = $('bk-clock');
  const tick = () => { const s = win.statusLine.state(), h = `${esc(s.time.split(' ')[0])}${s.temp ? `<i class="${esc(s.state || '')}">${esc(s.temp)}</i>` : ''}`; if (clock.innerHTML !== h) clock.innerHTML = h; };
  tick(); new win.MutationObserver(tick).observe(sl, { childList: true, characterData: true, subtree: true, attributes: true });
  composing = false; bin.clear(); seenBooks.clear();

  // ---------------------------------------------------------------- his books and notes, as they are stored now
  const notes = new Map(); let shelf = [];
  function read() {
    notes.clear(); for (const k of keys(N)) { const n = note(k.slice(N.length)); if (n) notes.set(n.id, n); }
    readBooks();
  }
  function readBooks() {
    const all = keys(B).map((k) => book(k.slice(B.length))).filter(Boolean), known = new Set(all.map((b) => b.id));
    for (const n of notes.values()) if (typeof n.b === 'string' && !known.has(n.b)) { known.add(n.b); all.push({ id: n.b, t: 'Unnamed book', ch: whole(n.ch, 'ch'), pg: whole(n.pg, 'pg'), at: 0 }); }   // its book is missing: the notes still show
    shelf = all.filter((b) => !b.del).sort((a, b) => b.at - a.at || (a.id < b.id ? 1 : -1));
    for (const b of shelf) { const { id, ...v } = b; seenBooks.set(id, v); }
    return all;
  }
  const find = (id) => shelf.find((b) => b.id === id), over = (b) => b.done && b.done >= b.at;   // finished, and not opened since
  const inBook = (id) => [...notes.values()].filter((n) => n.b === id);
  function purge(id) {                         // the undo is over: its notes go, then the book itself
    bin.delete(id); if (!getJson(B + id)?.del) return;
    for (const n of inBook(id)) { trySet(N + n.id, null); notes.delete(n.id); } trySet(B + id, null);
  }
  again(); read();
  for (const b of readBooks()) if (b.del && Date.now() - b.del > DAY) purge(b.id);   // left behind by a sudden stop; another copy may still offer Undo

  // ---------------------------------------------------------------- one screen at a time
  let screen = '', keysOf = null, press = null, guard = 0, lit = null, byPinch = -1e4;
  function draw(name, inside, o = {}) {
    screen = name; keysOf = o.keys || null; press = o.press || null; composing = false; guard = performance.now() - byPinch < 100 ? performance.now() + 450 : 0;
    box.className = o.cls || ''; box.innerHTML = inside; box.dataset.screen = name;
    if (!still() && !o.calm) { box.style.animation = 'none'; void box.offsetWidth; box.style.animation = ''; }
    for (const f of box.querySelectorAll('input')) wire(f);
    art.show(!!o.art); light(o.lit === null ? null : box.querySelector(o.lit || '[data-act]')); for (const ms of [80, 350, 900]) later(grab, ms);
  }
  const shell = (el) => el?.closest('.fld') || el;   // a field and its label are lit together
  function light(el) {
    shell(lit)?.classList.remove('lit'); lit = el; if (!el) { box.tabIndex = -1; box.focus({ preventScroll: true }); return; }
    shell(el).classList.add('lit'); if (doc.activeElement !== el) el.focus({ preventScroll: true });
  }
  // On his glasses the focus can be dropped as Books opens, and then a pinch lands on nothing. So what is lit is also what has the focus:
  // looked at shortly after each screen, and at every swipe and pinch.
  const grab = () => { if (lit?.isConnected && !composing && doc.activeElement !== lit) lit.focus({ preventScroll: true }); };
  const step = (d, root = box) => { const l = [...root.querySelectorAll('[data-act]')], n = l[l.indexOf(lit) + d]; if (n) light(n); return !!n; };
  const btn = (act, words, cls = '') => `<button type="button" class="btn ${cls}" data-act="${act}">${words}</button>`;
  // The composer opens only on a text field, so the button that opens it is one: its label lies under it.
  // Never cancel anything the pinch does in it (not even a typed line break): on the glasses that kept the composer shut.
  const field = (act, words, cls = 'btn', say = words) => `<span class="fld ${cls}"><b>${words}</b><input type="text" data-act="${act}" aria-label="${esc(say)}" autocomplete="off" spellcheck="false"></span>`;
  const where = (r) => `Chapter ${r.ch}, page ${r.pg}`, brief = (r) => `Ch. ${r.ch}, p. ${r.pg}`;

  // What to do with words from each field: begin() -> { put(v): save them now, end(v): say so }
  const begin = {
    note: () => jot(false), quote: () => jot(true),
    title() { const id = uid(), t = Date.now(); return { put(v) { change(id, { t: v.trim(), ch: 1, pg: 1, at: t, made: t }); }, end() { readBooks(); from = 'note'; win.history.pushState({ v: 'book', id }); go(); } }; },
    rename() { const id = route().id; return { put(v) { change(id, { t: v.trim() }); }, end() { readBooks(); go(); } }; },
    say() { return { put() {}, end(v) { const p = place(v, sayFor); if (!p) { hint('Didn\'t catch a number. Nothing changed.', 'bad', 5000); return; } if (p.ch) set('ch', p.ch); if (p.pg) set('pg', p.pg); keep(); light(num(p.pg ? 'pg' : 'ch')); hint(where(find(route().id) || p), 'ok', 2600); } }; },
    edit() {
      const id = open, was = notes.get(id); if (!was) return { put() {}, end() {} };
      // Other words than he saw, from another open copy: his go beside them, not over them.
      const there = note(id), to = there && there.x !== was.x ? uid() : id;
      return { put(v) { if (to === id) { if (!before.has(id)) before.set(id, was); notes.set(id, { ...(note(id) || was), x: v }); } else notes.set(to, { ...was, id: to, x: v, copy: 1 }); store(to); }, end() { if (open) open = to; told(to, () => { list(); actions(); }); } };
    },
  };
  function jot(q) {
    const b = find(route().id), id = uid(), rec = { id, b: b.id, ch: b.ch, pg: b.pg, q: q ? 1 : 0, at: Date.now() };
    return { put(v) { rec.x = v; notes.set(id, { ...rec }); if (!getJson(B + b.id) || getJson(B + b.id).del) change(b.id, {}); store(id); }, end() { told(id, () => { hint(`${q ? 'Quote' : 'Note'} saved`, 'ok', 2600); art.glow(); }); } };
  }
  function store(id) { const { id: _, ...v } = notes.get(id); return save(N + id, v); }
  const told = (id, fine) => { if (refused(N).includes(N + id)) lost(id); else fine(); };

  function wire(f) {
    let t = 0, s = null, last = '', lastAt = -1e4; f._was = f._was || '';
    const got = (end) => {
      win.clearTimeout(t); composing = false; const v = f.value;
      if (!v.trim() || (v === f._was && !s) || (!s && v === last && performance.now() - lastAt < 1500)) { f.value = f._was; catchUp(); return; }
      s ||= begin[f.dataset.act](); s.put(v);
      if (!end) { t = later(() => got(true), 1200); return; }
      const x = s; s = null; last = v; lastAt = performance.now(); f.value = f._was; x.end(v); catchUp();
    };
    f.addEventListener('click', () => { composing = true; });
    f.addEventListener('focus', () => { if (composing && !s) { composing = false; catchUp(); } });
    f.addEventListener('change', () => got(true)); f.addEventListener('input', () => got(false));
  }
  win.addEventListener('focus', (e) => { if (e.target === window && composing) { composing = false; catchUp(); } });

  // A pinch as a bare click that lands on nothing is a pinch on what is lit.
  win.addEventListener('click', (e) => { if (performance.now() - pinched < 400 || performance.now() < guard || !lit?.isConnected || e.target.closest?.('[data-act]')) return; if (lit.tagName === 'INPUT') { grab(); lit.click(); } else act(lit); });
  let pinched = -1e4;
  const act = (el) => { if (performance.now() < guard || !el) return; byPinch = performance.now(); press?.(el.dataset.act, el); };
  win.addEventListener('keydown', (e) => {
    const k = e.key, now = performance.now();
    if (k === 'Enter') {
      if (e.repeat) { e.preventDefault(); return; } pinched = now;
      if (lit?.tagName === 'INPUT') { if (now < guard) { e.preventDefault(); return; } grab(); composing = true; return; }   // the browser opens the composer
      e.preventDefault(); if (now < guard) return;
      if (lit?.classList.contains('num') && wrist.able()) { grip.down(now, !!wrist.count && now - wrist.at < 250, wrist.hz); return; }
      act(lit); return;
    }
    if (!/^Arrow/.test(k)) return;
    composing = false; e.preventDefault(); if (grip.p) grip.swipe(now); if (e.repeat && !lit?.classList.contains('num') && !stream) return;
    keysOf?.(k); grab(); catchUp();
  });
  win.addEventListener('keyup', (e) => { if (e.key === 'Enter' && grip.p) { e.preventDefault(); grip.up(performance.now()); } });
  box.addEventListener('click', (e) => { if (performance.now() - pinched < 400) return; const el = e.target.closest?.('[data-act]'); if (!el) return; light(el); if (el.tagName !== 'INPUT') act(el); });   // a pinch can arrive as a bare click

  // ---------------------------------------------------------------- where he is
  let from = 'note', held = false;             // what to light when a book opens; something changed while he was writing
  const route = () => win.history.state || {};
  function go() {
    for (const id of [...bin.keys()]) if (!(route().v === 'about' && route().id === id)) purge(id);
    stream = null; open = null; armed = false; if (route().v !== 'page') wrist.stop();
    const { v, id } = route(); if (!v) { books(); return; }
    if (v === 'about' && bin.has(id)) { undo(id); return; }
    const b = find(id); if (!b) { win.history.back(); return; }
    ({ book: cover, page: turn, notes: pages, about })[v](b);
  }
  const to = (v, id) => { from = v; win.history.pushState({ v, id }); go(); };
  win.addEventListener('popstate', () => { keep(); before.clear(); ghosts.clear(); again(); go(); });
  // Another copy of LundenOS saved something, or the second copy answered late.
  win.addEventListener('storage', () => { held = true; catchUp(); });
  function catchUp() {
    if (!held || composing || dirty) return; held = false; read(); const { v, id } = route();
    if (screen === 'lost' || (v === 'about' && bin.has(id))) return;
    if (v && !find(id)) { win.history.back(); return; }
    if (stream) { v ? list() : rows(); if (open && !notes.has(open)) shut(); } else if (v === 'book' || v === 'page') numbers(find(id)); else if (v === 'about' && !armed) { const on = lit?.dataset.act; go(); if (on && screen === 'about') light(box.querySelector(`[data-act="${on}"]`) || lit); }
  }
  doc.addEventListener('visibilitychange', () => { if (doc.hidden) { grip.cancel(); wrist.stop(); art.stop(); return; } held = true; catchUp(); art.paint(); if (route().v === 'page') wrist.start(); });
  win.addEventListener('blur', (e) => { if (e.target === window) grip.cancel(); });
  win.addEventListener('pagehide', () => { wrist.stop(); art.stop(); for (const id of [...bin.keys()]) purge(id); });
  win.addEventListener('resize', () => { art.paint(); stream?.put(); });
  leaving = () => { keep(); again(); }; unsaved = () => screen === 'lost';

  // ---------------------------------------------------------------- a list that moves under him: the lit one opens, the others wait
  // o: above (how many stand over the lit one), body(item), after(el, item)
  let stream = null;
  function flow(lane, o) {
    const els = new Map(); let items = [], at = 0;
    return {
      get at() { return at; }, get item() { return items[at]; }, el: (k) => els.get(k),
      put(next = items, i = at, high) {
        items = next; at = Math.max(0, Math.min(items.length - 1, i)); const a = Math.max(0, at - 3), z = Math.min(items.length, at + 9), want = new Set(), fresh = [];
        for (let j = a; j < z; j++) {
          const it = items[j], h = o.body(it); let e = els.get(it.k); want.add(it.k);
          if (!e) { e = doc.createElement('div'); e.dataset.k = it.k; els.set(it.k, e); lane.append(e); fresh.push(e); }
          if (e._h !== h) { e._h = h; e.innerHTML = h; for (const f of e.querySelectorAll('input')) wire(f); }
          e.className = `it ${j === at ? 'on' : ''}`;
        }
        for (const [k, e] of els) if (!want.has(k)) { e.remove(); els.delete(k); }
        if (!items.length) return; const on = els.get(items[at].k); o.after?.(on, items[at]);
        const tall = (j) => els.get(items[j].k).offsetHeight; let y = 0; for (let j = a; j < at; j++) y += tall(j);
        let top = 0; if (!high) for (let j = Math.max(0, at - o.above); j < at; j++) top += tall(j); y = top - y;
        for (let j = a; j < z; j++) { const e = els.get(items[j].k); if (fresh.includes(e)) e.style.transition = 'none'; e.style.transform = `translateY(${y.toFixed(1)}px)`; y += tall(j); }
        if (fresh.length) { void lane.offsetWidth; for (const e of fresh) e.style.transition = ''; }
        const b = on.querySelector('[data-act]'); if (!high && (b !== lit || doc.activeElement !== b)) light(b);
      },
    };
  }
  const px = (n) => (n * (parseFloat(getComputedStyle(doc.documentElement).getPropertyValue('--los-u')) || 6)) / 6;
  // Long words in pages of whole lines. hole shows `lines` of flow at a time.
  function pager(hole, text, lines, i = 0) {
    const line = parseFloat(getComputedStyle(text).lineHeight), all = Math.max(1, Math.round(text.offsetHeight / line)), n = Math.ceil(all / lines); i = Math.min(i, n - 1);
    const put = () => { hole.style.blockSize = `${Math.min(lines, all - i * lines) * line}px`; text.style.transform = `translateY(${-i * lines * line}px)`; }; hole.style.blockSize = `${Math.min(lines, all) * line}px`; put();
    return { n, get at() { return i; }, go(d) { if (i + d < 0 || i + d >= n) return false; i += d; put(); return true; } };
  }

  // ---------------------------------------------------------------- my books
  const line = (b) => (b.done ? 'Finished' : where(b));
  const thick = (pg) => Math.min(16, 1 + Math.floor(0.7 * Math.sqrt(pg)));   // how much of a book lies to the left of him
  function books() {
    if (!shelf.length) {
      draw('first', `<div class="gone"><div><span class="big">${svg(`<path d="${BOOK}"/><path d="M24 13.5v27"/><path d="${RIBBON}"/>`, 1.8)}</span><h1>What are you reading?</h1></div></div><div class="foot">${field('title', 'Say or write the title', 'btn go')}</div>`, { cls: 'mid' }); return;
    }
    draw('books', '<div class="head"><span class="t">My books</span></div><div class="lane" id="bk-lane"></div>', { lit: null, press(a) { if (a !== 'pick') return; const id = stream.item.k; change(id, { at: Date.now() }); readBooks(); to('book', id); from = 'note'; },
      keys(k) { if (/Up|Down/.test(k)) stream.put(undefined, stream.at + (k === 'ArrowDown' ? 1 : -1)); else rows('+'); } });
    stream = flow($('bk-lane'), { above: 2, body: (b) => (b.k === '+' ? `<span class="fld row new"><i>${PLUS}</i><b>New book</b><input type="text" data-act="title" aria-label="New book: say or write the title" autocomplete="off" spellcheck="false"></span>` : `<button type="button" class="row ${b.done ? 'done' : ''}" data-act="pick"><i style="--n:${thick(b.pg)}"></i><b dir="auto">${esc(b.t)}</b><span>${line(b)}</span></button>`) });
    rows(shelf.find((b) => !over(b))?.id || '+');
  }
  function rows(on = stream.item?.k) { const a = [...shelf.filter((b) => !b.done), { k: '+' }, ...shelf.filter((b) => b.done)].map((b) => ({ k: b.id, ...b })); stream.put(a, Math.max(0, a.findIndex((x) => x.k === on))); }

  // ---------------------------------------------------------------- the book he is in: his place, and four things to do
  const spread = (b, tag) => `<div class="place ${b.pg > 999 ? 'long' : ''}"><${tag('ch')}><small>Chapter</small><b id="bk-ch">${b.ch}</b></${tag().split(' ')[0]}><${tag('pg')}><small>Page</small><b id="bk-pg">${b.pg}</b></${tag().split(' ')[0]}></div><p class="hint" id="bk-hint"></p>`;
  function cover(b) {
    const lights = { page: 'page', notes: 'notes', about: 'about', quote: 'quote' }[from] || 'note'; from = 'note'; now = { ch: b.ch, pg: b.pg };
    draw('book', `<button type="button" class="head ttl" data-act="about" aria-label="${esc(b.t)}, options"><span class="t" dir="auto">${esc(b.t)}</span><i>${DOTS}</i></button>${spread(b, () => 'p')}
      <div class="foot four">${field('note', 'Note', 'btn go', 'Note: say or write it')}${field('quote', 'Quote', 'btn go', 'Quote: say or write it')}${btn('page', 'Page', 'go')}${btn('notes', 'Notes', 'go')}</div>`, {
      art: true, lit: `[data-act="${lights}"]`, press: (a) => to(a, b.id),
      keys(k) { const top = lit?.dataset.act === 'about'; if (k === 'ArrowUp') light(box.querySelector('.ttl')); else if (top) { if (k !== 'ArrowLeft') light(box.querySelector('[data-act="note"]')); } else if (k !== 'ArrowDown') step(k === 'ArrowRight' ? 1 : -1, box.querySelector('.foot')); },
    });
    art.at(b.pg); rested();
  }
  // Under the book: what has just happened, else what he should know.
  let hintT = 0, hintNow = '';
  function hint(t, kind = '', ms = 0) { const e = $('bk-hint'); win.clearTimeout(hintT); if (!e) return; hintNow = kind; e.className = `hint ${kind}`; e.innerHTML = `${kind === 'ok' ? TICK : kind === 'bad' ? CARE : ''}<span>${esc(t)}</span>`; if (ms) hintT = later(rested, ms); }
  function rested() { const n = refused('books:').length, b = find(route().id); hint(n ? 'Not saved yet. Storage is full.' : route().v === 'page' ? (sayOn() ? (sayFor === 'pg' ? 'Like "142" or "chapter 7"' : 'Like "7" or "page 142"') : `Swipe ${wrist.state === 'on' ? 'or twist' : 'up or down'}. Pinch when done.`) : b?.done ? 'Finished' : '', n ? 'bad' : ''); }

  // ---------------------------------------------------------------- setting his place
  let now = { ch: 1, pg: 1 }, dirty = false, saveT = 0, savedAt = -1e4, movedAt = -1e4, sayFor = 'pg', base = 0;
  const num = (w) => $(`bk-${w}`)?.parentElement, which = () => lit?.dataset.act, sayOn = () => which() === 'say';
  function set(w, to2) {
    const v = Math.max(1, Math.min(MAX[w], to2)); if (v === now[w]) return false; const d = Math.sign(v - now[w]); now[w] = v;
    const e = $(`bk-${w}`); if (e) { e.textContent = v; if (w === 'pg') e.closest('.place').classList.toggle('long', v > 999); const t = performance.now(), run = t - movedAt < 140; movedAt = t; if (!still() && !run) e.animate([{ transform: `translateY(${d * 16}%)`, opacity: 0.35 }, { transform: 'none', opacity: 1 }], { duration: 130, easing: 'ease-out' }); }
    art.at(now.pg); art.turn(d, w === 'ch' ? 3 : 1);
    // Saved as it changes: at once, and while a turn runs through many, eight times a second and at its end.
    (dirty ||= {})[w] = v; win.clearTimeout(saveT); if (performance.now() - savedAt > 120) keep(); else saveT = later(keep, 125);
    return true;
  }
  function keep() { win.clearTimeout(saveT); if (!dirty) return; const d = dirty, id = placeOf; dirty = false; savedAt = performance.now(); if (!id) return; const ok = change(id, d); readBooks(); if (!ok || hintNow === 'bad') rested(); }
  let placeOf = null;
  function numbers(b) { if (!b) return; now = { ch: b.ch, pg: b.pg }; for (const w of ['ch', 'pg']) { const e = $(`bk-${w}`); if (e) e.textContent = b[w]; } const t = box.querySelector('.head .t'); if (t) t.textContent = b.t; box.querySelector('.place')?.classList.toggle('long', b.pg > 999); art.at(b.pg); if (hintNow !== 'ok') rested(); }
  function turn(b) {
    now = { ch: b.ch, pg: b.pg }; placeOf = b.id; sayFor = 'pg';
    draw('page', `<div class="head"><span class="t" dir="auto">${esc(b.t)}</span></div>${spread(b, (w) => (w ? `button type="button" class="num" data-act="${w}" aria-label="${w === 'ch' ? 'Chapter' : 'Page'}"` : 'button'))}<div class="foot">${field('say', 'Say the page', 'btn go', 'Say or write the number')}</div>`, {
      art: true, calm: true, lit: '[data-act="pg"]', press: (a) => { if (a !== 'say') win.history.back(); },
      keys(k) {
        const w = which(), d = k === 'ArrowUp' ? 1 : k === 'ArrowDown' ? -1 : 0;
        if (d) { if (w === 'say') light(num(sayFor)); else set(w, now[w] + d); } else if (w === 'say') light(num(k === 'ArrowLeft' ? 'pg' : 'ch'));
        else { const right = k === 'ArrowRight'; if (w === (right ? 'ch' : 'pg')) light(num(right ? 'pg' : 'ch')); else { sayFor = w; box.querySelector('.fld b').textContent = `Say the ${w === 'pg' ? 'page' : 'chapter'}`; light(box.querySelector('[data-act="say"]')); } }
        if (hintNow !== 'ok' || !d) rested();
      },
    });
    for (const w of ['ch', 'pg']) num(w).insertAdjacentHTML('beforeend', `<i class="u">${UP}</i><i class="d">${DOWN}</i>`);
    art.at(b.pg); rested(); if (!doc.hidden) wrist.start();
  }
  // Pinch and turn: a small turn goes page by page, a bigger one runs. 56 degrees is about 100 pages or 9 chapters, and
  // turning further adds nothing: he lets go, turns back, and carries on.
  const wrist = new Wrist({ trust: () => getJson('wrist')?.clean >= 3, flip() { const m = getJson('wrist'); if (m) trySet('wrist', JSON.stringify({ ...m, clean: 0 })); }, state(s) { if (s === 'silent' || s === 'denied') grip.broke(); if (route().v === 'page' && !hintNow) rested(); }, reading: (a, t, ts, ok) => grip.feed(a, t, ts, ok) });
  const grip = new Grip({
    grip() { base = now[which()] ?? 0; },
    turn(n) { const w = which(); if (w !== 'pg' && w !== 'ch') return; const deg = Math.min(56, Math.abs(n * FEEL.DEG)); set(w, base + Math.sign(n) * Math.round(w === 'pg' ? 0.16 * deg ** 1.6 : deg / 6)); },
    letGo() { keep(); }, tap() { if (lit?.classList.contains('num')) act(lit); }, count() {},
  });
  turning = () => grip.active(performance.now());

  // ---------------------------------------------------------------- reading them back
  let open = null, armed = false, page = null, pageOf = '', note0 = null; const ghosts = new Map(), before = new Map();   // the one with its buttons out; Delete pressed once; deleted and changed ones, until he leaves this screen
  const LINES = 7;
  const told2 = (n) => { const q = n.q, t = esc(n.x); return q && !/^\s*["\u201c]/.test(n.x) ? `\u201c${t}\u201d` : t; };
  function pages(b) {
    note0 = b; draw('notes', `<div class="head"><span class="t" dir="auto">${esc(b.t)}</span><small id="bk-small"></small></div><div class="lane notes" id="bk-lane"></div><div class="foot" id="bk-foot" hidden></div>`, {
      lit: null, press: does, keys(k) {
        const d = k === 'ArrowDown' ? 1 : k === 'ArrowUp' ? -1 : 0;
        if (open) { if (!d) { step(k === 'ArrowRight' ? 1 : -1, $('bk-foot')); disarm(); } else if (page?.go(d)) count(); else shut(); return; }
        if (!d || !stream.item) return; if (page?.go(d)) { count(); return; } const i = stream.at; list(i + d); if (d < 0 && stream.at !== i) { while (page?.go(1)); count(); }
      },
    });
    stream = flow($('bk-lane'), { above: 1, body, after(e) { const h = e.querySelector('.hole'); const same = page && pageOf === e.dataset.k ? page.at : 0; pageOf = e.dataset.k; page = h ? pager(h, h.firstElementChild, LINES, same) : null; } });
    list(0);
  }
  const body = (n) => (n.gone ? `<button type="button" class="card gone2" data-act="back"><span class="k">Deleted<em></em></span><span class="x">Pinch to undo</span></button>`
    : `<button type="button" class="card ${n.q ? 'quote' : ''}" data-act="open"><span class="k">${n.q ? `${MARKS}Quote` : `${PEN}Note`}${refused(N).includes(N + n.k) ? `<strong>Not saved</strong><u>${brief(n)}</u>` : n.copy ? `<u>${brief(n)}, copy</u>` : `<u>${where(n)}</u>`}<em></em></span><span class="hole"><span class="x" dir="auto">${told2(n)}</span></span></button>`);
  function list(i = stream.at) {
    const a = [...inBook(note0.id), ...[...ghosts.values()].map((g) => ({ ...g, gone: 1 }))].sort((x, y) => y.at - x.at || (x.id < y.id ? 1 : -1)).map((n) => ({ ...n, k: n.id }));
    if (!a.length) { box.querySelector('.lane').innerHTML = `<div class="none"><h1>No notes yet</h1><p>Pinch Note or Quote while you read. They come here with their page.</p></div>`; light(null); return; }
    if (box.querySelector('.none')) { go(); return; }
    if (open) i = Math.max(0, a.findIndex((n) => n.k === open)); else if (i === stream.at && stream.item) { const j = a.findIndex((n) => n.k === stream.item.k); if (j >= 0) i = j; }
    stream.put(a, i, !!open); count();
  }
  function count() { const n = stream.item, e = stream.el(n.k)?.querySelector('em'); if (e) e.textContent = page?.n > 1 ? `${page.at + 1} of ${page.n}` : ''; $('bk-small').textContent = `${stream.at + 1} of ${notes.size && inBook(note0.id).length + ghosts.size}`; }
  function actions(on = 'edit') {              // its own buttons, in place: Back still means "leave this list"
    const n = notes.get(open); if (!n) { shut(); return; }
    const f = $('bk-foot'), four = before.has(open); f.hidden = false; f.className = `foot ${four ? 'four' : ''}`; armed = false;
    f.innerHTML = `${field('edit', 'Change', 'btn go', 'Change these words')}${btn('flip', n.q ? 'To note' : 'To quote', 'go')}${four ? btn('undo', 'Undo', 'go') : ''}${btn('del', 'Delete')}`;
    const t = f.querySelector('input'); t.value = n.x; t._was = t.value; wire(t); box.classList.add('open'); light(f.querySelector(`[data-act="${on}"]`));
  }
  function shut() { open = null; armed = false; $('bk-foot').hidden = true; box.classList.remove('open'); list(); }
  function disarm() { if (!armed) return; armed = false; const e = box.querySelector('[data-act="del"]'); if (e) { e.textContent = 'Delete'; e.classList.remove('care'); } }
  // The first pinch asks, the second does it. A doubled pinch is one pinch.
  function sure(el) { if (armed && performance.now() - armed > 400) { armed = false; return true; } if (!armed) { armed = performance.now(); el.textContent = 'Delete it?'; el.classList.add('care'); } return false; }
  function does(a, el) {
    const id = open || stream.item.k, n = notes.get(id);
    if (a === 'open') { open = id; guard = performance.now() + 450; list(); actions(); return; }
    if (a === 'back') { notes.set(id, ghosts.get(id)); ghosts.delete(id); store(id); guard = performance.now() + 450; told(id, () => list()); return; }
    if (!n) { shut(); return; }
    if (a === 'flip') { notes.set(id, { ...(note(id) || n), q: n.q ? 0 : 1 }); store(id); told(id, () => { list(); actions('flip'); }); return; }
    if (a === 'undo') { notes.set(id, { ...n, x: before.get(id).x }); before.delete(id); store(id); told(id, () => { list(); actions(); }); return; }
    if (a !== 'del' || !sure(el)) return;
    // Gone at once, whatever happens next. Only its name is written, so this works with storage full too.
    if (!trySet(N + id, null)) return; ghosts.set(id, n); notes.delete(id); again(); guard = performance.now() + 450; shut();
  }

  // ---------------------------------------------------------------- storage is full: his words stay in front of him
  function lost(id) {
    const n = notes.get(id); stream = null; let p = null;
    const done = () => { screen = ''; from = n.q ? 'quote' : 'note'; go(); };
    draw('lost', `<div class="head care"><i>${CARE}</i><span class="t">Not saved</span><small id="bk-small"></small></div><div class="hole words" id="bk-words"><p class="x" dir="auto">${told2(n)}</p></div><p class="why">Your glasses are out of space for this. Your words are kept, and are saved when there is room.</p><div class="foot">${btn('retry', 'Try again', 'go')}${btn('later', 'Later')}</div>`, {
      press(a) { if (a === 'later') { done(); return; } again(); if (refused(N).some((k) => k.startsWith(N + id))) { const w = box.querySelector('.why'); w.textContent = 'Still no room. Deleting old notes makes some.'; return; } done(); if (get(N + id) !== null) hint(`${n.q ? 'Quote' : 'Note'} saved`, 'ok', 2600); },
      keys(k) { if (/Up|Down/.test(k)) { if (p.go(k === 'ArrowDown' ? 1 : -1)) said(); } else step(k === 'ArrowRight' ? 1 : -1); },
    });
    const said = () => { $('bk-small').textContent = p.n > 1 ? `${p.at + 1} of ${p.n}` : ''; }; p = pager($('bk-words'), $('bk-words').firstElementChild, 5); said();
  }

  // ---------------------------------------------------------------- about a book
  const many = (id) => { const l = inBook(id), q = l.filter((n) => n.q).length, n = l.length - q, s = (x, w) => (x ? [`${x} ${w}${x === 1 ? '' : 's'}`] : []); return [...s(n, 'note'), ...s(q, 'quote')].join(', ') || 'No notes yet'; };
  function about(b) {
    draw('about', `<div class="gone"><div><h1 dir="auto">${esc(b.t)}</h1><p>${where(b)}<br>${many(b.id)}</p></div></div><div class="foot">${field('rename', 'Rename', 'btn go')}${btn('finish', b.done ? 'Not finished' : 'Finished', 'go')}${btn('del', 'Delete')}</div>`, {
      cls: 'mid', keys(k) { if (step(/Right|Down/.test(k) ? 1 : -1)) disarm(); },
      press(a, el) {
        if (a === 'finish') { if (b.done) { change(b.id, { done: undefined }); readBooks(); win.history.back(); } else { change(b.id, { done: Date.now() }); readBooks(); win.history.go(-2); } return; }
        if (a !== 'del' || !sure(el)) return;
        const { id, ...v } = b; if (!trySet(B + id, JSON.stringify({ t: b.t.slice(0, 60), del: Date.now() }))) { armed = false; return; }   // shorter than it was, so it fits; its notes go when he leaves
        bin.set(id, v); readBooks(); undo(id);
      },
    });
    const t = box.querySelector('input'); t.value = b.t; t._was = t.value;
  }
  function undo(id) {
    draw('gone', `<div class="gone"><div><h1>Deleted</h1><p dir="auto">${esc(bin.get(id).t)}<br>${many(id)}</p></div></div><div class="foot">${btn('undo', 'Undo', 'go')}</div>`, { cls: 'mid', press() { const v = bin.get(id); bin.delete(id); seenBooks.set(id, v); change(id, v); readBooks(); go(); } });
  }

  // ---------------------------------------------------------------- the open book, drawn in light
  // The leaves to the left are the pages behind him: the further he is, the thicker they lie. How long the
  // book is we don't know, so the right side says nothing. A leaf turns, the right way, whenever his place moves.
  const art = (() => {
    const c = $('bk-art'), x = c.getContext('2d'), W = 224, H = 236, TOP = 178, INK = '255,132,176', leaves = []; let n = 1, on = false, raf = 0, shine = 0, lastLeaf = -1e4, sway = 0, last = 0, base2 = null, key = '', fluttered = '';
    const P = (s, u, v, lift = 0) => [300 + s * u * W, TOP + v * H + 15 * Math.exp(-u * 9) - 11 * Math.sin(u * Math.PI) * Math.min(1, Math.abs(s)) - lift * u ** 0.8];
    const edge = (g, s, lift, u0, u1, v0, v1) => { for (let i = 0; i <= 22; i++) { const k = i / 22, q = P(s, u0 + (u1 - u0) * k, v0 + (v1 - v0) * k, lift); g.lineTo(q[0], q[1]); } };
    const sheet = (g, s, lift = 0) => { g.beginPath(); edge(g, s, lift, 0, 1, 0, 0); edge(g, s, lift, 1, 1, 0, 1); edge(g, s, lift, 1, 0, 1, 1); };
    function fit() { const d = Math.min(window.devicePixelRatio || 1, 2), r = c.getBoundingClientRect(), k = Math.min(r.width, r.height) / 600 * d; if (!k) return 0; const w = Math.round(r.width * d), h = Math.round(r.height * d); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } return k; }
    function still0(k) {                       // everything that doesn't move, drawn once for each thickness
      const id = [k, n, c.width, c.height].join(); if (id === key) return; key = id; base2 ||= doc.createElement('canvas'); base2.width = c.width; base2.height = c.height;
      const g = base2.getContext('2d'); g.setTransform(k, 0, 0, k, (c.width - 600 * k) / 2, 0); g.lineCap = g.lineJoin = 'round';
      for (const [s, count] of [[-1, n], [1, 3]]) for (let i = count; i > 0; i--) {
        const a = (s < 0 ? 0.62 : 0.34) * (1 - (i - 1) / (s < 0 ? 19 : 3.4)); g.save(); g.translate(s * i * 2.5, i * 1.7); g.beginPath(); edge(g, s, 0, 1, 1, 0.012, 1); edge(g, s, 0, 1, 0.04, 1, 1); g.strokeStyle = `rgba(${INK},${a.toFixed(3)})`; g.lineWidth = 1.1; g.stroke(); g.restore();
      }
      for (const s of [-1, 1]) {
        sheet(g, s); g.fillStyle = '#000'; g.fill(); const f = g.createLinearGradient(300, 0, 300 + s * W, 0); f.addColorStop(0, `rgba(${INK},0.15)`); f.addColorStop(0.3, `rgba(${INK},0.035)`); f.addColorStop(1, `rgba(${INK},0.02)`); g.fillStyle = f; g.fill();
        g.strokeStyle = `rgba(${INK},0.16)`; g.lineWidth = 7; g.stroke(); g.strokeStyle = `rgba(${INK},0.95)`; g.lineWidth = 2.4; g.stroke(); g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 0.9; g.stroke();
      }
    }
    function frame(t) {
      raf = 0; const k = on && fit(); if (!k) return; still0(k); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, c.width, c.height); x.drawImage(base2, 0, 0);
      x.setTransform(k, 0, 0, k, (c.width - 600 * k) / 2, 0); x.lineCap = x.lineJoin = 'round'; const dt = Math.min(50, t - last); last = t;
      for (let i = leaves.length - 1; i >= 0; i--) {
        const l = leaves[i], q = (t - l.t0) / 430; if (q >= 1) { leaves.splice(i, 1); continue; } if (q <= 0) continue;
        const e = q * q * (3 - 2 * q), a = Math.PI * (l.d > 0 ? e : 1 - e), s = Math.cos(a), up = Math.sin(a);
        sheet(x, s, up * 46); const lit2 = 0.1 + 0.2 * up; x.fillStyle = `rgba(${INK},${(lit2 * 0.5).toFixed(3)})`; x.fill(); x.strokeStyle = `rgba(${INK},${(0.35 + 0.5 * up).toFixed(3)})`; x.lineWidth = 1.8; x.stroke(); x.strokeStyle = `rgba(255,255,255,${(0.5 * up).toFixed(3)})`; x.lineWidth = 0.9; x.stroke();
      }
      sway *= Math.exp(-dt / 260); const w = sway * 13 * Math.sin(t / 95);   // the ribbon, at his place, stirred by the turning
      const y0 = TOP + 15, y1 = TOP + H + 33; x.beginPath(); x.moveTo(300, y0); x.bezierCurveTo(303, y0 + 90, 297 + w * 0.3, y1 - 70, 304 + w, y1); x.strokeStyle = '#000'; x.lineWidth = 11; x.stroke(); x.strokeStyle = `rgba(${INK},0.9)`; x.lineWidth = 6; x.lineCap = 'butt'; x.stroke();
      if (shine > 0) { shine = Math.max(0, shine - dt / 900); for (const s of [-1, 1]) { sheet(x, s); x.strokeStyle = `rgba(255,214,228,${(shine * 0.75).toFixed(3)})`; x.lineWidth = 2 + 5 * shine; x.stroke(); } }
      if (leaves.length || shine > 0 || sway > 0.03) raf = win.requestAnimationFrame(frame); else sway = 0;
    }
    const wake = () => { if (on && !raf) { last = performance.now(); raf = win.requestAnimationFrame(frame); } };
    return {
      show(v) { if (v === on) return; on = v; c.classList.toggle('on', v); if (!v) { leaves.length = 0; shine = 0; win.cancelAnimationFrame(raf); raf = 0; } else { wake(); if (!still() && fluttered !== route().id) { fluttered = route().id; for (let i = 0; i < 3; i++) leaves.push({ d: 1, t0: performance.now() + 60 + i * 95 }); sway = 1; } } },
      at(pg) { const m = thick(pg); if (m !== n) { n = m; wake(); } },
      turn(d, many2 = 1) { if (still() || !on) return; const t = performance.now(); if (t - lastLeaf < 70 || leaves.length > 5) return; lastLeaf = t; for (let i = 0; i < many2; i++) leaves.push({ d, t0: t + i * 65 }); sway = 1; wake(); },
      glow() { if (still()) return; shine = 1; wake(); }, paint: wake, stop() { win.cancelAnimationFrame(raf); raf = 0; }, moving: () => !!raf,
    };
  })();

  // ---------------------------------------------------------------- start: straight to his book, with My books one Back behind it
  if (!route().v) { const b = shelf.find((x) => !over(x)); if (b) win.history.pushState({ v: 'book', id: b.id }); }
  go();
  win.losBooks = { place, state: () => ({ screen, lit: lit?.dataset.act || null, route: route(), books: shelf.map((b) => ({ ...b })), notes: [...notes.values()].map((n) => ({ ...n })), refused: refused('books:'), wrist: wrist.state, moving: art.moving(), composing }) };
} }];
