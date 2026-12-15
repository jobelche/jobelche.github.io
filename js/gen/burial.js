// What a people do with their dead, and what a place keeps for them.
//
// Not every people digs a grave. Some raise mounds, some build houses for the dead in
// streets outside the walls, some burn them at the water's edge, some give them to the
// birds on a tower or a platform, some keep only their names on tablets, and some bury
// them under the floor at home and keep no ground at all. The rites are data
// (data/burial.json): each has what it needs and what it likes (gen/traits.js), and a
// people draws one for itself in each world by who it is, what it believes, how it builds
// and lives, and the land of its homeland. So a rite goes with a people as its faith and
// its houses do, and the same people may bury differently in another world.
//
// A place keeps the rite of its people (a village keeps a simpler one where theirs needs
// a town; a fort or a camp sends its dead home). Where the ground lies and what stands on
// it is worked out with the town itself (places/graves.js).
import { TABLES } from './tables.js';
import { makeRng } from './rng.js';
import { offers, plus } from './traits.js';
import { CULTURES } from './culture.js';
import { homeland } from './calendar.js';
import { PACKS } from './styles.js';

export const BURIAL = TABLES.burial;
const RITES = BURIAL.rites, BY = Object.fromEntries(RITES.map((r) => [r.key, r]));
export const riteOf = (key) => BY[key] || null;

// What is known of a people when it comes to their dead: their homeland, their kin and
// way of life, the faith they hold in this world and what they build in.
export function burialTraits(world, ck) {
  const C = CULTURES[ck] || {}, P = (world.peoples || {})[ck] || {};
  const faith = world.faiths && P.faith != null ? world.faiths[P.faith] : null, pack = PACKS[P.pack];
  return plus(homeland(world, ck), [...(C.gives || []), ...(C.traits || []), ...(faith ? [`faith:${faith.kind}`] : []), ...((pack && pack.gives) || [])]);
}

const made = new WeakMap();
// The rite of a people in this world.
export function burialOf(world, ck) {
  if (!made.has(world)) made.set(world, new Map());
  const cache = made.get(world);
  // (The chances are sharpened, so that a people mostly buries as its kin, its faith and
  // its land would have it, and now and then does not.)
  if (!cache.has(ck)) cache.set(ck, makeRng(`${world.seed}:burial:${ck}`).weighted(offers(RITES, burialTraits(world, ck), { base: BURIAL.choice.base, pull: BURIAL.choice.pull }).map(([e, w]) => [e, Math.pow(w, BURIAL.choice.sharp)])));
  return cache.get(ck);
}

// The rite one place keeps, or null if it keeps no ground for the dead at all (a fort, a
// guard post, a mining camp).
export function burialFor(world, s) {
  if (!world || !s || !CULTURES[s.culture]) return null;
  if (BURIAL.none.tiers.includes(s.tier) || BURIAL.none.kinds.includes(s.kind)) return null;
  let rite = burialOf(world, s.culture);
  if (rite.small && s.tier === 'village' && BY[rite.small]) rite = BY[rite.small];
  if (rite.site === 'coast' && !s.coastal && BY[rite.else]) rite = BY[rite.else];
  return rite;
}

// Which side of a place something lies on, in words (x east, y south).
export function sideOf(x, y) {
  const k = Math.round(Math.atan2(y, x) / (Math.PI / 4));
  return BURIAL.words.sides[((k % 8) + 8) % 8];
}

// What is said of a place's dead: its rite's own sentence, with the ground's name and the
// side it lies on; and of a capital, whose tomb stands there.
export function burialText(world, s, ground) {
  const rite = burialFor(world, s);
  if (!rite) return BURIAL.none.told;
  if (!ground || rite.ground === false) return rite.ground === false ? rite.told : rite.about;
  let out = rite.told.replace('{name}', ground.name).replace('{side}', ground.side);
  if (ground.great) out += ` ${BURIAL.words.great.replace('{label}', ground.great.label).replace('{who}', ground.great.who)}`;
  return out;
}
