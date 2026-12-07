// World generation: terrain, rivers, kingdoms, settlements and roads on a hex grid.
import { makeRng } from './rng.js';
import { makeNoise } from './noise.js';
import { placeName, realmName, worldName } from './names.js';

export const COLS = 84;
export const ROWS = 56;
export const HEX = 12; // hex radius in map units (one hex = 6 miles)
const SQ3 = Math.sqrt(3);

export const BIOMES = {
  deep: { name: 'Deep Ocean', color: '#2a4d74', water: true },
  ocean: { name: 'Ocean', color: '#3a6a98', water: true },
  coast: { name: 'Shallows', color: '#5b8fbd', water: true },
  lake: { name: 'Lake', color: '#4f86b8', water: true },
  beach: { name: 'Beach', color: '#e0d29b', move: 1 },
  plains: { name: 'Plains', color: '#b5c97a', move: 1 },
  grass: { name: 'Grassland', color: '#94bb64', move: 1 },
  forest: { name: 'Forest', color: '#5a8f4a', move: 2 },
  swamp: { name: 'Swamp', color: '#6f8460', move: 3 },
  desert: { name: 'Desert', color: '#e3c584', move: 2 },
  hills: { name: 'Hills', color: '#b6a772', move: 2 },
  mountain: { name: 'Mountains', color: '#9a8f82', move: 3 },
  snow: { name: 'Snowy Peaks', color: '#eef1f4', move: 4 },
  tundra: { name: 'Tundra', color: '#c4ccbd', move: 2 },
};

export const PRODUCE = {
  grain: { cat: 'farming', label: 'Grain' }, cattle: { cat: 'farming', label: 'Cattle & dairy' }, sheep: { cat: 'farming', label: 'Sheep & wool' },
  apples: { cat: 'farming', label: 'Apples & cider' }, honey: { cat: 'farming', label: 'Honey & wax' }, goats: { cat: 'farming', label: 'Goats' },
  pigs: { cat: 'farming', label: 'Pigs' }, timber: { cat: 'forestry', label: 'Timber' }, charcoal: { cat: 'forestry', label: 'Charcoal' },
  game: { cat: 'forestry', label: 'Game & hides' }, furs: { cat: 'forestry', label: 'Furs' }, fish: { cat: 'fishing', label: 'Fish' },
  salt: { cat: 'fishing', label: 'Salt' }, eels: { cat: 'fishing', label: 'Eels & reeds' }, iron: { cat: 'mining', label: 'Iron ore' },
  copper: { cat: 'mining', label: 'Copper' }, stone: { cat: 'mining', label: 'Quarried stone' }, peat: { cat: 'mining', label: 'Peat' },
};
const PRODUCE_BY_BIOME = {
  plains: ['grain', 'grain', 'cattle', 'pigs', 'apples'], grass: ['cattle', 'sheep', 'grain', 'honey'],
  forest: ['timber', 'charcoal', 'game', 'pigs', 'honey'], hills: ['sheep', 'iron', 'copper', 'stone', 'goats'],
  swamp: ['eels', 'peat'], desert: ['salt', 'goats'], tundra: ['furs', 'peat', 'game'], beach: ['fish', 'salt'],
};
function produceFor(hx, rng) {
  const pool = (PRODUCE_BY_BIOME[hx.biome] || ['grain']).slice();
  if (hx.coastal) pool.push('fish', 'fish');
  if (hx.river) pool.push('grain', 'eels');
  const a = rng.pick(pool);
  let b = rng.pick(pool);
  for (let k = 0; k < 4 && b === a; k++) b = rng.pick(pool);
  return a === b ? [a] : [a, b];
}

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
  return `${setting}: ${parts.join(', ')}. ${size}`;
}

export const TIER_LABEL = { capital: 'Capital', city: 'City', town: 'Town', village: 'Village', fort: 'Fort' };
export const placeKind = (s) => (s.kind ? s.kind.charAt(0).toUpperCase() + s.kind.slice(1) : TIER_LABEL[s.tier]);

const REALM_COLORS = ['#c0504d', '#4f81bd', '#9bbb59', '#8064a2', '#f79646', '#4bacc6',
  '#d4a017', '#b5527d', '#5f9e6e', '#a0522d', '#6a7fdb', '#c76e3a'];

const DIRS_EVEN = [[1, 0], [0, -1], [-1, -1], [-1, 0], [-1, 1], [0, 1]];
const DIRS_ODD = [[1, 0], [1, -1], [0, -1], [-1, 0], [0, 1], [1, 1]];
// For each neighbor direction, which two corners make the shared edge.
export const EDGE_CORNERS = [[0, 1], [5, 0], [4, 5], [3, 4], [2, 3], [1, 2]];

export const CORNERS = [...Array(6)].map((_, i) => {
  const a = ((60 * i - 30) * Math.PI) / 180;
  return [Math.cos(a), Math.sin(a)];
});

export function hexCenter(col, row) {
  return [HEX * SQ3 * (col + 0.5 * (row & 1)) + HEX * SQ3 / 2, HEX * 1.5 * row + HEX];
}

export const MAP_W = HEX * SQ3 * (COLS + 0.5);
export const MAP_H = HEX * 1.5 * (ROWS - 1) + HEX * 2;

export function neighbors(idx) {
  const col = idx % COLS, row = (idx / COLS) | 0;
  const dirs = row & 1 ? DIRS_ODD : DIRS_EVEN;
  const out = [];
  for (let d = 0; d < 6; d++) {
    const c = col + dirs[d][0], r = row + dirs[d][1];
    out.push(c >= 0 && c < COLS && r >= 0 && r < ROWS ? r * COLS + c : -1);
  }
  return out;
}

export function hexDistance(a, b) {
  const cube = (i) => {
    const col = i % COLS, row = (i / COLS) | 0;
    const x = col - (row - (row & 1)) / 2;
    return [x, row, -x - row];
  };
  const [ax, ay, az] = cube(a), [bx, by, bz] = cube(b);
  return Math.max(Math.abs(ax - bx), Math.abs(ay - by), Math.abs(az - bz));
}

export function hexAt(x, y) {
  const row = Math.round((y - HEX) / (HEX * 1.5));
  let best = -1, bd = Infinity;
  for (let r = row - 1; r <= row + 1; r++) {
    if (r < 0 || r >= ROWS) continue;
    const col = Math.round((x - HEX * SQ3 / 2) / (HEX * SQ3) - 0.5 * (r & 1));
    for (let c = col - 1; c <= col + 1; c++) {
      if (c < 0 || c >= COLS) continue;
      const [cx, cy] = hexCenter(c, r);
      const d = (cx - x) ** 2 + (cy - y) ** 2;
      if (d < bd) { bd = d; best = r * COLS + c; }
    }
  }
  return bd <= HEX * HEX * 1.1 ? best : -1;
}

export function generateWorld(seed) {
  const rng = makeRng(`${seed}:world`);
  const nElev = makeNoise(rng), nMoist = makeNoise(rng), nTemp = makeNoise(rng);
  const N = COLS * ROWS;
  const hexes = new Array(N);

  // Continent shape: noise minus a soft falloff, with a few random "pull" points.
  const blobs = [...Array(rng.int(2, 4))].map(() => ({
    x: rng.range(0.2, 0.8), y: rng.range(0.25, 0.75), r: rng.range(0.25, 0.45),
  }));
  const elev = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const col = i % COLS, row = (i / COLS) | 0;
    const [x, y] = hexCenter(col, row);
    const nx = x / MAP_W, ny = y / MAP_H;
    let shape = 0;
    for (const b of blobs) {
      const d = Math.hypot((nx - b.x) * 1.3, ny - b.y) / b.r;
      shape = Math.max(shape, 1 - d);
    }
    const edge = Math.min(nx, 1 - nx, ny, 1 - ny) * 6;
    elev[i] = nElev.fbm(x / 210, y / 210, 6) + shape * 0.55 + Math.min(0, edge - 0.6) * 0.4;
  }
  const sorted = Array.from(elev).sort((a, b) => a - b);
  const landFrac = rng.range(0.36, 0.48);
  const sea = sorted[Math.floor((1 - landFrac) * N)];
  const maxE = sorted[N - 1], minE = sorted[0];

  for (let i = 0; i < N; i++) {
    const col = i % COLS, row = (i / COLS) | 0;
    const [x, y] = hexCenter(col, row);
    const e = elev[i];
    const water = e < sea;
    const h = water ? -(sea - e) / (sea - minE) : (e - sea) / (maxE - sea);
    const m = Math.min(1, Math.max(0, (nMoist.fbm(x / 170, y / 170) - 0.28) / 0.44));
    const lat = y / MAP_H;
    const t = 1 - Math.abs(lat - 0.62) * 1.5 - Math.max(0, h) * 0.55 + (nTemp.fbm(x / 300, y / 300) - 0.5) * 0.35;
    hexes[i] = { i, col, row, x, y, h, m, t, water, biome: null, river: 0, realm: -1, settlement: -1, road: false };
  }

  // Biomes
  for (const hx of hexes) {
    if (hx.water) {
      hx.biome = hx.h > -0.12 ? 'coast' : hx.h > -0.45 ? 'ocean' : 'deep';
      continue;
    }
    const coastal = neighbors(hx.i).some((n) => n >= 0 && hexes[n].water);
    const { h, m, t } = hx;
    if (h > 0.8) hx.biome = 'snow';
    else if (h > 0.6) hx.biome = t < 0.15 ? 'snow' : 'mountain';
    else if (h > 0.42) hx.biome = t < 0.2 ? 'tundra' : 'hills';
    else if (t < 0.18) hx.biome = 'tundra';
    else if (coastal && h < 0.05 && m < 0.6) hx.biome = 'beach';
    else if (m < 0.3 && t > 0.55) hx.biome = 'desert';
    else if (m > 0.72 && h < 0.18) hx.biome = 'swamp';
    else if (m > 0.5) hx.biome = 'forest';
    else if (m > 0.36) hx.biome = 'grass';
    else hx.biome = 'plains';
    hx.coastal = coastal;
  }

  // Rivers: start high, flow downhill to the sea.
  const rivers = [];
  const sources = hexes.filter((hx) => !hx.water && hx.h > 0.45 && hx.m > 0.3);
  rng.shuffle(sources);
  for (const src of sources.slice(0, rng.int(10, 18))) {
    const path = [src.i];
    let cur = src.i;
    for (let step = 0; step < 120; step++) {
      const ns = neighbors(cur).filter((n) => n >= 0);
      let best = -1, be = elev[cur];
      for (const n of ns) if (elev[n] < be && !path.includes(n)) { be = elev[n]; best = n; }
      if (best < 0) {
        // Stuck in a dip: becomes a lake.
        if (path.length > 3) { hexes[cur].biome = 'lake'; hexes[cur].water = true; }
        break;
      }
      path.push(best);
      if (hexes[best].water) break;
      if (hexes[best].river) { break; }
      cur = best;
    }
    if (path.length < 4) continue;
    path.forEach((p, k) => { if (!hexes[p].water) hexes[p].river = Math.max(hexes[p].river, k + 1); });
    rivers.push(path);
  }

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
  const sites = hexes.filter((hx) => hx.cap > 0).map((hx) => ({ hx, s: hx.cap + rng.next() * 2 })).sort((x, y) => y.s - x.s);
  const best = sites.length ? sites[0].s : 1;
  const tiers = [['capital', rng.int(2, 3), 11, 0.75], ['city', rng.int(3, 5), 7, 0.6], ['town', 14, 5, 0.33]];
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
    const want = Math.max(1, Math.min(6, Math.round(town.cap / 7)));
    const near = [...within(town.hex, 4)].filter(([i, d]) => d >= 2 && !hexes[i].water && hexes[i].settlement < 0 && hexes[i].food >= 1)
      .map(([i]) => ({ hx: hexes[i], s: hexes[i].food + (hexes[i].hasWater ? 1 : 0) + rng.next() * 1.5 }))
      .sort((x, y) => y.s - x.s);
    for (const { hx } of near) {
      if (town.villages.length >= want) break;
      if (settlements.some((o) => hexDistance(o.hex, hx.i) < 2)) continue;
      const v = addSettlement(hx, 'village', town.id);
      town.villages.push(v.id);
    }
  }
  // Mining camps: where there is ore in the high country and water to drink (a spring,
  // a stream, or rain caught in cisterns), a camp works the rock and sends ore to its town.
  let camps = 0;
  const maxCamps = rng.int(3, 6);
  const campSites = hexes.filter((hx) => !hx.water && hx.settlement < 0 && ['hills', 'mountain'].includes(hx.biome)
    && (hx.hasWater || hx.cistern) && neighbors(hx.i).some((n) => n >= 0 && ['mountain', 'snow'].includes(hexes[n].biome)));
  rng.shuffle(campSites);
  for (const hx of campSites) {
    if (camps >= maxCamps) break;
    if (settlements.some((o) => hexDistance(o.hex, hx.i) < 3)) continue;
    const town = settlements.filter((o) => o.tier !== 'village').sort((a, b) => hexDistance(a.hex, hx.i) - hexDistance(b.hex, hx.i))[0];
    if (!town || hexDistance(town.hex, hx.i) > 8) continue;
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
  const fortOK = (hx) => !hx.water && hx.settlement < 0 && !['snow'].includes(hx.biome) && !settlements.some((o) => hexDistance(o.hex, hx.i) < 4);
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
    if (!parent || hexDistance(parent.hex, f.hx.i) > 16) continue;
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


  // Roads: every village has a cart track to its market town. Long roads between
  // towns are few, old and dangerous: one per town, to the nearest larger place in its realm.
  const roads = [];
  const findPath = (a, b) => {
    const g = new Map([[a, 0]]), from = new Map(), open = [a];
    while (open.length) {
      let bi = 0, bf = Infinity;
      for (let q = 0; q < open.length; q++) {
        const f = g.get(open[q]) + hexDistance(open[q], b);
        if (f < bf) { bf = f; bi = q; }
      }
      const cur = open.splice(bi, 1)[0];
      if (cur === b) {
        const path = [b];
        let k = b;
        while (from.has(k)) { k = from.get(k); path.push(k); }
        return path.reverse();
      }
      for (const n of neighbors(cur)) {
        if (n < 0 || hexes[n].water) continue;
        const step = (hexes[n].road ? 0.5 : BIOMES[hexes[n].biome].move || 1);
        const ng = g.get(cur) + step;
        if (ng < (g.has(n) ? g.get(n) : Infinity)) { g.set(n, ng); from.set(n, cur); if (!open.includes(n)) open.push(n); }
      }
      if (g.size > 3500) break;
    }
    return null;
  };
  for (const st of settlements) {
    if (st.parent < 0) continue;
    const path = findPath(st.hex, settlements[st.parent].hex);
    if (path) { path.forEach((p) => (hexes[p].road = true)); roads.push({ path, long: st.tier === 'fort' }); }
  }
  const rank = { capital: 3, city: 2, town: 1 };
  for (const st of settlements) {
    if (st.tier === 'village' || st.tier === 'capital' || st.tier === 'fort') continue;
    const target = settlements.filter((o) => o.tier !== 'village' && o.tier !== 'fort' && rank[o.tier] >= rank[st.tier] && o !== st && o.realm === st.realm)
      .sort((a, b) => hexDistance(st.hex, a.hex) - hexDistance(st.hex, b.hex))[0];
    if (!target || hexDistance(st.hex, target.hex) > 22) continue;
    const path = findPath(st.hex, target.hex);
    if (path) { path.forEach((p) => (hexes[p].road = true)); roads.push({ path, long: true }); }
  }

  return { seed, name: worldName(rng), hexes, rivers, settlements, realms, roads };
}
