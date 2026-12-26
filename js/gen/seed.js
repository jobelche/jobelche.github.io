// A world's seed, as it is typed, kept, put in an address and handed to a friend. Whatever
// is asked of a world besides its seed is written at the end of it, so that one line of
// text still builds the same world anywhere: "amber-oak~5" is the world of "amber-oak"
// with five realms in it, on the same land.
import { TABLES } from './tables.js';

const R = TABLES.setting.founding.realms, ASKED = /^(.*\S)\s*~\s*(\d+)$/s;
export const REALMS_LEAST = R.least, REALMS_MOST = R.most;

export function splitSeed(seed) {
  const m = ASKED.exec(String(seed)), n = m ? +m[2] : 0;
  return m && n >= R.least && n <= R.most ? { base: m[1], realms: n } : { base: String(seed), realms: 0 };
}
// (A number chosen beside the seed counts for more than one already written on it.)
export function joinSeed(seed, realms = 0) {
  const s = splitSeed(seed), n = +realms || s.realms;
  return n >= R.least && n <= R.most ? `${s.base}~${n}` : s.base;
}
// How a seed is told to a reader.
export function seedWords(seed) { const s = splitSeed(seed); return s.realms ? `${s.base}, with ${s.realms} realms` : s.base; }
