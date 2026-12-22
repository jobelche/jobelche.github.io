// Tongues: a language for each kin, made up from its sounds.
//
// A tongue is drawn from a palette of sounds (data/tongues.json): some of its consonants,
// some of its vowels, and the kinds of syllable it likes. Out of those come the beginnings
// and endings of its place-names, its words for river and hill, its given names, its houses
// and its gods. Nothing in it is taken from a real language, and every word made is tried
// against a list of real ones (cities, peoples, gods, given names, surnames, the common
// words of sixteen languages: data/realnames.json, made by tools/realnames.py) and thrown
// again if it is there. The list is kept as a Bloom filter: a yes may now and then be
// mistaken, which costs one more throw; a no never is.
import { TABLES } from './tables.js';

const T = TABLES.tongues, R = TABLES.realnames;
export const PALETTES = T.palettes;
const NO = T.no.map((x) => new RegExp(x)), ONE = new RegExp(T.one, 'g');

let bits = null;
function table() {
  if (bits) return bits;
  const raw = atob(R.data), out = new Uint8Array(raw.length);
  for (let k = 0; k < raw.length; k++) out[k] = raw.charCodeAt(k);
  return (bits = out);
}
// Whether a word is a real name or a real word (or is taken for one).
export function isReal(word) {
  const w = String(word).toLowerCase();
  if (!/^[a-z]{3,11}$/.test(w)) return false;
  let a = 2166136261, b = 5381;
  for (let k = 0; k < w.length; k++) { const c = w.charCodeAt(k); a = Math.imul(a ^ c, 16777619) >>> 0; b = (Math.imul(b, 33) + c) >>> 0; }
  b = (b | 1) >>> 0;
  const t = table();
  for (let k = 0; k < R.hashes; k++) { const s = ((a + Math.imul(k, b)) >>> 0) % R.bits; if (!(t[s >> 3] & (1 << (s & 7)))) return false; }
  return true;
}
// Whether a word can be said and may be used.
export const sayable = (w) => { const s = w.replace(ONE, '1'); return !NO.some((x) => x.test(s) || (s !== w && /[a-z]{4}/.test(x.source) && x.test(w))); };
export const upper = (w) => w.charAt(0).toUpperCase() + w.slice(1);

const VOWEL = /[aeiouy]$/, VOWEL0 = /^[aeiouy]/;
export function makeTongue(rng, P, taken = new Set()) {
  const some = (list, [lo, hi]) => rng.shuffle(list.slice()).slice(0, rng.int(Math.min(lo, list.length), Math.min(hi, list.length)));
  const on = some(P.on, T.take.on), v = some(P.v, T.take.v), off = some(P.off, T.take.off);
  const syl = (want) => {
    const shape = want || rng.weighted(P.shapes);
    return shape.replace(/[OVC]/g, (c) => rng.pick(c === 'O' ? on : c === 'V' ? v : off));
  };
  // Two pieces are joined where a mouth could join them: no vowel runs into another.
  const join = (a, b) => (VOWEL.test(a) && VOWEL0.test(b) ? a + rng.pick(on) + b : a + b);
  // A word of so many syllables that is sayable, is not real, and is not yet in use.
  const word = (n, { min = 4, max = 9, end = null, ok = null } = {}) => {
    let w = '';
    for (let tries = 0; tries < 1500; tries++) {
      w = '';
      // (Where the short words run out, a longer one is made.)
      const long = n + (tries > 300 ? 1 : 0);
      for (let k = 0; k < long; k++) w = join(w, syl(k < long - 1 && rng.chance(0.55) ? 'OV' : null));
      if (end && tries < 900) w = join(w, end); // (an ending that suits nothing is let go)
      if (w.length < min || w.length > max + (tries > 300 ? 2 : 0) || !sayable(w) || isReal(w) || taken.has(w) || (ok && !ok(w))) continue;
      break;
    }
    taken.add(w);
    return w;
  };
  // The piece a place-name begins with, and those it ends with: some for any place, and two
  // for each kind of country, which are its words for a river, a hill, a shore.
  const M = T.make, starts = new Set(), ends = new Set(), landEnds = {}, words = {};
  for (let k = 0; k < 600 && starts.size < M.starts; k++) { const s = syl(rng.chance(0.6) ? 'OVC' : 'OV'); if (s.length >= 3 && s.length <= 5 && sayable(s)) starts.add(upper(s)); }
  const piece = () => { for (let k = 0; k < 80; k++) { const s = syl(rng.chance(0.5) ? 'OVC' : rng.chance(0.5) ? 'VC' : 'OV'); if (s.length >= 2 && s.length <= 5 && !ends.has(s) && sayable(s)) return s; } return syl('OV') + rng.pick(off); };
  for (let k = 0; k < M.ends; k++) ends.add(piece());
  for (const l of T.lands) { landEnds[l] = []; for (let k = 0; k < M.landEnds; k++) { const e = piece(); ends.add(e); landEnds[l].push(e); } words[l] = landEnds[l][0]; }
  // Given names: half of them women's, told apart by their endings where this tongue does.
  const marks = P.woman === 'ending' ? [0, 1, 2, 3].map(() => rng.pick(v) + (rng.chance(0.6) ? rng.pick(on) + rng.pick(v) : '')) : null, women = [], men = [];
  for (let k = 0; k < M.first; k++) {
    const f = k % 2 === 0;
    const w = P.woman === 'vowel' ? word(2, { min: 4, max: 8, ok: (x) => VOWEL.test(x) === f }) : marks && f ? word(rng.chance(0.4) ? 2 : 1, { min: 4, max: 8, end: rng.pick(marks) }) : word(rng.chance(0.75) ? 2 : 1, { min: 3, max: 8 });
    (f ? women : men).push(upper(w));
  }
  const houses = Array.from({ length: M.houses }, () => upper(word(2, { min: 5, max: 9 })));
  const gods = Array.from({ length: M.gods }, () => upper(word(rng.chance(0.5) ? 2 : 3, { min: 5, max: 10 })));
  return {
    sounds: P.key, folk: upper(word(1, { min: 5, max: 10, end: rng.pick(P.folk) })),
    start: [...starts], mid: ['', '', '', rng.pick(v), rng.pick(v)], end: [...ends].slice(0, M.ends), landEnds, words,
    women, men, houses, gods, first: !!P.first,
  };
}
