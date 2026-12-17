// Stage: where people could live. Water sources (river, coast, lake, spring, or rain
// caught in cisterns), food from the land, and how many people the land within a
// day's walk could feed.
import { within, HEX } from './hexgrid.js';
import { cellBiome, CS } from './terrain.js';
import { makeFertility, FERTILE } from './fertility.js';

// Food from land that is not ploughed: grazing, game, fish, nuts and roots. Ploughland adds
// far more, but only where the ground is fertile (hx.fertile, from fertility.js): a hex
// that is one part in eight good farmland scores about what open plains used to.
const WILD = { plains: 0.6, grass: 0.8, beach: 0.7, forest: 0.9, hills: 0.8, swamp: 0.5, tundra: 0.35, desert: 0.05, mountain: 0.2, snow: 0, lake: 1.5, coast: 1.2, ocean: 0.3, deep: 0 };
const FARMED = 18; // food from a hex that is all fertile ground

export function assessLand(rng, hexes) {
  // Springs: rare wells of water in dry or rough country.
  for (const hx of hexes) {
    if (hx.water || hx.river || hx.coastal) continue;
    if ((hx.biome === 'desert' && rng.chance(0.07)) || ((hx.biome === 'hills' || hx.biome === 'tundra') && rng.chance(0.03))) hx.spring = true;
  }
  for (const hx of hexes) {
    // Beside a lake: four square miles or more of fresh lake lie in this hex, or a tarn big
    // enough to build by, so its shore is here to stand on. (A lake that fills the next hex
    // may be miles off.) A salt lake is no water to live on.
    hx.lakeside = !hx.water && (hx.lakeIn || !!hx.tarnBig);
    hx.food = hx.saltHex ? 0.1 : (WILD[hx.biome] || 0) + FARMED * (hx.fertile || 0) + (hx.river && !hx.water ? 0.5 : 0) + (hx.spring ? 1.5 : 0);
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

// ---- What the land can keep, reckoned on the land -----------------------------------------
// The same reckoning as a hex's (what grows wild, what fertile ground yields, what a river
// and the water add), made at spots a third of a hex apart over the land itself and not
// over hexes: how many people the country round a spot could feed (the food of the land
// within two and a half hex steps of it, the nearer counting more, in the same measure as
// a hex's "cap"), and whether there is water to drink at the spot. Towns are founded on
// the best of these spots (gen/settlements.js), wherever in a hex they fall.
const SPOT = 4; // map units between spots
export function landKeep({ seed, terrain: T }) {
  const STEP = HEX * Math.sqrt(3), AREA = 1.5 * Math.sqrt(3) * HEX * HEX, F = makeFertility(T, seed);
  const w = Math.floor((T.W * CS) / SPOT), h = Math.floor((T.H * CS) / SPOT), n = w * h;
  const hilly = new Uint8Array(n);
  const food = new Float32Array(n), kind = new Uint8Array(n); // kind: 0 water, 1 land, 2 land with running water, 3 land no town can stand on
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = (i + 0.5) * SPOT, y = (j + 0.5) * SPOT, k = Math.min(T.H - 1, Math.floor(y / CS)) * T.W + Math.min(T.W - 1, Math.floor(x / CS)), q = j * w + i;
    if (T.water[k]) { food[q] = T.lake[k] ? WILD.lake : T.elev[k] > -0.1 ? WILD.coast : T.elev[k] > -0.4 ? WILD.ocean : 0; continue; }
    const biome = cellBiome(T.elev[k], T.rain[k], T.temp[k]), river = T.flow[k] > T.riverThr * 2;
    food[q] = (WILD[biome] || 0) + (F.at(x, y) >= FERTILE ? FARMED : 0) + (river ? 0.5 : 0);
    kind[q] = biome === 'mountain' || biome === 'snow' ? 3 : river ? 2 : 1;
    if (biome === 'hills') hilly[q] = 1;
  }
  const R = Math.ceil((2.5 * STEP) / SPOT), near = Math.ceil((0.55 * STEP) / SPOT), share = (SPOT * SPOT) / AREA, spots = [];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const q = j * w + i;
    if (kind[q] !== 1 && kind[q] !== 2) continue;
    let cap = 0, water = kind[q] === 2, rough = 0, all = 0;
    for (let dj = -R; dj <= R; dj++) for (let di = -R; di <= R; di++) {
      const i1 = i + di, j1 = j + dj;
      if (i1 < 0 || j1 < 0 || i1 >= w || j1 >= h) continue;
      const d = Math.hypot(di, dj) * SPOT / STEP;
      if (d > 2.5) continue;
      const p = j1 * w + i1;
      cap += food[p] * (d < 0.5 ? 1 : d < 1.5 ? 0.8 : 0.5);
      // (Mining country within a day: hills and mountains, by what share of the land in reach.)
      if (d <= 1.5 && kind[p]) { all++; if (kind[p] === 3 || hilly[p]) rough++; }
      if (!water && Math.abs(di) <= near && Math.abs(dj) <= near && (kind[p] === 0 ? food[p] >= WILD.coast : kind[p] === 2)) water = true;
    }
    spots.push({ x: (i + 0.5) * SPOT, y: (j + 0.5) * SPOT, cap: cap * share, water, ore: all ? rough / all : 0, hill: !!hilly[q], river: kind[q] === 2 });
  }
  return spots;
}
