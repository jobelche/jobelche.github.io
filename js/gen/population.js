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
import { TABLES } from './tables.js';
import { neighbors, hexDistance } from './hexgrid.js';
import { foundedAt, stepsApart } from './settlements.js';
import { produceFor, PRODUCE, BIOMES } from './land.js';
import { makeRng } from './rng.js';

export const HEX_AREA_SQMI = 125;
// People per square mile. Fertile ground is scarce (fertility.js), and it is what feeds
// people: a square mile of it under the plough keeps about 165 villagers (four acres
// each, with fallow), or about 80 where families live apart on their own big farms.
// Land that is not ploughed carries only herders, woodcutters, fishers and hunters.
// (The numbers are data: data/land.json, "wild" on each kind of land and "farm".)
export const WILD_DENSITY = Object.fromEntries(TABLES.land.biomes.filter((b) => b.wild != null).map((b) => [b.key, b.wild]));
export const FARM_DENSITY = TABLES.land.farm;

export function ruralDensity(hx) {
  if (hx.water) return 0;
  return (WILD_DENSITY[hx.biome] || 0) + (hx.fertile || 0) * (hx.pattern === 'homesteads' ? FARM_DENSITY.homesteads : FARM_DENSITY.villages) + (hx.coastal ? 2 : 0);
}

// Daughter settlements: wherever a road runs out past the walking range of existing
// villages through workable land, someone settles beside it. Their parent is the
// nearest settlement back along the road: a village's village.
// (On the land: it stands at a spot of the road's own way, and keeps its distance from the
// places there are as the crow flies.)
export function addSatellites({ rng, hexes, settlements, addSettlement, findPath, roads, inCore }) {
  const added = [], S = TABLES.setting.founding.places.daughter;
  const fits = (hx) => hx && hx.road && !hx.water && hx.settlement < 0 && ruralDensity(hx) >= 12 && hx.realm >= 0 && inCore(hx.i, 2);
  // Where the roads run: the spots of each road's way, or the middle of a hex whose road
  // has none.
  const candidates = [], seen = new Set();
  for (const r of roads) for (const [x, y, h] of r.path.way || r.path.map((i) => [hexes[i].x, hexes[i].y, i])) {
    const key = `${Math.round(x)},${Math.round(y)}`;
    if (seen.has(key) || !fits(hexes[h])) continue;
    seen.add(key); candidates.push({ hx: hexes[h], at: [x, y] });
  }
  rng.shuffle(candidates);
  for (const { hx, at } of candidates) {
    if (hx.settlement >= 0 || settlements.some((o) => stepsApart(foundedAt(o, hexes), at) < S.apart)) continue;
    const parent = settlements.filter((o) => o.tier !== 'fort' && stepsApart(foundedAt(o, hexes), at) <= S.parent)
      .sort((a, b) => stepsApart(foundedAt(a, hexes), at) - stepsApart(foundedAt(b, hexes), at))[0];
    if (!parent) continue;
    const v = addSettlement(hx, 'village', parent.id);
    v.at = at;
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
    if (added.length > S.most) break;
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
    const per = { nucleated: 230, homesteads: 15, estates: 160, hamlets: 30 }[s.pattern || 'nucleated'];
    s.hamlets = Math.max(0, Math.round((s.catchment - s.pop) / per));
    if (s.pattern === 'homesteads') s.pop = Math.round(Math.max(20, Math.min(120, s.pop * 0.25)) / 10) * 10;
    if (s.pattern === 'estates') s.pop = Math.round(Math.max(40, Math.min(300, s.pop * 0.6)) / 10) * 10;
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

// ---- How the countryside is organised.
// Where life is dangerous (borders, the edge of the wilds) or a lord holds the land,
// people cluster in nucleated villages around a manor. Deep inside a strong, settled
// realm, free farmers spread out onto homesteads and carry their goods to market
// themselves. In the old imperial heartlands, great estates (villas) survive, worked by
// labourers. Rough upland and forest is settled in small hamlets.
// (What each pattern is called and how it is told is data: data/land.json, "patterns".)
export const PATTERNS = Object.fromEntries(TABLES.land.patterns.map((p) => [p.key, p]));
// How the country of a hex is told: by its pattern of settlement, or, where there are too
// few people in the hex for the pattern to show (and no village stands in it), in the
// pattern's words for thin country.
export const THIN_FOLK = 1000;
const thinHere = (hx, villageHere) => { const P = PATTERNS[hx.pattern]; return !!(P && P.thin && !villageHere && (hx.ruralPop || 0) < THIN_FOLK); };
export const countryNote = (hx, villageHere = hx.settlement >= 0) => (PATTERNS[hx.pattern] ? (thinHere(hx, villageHere) ? PATTERNS[hx.pattern].thin : PATTERNS[hx.pattern].note) : '');
export const countryLabel = (hx, villageHere = hx.settlement >= 0) => (PATTERNS[hx.pattern] ? (thinHere(hx, villageHere) ? PATTERNS[hx.pattern].thinLabel || PATTERNS[hx.pattern].label : PATTERNS[hx.pattern].label) : '');

export function assignPatterns({ seed, hexes, realms, empires }) {
  const N = hexes.length;
  // Distance to the nearest border or unclaimed land.
  const dist = new Int32Array(N).fill(99);
  const q = [];
  for (const hx of hexes) {
    if (hx.water) continue;
    if (hx.realm < 0 || neighbors(hx.i).some((n) => n >= 0 && !hexes[n].water && hexes[n].realm !== hx.realm)) { dist[hx.i] = 0; q.push(hx.i); }
  }
  for (let k = 0; k < q.length; k++) {
    const c = q[k];
    for (const n of neighbors(c)) if (n >= 0 && !hexes[n].water && dist[n] > dist[c] + 1) { dist[n] = dist[c] + 1; q.push(n); }
  }
  for (const r of realms) {
    const rr = makeRng(`${seed}:order:${r.id}`);
    r.order = (r.founded < -200 ? rr.chance(0.7) : rr.chance(0.3)) ? 'strong' : 'weak';
  }
  for (const hx of hexes) {
    if (hx.water) continue;
    hx.borderDist = dist[hx.i];
    const frontier = dist[hx.i] <= 2 || hx.know < 0.4;
    const realm = hx.realm >= 0 ? realms[hx.realm] : null;
    const patch = makeRng(`${seed}:pat:${Math.floor(hx.col / 5)}:${Math.floor(hx.row / 5)}`);
    const heartland = empires.some((e) => hexDistance(e.center, hx.i) <= e.radius * 0.6);
    let p;
    if (['hills', 'forest', 'tundra', 'swamp', 'mountain'].includes(hx.biome)) p = frontier ? 'nucleated' : 'hamlets';
    else if (frontier || !realm) p = 'nucleated';
    // Estates need good land to be worth holding. Families on their own scattered farms
    // are found where good land is thin; where it is plentiful people gather in villages
    // and work it together.
    else if (heartland && hx.t > 0.35 && (hx.fertile || 0) >= 0.08 && patch.chance(0.55)) p = 'estates';
    else if (realm.order === 'strong' && (hx.fertile || 0) < 0.14) p = 'homesteads';
    else p = 'nucleated';
    hx.pattern = p;
  }
}

// What each village-tier settlement actually is, given how its country is organised.
export function applyPatterns({ hexes, settlements }) {
  for (const s of settlements) {
    if (s.tier !== 'village' || s.kind === 'mining camp') continue;
    const p = hexes[s.hex].pattern;
    s.pattern = p;
    if (p === 'homesteads') s.kind = 'crossroads hamlet';
    else if (p === 'estates') s.kind = 'estate';
  }
}
