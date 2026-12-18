// Readings of the land round a point or over a country, for the stages that tell of
// places (their style, their tales, their calendar, the chronicle). Each asks the land
// itself (its grid of spots, its rasters of realms and peoples) and never a hex.
import { HEX } from './hexgrid.js';
import { landGrid } from './habitability.js';
import { TABLES } from './tables.js';
import { cellBiome, CS } from './terrain.js';
import { makeTarns } from './tarns.js';

const STEP = HEX * Math.sqrt(3);

// The land within so many hex steps of a point, as the crow flies: how much of it is each
// kind of country (share(kinds), of the land), how much is good ground, and what it feeds.
export function landRound(world, at, steps) {
  const G = landGrid(world), R = Math.max(1, Math.ceil((steps * STEP) / G.SPOT)), i0 = Math.floor(at[0] / G.SPOT), j0 = Math.floor(at[1] / G.SPOT), seen = {};
  let all = 0, land = 0, good = 0, food = 0;
  for (let dj = -R; dj <= R; dj++) for (let di = -R; di <= R; di++) {
    const i = i0 + di, j = j0 + dj;
    if (i < 0 || j < 0 || i >= G.w || j >= G.h || di * di + dj * dj > R * R) continue;
    const q = j * G.w + i;
    all++;
    if (!G.kind[q]) continue;
    land++; good += G.fert[q] / 4; food += G.food[q];
    const b = G.biomes[G.bio[q] - 1];
    seen[b] = (seen[b] || 0) + 1;
  }
  return { all, land, fertile: land ? good / land : 0, food: land ? food / land : 0, share: (...kinds) => (land ? kinds.reduce((a, b) => a + (seen[b] || 0), 0) / land : 0), ofAll: (...kinds) => (all ? kinds.reduce((a, b) => a + (seen[b] || 0), 0) / all : 0) };
}
const cellOf = (D, x, y) => Math.max(0, Math.min(D.H - 1, Math.floor(y / D.CS))) * D.W + Math.max(0, Math.min(D.W - 1, Math.floor(x / D.CS)));
// Whose ground lies round a point: the realm of the land a hex step from it on eight sides
// (-1 where nobody holds it; water is left out).
export function realmsRound(world, at, steps = 1) {
  const D = world.domains, out = [];
  if (!D) return out;
  for (let k = 0; k < 8; k++) {
    const x = at[0] + Math.cos(k * Math.PI / 4) * STEP * steps, y = at[1] + Math.sin(k * Math.PI / 4) * STEP * steps;
    if (x < 0 || y < 0 || x >= D.W * D.CS || y >= D.H * D.CS) continue;
    const c = cellOf(D, x, y);
    if (D.land[c]) out.push(D.realm[c]);
  }
  return out;
}
// A people's own country, as some points of it spread over the whole: the ground of the
// provinces (or realms) that are that people's. With none, where its places stand.
export function ownGround(world, ck, most = 40) {
  const D = world.domains, G = landGrid(world), pts = [];
  if (D && D.sphereProvince) for (let q = 0; q < G.n; q++) {
    if (!G.kind[q]) continue;
    const x = ((q % G.w) + 0.5) * G.SPOT, y = (((q / G.w) | 0) + 0.5) * G.SPOT, c = cellOf(D, x, y), p = D.sphereProvince[c], r = D.sphere[c];
    if ((p >= 0 ? world.provinces[p].culture : r >= 0 ? world.realms[r].culture : null) === ck) pts.push([x, y]);
  }
  const list = pts.length ? pts : (world.settlements || []).filter((s) => s.culture === ck && s.at).map((s) => s.at);
  const step = Math.max(1, Math.floor(list.length / most));
  return list.filter((p, k) => k % step === 0);
}
// Where the countries of two realms meet: for each pair, the spots of one that have the
// other's ground beside them.
export function borderPoints(world) {
  const D = world.domains, G = landGrid(world), out = new Map();
  if (!D || !D.sphere) return out;
  const realm = new Int16Array(G.n).fill(-1);
  for (let q = 0; q < G.n; q++) if (G.kind[q]) realm[q] = D.sphere[cellOf(D, ((q % G.w) + 0.5) * G.SPOT, (((q / G.w) | 0) + 0.5) * G.SPOT)];
  for (let q = 0; q < G.n; q++) {
    if (realm[q] < 0) continue;
    const i = q % G.w, j = (q / G.w) | 0;
    for (const [di, dj] of [[1, 0], [0, 1], [1, 1], [-1, 1]]) {
      const i1 = i + di, j1 = j + dj;
      if (i1 < 0 || j1 < 0 || i1 >= G.w || j1 >= G.h) continue;
      const o = realm[j1 * G.w + i1];
      if (o < 0 || o === realm[q]) continue;
      const a = Math.min(realm[q], o), b = Math.max(realm[q], o), key = `${a}:${b}`;
      if (!out.has(key)) out.set(key, { a, b, points: [] });
      out.get(key).points.push([(i + 0.5) * G.SPOT, (j + 0.5) * G.SPOT]);
    }
  }
  return out;
}
export const stepsBetween = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) / STEP;

// ---- What the ground at a point is like, and whose it is.
const MILES = 12 / (HEX * Math.sqrt(3)); // miles per map unit
// (Asked of the land alone. An older call passed a hex third: it is no longer looked at.)
export function groundAt(world, at, a3, a4) {
  const tier = typeof a3 === 'string' ? a3 : a4 || 'village';
  const T = world.terrain, P = TABLES.setting.founding;
  const cx0 = Math.max(0, Math.min(T.W - 1, Math.floor(at[0] / CS))), cy0 = Math.max(0, Math.min(T.H - 1, Math.floor(at[1] / CS)));
  const far = P.places.ground.water[tier] ?? 1.5, r = Math.ceil(far / (CS * MILES)) + 1;
  let coastal = false, lake = false, river = false, k = cy0 * T.W + cx0, bd = Infinity;
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    const x = cx0 + dx, y = cy0 + dy;
    if (x < 0 || y < 0 || x >= T.W || y >= T.H) continue;
    const c = y * T.W + x;
    // (The spot itself may fall in a cell counted as water: its ground is the nearest land's.)
    if (T.water[cy0 * T.W + cx0] && !T.water[c]) { const d = dx * dx + dy * dy; if (d < bd) { bd = d; k = c; } }
    // (To the near edge of that cell of the land's raster.)
    const ex = Math.max(Math.abs((x + 0.5) * CS - at[0]) - CS / 2, 0), ey = Math.max(Math.abs((y + 0.5) * CS - at[1]) - CS / 2, 0);
    if (Math.hypot(ex, ey) * MILES > far) continue;
    if (T.water[c]) { if (T.lake[c]) { if (!(T.salt && T.salt[c] === 1)) lake = true; } else coastal = true; } else if (T.flow[c] > T.riverThr * 2) river = true;
  }
  // A tarn big enough to build beside, and a spring, are points of the land.
  let tarn = false;
  if (!lake) for (const t of makeTarns(T, world.seed).list) if (t.r >= 0.24 && Math.hypot(t.x - at[0], t.y - at[1]) * MILES <= far) { lake = true; tarn = true; break; }
  landGrid(world);
  let spring = false;
  for (const [x, y] of world.springs || []) if (Math.hypot(x - at[0], y - at[1]) * MILES <= P.springs.reach) { spring = true; break; }
  const biome = cellBiome(T.elev[k], T.rain[k], T.temp[k]), m = T.rain[k], water = coastal || river || lake || spring;
  return { x: at[0], y: at[1], biome, h: T.elev[k], m, t: T.temp[k], coastal, river, lakeside: lake, tarn, spring, hasWater: water, cistern: !water && biome !== 'desert' && m >= P.springs.cistern };
}
// The realm and the province a point of the land is in (-1: nobody's), once there are any.
export function domainAt(world, at) {
  const D = world.domains;
  if (!D) return { realm: -1, province: -1 };
  let k = cellOf(D, at[0], at[1]);
  // (A spot at the water's edge may fall in a cell counted as water: its ground is the nearest land's.)
  if (D.land && !D.land[k]) {
    const cx = k % D.W, cy = (k / D.W) | 0;
    find: for (let r = 1; r < 12; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const x = cx + dx, y = cy + dy;
      if (x >= 0 && y >= 0 && x < D.W && y < D.H && D.land[y * D.W + x]) { k = y * D.W + x; break find; }
    }
  }
  return { realm: D.realm ? D.realm[k] : -1, province: D.province ? D.province[k] : -1, sphere: D.sphere ? D.sphere[k] : -1, sphereProvince: D.sphereProvince ? D.sphereProvince[k] : -1 };
}

// ---- The blend of peoples at a point (the raster is made in gen/culture.js, blendCultures).
export function peoplesAt(world, x, y) {
  const P = world.domains && world.domains.peoples;
  if (!P) return { mix: [], old: null };
  const i0 = Math.max(0, Math.min(P.W - 1, Math.floor(x / P.CS))), j0 = Math.max(0, Math.min(P.H - 1, Math.floor(y / P.CS))), n = P.W * P.H;
  // (The cell the spot is in, or the nearest one that has land in it.)
  let q = -1;
  search: for (let r = 0; r < 6; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
    if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
    const i = i0 + di, j = j0 + dj;
    if (i < 0 || j < 0 || i >= P.W || j >= P.H || !P.has[j * P.W + i]) continue;
    q = j * P.W + i; break search;
  }
  if (q < 0) return { mix: [], old: null };
  const mix = [];
  P.keys.forEach((c, k) => { const v = P.share[k * n + q]; if (v) mix.push([c, v / 255]); });
  const tot = mix.reduce((a, [, w]) => a + w, 0) || 1;
  for (const m of mix) m[1] /= tot;
  mix.sort((a, b) => b[1] - a[1]);
  const e = P.old[q];
  return { mix, old: e >= 0 ? { culture: world.empires[e].culture, w: P.oldW[q] / 255, empire: e } : null };
}
