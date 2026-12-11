// Land classes and what the land produces.
import { TABLES, byKey } from './tables.js';
import { landTraits, draw, allowed } from './traits.js';
export const BIOMES = {
  deep: { name: 'Deep Ocean', color: '#2a4d74', water: true },
  ocean: { name: 'Ocean', color: '#3a6a98', water: true },
  coast: { name: 'Shallows', color: '#5b8fbd', water: true },
  lake: { name: 'Lake', color: '#4f86b8', water: true },
  beach: { name: 'Beach', color: '#e0d29b', move: 1 },
  plains: { name: 'Plains', color: '#b5c97a', move: 1 },
  grass: { name: 'Grassland', color: '#94bb64', move: 1 },
  forest: { name: 'Forest', color: '#5a8f4a', move: 2 },
  swamp: { name: 'Swamp', color: '#6f8460', move: 3 },
  desert: { name: 'Desert', color: '#e3c584', move: 2 },
  hills: { name: 'Hills', color: '#b6a772', move: 2 },
  mountain: { name: 'Mountains', color: '#9a8f82', move: 3 },
  snow: { name: 'Snowy Peaks', color: '#eef1f4', move: 4 },
  tundra: { name: 'Tundra', color: '#c4ccbd', move: 2 },
};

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


export const TIER_LABEL = { capital: 'Capital', city: 'City', town: 'Town', village: 'Village', fort: 'Fort' };
export const placeKind = (s) => (s.kind ? s.kind.charAt(0).toUpperCase() + s.kind.slice(1) : TIER_LABEL[s.tier]);
