// Stages: where civilization sits, and its towns, villages and mines.
import { TABLES, byKey } from './tables.js';
import { neighbors, hexDistance, within, hexAt, HEX } from './hexgrid.js';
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
export function makeSettlementFactory(seed, rng, hexes, settlements, ctx = {}) {
  return function addSettlement(hx, tier, parent = -1) {
    const culture = ctx.cultureAt ? ctx.cultureAt(hx, parent) : undefined;
    const id = settlements.length;
    const [lo, hi] = TIERS[tier].pop;
    const mul = TIERS[tier].perFood;
    const st = {
      id, tier, hex: hx.i, name: uniqueName(rng, culture, settlements), parent, culture,
      pop: Math.round(Math.max(lo, Math.min(hi, (hx.cap || hx.food * 6) * mul * rng.range(0.8, 1.2))) / 10) * 10,
      coastal: !!hx.coastal, river: !!hx.river, biome: hx.biome, spring: !!hx.spring, lakeside: !!hx.lakeside, cistern: !!hx.cistern,
      cap: Math.round(hx.cap * 10) / 10, seed: `${seed}:s${id}`, villages: [], realm: hx.realm, province: hx.province,
    };
    hx.settlement = id;
    settlements.push(st);
    return st;
  };
}

// Civilization holds only the heart of the continent, centred on the richest land; the far
// coasts are wild and barely mapped.
export function findCore(rng, hexes) {
  const coreHex = hexes.reduce((best, hx) => (hx.cap > best.cap ? hx : best), hexes[0]).i;
  const coreR = rng.int(19, 25);
  return { coreHex, coreR, inCore: (i, extra = 0) => hexDistance(i, coreHex) <= coreR + extra };
}

// Capitals, cities and towns on the best-watered, best-fed ground, spaced apart by rank.
// They are founded on the land, not on the hexes: the candidates are spots a third of a
// hex apart over the whole country (gen/habitability.js, landKeep), each judged by what
// the land round it can feed, and towns keep their distance from one another as the crow
// flies. The hex a spot falls in then holds the town, for the stages that still ask a hex.
export function placeTowns(world) {
  const { rng, hexes, addSettlement, settlements, inCore, coreHex, coreR } = world;
  const STEP = HEX * Math.sqrt(3), core = hexes[coreHex], founded = [];
  const sites = landKeep(world).filter((p) => p.cap > 0 && Math.hypot(p.x - core.x, p.y - core.y) <= (coreR + 0.5) * STEP)
    .map((p) => ({ p, hx: hexes[hexAt(p.x, p.y)], s: p.cap + rng.next() * 2 })).filter((c) => c.hx && !c.hx.water && c.hx.cap > 0 && inCore(c.hx.i)).sort((x, y) => y.s - x.s);
  // A place is founded only where the land can keep it: a city where a spot's worth (what
  // the land feeds, raised where mining country is in reach) is a city's and there is water;
  // a town where it is a town's. As many as the land supports (data/setting.json, "founding").
  const F = TABLES.setting.founding, worth = (p) => p.cap * (1 + F.ore * Math.min(1, p.ore / F.oreFull) + F.routes.worth * p.routes + (p.crossing ? F.routes.atCrossing[p.crossing] : 0));
  for (const c of sites) c.worth = worth(c.p);
  sites.sort((x, y) => y.worth + (y.s - y.p.cap) - (x.worth + (x.s - x.p.cap)));
  const made = { city: 0, town: 0 }, places = [];
  const found = (c, tier) => {
    const st = addSettlement(c.hx, tier);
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
    if (tier === 'city' && !(c.p.water || c.hx.hasWater)) continue;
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
  order.forEach((s, k) => { settlements[k] = s; s.id = k; s.seed = s.seed.replace(/:s\d+$/, `:s${k}`); hexes[s.hex].settlement = k; });
}

// Where a place was founded (map units), and how far apart two spots are in hex steps as
// the crow flies. Every place is founded on a spot of the land (gen/habitability.js); the
// hex the spot falls in then holds it, for the stages that still ask a hex.
const STEP = HEX * Math.sqrt(3);
export const foundedAt = (s, hexes) => s.at || [hexes[s.hex].x, hexes[s.hex].y];
export const stepsApart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) / STEP;
const PLACES = TABLES.setting.founding.places;

// Villages: farmland within a day or so of each market town, as many as the land can feed.
// (On spots of the land: the best-fed ground round the town, a village's walk apart.)
export function placeVillages({ rng, hexes, addSettlement, settlements, landGrid: G }) {
  const V = PLACES.village, reach = V.reach * STEP;
  // What the ground right round a spot feeds (within a couple of miles of it).
  const fed = (p) => {
    const i = p.q % G.w, j = (p.q / G.w) | 0;
    let sum = 0, n = 0;
    for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) { const i1 = i + di, j1 = j + dj; if (i1 < 0 || j1 < 0 || i1 >= G.w || j1 >= G.h || !G.kind[j1 * G.w + i1]) continue; sum += G.food[j1 * G.w + i1]; n++; }
    return n ? sum / n : 0;
  };
  for (const town of settlements.filter((s) => s.tier !== 'village' && s.tier !== 'fort')) {
    const want = Math.max(1, Math.min(V.most, Math.round(town.cap / V.per))), A = foundedAt(town, hexes);
    const near = G.spots.filter((p) => Math.abs(p.x - A[0]) <= reach && Math.abs(p.y - A[1]) <= reach && p.food >= V.food)
      .filter((p) => { const d = stepsApart(A, [p.x, p.y]); return d >= V.from && d <= V.reach; })
      .map((p) => ({ p, s: fed(p) + (p.water ? 1 : 0) + rng.next() * 1.5 }))
      .sort((x, y) => y.s - x.s);
    for (const { p } of near) {
      if (town.villages.length >= want) break;
      const hx = hexes[hexAt(p.x, p.y)], at = [p.x, p.y];
      if (!hx || hx.water || hx.settlement >= 0) continue;
      if (settlements.some((o) => stepsApart(foundedAt(o, hexes), at) < (o.tier === 'village' ? V.apart : V.from))) continue;
      const v = addSettlement(hx, 'village', town.id);
      v.at = at; v.cap = Math.round(p.cap * 10) / 10;
      town.villages.push(v.id);
    }
  }
}

// Mines: ore in the high country, water to drink (spring, stream or cisterns), and a
// market town close enough to buy the ore and send up food.
// (On spots of the land: hill ground with mountain close above it.)
export function placeMines({ rng, hexes, addSettlement, settlements, inCore, landGrid: G }) {
  const M = PLACES.mine, peak = Math.ceil((M.peak * STEP) / G.SPOT);
  let camps = 0;
  const maxCamps = rng.int(M.camps[0], M.camps[1]);
  const underPeaks = (p) => {
    const i = p.q % G.w, j = (p.q / G.w) | 0;
    for (let dj = -peak; dj <= peak; dj += 2) for (let di = -peak; di <= peak; di += 2) { const i1 = i + di, j1 = j + dj; if (i1 >= 0 && j1 >= 0 && i1 < G.w && j1 < G.h && G.kind[j1 * G.w + i1] === 3 && Math.hypot(di, dj) <= peak) return true; }
    return false;
  };
  const campSites = G.spots.filter((p) => p.ore >= M.ore && (p.hill || underPeaks(p))).map((p) => ({ p, hx: hexes[hexAt(p.x, p.y)] }))
    .filter(({ p, hx }) => hx && !hx.water && hx.settlement < 0 && inCore(hx.i, 3) && (hx.hasWater || hx.cistern || p.water) && underPeaks(p));
  rng.shuffle(campSites);
  const markets = settlements.filter((o) => o.tier !== 'village' && o.tier !== 'fort');
  for (const { p, hx } of campSites) {
    if (camps >= maxCamps) break;
    const at = [p.x, p.y];
    if (hx.settlement >= 0 || settlements.some((o) => stepsApart(foundedAt(o, hexes), at) < M.apart)) continue;
    const town = markets.slice().sort((a, b) => stepsApart(foundedAt(a, hexes), at) - stepsApart(foundedAt(b, hexes), at))[0];
    if (!town || stepsApart(foundedAt(town, hexes), at) > M.market) continue;
    const camp = addSettlement(hx, 'village', town.id);
    camp.at = at;
    camp.kind = 'mining camp';
    camp.pop = rng.int(3, 12) * 10;
    town.villages.push(camp.id);
    camps++;
  }
}

// What each settlement's land produces, and what its market can get locally.
export function assignProduce({ rng, hexes, settlements }) {
  for (const st of settlements) {
    if (st.produce) continue;
    st.produce = st.kind === 'mining camp' ? minedAt(hexes[st.hex], rng) : produceFor(hexes[st.hex], rng);
  }
  for (const st of settlements) {
    const cats = new Set(st.produce.map((p) => PRODUCE[p].cat));
    for (const v of st.villages) settlements[v].produce.forEach((p) => cats.add(PRODUCE[p].cat));
    for (const [i] of within(st.hex, 2)) if (['hills', 'mountain'].includes(hexes[i].biome)) cats.add('mining');
    st.supply = [...cats];
  }
}
