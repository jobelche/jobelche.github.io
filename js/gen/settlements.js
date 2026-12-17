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
  const best = sites.length ? sites[0].s : 1;
  const tiers = [['capital', rng.int(2, 3), 11, 0.75], ['city', rng.int(3, 5), 6, 0.6], ['town', 14, 4, 0.33]];
  for (const [tier, count, minD, frac] of tiers) {
    let placed = 0;
    for (const c of sites) {
      if (placed >= count || c.s < best * frac * (tier === 'capital' ? 0.85 : 1)) break;
      if (c.hx.settlement >= 0) continue;
      if (!(c.p.water || c.hx.hasWater) && tier !== 'town') continue;
      if (founded.some((o) => Math.hypot(o[0] - c.p.x, o[1] - c.p.y) < (minD - 0.5) * STEP)) continue;
      // (Where it was founded: the ground it is set on later is looked for from here.)
      addSettlement(c.hx, tier).at = [c.p.x, c.p.y];
      founded.push([c.p.x, c.p.y]);
      placed++;
    }
  }
}

// Villages: farmland within a day or so of each market town, as many as the land can feed.
export function placeVillages({ rng, hexes, addSettlement, settlements }) {
  for (const town of settlements.filter((s) => s.tier !== 'village' && s.tier !== 'fort')) {
    const want = Math.max(1, Math.min(5, Math.round(town.cap / 8)));
    const near = [...within(town.hex, 2)].filter(([i, d]) => d >= 1 && !hexes[i].water && hexes[i].settlement < 0 && hexes[i].food >= 1)
      .map(([i]) => ({ hx: hexes[i], s: hexes[i].food + (hexes[i].hasWater ? 1 : 0) + rng.next() * 1.5 }))
      .sort((x, y) => y.s - x.s);
    for (const { hx } of near) {
      if (town.villages.length >= want) break;
      if (settlements.some((o) => o.tier === 'village' && hexDistance(o.hex, hx.i) < 2)) continue;
      const v = addSettlement(hx, 'village', town.id);
      town.villages.push(v.id);
    }
  }
}

// Mines: ore in the high country, water to drink (spring, stream or cisterns), and a
// market town close enough to buy the ore and send up food.
export function placeMines({ rng, hexes, addSettlement, settlements, inCore }) {
  let camps = 0;
  const maxCamps = rng.int(3, 6);
  const campSites = hexes.filter((hx) => !hx.water && hx.settlement < 0 && inCore(hx.i, 3) && ['hills', 'mountain'].includes(hx.biome)
    && (hx.hasWater || hx.cistern) && neighbors(hx.i).some((n) => n >= 0 && ['mountain', 'snow'].includes(hexes[n].biome)));
  rng.shuffle(campSites);
  for (const hx of campSites) {
    if (camps >= maxCamps) break;
    if (settlements.some((o) => hexDistance(o.hex, hx.i) < 3)) continue;
    const town = settlements.filter((o) => o.tier !== 'village' && o.tier !== 'fort').sort((a, b) => hexDistance(a.hex, hx.i) - hexDistance(b.hex, hx.i))[0];
    if (!town || hexDistance(town.hex, hx.i) > 5) continue;
    const camp = addSettlement(hx, 'village', town.id);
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
