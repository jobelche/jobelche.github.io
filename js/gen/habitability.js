// Stage: where people could live. Water sources (river, coast, lake, spring, or rain
// caught in cisterns), food from the land, and how many people the land within a
// day's walk could feed.
import { within, HEX, hexAt } from './hexgrid.js';
import { makeCostHeap, STEP_X, STEP_Y, STEP_LEN } from './heap.js';
import { makeRng } from './rng.js';
import { cellBiome, CS } from './terrain.js';
import { makeFertility, FERTILE } from './fertility.js';
import { BIOMES } from './land.js';
import { TABLES } from './tables.js';

// Food from land that is not ploughed: grazing, game, fish, nuts and roots. Ploughland adds
// far more, but only where the ground is fertile (hx.fertile, from fertility.js): a hex
// that is one part in eight good farmland scores about what open plains used to.
const WILD = { plains: 0.6, grass: 0.8, beach: 0.7, forest: 0.9, hills: 0.8, swamp: 0.5, tundra: 0.35, desert: 0.05, mountain: 0.2, snow: 0, lake: 1.5, coast: 1.2, ocean: 0.3, deep: 0 };
const FARMED = 18; // food from a hex that is all fertile ground

// What a hex is told of its water and food: a reading of the land for the hex laid over
// it, made after the land's own reckoning (the springs are points of the land: landGrid).
// Nothing is decided here, and no dice are thrown.
export function assessLand(world) {
  const hexes = world.hexes;
  landGrid(world);
  for (const hx of hexes) delete hx.spring;
  for (const [x, y] of world.springs || []) { const i = hexAt(x, y); if (i >= 0 && !hexes[i].water) hexes[i].spring = true; }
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
// The land as a grid of spots (SPOT map units apart), made once for a world: what each
// spot grows, what kind of ground it is, how hard its going, and whether its river is
// too wide to wade. The founding of towns and the finding of roads both work on it.
export const SPOT_UNITS = SPOT;
export function landGrid(world) {
  if (world.landGrid) return world.landGrid;
  const { seed, terrain: T } = world, F = makeFertility(T, seed);
  const w = Math.floor((T.W * CS) / SPOT), h = Math.floor((T.H * CS) / SPOT), n = w * h;
  const hilly = new Uint8Array(n), going = new Float32Array(n), wide = new Uint8Array(n);
  const food = new Float32Array(n), kind = new Uint8Array(n); // kind: 0 water, 1 land, 2 land with running water, 3 land no town can stand on
  // (For counting the country people, gen/population.js: each spot's kind of country, as a
  // number into `biomes`, and how many quarters of it are good ground.)
  const biomes = Object.keys(BIOMES), bio = new Uint8Array(n), fert = new Uint8Array(n);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = (i + 0.5) * SPOT, y = (j + 0.5) * SPOT, k = Math.min(T.H - 1, Math.floor(y / CS)) * T.W + Math.min(T.W - 1, Math.floor(x / CS)), q = j * w + i;
    if (T.water[k]) { food[q] = T.lake[k] ? WILD.lake : T.elev[k] > -0.1 ? WILD.coast : T.elev[k] > -0.4 ? WILD.ocean : 0; continue; }
    const biome = cellBiome(T.elev[k], T.rain[k], T.temp[k]);
    // (A river anywhere in the spot's own ground: its bed is narrower than the spots are apart.)
    let river = false, flow = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const c = k + dy * T.W + dx; if (c >= 0 && c < T.W * T.H && !T.water[c] && T.flow[c] > T.riverThr * 2) { river = true; if (T.flow[c] > flow) flow = T.flow[c]; } }
    if (flow > T.riverThr * TABLES.setting.founding.routes.wide) wide[q] = 1; // too wide to wade
    food[q] = (WILD[biome] || 0) + (F.at(x, y) >= FERTILE ? FARMED : 0) + (river ? 0.5 : 0);
    bio[q] = biomes.indexOf(biome) + 1;
    for (const [ox, oy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) if (F.at(x + ox * SPOT / 4, y + oy * SPOT / 4) >= FERTILE) fert[q]++;
    kind[q] = biome === 'mountain' || biome === 'snow' ? 3 : river ? 2 : 1;
    if (biome === 'hills') hilly[q] = 1;
    going[q] = (BIOMES[biome] && BIOMES[biome].move) || 1;
  }
  // Springs: rare wells of water in dry or rough country, each at a spot of the land (with
  // dice of their own, so that nothing else is moved by them). Not where a river or the
  // shore is at hand. As many as there were when they were thrown for hex by hex: so many
  // to each hex's worth of such ground (data/setting.json, founding.springs).
  const SP = TABLES.setting.founding.springs, perSpot = (SPOT * SPOT) / (1.5 * Math.sqrt(3) * HEX * HEX), dice = makeRng(`${seed}:springs`), springs = [], spring = new Uint8Array(n);
  for (let q = 0; q < n; q++) {
    if (kind[q] !== 1) continue;
    const b = biomes[bio[q] - 1], chance = b === 'desert' ? SP.desert : SP.rough.includes(b) ? SP.other : 0, roll = dice.next(), ox = dice.next(), oy = dice.next();
    if (!chance || roll >= chance * perSpot) continue;
    const i = q % w, j = (q / w) | 0;
    let shore = false;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const i1 = i + di, j1 = j + dj; if (i1 >= 0 && j1 >= 0 && i1 < w && j1 < h && (!kind[j1 * w + i1] || kind[j1 * w + i1] === 2)) shore = true; }
    if (shore) continue;
    spring[q] = 1; springs.push([Math.round((i + 0.25 + ox * 0.5) * SPOT * 100) / 100, Math.round((j + 0.25 + oy * 0.5) * SPOT * 100) / 100]);
  }
  // (A spring feeds the country round it, as it fed its hex.)
  const near = Math.round((0.5 * HEX * Math.sqrt(3)) / SPOT);
  for (let q = 0; q < n; q++) {
    if (!spring[q]) continue;
    const i = q % w, j = (q / w) | 0;
    for (let dj = -near; dj <= near; dj++) for (let di = -near; di <= near; di++) { const i1 = i + di, j1 = j + dj; if (i1 >= 0 && j1 >= 0 && i1 < w && j1 < h && di * di + dj * dj <= near * near && kind[j1 * w + i1]) food[j1 * w + i1] += SP.food; }
  }
  world.springs = springs;
  return (world.landGrid = { w, h, n, SPOT, hilly, going, wide, food, kind, biomes, bio, fert, spring, toll: null });
}
export function landKeep(world) {
  const { seed, terrain: T } = world, G = landGrid(world), { w, h, n, hilly, going, wide, food, kind } = G;
  if (G.spots) return G.spots;
  const capOf = new Float32Array(n);
  const STEP = HEX * Math.sqrt(3), AREA = 1.5 * Math.sqrt(3) * HEX * HEX;
  const R = Math.ceil((2.5 * STEP) / SPOT), near = Math.ceil((0.55 * STEP) / SPOT), share = (SPOT * SPOT) / AREA, spots = [];
  // (The spots within two and a half days of any spot lie the same way round every one of
  // them: how far each is, what its food counts for at that distance, whether it is within
  // a day and a half, whether it is near enough to drink from: worked out once, in the
  // order they are gone through.)
  const ringL = [], spring = G.spring;
  for (let dj = -R; dj <= R; dj++) for (let di = -R; di <= R; di++) {
    const d = Math.hypot(di, dj) * SPOT / STEP;
    if (d > 2.5) continue;
    ringL.push(di, dj, d < 0.5 ? 1 : d < 1.5 ? 0.8 : 0.5, d <= 1.5 ? 1 : 0, Math.abs(di) <= near && Math.abs(dj) <= near ? 1 : 0);
  }
  const ring = Float64Array.from(ringL);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const q = j * w + i;
    if (kind[q] !== 1 && kind[q] !== 2) continue;
    let cap = 0, water = kind[q] === 2, rough = 0, all = 0;
    for (let o = 0; o < ring.length; o += 5) {
      const i1 = i + ring[o], j1 = j + ring[o + 1];
      if (i1 < 0 || j1 < 0 || i1 >= w || j1 >= h) continue;
      const p = j1 * w + i1;
      cap += food[p] * ring[o + 2];
      // (Mining country within a day: hills and mountains, by what share of the land in reach.)
      if (ring[o + 3] && kind[p]) { all++; if (kind[p] === 3 || hilly[p]) rough++; }
      if (!water && ring[o + 4] && (kind[p] === 0 ? food[p] >= WILD.coast : kind[p] === 2 || spring[p])) water = true;
    }
    capOf[q] = cap * share;
    spots.push({ q, x: (i + 0.5) * SPOT, y: (j + 0.5) * SPOT, food: food[q], cap: cap * share, water, ore: all ? rough / all : 0, hill: !!hilly[q], river: kind[q] === 2 });
  }
  const { traffic, bridged, toll } = naturalRoutes(spots, { w, h, kind, going, wide, STEP });
  G.toll = toll; // (what each crossing costs, the busy ones bridged: the roads use it too)
  for (const p of spots) {
    // (How much passes by: the busiest ground within a spot or two of it; and whether a
    // route fords a river there.)
    let m = 0, cross = null;
    const rankOf = { ford: 1, ferry: 2, bridge: 3 };
    const i = p.q % w, j = (p.q / w) | 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const i1 = i + di, j1 = j + dj; if (i1 < 0 || j1 < 0 || i1 >= w || j1 >= h) continue; const t = traffic[j1 * w + i1]; if (t > m) m = t; if (t > 0.35 && kind[j1 * w + i1] === 2) { const c = bridged[j1 * w + i1] ? 'bridge' : wide[j1 * w + i1] ? 'ferry' : 'ford'; if (!cross || rankOf[c] > rankOf[cross]) cross = c; } }
    p.routes = m; p.crossing = cross;
  }
  G.spots = spots; // (the villages, mines and forts founded later are founded on them too)
  G.cap = capOf; // (what the land round each spot can keep, by spot)
  return spots;
}

// ---- The ways travel takes of itself --------------------------------------------------------
// Before there is a town there are the ways people would go anyway: along a valley, over
// the lowest pass, round a lake, across a river where it can be forded. They are found
// here by sending travellers between the best-fed parts of the land (the more people two
// parts could feed and the nearer they lie, the more go between them) by the easiest going,
// and counting what passes over each piece of ground. Where much passes, and most of all
// where ways meet or cross a river, is where a town does well. (Roads are laid later,
// between the towns there then are: these are what the land offers before any road.)
function naturalRoutes(spots, { w, h, kind, going, wide, STEP }) {
  const R = TABLES.setting.founding.routes, n = w * h, traffic = new Float32Array(n);
  // The parts of the land travel goes between: its best-fed spots, well apart.
  const ends = [];
  for (const p of [...spots].sort((a, b) => b.cap - a.cap)) {
    if (ends.length >= R.ends) break;
    if (p.cap <= 0 || ends.some((o) => Math.hypot(o.x - p.x, o.y - p.y) < R.apart * STEP)) continue;
    ends.push(p);
  }
  // What it costs to cross the river at each spot of it: waded, ferried, or (once enough
  // passes to pay for one) bridged.
  const toll = new Float32Array(n), bridged = new Uint8Array(n);
  for (let q = 0; q < n; q++) if (kind[q] === 2) toll[q] = wide[q] ? R.ferry : R.ford;
  const best = new Float64Array(n), prev = new Int32Array(n), heap = makeCostHeap();
  for (let round = 0; round < 2; round++) {
  traffic.fill(0);
  for (let a = 0; a < ends.length; a++) {
    best.fill(Infinity); prev.fill(-1);
    heap.clear();
    best[ends[a].q] = 0; heap.push(0, ends[a].q);
    while (heap.size) {
      heap.pop();
      const c = heap.c, i = heap.i;
      if (c > best[i]) continue;
      const x = i % w, y = (i / w) | 0;
      for (let d = 0; d < 8; d++) {
        const x1 = x + STEP_X[d], y1 = y + STEP_Y[d], len = STEP_LEN[d];
        if (x1 < 0 || y1 < 0 || x1 >= w || y1 >= h) continue;
        const q = y1 * w + x1;
        if (!kind[q]) continue; // water: no way over
        // (The going of the ground; a river to be forded costs a good deal, once.)
        const nc = c + len * (going[q] + going[i]) / 2 + (kind[q] === 2 && kind[i] !== 2 ? toll[q] : 0);
        if (nc < best[q]) { best[q] = nc; prev[q] = i; heap.push(nc, q); }
      }
    }
    for (let b = a + 1; b < ends.length; b++) {
      const q0 = ends[b].q;
      if (!Number.isFinite(best[q0])) continue;
      const far = Math.hypot(ends[a].x - ends[b].x, ends[a].y - ends[b].y) / STEP, go = (ends[a].cap * ends[b].cap) / (far * far + 9);
      // (Counted on the way between, not at its two ends: a place does well by what passes
      // through it, and every way ends somewhere.)
      const near = (q, e) => Math.hypot((q % w) - (e.q % w), ((q / w) | 0) - ((e.q / w) | 0)) * SPOT < 1.5 * STEP;
      for (let q = q0; q >= 0; q = prev[q]) if (!near(q, ends[a]) && !near(q, ends[b])) traffic[q] += go;
    }
  }
  // As a share of what the busier ways carry (the 97th part in a hundred of the ground that carries anything; by the root, so that a lesser way still counts).
  const used = Array.from(traffic).filter((v) => v > 0).sort((a, b) => a - b), top = used.length ? used[Math.floor(used.length * 0.995)] : 1;
  for (let q = 0; q < n; q++) traffic[q] = Math.sqrt(Math.min(1, traffic[q] / (top || 1)));
  // Where enough passes over a crossing, a bridge pays; travel is then sent again, and
  // gathers at the bridges.
  if (round === 0) for (let q = 0; q < n; q++) if (kind[q] === 2 && traffic[q] >= (wide[q] ? R.bridgeAt.wide : R.bridgeAt.narrow)) { bridged[q] = 1; toll[q] = R.bridge; }
  }
  return { traffic, bridged, toll };
}
