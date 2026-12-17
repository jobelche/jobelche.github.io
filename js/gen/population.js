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
import { neighbors, hexDistance, hexAt, HEX } from './hexgrid.js';
import { landGrid } from './habitability.js';
import { cellAt } from './domains.js';
import { makeNoise } from './noise.js';
import { foundedAt, stepsApart, groundAt } from './settlements.js';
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
export function addSatellites(world) {
  const { rng, hexes, settlements, addSettlement, findPath, roads, inCoreAt } = world;
  const added = [], S = TABLES.setting.founding.places.daughter;
  // (Whether the ground can keep a village is judged where it would stand: what the country
  // within half a hex or so of the spot carries, not what its hex does.)
  const G = landGrid(world);
  const carries = (x, y) => {
    const q = spotNear(G, x, y, 2);
    if (q < 0) return 0;
    const i = q % G.w, j = (q / G.w) | 0;
    let sum = 0, m = 0;
    for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) { const i1 = i + di, j1 = j + dj, p = j1 * G.w + i1; if (i1 < 0 || j1 < 0 || i1 >= G.w || j1 >= G.h || !G.kind[p]) continue; sum += (WILD_DENSITY[G.biomes[G.bio[p] - 1]] || 0) + (G.fert[p] / 4) * FARM_DENSITY.villages; m++; }
    return m ? sum / m : 0;
  };
  const fits = (hx) => hx && hx.road && !hx.water && hx.settlement < 0 && hx.realm >= 0;
  // Where the roads run: the spots of each road's way, or the middle of a hex whose road
  // has none.
  const candidates = [], seen = new Set();
  for (const r of roads) for (const [x, y, h] of r.path.way || r.path.map((i) => [hexes[i].x, hexes[i].y, i])) {
    const key = `${Math.round(x)},${Math.round(y)}`;
    if (seen.has(key) || !fits(hexes[h]) || !inCoreAt(x, y, 2) || carries(x, y) < S.carries) continue;
    seen.add(key); candidates.push({ hx: hexes[h], at: [x, y] });
  }
  rng.shuffle(candidates);
  for (const { hx, at } of candidates) {
    if (hx.settlement >= 0 || settlements.some((o) => stepsApart(foundedAt(o, hexes), at) < S.apart)) continue;
    const parent = settlements.filter((o) => o.tier !== 'fort' && stepsApart(foundedAt(o, hexes), at) <= S.parent)
      .sort((a, b) => stepsApart(foundedAt(a, hexes), at) - stepsApart(foundedAt(b, hexes), at))[0];
    if (!parent) continue;
    const v = addSettlement(hx, 'village', parent.id, at);
    v.at = at;
    v.satellite = true;
    v.produce = produceFor(groundAt(world, at, hx, 'village'), rng);
    v.supply = [...new Set(v.produce.map((p) => PRODUCE[p].cat))];
    v.realm = hx.realm;
    parent.villages.push(v.id);
    // Its goods reach the market town at the top of the chain.
    let top = parent;
    while (top.parent >= 0 && top.tier === 'village') top = settlements[top.parent];
    for (const c of v.supply) if (!top.supply.includes(c)) top.supply.push(c);
    const path = hx.settlement === v.id ? findPath(hx.i, parent.hex) : null;
    if (path) { path.forEach((p) => (hexes[p].road = true)); roads.push({ path, long: false }); }
    added.push(v);
    if (added.length > S.most) break;
  }
  return added;
}

// Who farms where, and how many people each place holds.
// The country on the land (domains.country): a raster of the land's own grid of spots
// (gen/habitability.js), each spot a fifth of a hex across, with the custom its people
// settle by, the place it is worked from, and how many country people live on it. A hex
// reads what its ground comes to: its people are those of the spots in it, its custom and
// its market those of most of them. (Rules: data/setting.json, "country".)
const STEP = HEX * Math.sqrt(3), COUNTRY = TABLES.setting.country;
const AROUND = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];
// Spreading over the spots of the land from several at once: each spot goes to whichever
// seed reaches it most cheaply. seeds: [spot, who]; going(q): what a hex step over spot q
// costs; nothing is reached beyond `limit`.
function spreadSpots(G, seeds, going, limit) {
  const best = new Float64Array(G.n).fill(Infinity), who = new Int32Array(G.n).fill(-1), unit = G.SPOT / STEP;
  const hc = [], hi = [];
  const push = (c, i) => { let j = hc.length; hc.push(c); hi.push(i); while (j > 0) { const p = (j - 1) >> 1; if (hc[p] <= c) break; hc[j] = hc[p]; hi[j] = hi[p]; j = p; } hc[j] = c; hi[j] = i; };
  const pop = () => { const c = hc[0], i = hi[0], lc = hc.pop(), li = hi.pop(), m = hc.length; if (m) { let j = 0; for (;;) { let k = 2 * j + 1; if (k >= m) break; if (k + 1 < m && hc[k + 1] < hc[k]) k++; if (hc[k] >= lc) break; hc[j] = hc[k]; hi[j] = hi[k]; j = k; } hc[j] = lc; hi[j] = li; } return [c, i]; };
  for (const [q, k] of seeds) if (q >= 0 && best[q] > 0) { best[q] = 0; who[q] = k; push(0, q); }
  while (hc.length) {
    const [c, q] = pop();
    if (c > best[q]) continue;
    const x = q % G.w, y = (q / G.w) | 0;
    for (const [dx, dy, len] of AROUND) {
      const x1 = x + dx, y1 = y + dy;
      if (x1 < 0 || y1 < 0 || x1 >= G.w || y1 >= G.h) continue;
      const p = y1 * G.w + x1;
      if (!G.kind[p]) continue;
      const nc = c + len * unit * going(p);
      if (nc < best[p] && nc <= limit) { best[p] = nc; who[p] = who[q]; push(nc, p); }
    }
  }
  return { best, who };
}
// The spot of the land's grid a point is on, or the nearest spot of land to it.
function spotNear(G, x, y, far = 5) {
  const i0 = Math.max(0, Math.min(G.w - 1, Math.floor(x / G.SPOT))), j0 = Math.max(0, Math.min(G.h - 1, Math.floor(y / G.SPOT)));
  for (let r = 0; r <= far; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
    if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
    const i = i0 + di, j = j0 + dj;
    if (i >= 0 && j >= 0 && i < G.w && j < G.h && G.kind[j * G.w + i]) return j * G.w + i;
  }
  return -1;
}
// What the country is like at a point of the land: its custom of settlement, the place it
// is worked from (-1: from nowhere) and the people on that spot of ground.
export function countryAt(world, x, y) {
  const K = world.domains && world.domains.country;
  if (!K) return null;
  const i0 = Math.max(0, Math.min(K.W - 1, Math.floor(x / K.CS))), j0 = Math.max(0, Math.min(K.H - 1, Math.floor(y / K.CS)));
  for (let r = 0; r <= 3; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
    if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
    const i = i0 + di, j = j0 + dj, q = j * K.W + i;
    if (i < 0 || j < 0 || i >= K.W || j >= K.H || !K.custom[q]) continue;
    return { custom: K.keys[K.custom[q] - 1], served: K.served ? K.served[q] : -1, people: K.people ? K.people[q] : 0 };
  }
  return null;
}

// Who farms where, and how many people each place holds.
export function computePopulation(world) {
  const { hexes, settlements } = world, G = landGrid(world), K = world.domains.country, n = G.n;
  // Where the roads run on the land: along each road's own way, or from hex to hex where
  // it has none.
  const road = new Uint8Array(n);
  const mark = (ax, ay, bx, by) => { const m = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / (G.SPOT * 0.5))); for (let k = 0; k <= m; k++) { const i = Math.floor((ax + ((bx - ax) * k) / m) / G.SPOT), j = Math.floor((ay + ((by - ay) * k) / m) / G.SPOT); if (i >= 0 && j >= 0 && i < G.w && j < G.h) road[j * G.w + i] = 1; } };
  for (const r of world.roads || []) {
    const pts = r.path && r.path.way ? r.path.way : (r.path || []).map((i) => [hexes[i].x, hexes[i].y]);
    for (let k = 1; k < pts.length; k++) mark(pts[k - 1][0], pts[k - 1][1], pts[k][0], pts[k][1]);
  }
  // Each spot of ground is worked from the place that can reach it most cheaply. Off the
  // roads, fields more than a hex or so away are out of reach; roads extend that.
  const seeds = settlements.map((s) => { const at = foundedAt(s, hexes); return [spotNear(G, at[0], at[1]), s.id]; });
  const { who } = spreadSpots(G, seeds, (q) => (road[q] ? COUNTRY.road : G.going[q]), COUNTRY.reach);
  // The people on each spot: what its kind of country carries wild, and what its good
  // ground feeds under the custom of the place. Land nobody can reach from a settlement
  // holds only scattered farmsteads.
  const area = (G.SPOT * G.SPOT * HEX_AREA_SQMI) / (1.5 * Math.sqrt(3) * HEX * HEX), people = new Uint16Array(n), served = new Int16Array(n).fill(-1);
  const homesteads = K.keys.indexOf('homesteads') + 1;
  for (const s of settlements) { s.catchment = 0; s.farmHexes = 0; }
  const sum = new Float64Array(hexes.length), votes = hexes.map(() => null), tilled = new Float64Array(settlements.length);
  for (let q = 0; q < n; q++) {
    if (!G.kind[q]) continue;
    const i = q % G.w, j = (q / G.w) | 0;
    let coast = false;
    for (const [dx, dy] of AROUND) { const i1 = i + dx, j1 = j + dy; if (i1 >= 0 && j1 >= 0 && i1 < G.w && j1 < G.h && !G.kind[j1 * G.w + i1]) { coast = true; break; } }
    const full = ((WILD_DENSITY[G.biomes[G.bio[q] - 1]] || 0) + (G.fert[q] / 4) * (K.custom[q] === homesteads ? FARM_DENSITY.homesteads : FARM_DENSITY.villages) + (coast ? COUNTRY.coast : 0)) * area;
    const p = who[q] >= 0 ? full : full * COUNTRY.unreached;
    people[q] = Math.min(65535, Math.round(p)); served[q] = who[q];
    if (who[q] >= 0) { settlements[who[q]].catchment += p; tilled[who[q]] += area; }
    // (A hex reads its share: the spot's ground by quarters, each to the hex it lies in.)
    for (const [ox, oy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const h = hexAt((i + 0.5 + ox / 4) * G.SPOT, (j + 0.5 + oy / 4) * G.SPOT);
      if (h < 0 || hexes[h].water) continue;
      sum[h] += p / 4;
      const v = votes[h] || (votes[h] = new Map());
      v.set(who[q], (v.get(who[q]) || 0) + 1);
    }
  }
  K.people = people; K.served = served;
  for (const hx of hexes) {
    hx.ruralPop = hx.water ? 0 : Math.round(sum[hx.i]);
    let top = -1, most = 0;
    for (const [k, c] of votes[hx.i] || []) if (c > most) { most = c; top = k; }
    hx.servedBy = hx.water ? -1 : top;
  }
  for (const s of settlements) { s.catchment = Math.round(s.catchment); s.farmHexes = Math.round(tilled[s.id] / 25) / 5; } // (in hexes' worth of ground, to the nearest 25 square miles)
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

export function assignPatterns(world) {
  const { seed, hexes, realms, empires } = world, G = landGrid(world), D = world.domains, T = world.terrain, n = G.n;
  for (const r of realms) {
    const rr = makeRng(`${seed}:order:${r.id}`);
    r.order = (r.founded < -200 ? rr.chance(0.7) : rr.chance(0.3)) ? 'strong' : 'weak';
  }
  // Whose ground each spot is, and how far it lies (in hex steps over the land) from the
  // nearest border or unclaimed land.
  const realmOf = new Int16Array(n).fill(-2);
  for (let q = 0; q < n; q++) if (G.kind[q]) realmOf[q] = D.realm[cellAt(D, ((q % G.w) + 0.5) * G.SPOT, (((q / G.w) | 0) + 0.5) * G.SPOT)];
  const edge = [];
  for (let q = 0; q < n; q++) {
    if (!G.kind[q]) continue;
    let at = realmOf[q] < 0;
    const i = q % G.w, j = (q / G.w) | 0;
    for (const [dx, dy] of AROUND) { if (at) break; const i1 = i + dx, j1 = j + dy; if (i1 >= 0 && j1 >= 0 && i1 < G.w && j1 < G.h && G.kind[j1 * G.w + i1] && realmOf[j1 * G.w + i1] !== realmOf[q]) at = true; }
    if (at) edge.push([q, 0]);
  }
  const far = spreadSpots(G, edge, () => 1, 8).best;
  // How much of the country round each spot is good ground (within half a hex or so).
  const good = new Float32Array(n);
  for (let q = 0; q < n; q++) {
    if (!G.kind[q]) continue;
    const i = q % G.w, j = (q / G.w) | 0;
    let s = 0, m = 0;
    for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) { const i1 = i + di, j1 = j + dj; if (i1 < 0 || j1 < 0 || i1 >= G.w || j1 >= G.h || !G.kind[j1 * G.w + i1]) continue; s += G.fert[j1 * G.w + i1] / 4; m++; }
    good[q] = m ? s / m : 0;
  }
  // (Where estates survive within an old heartland wanders over the country by patches.)
  const patch = makeNoise(makeRng(`${seed}:pat`)), P = COUNTRY.customs, ROUGH = new Set(P.rough);
  const keys = Object.keys(PATTERNS), custom = new Uint8Array(n);
  for (let q = 0; q < n; q++) {
    if (!G.kind[q]) continue;
    const x = ((q % G.w) + 0.5) * G.SPOT, y = (((q / G.w) | 0) + 0.5) * G.SPOT, k = cellAt(D, x, y);
    const frontier = !(far[q] > P.frontier) || D.know[k] / 255 < P.known;
    const realm = realmOf[q] >= 0 ? realms[realmOf[q]] : null, biome = G.biomes[G.bio[q] - 1];
    const heartland = empires.some((e) => Math.hypot((e.at ? e.at[0] : hexes[e.center].x) - x, (e.at ? e.at[1] : hexes[e.center].y) - y) <= e.radius * P.heartland * STEP);
    let p;
    if (ROUGH.has(biome)) p = frontier ? 'nucleated' : 'hamlets';
    else if (frontier || !realm) p = 'nucleated';
    // Estates need good land to be worth holding. Families on their own scattered farms
    // are found where good land is thin; where it is plentiful people gather in villages
    // and work it together.
    else if (heartland && T.temp[k] > P.estates.warm && good[q] >= P.estates.good && patch.noise(x / (P.estates.patch * STEP), y / (P.estates.patch * STEP)) < P.estates.share) p = 'estates';
    else if (realm.order === 'strong' && good[q] < P.homesteads.good) p = 'homesteads';
    else p = 'nucleated';
    custom[q] = keys.indexOf(p) + 1;
  }
  D.country = { W: G.w, H: G.h, CS: G.SPOT, keys, custom, served: null, people: null };
  // A hex is told by the custom of most of its ground.
  const votes = hexes.map(() => null), near = new Float32Array(hexes.length).fill(99);
  for (let q = 0; q < n; q++) {
    if (!custom[q]) continue;
    const h = hexAt(((q % G.w) + 0.5) * G.SPOT, (((q / G.w) | 0) + 0.5) * G.SPOT);
    if (h < 0) continue;
    const v = votes[h] || (votes[h] = new Uint16Array(keys.length + 1));
    v[custom[q]]++;
    if (far[q] < near[h]) near[h] = far[q];
  }
  for (const hx of hexes) {
    if (hx.water) continue;
    const v = votes[hx.i];
    let top = 0;
    if (v) for (let c = 1; c < v.length; c++) if (v[c] > v[top]) top = c;
    if (!top) { const c = countryAt(world, hx.x, hx.y); top = c ? keys.indexOf(c.custom) + 1 : keys.indexOf('nucleated') + 1; }
    hx.pattern = keys[top - 1];
    hx.borderDist = Math.round(Math.min(99, near[hx.i]));
  }
}

// What each village-tier settlement actually is, given how its country is organised
// (the custom of the ground it stands on).
export function applyPatterns(world) {
  const { hexes, settlements } = world;
  for (const s of settlements) {
    if (s.tier !== 'village' || s.kind === 'mining camp') continue;
    const at = foundedAt(s, hexes), c = countryAt(world, at[0], at[1]), p = c ? c.custom : hexes[s.hex].pattern;
    s.pattern = p;
    if (p === 'homesteads') s.kind = 'crossroads hamlet';
    else if (p === 'estates') s.kind = 'estate';
  }
}
