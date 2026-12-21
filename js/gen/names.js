// Name generators for places, people, taverns and gods. Each takes an optional culture
// key; without one, names come from a generic old-European pool.
import { TABLES } from './tables.js';
import { CULTURES } from './culture.js';
const cn = (ck) => (ck && CULTURES[ck] ? CULTURES[ck].names : null);

// The names of a land with no people of its own to name it (a "generic" culture), and the
// patterns realms, the world and the features of the map are named on, are data
// (data/names.json). A people's own names are in its family (data/families.json).
const N = TABLES.names;
const P_START = N.place.start, P_MID = N.place.mid, P_END = N.place.end, FIRST = N.first, L_START = N.family.start, L_END = N.family.end;
const ADJ = N.tavern.a, NOUN = N.tavern.b, DEITY_A = N.gods.start, DEITY_B = N.gods.end, DOMAINS = N.gods.domains;

// Some peoples name places after their founders or their gods (Gunnarby, Faridabad,
// Bogdanovo, Per-Rahor): how often, and with what endings, is the family's `eponym`
// (data/families.json).
export function eponymOf(rng, ck, who) {
  const C = CULTURES[ck], E = C && C.eponym;
  if (!E) return null;
  const name = who || (E.gods && rng.chance(E.gods) ? rng.pick(C.names.gods) : rng.pick(C.names.first));
  if (E.pre) return `${E.pre}${name}`;
  const end = rng.pick(E.ends);
  // A final vowel gives way to an ending that begins with one (Darya + ino = Daryino).
  const stem = /^[aeiou]/.test(end) ? name.replace(/[aeiou]+s?$/, '') || name : name;
  return stem + end;
}

// (No place of these worlds is called by the name of a real one: Nagasaki, Rostov, Xinjiang.
// The syllables of the peoples make some of them by chance: data/names.json, "real".)
const REAL = new Set(N.real);
export function placeName(rng, ck) {
  let n = makePlaceName(rng, ck);
  for (let k = 0; k < 40 && REAL.has(n); k++) n = makePlaceName(rng, ck);
  return n;
}
function makePlaceName(rng, ck) {
  const n = cn(ck);
  if (n) {
    const E = CULTURES[ck].eponym;
    if (E && rng.chance(E.p)) return eponymOf(rng, ck);
    const x = rng.pick(n.start) + rng.pick(n.mid) + rng.pick(n.end); return x.charAt(0).toUpperCase() + x.slice(1).toLowerCase();
  }
  const s = rng.pick(P_START) + rng.pick(P_MID) + rng.pick(P_END);
  return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
}

// A realm's name is one of its people's patterns ("Kingdom of {n}") and a name to put in
// it. The two are kept apart, so that a realm can be called after its capital once the
// capital has a name (gen/realms.js).
export function realmNameParts(rng, ck) {
  const n = cn(ck);
  if (n) { const pattern = rng.pick(n.realm); return { pattern, place: placeName(rng, ck) }; }
  const place = placeName(rng);
  return { pattern: rng.pick(N.realm), place };
}
export function realmName(rng, ck) {
  const p = realmNameParts(rng, ck);
  return p.pattern.replace('{n}', p.place);
}

export function worldName(rng) {
  const s = rng.pick(P_START) + rng.pick(N.world.mid) + rng.pick(N.world.end);
  return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
}

// A surname written "his form|her form" in the tables (son of Koli|daughter of Koli,
// Borisov|Borisova) is taken in the form that suits the given name; a family's women's
// names are listed beside its given names.
const formOf = (n, family, first, ck) => placed(family.includes('|') ? family.split('|')[n.women && n.women.includes(first) ? 1 : 0] : family, first, ck);

// A byname "of {place}" cites a town that is on the map: one where people of the same
// family live (any town, if they have none). Which town goes with which given name is
// fixed for the world, and costs no throw of the dice, so nothing else is moved by it.
let PLACES = { all: [], by: {} };
export function registerPlaces(world) {
  const towns = (world.settlements || []).filter((s) => s.name && (s.tier === 'capital' || s.tier === 'city' || s.tier === 'town'));
  const by = {};
  for (const s of towns) { const C = CULTURES[s.culture], fam = C ? C.family || C.key : null; if (fam) (by[fam] = by[fam] || []).push(s.name); }
  PLACES = { all: towns.map((s) => s.name), by };
}
function placed(family, first, ck) {
  if (!family.includes('{place}')) return family;
  const C = ck && CULTURES[ck], fam = C ? C.family || C.key : '', list = PLACES.by[fam] && PLACES.by[fam].length ? PLACES.by[fam] : PLACES.all;
  if (!list.length) return family.replace('{place}', N.byname.noPlace);
  let h = 2166136261;
  for (const ch of `${first || ''}|${fam}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return family.replace('{place}', list[(h >>> 0) % list.length]);
}

export function familyName(rng, ck) {
  const n = cn(ck);
  if (n) return formOf(n, rng.pick(n.family), null, ck);
  return rng.pick(L_START) + rng.pick(L_END);
}

export function personName(rng, ck) {
  const n = cn(ck);
  if (n) {
    if (n.familyFirst) { const family = rng.pick(n.family), first = rng.pick(n.first); return `${formOf(n, family, first, ck)} ${first}`; }
    const first = rng.pick(n.first), family = rng.pick(n.family);
    return `${first} ${formOf(n, family, first, ck)}`;
  }
  return `${rng.pick(FIRST)} ${familyName(rng)}`;
}

// A person, with what a title needs to know of them: whether the given name is a woman's.
// `want` asks for a woman ('f') or a man ('m') where the people's names can tell.
export function personOf(rng, ck, want) {
  const n = cn(ck);
  if (!n) return { name: `${rng.pick(FIRST)} ${familyName(rng)}`, woman: false };
  const women = n.women || [];
  let first, family;
  if (n.familyFirst) { family = rng.pick(n.family); first = rng.pick(n.first); } else { first = rng.pick(n.first); family = rng.pick(n.family); }
  if (want && women.length) {
    const pool = n.first.filter((x) => women.includes(x) === (want === 'f'));
    if (pool.length && women.includes(first) !== (want === 'f')) first = pool[Math.floor(rng.next() * pool.length)];
  }
  const fam = formOf(n, family, first, ck);
  return { name: n.familyFirst ? `${fam} ${first}` : `${first} ${fam}`, first, woman: women.includes(first) };
}

export function firstName(rng, ck) {
  const n = cn(ck);
  if (n) return rng.pick(n.first);
  return rng.pick(FIRST);
}

export function tavernName(rng, ck) {
  const n = cn(ck);
  if (n) return rng.pick(n.tavern).replace('{a}', rng.pick(n.ta)).replace('{b}', rng.pick(n.tb));
  return N.tavern.pattern.replace('{a}', rng.pick(ADJ)).replace('{b}', rng.pick(NOUN));
}

export function deity(rng, ck) {
  const n = cn(ck);
  if (n) return { name: rng.pick(n.gods), domain: rng.pick(n.domains) };
  return { name: rng.pick(DEITY_A) + rng.pick(DEITY_B), domain: rng.pick(DOMAINS) };
}
