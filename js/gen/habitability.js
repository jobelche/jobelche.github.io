// Stage: where people could live. Water sources (river, coast, lake, spring, or rain
// caught in cisterns), food from the land, and how many people the land within a
// day's walk could feed.
import { neighbors, within } from './hexgrid.js';

const FOOD = { plains: 3, grass: 2.8, beach: 1.2, forest: 1.1, hills: 1, swamp: 0.6, tundra: 0.4, desert: 0.1, mountain: 0.2, snow: 0, lake: 1.5, coast: 1.2, ocean: 0.3, deep: 0 };

export function assessLand(rng, hexes) {
  // Springs: rare wells of water in dry or rough country.
  for (const hx of hexes) {
    if (hx.water || hx.river || hx.coastal) continue;
    if ((hx.biome === 'desert' && rng.chance(0.07)) || ((hx.biome === 'hills' || hx.biome === 'tundra') && rng.chance(0.03))) hx.spring = true;
  }
  for (const hx of hexes) {
    hx.lakeside = !hx.water && neighbors(hx.i).some((n) => n >= 0 && hexes[n].biome === 'lake');
    hx.food = (FOOD[hx.biome] || 0) + (hx.river && !hx.water ? 1.5 : 0) + (hx.spring ? 1.5 : 0);
    hx.hasWater = !hx.water && (hx.river > 0 || hx.coastal || hx.lakeside || hx.spring);
    hx.cistern = !hx.water && !hx.hasWater && hx.biome !== 'desert' && hx.m >= 0.45;
  }
  const capacity = (i) => {
    let c = 0;
    for (const [n, d] of within(i, 2)) c += hexes[n].food * (d === 0 ? 1 : d === 1 ? 0.8 : 0.5);
    return c;
  };
  // Cisterns hold only so much: a cistern town can never grow past a small town.
  for (const hx of hexes) hx.cap = (hx.hasWater || hx.cistern) && !['mountain', 'snow'].includes(hx.biome) ? capacity(hx.i) * (hx.hasWater ? 1 : 0.5) : 0;
}
