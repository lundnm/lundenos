// From one spoken sentence to the games in it. Everything here happens on the glasses, from the list of teams in
// scores-teams.js; only then is each named team's own schedule asked for, once a day. Never a whole day of a league.
import { COLLEGE, PRO } from './scores-teams.js';
import { getJson, trySet } from './data.js';
import { LEAGUES, MIN, ask, day, now, said } from './scores-feed.js';

const NFL = 'football/nfl', CFB = 'football/college-football', NBA = 'basketball/nba', WNBA = 'basketball/wnba', MEN = 'basketball/mens-college-basketball', WOMEN = 'basketball/womens-college-basketball', MLB = 'baseball/mlb', NHL = 'hockey/nhl', MLS = 'soccer/usa.1';
// ------------------------------------------------------------------ every team: { l, id, city, nick, abbr, short }
export const TEAMS = [];
const byId = new Map(), add = (t) => { byId.set(`${t.l}:${t.id}`, TEAMS.length); TEAMS.push(t); };
for (const [l, all] of Object.entries(PRO)) for (const r of all.split(';')) { const [id, city, nick, abbr, short] = r.split('|'); add({ l, id, city, nick, abbr, short }); }
const PROS = TEAMS.length;
for (const r of COLLEGE.split(';')) { const [id, city, nick, abbr, short, plays] = r.split('|'); for (const [k, l] of [['f', CFB], ['m', MEN], ['w', WOMEN]]) if (plays.includes(k)) add({ l, id, city, nick, abbr, short, small: !/[mw]/.test(plays) }); }
export const team = (l, id) => TEAMS[byId.get(`${l}:${id}`)];
const college = (t) => t.l === CFB || t.l === MEN || t.l === WOMEN;
const KIND = { [CFB]: ' football', [MEN]: ' men', [WOMEN]: ' women' };
export const title = (t) => (college(t) ? t.short + KIND[t.l] : t.l === MLS ? t.short : `${t.city} ${t.nick}`.replace(/^(\w+) \1$/, '$1'));
export const USUAL = [[NBA, '1'], [NFL, '1'], [MLB, '15'], [MLS, '18418'], [WNBA, '20'], [CFB, '153'], [MEN, '153']].map(([l, id]) => team(l, id));
// Schools a bare nickname means: "Tigers football" is one of these, not one of forty.
const BIG = new Set('333 2 8 57 61 96 99 344 145 2579 2633 238 245 142 251 201 103 228 150 52 59 97 2390 152 153 221 183 258 259 154 24 25 2567 356 84 2294 120 130 127 135 158 77 194 213 2509 164 275 26 30 264 2483 9 12 239 252 2132 38 248 66 2305 2306 197 2628 2641 254 2116 277 41 156 46 269 2507 2550 2599 222 2752 2250 235 2608 68 21 2440 62 2005 349 2426 87 204 265 87 151 218 202 2655 58 242 290 2247 2026'.split(' '));

// ------------------------------------------------------------------ how people say them
const MORE = {                                 // league:id, or a school's id -> other names, all lower case
  [`${NFL}:25`]: 'niners|forty niners|49 ers', [`${NFL}:30`]: 'jags', [`${NFL}:17`]: 'pats', [`${NFL}:27`]: 'bucs|tampa', [`${NFL}:3`]: 'da bears', [`${NFL}:28`]: 'commies', [`${NFL}:15`]: 'fins', [`${NFL}:9`]: 'pack', [`${NFL}:11`]: 'indy',
  [`${NBA}:20`]: 'sixers|seventy sixers|76 ers|philly', [`${NBA}:5`]: 'cavs', [`${NBA}:6`]: 'mavs', [`${NBA}:16`]: 'wolves|t wolves', [`${NBA}:22`]: 'blazers', [`${NBA}:25`]: 'okc|oklahoma', [`${NBA}:9`]: 'dubs|san francisco', [`${NBA}:29`]: 'grizz', [`${NBA}:3`]: 'pels', [`${NBA}:12`]: 'clips', [`${NBA}:24`]: 'san antone', [`${NBA}:1`]: 'atl hawks',
  [`${MLB}:29`]: 'd backs|dbacks|diamond backs', [`${MLB}:10`]: 'yanks', [`${MLB}:24`]: 'cards', [`${MLB}:14`]: 'jays', [`${MLB}:20`]: 'nats', [`${MLB}:22`]: 'phils|philly', [`${MLB}:11`]: 'oakland|oakland athletics|oakland as|sacramento athletics', [`${MLB}:4`]: 'chi sox', [`${MLB}:2`]: 'bo sox', [`${MLB}:30`]: 'tampa', [`${MLB}:25`]: 'pads',
  [`${NHL}:10`]: 'habs', [`${NHL}:21`]: 'leafs', [`${NHL}:20`]: 'bolts|tampa', [`${NHL}:23`]: 'caps', [`${NHL}:7`]: 'canes', [`${NHL}:16`]: 'pens', [`${NHL}:27`]: 'preds', [`${NHL}:17`]: 'avs', [`${NHL}:12`]: 'isles', [`${NHL}:22`]: 'nucks', [`${NHL}:37`]: 'knights|las vegas', [`${NHL}:14`]: 'sens',
  [`${WNBA}:17`]: 'vegas', [`${WNBA}:129689`]: 'san francisco',
  [`${MLS}:18418`]: 'atl utd|atlanta utd|atl united', [`${MLS}:20232`]: 'miami cf|messi', [`${MLS}:193`]: 'dc united|dc', [`${MLS}:17606`]: 'new york city fc|nyc fc|new york city', [`${MLS}:186`]: 'sporting kansas city|sporting kc|skc', [`${MLS}:4771`]: 'rsl|utah', [`${MLS}:189`]: 'revs', [`${MLS}:191`]: 'quakes', [`${MLS}:12011`]: 'orlando city sc', [`${MLS}:18966`]: 'la fc|los angeles fc', [`${MLS}:190`]: 'ny red bulls|red bull new york', [`${MLS}:21812`]: 'st louis city sc|st louis sc', [`${MLS}:17362`]: 'loons', [`${MLS}:9723`]: 'portland timbers', [`${MLS}:9720`]: 'montreal impact|cf montreal',
  153: 'unc|carolina|heels|tarheels|unc chapel hill|chapel hill', 25: 'cal|uc berkeley|cal berkeley|cal bears', 2390: 'miami florida|miami fl|the u', 193: 'miami ohio|miami of ohio|miami oh', 145: 'mississippi', 59: 'ga tech|gt', 61: 'uga|dawgs|dogs', 245: 'a and m|texas am|tamu', 30: 'southern cal|southern california', 57: 'uf', 52: 'fsu|noles', 213: 'psu', 219: 'penn|upenn', 127: 'msu', 344: 'msu', 194: 'osu|the ohio state', 197: 'osu|ok state', 204: 'osu', 238: 'vandy', 333: 'bama', 201: 'ou', 152: 'north carolina state|ncsu|pack', 154: 'wake', 258: 'uva', 259: 'va tech|vt', 221: 'pitt', 41: 'connecticut', 2599: 'st johns', 222: 'nova', 2250: 'zags', 2306: 'k state', 2305: 'ku', 84: 'iu', 135: 'u of m', 2116: 'central florida', 58: 'usf|south florida', 2026: 'appalachian state|appalachian', 113: 'massachusetts|umass', 349: 'army west point|west point', 2633: 'vols', 99: 'louisiana state', 2567: 'southern methodist', 2628: 'texas christian', 252: 'brigham young', 87: 'irish', 21: 'sdsu', 2132: 'cincy|uc', 151: 'ecu', 2641: 'tech', 2440: 'unr', 277: 'wvu', 150: 'dukies',
};
const CITY = { [NFL]: { 17: 'boston', 28: 'dc|washington dc' }, [NBA]: { 27: 'dc|washington dc' }, [MLB]: { 20: 'dc|washington dc' }, [NHL]: { 23: 'dc|washington dc' }, [WNBA]: { 16: 'dc|washington dc' } };
const NICKCITY = { 'los angeles': 'la', philadelphia: 'philly', 'new orleans': 'nola', 'las vegas': 'vegas', 'new york': 'nyc|ny', 'kansas city': 'kc', atlanta: 'atl|the atl', cincinnati: 'cincy', 'salt lake': 'salt lake city|slc', 'new england': 'foxborough' };
const HEARD = { 'you and see': 'unc', 'you in see': 'unc', 'you and c': 'unc', 'u and c': 'unc', 'you n c': 'unc', 'you nc': 'unc', 'u nc': 'unc', yukon: 'uconn', 'you con': 'uconn', perdue: 'purdue', dook: 'duke', duck: 'duke', hocks: 'hawks', hawx: 'hawks', hox: 'hawks', 'chief\'s': 'chiefs', cheeps: 'chiefs', chefs: 'chiefs', 'gun saga': 'gonzaga', 'villain nova': 'villanova', 'el s u': 'lsu', 'see lions': 'lions', 'nicks': 'knicks', nix: 'knicks', 'raise': 'rays', 'met\'s': 'mets', brave: 'braves', 'folk ins': 'falcons', 'tar hills': 'tar heels' };

const words = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\u2018\u2019`]/g, '\'').replace(/\ba's\b/g, 'athletics').replace(/\bo's\b/g, 'orioles').replace(/'s\b/g, 's').replace(/'/g, '').replace(/&/g, ' and ').replace(/\bsaint\b/g, 'st').replace(/[^a-z0-9]+/g, ' ').trim();
const SAY = new Map(), TIGHT = new Map();      // what is said -> { teams, city: those whose city it is }
function name(s, i, city = false) {
  const k = words(s); if (!k) return; let e = SAY.get(k); if (!e) SAY.set(k, e = { k, teams: [], city: new Set() }); if (!e.teams.includes(i)) e.teams.push(i); if (city) e.city.add(i);
}
const COMMON = new Set('for man ball lip wash sam mass ark car pit den min ten hou was bell fair hart how long north south west east will pres web cat fran char camp more west cent elon nor ohio van ind phi det sea mil tor no'.split(' '));
TEAMS.forEach((t, i) => {
  const more = college(t) ? MORE[t.id] : MORE[`${t.l}:${t.id}`]; for (const m of more?.split('|') || []) name(m, i, NICKCITY[words(t.city)] === m);
  const city = words(t.city), cities = [city, ...(NICKCITY[city]?.split('|') || []), ...(CITY[t.l]?.[t.id]?.split('|') || [])], pro = i < PROS;
  name(`${t.city} ${t.nick}`, i); if (t.l === MLS) { name(t.short, i); name(`${t.city} ${t.nick} fc`, i); }
  for (const c of cities) { if (pro) name(c, i, true); if (pro) name(`${c} ${t.nick}`, i); }
  if (!pro) { name(t.city, i); name(t.short, i); if (/ state$/.test(city)) { name(city.replace(/state$/, 'st'), i); if (!t.small) name(`${city.replace(/ state$/, '')} st ${t.nick}`, i); } if (!t.small && t.abbr.length > 2 && !COMMON.has(t.abbr.toLowerCase())) name(t.abbr, i); }
  if (t.nick && t.nick !== 'United') name(t.nick, i);
});
// A name shared by many: professional teams come first, then the well-known schools, then the rest.
const rank = (i) => (i < PROS ? 0 : BIG.has(TEAMS[i].id) ? 1 : TEAMS[i].small ? 3 : 2);
function meant(e, leagues) {                   // the teams a name means, once the sport is known
  let all = e.teams.filter((i) => !leagues || leagues.has(TEAMS[i].l)); if (!all.length) return [];
  if (all.some((i) => i < PROS)) all = all.filter((i) => rank(i) < 2);                    // Kansas City is not UMKC
  if (!leagues && all.every((i) => TEAMS[i].small && words(`${TEAMS[i].city} ${TEAMS[i].nick}`) !== e.k)) return [];   // a small college that only plays football: with its sport or its full name
  const own = all.filter((i) => [TEAMS[i].city, TEAMS[i].short, TEAMS[i].abbr].some((x) => words(x) === e.k) || !college(TEAMS[i]) || MORE[TEAMS[i].id]?.split('|').includes(e.k));
  if (own.some((i) => i >= PROS)) { all = own; const top = Math.min(...all.filter((i) => i >= PROS).map(rank)); return all.filter((i) => i < PROS || rank(i) === top || rank(i) < 2); }   // a school's own name
  const best = Math.min(...all.map(rank)); return all.filter((i) => rank(i) === best);
}
const best = (e) => Math.min(...e.teams.map(rank));
for (const [k, e] of SAY) { const t = k.replace(/ /g, ''); if (!TIGHT.has(t) || best(e) < best(TIGHT.get(t))) TIGHT.set(t, e); }

const set = (...l) => new Set(l);
const SPORT = { basketball: set(NBA, WNBA, MEN, WOMEN), hoops: set(NBA, WNBA, MEN, WOMEN), football: set(NFL, CFB), hockey: set(NHL), baseball: set(MLB), soccer: set(MLS), nfl: set(NFL), nba: set(NBA), wnba: set(WNBA), mlb: set(MLB), nhl: set(NHL), mls: set(MLS), college: set(CFB, MEN, WOMEN), ncaa: set(CFB, MEN, WOMEN), pro: set(NFL, NBA, WNBA, MLB, NHL, MLS), mens: set(MEN, NBA), men: set(MEN, NBA), womens: set(WOMEN, WNBA), women: set(WOMEN, WNBA), womans: set(WOMEN, WNBA), ladies: set(WOMEN, WNBA), lady: set(WOMEN, WNBA), girls: set(WOMEN, WNBA), guys: set(MEN, NBA), boys: set(MEN, NBA) };
const TWO = { 'base ball': 'baseball', 'foot ball': 'football', 'basket ball': 'basketball' };
const JOIN = new Set(['and', 'vs', 'versus', 'against', 'plus', 'at', 'or', 'n']);
const FILL = new Set('hey hi hello ok okay today todays tonight tonights track tracks tracking tracked please can could would you i im id ill want wanna to like uh um er ah hmm the a an game games match matches matchup score scores scoreboard for of also then with on in is are my me us we show follow following add get gets pull up find look looking see check out give let lets this evening afternoon morning day team teams playing play plays live it its too as well so just both all any thanks thank do does have has got what whats how about know keep put start big'.split(' ').concat('usual', 'sports', 'sport', 'every', 'latest', 'result', 'results', 'updates', 'update', 'be', 'if', 'that', 'theyre', 'yeah', 'yes', 'maybe', 'now', 'going', 'watch', 'watching',
  ...'guess think thinking interested interest curious care really real quick quickly right kinda kind sorta actually basically probably definitely especially mostly mainly wondering wonder need love like gonna gotta wait alright cool sure perfect great then again also instead along there theres here they them who whos when some something anything whatever way tonight pick grab bring throw tell hear told said say means mean see if possible possibly favorite favorites favourite favourites follow kindly buddy bro well doing done happening'.split(' ')));

// How far apart two words sound on paper: letters added, dropped, changed or swapped.
function apart(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return 99; let p2 = null, p = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const c = [i]; let low = i; for (let j = 1; j <= b.length; j++) { const x = a[i - 1] === b[j - 1] ? 0 : 1; c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + x); if (x && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) c[j] = Math.min(c[j], p2[j - 2] + 1); low = Math.min(low, c[j]); } if (low > max) return 99; p2 = p; p = c; }
  return p[b.length];
}
const LONG = [...TIGHT].filter(([k, e]) => k.length > 4 && !e.teams.every((i) => TEAMS[i].small));
const near = new Map();
function nearest(k) {                          // the closest name to letters that fit none
  if (near.has(k)) return near.get(k); const max = k.length < 7 ? 1 : k.length < 11 ? 2 : 3; let best = null;
  for (const [n, e] of LONG) {
    const d = apart(k, n, max); if (d > max) continue; const usual = e.teams.some((i) => USUAL.includes(TEAMS[i])), r = Math.min(...e.teams.map(rank)), score = d + r * 0.45 - (usual ? 0.3 : 0) + (k[0] === n[0] ? 0 : 0.35);
    if (!best || score < best.score) best = { e, d, score };
  }
  near.set(k, best); return best;
}

// The sentence -> [{ words, teams: [...], city, near } or { words, lost: true }], in the order he said them.
export function hear(sentence) {
  const raw = [...sentence.replace(/[\u2018\u2019]/g, '\'').matchAll(/[\p{L}\p{N}'.&-]+|[,;:!?\n]/gu)], tok = [];
  for (const m of raw) {
    if (/^[,;:!?\n]$/.test(m[0])) { if (tok.length) tok.at(-1).stop = true; continue; }
    const parts = words(m[0]).split(' ').filter(Boolean); parts.forEach((w, i) => tok.push({ w, from: m.index, to: m.index + m[0].length, stop: i === parts.length - 1 && /[^.]{2}\.$/.test(m[0]) && !/^(st|vs|dc)$/.test(w) }));
  }
  // Letters said one by one: "U N C".
  for (let i = 0; i < tok.length; i++) if (/^[a-z]$/.test(tok[i].w)) { let j = i; while (j + 1 < tok.length && !tok[j].stop && /^[a-z]$/.test(tok[j + 1].w)) j++; const w = tok.slice(i, j + 1).map((t) => t.w).join(''); if (j > i && SAY.has(w)) tok.splice(i, j - i + 1, { w, from: tok[i].from, to: tok[j].to, stop: tok[j].stop }); }
  for (let i = 0; i + 1 < tok.length; i++) { const w = TWO[`${tok[i].w} ${tok[i + 1].w}`]; if (w) tok.splice(i, 2, { ...tok[i + 1], w, from: tok[i].from }); }
  const n = tok.length, exact = [], known = Array(n).fill(false), plainly = (w) => FILL.has(w) || JOIN.has(w) || SPORT[w];
  const look = (a, b) => {                     // these words as a name, whole or run together, with or without its s
    const w = tok.slice(a, b).map((t) => t.w), s = w.join(' '), t = w.join('');
    if (w.length === 1 && (FILL.has(s) || JOIN.has(s)) && s !== 'as') return null;
    const h = HEARD[s]; if (h) return { e: SAY.get(h), near: true };
    const plainAll = w.every((x) => plainly(x)), run = !plainAll && t.length > 3 ? TIGHT.get(t) : null, own = SAY.get(s);
    const e = own && !(run && best(run) < best(own) - 1) ? own : run || (t.length > 4 && (SAY.get(`${s}s`) || (/s$/.test(s) && !/ss$/.test(s) && SAY.get(s.slice(0, -1))))); return e ? { e } : null;
  };
  for (let a = 0; a < n; a++) for (let b = a + 1; b <= Math.min(n, a + 5); b++) { const f = look(a, b); if (f) { exact.push({ a, b, ...f, cost: f.near ? (tok.slice(a, b).every((x) => plainly(x.w)) ? -0.1 : 1.3) : 1 - (b - a) * 0.01 }); if (!f.near) for (let i = a; i < b; i++) known[i] = true; } if (tok[b - 1].stop) break; }
  for (let i = 0; i < n; i++) if (plainly(tok[i].w)) known[i] = true;
  const all = [...exact];
  for (let a = 0; a < n; a++) for (let b = a + 1; b <= Math.min(n, a + 4); b++) {
    const w = tok.slice(a, b); if (!plainly(w[0].w) && !plainly(w.at(-1).w) && w.some((_, i) => !known[a + i])) { const k = w.map((t) => t.w).join(''), f = k.length > 4 && nearest(k); if (f) all.push({ a, b, e: f.e, near: true, cost: 1.6 + 0.2 * f.d }); } if (tok[b - 1].stop) break;
  }
  const cost = Array(n + 1).fill(0), pick = Array(n + 1).fill(null);
  for (let i = n - 1; i >= 0; i--) { cost[i] = cost[i + 1] + (plainly(tok[i].w) ? 0 : 3); for (const f of all) if (f.a === i && f.cost + cost[f.b] < cost[i]) { cost[i] = f.cost + cost[f.b]; pick[i] = f; } }
  // Now in order: names, sports, joins, and words that fit nothing.
  const list = []; for (let i = 0; i < n;) { const f = pick[i], t = tok[i]; if (f) { list.push({ k: 'team', ...f, stop: tok[f.b - 1].stop }); i = f.b; } else { list.push({ k: SPORT[t.w] ? 'sport' : JOIN.has(t.w) ? 'join' : FILL.has(t.w) ? 'fill' : 'lost', a: i, b: i + 1, w: t.w, stop: t.stop }); i++; } }
  // A sport belongs to the name before it, unless a break stands between them and none before the next name: "Falcons and women's UNC".
  const teams = list.filter((x) => x.k === 'team'), runs = [];
  list.forEach((x, i) => {
    if (x.k !== 'sport') return; const prev = list[i - 1], tail = prev?.k === 'sport' && !prev.stop ? runs.at(-1) : null; if (tail) { tail.sets.push(SPORT[x.w]); return; }
    let j = i; while (list[j + 1]?.k === 'sport' && !list[j].stop) j++; const back = [], ahead = []; let p = i - 1, q = j + 1;
    while (p >= 0 && list[p].k !== 'team') { back.push(list[p]); p--; } while (q < list.length && list[q].k !== 'team') { ahead.push(list[q]); q++; }
    const cutBack = p < 0 || list[p].stop || back.some((y) => y.k === 'join' || y.stop), cutAhead = q >= list.length || list[j].stop || ahead.some((y) => y.k === 'join' || y.stop);
    runs.push({ at: x.a, to: p < 0 || (cutBack && !cutAhead) ? list[q] : list[p], sets: [SPORT[x.w]] });
  });
  const both = (a, b) => { const o = new Set([...a].filter((x) => b.has(x))); return o.size ? o : new Set([...a, ...b]); };
  for (const r of runs) if (r.to) { const s = r.sets.reduce(both), was = r.to.sports; r.to.sports = !was ? s : r.to.ahead ? both(was, s) : new Set([...was, ...s]); r.to.ahead = r.at < r.to.a; }
  // "UNC and Duke basketball", "UNC versus Duke basketball": both. But only a name that is a school's: "the Falcons and
  // UNC basketball" are Atlanta's, and no sport said after "and" makes them Air Force.
  const school = (x, sports) => {
    const pros = x.e.teams.filter((t) => t < PROS); if (!pros.length) return x.e.teams.some((t) => college(TEAMS[t]));
    if (x.e.teams.some((t) => BIG.has(TEAMS[t].id) && t >= PROS && [TEAMS[t].city, TEAMS[t].short].some((w) => words(w) === x.e.k))) return true;
    return pros.every((t) => x.e.city.has(t)) && x.e.teams.some((t) => t >= PROS) && (x.e.teams.some((t) => BIG.has(TEAMS[t].id) && t >= PROS) || pros.some((t) => sports.has(TEAMS[t].l)));   // a city: "Carolina and Duke", "Denver and Duke"
  };
  for (let i = teams.length - 2; i >= 0; i--) { const x = teams[i], y = teams[i + 1], mid = list.slice(list.indexOf(x) + 1, list.indexOf(y)); if (!x.sports && y.sports && !x.stop && mid.length && mid.every((z) => z.k === 'join' || z.k === 'fill') && mid.some((z) => z.k === 'join') && school(x, y.sports) && y.e.teams.some((t) => college(TEAMS[t]))) x.sports = y.sports; }
  const out = [], text = (a, b) => sentence.slice(tok[a].from, tok[b - 1].to).replace(/[.,;:!?]+$/, '');
  for (let i = 0; i < list.length; i++) {
    const x = list[i];
    if (x.k === 'lost') { let j = i; while (list[j + 1]?.k === 'lost' && !list[j].stop) j++; const was = out.at(-1), b = list[j].b; if (was?.lost && was.b === x.a && !tok[x.a - 1]?.stop) { was.b = b; was.words = text(was.a, b); } else out.push({ words: text(x.a, b), lost: true, a: x.a, b }); i = j; continue; }
    if (x.k !== 'team') continue; const t = meant(x.e, x.sports);
    if (!t.length) { let b = x.b; while (list[i + 1]?.k === 'sport' && !list[i].stop) { i++; b = list[i].b; } out.push({ words: text(x.a, b), lost: true, a: x.a, b }); continue; }
    const key = t.join(); if (out.some((o) => o.key === key)) continue;
    out.push({ key, words: text(x.a, x.b), teams: t.map((j) => TEAMS[j]), city: t.length > 1 && t.every((j) => x.e.city.has(j)), near: !!x.near });
  }
  return out;
}

// ------------------------------------------------------------------ a team's games: today's, and the next one. Kept for the day
let cal = null;
const calendar = () => { const d = day(); if (cal?.d !== d) { cal = getJson('scores:cal'); if (cal?.d !== d || typeof cal.t !== 'object') cal = { d, t: {} }; } return cal; };
const et = (t) => new Date(t).toLocaleDateString('en-CA', { timeZone: 'America/New_York' }).split('-').map(Number);
function event(l, e) {                         // one game out of a schedule, or null
  const c = e?.competitions?.[0], two = c?.competitors; if (!/^\d+$/.test(String(e?.id)) || !Array.isArray(two) || two.length !== 2) return null;
  let at = Date.parse(c.date || e.date); if (!at) return null; const tv = (c.timeValid ?? e.timeValid) !== false ? 1 : 0; if (!tv) { const [y, m, d] = et(at); at = new Date(y, m - 1, d, 12).getTime(); }   // the day is known, the time isn't
  const s = said(l, c.status, 99), side = (w) => { const x = two.find((y) => y?.homeAway === w), id = String(x?.team?.id ?? x?.id ?? ''), t = team(l, id); return id ? [id, t?.short || String(x.team?.shortDisplayName || x.team?.displayName || 'TBD').slice(0, 22), t?.abbr || String(x.team?.abbreviation || 'TBD').slice(0, 5)] : null; }, a = side('away'), h = side('home');
  const pts = (w) => { const v = two.find((y) => y?.homeAway === w)?.score, n = Number(v?.value ?? v); return Number.isInteger(n) ? n : null; };
  return s && a && h ? { l, id: String(e.id), at, tv, a, h, st: s.st, ...(s.st === 'post' ? { t: s.t, pa: pts('away'), ph: pts('home') } : s.st === 'off' ? { t: s.t } : {}) } : null;
}
export async function schedule(t) {            // -> { g: today's, n: the next or null }. Throws when it can't be known
  const c = calendar(), key = `${t.l}:${t.id}`, had = c.t[key]; if (had && !(had.g.some((g) => !g.tv) && now() - had.at > 30 * MIN)) return had;
  const get = async (q = '') => { const j = await ask(`${t.l}/teams/${t.id}/schedule${q}`); if (!Array.isArray(j?.events)) throw new Error('unread'); return { type: j.requestedSeason?.type ?? j.season?.type, all: j.events.map((e) => event(t.l, e)).filter((g) => g && [g.a[0], g.h[0]].includes(t.id)), n: j.events.length }; };
  let r = await get(); const d = day(), t0 = now();
  const is = (g) => g.st === 'in' || day(g.at) === d;
  // One answer holds one part of the season. Look in the part before or after when today could be in it.
  if (t.l === MLS) r.all.push(...(await get('?fixture=true')).all);                       // played and coming come apart
  else if (!r.all.some(is)) { const q = r.type === 2 && r.all.length && r.all.every((g) => g.at > t0) ? 1 : (r.type === 1 || r.type === 2) && r.all.every((g) => g.at < t0) ? r.type + 1 : 0; if (q) r.all.push(...(await get(`?seasontype=${q}`)).all); }
  if (r.n && !r.all.length) throw new Error('unread');
  const all = [...new Map(r.all.map((g) => [g.id, g])).values()].sort((a, b) => a.at - b.at), n = all.find((g) => g.at > t0 && !is(g) && g.st === 'pre');
  const out = { at: t0, g: all.filter(is), n: n ? { at: n.at, tv: n.tv, o: (n.h[0] === t.id ? n.a : n.h)[1] } : null }; calendar().t[key] = out; trySet('scores:cal', JSON.stringify(cal)); return out;
}
// The record to keep for a game (scores-feed.js), seen from his team.
export const record = (g, t) => ({ l: g.l, id: g.id, k: `${g.l}:${g.id}`, at: g.at, tv: g.tv, me: t.id, a: g.a, h: g.h });
export const known = (g) => (g.st === 'post' && g.pa !== null && g.ph !== null ? { st: 'post', t: g.t, a: g.pa, h: g.ph } : g.st === 'off' ? { st: 'off', t: g.t, a: null, h: null } : null);
export { LEAGUES };
