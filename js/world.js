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

export const TIER_LABEL = { capital: 'Capital', city: 'City', town: 'Town', village: 'Village' };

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

  // Settlements
  const SCORE = { plains: 3, grass: 3.2, beach: 2, forest: 1.4, hills: 1.5, desert: 0.5, swamp: 0.4, tundra: 0.4 };
  const cands = hexes.filter((hx) => !hx.water && SCORE[hx.biome])
    .map((hx) => ({ hx, s: SCORE[hx.biome] + (hx.coastal ? 2 : 0) + (hx.river ? 2.5 : 0) + rng.next() * 2 }))
    .sort((a, b) => b.s - a.s);
  const tiers = [['capital', rng.int(2, 3), 9], ['city', rng.int(4, 6), 6], ['town', rng.int(10, 14), 4], ['village', rng.int(22, 30), 3]];
  const settlements = [];
  for (const [tier, count, minD] of tiers) {
    let placed = 0;
    for (const c of cands) {
      if (placed >= count) break;
      if (c.hx.settlement >= 0) continue;
      if (settlements.some((s) => hexDistance(s.hex, c.hx.i) < minD)) continue;
      const id = settlements.length;
      const pop = { capital: [25000, 70000], city: [7000, 20000], town: [1200, 5000], village: [80, 700] }[tier];
      const s = {
        id, tier, hex: c.hx.i, name: placeName(rng),
        pop: Math.round(rng.int(pop[0], pop[1]) / 10) * 10,
        coastal: !!c.hx.coastal, river: !!c.hx.river, biome: c.hx.biome,
        seed: `${seed}:s${id}`,
      };
      c.hx.settlement = id;
      settlements.push(s);
      placed++;
    }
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

  // Roads: link each settlement to its nearest neighbours with A*.
  const roads = [];
  const linked = new Set();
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
      if (g.size > 2500) break;
    }
    return null;
  };
  for (const s of settlements) {
    const others = settlements.filter((o) => o !== s)
      .map((o) => ({ o, d: hexDistance(s.hex, o.hex) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, s.tier === 'village' ? 1 : 2);
    for (const { o, d } of others) {
      const key = [s.id, o.id].sort().join('-');
      if (linked.has(key) || d > 18) continue;
      linked.add(key);
      const path = findPath(s.hex, o.hex);
      if (path) { path.forEach((p) => (hexes[p].road = true)); roads.push(path); }
    }
  }

  return { seed, name: worldName(rng), hexes, rivers, settlements, realms, roads };
}
