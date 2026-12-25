// Claude's screens: connecting, the list, a chat, replying, and yes or no. Run by
// scope.js like an app, so leaving stops everything here and Claude carries on.
//
// What is on show follows from three things only: where he is (his Back steps), what the
// Mac last said, and the page he is reading. Nothing that was said is ever stored; words he
// hasn't sent are.
import { BUBBLE, CLAUDE, MARK as WAITS } from './apps.js';
import { getJson, trySet } from './data.js';
import { afresh, connected, isHost, lastSeen, pair, ready, send, there } from './link.js';

const HOLD = 6000, SLACK = 3800, GUARD = 1000, SEND_BY = 15000;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const svg = (inner, w = 2.4) => `<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
const GLYPH = CLAUDE, MARK = {
  ...WAITS,
  working: '<svg class="cl-m spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="8.4" opacity=".3"/><path d="M12 3.6a8.4 8.4 0 0 1 8.4 8.4"/></svg>',
};
const LAPTOP = svg('<rect x="9" y="10" width="30" height="21" rx="3"/><path d="M4 38h40"/>', 3), PEN = svg('<path d="M9 39l2-9L32 9l7 7-21 21z"/>', 3), CODE = svg('<path d="M16 13L6 24l10 11M32 13l10 11-10 11"/>', 3), GRID = svg('<rect x="7" y="9" width="34" height="30" rx="3"/><path d="M7 19h34M20 19v20"/>', 3), TICK = svg('<path d="M9 25l10 10 20-22"/>', 5), CARE = svg('<path d="M24 7L43 40H5z"/><path d="M24 19v10M24 34.6v.1"/>', 4);
const NOMAC = svg('<rect x="9" y="10" width="30" height="21" rx="3"/><path d="M4 38h40"/><path d="M19 16l10 10M29 16L19 26"/>', 2.2), MAC = svg('<rect x="9" y="10" width="30" height="21" rx="3"/><path d="M4 38h40"/>', 2.2);
const RING = svg('<circle cx="24" cy="24" r="20"/><path d="M14.5 24.6l6.6 6.6 12.6-13.4"/>'), NO = svg('<circle cx="24" cy="24" r="20"/><path d="M17 17l14 14M31 17L17 31"/>');
const WORK = `<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${BUBBLE}" opacity=".3"/><path class="run" d="${BUBBLE}" pathLength="148"/><path d="M15 14.5l6 5.7-6 5.8" stroke-width="3"/><path class="cur" d="M26 26.2h7.5" stroke-width="3"/></svg>`;

const span = (ms) => (ms < 6e4 ? 'now' : ms < 36e5 ? `${Math.floor(ms / 6e4)} min` : ms < 864e5 ? `${Math.floor(ms / 36e5)} h` : `${Math.floor(ms / 864e5)} days`);
const long = (ms) => { const s = Math.max(1, Math.round(ms / 1000)); return s < 60 ? `${s} second${s > 1 ? 's' : ''}` : span(ms); };

// A command breaks at its spaces, so a flag stays in one piece. What is too long for a line breaks after a
// slash or the like, and only then anywhere. LINE: characters that surely fit in one line.
const LINE = 24;
const pieces = (t) => t.split(/(\s+)/).map((w) => (!w || /^\s/.test(w) ? w : w.length <= LINE ? `<span class="w">${esc(w)}</span>`
  : w.split(/(?<=[/=,;:&?|])(?![/=,;:&?|])/).map((x) => (x.length <= LINE ? `<span class="w">${esc(x)}</span>` : `<span class="x">${esc(x)}</span>`)).join('<wbr>'))).join('');

// ------------------------------------------------------------------ Claude's text, made for reading
const site = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };
function inline(t) {
  const held = [], keep = (h) => `\u0001${held.push(h) - 1}\u0002`;
  let s = t.replace(/[\u0001\u0002]/g, '');
  s = s.replace(/`([^`\n]+)`/g, (_, c) => keep(`<code>${esc(c)}</code>`));
  s = s.replace(/!\[([^\]]*)\]\([^)\s]+(?:\s"[^"]*")?\)/g, (_, a) => keep(`<i class="site">Picture${a ? `: ${esc(a)}` : ''}</i>`));
  s = s.replace(/\[([^\]]+)\]\((\S+?)(?:\s"[^"]*")?\)/g, (_, a, u) => `${a} ${keep(`<i class="site">${esc(/^https?:/.test(u) ? site(u) : u.split('/').pop())}</i>`)}`);
  s = s.replace(/<?(https?:\/\/[^\s<>)\]]*[^\s<>)\].,;:!?])>?/g, (_, u) => keep(`<i class="site">${esc(site(u))}</i>`));
  s = esc(s).replace(/\*\*(?=\S)([^*]+?)\*\*|__(?=\S)([^_]+?)__/g, (_, a, b) => `<b>${a ?? b}</b>`).replace(/(^|[^\w*])\*(?=\S)([^*\n]+?)\*(?!\w)/g, '$1<em>$2</em>');
  return s.replace(/\u0001(\d+)\u0002/g, (_, i) => held[i]);
}
const fact = (icon, t) => `<p class="fact">${icon}<span>${esc(t)}</span></p>`, some = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
export function reading(text) {
  const out = [], L = String(text).replace(/\r\n?/g, '\n').split('\n'); let para = [];
  const flush = () => { if (para.length) out.push(`<p dir="auto">${para.map(inline).join('<br>')}</p>`); para = []; };
  for (let i = 0; i < L.length; i++) {
    const l = L[i], f = /^\s*(`{3,}|~{3,})/.exec(l); let m;
    if (f) { flush(); let n = 0; while (++i < L.length && !(L[i].trim().startsWith(f[1]) && !L[i].trim().slice(f[1].length).replace(/[`~]/g, ''))) n++; out.push(fact(CODE, `Code, ${some(n, 'line')}`)); continue; }
    if (/^\s*\|.*\|/.test(l) && /^\s*\|?[\s:|-]*-[\s:|-]*\|?\s*$/.test(L[i + 1] || '')) { flush(); i += 2; let n = 0; while (i < L.length && /^\s*\|/.test(L[i])) { n++; i++; } i--; out.push(fact(GRID, `Table, ${some(n, 'row')}`)); continue; }
    if (!l.trim()) { flush(); continue; }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { flush(); continue; }
    if ((m = /^#{1,6}\s+(.*?)\s*#*$/.exec(l))) { flush(); out.push(`<h3 dir="auto">${inline(m[1])}</h3>`); continue; }
    if ((m = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(l))) { flush(); const t = [m[3]]; while (i + 1 < L.length && L[i + 1].trim() && /^\s{2,}/.test(L[i + 1]) && !/^\s*([-*+]|\d+[.)]|`{3,}|\|)/.test(L[i + 1])) t.push(L[++i].trim()); out.push(`<p class="li${m[1].length > 1 ? ' in' : ''}" dir="auto"><s>${/\d/.test(m[2]) ? esc(m[2]) : '•'}</s>${t.map(inline).join('<br>')}</p>`); continue; }
    if (/^>\s?/.test(l)) { flush(); out.push(`<p class="q" dir="auto">${inline(l.replace(/^>\s?/, ''))}</p>`); continue; }
    para.push(l.trim());
  }
  flush(); return out.join('');
}

let composing = false;                         // the system's text composer is open over the page (see apps.js: nothing says so)
export const busy = () => composing;
export const html = '<main class="cl" aria-label="Claude"><div data-sl-host hidden></div><p class="clock" id="cl-clock"></p><section id="cl"></section></main>';
export const scripts = [{ shared: 'status-line', data: { key: 'lundenos' } }, { run() {
  const win = this, doc = win.document, box = doc.getElementById('cl'), later = (f, ms) => win.setTimeout(f, ms), still = () => win.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const sl = doc.getElementById('status-line'), clock = doc.getElementById('cl-clock');
  const tick = () => { const s = win.statusLine.state(), h = `${esc(s.time.split(' ')[0])}${s.temp ? `<i class="${esc(s.state || '')}">${esc(s.temp)}</i>` : ''}`; if (clock.innerHTML !== h) clock.innerHTML = h; };
  tick(); new win.MutationObserver(tick).observe(sl, { childList: true, characterData: true, subtree: true, attributes: true });

  // ---------------------------------------------------------------- one screen at a time
  let screen = '', keys = null, press = null, guard = 0, lit = null, timers = [];
  composing = false;
  // name: what is on show. Drawing the same name again keeps what he has lit.
  function draw(name, inside, o = {}) {
    if (screen === name && !o.anew) return false;
    screen = name; keys = o.keys || null; press = o.press || null; guard = 0; for (const t of timers) win.clearTimeout(t); timers = []; composing = false;
    box.className = `${o.cls || ''} ${o.care ? 'care' : ''}`; box.innerHTML = inside; box.dataset.screen = name.split(':')[0];
    if (!still()) { box.style.animation = 'none'; void box.offsetWidth; box.style.animation = ''; }
    for (const f of box.querySelectorAll('input')) wire(f);
    light(o.lit === null ? null : box.querySelector(o.lit || '[data-act]'));
    return true;
  }
  function light(el) {
    lit?.classList.remove('lit'); lit = el; if (!el) { box.tabIndex = -1; box.focus({ preventScroll: true }); return; }
    el.classList.add('lit'); el.focus({ preventScroll: true });
  }
  const shut = (ms = GUARD) => { guard = performance.now() + ms; const b = box.querySelector('.bar'); if (b) { b.innerHTML = still() ? '' : '<i></i>'; b.style.opacity = 1; timers.push(later(() => { b.style.opacity = 0; }, ms)); } };
  const step = (d, sel = '[data-act]') => { const l = [...box.querySelectorAll(sel)], i = l.indexOf(lit), n = l[i + d]; if (n) light(n); return !!n; };
  const head = (title, small = '') => `<div class="head"><span class="ic">${GLYPH}</span><span class="t" dir="auto">${esc(title)}</span><small id="cl-small">${small}</small></div>`;
  const small = (h) => { const e = doc.getElementById('cl-small'); if (e && e.innerHTML !== h) e.innerHTML = h; };
  const btn = (act, words, cls = '') => `<button type="button" class="btn ${cls}" data-act="${act}">${words}</button>`;
  // The composer opens only on a field, so the button that opens it is one.
  const field = (act, words, cls = 'go') => `<input type="text" class="btn ${cls}" data-act="${act}" placeholder="${words}" aria-label="${words}" autocomplete="off">`;
  function wire(f) {
    let t = 0; const done = () => { win.clearTimeout(t); const v = f.value.trim(); composing = false; if (!v) { catchUp(); return; } f.value = ''; spoken?.(v, f.dataset.act); };
    f.addEventListener('click', () => { composing = true; }); f.addEventListener('focus', () => { if (composing && !f.value) { composing = false; catchUp(); } });
    f.addEventListener('change', done); f.addEventListener('input', () => { win.clearTimeout(t); t = later(done, 1200); });
  }
  let spoken = null;                           // what to do with the words he spoke or wrote
  win.addEventListener('focus', (e) => { if (e.target === window && composing) { composing = false; catchUp(); } });

  let pinched = -1e4;
  const act = (el) => { const now = performance.now(); if (now < guard) { guard = Math.max(guard, now + 400); return; } if (el) press?.(el.dataset.act, el); };
  win.addEventListener('keydown', (e) => {
    const k = e.key;
    if (k === 'Enter') {
      pinched = performance.now(); if (e.repeat) { e.preventDefault(); return; }
      if (lit?.tagName === 'INPUT') { if (pinched < guard) { e.preventDefault(); guard = Math.max(guard, pinched + 400); return; } composing = !lit.value; return; }   // the browser opens the composer
      e.preventDefault(); if (keys?.(k) !== true) act(lit); return;
    }
    if (!/^Arrow/.test(k)) return;
    if (composing) composing = false;
    e.preventDefault(); if (performance.now() < guard) return;
    if (keys?.(k) === true) return;
    if (k === 'ArrowRight' || k === 'ArrowDown') step(1); else step(-1);
    catchUp();
  });
  box.addEventListener('click', (e) => { if (performance.now() - pinched < 400) return; const el = e.target.closest?.('[data-act]'); if (!el) return; light(el); if (el.tagName !== 'INPUT') act(el); });   // a pinch can arrive as a bare click

  // ---------------------------------------------------------------- long text in pages of whole lines
  // flow: everything, one under another, in a frame that shows `high` of it at a time.
  function pager(frame, flow, high) {
    flow.style.transform = 'none'; frame.style.blockSize = `${high}px`;
    const zero = flow.getBoundingClientRect().top, rows = [], r = doc.createRange();
    const walk = document.createTreeWalker(flow, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const whole = n.parentElement.closest('.fact'); if (whole) { const b = whole.getBoundingClientRect(); rows.push([b.top - zero, b.bottom - zero]); continue; }
      if (!n.data.trim()) continue; r.selectNodeContents(n); const h = parseFloat(getComputedStyle(n.parentElement.closest('p,h3,div')).lineHeight);
      for (const b of r.getClientRects()) { if (!b.width) continue; const mid = (b.top + b.bottom) / 2 - zero; rows.push([mid - h / 2, mid + h / 2]); }
    }
    rows.sort((a, b) => a[0] - b[0]); const pages = [];
    for (const [a, b] of rows) { const p = pages.at(-1); if (p && b - p[0] <= high + 1) p[1] = Math.max(p[1], b); else if (!p || a >= p[1] - 6 || b > p[1] + 6) pages.push([p ? Math.max(a, p[1] - 6) : a, b]); }
    if (!pages.length) pages.push([0, 0]);
    let i = 0; const put = () => { flow.style.transform = `translateY(${(-pages[i][0]).toFixed(1)}px)`; frame.style.blockSize = `${Math.min(high, Math.ceil(pages[i][1] - pages[i][0] + 2))}px`; };
    put();
    return { get n() { return pages.length; }, get at() { return i; }, go(to) { const x = Math.max(0, Math.min(pages.length - 1, to)); if (x === i) return false; i = x; put(); return true; } };
  }
  const px = (n) => (n * (parseFloat(getComputedStyle(doc.documentElement).getPropertyValue('--los-u')) || 6)) / 6;

  // ---------------------------------------------------------------- hearing from the Mac
  let sub = null, down = 0, isOff = false;         // isOff: the Mac's last word was that it is switched off
  function follow(op, args, got) {
    sub?.end(); const me = { op, args, got, dead: false, stop: new AbortController(), end() { this.dead = true; this.stop.abort(); }, poke() { this.stop.abort(); this.stop = new AbortController(); } }; sub = me;
    const pause = (ms) => new Promise((ok) => later(ok, ms));
    (async () => {
      let v = '';
      while (!me.dead) {
        const stop = me.stop, t = performance.now(); let a = null;
        try { a = await send(op, { ...args(), v, wait: v ? HOLD : 0 }, { signal: stop.signal, ms: SLACK }); } catch { /* not reached */ }
        if (me.dead) return;
        if (stop.signal.aborted) { v = ''; continue; }
        if (!a) { v = ''; down++; if ((down > 1 && !isOff) || !navigator.onLine) lost(); await pause(Math.max(1200, 3000 - (performance.now() - t))); continue; }
        if (a.cut) { cutOff(); return; }
        if (a.off) { v = ''; down++; isOff = true; trouble('off', NOMAC, 'Claude is switched off on your Mac', 'Turn it on there to go on.'); await pause(4000); continue; }
        const back = down > 1 || screen.startsWith('trouble'); down = 0; isOff = false;
        if (!a.same) { v = a.v; me.last = a; got(a, back); } else if (back) got(me.last, back);
        await pause(80);
      }
    })();
  }
  const trouble = (id, icon, h, p) => draw(`trouble:${id}`, `<div class="gone"><div>${icon}<h1>${h}</h1><p>${p}</p></div></div>`, { cls: 'mid', lit: null });
  function lost() {
    if (composing || route().check) return;    // he is writing: his words come first, and say themselves if they don't get through
    const t = lastSeen(), d = t && new Date(t), when = t ? ` Last seen ${new Date().toDateString() === d.toDateString() ? '' : `${d.toLocaleDateString('en-US', { weekday: 'short' })} `}${d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}` : '';
    if (!navigator.onLine) trouble('net', NOMAC, 'No internet on your glasses', 'Claude carries on at your Mac.'); else trouble('mac', NOMAC, "Can't reach your Mac", `It may be asleep, offline or switched off.${when}`);
  }
  function cutOff() { sub?.end(); draw('trouble:cut', `<div class="gone"><div>${NOMAC}<h1>These glasses aren't connected any more</h1><p>To connect again, start at your Mac.</p></div></div><div class="foot">${btn('go', 'Connect', 'go')}</div>`, { cls: 'mid', press: connect }); }

  // ---------------------------------------------------------------- where he is
  let root = null;                             // the only session: Claude opened straight into it
  let list = null, chat = null, cursor = null, at = null;
  const route = () => win.history.state || {};
  function go() {
    spoken = null; const r = route();
    if (r.check) { check(); return; }
    const sid = r.sid || root; chat = null; cursor = null; at = null;
    if (sid) follow('look', () => ({ sid, seen: 1 }), (a) => { chat = a; look(sid); });
    else follow('list', () => ({}), rows);
  }
  win.addEventListener('popstate', () => { composing = false; const r = route(); if (!r.check && box.dataset.screen === 'check' && chat) { back(); return; } screen = ''; go(); });
  doc.addEventListener('visibilitychange', () => {   // at rest nothing is asked; a pinch that woke him answers nothing
    if (doc.hidden) { sub?.end(); return; }
    if (box.querySelector('.bar')) shut(); down = 0;
    if (sub?.dead && !screen.startsWith('trouble:cut') && !screen.startsWith('connect')) { if (route().check) return; const s = sub; follow(s.op, s.args, s.got); }
  });
  let held = false; function catchUp() { if (held && !composing) { held = false; if (chat) look(chat.sid || route().sid || root); } }

  // ---------------------------------------------------------------- the list
  const WORDS = { needs: 'Needs you', replied: 'Replied', working: 'Working', '': '' };
  function rows(a, back) {
    list = a.rows; if (screen !== 'list' && list.length === 1 && !list[0].only) { root = list[0].sid; screen = ''; go(); return; }
    if (!list.length) { draw('list:none', `${head('Claude Code')}<div class="gone"><div>${MAC}<h1>Nothing running on your Mac</h1><p>Open Claude Code there and it appears here.</p></div></div>`, { cls: 'mid', lit: null }); return; }
    // In place: he stays on the row he is on, and it stays where it is on the display.
    const on = screen === 'list' && lit?.dataset.sid, i = on ? list.findIndex((x) => x.sid === on) : -1;
    if (i >= 0 && list[0].sid !== on) { const [mine] = list.splice(i, 1), was = [...box.querySelectorAll('[data-sid]')].findIndex((e) => e === lit); list.splice(Math.min(was, list.length), 0, mine); }
    const age = (x) => (x.only || !x.at ? '' : `<em>${span(Date.now() - x.at)}</em>`), free = (x) => (x.free ? '<u>Doesn\'t ask</u>' : ''), word = (x) => (x.only ? 'Not connected' : WORDS[x.state]);
    const one = (x, k) => (x.active ? `<button type="button" class="card" data-act="open" data-sid="${esc(x.sid)}"><span class="k">${LAPTOP}Active session${free(x)}</span><span class="n"><b dir="auto">${esc(x.name)}</b><span>${word(x)}${age(x)}</span></span></button>`
      : `<button type="button" class="row ${x.state === 'needs' || x.state === 'replied' ? 'hot' : ''}" data-act="open" data-sid="${esc(x.sid)}">${MARK[x.state] || ''}<span class="nm"><b dir="auto">${esc(x.name)}</b>${free(x)}</span><span class="s">${word(x)}${age(x)}</span></button>`);
    const inner = list.map(one).join('');
    if (screen !== 'list') draw('list', `${head('Claude Code')}<div class="lane"><div id="cl-list">${inner}</div></div><p class="more" id="cl-more"></p>`, { press: (_, el) => open(el.dataset.sid), keys: (k) => { if (/Up|Down/.test(k)) { step(k === 'ArrowDown' ? 1 : -1); bring(); } return k !== 'Enter'; } });
    else if (doc.getElementById('cl-list').innerHTML !== inner) { doc.getElementById('cl-list').innerHTML = inner; lit = null; light(box.querySelector(`[data-sid="${CSS.escape(on || '')}"]`) || box.querySelector('[data-sid]')); }
    bring();
  }
  function bring() {                           // the lit row in view, and how many are below
    const lane = box.querySelector('.lane'), flow = doc.getElementById('cl-list'); if (!lane || !lit) return;
    const top = lit.offsetTop, h = lit.offsetHeight, high = lane.clientHeight, was = Number(flow.dataset.y) || 0, y = top < was ? (top < px(40) ? 0 : top) : top + h > was + high ? top + h - high : was;
    flow.dataset.y = y; flow.style.transform = `translateY(${-y}px)`;
    const n = [...flow.children].filter((e) => e.offsetTop + e.offsetHeight > y + high + 2).length; doc.getElementById('cl-more').textContent = n ? `${n} more` : '';
  }
  // The list's times move on by themselves, once a minute.
  win.setInterval(() => { if (screen === 'list' && list) rows({ rows: [...list] }); if (screen.startsWith('chat')) time(); }, 60000);
  function open(sid) { win.history.pushState({ sid }); screen = ''; go(); }

  // ---------------------------------------------------------------- a chat
  const drafts = () => getJson('claude:drafts') || {}, draft = (sid) => drafts()[sid];
  function keep(sid, d) { const all = drafts(); delete all[sid]; if (d) all[sid] = d; trySet('claude:drafts', JSON.stringify(Object.fromEntries(Object.entries(all).slice(-10)))); }
  // On its way: { sid, mid, text, st }. lost: it isn't in. unsure: the Mac didn't say. unknown: the Mac can't tell either.
  let sent = null; const failed = (x) => ['lost', 'unsure', 'unknown'].includes(x?.st);
  let told = 0;                                // the moment "Delivered" was first shown

  let past = ''; const toWork = () => { at = 'work'; cursor = null; past = chat?.turns.at(-1)?.rows.at(-1)?.id || ''; };   // watching Claude work, until it says the next thing
  const leaves = () => { const l = []; for (const t of chat.turns) { for (const r of t.rows) l.push({ id: r.id, t, r }); } const t = chat.turns.at(-1); if (t && !t.rows.length) l.push({ id: `${t.id}~`, t, r: null }); else if (t && !t.done && chat.busy && at === 'work' && t.rows.at(-1).id === past) l.push({ id: `${t.id}~`, t, r: null }); return l; };
  function look(sid) {
    if (route().check) { deliver(sid); return; }
    if (composing) { held = true; return; }
    if (chat.gone) { if (sid === root) root = null; draw('trouble:gone', `<div class="gone"><div>${MAC}<h1>This session has ended</h1><p>Go Back to see what is running.</p></div></div>`, { cls: 'mid', lit: null }); keep(sid, null); return; }
    if (chat.only) { draw('trouble:only', `<div class="gone"><div>${MAC}<h1>Not connected to this one</h1><p>It was open before your glasses were. Restart it on your Mac to read and reply.</p></div></div>`, { cls: 'mid', lit: null }); return; }
    deliver(sid);
    if (done && performance.now() < done) return;                                   // "Allowed once" is still up
    if (chat.req) { request(sid); return; }
    if (/^(yes|ask|own)/.test(screen) && !mineNow) { already(sid); return; }        // answered at the Mac while it was open here
    mineNow = false;
    if (chat.stuck) { draw(`stuck:${sid}`, `${head(chat.name, 'Needs you')}<div class="gone"><div>${MAC}<h1>This one can't reach your glasses</h1><p>${esc({ 'permission prompt': 'It is a request', 'input needed': 'Claude asks for something typed', 'dialog open': 'A menu is open', 'goal proposal': 'It is a goal to approve', 'sandbox request': 'It asks to use the network', 'worker request': "A helper asks for something" }[chat.stuck] || 'Claude waits for something')}. Answer it on your Mac.</p></div></div>`, { cls: 'mid', lit: null }); return; }
    page(sid);
  }
  // Follow his words: sent, waiting their turn, in, or not.
  function deliver(sid) {
    if (!sent || sent.sid !== sid) { const d = draft(sid); if (d?.mid && chat.mine?.mid === d.mid && chat.mine.st === 'delivered') keep(sid, null); return; }
    if (chat.mine?.mid === sent.mid) sent.st = chat.mine.st === 'taken' ? 'sent' : chat.mine.st;
    if (sent.st === 'delivered') { keep(sid, null); sent = null; told = performance.now(); toWork(); } else if (failed(sent)) { at = null; }
  }

  const foot = (sid) => { const d = draft(sid), wait = d && chat.mine?.mid === d.mid && ['sent', 'taken', 'next'].includes(chat.mine.st); return d && !wait ? `${btn('unsent', 'Your unsent reply', 'go')}` : field('reply', 'Reply'); };
  let pages = null, shownLeaf = '';
  function page(sid) {
    if (sent?.sid === sid) {
      if (failed(sent)) { win.clearTimeout(sent.t); words(sid, sent.st); return; }
      const next = sent.st === 'next'; frame(sid);
      working(next ? 'Claude will read this next' : 'Sending', next ? (chat.state === 'needs' ? 'It is waiting for an answer' : `Still working, ${span(Date.now() - chat.since).replace('now', 'less than a minute')}`) : '', sent.text); small(''); return;
    }
    frame(sid);
    const l = leaves(); let i = cursor ? l.findIndex((x) => x.id === cursor) : -1;
    if (i < 0) { i = l.length - 1; if (at !== 'work' && l[i] && !l[i].r && i > 0 && l[i].t.done) i--; }
    if (at === 'work' && l[i]?.r) at = null;
    const x = l[i];
    if (!x) { small(''); working(chat.busy ? 'Working' : 'Nothing said yet', chat.busy ? long(Date.now() - chat.since) : 'Your first words can come from here.', ''); return; }
    if (!x.r) { if (x.t.done) { cursor = x.id; body(x, `<p>${x.t.cut === 'aborted' ? 'Stopped before an answer.' : 'No answer came. Try again, or look at your Mac.'}</p>`); } else { cursor = null; if (at !== 'work') toWork(); shownLeaf = ''; working('Working', x.t.after || long(Date.now() - chat.since), x.t.you); small(told && performance.now() - told < 6000 ? `${TICK}Delivered` : ''); } return; }
    const newer = i < l.length - 1 && !!l.at(-1).r;
    cursor = x.id;
    const extra = x === l.at(-1) && x.t.after ? fact(PEN, x.t.after) : '';
    body(x, `${x.r.did ? fact(PEN, x.r.did) : ''}${reading(x.r.text)}${extra}`, newer); meta(newer);
  }
  function frame(sid) {
    if (draw(`chat:${sid}`, `${head(chat.name)}${chat.free ? '<p class="free">Doesn\'t ask</p>' : ''}<p class="asked" id="cl-you"></p><div class="pages" id="cl-pages"><div class="flow" id="cl-flow"></div></div><div class="work" id="cl-work" hidden></div><div class="foot" id="cl-foot"></div>`, { lit: null, keys: turn, press: (a) => { if (a === 'unsent') { win.history.pushState({ sid, check: 1 }); check(); } } })) { shownLeaf = ''; pages = null; }
    spoken = (v) => { keep(sid, { text: v, mid: name() }); win.history.pushState({ sid, check: 1 }); check(); };
    const f = doc.getElementById('cl-foot'), h = foot(sid); if (f.dataset.h !== h) { f.dataset.h = h; f.innerHTML = h; for (const e of f.querySelectorAll('input')) wire(e); light(f.firstElementChild); }
  }
  const name = () => b64url(crypto.getRandomValues(new Uint8Array(12)));
  const b64url = (u) => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_');
  const you = (t) => { const e = doc.getElementById('cl-you'), h = t ? `<b>You</b><span dir="auto">${esc(t.replace(/\s+/g, ' ').slice(0, 200))}</span>` : ''; if (e && e.innerHTML !== h) e.innerHTML = h; };
  function working(h, p, said) {
    you(said); doc.getElementById('cl-pages').hidden = true; const w = doc.getElementById('cl-work'); w.hidden = false;
    if (w.dataset.h !== h) { w.dataset.h = h; w.innerHTML = `${WORK}<h1>${esc(h)}</h1><p></p>`; } w.lastElementChild.textContent = p; w.classList.toggle('quiet', h === 'Nothing said yet');
    if (h === 'Working') { win.clearTimeout(beat); beat = later(() => { if (screen.startsWith('chat') && !w.hidden && w.dataset.h === 'Working') page(chat.sid); }, 1000); }
  }
  let beat = 0;
  function body(x, inside, newer) {
    you(x.t.you); doc.getElementById('cl-work').hidden = true; const f = doc.getElementById('cl-pages'), flow = doc.getElementById('cl-flow'); f.hidden = false;
    if (shownLeaf === x.id && flow.dataset.h === inside) return;
    const grew = shownLeaf === x.id, was = grew ? pages.at : 0; shownLeaf = x.id; flow.dataset.h = inside; flow.style.transition = 'none'; flow.innerHTML = inside;
    pages = pager(f, flow, px(324)); if (was) pages.go(was); if (fromEnd) { pages.go(1e6); fromEnd = false; } void flow.offsetWidth; flow.style.transition = '';
    if (!grew && !still()) { flow.classList.remove('in'); void flow.offsetWidth; flow.classList.add('in'); }
    meta(newer);
  }
  function meta(newer) { small(newer && pages.at === pages.n - 1 ? 'New below' : pages.n > 1 ? `${chat.busy ? MARK.working : ''}${pages.at + 1} of ${pages.n}` : chat.busy ? `${MARK.working}Working` : ''); }
  function time() { if (chat && !route().check && screen.startsWith('chat') && !composing) page(chat.sid); }
  let fromEnd = false;
  function turn(k) {
    const d = k === 'ArrowDown' ? 1 : k === 'ArrowUp' ? -1 : 0; if (!d) return k !== 'Enter';
    if (sent?.sid === chat.sid) return true;
    const l = leaves(); if (!doc.getElementById('cl-pages').hidden && pages?.go(pages.at + d)) { meta(l.at(-1)?.id !== cursor && !!l.at(-1)?.r); return true; }
    const i = cursor ? l.findIndex((x) => x.id === cursor) : l.length - 1, n = l[i + d];
    if (n) { cursor = n.id; if (n.r) at = null; fromEnd = d < 0; page(chat.sid); if (d > 0 && n === l.at(-1)) sub?.poke(); } else if (d > 0 && chat.busy && chat.turns.at(-1)?.rows.length && !chat.turns.at(-1).done) { toWork(); page(chat.sid); }
    return true;
  }

  // ---------------------------------------------------------------- his words, before they go
  function check() { const sid = route().sid || root; if (!draft(sid)) { win.history.back(); return; } words(sid, false); }
  const NOT = {
    lost: '<b>Not delivered</b>Your words are kept. They go only when you send them again.',
    unsure: "<b>Not sure it arrived</b>Your Mac didn't answer. Send again checks first, so it won't go in twice.",
    unknown: '<b>It may have arrived</b>Look at your Mac before you send again, or it could go in twice.',
  };
  function words(sid, failed) {
    const d = draft(sid) || sent, w = d.text;
    if (!draw(`${failed || 'check'}:${sid}:${d.mid}`, `${head('Your reply', esc(chat?.name || ''))}<div class="words ${w.length > 90 || (failed && w.length > 50) ? 'much' : ''}" id="cl-words"><div class="flow" id="cl-flow"><p dir="auto">${esc(w).replace(/\n/g, '<br>')}</p></div></div>${failed ? `<p class="lost">${NOT[failed]}</p>` : ''}<div class="foot">${btn('send', failed ? 'Send again' : 'Send', 'go')}${field('again', failed ? 'Change' : 'Again', '')}</div>`, {
      keys: (k) => { if (/Up|Down/.test(k)) { if (p.go(p.at + (k === 'ArrowDown' ? 1 : -1))) small(`${p.at + 1} of ${p.n}`); return true; } return false; },
      lit: failed === 'unknown' ? '[data-act="again"]' : undefined,        // it could go in twice: a stray pinch mustn't do that
      press: (a) => { if (a === 'send') post(sid); },
    })) return;
    box.dataset.screen = failed ? 'lost' : 'check';
    const p = pager(doc.getElementById('cl-words'), doc.getElementById('cl-flow'), px(failed ? 150 : 290)); if (p.n > 1) small(`1 of ${p.n}`);
    spoken = (v) => { keep(sid, { text: v, mid: name() }); if (sent?.sid === sid) sent = null; if (failed) { win.history.pushState({ sid, check: 1 }); } screen = ''; check(); };
  }
  function post(sid) {
    const d = draft(sid); if (!d || sent?.st === 'sent' && sent.sid === sid) return;
    const was = sent?.mid === d.mid ? sent.st : ''; if (sent) win.clearTimeout(sent.t);
    const mine = sent = { sid, mid: d.mid, text: d.text, st: 'sent' }, again = was === 'unknown' ? 1 : undefined; if (chat) delete chat.mine; toWork(); told = 0;
    const giveUp = async () => {
      if (sent !== mine || mine.st !== 'sent') return; let a = null; try { a = await send('stop', { sid, mid: d.mid }, { ms: 5000 }); } catch { /* not reached */ }
      if (sent !== mine || mine.st !== 'sent') return; mine.st = a?.st || 'unsure'; if (chat && a?.st) chat.mine = { mid: d.mid, st: a.st };
      if (a?.st === 'delivered' && !route().check && chat) { look(sid); return; }
      if (!route().check && chat) { screen = ''; page(sid); } };
    mine.t = later(giveUp, SEND_BY);
    send('say', { sid, mid: d.mid, text: d.text, again }, { ms: 12000 }).then((a) => {
      if (sent !== mine) return; if (a.st && mine.st === 'sent') mine.st = a.st === 'taken' ? 'sent' : a.st; if (!a.st) mine.st = a.gone ? 'unsure' : 'lost';
      if (!route().check && chat && !chat.gone) look(sid);
    }, () => {});                              // no answer: what the chat says next, or the check after 15 s, decides
    if (route().check) win.history.back(); else back();
  }
  function back() { const sid = route().sid || root; screen = ''; if (sub?.dead || !sub) go(); else look(sid); }

  // ---------------------------------------------------------------- yes or no
  let done = 0, mineNow = false;               // until when the answer he gave stays on show; it was he who answered
  function request(sid) {
    const r = chat.req; if (r.questions) { questions(sid, r); return; }
    if (screen === `yes:${r.rid}`) return;
    const care = !!r.mark, plan = r.plan !== undefined;
    draw(`yes:${r.rid}`, `${head(chat.name, 'Needs you')}${care ? `<p class="risk">${CARE}${esc(r.mark)}</p>` : ''}<div class="ask"><p class="kind"><span>${esc(r.kind)}</span><em id="cl-count"></em></p>
      <div class="cmd ${plan ? 'plan' : ''}"><div class="hole" id="cl-hole"><div class="flow" id="cl-flow">${plan ? reading(r.plan) : `<p dir="ltr">${r.what ? pieces(r.what) : 'No details were given'}</p>`}</div></div></div>
      <p class="said" id="cl-said"></p></div><div class="bar"></div><div class="foot big">${btn('deny', 'Deny')}${btn('allow', 'Allow', 'go')}${r.always ? btn('always', 'Always', 'go') : ''}</div>`, {
      care, press: (a) => reply(sid, r, a), keys: (k) => { if (/Up|Down/.test(k)) { if (p.go(p.at + (k === 'ArrowDown' ? 1 : -1))) count(); return true; } later(says, 0); return false; },
    });
    const said = doc.getElementById('cl-said'), hole = doc.getElementById('cl-hole'), flow = doc.getElementById('cl-flow'), space = px(care ? 214 : 262);
    const says = () => { said.innerHTML = lit?.dataset.act === 'always' ? `<b>Always allows</b><span>${esc(r.always)}</span>` : [r.note ? `<strong>${esc(r.note)}</strong>` : '', r.said ? `<b>Claude says</b><span dir="auto">${esc(r.said)}</span>` : r.helper ? '<b>Asked by one of Claude\'s helpers</b>' : ''].join(''); };
    for (const w of flow.querySelectorAll('.w')) if (w.offsetWidth > hole.clientWidth) w.className = 'x';   // wider than thought: it must never be cut off
    says(); const line = parseFloat(getComputedStyle(flow.firstElementChild || flow).lineHeight), pad = px(44), room = r.note ? px(112) : r.said || r.helper || r.always ? px(76) : 0;
    let lines = Math.floor((space - pad - room) / line); if (flow.offsetHeight > lines * line + 2 && !r.note && !r.always && !plan) { lines = Math.floor((space - pad) / line); said.hidden = true; } if (plan) { lines = Math.floor((space - pad) / line); said.hidden = true; }
    const p = pager(hole, flow, Math.max(1, lines) * line), count = () => { doc.getElementById('cl-count').textContent = p.n > 1 ? `${p.at + 1} of ${p.n}` : ''; }; count(); if (p.n > 1) hole.parentElement.style.minBlockSize = `${Math.max(1, lines) * line + pad}px`;
    shut();
  }
  async function reply(sid, r, how, answers) {
    if (answering) return; answering = true; mineNow = true; let a = null;
    lit?.classList.add('in');
    try { a = await send('answer', { sid, rid: r.rid, act: how, answers }, { ms: 6000 }); } catch { /* not certain: ask the Mac what is still open */ }
    answering = false; if (chat?.sid !== sid || route().check) return;
    if (a?.done) {
      const no = how === 'deny', word = { deny: 'Denied', allow: r.plan !== undefined ? 'Approved' : 'Allowed once', always: 'Allowed from now on', pick: 'Answered' }[how];
      result(no ? NO : RING, word, r.what && !r.questions ? `<code dir="ltr">${esc(r.what.split('\n')[0].slice(0, 60))}</code><br>` : '', no ? 'Claude knows' : 'Claude is carrying on', no); return;
    }
    if (a?.gone) { already(sid); return; }
    if (a?.cut) { cutOff(); return; }
    mineNow = false; screen = ''; if (!a) lost(); else request(sid); sub?.poke();
  }
  let answering = false;
  function result(icon, h, what, p, no) {
    draw(`done:${Math.random()}`, `<div class="gone done ${no ? 'no' : ''}"><div>${icon}<h1>${h}</h1><p>${what}${p}</p></div></div>`, { cls: 'mid', lit: null }); done = performance.now() + 1500; toWork(); if (chat) delete chat.req;
    later(() => { done = 0; screen = ''; mineNow = true; if (chat && !route().check) look(chat.sid); sub?.poke(); }, 1520);
  }
  const already = () => { mineNow = true; result(RING, 'Already answered', '', 'It was answered at your Mac', true); };

  // ---------------------------------------------------------------- Claude's questions: nothing is picked for him
  let asked = null;                            // { rid, i, answers, on: Set }
  function questions(sid, r) {
    if (asked?.rid !== r.rid) asked = { rid: r.rid, i: 0, answers: [], on: new Set() };
    const q = r.questions[asked.i]; if (!q) return; const id = `ask:${r.rid}:${asked.i}`; if (screen === id || screen === `own:${r.rid}`) return;
    const n = r.questions.length;
    draw(id, `${head(chat.name, n > 1 ? `Question ${asked.i + 1} of ${n}` : 'Question')}<div class="lane quest"><div id="cl-list"><p class="qq" dir="auto">${esc(q.q)}</p>${q.options.map((x, k) => `<button type="button" class="opt" data-act="pick" data-k="${k}" aria-pressed="false"><b dir="auto">${q.many ? '<i class="tick"></i>' : ''}${esc(x.l)}</b>${x.d ? `<span dir="auto">${esc(x.d)}</span>` : ''}</button>`).join('')}${q.many ? '<button type="button" class="opt" data-act="done"><b>Done</b></button>' : ''}<input type="text" class="opt" data-act="own" placeholder="Say something else" aria-label="Say something else" autocomplete="off"></div></div><p class="more" id="cl-more"></p><div class="bar low"></div>`, {
      lit: null, keys: (k) => { if (/^Arrow/.test(k)) { if (!lit) { if (k === 'ArrowDown' || k === 'ArrowRight') light(box.querySelector('[data-act]')); } else step(k === 'ArrowDown' || k === 'ArrowRight' ? 1 : -1); bring(); return true; } return !lit; },
      press: (a, el) => { if (a === 'pick') { const k = Number(el.dataset.k); if (q.many) { asked.on.has(k) ? asked.on.delete(k) : asked.on.add(k); el.setAttribute('aria-pressed', asked.on.has(k)); } else next(sid, r, [k]); } else if (a === 'done' && asked.on.size) next(sid, r, [...asked.on].sort((x, y) => x - y)); },
    });
    lit = null; const lane = box.querySelector('.lane'), flow = doc.getElementById('cl-list'); doc.getElementById('cl-more').textContent = flow.offsetHeight > lane.clientHeight + 2 ? 'More below' : '';
    spoken = (v) => own(sid, r, v); shut();
  }
  function own(sid, r, v) {                    // his own words, checked before they go
    draw(`own:${r.rid}`, `${head('Your answer', esc(chat.name))}<div class="words ${v.length > 90 ? 'much' : ''}" id="cl-words"><div class="flow" id="cl-flow"><p dir="auto">${esc(v)}</p></div></div><div class="foot">${btn('send', 'Send', 'go')}${field('again', 'Again', '')}</div>`, { anew: true, keys: (k) => /Up|Down/.test(k) && (p.go(p.at + (k === 'ArrowDown' ? 1 : -1)), true), press: (a) => { if (a === 'send') next(sid, r, v); } });
    const p = pager(doc.getElementById('cl-words'), doc.getElementById('cl-flow'), px(290)); spoken = (w) => own(sid, r, w);
  }
  function next(sid, r, a) { asked.answers[asked.i] = a; if (asked.i + 1 < r.questions.length) { asked.i++; asked.on = new Set(); screen = ''; questions(sid, r); } else reply(sid, r, 'pick', asked.answers); }

  // ---------------------------------------------------------------- connecting, once
  const NAMES = [['macbook-air', 'MacBook Air'], ['macbook-pro', 'MacBook Pro'], ['macbook', 'MacBook'], ['imac', 'iMac'], ['mac-mini', 'Mac Mini'], ['mac-studio', 'Mac Studio'], ['mac-pro', 'Mac Pro'], ['mac', 'Mac']], NUM = ['', ...Array.from({ length: 19 }, (_, i) => `${i + 1}`)], HEX = ['', ...'0123456789abcdef'], DIG = [...'0123456789'];
  function wheels(sets, first, show, ok) {     // up and down change, left and right move, a pinch goes on and at the end is yes
    const v = sets.map(() => 0); let i = 0; const draw2 = () => { doc.getElementById('cl-dial').innerHTML = show(v, i); };
    draw2(); return (k) => {
      if (k === 'ArrowUp') v[i] = (v[i] + 1) % sets[i].length; else if (k === 'ArrowDown') v[i] = (v[i] + sets[i].length - 1) % sets[i].length;
      else if (k === 'ArrowRight') i = Math.min(sets.length - 1, i + 1); else if (k === 'ArrowLeft') i = Math.max(0, i - 1);
      else if (k === 'Enter') { if (i === sets.length - 1 || (i > first && sets[i][v[i]] === '')) { ok(v.map((n, j) => sets[j][n])); return true; } i++; }
      draw2(); return true;
    };
  }
  const cell = (t, on, cls = '') => `<b class="${on ? 'at' : ''} ${cls}">${t === '' ? '<i>·</i>' : esc(t)}</b>`;
  function connect() {
    sub?.end(); const given = decodeURIComponent(location.hash.slice(1)).toLowerCase();
    draw('connect:start', `<div class="gone"><div>${MAC}<h1>Connect to your Mac</h1><p>Start it there. It shows which Mac to pick, and a code.</p></div></div><div class="foot">${btn('go', 'Pick it', 'go')}${field('write', 'Write it', '')}</div>`, { cls: 'mid', press: () => (isHost(given) ? find(given) : where()) });
    spoken = (v) => { const h = v.toLowerCase().replace(/^https?:\/\//, '').replace(/\s+/g, '').replace(/\/.*$|\.$/g, ''); if (isHost(h)) find(h); else where("That isn't an address"); };
  }
  function where(wrong) {
    draw('connect:where', `${head(wrong || 'Which Mac?')}<div class="dial" id="cl-dial"></div><p class="how">Pick what your Mac shows. Up and down change it, right goes on. Pinch when done.</p>`, { anew: true, lit: null });
    keys = wheels([NAMES.map((x) => x[0]), NUM, ...Array(8).fill(HEX)], 1, (v, i) => `<p>${cell(NAMES[v[0]][1], i === 0, 'wide')}${cell(NUM[v[1]] || 'no number', i === 1, NUM[v[1]] ? '' : 'none')}</p><p>${v.slice(2).map((n, j) => cell(HEX[n], i === j + 2)).join('')}</p>`, (p) => find(`${p[0]}${p[1] ? `-${p[1]}` : ''}.tail${p.slice(2).join('')}.ts.net`));
  }
  async function find(h) {
    draw('connect:find', `<div class="work alone">${WORK}<h1>Looking for your Mac</h1></div>`, { cls: 'mid', lit: null });
    const ok = await there(h); if (screen !== 'connect:find') return;
    if (ok) code(h); else if (!navigator.onLine) lost(); else where('No Mac there');
  }
  function code(h, wrong) {
    draw('connect:code', `${head(wrong ? "That code didn't work" : 'Found it. The code?')}<div class="dial six" id="cl-dial"></div><p class="how">${wrong ? 'Look at your Mac again. After five wrong tries it stops.' : 'Up and down change it, right goes on. Pinch when done.'}</p>`, { anew: true, lit: null });
    keys = wheels(Array(6).fill(DIG), 9, (v, i) => `<p>${v.map((n, j) => cell(DIG[n], i === j)).join('')}</p>`, (p) => join(h, p.join('')));
  }
  async function join(h, c) {
    draw('connect:join', `<div class="work alone">${WORK}<h1>Connecting</h1></div>`, { cls: 'mid', lit: null }); let ok = false;
    try { ok = await pair(h, c); } catch (e) { if (screen !== 'connect:join') return; draw('trouble:key', `<div class="gone"><div>${NOMAC}<h1>${/Quota|Security|Invalid|Unknown/.test(e?.name) ? "Couldn't keep a key" : "Can't reach your Mac"}</h1><p>Nothing was connected.</p></div></div><div class="foot">${btn('go', 'Try again', 'go')}</div>`, { cls: 'mid', press: () => code(h) }); return; }
    if (screen !== 'connect:join') return; if (!ok) { code(h, true); return; }
    draw('connect:done', `<div class="gone done"><div>${RING}<h1>Connected</h1><p>You won't need to do this again</p></div></div>`, { cls: 'mid', lit: null }); later(() => { screen = ''; go(); }, 1600);
  }

  // ---------------------------------------------------------------- start
  box.innerHTML = head('Claude Code');
  ready.then(() => {
    if (!box.isConnected) return; afresh(); if (!connected()) { connect(); return; }
    timers.push(later(() => { if (!screen) draw('hold', `<div class="work alone">${WORK}<h1>Connecting</h1></div>`, { cls: 'mid', lit: null }); }, 900)); go();
  });
} }];
