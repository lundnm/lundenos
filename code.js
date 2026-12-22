// The short code he copies down: 28 characters, 7 groups of 4.
// 135 bits of results plus a check character. Letters I, L, O and U are never
// used, so 0 is always zero and 1 is always one. Decode with
// tools/decode.mjs (field meanings are there and in BUILD_NOTES.md).

export const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const TRIP_IDS = ['sleep1', 'sleep10', 'sleep60', 'exit', 'applist', 'music', 'text', 'call', 'menu', 'restart'];

export const FIELDS = [
  ['version', 3],
  ...TRIP_IDS.map((id) => [id, 2]),     // 0 not done, 1 stayed on, 2 started over, 3 page never hidden
  ['alive', 4], ['over', 4],            // returns, capped at 15
  ['overKind', 2],                      // 0 none, 1 new launch, 2 same session reloaded, 3 both
  ['backA', 2], ['backB', 2], ['backC', 2], // 0 untested, 1 stays in page, 2 opens Meta, 3 unclear
  ['link', 3],                          // 0 not tested, 1 back + still on, 2 back + started over, 3 Back didn't return, 4 didn't open
  ['notes', 7], ['nights', 3],          // counts, capped
  ['unread', 1],                        // notes or nights are there but couldn't be counted
  ['apps', 6],                          // saved data seen: Notes, Calculator, Translate, Drinks, Gallery, Laser
  ['space', 2],                         // 0 unknown, 1 <50 MB, 2 <1 GB, 3 1 GB+
  ['webgl', 1], ['parallel', 1], ['software', 1],
  ['gfx', 2],                           // 0 not run, 1 finished, 2 page stopped during it, 3 failed
  ['compile', 4],                       // 0 unknown, else 2^(n-1) ms or less
  ['fps', 4],                           // steps of 6
  ['batOn', 5], ['batOff', 5],          // on: 2 % an hour steps; away: 1 % an hour steps; 31 unknown
  ['twist', 3],                         // 0 not done, 1 done, 2 no sensor, 3 not finished, 4 permission denied, 5 no signal from the band, 6 skipped
  ['best', 2],                          // 0 none yet, 1 Spring, 2 Re-grip, 3 Neither
  ...['A', 'B'].flatMap((f) => [
    [`${f}right`, 3], [`${f}turn`, 4], [`${f}over`, 3], [`${f}early`, 3], // targets reached by twist, 10° steps, overshoot total, early releases
    [`${f}vol`, 2], [`${f}let`, 2], [`${f}time`, 4],                      // 0 not asked, 1 no, 2 yes; time in 2 s steps
  ]),
  ['drops', 2],                         // gaps in readings: 0, 1-2, 3-9, 10+
  ['wrong', 1],                         // most first turns went the wrong way: the direction is flipped
  ['lost', 1],                          // the quick save was behind after a restart
];
export const BITS = FIELDS.reduce((n, [, b]) => n + b, 0);
export const CHARS = 28;

const check = (vals) => vals.reduce((s, v, i) => (s + v * (2 * i + 1)) % 32, 7);

export function encode(o) {
  let bits = '';
  for (const [k, b] of FIELDS) {
    const v = Math.max(0, Math.min(2 ** b - 1, Math.round(Number(o[k]) || 0)));
    bits += v.toString(2).padStart(b, '0');
  }
  bits = bits.padEnd((CHARS - 1) * 5, '0');
  const vals = bits.match(/.{5}/g).map((x) => parseInt(x, 2));
  vals.push(check(vals));
  return vals.map((v) => ALPHABET[v]).join('').match(/.{4}/g).join(' ');
}

export function decode(text) {
  const clean = String(text).toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/[^0-9A-Z]/g, '');
  if (clean.length !== CHARS) return { error: `Expected ${CHARS} characters, got ${clean.length}` };
  const vals = [...clean].map((c) => ALPHABET.indexOf(c));
  if (vals.includes(-1)) return { error: `"${clean[vals.indexOf(-1)]}" is never used in a code` };
  if (check(vals.slice(0, -1)) !== vals[CHARS - 1]) return { error: 'The check character does not match: one character was misread' };
  const bits = vals.slice(0, -1).map((v) => v.toString(2).padStart(5, '0')).join('');
  const out = {};
  let at = 0;
  for (const [k, b] of FIELDS) { out[k] = parseInt(bits.slice(at, at + b), 2); at += b; }
  return out;
}
