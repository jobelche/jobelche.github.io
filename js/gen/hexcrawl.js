// What a party finds when exploring a single hex.
import { makeRng } from './rng.js';
import { placeName, personName } from './names.js';
import { BIOMES } from './land.js';
import { hexDistance } from './hexgrid.js';
import { TABLES } from './tables.js';

// Everything a party can meet or find is data (data/hexcrawl.json).
// Encounters use a 2d6 reaction roll: 2 is potentially violent, 12 is friendly ("bands").
// The roll is modified by where you are: near towns and on travelled roads people are
// mostly honest folk going about their business; far from both, desperate ones. What is
// met at each band is drawn from "land", with the less friendly bands coloured by the
// kind of country ("biomeDanger"); on water from "sea", or from "lake" (a lake has no
// pirates or warships: fishermen, ferrymen, the weather and the odd toll-boat).
// The table also holds what may stand in a hex ("features"), its rumours, what the land
// yields, the weather, who lives out there, the words landmarks are named from, how hard
// foraging is, and how far each size of place makes the country round it safer ("reach").
const X = TABLES.hexcrawl;
const BANDS = X.bands, POOLS = X.land, BIOME_DANGER = X.biomeDanger, SEA = X.sea, LAKE = X.lake;
const FEATURES = X.features.map((f) => [f.name, f.note]), RUMORS = X.rumors, RESOURCES = X.resources, WEATHER = X.weather;

export function rollEntry(table, total) {
  const t = Math.max(2, Math.min(12, total));
  return table.find((e) => t >= e.min && t <= e.max);
}

export function exploreHex(world, hx) {
  const rng = makeRng(`${world.seed}:hex${hx.i}`);
  const b = BIOMES[hx.biome];
  if (b.water) {
    const table = BANDS.map((band) => ({ ...band, text: rng.pick((hx.lakeHex ? LAKE : SEA)[band.tone]) }));
    return { water: true, table, mod: 0, modWhy: [], chance: 1 };
  }
  // 12 miles: about 4 hours on a road, 6 across open country, much longer in rough land.
  const travelHours = hx.road ? 4 : Math.round(6 * (b.move || 1) * (hx.river ? 1.1 : 1));
  const feature = rng.chance(0.3) ? rng.pick(FEATURES) : null;
  // Reaction table for this hex.
  const table = BANDS.map((band) => {
    let pool = POOLS[band.tone];
    if ((band.tone === 'Hostile' || band.tone === 'Wary') && BIOME_DANGER[hx.biome]) pool = pool.concat(BIOME_DANGER[hx.biome]);
    return { ...band, text: rng.pick(pool) };
  });
  // Modifier from people and roads nearby.
  let near = Infinity, nearName = null;
  for (const st of world.settlements) {
    const d = hexDistance(st.hex, hx.i);
    const reach = X.reach[st.tier];
    if (d <= reach && d < near) { near = d; nearName = st.name; }
  }
  const mod = [], add = (n, why) => mod.push([n, why]);
  if (near === 0) add(2, `in ${nearName}'s fields`);
  else if (near < Infinity) add(1, `near ${nearName}`);
  if (hx.road) add(1, 'on a travelled road');
  else if (hx.oldRoad) add(0, 'on an overgrown old road');
  if (near === Infinity && !hx.road) add(-1, 'far from any settlement');
  if (hx.know < 0.4) add(-1, 'wild country');
  if (hx.know < 0.15) add(-1, 'beyond the maps');
  const total = Math.max(-3, Math.min(3, mod.reduce((a, [n]) => a + n, 0)));
  // How often you meet anyone: busier near people.
  const chance = near < Infinity || hx.road ? 2 : 1;
  const rumor = rng.chance(0.06) ? rng.pick(RUMORS) : null;
  const pickR = rng.pick(RESOURCES[hx.biome] || ['None']), resource = hx.saltIn ? 'Salt' : pickR; // a salt lake's shore is all salt
  const local = rng.chance(0.4) ? `${personName(rng)}, a ${rng.pick(X.locals)}` : null;
  const landmark = rng.chance(0.35) ? `${rng.pick(X.landmarks.first)} ${rng.pick(X.landmarks.second)} of ${placeName(rng)}` : null;
  return {
    travelHours,
    dangerDC: 8 + Math.round((1 - (hx.road ? 0.5 : 0)) * rng.int(2, 8)),
    feature, table, mod: total, modWhy: mod.filter(([n]) => n).map(([n, w]) => `${n > 0 ? '+' : ''}${n} ${w}`), chance, resource, local, landmark, rumor,
    weather: rng.pick(WEATHER),
    forage: X.forage[hx.biome],
  };
}
