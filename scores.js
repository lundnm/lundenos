// Scores: his usual teams' games one pinch away, any other by saying it, and one game up close.
// Run by scope.js like an app, so leaving stops everything here. What he follows, and how it stands, is in
// scores-feed.js, which Home's line reads too. Names and schedules are in scores-find.js, fetched when Scores opens.
import { get, getJson, refused, trySet } from './data.js';
import { G, LEAGUES, MIN, again, ask, date, day, drop, games, his, hour, now, read, track, trouble, watch } from './scores-feed.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const svg = (inner, w = 4) => `<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
const PLUS = svg('<path d="M24 9v30M9 24h30"/>'), TICK = svg('<path d="M9 25l10 10 20-22"/>', 5), CARE = svg('<path d="M24 7L43 40H5z"/><path d="M24 19v10M24 34.6v.1"/>'), VOICE = svg('<path d="M24 6v36M14 15v18M34 15v18M5 21v6M43 21v6"/>'), ON = '<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="9" fill="currentColor"/></svg>';
const BALL = svg('<path d="M7 41C4 25 23 4 41 7c3 16-16 37-34 34z"/><path d="M18 30l12-12M20 23l5 5M25 18l5 5"/>', 3.4);
const OLD = 3 * MIN, SAID = 'scores:said';

let composing = false; export const busy = () => composing; export const leave = () => again();
export const html = '<main class="sc" aria-label="Scores"><div data-sl-host hidden></div><p class="clock" id="sc-clock"></p><section id="sc"></section></main>';
export const scripts = [{ shared: 'status-line', data: { key: 'scores' } }, { run() {
  const win = this, doc = win.document, $ = (id) => doc.getElementById(id), box = $('sc'), later = (f, ms) => win.setTimeout(f, ms), still = () => win.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const names = import('./scores-find.js'); names.catch(() => {});
  let F = null, gone = false; composing = false; again();

  // ---------------------------------------------------------------- one screen at a time
  let screen = '', keysOf = null, press = null, guard = 0, lit = null, pinched = -1e4, stream = null;
  function draw(name, inside, o = {}) {
    screen = name; keysOf = o.keys || null; press = o.press || null; composing = false; stream = null; guard = performance.now() - pinched < 100 ? performance.now() + 450 : 0;
    box.className = o.cls || ''; box.innerHTML = inside; box.dataset.screen = name; if (!still() && !o.calm) { box.style.animation = 'none'; void box.offsetWidth; box.style.animation = ''; }
    for (const f of box.querySelectorAll('input')) wire(f); if (o.lit !== null) light(box.querySelector(o.lit || '[data-act]')); for (const ms of [80, 350, 900]) later(grab, ms);
  }
  const shell = (el) => el?.closest('.fld') || el;
  function light(el) { shell(lit)?.classList.remove('lit'); lit = el; if (!el) { box.tabIndex = -1; box.focus({ preventScroll: true }); return; } shell(el).classList.add('lit'); if (doc.activeElement !== el) el.focus({ preventScroll: true }); }
  // On his glasses the focus can be dropped as a screen opens, and then a pinch lands on nothing (as in Books): what is lit takes it back.
  const grab = () => { if (lit?.isConnected && !composing && doc.activeElement !== lit) lit.focus({ preventScroll: true }); };
  const step = (d) => { const l = [...box.querySelectorAll('.foot [data-act]')], n = l[l.indexOf(lit) + d]; if (n) light(n); };
  const btn = (act, words, cls = '') => `<button type="button" class="btn ${cls}" data-act="${act}">${words}</button>`;
  // Only a text field opens the glasses' composer, so what opens it is one: its words lie under it.
  const field = (cls, inside, say) => `<span class="fld ${cls}">${inside}<input type="text" data-act="say" aria-label="${esc(say)}" autocomplete="off" spellcheck="false"></span>`;
  function wire(f) {
    let t = 0, last = '', at = -1e4;
    const got = (end) => {
      win.clearTimeout(t); composing = false; const v = f.value.trim(); if (!v || (v === last && performance.now() - at < 1500)) { f.value = ''; return; }
      trySet(SAID, JSON.stringify({ t: v, at: now() })); if (!end) { t = later(() => got(true), 1200); return; } last = v; at = performance.now(); f.value = ''; find(v);
    };
    f.addEventListener('click', () => { composing = true; }); f.addEventListener('focus', () => { composing = false; });
    f.addEventListener('change', () => got(true)); f.addEventListener('input', () => got(false));
  }
  win.addEventListener('focus', (e) => { if (e.target === window) composing = false; });
  const act = (el) => { if (performance.now() < guard || !el) return; press?.(el.dataset.act, el); };
  win.addEventListener('keydown', (e) => {
    const t = performance.now();
    if (e.key === 'Enter') { if (e.repeat) { e.preventDefault(); return; } pinched = t; if (lit?.tagName === 'INPUT') { if (t < guard) e.preventDefault(); else { grab(); composing = true; } return; } e.preventDefault(); act(lit); return; }
    if (!/^Arrow/.test(e.key)) return; composing = false; touched = true; e.preventDefault(); if (e.repeat && !stream) return;
    if (stream && /Up|Down/.test(e.key)) stream.put(undefined, stream.at + (e.key === 'ArrowDown' ? 1 : -1)); else keysOf?.(e.key); grab();
  });
  box.addEventListener('click', (e) => { if (performance.now() - pinched < 400) return; const el = e.target.closest?.('[data-act]'); if (!el) return; pinched = performance.now() - 400; light(el); if (el.tagName !== 'INPUT') act(el); });   // a pinch can arrive as a bare click

  // A pinch as a bare click that lands on nothing is a pinch on what is lit.
  win.addEventListener('click', (e) => { if (performance.now() - pinched < 400 || performance.now() < guard || !lit?.isConnected || e.target.closest?.('[data-act]')) return; if (lit.tagName === 'INPUT') { grab(); lit.click(); } else { pinched = performance.now() - 400; act(lit); } });

  // A list that moves under him: the lit row keeps its place, the others pass. Items keep their order while the screen shows.
  function flow(lane, body, above = 1) {
    const els = new Map(); let items = [], at = 0;
    return {
      get at() { return at; }, get item() { return items[at]; }, get items() { return items; }, el: (k) => els.get(k),
      put(next = items, i = at) {
        items = next; at = Math.max(0, Math.min(items.length - 1, i)); const fresh = [];
        for (const [j, it] of items.entries()) {
          const h = body(it); let e = els.get(it.k); if (!e) { e = doc.createElement('div'); els.set(it.k, e); lane.append(e); fresh.push(e); }
          if (e._h !== h) { const was = [...e.querySelectorAll('.nu b')].map((b) => b.textContent); e._h = h; const mine = lit && e.contains(lit); e.innerHTML = h; for (const f of e.querySelectorAll('input')) wire(f); if (mine) lit = null; e.querySelectorAll('.nu b').forEach((b, n) => { if (was.length ? was[n] !== b.textContent : !fresh.includes(e)) roll(b); }); }
          e.className = `it ${j === at ? 'on' : ''}`;
        }
        for (const [k, e] of els) if (!items.some((x) => x.k === k)) { e.remove(); els.delete(k); }
        const tall = items.map((x) => els.get(x.k).offsetHeight), sum = (a, z) => tall.slice(a, z).reduce((p, q) => p + q, 0); let y = -sum(0, Math.max(0, at - above));
        const room = lane.clientHeight, all = sum(0, tall.length); y = Math.min(0, Math.max(y, Math.min(0, room - all - px(14)))); if (y + sum(0, at + 1) > room) y = room - sum(0, at + 1) - px(14);
        lane.classList.toggle('cut', y < -1);
        items.forEach((x, j) => { const e = els.get(x.k); if (fresh.includes(e)) e.style.transition = 'none'; e.style.transform = `translateY(${y.toFixed(1)}px)`; y += tall[j]; });
        if (fresh.length) { void lane.offsetWidth; for (const e of fresh) e.style.transition = ''; }
        const b = els.get(items[at].k).querySelector('[data-act]'); if (b !== lit || doc.activeElement !== b) light(b);
      },
    };
  }
  const px = (n) => (n * (parseFloat(getComputedStyle(doc.documentElement).getPropertyValue('--los-u')) || 6)) / 6;
  // A number that changed turns over, like a card on an old scoreboard.
  const roll = (b) => { if (!still()) b.animate?.([{ transform: 'perspective(200px) rotateX(-88deg)', color: 'rgb(190,255,80)' }, { transform: 'perspective(200px) rotateX(12deg)', color: 'rgb(190,255,80)', offset: 0.6 }, { transform: 'none' }], { duration: 620, easing: 'ease-out' }); };

  // ---------------------------------------------------------------- where he is
  const route = () => win.history.state || {}, to = (v, k) => { win.history.pushState({ v, k }); go(); };
  let leaving = 0, lightOn = null;             // about to go back by itself; what to light on the first screen
  function go() { win.clearTimeout(leaving); if (screen === 'game') lightOn = onK; const { v, k } = route(); if (v === 'game' && rec(k)) one(k); else if (v === 'found' && found) show(); else if (v) win.history.back(); else today(); }
  win.addEventListener('popstate', go);

  // ---------------------------------------------------------------- games: what he follows, and others we have seen today
  const seen = new Map(), mine = new Map(); let usual = null, usualBad = false, touched = false;       // k -> record; k -> one he follows; his seven teams' games today
  function gather() { mine.clear(); for (const g of games()) { mine.set(g.k, g); seen.set(g.k, g); } }
  const rec = (k) => mine.get(k) || seen.get(k), st = (g) => g.s?.st || 'pre', over = (g) => st(g) === 'post' || st(g) === 'off';
  gather();
  const feed = watch(win, () => refresh());
  // 4 am with Scores open: yesterday's games go. Not while he is speaking into a field; the next minute will do.
  function newDay() {
    if (dayWas === day() || composing) return false; dayWas = day(); usual = null; seen.clear(); facts.clear(); found = null; gather();
    if (screen === 'today') { today(); return true; } if (route().v === 'found') { stream = null; win.history.back(); return true; } return false;
  }
  function refresh() { if (gone || newDay()) return; gather(); if (stream) { if (screen === 'today') { const have = new Set(stream.items.map((i) => i.k)); const more = [...mine.keys()].filter((k) => !have.has(k)).map((k) => ({ k, g: 1 })); const l = [...stream.items.filter((i) => !i.g || rec(i.k)), ...more]; stream.put(l, Math.max(0, l.indexOf(stream.item))); say(); } else stream.put(); } else if (screen === 'game') paint(); }
  win.addEventListener('storage', (e) => { if (/scores:g:|scores-/.test(e.key || '')) { refresh(); feed.again(); } });
  doc.addEventListener('visibilitychange', () => { if (doc.hidden) { feed.hush(); return; } composing = false; refresh(); feed.go(); });
  win.addEventListener('pagehide', () => { gone = true; feed.hush(); });
  let dayWas = day();
  const sl = $('status-line'), clock = $('sc-clock');
  const tick = () => { const s = win.statusLine.state(), h = `${esc(s.time.split(' ')[0])}${s.temp ? `<i class="${esc(s.state || '')}">${esc(s.temp)}</i>` : ''}`; if (clock.innerHTML !== h) clock.innerHTML = h; };
  tick(); new win.MutationObserver(() => { tick(); refresh(); }).observe(sl, { childList: true, characterData: true, subtree: true, attributes: true });

  // How a game stands, in words: [first line, second line, 'old' when it can't be trusted to be now]
  const ago = (g) => { const m = Math.floor((now() - g.s.at) / MIN); return m < 90 ? `${m} min ago` : `${Math.round(m / 60)} hours ago`; };
  function words(g, follows) {
    const s = st(g), sport = LEAGUES[g.l].s; if (s === 'pre') return [g.s?.t || (g.at > now() ? (g.tv ? hour(g.at) : 'Time not set') : g.tv ? 'Starting' : 'Time not set'), sport];
    if (s === 'in' && !follows) return ['On now', sport]; if (s === 'in' && now() - g.s.at >= OLD) return [ago(g), sport, 'old']; return [s === 'post' ? g.s.t.split(', ')[0] : g.s.t, s === 'post' && g.s.t.includes(', ') ? g.s.t.split(', ')[1].replace(/^./, (c) => c.toUpperCase()) : sport];
  }
  function row(k, plus) {
    const g = rec(k), f = mine.has(k), s = st(g), [x, y] = his(g), w = words(g, f), n = [g.s?.[x], g.s?.[y]], pts = n[0] != null && n[1] != null && (f || s === 'post'), lead = pts && n[0] !== n[1] ? (n[0] > n[1] ? 0 : 1) : -1;
    const mark = !f && plus ? `<i class="mk add">${PLUS}</i>` : f && s === 'in' ? `<i class="mk on ${w[2] || ''}">${ON}</i>` : f ? `<i class="mk ok">${TICK}</i>` : '<i class="mk"></i>';
    return `<button type="button" class="row gm ${s} ${f ? 'mine' : ''}" data-act="${!f && plus ? 'follow' : 'game'}" aria-label="${esc(`${!f && plus ? 'Track ' : ''}${g[x][1]}${pts ? ` ${n[0]}` : ''}, ${g[y][1]}${pts ? ` ${n[1]}` : ''}, ${w[0]}, ${w[1]}`)}">${mark}<span class="tm">${[x, y].map((z, i) => `<b class="${lead === 1 - i ? 'less' : ''}">${esc(g[z][1])}</b>`).join('')}</span>${pts ? `<span class="nu">${n.map((v, i) => `<b class="${lead === 1 - i ? 'less' : ''}">${v}</b>`).join('')}</span>` : ''}<span class="wh ${w[2] || ''}"><b>${esc(w[0])}</b><small>${esc(w[1])}</small></span></button>`;
  }

  // ---------------------------------------------------------------- the first screen: his usual teams, Track, today's games
  const kept = () => { const s = getJson(SAID); return s?.t && s.at && day(s.at) === day() ? s.t : ''; };
  const TRACK = () => field('row trk', `<i class="mk">${VOICE}</i><b>Track</b><small>Say your teams</small>`, 'Track: say or write your teams');
  function today() {
    gather(); touched = false;
    draw('today', '<div class="head"><span class="t">Today</span><small id="sc-small"></small></div><div class="lane" id="sc-lane"></div>', { lit: null, press(a) {
      const k = stream.item.k;
      if (a === 'game') { to('game', k); return; } if (a === 'again') { find(kept()); return; } if (a !== 'follow') return;
      if (!follow(k)) return; guard = performance.now() + 320; const all = stream.items, free = (i) => i.u && !mine.has(i.k) && !over(rec(i.k)); let n = all.findIndex((i, j) => j > stream.at && free(i)); if (n < 0) n = all.findIndex(free); if (n < 0) n = all.findIndex((i) => i.k === '+'); stream.put(all, n);
    } });
    stream = flow($('sc-lane'), (i) => (i.k === '+' ? TRACK() + (stream && stream.items.length > 1 ? '' : '<p class="eg">Like \u201cUNC basketball, the Chiefs and Atlanta United\u201d</p>') : i.k === 'again' ? `<button type="button" class="row two" data-act="again"><i class="mk care">${CARE}</i><b>Try again</b><small>\u201c${esc(kept())}\u201d</small></button>` : row(i.k, i.u)));
    order(true); if (!usual) load(); say();
  }
  function order(fresh) {
    const sort = (g) => (st(g) === 'in' ? 0 : st(g) === 'pre' ? 1 : 2), u = (usual || []).filter((k) => !mine.has(k)), first = u.filter((k) => !over(rec(k))).map((k) => ({ k, g: 1, u: 1 })), last = u.filter((k) => over(rec(k))).map((k) => ({ k, g: 1 }));
    const track0 = [...(kept() ? [{ k: 'again' }] : []), { k: '+' }], follows = [...mine.values()].sort((a, b) => sort(a) - sort(b) || a.at - b.at).map((g) => ({ k: g.k, g: 1 }));
    let l, i = 0;
    if (fresh || !touched) { l = [...first, ...track0, ...follows, ...last]; if (lightOn) { i = Math.max(0, l.findIndex((x) => x.k === lightOn)); lightOn = null; } }
    else { const have = new Set(stream.items.map((x) => x.k)); l = [...stream.items]; const p = l.findIndex((x) => x.k === '+') + 1; l.splice(Math.max(p, stream.at + 1), 0, ...first.filter((x) => !have.has(x.k))); l.push(...last.filter((x) => !have.has(x.k))); i = stream.at; }   // he is moving already: nothing above him changes
    const was = stream.item?.k; stream.put(l, i); stream.put(); if (!fresh && was !== stream.item.k) guard = Math.max(guard, performance.now() + 320);
  }
  function say(t) { const e = $('sc-small'); if (!e || screen !== 'today') return; const stale = [...mine.values()].some((g) => st(g) === 'in' && now() - g.s.at > MIN), bad = refused(G).length ? 'Not saved. Storage is full.' : (stale && trouble()) || usualBad ? (trouble() === 'line' || usualBad === 'line' ? 'No connection' : 'Can\u2019t get scores') : ''; e.textContent = t || bad || (usual ? '' : 'Looking\u2026'); e.className = bad ? 'care' : ''; }
  function follow(k) { const g = rec(k), ok = track(g, g.s); gather(); if (!ok) { say('Not saved. Storage is full.'); return false; } feed.again(); return true; }
  async function load() {                      // his seven teams: today's games, asked once a day
    let bad = 0, line = false; const out = [], d = day();
    try {
      F ||= await names; const got = await Promise.all(F.USUAL.map((t) => F.schedule(t).then((r) => [t, r], (e) => { bad++; line ||= !!e.line; return null; })));
      for (const x of got) if (x) for (const g of x[1].g) if (!out.includes(`${g.l}:${g.id}`)) { const r = F.record(g, x[0]); out.push(r.k); if (!seen.has(r.k)) seen.set(r.k, { ...r, s: F.known(g) || undefined }); }
      await Promise.all(out.map((k) => peek(k)));
    } catch { bad = 7; }
    if (gone || d !== day()) return; usual = out.sort((a, b) => rec(a).at - rec(b).at); usualBad = bad ? (line ? 'line' : 'feed') : false; if (screen === 'today') { order(false); say(); } if (bad) later(() => { if (!gone && usualBad) load(); }, MIN);
  }
  // One that should have begun: is it on, or over? Its score shows only once he follows it, because only then is it kept fresh.
  async function peek(k) { const g = rec(k); if (mine.has(k) || over(g) || g.at > now()) return; try { const s = read(await ask(`${g.l}/scoreboard/${g.id}`), g); if (s) seen.set(k, { ...g, s: { ...s, at: now() } }); } catch { /* its starting time will do */ } }

  // ---------------------------------------------------------------- what he said
  let found = null;                            // [{ words, lost } or { words, near, city, teams: [{ t, r, bad }] }]
  async function find(text) {
    const say0 = found && route().v === 'found' ? found : [], mineNow = found = say0.filter((f) => !f.lost && !f.fails);
    if (route().v !== 'found') win.history.pushState({ v: 'found' });
    draw('look', '<div class="gone"><div><h1>Looking\u2026</h1></div></div>', { cls: 'mid', lit: null }); light(null);
    try { F ||= await names; } catch { F = await import('./scores-find.js').catch(() => null); if (!F) { lost(text, 'line'); return; } }
    const heard = F.hear(text).slice(0, 14).map((h) => (h.lost ? h : { ...h, many: !h.city && h.teams.length > 10, teams: h.teams.map((t) => ({ t })) })), list = [...new Set(heard.flatMap((h) => (h.lost || h.many ? [] : h.teams)))];
    if (found !== mineNow || route().v !== 'found') return;
    found = [...mineNow, ...(heard.length ? heard : [{ words: text, lost: true }])]; const h1 = box.querySelector('h1'); if (h1 && list.length) h1.insertAdjacentHTML('afterend', `<p>${heard.filter((h) => !h.lost).map((h) => esc(h.teams.length === 1 ? F.title(h.teams[0].t) : h.words)).join('<br>')}</p>`);
    const mineList = found, all = Promise.all(list.map((x) => F.schedule(x.t).then((r) => { x.r = r; for (const g of r.g) { const y = F.record(g, x.t); if (!seen.has(y.k)) seen.set(y.k, { ...y, s: F.known(g) || undefined }); } return Promise.all(r.g.map((g) => peek(`${g.l}:${g.id}`))); }, (e) => { x.bad = e.line ? 'line' : 'feed'; })));
    await Promise.race([all, new Promise((ok) => later(ok, 2400))]); if (gone || found !== mineList || route().v !== 'found') return;
    if (list.length && list.every((x) => x.bad)) { found = null; lost(text, list[0].bad); all.catch(() => {}); return; }
    // Some of his teams couldn't be asked about: his sentence stays. With no game found either, nothing is known yet, so say only that.
    const failed = () => list.find((x) => x.bad), kept0 = getJson(SAID), nothing = () => failed() && !list.some((x) => !x.r && !x.bad) && !found.some((h) => h.teams?.some((x) => x.r?.g.some((g) => g.st !== 'off')));
    const check = () => { trySet(SAID, failed() ? JSON.stringify(kept0 || { t: text, at: now() }) : null); if (!nothing()) return false; const why = failed().bad; found = null; lost(text, why); return true; };
    if (check()) return; show(); all.then(() => { if (!gone && found === mineList && screen === 'found' && !check()) lines(); });
  }
  function lines(first) {                      // the rows, games first
    const sure = [], pick = [], near = [], not = [], bad = [], why = found.flatMap((h) => h.teams || []).find((x) => x.bad)?.bad, lostOnes = [], had = new Set();
    const next = (t, r) => { const off = r.g.find((g) => g.st === 'off'); return { k: `n:${t.l}:${t.id}`, name: F.title(t), sub: `${off ? `${off.t} today.` : 'Not today.'} ${r.n ? `${date(r.n.at)}, ${r.n.o}` : 'No game set yet'}` }; };
    for (const h of found) {
      if (h.lost) { lostOnes.push({ k: `l:${h.words}`, lost: h.words }); continue; } if (h.many) { lostOnes.push({ k: `l:${h.words}`, lost: h.words, many: 1 }); continue; }
      const on = [], off = [], wait = h.teams.filter((x) => !x.r && !x.bad), fail = h.teams.filter((x) => x.bad);
      for (const { t, r } of h.teams) if (r) { const g = r.g.filter((y) => y.st !== 'off'); if (g.length) for (const y of g) { const k = `${y.l}:${y.id}`; if (!on.includes(k)) on.push(k); } else off.push(next(t, r)); }
      const one = h.teams.length === 1 || h.city, clear = one || (!wait.length && !fail.length && on.length === 1), ask1 = `Which ${h.words.replace(/^the /i, '')}?`;
      if (h.near) { on.forEach((k, i) => near.push({ k, head: i ? '' : `Did you mean ${F.title(h.teams[0].t).replace(/ (football|men|women)$/, '')}?` })); if (!on.length) off.forEach((x, i) => not.push({ ...x, head: i ? '' : 'Did you mean' })); }
      else { if (clear) sure.push(...on.map((k) => ({ k }))); else pick.push(...on.map((k, i) => ({ k, head: i ? '' : on.length > 1 ? ask1 : 'Is it this one?' }))); if (!on.length || h.city) { if (!on.length) not.push(...off); } }
      for (const x of wait) bad.push({ k: `w:${x.t.l}:${x.t.id}`, name: F.title(x.t), sub: 'Still looking\u2026' }); for (const x of fail) bad.push({ k: `b:${x.t.l}:${x.t.id}`, name: F.title(x.t), sub: x.bad === 'line' ? 'No connection. Pinch to try again' : 'Can\u2019t get its games. Pinch to try again', again: x });
    }
    const once = (l) => l.filter((x) => !had.has(x.k) && had.add(x.k)), s1 = once(sure).map((x) => ({ ...x, sure: 1 })), rest = [...once(pick), ...once(near), ...once(bad), ...once(not), ...once(lostOnes)];
    let all = [...(s1.length ? [{ k: 'all' }] : []), ...s1, ...rest]; const games1 = s1.length + pick.length + near.length;
    box.querySelector('.head .t').textContent = games1 ? `${games1} game${games1 > 1 ? 's' : ''} today` : bad.some((x) => !x.again) ? 'Still looking' : why ? (why === 'line' ? 'No connection' : 'Can\u2019t get scores') : not.length > 1 ? 'None of them play today' : not.length ? 'Not playing today' : 'Didn\u2019t get that';
    if (!first) { const old = stream.items.map((x) => x.k), by = new Map(all.map((x) => [x.k, x])); all = [...old.filter((k) => by.has(k)).map((k) => by.get(k)), ...all.filter((x) => !old.includes(x.k))]; }   // what came late goes below, so nothing moves under him
    if (!all.length) all = [{ k: 'l:', lost: '' }]; const at = first ? 0 : Math.max(0, all.findIndex((x) => x.k === stream.item.k)); stream.put(all, at);
  }
  const free = (i) => !!(i.sure || (rec(i.k) && i.k !== 'all')) && !mine.has(i.k);
  const allIn = () => !stream || stream.items.filter((i) => i.sure).every((i) => mine.has(i.k));
  function show() {
    draw('found', '<div class="head"><span class="t"></span><small id="sc-small"></small></div><div class="lane" id="sc-lane"></div>', { lit: null, press(a) {
      const it = stream.item;
      if (a === 'all') { const l = stream.items.filter((i) => i.sure && !mine.has(i.k)); if (l.some((i) => !follow(i.k)) && refused(G).length) { $('sc-small').textContent = 'Not saved'; return; } guard = performance.now() + 450; lightOn = stream.items.find((i) => i.sure)?.k; done(); return; }
      if (a === 'follow') { if (follow(it.k)) { guard = performance.now() + 320; lightOn ||= it.k; done(); } return; }
      if (a === 'retry') { const x = it.again; delete x.bad; F.schedule(x.t).then((r) => { x.r = r; for (const g of r.g) { const y = F.record(g, x.t); if (!seen.has(y.k)) seen.set(y.k, { ...y, s: F.known(g) || undefined }); } }, (e) => { x.bad = e.line ? 'line' : 'feed'; }).then(() => { if (gone || !found) return; if (!found.some((h) => h.teams?.some((y) => y.bad))) trySet(SAID, null); if (screen === 'found') lines(); }); lines(); }
    } });
    stream = flow($('sc-lane'), (i) => `${i.head ? `<p class="grp">${esc(i.head)}</p>` : ''}${i.k === 'all' ? `<button type="button" class="row all ${allIn() ? 'done' : ''}" data-act="${allIn() ? 'none' : 'all'}"><i class="mk">${allIn() ? TICK : PLUS}</i><b>${allIn() ? 'Tracked' : 'Track all'}</b></button>`
      : i.lost != null ? field('row two', `<i class="mk">${VOICE}</i><b>Say it again</b><small>${i.many ? `Many teams are the ${esc(i.lost.replace(/^the /i, ''))}. Say the school too.` : i.lost ? `Didn\u2019t get \u201c${esc(i.lost)}\u201d` : 'Didn\u2019t get that'}</small>`, 'Say it again')
        : i.name ? `<button type="button" class="row two calm" data-act="${i.again ? 'retry' : 'none'}"><i class="mk"></i><b>${esc(i.name)}</b><small>${esc(i.sub)}</small></button>` : row(i.k, true)}`);
    lines(true); stream.put();
  }
  function done() {                            // tracked: on to what still needs him, or back to today's games
    stream.put(); const l = stream.items; let n = l.findIndex((i, j) => j > stream.at && !i.sure && free(i)); if (n < 0) n = l.findIndex(free); if (n < 0) n = l.findIndex((i) => i.lost != null || i.again);
    if (n >= 0) { if (l[n].k !== stream.item.k) stream.put(l, n); return; } leaving = later(() => { if (screen === 'found' && route().v === 'found') win.history.back(); }, still() ? 200 : 520);
  }
  function lost(text, why) {                   // nothing could be asked: his sentence stays
    draw('lost', `<div class="gone"><div><i class="big care">${CARE}</i><h1>${why === 'line' ? 'No connection' : 'Can\u2019t get scores'}</h1><p>Your words are kept:<br>\u201c${esc(text)}\u201d</p></div></div><div class="foot">${btn('again', 'Try again', 'go')}</div>`, { cls: 'mid', press: () => find(text) });
  }

  // ---------------------------------------------------------------- one game: a flip scoreboard
  const facts = new Map(); let onK = null;     // k -> { at, rows }: the top players, asked only here
  const card = (z) => `<div class="card" id="sc-${z}"><span class="half up"><i></i></span><span class="half dn"><i></i></span></div>`;
  function one(k) {
    onK = k; const g = rec(k), [x, y] = his(g);
    draw('game', `<p class="how" id="sc-how"></p><div class="part" id="sc-part"></div><div class="cards">${card(x)}${card(y)}</div><div class="who">${[x, y].map((z) => `<p id="sc-w${z}"><i>${BALL}</i><b>${esc(g[z][1])}</b></p>`).join('')}</div><div class="top" id="sc-top"></div><div class="foot">${btn('track', '', 'go')}</div>`, { keys: (key) => step(/Right|Down/.test(key) ? 1 : -1), press() {
      const was = mine.has(k); if (was) { seen.set(k, rec(k)); drop(rec(k)); gather(); } else follow(k); guard = performance.now() + 450; paint();
    } });
    paint(true); people();
  }
  function paint(first) {
    const g = rec(onK); if (!g) { if (onK) { onK = null; win.history.back(); } return; } const f = mine.has(onK), s = st(g), [x, y] = his(g), w = words(g, f), n = [g.s?.[x], g.s?.[y]], pts = n[0] != null && n[1] != null && (f || s !== 'in');
    const how = `<b class="${s} ${w[2] || ''}">${s === 'in' && f && !w[2] ? ON : ''}${esc(s === 'post' ? g.s.t : s === 'pre' && !g.s?.t && g.tv && g.at > now() ? `Today, ${w[0]}` : w[0])}</b><small>${esc(LEAGUES[g.l].n || LEAGUES[g.l].s)}</small>`; if ($('sc-how').innerHTML !== how) $('sc-how').innerHTML = how;
    [x, y].forEach((z, i) => { flip($(`sc-${z}`), pts ? String(n[i]) : g[z][2], first, pts); $(`sc-${z}`).classList.toggle('less', pts && n[i] < n[1 - i]); $(`sc-w${z}`).classList.toggle('ball', s === 'in' && f && g.s.ball === g[z][0]); });
    // How far along it is: one piece for each period.
    const p = s === 'in' && f && g.s.part, bar = p ? Array.from({ length: Math.max(p[1], 1) }, (_, i) => `<i style="--w:${i < p[0] ? 1 : i === p[0] ? p[2].toFixed(3) : 0}"></i>`).join('') : ''; if ($('sc-part')._h !== bar) { $('sc-part')._h = bar; $('sc-part').innerHTML = bar; }
    const b = box.querySelector('[data-act="track"]'), t = f ? 'Stop tracking' : s === 'post' || s === 'off' ? 'Track' : 'Track again'; if (b.textContent !== t) b.textContent = t; b.classList.toggle('go', !f);
    if (s === 'in' && f && now() - (facts.get(onK)?.at || 0) > 2 * MIN) people();
  }
  // The old number's top half falls, and brings the new one's lower half with it.
  function flip(c, v, first, num) {
    if (c.dataset.v === v) return; const was = c.dataset.v; c.dataset.v = v; c.classList.toggle('words', !num); c.style.setProperty('--n', v.length); const [up, dn] = c.querySelectorAll(':scope > .half > i'); if (first || still() || was === undefined) { up.textContent = dn.textContent = v; return; }
    const flap = (cls, t) => { const e = doc.createElement('span'); e.className = `half ${cls} flap`; e.innerHTML = `<i>${esc(t)}</i>`; c.append(e); return e; }, a = flap('up', was), b = flap('dn', v); up.textContent = v;
    b.style.visibility = 'hidden'; const P = 'perspective(700px) ';
    a.animate([{ transform: `${P}rotateX(0deg)` }, { transform: `${P}rotateX(-90deg)` }], { duration: 210, easing: 'ease-in', fill: 'forwards' }).onfinish = () => { a.remove(); b.style.visibility = ''; b.animate([{ transform: `${P}rotateX(90deg)` }, { transform: `${P}rotateX(-9deg)`, offset: 0.7 }, { transform: `${P}rotateX(0deg)` }], { duration: 330, easing: 'ease-out' }).onfinish = () => { dn.textContent = v; b.remove(); }; };
    c.classList.remove('lit'); if (num && /^\d/.test(was)) { void c.offsetWidth; c.classList.add('lit'); }
  }
  // Up to three players a team, when the source names them.
  const UNIT = { points: 'pts', rebounds: 'reb', assists: 'ast', goals: 'goals', passingYards: 'pass yd', rushingYards: 'rush yd', receivingYards: 'rec yd', totalShots: 'shots', saves: 'saves', accuratePasses: 'passes' }, USE = { football: ['passingYards', 'rushingYards', 'receivingYards'], basketball: ['points', 'rebounds', 'assists'], hockey: ['goals', 'assists', 'points'], soccer: ['totalShots', 'accuratePasses', 'saves'] };
  const clean = (t, n) => (typeof t === 'string' ? t.slice(0, n) : '');
  function top(j, l, id) {
    const sport = l.split('/')[0], out = [];
    if (sport === 'baseball') {                // not given ready-made: the pitcher who went longest, and the two best bats
      const T = (Array.isArray(j.boxscore?.players) ? j.boxscore.players : []).find((x) => String(x?.team?.id) === id), part = (n) => { const s = (T?.statistics || []).find((x) => x?.type === n), at = (k) => (s?.names || []).indexOf(k); return (s?.athletes || []).map((a) => ({ n: clean(a?.athlete?.shortName, 20), v: (k) => String(a?.stats?.[at(k)] ?? '') })).filter((a) => a.n); };
      const bats = part('batting').map((a) => ({ ...a, w: Number(a.v('H')) + Number(a.v('RBI')) + 2 * Number(a.v('HR')) })).filter((a) => a.w > 0 && /^\d+-\d+$/.test(a.v('H-AB'))).sort((a, b) => b.w - a.w).slice(0, 2), arm = part('pitching').filter((a) => /^\d+(\.\d)?$/.test(a.v('IP'))).sort((a, b) => b.v('IP') - a.v('IP'))[0];
      for (const a of bats) out.push([a.n, a.v('HR') > 0 ? `${a.v('H-AB')}, ${a.v('HR')} HR` : a.v('H-AB')]); if (arm) out.push([arm.n, `${arm.v('K')} K, ${arm.v('IP')} IP`]); return out;
    }
    const T = (Array.isArray(j.leaders) ? j.leaders : []).find((x) => String(x?.team?.id) === id);
    for (const k of USE[sport] || []) { const p = (T?.leaders || []).find((x) => x?.name === k)?.leaders?.[0], v = String(p?.displayValue ?? ''), n = clean(p?.athlete?.shortName, 20), x = sport === 'football' ? /(-?\d{1,3}) YDS/.exec(v)?.[1] : /^\d{1,4}$/.exec(v)?.[0]; if (n && x && x !== '0') out.push([n, `${x} ${x === '1' ? UNIT[k].replace(/(es|s)$/, (e) => (e === 'es' && k === 'accuratePasses' ? '' : e === 'es' ? 'e' : '')) : UNIT[k]}`]); }
    return out;
  }
  async function people() {
    const k = onK, g = rec(k); if (!g || st(g) === 'pre' || st(g) === 'off') return; const had = facts.get(k); if (had) put(); if (had && (now() - had.at < 2 * MIN || st(g) === 'post' && had.done)) return;
    const mark = { at: now(), rows: had?.rows, done: st(g) === 'post' }; facts.set(k, mark);
    try { const j = await ask(`${g.l}/summary?event=${g.id}`), r = Object.fromEntries(['a', 'h'].map((z) => [z, top(j, g.l, g[z][0]).slice(0, 3)])); if (r.a.length || r.h.length) mark.rows = r; } catch { mark.done = false; }
    if (!gone && screen === 'game' && onK === k) put();
  }
  function put() { const r = facts.get(onK)?.rows, e = $('sc-top'); if (!r || !e) return; const [x, y] = his(rec(onK)), h = [x, y].map((z) => `<div>${r[z].map(([n, v]) => `<p><b>${esc(n)}</b><span>${esc(v)}</span></p>`).join('')}</div>`).join(''); if (e._h !== h) { e._h = h; e.innerHTML = h; } }

  go(); if (!doc.hidden) feed.go();
  win.losScores = { state: () => ({ screen, lit: lit?.dataset.act || null, item: stream?.item?.k || null, items: stream?.items.map((i) => i.k) || [], route: route(), games: games(), composing, usual, trouble: trouble() }), hear: async (t) => (await names).hear(t).map((h) => ({ words: h.words, lost: !!h.lost, near: !!h.near, city: !!h.city, teams: h.teams?.map((x) => `${x.l}:${x.id}`) || [] })) };
} }];
