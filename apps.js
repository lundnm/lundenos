// The apps, in his order; Claude last, so it stands one swipe left of the first. `ready` ones open.
// An app brings, all optional:
//   start(win)      right after it opens
//   leave(win)      just before it closes, or the page is hidden
//   stay(win)       true if, once paused, it should be found exactly as he left it (a Laser run)
//   opening         it has one: at most once a day, 4 am to 4 am, and only on opening it from Home
//   guard           for this many ms after opening from Home a pinch counts as part of that opening
//   keep            names whose value goes to the second copy even when the browser is full
//   ownClock        it measures time from the page's start (scope.js)
//   busy(win)       true while it must not be dimmed
//   holds(win)      true if, left alone, it must rest where it is instead of going Home
//   rest            how long without input before it rests, in minutes
//   merge           { name: join(before, theirs, ours) } for two copies that both moved on; 'x:*' is every x:...
//   joins           join at every save too, because the app saves from its own memory
//   line(get)       one short line for Home; `ahead` puts it before the others'
//   hello           what he is told the first time he opens it here
//   own             its screens are LundenOS's own files, not made by tools/build.mjs from another app
//   into            where on the lens its glyph grows to: centre x, y and size, as parts of the display
import { facts, get, getJson, hold, keys, retry, trySet } from './data.js';

const svg = (inner) => `<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;

// Claude's own drawing, not a company's: something said (the bubble) to a computer (the prompt and its cursor).
export const BUBBLE = 'M12.5 6h23a8 8 0 0 1 8 8v12.5a8 8 0 0 1-8 8H24.5L14.5 43v-8.5h-2a8 8 0 0 1-8-8V14a8 8 0 0 1 8-8z';
export const CLAUDE = svg(`<path d="${BUBBLE}"/><path d="M15 14.5l6 5.7-6 5.8" stroke-width="3"/><path d="M26 26.2h7.5" stroke-width="3"/>`);
// Waiting for him: a dot for an answer, a dot in a ring when Claude needs him. Told by shape first, colour second.
export const MARK = {
  replied: '<svg class="cl-m" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="5.6" fill="currentColor"/></svg>',
  needs: '<svg class="cl-m" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.4" fill="currentColor"/><circle cx="12" cy="12" r="9.8" fill="none" stroke="currentColor" stroke-width="2.3"/></svg>',
};

// Is the system's text composer open over the page? Nothing says so. It opens on
// a pinch in the field, and we count it as open until something shows that the
// page has him back: words arriving, a swipe, or focus returning. Not knowing
// means open, so rest never dims the lens while he is writing.
let composer = false;
function watchComposer(win, ...fields) {
  composer = false;
  const shut = () => { composer = false; };
  for (const field of fields) {
  field.addEventListener('keydown', (e) => { composer = e.key === 'Enter'; });
  field.addEventListener('click', () => { composer = true; });
  field.addEventListener('change', shut);
  field.addEventListener('input', (e) => { if (e.inputType !== 'insertLineBreak' && e.inputType !== 'insertParagraph') shut(); });
  field.addEventListener('focus', shut);
  }
  win.document.addEventListener('keydown', (e) => { if (e.key !== 'Enter' || !fields.includes(e.target)) shut(); });
  win.addEventListener('focus', (e) => { if (e.target === window) shut(); });
  win.addEventListener('popstate', shut);
}

// Two versions of the notes that grew from the same list. Keep what either one
// added; leave out what either one deleted.
function joinNotes(before, theirs, ours) {
  const list = (raw) => { try { const v = JSON.parse(raw ?? '[]'); return Array.isArray(v) ? v : null; } catch { return null; } };
  const [b, t, o] = [before, theirs, ours].map(list);
  if (!b || !t || !o) return undefined;
  const key = (n) => String(n?.id ?? n?.at ?? JSON.stringify(n)), keys = (l) => new Set(l.map(key)), B = keys(b), T = keys(t), O = keys(o);
  const all = [...o, ...t.filter((n) => !O.has(key(n)))].filter((n) => !B.has(key(n)) || (T.has(key(n)) && O.has(key(n))));
  return JSON.stringify(all.map((n, i) => [n, i]).sort(([x, i], [y, j]) => (Number(y?.at) || 0) - (Number(x?.at) || 0) || i - j).map(([n]) => n));
}

// Drinks, saved twice and grown apart: every drink either copy added is kept, one that either
// took back is gone, and a size or price is the one that changed last.
const parse = (raw) => { try { return JSON.parse(raw ?? 'null'); } catch { return undefined; } };
function joinNight(before, theirs, ours) {
  const list = (raw) => { const v = parse(raw); return v === null ? [] : Array.isArray(v?.drinks) ? v.drinks : null; };
  const [b, t, o] = [before, theirs, ours].map(list);
  if (!b || !t || !o) return undefined;
  const map = (l) => new Map(l.map((d) => [d.id, d])), B = map(b), T = map(t), O = map(o), out = [];
  for (const id of new Set([...T.keys(), ...O.keys()])) {
    if (B.has(id) && !(T.has(id) && O.has(id))) continue;
    const mine = O.get(id); out.push(mine && JSON.stringify(mine) !== JSON.stringify(B.get(id)) ? mine : T.get(id) || mine);
  }
  return JSON.stringify({ v: 1, drinks: out.sort((x, y) => x.t - y.t) });
}
function joinNights(before, theirs, ours) {    // the three most recent, as the app keeps
  const list = (raw) => { const v = parse(raw); return v === null ? [] : Array.isArray(v?.nights) ? v.nights : null; }, [t, o] = [theirs, ours].map(list);
  if (!t || !o) return undefined;
  const all = new Map(); for (const n of [...t, ...o]) if (!(all.get(n.id)?.log?.length > n.log?.length)) all.set(n.id, n);
  return JSON.stringify({ v: 1, nights: [...all.values()].sort((x, y) => x.start - y.start).slice(-3) });
}
function joinFields(before, theirs, ours) {
  const [b, t, o] = [before, theirs, ours].map((x) => parse(x) ?? {}), out = { ...t };
  for (const k in o) if (o[k] !== b[k] || !(k in t)) out[k] = o[k];
  return JSON.stringify(out);
}
const joinSum = (before, theirs, ours) => String((Number(ours) || 0) + Math.max(0, (Number(theirs) || 0) - (Number(before) || 0)));
const joinTop = (before, theirs, ours) => String(Math.max(Number(theirs) || 0, Number(ours) || 0));

// A few characters that stand for this text: two copies that save the same words beside something use the same name.
const mark = (s) => { let h = 5381; for (const c of s) h = (h * 33 + c.codePointAt(0)) >>> 0; return h.toString(36); };
function joinDraft(before, theirs, ours) {
  const [t, o] = [parse(theirs), parse(ours)]; if (!o?.v || !t?.v || t.v === o.v) return undefined;
  return { apart: [`notes:draft:${mark(o.v)}`, ours] };
}
// A book or a note in Books, changed in two copies: each field from whoever changed it.
function joinRecord(b, t, o) { const out = {}; for (const k of new Set([...Object.keys(t), ...Object.keys(o)])) { const v = o[k] !== b?.[k] ? o[k] : t[k]; if (v !== undefined) out[k] = v; } return out; }
function joinBook(before, theirs, ours) {
  const [b, t, o] = [before, theirs, ours].map(parse); if (!o) return undefined; if (!t) return null;   // deleted
  const out = joinRecord(b, t, o); if (t.t !== b?.t) out.t = t.t; return JSON.stringify(out);
}
// Different words in both, or his new words for a note deleted meanwhile: a note of its own beside it.
function joinNote(before, theirs, ours, k) {
  const [b, t, o] = [before, theirs, ours].map(parse); if (!o) return undefined; if (o.x === b?.x && !t) return null;
  if (t && (o.x === t.x || o.x === b?.x || t.x === b?.x)) return JSON.stringify(joinRecord(b, t, o));
  return { apart: [`${k}-${mark(o.x)}`, JSON.stringify({ ...o, copy: 1 })] };
}

export const APPS = [
  {
    id: 'notes', slug: 'example-quick-notes', name: 'Notes', hue: '95,227,255', ready: true, rest: 3, into: [0.5, 0.375, 0.47],
    glyph: svg('<circle cx="24" cy="20.5" r="15.5"/><path d="M14.5 17.5a10.5 10.5 0 0 1 6.5-6.6" stroke-width="2.8"/><circle cx="24" cy="43.4" r="2.6" fill="currentColor" stroke="none"/>'),
    hello: ['Starts fresh', 'Your earlier notes are still in the Quick Notes app.'],
    start(win) {
      // What he said is kept the moment it arrives, even before the app has saved it.
      const doc = win.document, field = doc.getElementById('note-text');
      doc.getElementById('home-title').textContent = 'Notes';   // the separate app is "Quick Notes"
      watchComposer(win, field);
      // Each box of words has a name of its own, so two open copies never share one. Another copy, or a later start,
      // that takes these words over takes the name too: once they are saved or changed there, this box follows.
      const D = 'notes:draft', status = doc.getElementById('status');
      let own = null;                           // { k, v }: where the words in the box are kept
      const words = (k) => getJson(k)?.v || '', now = () => field.value.trim();
      const saved = (d) => win.quickNotes.ordered().some((n) => n.text === d.v && n.at >= d.at);
      const keep = () => {
        const v = now();
        if (own && words(own.k) !== own.v) own = null;                    // no longer the words this box had
        if (!v) { if (own) trySet(own.k, null); own = null; return; }
        if (own?.v === v) return;                                         // as first said: the time tells if a note is this one
        own = { k: own?.k || `${D}:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`, v }; hold(own.k, JSON.stringify({ v, at: Date.now() }));
      };
      const follow = () => {
        if (!own || composer || now() !== own.v || words(own.k) === own.v) return;
        const v = words(own.k); own = v ? { k: own.k, v } : null; field.value = v; field.classList.toggle('has-text', !!v);
        if (!v && status.textContent === 'Not saved') status.textContent = '';
      };
      // Words still waiting, oldest first. With no room the first stays in the box and the others stay kept.
      const next = () => {
        retry(D);
        for (const [k, d] of keys(D).map((k) => [k, getJson(k)]).filter(([, d]) => d?.v).sort((a, b) => a[1].at - b[1].at)) {
          if (now()) return;
          if (saved(d)) { trySet(k, null); continue; }
          own = { k, v: d.v }; field.value = d.v; field.dispatchEvent(new Event('change', { bubbles: true }));
        }
      };
      doc.addEventListener('change', follow, true);                       // before the app saves what is in the box
      doc.addEventListener('input', () => { keep(); win.setTimeout(keep, 1000); });   // the app may save by itself after 0.9 s
      doc.addEventListener('change', keep);
      // On a very slow start the second copy answers after Notes has opened: words it kept go into the box then, not at the next start.
      let late = !facts.mirror;
      win.addEventListener('storage', (e) => { if (!e.key?.includes(':draft')) return; follow(); if (late && facts.mirror) late = false; if (late && !composer) next(); });
      next();
    },
    leave(win) { const f = win.document.getElementById('note-text'); if (f?.value.trim()) f.dispatchEvent(new Event('change', { bubbles: true })); },
    busy(win) { return composer || !!win.document.getElementById('note-text')?.value || !!win.quickNotesFx?.state().composing; },
    merge: { 'notes:notes': joinNotes, 'notes:draft': joinDraft, 'notes:draft:*': joinDraft },
    line() {
      const pin = get('notes:pin'), list = pin && getJson('notes:notes');
      const n = Array.isArray(list) && list.find((x) => x && String(x.id ?? x.at) === pin);
      return n && typeof n.text === 'string' ? n.text.replace(/\s+/g, ' ').trim() : '';
    },
  },
  { id: 'calc', slug: 'calculator', name: 'Calculator', hue: '255,206,92', ready: true, rest: 3, into: [0.5, 0.5, 0.8], guard: 500,
    start(win, { fresh }) {
      const root = win.document.getElementById('calc-app'), sum = root.calcSum, was = getJson('calc:sum');
      watchComposer(win, win.document.getElementById('calc-dictate'));
      const words = (v) => v === null || typeof v === 'string';
      if (was && typeof was.src === 'string' && Number.isFinite(was.ans) && words(was.lastDone) && typeof was.hist === 'string' && (was.shown === null || typeof was.shown?.error === 'string' || Number.isFinite(was.shown?.value))) sum.set(was);
      if (!fresh) sum.still();
      // The app marks its element each time it shows something new: that is when the sum is saved.
      let last = get('calc:sum');
      new win.MutationObserver(() => { const s = JSON.stringify(sum.get()); if (s !== last && trySet('calc:sum', s)) last = s; }).observe(root, { attributes: true, attributeFilter: ['data-expr', 'data-answer', 'data-hist'] });
    },
    leave(win) { const f = win.document.getElementById('calc-dictate'); if (f?.value) f.dispatchEvent(new Event('change', { bubbles: true })); },
    busy: () => composer,
    glyph: svg('<rect x="10" y="5" width="28" height="38" rx="6"/><path d="M16.5 14h15"/><path d="M17 24.5h.01M24 24.5h.01M31 24.5h.01M17 34h.01M24 34h.01M31 34h.01" stroke-width="4"/>') },
  { id: 'books', slug: 'books', name: 'Books', hue: '255,132,176', ready: true, own: true, rest: 3, into: [0.5, 0.49, 0.78], guard: 500,
    busy: () => !!window.__losApps?.books?.busy(), leave: () => window.__losApps?.books?.leave(), holds: () => !!window.__losApps?.books?.holds(),
    merge: { 'books:b:*': joinBook, 'books:n:*': joinNote },
    glyph: svg('<path d="M24 13.5C19 9 12 8 5 9.5v27c7-1.5 14-.5 19 4c5-4.5 12-5.5 19-4v-27c-7-1.5-14-.5-19 4z"/><path d="M24 13.5v27"/><path d="M30 10.4v13l3.7-3.4 3.7 3.4V8.8" stroke-width="2.8"/>') },
  { id: 'drinks', slug: 'drink-counter', name: 'Drinks', hue: '255,178,62', ready: true, rest: 3, into: [0.5, 0.5, 0.8], guard: 500, opening: true, ahead: true,
    hello: ['Starts fresh', 'Your earlier nights are still in the Drink Counter app.'],
    start(win) {
      watchComposer(win, win.document.getElementById('dc-price-input'), win.document.getElementById('dc-weight-input'));
      // Another copy, or the second copy answering late, knows of a drink this one doesn't: take it in, on whatever screen he is.
      const take = win.document.querySelector('.dc').dcTake;
      win.addEventListener('storage', (e) => { if (/:(night|nights|prices|profile)$/.test(e.key)) take(); });
    },
    leave(win) { for (const id of ['dc-price-input', 'dc-weight-input']) { const f = win.document.getElementById(id); if (f?.value) f.dispatchEvent(new Event('change', { bubbles: true })); } },
    busy: () => composer,
    keep: ['drinks:night', 'drinks:nights', 'drinks:prices', 'drinks:profile'],
    joins: true, merge: { 'drinks:night': joinNight, 'drinks:nights': joinNights, 'drinks:prices': joinFields, 'drinks:profile': joinFields },
    line() {                                     // while a night is running; it ends 3 hours after its last drink, as in the app
      const all = getJson('drinks:night')?.drinks, d = Array.isArray(all) ? all.filter((x) => Number.isFinite(x?.t) && x.size > 0) : [];
      if (!d.length || Date.now() - Math.max(...d.map((x) => x.t)) >= 3 * 3600e3) return '';
      const n = d.reduce((s, x) => s + x.size, 0); return `${n} ${n === 1 ? 'drink' : 'drinks'} tonight`;
    },
    glyph: svg('<path d="M12 6l3.4 33a3.4 3.4 0 0 0 3.4 3h10.4a3.4 3.4 0 0 0 3.4-3L36 6"/><path d="M13.6 19c3.5-2.6 7-2.6 10.4 0s7 2.6 10.4 0"/>') },
  // At the back of the ring, so nothing he is used to has moved. Its line under the ring is home.js's, from scores-feed.js.
  { id: 'scores', slug: 'scores', name: 'Scores', hue: '190,255,80', ready: true, own: true, rest: 3, into: [0.5, 0.38, 0.72], guard: 500,
    busy: () => !!window.__losApps?.scores?.busy(), leave: () => window.__losApps?.scores?.leave(),
    glyph: svg('<rect x="4" y="9" width="18.4" height="30" rx="4"/><rect x="25.6" y="9" width="18.4" height="30" rx="4"/><path d="M9.4 19.4a3.9 3.9 0 0 1 7.7 .6c0 3.4-6.6 5.6-7.7 9.8h7.9" stroke-width="2.8"/><path d="M31.6 19.6l4-3.2v13.4" stroke-width="2.8"/>') },
  { id: 'gallery', slug: 'pixel-gallery', name: 'Gallery', hue: '196,130,255', ready: true, rest: 10, into: [0.5, 0.5, 0.8],
    // The one thing LundenOS adds: a pinch puts the piece showing in the ring, or takes it out, and goes Home.
    start(win, { pick }) {
      const root = win.document.querySelector('#app'), stage = win.document.getElementById('pg-stage'), t0 = performance.now(); let last = -1e4;
      const go = () => {
        const now = performance.now(); if (now - last < 700) return; last = now;
        if (now - t0 < 600 || root.dataset.move) return;   // just opened, or pieces are changing
        stage.animate?.([{ transform: 'none' }, { transform: 'scale(0.965)' }], { duration: 90, fill: 'forwards' });
        pick(root.dataset.piece, () => win.pixelGalleryMotion.state().frame);
      };
      win.document.addEventListener('keydown', (e) => { if (e.key !== 'Enter') return; e.preventDefault(); if (!e.repeat) go(); });
      stage.addEventListener('click', go);         // a pinch can arrive as a bare click
    },
    glyph: svg('<rect x="5" y="9" width="38" height="30" rx="4"/><path d="M11 33l9.5-11 7 7.5 4-4L37 32"/><circle cx="32.5" cy="17.5" r="2.6"/>') },
  { id: 'laser', slug: 'laser-shooter', name: 'Laser', hue: '255,92,98', ready: true, rest: 3, into: [0.5, 0.5, 0.56], guard: 500, opening: true, ownClock: true,
    busy: (win) => ['intro', 'run', 'ending'].includes(win.document.getElementById('ls-app')?.dataset.state),
    stay: (win) => win.document.getElementById('ls-app')?.dataset.state === 'paused',
    joins: true, merge: { 'laser:score': joinSum, 'laser:xp': joinSum, 'laser:best': joinTop },
    start(win) {
      // Points earned in another copy: this one only ever goes up to them, between runs or as one goes on.
      const game = win.lsTest, root = win.document.getElementById('ls-app');
      const rise = (name, mine, set) => { const v = Number(win.localStorage.getItem(`laser-shooter:${name}`)); if (v > (mine || 0) && v < 2 ** 31) set(v); };
      const up = () => {
        const s = game.state();
        rise('score', s.total, game.setScore); rise('best', s.best, game.setBest);
        if (['ready', 'results'].includes(s.state)) rise('xp', s.xp, game.setXP);   // in a run it would count as earned in it
      };
      win.addEventListener('storage', (e) => { if (/:(score|xp|best)$/.test(e.key)) up(); });
      new win.MutationObserver(up).observe(root, { attributes: true, attributeFilter: ['data-state'] });
    },
    glyph: svg('<circle cx="24" cy="24" r="12.5"/><path d="M24 5v11M24 32v11M5 24h11M32 24h11"/><circle cx="24" cy="24" r="1.6" fill="currentColor" stroke="none"/>') },
  { id: 'claude', slug: 'claude', name: 'Claude', hue: '104,240,160', ready: true, own: true, rest: 3, into: [0.113, 0.137, 0.073], guard: 500,
    busy: () => !!window.__losApps?.claude?.busy(),
    glyph: CLAUDE },
];
export const app = (id) => APPS.find((a) => a.id === id && a.ready);
