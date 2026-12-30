// Good morning: the first time LundenOS is on his display each day. A sunrise, one line to live by, his day, the games,
// the news, what is next here, and Home. Loaded only on the mornings it plays.
//
// The horizon bends into Home's day line and the sun becomes the point of light that marks now, so the last picture
// lies exactly over Home. One 2D canvas, 600 units square. What is asked for (games, news, weather) is asked for while
// the sun comes up; whatever isn't there when its turn comes is left out, never waited for or apologised for.
import { shape, pointAt, hue } from './arc.js';
import { get, getJson } from './data.js';
import { said, NEXT } from './morning-words.js';
import { isCalendar } from './link.js';

const TAU = Math.PI * 2, clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), mix = (a, b, k) => a + (b - a) * k;
const ease = (k) => { k = clamp(k); return k * k * k * (k * (k * 6 - 15) + 10); }, out = (k) => 1 - (1 - clamp(k)) ** 3, span = (t, a, b) => clamp((t - a) / (b - a));
const rgba = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${clamp(a).toFixed(3)})`, blend = (a, b, k) => a.map((x, i) => mix(x, b[i], k));
const VIOLET = [138, 112, 255], ROSE = [255, 104, 150], EMBER = [255, 122, 72], GOLD = [255, 194, 104], CREAM = [255, 240, 214], WHITE = [255, 255, 255], SKY = [150, 214, 255], PINK = [255, 158, 176], LILAC = [182, 160, 255];
const rnd = (n) => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };
const page = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const HELLO = 4.2, QUOTE = 11.4, BEND = 20.2, BENT = 21.9;   // seconds into the sunrise
const LONG = { day: 8.8, plan: 10, games: 10, news: 13, next: 8.4 }, LAST = 0.5;

// ------------------------------------------------------------------ the picture
// Soft light drawn once, then only laid down: a glowing spot for each cloud and for each streak on the water.
function spot(col) { const c = page(64, 64), x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, rgba(col, 1)); g.addColorStop(0.45, rgba(col, 0.45)); g.addColorStop(1, rgba(col, 0)); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return c; }
function sky() {
  const wisps = []; for (let i = 0; i < 7; i++) for (let j = 0; j < 5; j++) { const n = i * 5 + j, side = i % 2 ? 1 : -1, x = 300 + side * (95 + rnd(n + 8) * 150), near = Math.exp(-(((x - 300) / 190) ** 2)); wisps.push({ x, y: 150 + i * 30 + (rnd(n) - 0.5) * 20, w: 50 + rnd(n + 2) * 95, h: 5 + rnd(n + 1) * 7, v: side * (2 + rnd(i) * 3), near, at: 2.2 + rnd(n) * 1.5, pic: spot(blend(blend(VIOLET, ROSE, i / 6), GOLD, near * 0.75)) }); }
  return { wisps, gold: spot(blend(GOLD, ROSE, 0.2)), rose: spot(ROSE) };
}
// t: seconds. hour: now, for where the sun comes to rest. gone: 1 once Home has taken over.
function scene(x, t, hour, s, few) {
  x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1; x.fillStyle = '#000'; x.fillRect(0, 0, 600, 600); x.globalCompositeOperation = 'lighter';
  const up = ease(span(t, 0.9, 6.6)), bend = ease(span(t, BEND, BENT)), wide = 1 - bend, S = shape(600, 6), now = pointAt(hour, 600, 6), tone = hue(hour);
  const r = 1 / mix(1 / 1150, 1 / S.r, bend), top = mix(372, S.cy - S.r, bend), cy = top + r, sun = { x: mix(300, now.x, bend), y: mix(mix(478, 226, up), now.y, bend), r: mix(76, 6.5, bend) };
  const heat = blend(blend(EMBER, ROSE, 0.35), GOLD, ease(span(t, 2.4, 6.4)));
  const above = () => { x.beginPath(); x.rect(0, 0, 600, 600); x.arc(300, cy, r, 0, TAU, true); x.clip('evenodd'); };

  if (t < 5) for (let i = 0; i < 46; i++) { const a = (0.2 + 0.5 * rnd(i)) * ease(span(t, 0.1 + rnd(i + 9), 1.3 + rnd(i + 9))) * (1 - ease(span(t, 2.2 + rnd(i + 5) * 1.6, 5))) * (0.7 + 0.3 * Math.sin(t * 2 + i)); if (a > 0.01) { x.fillStyle = rgba(blend(WHITE, VIOLET, rnd(i + 3)), a); x.beginPath(); x.arc(rnd(i + 20) * 600, rnd(i + 40) * 340, 0.8 + rnd(i + 60) * 1.1, 0, TAU); x.fill(); } }

  if (wide > 0.002) {
    x.save(); above();
    const pre = ease(span(t, 0.8, 4.2)) * wide, g = x.createRadialGradient(300, 392, 10, 300, 392, 420); g.addColorStop(0, rgba(heat, 0.6 * pre)); g.addColorStop(0.35, rgba(ROSE, 0.34 * pre)); g.addColorStop(0.75, rgba(VIOLET, 0.2 * pre)); g.addColorStop(1, rgba(VIOLET, 0));
    x.save(); x.translate(0, 98); x.scale(1, 0.75); x.fillStyle = g; x.fillRect(0, -300, 600, 1000); x.restore();
    if (t > 2.2) {                             // long beams, turning slowly; one gradient for them all
      const b = x.createRadialGradient(sun.x, sun.y, sun.r, sun.x, sun.y, 330); b.addColorStop(0, rgba(heat, 0.24)); b.addColorStop(1, rgba(ROSE, 0)); x.fillStyle = b;
      for (let i = 0; i < 18; i += few ? 2 : 1) { const a = (i / 18) * TAU + t * 0.035 + rnd(i) * 0.2, w = 0.025 + rnd(i + 7) * 0.05; x.globalAlpha = clamp(ease(span(t, 2.2 + rnd(i) * 1.2, 5.6)) * (0.55 + 0.45 * Math.sin(t * 0.8 + i * 2.1)) * wide); x.beginPath(); x.moveTo(sun.x, sun.y); x.lineTo(sun.x + 340 * Math.cos(a - w), sun.y + 340 * Math.sin(a - w)); x.lineTo(sun.x + 340 * Math.cos(a + w), sun.y + 340 * Math.sin(a + w)); x.fill(); }
      s.wisps.forEach((c, i) => { if (few && i % 2) return; const px = c.x + (t - 5) * c.v, k = ease(span(t, c.at, 5.6)) * (0.12 + 0.34 * c.near) * clamp((300 - Math.abs(px - 300)) / 120) * wide; if (k < 0.004) return; x.globalAlpha = k; x.drawImage(c.pic, px - c.w, c.y - c.h, c.w * 2, c.h * 2); });
    }
    x.restore();
  }

  // the sun: a soft body of light, and fine instrument rings that open round it as it climbs
  x.save(); if (bend < 0.5) above(); x.globalAlpha = 1;
  const hc = blend(heat, tone, bend), hr = blend(hc, ROSE, 0.55 * wide), far = sun.r * mix(3.1, 5.5, bend), halo = x.createRadialGradient(sun.x, sun.y, sun.r * 0.6, sun.x, sun.y, far);
  halo.addColorStop(0, rgba(hc, 0.6)); halo.addColorStop(0.35, rgba(hr, 0.24)); halo.addColorStop(1, rgba(hr, 0)); x.fillStyle = halo; x.fillRect(sun.x - far, sun.y - far, far * 2, far * 2);
  const body = x.createRadialGradient(sun.x, sun.y + sun.r * 0.25, 0, sun.x, sun.y, sun.r); body.addColorStop(0, rgba(WHITE, 1)); body.addColorStop(0.45, rgba(CREAM, 0.98)); body.addColorStop(0.8, rgba(blend(heat, GOLD, 0.4), 0.92)); body.addColorStop(0.97, rgba(blend(heat, ROSE, 0.45), 0.8)); body.addColorStop(1, rgba(ROSE, 0));
  x.globalCompositeOperation = 'source-over'; x.fillStyle = body; x.beginPath(); x.arc(sun.x, sun.y, sun.r, 0, TAU); x.fill(); x.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 3 && wide > 0.01 && t > 3; i++) {
    const open = out(span(t, 3 + i * 0.5, 5.4 + i * 0.5)), rr = sun.r * (1 + open * (0.26 + i * 0.24)), turn = t * [0.16, -0.1, 0.07][i] + i, al = open * wide * [0.75, 0.5, 0.34][i], n = few ? 0 : [72, 48, 120][i], col = blend(GOLD, [GOLD, ROSE, VIOLET][i], 0.7);
    x.strokeStyle = rgba(col, al); x.lineWidth = 1.5; for (let j = 0; j < 3; j++) { x.beginPath(); x.arc(sun.x, sun.y, rr, turn + (j * TAU) / 3, turn + (j * TAU) / 3 + (TAU / 3) * 0.78 * open); x.stroke(); }
    if (n) { x.beginPath(); for (let j = 0; j < n; j++) { const a = turn + (j / n) * TAU, l = j % 6 ? 3 : 7, c = Math.cos(a), q = Math.sin(a); x.moveTo(sun.x + (rr + 4) * c, sun.y + (rr + 4) * q); x.lineTo(sun.x + (rr + 4 + l) * c, sun.y + (rr + 4 + l) * q); } x.strokeStyle = rgba(col, al * 0.7); x.lineWidth = 1.1; x.stroke(); }
  }
  x.restore();

  // the horizon: a thread of light, drawn from the middle outwards, that ends as the day line
  const reach = mix(ease(span(t, 0.3, 2.6)) * 0.27, S.half, bend), rim = blend(blend(VIOLET, heat, ease(span(t, 1.2, 4.2))), tone, bend), e = 300 + r * Math.sin(reach);
  if (reach > 0.001) for (const [w, a] of [[15, 0.09], [6, 0.2], [2, 0.95]]) { const g = x.createLinearGradient(600 - e, 0, e, 0), glow = a * mix(1, 0.6, bend); g.addColorStop(0, rgba(VIOLET, 0)); g.addColorStop(0.2, rgba(blend(VIOLET, rim, 0.5), glow * 0.6)); g.addColorStop(clamp((sun.x - 600 + e) / (2 * e - 600 || 1), 0.25, 0.75), rgba(blend(rim, WHITE, 0.45), glow)); g.addColorStop(0.8, rgba(blend(VIOLET, rim, 0.5), glow * 0.6)); g.addColorStop(1, rgba(VIOLET, 0)); x.strokeStyle = g; x.lineWidth = w; x.beginPath(); x.arc(300, cy, r, -Math.PI / 2 - reach, -Math.PI / 2 + reach); x.stroke(); }

  // its light on the ground, broken like water; it calms where the words will stand
  const calm = mix(1, 0.22, ease(span(t, HELLO - 0.6, HELLO + 0.6))) * wide * ease(span(t, 1.8, 4.4));
  if (calm > 0.01) for (let i = 0; i < 17; i++) { const k = i / 16, y = 384 + 196 * k ** 1.5, w = (22 + 150 * k) * (0.7 + 0.3 * Math.sin(t * 1.7 + i * 1.9)), px = 300 + 9 * Math.sin(t * 1.1 + i * 2.3) * k, h = 2.4 + 4 * k; x.globalAlpha = clamp((0.75 * (1 - k) ** 0.8 + 0.06) * calm); x.drawImage(k < 0.4 ? s.gold : s.rose, px - w, y - h, w * 2, h * 2); }
  x.globalAlpha = 1;
  if (wide > 0.01) for (let i = 0; i < (few ? 14 : 34); i++) { const k = (((t - 2.6 - rnd(i + 2) * 4) / (4.5 + rnd(i) * 3)) % 1 + 1) % 1, a = Math.sin(k * Math.PI) * 0.7 * ease(span(t, 3, 5)) * wide; if (a > 0.01) { x.fillStyle = rgba(blend(GOLD, CREAM, rnd(i + 1)), a); x.beginPath(); x.arc(300 + (rnd(i + 30) - 0.5) * 470 + 14 * Math.sin(t + i), 390 - k * 260, 1 + rnd(i + 11) * 1.4, 0, TAU); x.fill(); } }
}

// ------------------------------------------------------------------ the words
const font = (x, w, s) => { x.font = `${w} ${s}px Los, ui-sans-serif, system-ui, sans-serif`; };
function text(x, s, px, y, w, size, col, a, al = 'left') { if (a <= 0.004 || !s) return; font(x, w, size); x.textAlign = al; x.fillStyle = rgba(col, a); x.fillText(s, px, y); }
export function wrap(x, s, w, size) { font(x, 400, size); const L = ['']; for (const p of s.split(' ')) { const c = L.at(-1), n = c ? `${c} ${p}` : p; if (x.measureText(n).width > w && c) L.push(p); else L[L.length - 1] = n; } return L; }
// The same number of lines, as even as they come.
export function even(x, s, w, size) { const L = wrap(x, s, w, size); let best = L; for (let q = w - 12; q > w * 0.45; q -= 12) { const M = wrap(x, s, q, size); if (M.length > L.length) break; best = M; } return best; }
const clip = (x, s, w, size) => { font(x, 400, size); if (x.measureText(s).width <= w) return s; while (s && x.measureText(`${s}\u2026`).width > w) s = s.slice(0, -1); return `${s.trimEnd()}\u2026`; };
function words(x, t, d) {
  const h = Math.min(ease(span(t, HELLO, HELLO + 1.1)), 1 - ease(span(t, QUOTE - 0.5, QUOTE)));
  if (h > 0) { const y = 10 * (1 - out(span(t, HELLO, HELLO + 1.2))); text(x, `${d.hello},`, 300, 446 + y, 300, 40, CREAM, h, 'center'); text(x, 'Lunden', 300, 506 + y, 400, 62, WHITE, h, 'center'); text(x, d.date, 300, 552 + y, 400, 25, GOLD, 0.85 * h * ease(span(t, HELLO + 0.7, HELLO + 1.6)), 'center'); }
  const q0 = QUOTE + 0.1; if (t <= q0 || t > BEND + 0.6) return;
  const off = 1 - ease(span(t, BEND, BEND + 0.5)), size = d.quote.length > 2 ? 28 : 33, high = d.quote.length > 2 ? 37 : 45; let n = 0; const all = d.quote.join(' ').split(' ').length, step = Math.min(0.16, 1.9 / all);
  d.quote.forEach((l, i) => { font(x, 400, size); let px = 300 - x.measureText(l).width / 2; for (const w of l.split(' ')) { const a = ease(span(t, q0 + n * step, q0 + n * step + 0.7)); text(x, w, px, 446 + i * high + 6 * (1 - a), 400, size, blend(GOLD, WHITE, a), a * off); font(x, 400, size); px += x.measureText(`${w} `).width; n++; } });
  text(x, d.by, 300, 562, 400, 24, GOLD, 0.85 * off * ease(span(t, q0 + n * step, q0 + n * step + 0.8)), 'center');
}
const CARDS = {
  day: { title: 'Your day', col: GOLD }, plan: { title: 'Your calendar', col: [176, 226, 150] }, games: { title: 'Games today', col: SKY }, news: { title: 'In the news', col: PINK }, next: { title: 'Next for LundenOS', col: LILAC },
};
// k: seconds it has been there. end: 0, or how far it has gone (0 to 1).
function card(x, id, d, k, end) {
  const { title, col } = CARDS[id], o = 1 - ease(end), step = 0.22, rows = d[id]; let y = 268;
  text(x, title, 62, 196, 400, 35, col, out(span(k, 0, 0.6)) * o); if (id === 'news') text(x, 'New York Times', 538, 196, 400, 25, CREAM, 0.85 * out(span(k, 0, 0.6)) * o, 'right');
  const lw = 476 * out(span(k, 0.1, 0.9)); if (lw > 1) { const g = x.createLinearGradient(62, 0, 62 + lw, 0); g.addColorStop(0, rgba(col, 0.9 * o)); g.addColorStop(1, rgba(col, 0)); x.fillStyle = g; x.fillRect(62, 214, lw, 2); }
  rows.forEach((row, i) => {
    const p = out(span(k, 0.3 + i * step, 1 + i * step)), a = p * o, at = y + 16 * (1 - p);
    if (id === 'news') { const L = row.lines; x.fillStyle = rgba(col, a); x.beginPath(); x.arc(69, at - 9, 4.5, 0, TAU); x.fill(); L.forEach((s, j) => text(x, s, 92, at + j * 35, 400, 28, WHITE, a)); y += L.length * 35 + 24; return; }
    if (id === 'next') { text(x, row[0], 62, at + 6, 400, 38, WHITE, a); text(x, row[1], 62, at + 46, 400, 26, CREAM, 0.75 * a); y += 118; return; }
    text(x, row[0], 62, at, 400, id === 'plan' ? 25 : 30, col, a); text(x, clip(x, row[1], 366, 32), 178, at, 400, 32, WHITE, a); if (row[2]) text(x, clip(x, row[2], 366, 24), 178, at + 33, 400, 24, CREAM, 0.72 * a); y += row[2] ? 84 : 58;
  });
}

// Which page this is. The bar fills until it moves on by itself.
function pages(x, ids, id, k, a) {
  const n = ids.length, w = 34, gap = 15, all = (n - 1) * gap + w; let px = 300 - all / 2; const { col } = CARDS[id], bar = (l, c) => { x.fillStyle = c; x.beginPath(); x.roundRect(px, 581, l, 6, 3); x.fill(); };
  for (const i of ids) { if (i === id) { bar(w, rgba(CREAM, 0.28 * a)); bar(Math.max(6, w * clamp(k)), rgba(col, a)); px += w + 9; } else { bar(6, rgba(CREAM, 0.45 * a)); px += gap; } }
}

// ------------------------------------------------------------------ what it tells him
const p2 = (n) => String(n).padStart(2, '0');
const clock = (t) => { const d = new Date(t); return `${d.getHours() % 12 || 12}:${p2(d.getMinutes())}`; };
const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

// His own teams first, then the games worth staying up for. feed: scores-feed.js, find: scores-find.js
export function pick(boards, mine, now, his = [], most = 4) {   // his: 'league:team id'
  const seen = new Set(), rows = [], add = (g) => { const k = `${g.l}:${g.id}`; if (seen.has(k)) return; seen.add(k); rows.push(g); };
  const rest = []; for (const { l, j } of boards) for (const e of Array.isArray(j?.events) ? j.events : []) {
    const c = e?.competitions?.[0], two = c?.competitors, st = (c?.status || e?.status)?.type?.state, at = Date.parse(c?.date || e?.date); if (!Array.isArray(two) || two.length !== 2 || !['pre', 'in'].includes(st) || !Number.isFinite(at) || at < now - 5 * 36e5) continue;
    const side = (h) => { const t = two.find((q) => q?.homeAway === h), r = Number(t?.curatedRank?.current); return t?.team ? { me: his.includes(`${l}:${t.team.id}`), n: clean(t.team.shortDisplayName || t.team.location, 20), r: /college/.test(l) && r >= 1 && r <= 25 ? r : 0 } : null; }, a = side('away'), h = side('home'); if (!a?.n || !h?.n) continue;
    const tv = clean(c.broadcast || c.broadcasts?.find((b) => b?.market === 'national')?.names?.[0], 14), seenBy = /^(ABC|NBC|CBS|FOX|ESPN|ESPN2|TNT|Prime Video|Peacock|Netflix|Amazon Prime Video)\b/i.test(tv), bowl = l === 'football/college-football' ? clean(c.notes?.[0]?.headline, 34) : '';
    const both = a.r && h.r; let w = l === 'football/nfl' ? 60 : l === 'basketball/nba' ? (seenBy ? 34 : 0) : l === 'football/college-football' ? (bowl ? 26 : 0) + (a.r ? 14 : 0) + (h.r ? 14 : 0) : both ? 56 : 0;
    if (l === 'basketball/mens-college-basketball' && !both && (a.r || h.r)) w = (Math.min(a.r || 99, h.r || 99) <= 10 ? 22 : 12) + (seenBy ? 8 : -12); if (a.me || h.me) { mine.push({ l, id: String(e.id), at, on: st === 'in', time: c.timeValid !== false, a: a.n, h: h.n }); continue; } if (w <= 0) continue; if (seenBy) w += 6; if (both) w += (52 - a.r - h.r) / 4;
    rest.push({ l, id: String(e.id), at, on: st === 'in', tv, a: a.n, h: h.n, ar: a.r, hr: h.r, bowl, w, flat: c.neutralSite === true, time: c.timeValid !== false });
  }
  for (const g of mine.sort((a, b) => a.at - b.at)) add({ ...g, me: 1 });
  for (const g of rest.sort((a, b) => b.w - a.w || a.at - b.at)) add(g);
  const kept = rows.slice(0, most), him = kept.filter((g) => g.me), big = kept.filter((g) => !g.me).sort((a, b) => a.at - b.at);
  const KIND = { 'football/nfl': 'NFL', 'basketball/nba': 'NBA', 'basketball/wnba': 'WNBA', 'football/college-football': 'College football', 'basketball/mens-college-basketball': 'College basketball', 'baseball/mlb': 'Baseball', 'soccer/usa.1': 'Soccer' }, no = (r, n) => (r ? `No. ${r} ${n}` : n);
  return [...him, ...big].map((g) => [g.on ? 'Now' : g.time === false ? 'Today' : clock(g.at), `${g.a} ${g.flat ? 'vs' : 'at'} ${g.h}`, g.me ? `Your team, ${KIND[g.l]}` : g.ar && g.hr ? `No. ${g.ar} vs No. ${g.hr}${g.tv ? `, ${g.tv}` : ''}` : g.bowl || [g.ar || g.hr ? no(g.ar || g.hr, g.ar ? g.a : g.h) : KIND[g.l], g.tv].filter(Boolean).join(', ')]);
}
async function games(now) {
  const [feed, find] = await Promise.all([import('./scores-feed.js'), import('./scores-find.js')]), d = feed.day(now).replace(/-/g, ''), all = ['football/nfl', 'basketball/nba', 'basketball/mens-college-basketball', 'football/college-football'];
  const [boards, mine] = await Promise.all([Promise.all(all.map((l) => feed.ask(`${l}/scoreboard?dates=${d}`).then((j) => ({ l, j }), () => null))), Promise.all(find.USUAL.map((t) => find.schedule(t).then(({ g }) => g.filter((q) => ['pre', 'in'].includes(q.st)).map((q) => ({ l: q.l, id: q.id, at: q.at, time: !!q.tv, on: q.st === 'in', a: q.a[1], h: q.h[1] })), () => [])))]);
  return pick(boards.filter(Boolean), mine.flat(), now, find.USUAL.map((t) => `${t.l}:${t.id}`));
}

// Three headlines from the last 14 hours, no two on the same story.
export function headlines(xml, now) {
  const doc = new DOMParser().parseFromString(xml, 'text/xml'); if (doc.querySelector('parsererror')) return [];
  const got = [], told = new Set(); for (const it of doc.querySelectorAll('item')) {
    const t = clean(it.querySelector('title')?.textContent, 200), at = Date.parse(it.querySelector('pubDate')?.textContent), about = [...it.querySelectorAll('category')].slice(0, 5).map((c) => c.textContent).filter((c) => !/^United States (Politics|International)|^(Politics|International Relations)/.test(c)), big = t.split(' ').filter((w) => /^[A-Z][a-z]{3,}/.test(w)).slice(1);
    if (t.length < 12 || t.length > 100 || !(now - at < 14 * 36e5) || about.some((c) => told.has(c)) || big.some((w) => told.has(w.replace(/\W.*$/, '')))) continue;
    got.push({ t }); for (const c of about) told.add(c); for (const w of big) told.add(w.replace(/\W.*$/, '')); if (got.length === 3) break;
  } return got;
}
async function news(now) {
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), 9000);
  try { const from = get('morning:from'), r = await fetch(from && /^\/(?!\/)[\w./-]*$/.test(from) ? location.origin + from : 'https://rss.nytimes.com/services/xml/rss/nyt/HomePage.xml', { signal: stop.signal, credentials: 'omit', referrerPolicy: 'no-referrer' }); return r.ok ? headlines(await r.text(), now) : []; } finally { clearTimeout(t); }
}

// His calendar, through his own script (tools/calendar). Today: what isn't over yet. An empty day says what comes next.
const ap = (t) => { const d = new Date(t); return `${clock(t).replace(':00', '')} ${d.getHours() < 12 ? 'AM' : 'PM'}`; }, iso = (t) => { const d = new Date(t); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
export function plans(j, now) {
  if (j?.v !== 1 || !Array.isArray(j.events)) throw new Error('unread'); const d = iso(now), ends = new Date(now); ends.setHours(24, 0, 0, 0);
  const all = j.events.filter((e) => e && Number.isFinite(e.s) && Number.isFinite(e.e)).map((e) => ({ t: clean(e.t, 80) || 'Busy', l: clean(e.l, 60).split(',')[0], s: e.s, e: e.e, from: /^\d{4}-\d\d-\d\d$/.test(e.from) ? e.from : '', to: String(e.to || '') }));
  const today = all.filter((e) => (e.from ? e.from <= d && e.to > d : e.e > now && e.s < ends)).sort((a, b) => !!b.from - !!a.from || a.s - b.s);
  const long = (e) => { const m = Math.round((e.e - e.s) / 6e4), h = Math.floor(m / 60), r = m % 60; return !m ? '' : m < 60 ? `${m} minutes` : `${h}${r === 30 ? '.5' : ''} hour${h === 1 && r !== 30 ? '' : 's'}${r && r !== 30 ? ` ${r} min` : ''}`; };
  const row = (e) => [e.from ? 'All day' : e.s <= now ? 'Now' : ap(e.s), e.t, e.from ? e.l : [e.s <= now ? `until ${ap(e.e)}` : long(e), e.l].filter(Boolean).join(', ')];
  if (today.length) { const rows = today.slice(0, today.length > 4 ? 3 : 4).map(row); if (today.length > 4) rows.push(['', `And ${today.length - 3} more`, '']); return rows; }
  const n = all.filter((e) => (e.from ? e.from > d : e.s >= +ends)).sort((a, b) => a.s - b.s)[0], rows = [['Today', 'Nothing planned', '']];
  if (n) { const at = n.from ? new Date(`${n.from}T12:00`) : new Date(n.s); rows.push(['Next', n.t, at.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }) + (n.from ? '' : `, ${ap(n.s)}`)]); } return rows;
}
async function calendar(now) {
  const demo = get('status-demo') && getJson('morning:plan'); if (demo) return plans(demo, now); const url = get('cal:url'); if (!isCalendar(url)) return [];
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), 20000);
  try { const r = await fetch(url, { signal: stop.signal, credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' }); return plans(await r.json(), now); } catch { return [['', 'Not reachable', 'Your calendar didn\u2019t answer']]; } finally { clearTimeout(t); }
}

// The day's weather, from where his temperature already comes. Rounded to about a kilometre, as there.
const SKIES = [[0, 'clear'], [2, 'some clouds'], [3, 'cloudy'], [48, 'fog'], [57, 'drizzle'], [67, 'rain'], [77, 'snow'], [82, 'showers'], [86, 'snow'], [99, 'thunderstorms']], sky2 = (c) => SKIES.find(([n]) => c <= n)?.[1] || '';
export function weather(j, temp) {
  const d = j?.daily, hi = Math.round(d?.temperature_2m_max?.[0]), lo = Math.round(d?.temperature_2m_min?.[0]), rain = Number(d?.precipitation_probability_max?.[0]), set = /T(\d\d):(\d\d)/.exec(d?.sunset?.[0] || ''), c = j?.current, now = Number.isFinite(c?.temperature_2m) ? `${Math.round(c.temperature_2m)}°` : temp, rows = [];
  if (now) rows.push(['Now', [now, Number.isInteger(c?.weather_code) ? sky2(c.weather_code) : ''].filter(Boolean).join(', ')]);
  if (Number.isFinite(hi) && Number.isFinite(lo)) rows.push(['High', `${hi}°, low ${lo}°`, rain >= 30 ? `${rain}% chance of ${/snow/.test(sky2(d.weather_code?.[0])) ? 'snow' : 'rain'}` : '']);
  if (set) rows.push(['Sunset', `${set[1] % 12 || 12}:${set[2]}`]); return rows;
}
async function outside(win, temp) {
  if (get('status-demo')) return weather(getJson('morning:sky'), temp());
  try {
    const pos = await new Promise((ok, no) => { win.navigator.geolocation.getCurrentPosition(ok, no, { timeout: 7000, maximumAge: 36e5 }); }), stop = new AbortController(), t = setTimeout(() => stop.abort(), 7000);
    try { const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${pos.coords.latitude.toFixed(2)}&longitude=${pos.coords.longitude.toFixed(2)}&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code,sunset&forecast_days=1&timezone=auto&temperature_unit=fahrenheit`, { signal: stop.signal, credentials: 'omit', referrerPolicy: 'no-referrer' }); return weather(r.ok ? await r.json() : null, temp()); } finally { clearTimeout(t); }
  } catch { return weather(null, temp()); }
}
const pinned = () => { const id = get('notes:pin'), n = id && getJson('notes:notes')?.find?.((q) => q.id === id); return n?.text ? [['Note', clean(n.text, 80)]] : []; };

// ------------------------------------------------------------------ the screen
// shell: { done(), seen(), hold(canvas): the last picture, still(): no big motion }
export function morning(shell) {
  return {
    html: '<main class="los-dawn" tabindex="-1" aria-label="Good morning"><canvas id="los-dawn" width="600" height="600" aria-hidden="true"></canvas><p class="los-told" id="los-told" role="status"></p><div data-sl-host hidden></div></main>',
    scripts: [{ shared: 'status-line', data: { key: 'lundenos' } }, { run() {
      const win = this, doc = win.document, c = doc.getElementById('los-dawn'), x = c.getContext('2d'), wall = Date.now(), at = new Date(wall), S = sky(), few0 = shell.still();
      const temp = () => { const s = win.statusLine?.state?.(); return s?.temp || ''; }, h24 = () => { const m = /^(\d+):(\d+) (AM|PM)$/.exec(win.statusLine?.state?.().time || ''); return m ? (m[1] % 12) + (m[3] === 'PM' ? 12 : 0) + m[2] / 60 : at.getHours() + at.getMinutes() / 60; }, hour = h24();
      const q = said(wall), d = { hello: hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening', date: at.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }), quote: even(x, q[0], 480, 33), by: q[1], day: [], plan: [], games: [], news: [], next: NEXT.filter((n) => !n[2] || (n[2] === 'calendar' ? !get('cal:url') : wall < Date.parse(n[2]))).slice(0, 2) };
      if (d.quote.length > 2) d.quote = even(x, q[0], 500, 28);
      const dpr = Math.min(devicePixelRatio || 1, 1.5); let box = 600; const fit = () => { box = c.getBoundingClientRect().width || 600; c.width = c.height = Math.round(box * dpr); }; fit(); win.addEventListener('resize', () => { fit(); dirty = true; });
      const ORDER = ['day', 'plan', 'games', 'news', 'next'], tell = (s) => { doc.getElementById('los-told').textContent = s; };
      outside(win, temp).then((r) => { d.day = [...r, ...pinned()]; }, () => { d.day = pinned(); }); calendar(wall).then((r) => { d.plan = r; }, () => {}); games(wall).then((r) => { d.games = r; }, () => {}); news(wall).then((r) => { let n = 0; d.news = r.map((h) => ({ ...h, lines: wrap(x, h.t, 440, 28) })).filter((h) => (n + h.lines.length <= 8 ? (n += h.lines.length) : 0)); }, () => {});

      // t: the sunrise's own time. Then cards, one after another: which, for how long, and how far the one before has gone.
      let t = few0 ? 6.8 : 0, last = 0, on = null, k = 0, end = 0, over = false, marked = false, dirty = true, few = few0, slow = 0, drawn = 0; const shown = [];
      const mark = () => { if (!marked) { marked = true; shell.seen(); } };
      const following = () => { const i = on ? ORDER.indexOf(on) : -1; return ORDER.slice(i + 1).find((id) => d[id].length) || null; };
      function put(id) { on = id; k = 0; end = 0; shown.push(id); dirty = true; tell(`${CARDS[id].title}. ${d[id].map((r) => (r.t ? r.t : r.filter(Boolean).slice(0, 3).join(', '))).join('. ')}`); }
      function finish(cut) {                   // the last picture is the day line alone; Home comes up under it
        if (over) return; over = true; mark(); if (t < BENT) { if (cut) { shell.hold(null); shell.done(); return; } t = BENT; } x.setTransform(c.width / 600, 0, 0, c.width / 600, 0, 0); scene(x, BENT, hour, S, few); shell.hold(c); shell.done();
      }
      function go(by) {                        // a swipe: on, or back a step
        if (t < BENT) { if (by < 0) t = few0 ? 6.8 : t > QUOTE + 1 ? QUOTE : 0; else t = t < HELLO ? HELLO : t < QUOTE ? QUOTE : BEND; mark(); dirty = true; return; }
        if (by < 0) { if (shown.length > 1) { shown.pop(); put(shown.pop()); } else if (!few0) { t = QUOTE; on = null; shown.length = 0; } return; }
        const n = following(); if (n) put(n); else finish();
      }
      function step(now) {
        if (over) return; win.requestAnimationFrame(step); const gap = now - last; if (gap < 30) return; last = now; const dt = Math.min(gap, 100) / 1000;
        if (t < BENT) {
          if (few0) { t = t < BEND ? t + dt : BENT; } else t += dt; if (t > HELLO + 1) mark(); dirty = true;
          if (gap > 60 && gap < 400 && ++slow > 12) few = true;   // these glasses can't keep up: fewer beams and clouds
          if (t >= BENT) { t = BENT; const n = following(); if (!n) { finish(); return; } put(n); }
        } else if (on) {
          const long = LONG[on], was = k; k += dt; if (k < 2.6 || Math.floor(k * 6) !== Math.floor(was * 6)) dirty = true; if (k > long - LAST) { end = span(k, long - LAST, long); dirty = true; }
          if (k >= long) { const n = following(); if (n) put(n); else { finish(); return; } }
        }
        if (!dirty) return; dirty = false; drawn++; const m = c.width / 600; x.setTransform(m, 0, 0, m, 0, 0);
        scene(x, few0 && t < BEND ? 6.8 : t, hour, S, few); if (t < BENT) words(x, t, d); else if (on) { card(x, on, d, few0 ? 9 : k, end); pages(x, ORDER.filter((id) => d[id].length), on, k / LONG[on], shown.length > 1 || k > 0.6 ? 1 - (following() ? 0 : end) : k / 0.6); }
      }
      win.addEventListener('keydown', (e) => {
        const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!by && e.key !== 'Enter') return; e.preventDefault(); e.stopImmediatePropagation(); if (e.repeat || performance.now() - born < 700) return;
        if (by) go(by); else finish(true);
      }, true);
      win.addEventListener('click', (e) => { e.preventDefault(); if (e.detail && performance.now() - born >= 700) finish(true); });
      // The browser on the glasses may take the focus away after a new screen: take it back, or swipes go astray.
      const main = doc.querySelector('.los-dawn'), grab = () => { if (!over && doc.activeElement !== main) main.focus({ preventScroll: true }); }; grab(); for (const ms of [80, 350, 900]) win.setTimeout(grab, ms);
      const born = performance.now(); tell(`${d.hello}, Lunden. ${q[0]} ${q[1]}`);
      win.losDawn = { state: () => ({ t, on, k, over, few, drawn, day: d.day, plan: d.plan, games: d.games, news: d.news.map((n) => n.t), quote: q, hello: d.hello }), jump: (n) => { t = n; }, go };
      const start = () => win.requestAnimationFrame((n) => { last = n; step(n + 40); }); Promise.race([Promise.all([document.fonts.load('400 30px Los'), document.fonts.load('300 30px Los')]), new Promise((ok) => setTimeout(ok, 1200))]).then(start, start);
    } }],
  };
}
