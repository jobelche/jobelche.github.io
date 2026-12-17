// Stages: where civilization sits, and its towns, villages and mines.
import { TABLES, byKey } from './tables.js';
import { hexDistance, hexAt, HEX } from './hexgrid.js';
import { cellBiome, CS } from './terrain.js';
import { landKeep } from './habitability.js';
import { PRODUCE, produceFor, minedAt } from './land.js';
import { placeName } from './names.js';

// How many people each size of place may hold, and how many it grows to for each measure
// of food its land gives, are data (data/tiers.json).
const TIERS = byKey(TABLES.tiers);

// Settlement names are unique within a world.
export function uniqueName(rng, culture, settlements) {
  const used = new Set(settlements.map((x) => x.name));
  let n = placeName(rng, culture);
  for (let k = 0; k < 20 && used.has(n); k++) n = placeName(rng, culture);
  return n;
}

// Everything that adds a settlement goes through here, so ids, names and seeds agree.
// The ground a place stands on, told the way a hex is told (so that every table that asks
// a hex can be asked of it): the kind of country at that very spot, how warm and wet and
// high it is, and what water lies within reach of it. The sea, a lake or a river counts
// if it is within `water[tier]` miles of the spot (data/setting.json, founding.places.ground):
// as far as a place of that size will shift to stand by it. A place takes these from its
// own ground and not from its hex: a village five miles inland in a hex that touches the
// sea is not on the coast, and one in a wood in a hex of open plain is in the wood.
// (Springs and cisterns are still the hex's: the land's raster knows nothing of them.)
const MILES = 12 / (HEX * Math.sqrt(3)); // miles per map unit
export function groundAt(world, at, hx, tier = 'village') {
  const T = world.terrain;
  if (!T || !at) return hx;
  const cx = Math.max(0, Math.min(T.W - 1, Math.floor(at[0] / CS))), cy = Math.max(0, Math.min(T.H - 1, Math.floor(at[1] / CS))), k = cy * T.W + cx;
  const far = TABLES.setting.founding.places.ground.water[tier] ?? 1.5, r = Math.ceil(far / (CS * MILES)) + 1;
  let coastal = false, lake = false, river = false;
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    const x = cx + dx, y = cy + dy;
    if (x < 0 || y < 0 || x >= T.W || y >= T.H) continue;
    // (To the near edge of that cell of the land's raster.)
    const ex = Math.max(Math.abs((x + 0.5) * CS - at[0]) - CS / 2, 0), ey = Math.max(Math.abs((y + 0.5) * CS - at[1]) - CS / 2, 0);
    if (Math.hypot(ex, ey) * MILES > far) continue;
    const c = y * T.W + x;
    if (T.water[c]) { if (T.lake[c]) lake = true; else coastal = true; } else if (T.flow[c] > T.riverThr * 2) river = true;
  }
  if (T.water[k]) return { ...hx, coastal: coastal || !!hx.coastal, river: river || !!hx.river, lakeside: lake || !!hx.lakeside };
  return { ...hx, biome: cellBiome(T.elev[k], T.rain[k], T.temp[k]), h: T.elev[k], m: T.rain[k], t: T.temp[k], coastal, river, lakeside: (lake && !hx.saltIn) || !!hx.tarnBig };
}
export function makeSettlementFactory(seed, rng, hexes, settlements, ctx = {}) {
  // at: the spot of the land the place is founded on (it has the facts of that ground).
  return function addSettlement(hx, tier, parent = -1, at = null) {
    const culture = ctx.cultureAt ? ctx.cultureAt(hx, parent) : undefined;
    const id = settlements.length;
    const [lo, hi] = TIERS[tier].pop;
    const mul = TIERS[tier].perFood;
    const g = at ? groundAt(ctx, at, hx, tier) : hx;
    const st = {
      id, tier, hex: hx.i, name: uniqueName(rng, culture, settlements), parent, culture,
      pop: Math.round(Math.max(lo, Math.min(hi, (hx.cap || hx.food * 6) * mul * rng.range(0.8, 1.2))) / 10) * 10,
      coastal: !!g.coastal, river: !!g.river, biome: g.biome, spring: !!hx.spring, lakeside: !!g.lakeside, cistern: !!hx.cistern,
      cap: Math.round(hx.cap * 10) / 10, seed: `${seed}:s${id}`, villages: [], realm: hx.realm, province: hx.province,
    };
    if (at) st.at = at;
    // (A hex may hold several places: hx.places has them all, hx.settlement its chief one.)
    (hx.places = hx.places || []).push(id);
    if (!(hx.settlement >= 0)) hx.settlement = id;
    settlements.push(st);
    return st;
  };
}

// Civilization holds only the heart of the continent, centred on the richest land; the far
// coasts are wild and barely mapped.
export function findCore(rng, hexes) {
  const coreHex = hexes.reduce((best, hx) => (hx.cap > best.cap ? hx : best), hexes[0]).i;
  const coreR = rng.int(19, 25);
  // How far the settled country reaches is measured on the land, not in hex steps (which
  // gave it six straight sides): a rough round about the heart, as far across as the
  // hexagon was, that bulges and draws in a little as it goes round (data/setting.json,
  // founding.heart). inCoreAt asks it of a point of the land; inCore of a hex's middle.
  const C = TABLES.setting.founding.heart, core = hexes[coreHex], STEP_U = HEX * Math.sqrt(3), turn = C.bulges.map(() => rng.range(0, Math.PI * 2));
  const inCoreAt = (x, y, extra = 0) => {
    const a = Math.atan2(y - core.y, x - core.x);
    let k = 1;
    C.bulges.forEach(([lobes, by], n) => { k += by * Math.sin(lobes * a + turn[n]); });
    return Math.hypot(x - core.x, y - core.y) <= (coreR + extra) * C.round * k * STEP_U;
  };
  return { coreHex, coreR, inCoreAt, inCore: (i, extra = 0) => inCoreAt(hexes[i].x, hexes[i].y, extra) };
}

// Capitals, cities and towns on the best-watered, best-fed ground, spaced apart by rank.
// They are founded on the land, not on the hexes: the candidates are spots a third of a
// hex apart over the whole country (gen/habitability.js, landKeep), each judged by what
// the land round it can feed, and towns keep their distance from one another as the crow
// flies. The hex a spot falls in then holds the town, for the stages that still ask a hex.
export function placeTowns(world) {
  const { rng, hexes, addSettlement, settlements, inCoreAt } = world;
  const STEP = HEX * Math.sqrt(3), founded = [];
  const sites = landKeep(world).filter((p) => p.cap > 0 && inCoreAt(p.x, p.y))
    .map((p) => ({ p, hx: hexes[hexAt(p.x, p.y)], s: p.cap + rng.next() * 2 })).filter((c) => c.hx && !c.hx.water && c.hx.cap > 0).sort((x, y) => y.s - x.s);
  // A place is founded only where the land can keep it: a city where a spot's worth (what
  // the land feeds, raised where mining country is in reach) is a city's and there is water;
  // a town where it is a town's. As many as the land supports (data/setting.json, "founding").
  const F = TABLES.setting.founding, worth = (p) => p.cap * (1 + F.ore * Math.min(1, p.ore / F.oreFull) + F.routes.worth * p.routes + (p.crossing ? F.routes.atCrossing[p.crossing] : 0));
  // (A spot with the sea by it is worth the more for its harbour: fish, salt and whatever comes by ship.)
  for (const c of sites) c.worth = worth(c.p) * (c.p.water && groundAt(world, [c.p.x, c.p.y], c.hx, 'town').coastal ? 1 + F.harbour : 1);
  sites.sort((x, y) => y.worth + (y.s - y.p.cap) - (x.worth + (x.s - x.p.cap)));
  const made = { city: 0, town: 0 }, places = [];
  const found = (c, tier) => {
    const st = addSettlement(c.hx, tier, -1, [c.p.x, c.p.y]);
    st.at = [c.p.x, c.p.y]; st.cap = Math.round(c.p.cap * 10) / 10; st.worth = Math.round(c.worth * 10) / 10; st.ore = Math.round(c.p.ore * 100) / 100; st.routes = Math.round(c.p.routes * 100) / 100; if (c.p.crossing) st.crossing = c.p.crossing;
    // (Its people by its own worth, not its hex's.)
    const [lo, hi] = TIERS[tier].pop;
    st.pop = Math.round(Math.max(lo, Math.min(hi, c.worth * TIERS[tier].perFood * rng.range(0.8, 1.2))) / 10) * 10;
    founded.push([c.p.x, c.p.y]); places.push({ st, c }); made[tier]++;
    return st;
  };
  const clear = (c, steps) => !founded.some((o) => Math.hypot(o[0] - c.p.x, o[1] - c.p.y) < (steps - 0.5) * STEP);
  for (const tier of ['city', 'town']) for (const c of sites) {
    if (made[tier] >= F.most[tier] || c.worth < F[tier]) break;
    if (c.hx.settlement >= 0 || !clear(c, F.apart[tier])) continue;
    // (A place founded for its water stands by it: a city must have water by its own ground,
    // and a town with water in the country round it is founded at the water, not a few miles off.)
    if (tier === 'city' || c.p.water) { const g = groundAt(world, [c.p.x, c.p.y], c.hx, tier); if (!(g.river || g.coastal || g.lakeside || c.hx.spring)) continue; }
    found(c, tier);
  }
  // (A world so poor that nothing was founded still has its best spot lived in.)
  if (!places.length && sites.length) found(sites[0], 'town');
  // Where the governments sit. A capital is not a size: it is the seat of a realm's
  // government, chosen among the places there are by their worth, by how well they can be
  // held and by chance, and far enough from the next seat. It need be neither the best
  // spot nor the largest place. The court and its followers add to its people.
  const want = rng.int(2, 3), seats = [];
  const ranked = places.map((q) => ({ q, w: Math.sqrt(q.c.worth) * (1 + (q.c.p.hill ? F.held.hills : 0) + (q.c.p.river ? F.held.river : 0)) * rng.range(0.5, 1.5) })).sort((x, y) => y.w - x.w);
  for (const { q } of ranked) {
    if (seats.length >= want) break;
    if (seats.some((o) => Math.hypot(o.c.p.x - q.c.p.x, o.c.p.y - q.c.p.y) < F.apart.seat * STEP)) continue;
    seats.push(q);
  }
  if (!seats.length && ranked.length) seats.push(ranked[0].q);
  for (const { st } of seats) {
    st.size = st.tier; // what it is as a place, apart from being a seat: a city, or a town
    st.tier = 'capital';
    st.pop = Math.round((st.pop * F.court) / 10) * 10;
  }
  // (Seats first in the list, as the stages that follow expect.)
  const order = [...settlements].sort((a, b) => (a.tier === 'capital' ? 0 : 1) - (b.tier === 'capital' ? 0 : 1) || a.id - b.id);
  order.forEach((s, k) => { settlements[k] = s; s.id = k; s.seed = s.seed.replace(/:s\d+$/, `:s${k}`); });
  seatPlaces(hexes, settlements);
}

// Where a place was founded (map units), and how far apart two spots are in hex steps as
// the crow flies. Every place is founded on a spot of the land (gen/habitability.js); the
// hex the spot falls in then holds it, for the stages that still ask a hex.
const STEP = HEX * Math.sqrt(3);
// Which places each hex holds (hx.places) and which is its chief one (hx.settlement): the
// greatest of them, the one the hex is known by. The others are its companions: they stand
// in the same hex, are joined to the roads by lanes, and have pages of their own.
const RANK = { capital: 5, city: 4, town: 3, fort: 2, village: 1 };
export function seatPlaces(hexes, settlements) {
  for (const hx of hexes) { if (hx.places) hx.places = []; hx.settlement = -1; }
  for (const s of settlements) (hexes[s.hex].places = hexes[s.hex].places || []).push(s.id);
  for (const hx of hexes) {
    if (!hx.places || !hx.places.length) { delete hx.places; continue; }
    hx.places.sort((a, b) => (RANK[settlements[b].tier] || 0) - (RANK[settlements[a].tier] || 0) || (settlements[b].pop || 0) - (settlements[a].pop || 0) || a - b);
    hx.settlement = hx.places[0];
  }
}
export const isCompanion = (s, hexes) => hexes[s.hex].settlement !== s.id;
export const foundedAt = (s, hexes) => s.at || [hexes[s.hex].x, hexes[s.hex].y];
export const stepsApart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) / STEP;
const PLACES = TABLES.setting.founding.places;

// Villages: farmland within a day or so of each market town, as many as the land can feed.
// (On spots of the land: the best-fed ground round the town, a village's walk apart.)
export function placeVillages(world) {
  const { rng, hexes, addSettlement, settlements, landGrid: G } = world;
  const V = PLACES.village, reach = V.reach * STEP;
  // What the ground right round a spot feeds (within a couple of miles of it).
  const fed = (p) => {
    const i = p.q % G.w, j = (p.q / G.w) | 0;
    let sum = 0, n = 0;
    for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) { const i1 = i + di, j1 = j + dj; if (i1 < 0 || j1 < 0 || i1 >= G.w || j1 >= G.h || !G.kind[j1 * G.w + i1]) continue; sum += G.food[j1 * G.w + i1]; n++; }
    return n ? sum / n : 0;
  };
  for (const town of settlements.filter((s) => s.tier !== 'village' && s.tier !== 'fort')) {
    const want = Math.max(1, Math.min(V.most[town.tier] ?? V.most.town, Math.round(town.cap / V.per))), A = foundedAt(town, hexes);
    const near = G.spots.filter((p) => Math.abs(p.x - A[0]) <= reach && Math.abs(p.y - A[1]) <= reach && p.food >= V.food)
      .filter((p) => { const d = stepsApart(A, [p.x, p.y]); return d >= V.from && d <= V.reach; })
      .map((p) => { const g = groundAt(world, [p.x, p.y], hexes[hexAt(p.x, p.y)] || {}, 'village'), f = fed(p); return { p, f, s: f + (p.water ? 1 : 0) + (g.river || g.coastal || g.lakeside ? V.byWater : 0) + rng.next() * 1.5 }; }) // (people settle by water where there is any)
      .sort((x, y) => y.s - x.s);
    for (const { p, f } of near) {
      if (town.villages.length >= want) break;
      // (Villages stand close on good ground and far apart on poor: V.apart from the best to the worst.)
      const apart = V.apart[1] + (V.apart[0] - V.apart[1]) * Math.max(0, Math.min(1, f / V.rich));
      const hx = hexes[hexAt(p.x, p.y)], at = [p.x, p.y];
      if (!hx || hx.water) continue; // (the hex may hold a place already: a village is kept from it by its distance, not by the hex)
      if (settlements.some((o) => stepsApart(foundedAt(o, hexes), at) < (o.tier === 'village' ? apart : V.from))) continue;
      const v = addSettlement(hx, 'village', town.id, at);
      v.at = at; v.cap = Math.round(p.cap * 10) / 10;
      town.villages.push(v.id);
    }
  }
}

// Mines: ore in the high country, water to drink (spring, stream or cisterns), and a
// market town close enough to buy the ore and send up food.
// (On spots of the land: hill ground with mountain close above it.)
export function placeMines({ rng, hexes, addSettlement, settlements, inCoreAt, landGrid: G }) {
  const M = PLACES.mine, peak = Math.ceil((M.peak * STEP) / G.SPOT);
  let camps = 0;
  const maxCamps = rng.int(M.camps[0], M.camps[1]);
  const underPeaks = (p) => {
    const i = p.q % G.w, j = (p.q / G.w) | 0;
    for (let dj = -peak; dj <= peak; dj += 2) for (let di = -peak; di <= peak; di += 2) { const i1 = i + di, j1 = j + dj; if (i1 >= 0 && j1 >= 0 && i1 < G.w && j1 < G.h && G.kind[j1 * G.w + i1] === 3 && Math.hypot(di, dj) <= peak) return true; }
    return false;
  };
  const campSites = G.spots.filter((p) => p.ore >= M.ore && (p.hill || underPeaks(p))).map((p) => ({ p, hx: hexes[hexAt(p.x, p.y)] }))
    .filter(({ p, hx }) => hx && !hx.water && hx.settlement < 0 && inCoreAt(p.x, p.y, 3) && (hx.hasWater || hx.cistern || p.water) && underPeaks(p));
  rng.shuffle(campSites);
  const markets = settlements.filter((o) => o.tier !== 'village' && o.tier !== 'fort');
  for (const { p, hx } of campSites) {
    if (camps >= maxCamps) break;
    const at = [p.x, p.y];
    if (hx.settlement >= 0 || settlements.some((o) => stepsApart(foundedAt(o, hexes), at) < M.apart)) continue;
    const town = markets.slice().sort((a, b) => stepsApart(foundedAt(a, hexes), at) - stepsApart(foundedAt(b, hexes), at))[0];
    if (!town || stepsApart(foundedAt(town, hexes), at) > M.market) continue;
    const camp = addSettlement(hx, 'village', town.id, at);
    camp.at = at;
    camp.kind = 'mining camp';
    camp.pop = rng.int(3, 12) * 10;
    town.villages.push(camp.id);
    camps++;
  }
}

// What each settlement's land produces, and what its market can get locally.
export function assignProduce(world) {
  const { rng, hexes, settlements } = world, G = world.landGrid;
  // (Mining country within two hex steps of where the place stands, as the crow flies.)
  const roughNear = (at) => {
    if (!G) return false;
    const R = Math.ceil((2 * STEP) / G.SPOT), i0 = Math.floor(at[0] / G.SPOT), j0 = Math.floor(at[1] / G.SPOT);
    for (let dj = -R; dj <= R; dj += 2) for (let di = -R; di <= R; di += 2) { const i = i0 + di, j = j0 + dj; if (i < 0 || j < 0 || i >= G.w || j >= G.h || di * di + dj * dj > R * R) continue; const q = j * G.w + i; if (G.hilly[q] || G.kind[q] === 3) return true; }
    return false;
  };
  for (const st of settlements) {
    if (st.produce) continue;
    const ground = groundAt(world, st.at, hexes[st.hex], st.tier);
    st.produce = st.kind === 'mining camp' ? minedAt(ground, rng) : produceFor(ground, rng);
  }
  for (const st of settlements) {
    const cats = new Set(st.produce.map((p) => PRODUCE[p].cat));
    for (const v of st.villages) settlements[v].produce.forEach((p) => cats.add(PRODUCE[p].cat));
    if (roughNear(foundedAt(st, hexes))) cats.add('mining');
    st.supply = [...cats];
  }
}
