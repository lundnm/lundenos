// The six apps, in his order. `ready` ones open; the rest wait for their slice.
// An app brings, all optional:
//   start(win)      right after it opens
//   leave(win)      just before it closes, or the page is hidden
//   busy(win)       true while it must not be dimmed
//   rest            how long without input before it rests, in minutes
//   merge           { name: join(before, theirs, ours) } for two copies that both moved on
//   line(get)       one short line for Home
//   hello           what he is told the first time he opens it here
//   into            where on the lens its glyph grows to: centre x, y and size, as parts of the display
import { get, getJson, hold, trySet } from './data.js';

const svg = (inner) => `<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;

// Is the system's text composer open over the page? Nothing says so. It opens on
// a pinch in the field, and we count it as open until something shows that the
// page has him back: words arriving, a swipe, or focus returning. Not knowing
// means open, so rest never dims the lens while he is writing.
let composer = false;
function watchComposer(win, field) {
  composer = false;
  const shut = () => { composer = false; };
  field.addEventListener('keydown', (e) => { composer = e.key === 'Enter'; });
  field.addEventListener('click', () => { composer = true; });
  field.addEventListener('change', shut);
  field.addEventListener('input', (e) => { if (e.inputType !== 'insertLineBreak' && e.inputType !== 'insertParagraph') shut(); });
  field.addEventListener('focus', shut);
  win.document.addEventListener('keydown', (e) => { if (e.key !== 'Enter' || e.target !== field) shut(); });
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
      const keep = () => { const v = field.value.trim(); if (v) hold('notes:draft', JSON.stringify({ v, at: Date.now() })); else if (get('notes:draft') !== null) trySet('notes:draft', null); };
      doc.addEventListener('input', keep);
      doc.addEventListener('change', keep);
      const d = getJson('notes:draft');
      if (!d?.v) return;
      if (win.quickNotes.ordered().some((n) => n.text === d.v && n.at >= d.at)) { trySet('notes:draft', null); return; }
      field.value = d.v;
      field.dispatchEvent(new Event('change', { bubbles: true }));
    },
    leave(win) { const f = win.document.getElementById('note-text'); if (f?.value.trim()) f.dispatchEvent(new Event('change', { bubbles: true })); },
    busy(win) { return composer || !!win.document.getElementById('note-text')?.value || !!win.quickNotesFx?.state().composing; },
    merge: { 'notes:notes': joinNotes },
    line() {
      const pin = get('notes:pin'), list = pin && getJson('notes:notes');
      const n = Array.isArray(list) && list.find((x) => x && String(x.id ?? x.at) === pin);
      return n && typeof n.text === 'string' ? n.text.replace(/\s+/g, ' ').trim() : '';
    },
  },
  { id: 'calc', slug: 'calculator', name: 'Calculator', hue: '255,206,92', glyph: svg('<rect x="10" y="5" width="28" height="38" rx="6"/><path d="M16.5 14h15"/><path d="M17 24.5h.01M24 24.5h.01M31 24.5h.01M17 34h.01M24 34h.01M31 34h.01" stroke-width="4"/>') },
  { id: 'translate', slug: 'live-translate', name: 'Translate', hue: '255,138,92', glyph: svg('<path d="M6 27c9 0 18-6 24-18" stroke-width="4"/><path d="M13 40c10 0 19-6 25-16" stroke-width="4"/><path d="M38.5 11v0" stroke-width="5"/>') },
  { id: 'drinks', slug: 'drink-counter', name: 'Drinks', hue: '255,178,62', glyph: svg('<path d="M12 6l3.4 33a3.4 3.4 0 0 0 3.4 3h10.4a3.4 3.4 0 0 0 3.4-3L36 6"/><path d="M13.6 19c3.5-2.6 7-2.6 10.4 0s7 2.6 10.4 0"/>') },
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
  { id: 'laser', slug: 'laser-shooter', name: 'Laser', hue: '255,92,98', glyph: svg('<circle cx="24" cy="24" r="12.5"/><path d="M24 5v11M24 32v11M5 24h11M32 24h11"/><circle cx="24" cy="24" r="1.6" fill="currentColor" stroke="none"/>') },
];
export const app = (id) => APPS.find((a) => a.id === id && a.ready);
