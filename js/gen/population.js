// Rural population and why villages exist.
//
// The numbers follow the historical rules of thumb:
//  - Peasants worked land within about an hour's walk (3 miles) of where they slept,
//    so villages stood a few miles apart, each ringed by its fields.
//  - Some 85-90% of people worked the land; towns lived on the surplus of their
//    hinterland. A market served the country within a few hours' walk; anything
//    further depended on roads (a day's journey was about 20 miles).
//  - Settlement hierarchies are fractal (Christaller): a town is ringed by villages,
//    which in turn have daughter hamlets further out wherever a road reaches.
//
// A 12-mile hex is about 125 square miles: on good farmland that is room for a dozen
// or more villages. The map shows the principal village of each hex; the panel says
// how many more there are.
import { neighbors, hexDistance } from './hexgrid.js';
import { produceFor, PRODUCE, BIOMES } from './land.js';

export const HEX_AREA_SQMI = 125;
// People per square mile on settled land, by terrain (medieval England peaked around
// 40-90 on good arable land; forest, hill and marsh country carried far fewer).
const DENSITY = { plains: 45, grass: 35, beach: 18, forest: 9, hills: 14, swamp: 5, tundra: 2, desert: 1, mountain: 2, snow: 0 };

export function ruralDensity(hx) {
  if (hx.water) return 0;
  let d = DENSITY[hx.biome] || 0;
  if (hx.river) d *= 1.3;
  if (hx.coastal) d *= 1.1;
  return d;
}

// Daughter settlements: wherever a road runs out past the walking range of existing
// villages through workable land, someone settles beside it. Their parent is the
// nearest settlement back along the road: a village's village.
export function addSatellites({ rng, hexes, settlements, addSettlement, findPath, roads, inCore }) {
  const added = [];
  const candidates = hexes.filter((hx) => hx.road && !hx.water && hx.settlement < 0 && ruralDensity(hx) >= 12 && hx.realm >= 0 && inCore(hx.i, 2));
  rng.shuffle(candidates);
  for (const hx of candidates) {
    if (settlements.some((o) => hexDistance(o.hex, hx.i) < 2)) continue;
    const parent = settlements.filter((o) => o.tier !== 'fort' && hexDistance(o.hex, hx.i) <= 3)
      .sort((a, b) => hexDistance(a.hex, hx.i) - hexDistance(b.hex, hx.i))[0];
    if (!parent) continue;
    const v = addSettlement(hx, 'village', parent.id);
    v.satellite = true;
    v.produce = produceFor(hx, rng);
    v.supply = [...new Set(v.produce.map((p) => PRODUCE[p].cat))];
    v.realm = hx.realm;
    parent.villages.push(v.id);
    // Its goods reach the market town at the top of the chain.
    let top = parent;
    while (top.parent >= 0 && top.tier === 'village') top = settlements[top.parent];
    for (const c of v.supply) if (!top.supply.includes(c)) top.supply.push(c);
    const path = findPath(hx.i, parent.hex);
    if (path) { path.forEach((p) => (hexes[p].road = true)); roads.push({ path, long: false }); }
    added.push(v);
    if (added.length > 40) break;
  }
  return added;
}

// Who farms where, and how many people each place holds.
export function computePopulation({ hexes, settlements }) {
  const N = hexes.length;
  // Each hex is worked from the settlement that can reach it most cheaply.
  // Off-road, fields more than about a hex away are out of reach; roads extend that.
  const cost = new Float32Array(N).fill(Infinity), owner = new Int32Array(N).fill(-1);
  const heap = [];
  const push = (c, i, s) => {
    heap.push([c, i, s]);
    for (let k = heap.length - 1; k > 0;) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; }
  };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      for (let k = 0; ;) {
        let m = k; const l = 2 * k + 1, r = l + 1;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === k) break;
        [heap[k], heap[m]] = [heap[m], heap[k]]; k = m;
      }
    }
    return top;
  };
  for (const s of settlements) { cost[s.hex] = 0; owner[s.hex] = s.id; push(0, s.hex, s.id); }
  const LIMIT = 1.6;
  while (heap.length) {
    const [c, i, s] = pop();
    if (c > cost[i]) continue;
    for (const n of neighbors(i)) {
      if (n < 0 || hexes[n].water) continue;
      const step = hexes[n].road ? 0.55 : (BIOMES[hexes[n].biome].move || 1);
      const nc = c + step;
      if (nc < cost[n] && nc <= LIMIT) { cost[n] = nc; owner[n] = s; push(nc, n, s); }
    }
  }
  for (const s of settlements) { s.catchment = 0; s.farmHexes = 0; }
  for (const hx of hexes) {
    const full = ruralDensity(hx) * HEX_AREA_SQMI;
    // Land nobody can reach from a settlement holds only scattered farmsteads.
    hx.ruralPop = Math.round(owner[hx.i] >= 0 ? full : full * 0.05);
    hx.servedBy = owner[hx.i];
    if (owner[hx.i] >= 0) { const s = settlements[owner[hx.i]]; s.catchment += hx.ruralPop; s.farmHexes++; }
  }
  // Villages: the principal village holds a slice of its land's people; the rest live
  // in smaller villages and hamlets a few miles apart.
  for (const s of settlements) {
    if (s.tier !== 'village') continue;
    s.pop = Math.round(Math.max(40, Math.min(700, 60 + s.catchment * 0.012)) / 10) * 10;
    s.hamlets = Math.max(0, Math.round((s.catchment - s.pop) / 230));
    if (s.kind === 'mining camp') { s.pop = Math.min(s.pop, 150); s.hamlets = Math.min(s.hamlets, 2); }
  }
  // Towns live on the surplus of everything that feeds them (their own fields plus all
  // the villages below them). Roughly one person in ten can live off others' food;
  // capitals also draw taxes from the realm.
  // (Many small market villages also take a slice, so the named towns take less.)
  const share = { town: 0.06, city: 0.09, capital: 0.12, fort: 0 };
  const hinterland = (s) => s.catchment + s.villages.reduce((a, v) => a + hinterland(settlements[v]), 0);
  for (const s of settlements) {
    if (s.tier === 'village' || s.tier === 'fort') continue;
    s.hinterland = hinterland(s);
    let p = s.hinterland * share[s.tier];
    if (s.tier === 'capital') p += settlements.filter((o) => o.realm === s.realm && o !== s && o.tier !== 'village').length * 600;
    if (s.boom) p *= 1.5; // boom towns import food at any price
    s.pop = Math.round(Math.max({ town: 500, city: 2000, capital: 6000 }[s.tier], p) / 10) * 10;
    // Small towns still send many of their own people out to the fields each morning.
    s.fieldWorkers = s.tier === 'town' ? 0.4 : s.tier === 'city' ? 0.15 : 0.05;
  }
}
