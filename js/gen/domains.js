// Whose land is whose, decided on the land and not on the hexes.
//
// The hexes are a grid laid over a finished world to help a reader find his way. A
// realm's border, a province's bounds and the edge of what a realm holds are therefore
// worked out here on the land's own fine raster (gen/terrain.js: cells of CS map units,
// about ten to a hex's width): a realm spreads from its capital over the ground itself,
// slowed by rough country and checked at rivers, so its border runs along a river or
// a ridge and never along the side of a hex. Each hex then only reads off what lies at
// its middle (readInto), for the stages and the pages that still ask a hex.
import { cellBiome, CS } from './terrain.js';
import { BIOMES } from './land.js';
import { HEX } from './hexgrid.js';

// One hex's step, in map units: what a cost of 1 was when realms spread hex by hex.
const STEP = HEX * Math.sqrt(3);
// What crossing a river costs, in hex steps, spread over the cells of its bed.
const RIVER = 0.75;

// The land as ground to spread over: for each cell, whether it is land, and what it costs
// to cross one map unit of it (in hex steps).
export function makeGround(terrain) {
  const { W, H } = terrain, N = W * H, cost = new Float32Array(N), ford = new Float32Array(N);
  for (let k = 0; k < N; k++) {
    if (terrain.water[k]) { cost[k] = Infinity; continue; }
    const b = BIOMES[cellBiome(terrain.elev[k], terrain.rain[k], terrain.temp[k])];
    cost[k] = ((b && b.move) || 1) / STEP;
    if (terrain.flow[k] > terrain.riverThr * 2) ford[k] = RIVER;
  }
  return { W, H, CS, N, cost, ford };
}
export const cellAt = (G, x, y) => Math.max(0, Math.min(G.H - 1, Math.floor(y / G.CS))) * G.W + Math.max(0, Math.min(G.W - 1, Math.floor(x / G.CS)));

// The nearest land cell to a point (a town stands on land, though its hex's middle may not).
export function landCell(G, x, y) {
  const k0 = cellAt(G, x, y);
  if (Number.isFinite(G.cost[k0])) return k0;
  const cx = k0 % G.W, cy = (k0 / G.W) | 0;
  for (let r = 1; r < 12; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
    const x1 = cx + dx, y1 = cy + dy;
    if (x1 < 0 || y1 < 0 || x1 >= G.W || y1 >= G.H) continue;
    if (Number.isFinite(G.cost[y1 * G.W + x1])) return y1 * G.W + x1;
  }
  return k0;
}

// Spreading over the ground from several places at once, each cell going to whichever
// reaches it most cheaply. seeds: [cell, who, head start]; limit(cell, who): how far `who`
// may go to take that cell (0: not at all); flat: every step costs its length only.
export function spread(G, seeds, limit, out, flat = false) {
  const { W, H, N } = G, best = new Float64Array(N).fill(Infinity);
  const hc = [], hi = [], hk = [];
  const push = (c, i, k) => {
    let j = hc.length; hc.push(c); hi.push(i); hk.push(k);
    while (j > 0) { const p = (j - 1) >> 1; if (hc[p] <= c) break; hc[j] = hc[p]; hi[j] = hi[p]; hk[j] = hk[p]; j = p; }
    hc[j] = c; hi[j] = i; hk[j] = k;
  };
  const pop = () => {
    const c = hc[0], i = hi[0], k = hk[0], lc = hc.pop(), li = hi.pop(), lk = hk.pop(), n = hc.length;
    if (n) {
      let j = 0;
      for (;;) { let m = 2 * j + 1; if (m >= n) break; if (m + 1 < n && hc[m + 1] < hc[m]) m++; if (hc[m] >= lc) break; hc[j] = hc[m]; hi[j] = hi[m]; hk[j] = hk[m]; j = m; }
      hc[j] = lc; hi[j] = li; hk[j] = lk;
    }
    return [c, i, k];
  };
  for (const [i, k, head = 0] of seeds) if (head < best[i]) { best[i] = head; out[i] = k; push(head, i, k); }
  const D = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];
  while (hc.length) {
    const [c, i, k] = pop();
    if (c > best[i]) continue;
    const x = i % W, y = (i / W) | 0;
    for (const [dx, dy, len] of D) {
      const x1 = x + dx, y1 = y + dy;
      if (x1 < 0 || y1 < 0 || x1 >= W || y1 >= H) continue;
      const n = y1 * W + x1;
      if (!Number.isFinite(G.cost[n])) continue;
      const nc = c + (flat ? len * G.CS / STEP : len * G.CS * (G.cost[n] + G.cost[i]) / 2 + G.ford[n]);
      if (nc < best[n] && nc < limit(n, k)) { best[n] = nc; out[n] = k; push(nc, n, k); }
    }
  }
  return best;
}

// What each hex reads off the land: whatever lies at its middle, or, where its middle is
// water and the hex is not, what most of its land has.
export function readInto(G, hexes, raster, field) {
  const r = Math.round(HEX * 0.8 / G.CS);
  for (const hx of hexes) {
    if (hx.water) { hx[field] = -1; continue; }
    const k = cellAt(G, hx.x, hx.y);
    if (Number.isFinite(G.cost[k])) { hx[field] = raster[k]; continue; }
    const tally = new Map(), cx = k % G.W, cy = (k / G.W) | 0;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const x1 = cx + dx, y1 = cy + dy;
      if (x1 < 0 || y1 < 0 || x1 >= G.W || y1 >= G.H || dx * dx + dy * dy > r * r) continue;
      const n = y1 * G.W + x1;
      if (Number.isFinite(G.cost[n])) tally.set(raster[n], (tally.get(raster[n]) || 0) + 1);
    }
    let best = -1, bn = 0;
    for (const [v, n] of tally) if (n > bn) { bn = n; best = v; }
    hx[field] = best;
  }
}

// ---- What is known of the land ----------------------------------------------------------
// Maps are made by people who travel: knowledge is strongest round the great towns and
// along the roads, and fades with the going into rumour and then blank parchment. Worked
// out over the land (and the water) itself, so that the edge of the known world is a
// line on the ground: reach[tier] = [how many hex steps a place's knowledge goes, how sure it is].
export function knowOn(world, reach, stepOver) {
  const T = world.terrain, G = world.ground, { W, H, N } = G;
  // How far each cell of water lies from land, in cells (near shore, off shore, the deep).
  const off = new Uint8Array(N).fill(255), q = [];
  for (let k = 0; k < N; k++) if (!T.water[k]) { off[k] = 0; q.push(k); }
  for (let h = 0; h < q.length; h++) {
    const k = q[h], d = off[k];
    if (d >= 30) continue;
    const x = k % W, y = (k / W) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x1 = x + dx, y1 = y + dy; if (x1 < 0 || y1 < 0 || x1 >= W || y1 >= H) continue; const n = y1 * W + x1; if (off[n] === 255) { off[n] = d + 1; q.push(n); } }
  }
  // Where the roads run (as far as they are known at this stage: from place to place).
  const way = new Uint8Array(N);
  const mark = (ax, ay, bx, by, v) => { const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / (G.CS * 0.7))); for (let j = 0; j <= n; j++) { const k = cellAt(G, ax + (bx - ax) * j / n, ay + (by - ay) * j / n); if (way[k] < v) way[k] = v; } };
  for (const r of world.roads || []) for (let j = 1; j < (r.path || []).length; j++) { const a = world.hexes[r.path[j - 1]], b = world.hexes[r.path[j]]; mark(a.x, a.y, b.x, b.y, 2); }
  for (const [a, b] of world.oldWays || []) mark(a.x, a.y, b.x, b.y, 1);
  const cost = new Float32Array(N);
  for (let k = 0; k < N; k++) {
    let c;
    if (T.water[k]) c = T.lake[k] || off[k] <= 6 ? stepOver.shore : off[k] <= 18 ? stepOver.sea : stepOver.deep;
    else if (way[k] === 2) c = stepOver.road;
    else if (way[k] === 1) c = stepOver.oldRoad;
    else c = G.cost[k] * STEP * (G.ford[k] ? stepOver.river : 1);
    cost[k] = c / STEP;
  }
  const K = { W, H, N, CS: G.CS, cost, ford: new Float32Array(N) }, know = new Float32Array(N), scrap = new Int8Array(N);
  const tiers = new Map();
  for (const s of world.settlements) { if (!tiers.has(s.tier)) tiers.set(s.tier, []); tiers.get(s.tier).push([landCell(G, s.x ?? world.hexes[s.hex].x, s.y ?? world.hexes[s.hex].y), 0]); }
  for (const [tier, seeds] of tiers) {
    const [R, strength] = reach[tier] || reach.village;
    const best = spread(K, seeds, () => R, scrap);
    for (let k = 0; k < N; k++) if (best[k] < R) { const v = strength * (1 - best[k] / R); if (v > know[k]) know[k] = v; }
  }
  return know;
}
