// Land classes and what the land produces.
import { TABLES, byKey } from './tables.js';
import { landTraits, draw, allowed } from './traits.js';
// The kinds of land (data/land.json): what each is called, its colour on the plain hex
// map, whether it is water, how slow it is to cross ("move"), how many people a square
// mile of it keeps when it is not ploughed ("wild"), and what a town in it mostly lives by.
export const BIOMES = byKey(TABLES.land.biomes);
// What a hex of land is called, and how a traveller speaks of it. Cold bare land that owes
// its cold to its height is not the tundra of the far north (data/land.json, "high").
export const isHigh = (hx) => { const b = BIOMES[hx.biome]; return !!(b && b.high && hx.h >= b.high.at); };
export const landName = (hx) => (isHigh(hx) ? BIOMES[hx.biome].high.name : BIOMES[hx.biome].name);
export const landWalked = (key, high) => { const b = BIOMES[key]; return b ? (high && b.high ? b.high.walked : b.walked) || b.name.toLowerCase() : key; };

// What the land yields (data/produce.json): crops, herds, timber, fish and ores, each
// with the land it needs. A village's produce is drawn from those that make sense where
// it stands (gen/traits.js): rice wants warmth and water, dates a desert with a river,
// coconuts a hot wet shore, furs the cold; so none of them turns up where it could not
// grow. Each entry also says what a village living by it is built of ("homes"), and
// whether it is milled, brewed, mined from a pit or fished from boats.
export const PRODUCE = byKey(TABLES.produce);
// What a mining camp digs: two of the ores and stones its ground can hold.
export function minedAt(hx, rng) {
  const ctx = landTraits(hx);
  let pool = TABLES.produce.filter((e) => e.pit && allowed(e, ctx));
  if (!pool.length) pool = TABLES.produce.filter((e) => e.pit);
  return rng.shuffle(pool.map((e) => e.key)).slice(0, 2);
}
export function produceFor(hx, rng) {
  const ctx = landTraits(hx);
  const a = draw(rng, TABLES.produce, ctx), b = draw(rng, TABLES.produce, ctx);
  return a === b ? [a.key] : [a.key, b.key];
}


// The sizes of place (data/tiers.json): what each is called, how many people it may hold,
// how many it grows to for each measure of food its land gives, and how it ranks for what
// its shops can stock.
export const TIERS = byKey(TABLES.tiers);
export const TIER_LABEL = Object.fromEntries(TABLES.tiers.map((t) => [t.key, t.label]));
// (A capital is where a government sits, not a size: where it is no more than a town, that is said.)
export const placeKind = (s) => (s.kind ? s.kind.charAt(0).toUpperCase() + s.kind.slice(1) : s.tier === 'capital' && s.size === 'town' ? 'Capital, a town in size' : TIER_LABEL[s.tier]);
