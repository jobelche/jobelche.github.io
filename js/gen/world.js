// The world pipeline. Each stage builds on the ones before it, from the shape of the
// land down to the guard posts on its borders. Stages live in their own libraries;
// this file only runs them in order and reports progress.
//
//   Land        terrain → hexes → habitability
//   Civilization settled core → towns and cities → fallen empires (ancient towns, ruins,
//                imperial roads) → realms → provinces
//   Countryside villages → mines → what the land produces → forts → founding dates
//   Connections roads → guard posts at border crossings → daughter villages along roads
//   People      knowledge of the land → how the countryside is organised → population
//   Finishing   water around each town → road exits → descriptions
import { makeLandPathfinder, roadOf } from './landways.js';
import { validateWorld, giveWater } from './validate.js';
import { nameFeatures } from './features.js';
import { makeRng } from './rng.js';
import { worldName } from './names.js';
import { COLS, ROWS, HEX, CORNERS, EDGE_CORNERS, hexCenter, MAP_W, MAP_H, neighbors, hexDistance, hexAt, MILES_PER_HEX } from './hexgrid.js';
import { BIOMES, landName, PRODUCE, TIER_LABEL, placeKind } from './land.js';
import { generateTerrain } from './terrain.js';
import { overlayHexes } from './overlay.js';
import { landGrid } from './habitability.js';
import { makeSettlementFactory, uniqueName, findCore, placeTowns, placeVillages, placeMines, assignProduce, seatPlaces, domainAt } from './settlements.js';
import { cellAt } from './domains.js';
import { buildEmpires, datesForTheRest } from './history.js';
import { growRealms, formProvinces, nameProvinces, crownRealms, seatRulers, holdClaims, supplyForts } from './realms.js';
import { placeForts, placeGuardPosts } from './defense.js';
import { buildRoads, computeExits } from './roads.js';
import { roadGeometry, growTogether, promotePlaces } from './roadlines.js';
import { addSatellites, computePopulation, assignPatterns, applyPatterns } from './population.js';
import { computeKnowledge } from './knowledge.js';
import { siteGeometry, siteSettlements } from './sitegeo.js';
import { describeSite } from './describe.js';
import { measureFertility } from './fertility.js';
import { assignCultures, blendCultures, settleStyles } from './culture.js';
import { placeName, realmNameParts, registerPlaces } from './names.js';
import { tellLegends } from './legends.js';
import { chartSeas } from './sea.js';
import { splitSeed } from './seed.js';
import { writeChronicle } from './chronicle.js';

export { COLS, ROWS, HEX, CORNERS, EDGE_CORNERS, hexCenter, MAP_W, MAP_H, neighbors, hexDistance, hexAt, MILES_PER_HEX, BIOMES, landName, PRODUCE, TIER_LABEL, placeKind };

// (probe(label, W): called after each stage with the world so far; tests/overlay.mjs uses it.)
export function generateWorld(key, onProgress = () => {}, probe = null) {
  // (The key is the seed and whatever is asked of the world besides: gen/seed.js.)
  const { base: seed, realms: realmsAsked } = splitSeed(key);
  const rng = makeRng(`${seed}:world`);
  const W = { seed, realmsAsked, rng, settlements: [] };
  const stages = [
    ['Raising the land and carving its rivers', 60, () => {
      W.terrain = generateTerrain(rng, MAP_W, MAP_H, (f, label) => onProgress(f * 0.6, label), seed);
    }],
    ['Finding water and farmland', 3, () => { landGrid(W); }],
    ['Founding towns and cities', 3, () => {
      W.addSettlement = makeSettlementFactory(seed, rng, null, W.settlements, W);
      Object.assign(W, findCore(W));
      placeTowns(W);
    }],
    ['Remembering the fallen empires', 6, () => {
      // (Ways are found over the land itself: gen/landways.js.)
      W.ways = makeLandPathfinder(W);
      Object.assign(W, buildEmpires(W));
      for (const r of W.ruins) if (r.beside != null) W.settlements[r.beside].ruinBeside = r.name;
    }],
    ['Drawing the borders of the realms', 3, () => { W.realms = growRealms(W); }],
    ['Dividing realms into provinces', 2, () => { W.provinces = formProvinces(W); }],
    ['Settling peoples and their cultures', 2, () => {
      // A people to each province, then how each people builds and what it believes.
      Object.assign(W, assignCultures(W));
      Object.assign(W, settleStyles(W));
      // Names follow the culture: realms, empires, ruins and the towns founded so far.
      for (const r of W.realms) { const parts = realmNameParts(rng, r.culture); r.pattern = parts.pattern; r.name = parts.pattern.replace('{n}', parts.place); }
      for (const e of W.empires) e.name = e.name.replace(/^(\S+ )?\S+( \S+)$/, (m, pre, word) => `${pre || ''}${(e.place = placeName(rng, e.culture))}${word}`);
      for (const r of W.ruins) r.name = placeName(rng, W.empires[r.empire].culture);
      // An empire is remembered by its greatest lost city (the oldest of its cities now in
      // ruins), not by a name that is nowhere on the map.
      for (const e of W.empires) {
        const lost = W.ruins.filter((r) => r.empire === e.id).sort((a, b) => (a.kind === 'city' ? 0 : 1) - (b.kind === 'city' ? 0 : 1) || a.founded - b.founded)[0];
        if (lost && e.place) e.name = e.name.replace(e.place, lost.name);
      }
      for (const s of W.settlements) s.name = null;
      for (const s of W.settlements) s.name = uniqueName(rng, s.culture, W.settlements.filter((x) => x.name));
      registerPlaces(W); // (bynames 'of {place}' cite towns that are on this map: gen/names.js)
      // An empire none of whose cities fell into ruin is remembered by the oldest of them
      // that is still lived in (they have their names now).
      for (const e of W.empires) {
        if (!e.place || !e.name.includes(e.place) || W.ruins.some((r) => r.empire === e.id)) continue;
        const living = e.cities.filter((c) => c.living != null).map((c) => W.settlements[c.living]).sort((a, b) => a.founded - b.founded)[0];
        if (living) e.name = e.name.replace(e.place, living.name);
      }
      for (const s of W.settlements) s.ruinBeside = null;
      for (const r of W.ruins) if (r.beside != null) W.settlements[r.beside].ruinBeside = r.name;
      // A realm is called after its capital, and its name says who rules it (gen/realms.js).
      crownRealms(W);
      nameProvinces(W);
      // Everything founded from now on takes the people of its province (or its parent).
      // (Of the people whose ground the spot is: its province's, or its realm's; of its parent's in the wilds.)
      W.cultureAt = (at, parent) => { const d = domainAt(W, at); return d.province >= 0 ? W.provinces[d.province].culture : d.sphereProvince >= 0 ? W.provinces[d.sphereProvince].culture : d.sphere >= 0 ? W.realms[d.sphere].culture : parent >= 0 ? W.settlements[parent].culture : W.cultures[0]; };
    }],
    ['Settling villages', 2, () => { placeVillages(W); }],
    ['Opening mines', 1, () => { placeMines(W); assignProduce(W); }],
    ['Garrisoning springs, passes and frontiers', 2, () => { placeForts(W); assignProduce(W); }],
    ['Dating the towns', 1, () => { datesForTheRest(W); }],
    ['Building roads', 8, () => { W.roads = buildRoads(W); }],
    ['Posting guards at the border crossings', 1, () => {
      const posts = placeGuardPosts(W);
      for (const p of posts) {
        const found = W.ways.findWay(p.at, W.settlements[p.parent].at);
        if (found && found.way.length > 1) { W.ways.lay(found); W.roads.push(roadOf(found, { long: true, a: p.id, b: p.parent })); }
      }
    }],
    ['Spreading daughter villages along the roads', 2, () => {
      addSatellites(W);
      datesForTheRest(W);
      // (A village founded on the very stones of an old city, or within a mile of them, has
      // grown up beside its ruins as surely as a town the empire left there.)
      const MI = 12 / (HEX * Math.sqrt(3));
      for (const r of W.ruins) {
        if (r.beside != null || r.x == null) continue;
        const near = W.settlements.filter((s) => s.at && !s.ruinBeside && Math.hypot(s.at[0] - r.x, s.at[1] - r.y) * MI < 1.5).sort((a, b) => Math.hypot(a.at[0] - r.x, a.at[1] - r.y) - Math.hypot(b.at[0] - r.x, b.at[1] - r.y))[0];
        if (near) { r.beside = near.id; near.ruinBeside = r.name; }
      }
    }],
    ['Drawing each realm in to what it holds', 1, () => {
      // Every place is founded now: a realm holds the land within reach of its own
      // places and no more, and its forts are fed by ways that keep to it (gen/realms.js).
      holdClaims(W);
      supplyForts(W);
    }],
    ['Working out what is known of the land', 2, () => { computeKnowledge(W); }],
    ['Organising the countryside', 2, () => {
      assignPatterns(W);
      applyPatterns(W);
      computePopulation(W);
      // Towns and roads grow together, and places change their kind by growing
      // (gen/roadlines.js): then the people are reckoned again as what places have become,
      // and what trade added is added again.
      const passing = growTogether(W.roads, W.hexes, W.settlements);
      const changed = promotePlaces(W, passing);
      if (changed.length) {
        computePopulation(W);
        for (const s of W.settlements) if (s.trade && !changed.includes(s)) s.pop = Math.round((s.pop * (1 + s.trade)) / 10) * 10;
      }
    }],
    ['Setting each town on its ground', 2, () => {
      for (const s of W.settlements) { const d = domainAt(W, s.at); s.realm = d.realm; s.province = d.province; }
      blendCultures(W);
      siteSettlements(W);
      siteGeometry(W);
    }],
    ['Laying the roads along the land', 2, () => {
      W.crossings = roadGeometry(W);
      computeExits(W);
    }],
    ['Charting the ways by sea', 1, () => { W.seaRoutes = chartSeas(W); }],
    ['Writing down what each place is like', 1, () => {
      giveWater(W); // (what a town drinks is known before it is described or told of: gen/validate.js)
      for (const s of W.settlements) s.site = describeSite(s, W);
    }],
    ['Naming rivers, mountains, forests and seas', 1, () => { W.features = nameFeatures(W); }],
    ['Seating the rulers and telling the old tales', 1, () => {
      // Who sits in each seat's keep, and of which one place each tale is told.
      seatRulers(W);
      tellLegends(W);
    }],
    ['Writing the chronicle', 1, () => { W.chronicle = writeChronicle(W); }],
    ['Checking the world for problems', 1, () => { W.check = validateWorld(W); }],
    // Last of all, and only now: the hexes are laid over the finished land and told what
    // lies under each (gen/overlay.js). Nothing above had a hex to ask.
    ['Laying the hexes over the land', 3, () => { overlayHexes(W); }],
  ];
  const total = stages.reduce((a, [, w]) => a + w, 0);
  let done = 0;
  for (const [label, weight, run] of stages) {
    onProgress(done / total, label);
    run();
    if (probe) probe(label, W);
    done += weight;
  }
  onProgress(1, 'Done');
  return {
    seed, key, name: worldName(rng), hexes: W.hexes, domains: W.domains, springs: W.springs, battles: W.battles, coreAt: W.coreAt, rivers: W.terrain.rivers, settlements: W.settlements, realms: W.realms,
    provinces: W.provinces, cultures: W.cultures, kins: W.kins, peoples: W.peoples, faiths: W.faiths, roads: W.roads, crossings: W.crossings, seaRoutes: W.seaRoutes, chronicle: W.chronicle, terrain: W.terrain, coreHex: W.coreHex, empires: W.empires, ruins: W.ruins, check: W.check, features: W.features,
  };
}
