// World generation: terrain, rivers, kingdoms, settlements and roads on a hex grid.
import { makeRng } from './rng.js';
import { makeNoise } from './noise.js';
import { placeName, realmName, worldName } from './names.js';

import { COLS, ROWS, HEX, CORNERS, EDGE_CORNERS, hexCenter, MAP_W, MAP_H, neighbors, hexDistance, hexAt, MILES_PER_HEX } from './hexgrid.js';
import { BIOMES, PRODUCE, produceFor, TIER_LABEL, placeKind } from './land.js';
import { generateTerrain, cellBiome } from './terrain.js';
import { computeKnowledge } from './knowledge.js';
import { makePathfinder } from './roads.js';
import { buildHistory } from './history.js';
import { addSatellites, computePopulation, assignPatterns, applyPatterns } from './population.js';
import { siteGeometry } from './sitegeo.js';

export { COLS, ROWS, HEX, CORNERS, EDGE_CORNERS, hexCenter, MAP_W, MAP_H, neighbors, hexDistance, hexAt, MILES_PER_HEX, BIOMES, PRODUCE, TIER_LABEL, placeKind };

function describeSite(st, hexes, within) {
  const hx = hexes[st.hex];
  const around = [...within(st.hex, 2)].map(([i]) => hexes[i]);
  const count = (b) => around.filter((h) => h.biome === b).length;
  const highland = count('mountain') + count('snow');
  const water = st.spring ? 'a spring' : st.river ? 'a river' : st.lakeside ? 'the lake' : st.coastal ? 'the coast' : st.cistern ? 'cisterns that catch the rain' : st.tier === 'fort' ? 'a deep well' : 'wells';
  let setting;
  if (highland >= 4 && st.river) setting = `On a river in a mountain valley`;
  else if (highland >= 4) setting = `High in the mountains, beside ${water}`;
  else if (hx.biome === 'desert') setting = `Built around ${water} in the desert`;
  else if (st.coastal && st.river) setting = 'Where a river meets the sea';
  else if (st.coastal) setting = `On the coast, in ${BIOMES[hx.biome].name.toLowerCase()}`;
  else if (st.river && (count('plains') + count('grass')) >= 8) setting = 'On a river in open farmland';
  else if (hx.biome === 'forest') setting = `In a forest clearing beside ${water}`;
  else if (hx.biome === 'hills') setting = `In the hills beside ${water}`;
  else if (hx.biome === 'swamp') setting = `On dry ground in the marshes, by ${water}`;
  else setting = `In the ${BIOMES[hx.biome].name.toLowerCase()} beside ${water}`;
  const parts = [];
  const farm = count('plains') + count('grass');
  if (farm >= 8) parts.push('rich farmland all around');
  else if (farm >= 3) parts.push('some farmland nearby');
  else parts.push('little good farmland');
  if (count('forest') >= 4) parts.push('timber and game from the woods');
  if (count('hills') + highland >= 3) parts.push('ore and stone in the hills');
  if (st.coastal) parts.push('fish from the sea');
  if (count('swamp') >= 3) parts.push('peat and eels from the marsh');
  if (st.kind === 'mining camp') {
    return `A mining camp ${highland >= 3 ? 'high in the mountains' : 'in the hills'}, drinking from ${water}. Rough huts, a minehead and spoil heaps. Food comes up by mule from the town below; ore goes down.`;
  }
  if (st.tier === 'fort') {
    const why = { spring: 'It holds the only spring for days in any direction; whoever holds it controls the desert crossing.',
      pass: 'It guards a pass through the mountains.', border: 'It watches the border with a rival realm.' }[st.fortWhy];
    return `${setting}. ${why} The garrison is fed by carts from its market town.`;
  }
  if (st.cistern && !st.river && !st.coastal && !st.spring && !st.lakeside) parts.push('no river or spring, so every roof drains into cisterns');
  const size = st.cap >= 26 ? 'The land here can feed a great many people.' : st.cap >= 18 ? 'The land feeds a good-sized town.' : st.cap >= 10 ? 'The land supports a modest town, no more.' : 'The land is poor; folk here get by.';
  return `${setting}: ${parts.join(', ')}.${st.tier === 'village' ? '' : ` ${size}`}`;
}

const REALM_COLORS = ['#c0504d', '#4f81bd', '#9bbb59', '#8064a2', '#f79646', '#4bacc6',
  '#d4a017', '#b5527d', '#5f9e6e', '#a0522d', '#6a7fdb', '#c76e3a'];

export function generateWorld(seed) {
  const rng = makeRng(`${seed}:world`);
  const N = COLS * ROWS;

  // ---- Physical geography on a fine raster (see terrain.js), then sampled into hexes.
  const terrain = generateTerrain(rng, MAP_W, MAP_H);
  const { W: TW, H: TH, CS } = terrain;
  const hexes = new Array(N);
  const R = HEX * 0.9;
  for (let i = 0; i < N; i++) {
    const col = i % COLS, row = (i / COLS) | 0;
    const [x, y] = hexCenter(col, row);
    let n = 0, wat = 0, lak = 0, eWat = 0, eLand = 0, rSum = 0, tSum = 0, maxFlow = 0;
    const cx0 = Math.max(0, Math.floor((x - R) / CS)), cx1 = Math.min(TW - 1, Math.floor((x + R) / CS));
    const cy0 = Math.max(0, Math.floor((y - R) / CS)), cy1 = Math.min(TH - 1, Math.floor((y + R) / CS));
    for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
      if (Math.hypot((cx + 0.5) * CS - x, (cy + 0.5) * CS - y) > R) continue;
      const k = cy * TW + cx;
      n++;
      rSum += terrain.rain[k]; tSum += terrain.temp[k];
      if (terrain.water[k]) { wat++; eWat += terrain.elev[k]; if (terrain.lake[k]) lak++; }
      else { eLand += terrain.elev[k]; maxFlow = Math.max(maxFlow, terrain.flow[k]); }
    }
    n = Math.max(1, n);
    const water = wat > n / 2;
    const h = water ? eWat / Math.max(1, wat) : eLand / Math.max(1, n - wat);
    const river = !water && maxFlow > terrain.riverThr * 2 ? Math.max(1, Math.round(Math.sqrt(maxFlow / terrain.riverThr))) : 0;
    hexes[i] = { i, col, row, x, y, h, m: rSum / n, t: tSum / n, water, lakeHex: water && lak > wat / 2, biome: null, river, realm: -1, settlement: -1, road: false };
  }
  for (const hx of hexes) {
    if (hx.water) {
      hx.biome = hx.lakeHex ? 'lake' : hx.h > -0.1 ? 'coast' : hx.h > -0.4 ? 'ocean' : 'deep';
      continue;
    }
    const coastal = neighbors(hx.i).some((n) => n >= 0 && hexes[n].water && hexes[n].biome !== 'lake' && !hexes[n].lakeHex);
    hx.coastal = coastal;
    hx.biome = coastal && hx.h < 0.04 && hx.m < 0.6 && hx.t > 0.3 ? 'beach' : cellBiome(hx.h, hx.m, hx.t);
  }
  const rivers = terrain.rivers;

  // ---- Settlements follow the land: food and water within a day's walk decide where
  // people can live and how many. Nothing is built without water.
  const within = (i, r) => {
    const seen = new Map([[i, 0]]);
    let frontier = [i];
    for (let d = 1; d <= r; d++) {
      const next = [];
      for (const f of frontier) for (const n of neighbors(f)) if (n >= 0 && !seen.has(n)) { seen.set(n, d); next.push(n); }
      frontier = next;
    }
    return seen;
  };
  // Springs: rare wells of water in dry or rough country.
  for (const hx of hexes) {
    if (hx.water || hx.river || hx.coastal) continue;
    if ((hx.biome === 'desert' && rng.chance(0.07)) || ((hx.biome === 'hills' || hx.biome === 'tundra') && rng.chance(0.03))) hx.spring = true;
  }
  const FOOD = { plains: 3, grass: 2.8, beach: 1.2, forest: 1.1, hills: 1, swamp: 0.6, tundra: 0.4, desert: 0.1, mountain: 0.2, snow: 0, lake: 1.5, coast: 1.2, ocean: 0.3, deep: 0 };
  for (const hx of hexes) {
    hx.lakeside = !hx.water && neighbors(hx.i).some((n) => n >= 0 && hexes[n].biome === 'lake');
    hx.food = (FOOD[hx.biome] || 0) + (hx.river && !hx.water ? 1.5 : 0) + (hx.spring ? 1.5 : 0);
    hx.hasWater = !hx.water && (hx.river > 0 || hx.coastal || hx.lakeside || hx.spring);
    // Enough rain: runoff can be caught in cisterns even with no river or spring.
    hx.cistern = !hx.water && !hx.hasWater && hx.biome !== 'desert' && hx.m >= 0.45;
  }
  const capacity = (i) => {
    let c = 0;
    for (const [n, d] of within(i, 2)) c += hexes[n].food * (d === 0 ? 1 : d === 1 ? 0.8 : 0.5);
    return c;
  };
  // Cisterns hold only so much: a cistern town can never grow past a small town.
  for (const hx of hexes) hx.cap = (hx.hasWater || hx.cistern) && !['mountain', 'snow'].includes(hx.biome) ? capacity(hx.i) * (hx.hasWater ? 1 : 0.5) : 0;

  const POP = { capital: [8000, 22000], city: [2500, 8000], town: [600, 2500], village: [60, 400], fort: [40, 250] };
  const settlements = [];
  const addSettlement = (hx, tier, parent = -1) => {
    const id = settlements.length;
    const [lo, hi] = POP[tier];
    const mul = { capital: 420, city: 170, town: 55, village: 10, fort: 3 }[tier];
    const st = {
      id, tier, hex: hx.i, name: placeName(rng), parent,
      pop: Math.round(Math.max(lo, Math.min(hi, (hx.cap || hx.food * 6) * mul * rng.range(0.8, 1.2))) / 10) * 10,
      coastal: !!hx.coastal, river: !!hx.river, biome: hx.biome, spring: !!hx.spring, lakeside: !!hx.lakeside, cistern: !!hx.cistern,
      cap: Math.round(hx.cap * 10) / 10, seed: `${seed}:s${id}`, villages: [],
    };
    hx.settlement = id;
    settlements.push(st);
    return st;
  };
  // Civilization holds only the heart of the continent; the far coasts are wild and
  // barely mapped. The settled core is centred on the richest land.
  const coreHex = hexes.reduce((best, hx) => (hx.cap > best.cap ? hx : best), hexes[0]).i;
  const coreR = rng.int(19, 25);
  const inCore = (i, extra = 0) => hexDistance(i, coreHex) <= coreR + extra;
  const sites = hexes.filter((hx) => hx.cap > 0 && inCore(hx.i)).map((hx) => ({ hx, s: hx.cap + rng.next() * 2 })).sort((x, y) => y.s - x.s);
  const best = sites.length ? sites[0].s : 1;
  const tiers = [['capital', rng.int(2, 3), 11, 0.75], ['city', rng.int(3, 5), 6, 0.6], ['town', 14, 4, 0.33]];
  for (const [tier, count, minD, frac] of tiers) {
    let placed = 0;
    for (const c of sites) {
      if (placed >= count || c.s < best * frac * (tier === 'capital' ? 0.85 : 1)) break;
      if (c.hx.settlement >= 0) continue;
      if (!c.hx.hasWater && tier !== 'town') continue;
      if (settlements.some((o) => hexDistance(o.hex, c.hx.i) < minD)) continue;
      addSettlement(c.hx, tier);
      placed++;
    }
  }
  // Villages: farmland within a day or so of each market town, as many as the land can feed.
  for (const town of settlements.slice()) {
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
  // Mining camps: where there is ore in the high country and water to drink (a spring,
  // a stream, or rain caught in cisterns), a camp works the rock and sends ore to its town.
  let camps = 0;
  const maxCamps = rng.int(3, 6);
  const campSites = hexes.filter((hx) => !hx.water && hx.settlement < 0 && inCore(hx.i, 3) && ['hills', 'mountain'].includes(hx.biome)
    && (hx.hasWater || hx.cistern) && neighbors(hx.i).some((n) => n >= 0 && ['mountain', 'snow'].includes(hexes[n].biome)));
  rng.shuffle(campSites);
  for (const hx of campSites) {
    if (camps >= maxCamps) break;
    if (settlements.some((o) => hexDistance(o.hex, hx.i) < 3)) continue;
    const town = settlements.filter((o) => o.tier !== 'village').sort((a, b) => hexDistance(a.hex, hx.i) - hexDistance(b.hex, hx.i))[0];
    if (!town || hexDistance(town.hex, hx.i) > 5) continue;
    const camp = addSettlement(hx, 'village', town.id);
    camp.kind = 'mining camp';
    camp.pop = rng.int(3, 12) * 10;
    town.villages.push(camp.id);
    camps++;
  }
  // What each settlement's own land produces.
  for (const st of settlements) st.produce = st.kind === 'mining camp' ? rng.shuffle(['iron', 'copper', 'stone']).slice(0, 2) : produceFor(hexes[st.hex], rng);
  for (const st of settlements) {
    const cats = new Set(st.produce.map((p) => PRODUCE[p].cat));
    for (const v of st.villages) settlements[v].produce.forEach((p) => cats.add(PRODUCE[p].cat));
    // Ore and stone in the hills around a town count even without a village there.
    for (const [i] of within(st.hex, 2)) if (['hills', 'mountain'].includes(hexes[i].biome)) cats.add('mining');
    st.supply = [...cats];
  }

  // Kingdoms: grow outward from each capital, weighted by terrain cost.
  const capitals = settlements.filter((s) => s.tier === 'capital');
  const realms = capitals.map((s, k) => ({ id: k, name: realmName(rng), capital: s.id, color: REALM_COLORS[k % REALM_COLORS.length], hexes: 0 }));
  const cost = new Float32Array(N).fill(Infinity);
  const queue = [];
  capitals.forEach((s, k) => { cost[s.hex] = 0; hexes[s.hex].realm = k; queue.push(s.hex); });
  while (queue.length) {
    let bi = 0;
    for (let q = 1; q < queue.length; q++) if (cost[queue[q]] < cost[queue[bi]]) bi = q;
    const cur = queue.splice(bi, 1)[0];
    for (const n of neighbors(cur)) {
      if (n < 0 || hexes[n].water) continue;
      const c = cost[cur] + (BIOMES[hexes[n].biome].move || 1) + (hexes[n].river ? 1 : 0);
      if (c < cost[n] && c < 60) { cost[n] = c; hexes[n].realm = hexes[cur].realm; queue.push(n); }
    }
  }
  for (const hx of hexes) if (hx.realm >= 0) realms[hx.realm].hexes++;
  for (const s of settlements) s.realm = hexes[s.hex].realm;

  // Forts: small garrisons where the land cannot feed a town but someone must hold it:
  // desert springs, mountain passes and the borders between realms.
  const fortOK = (hx) => !hx.water && hx.settlement < 0 && !['snow'].includes(hx.biome) && inCore(hx.i, 4) && !settlements.some((o) => hexDistance(o.hex, hx.i) < 3);
  const fortSites = [];
  for (const hx of hexes) {
    if (!fortOK(hx)) continue;
    if (hx.spring && hx.biome === 'desert') fortSites.push({ hx, why: 'spring', s: 3 + rng.next() });
    const ns = neighbors(hx.i).filter((n) => n >= 0).map((n) => hexes[n]);
    const mtn = ns.filter((n) => n.biome === 'mountain' || n.biome === 'snow').length;
    if ((hx.biome === 'hills' || hx.biome === 'mountain') && mtn >= 3 && ns.some((n) => !['mountain', 'snow'].includes(n.biome) && !n.water)) fortSites.push({ hx, why: 'pass', s: 2 + rng.next() });
    if (hx.realm >= 0 && ns.some((n) => !n.water && n.realm >= 0 && n.realm !== hx.realm)) fortSites.push({ hx, why: 'border', s: 1.5 + (hx.road ? 1 : 0) + rng.next() });
  }
  fortSites.sort((x, y) => y.s - x.s);
  let fortCount = 0;
  const maxForts = rng.int(4, 7);
  const perWhy = { spring: 0, pass: 0, border: 0 };
  for (const f of fortSites) {
    if (fortCount >= maxForts) break;
    if (perWhy[f.why] >= 2) continue;
    if (!fortOK(f.hx) || f.hx.realm < 0) continue;
    const parent = settlements.filter((o) => o.tier !== 'village' && o.tier !== 'fort' && o.realm === f.hx.realm)
      .sort((x, y) => hexDistance(x.hex, f.hx.i) - hexDistance(y.hex, f.hx.i))[0];
    if (!parent || hexDistance(parent.hex, f.hx.i) > 12) continue;
    const fort = addSettlement(f.hx, 'fort', parent.id);
    fort.fortWhy = f.why;
    if (!fort.spring && !fort.river && f.hx.m >= 0.35) fort.cistern = true;
    perWhy[f.why]++;
    fort.pop = rng.int(4, 25) * 10;
    fort.realm = f.hx.realm;
    fort.produce = f.why === 'spring' ? ['goats'] : ['game'];
    fort.supply = parent.supply.slice();
    fortCount++;
  }
  for (const st of settlements) st.site = describeSite(st, hexes, within);


  // ---- History first: ancient empires, their cities, ruins and roads.
  const findPath = makePathfinder(hexes);
  const history = buildHistory({ rng, hexes, settlements, realms, findPath, inCore });
  const roads = history.ancientRoads.slice();
  for (const r of history.ruins) if (r.beside != null) settlements[r.beside].ruinBeside = r.name;

  // ---- Present-day roads. Every village has a cart track to its market town. Long roads
  // between towns are few: one per town, to the nearest larger place in its realm.
  // New roads follow old ones where they can. Boom towns are too new for a long road.
  for (const st of settlements) {
    if (st.parent < 0) continue;
    const path = findPath(st.hex, settlements[st.parent].hex);
    if (path) { path.forEach((p) => (hexes[p].road = true)); roads.push({ path, long: st.tier === 'fort' }); }
  }
  const rank = { capital: 3, city: 2, town: 1 };
  for (const st of settlements) {
    if (st.tier === 'village' || st.tier === 'capital' || st.tier === 'fort' || st.boom) continue;
    const target = settlements.filter((o) => o.tier !== 'village' && o.tier !== 'fort' && rank[o.tier] >= rank[st.tier] && o !== st && o.realm === st.realm)
      .sort((a, b) => hexDistance(st.hex, a.hex) - hexDistance(st.hex, b.hex))[0];
    if (!target || hexDistance(st.hex, target.hex) > 22) continue;
    // Already joined by a kept-up ancient road? Then nothing new is built.
    if (history.ancientRoads.some((r) => r.kept && r.path.includes(st.hex) && r.path.includes(target.hex))) continue;
    const path = findPath(st.hex, target.hex);
    if (path) { path.forEach((p) => (hexes[p].road = true)); roads.push({ path, long: true }); }
  }

  // ---- Daughter villages along the roads, then who farms where and how many people
  // each place can hold.
  const sats = addSatellites({ rng, hexes, settlements, addSettlement, findPath, roads, inCore });
  for (const v of sats) {
    const p = settlements[v.parent];
    v.founded = Math.min(-2, (p.founded ?? -200) + rng.int(10, 200));
    v.site = describeSite(v, hexes, within);
  }
  computeKnowledge({ hexes, settlements });
  assignPatterns({ seed, hexes, realms, empires: history.empires });
  applyPatterns({ hexes, settlements });
  computePopulation({ hexes, settlements });
  siteGeometry({ hexes, settlements, terrain });

  // Where each road leaves each settlement, so town maps show the same roads.
  const placeAt = (i) => hexes[i].settlement;
  for (const st of settlements) st.exits = [];
  const pendingRuin = new Map();
  for (const r of roads) {
    const p = r.path;
    for (let k = 0; k < p.length; k++) {
      const sid = placeAt(p[k]);
      if (sid < 0) continue;
      const st = settlements[sid];
      for (const dir of [-1, 1]) {
        const nb = p[k + dir];
        if (nb == null) continue;
        // The destination: where this road ends in this direction (a long road may pass
        // through villages on the way).
        const end = dir < 0 ? p[0] : p[p.length - 1];
        const dest = placeAt(end);
        if (dest < 0 && hexes[end].ruin != null) {
          const ex0 = st.exits.find((e) => e.via === nb);
          const ruinName = history.ruins[hexes[end].ruin].name;
          if (ex0) { ex0.ruin = ruinName; } else pendingRuin.set(`${sid}:${nb}`, ruinName);
        }
        const kind = r.ancient ? (r.kept ? 'imperial road' : 'overgrown imperial road') : r.long ? 'long road' : 'cart track';
        const angle = Math.atan2(hexes[nb].y - hexes[p[k]].y, hexes[nb].x - hexes[p[k]].x);
        const ex = st.exits.find((e) => e.via === nb);
        const rank = { 'imperial road': 3, 'long road': 2, 'cart track': 1, 'overgrown imperial road': 0 };
        if (ex) {
          if (dest >= 0 && dest !== sid && !ex.to.includes(dest)) ex.to.push(dest);
          if (rank[kind] > rank[ex.kind]) ex.kind = kind;
        } else st.exits.push({ via: nb, angle, kind, to: dest >= 0 && dest !== sid ? [dest] : [], ruin: pendingRuin.get(`${sid}:${nb}`) });
      }
    }
  }

  for (const st of settlements) for (const e of st.exits) {
    const tr = { capital: 4, city: 3, town: 2, fort: 1, village: 0 };
    e.to.sort((x, y) => tr[settlements[y].tier] - tr[settlements[x].tier]);
    e.toNames = e.to.map((id) => settlements[id].name);
    if (!e.toNames.length && e.ruin) e.toNames = [`the ruins of ${e.ruin}`];
  }
  const world = { seed, name: worldName(rng), hexes, rivers, settlements, realms, roads, terrain, coreHex, empires: history.empires, ruins: history.ruins };
  return world;
}
