// Physical terrain on a fine raster, built the way real landscapes form:
//   1. Raise a continent and its mountain belts (uplift).
//   2. Blow rain in off the ocean; mountains wring it out (rain shadows).
//   3. Erode with the stream power law (Cordonnier et al. 2016): rivers carve valleys
//      down to a base level far below the future sea. Cold coasts get glacial carving.
//   4. Only then fill the oceans: valleys below sea level drown into fjords and rias,
//      big rivers keep cutting across the shelf as submarine canyons.
//   5. Deposit sediment: deltas at big river mouths, sandbars and barrier islands
//      along gentle shelves.
// Flow routing uses priority-flood, which also fills closed basins into lakes.
import { makeNoise } from './noise.js';

export const CS = 2; // raster cell size in map units (a hex is 12 units in radius)

// Many distances below were tuned in cells at CS = 6; KS rescales them for other CS.
const KS = 6 / CS;
// The rain and hillslope steps below were tuned per cell at CS = 4; F4 keeps them the same per mile.
const F4 = CS / 4;
const NB = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const ND = [1, 1, 1, 1, Math.SQRT2, Math.SQRT2, Math.SQRT2, Math.SQRT2];

function makeHeap(n) {
  const idx = new Int32Array(n), pri = new Float64Array(n);
  let size = 0;
  return {
    get size() { return size; },
    clear() { size = 0; },
    push(i, p) {
      let k = size++;
      while (k > 0) {
        const parent = (k - 1) >> 1;
        if (pri[parent] <= p) break;
        idx[k] = idx[parent]; pri[k] = pri[parent]; k = parent;
      }
      idx[k] = i; pri[k] = p;
    },
    pop() {
      const top = idx[0];
      const li = idx[--size], lp = pri[size];
      let k = 0;
      for (;;) {
        let c = 2 * k + 1;
        if (c >= size) break;
        if (c + 1 < size && pri[c + 1] < pri[c]) c++;
        if (pri[c] >= lp) break;
        idx[k] = idx[c]; pri[k] = pri[c]; k = c;
      }
      idx[k] = li; pri[k] = lp;
      return top;
    },
  };
}

// Priority-flood from the map border: fills sinks (h is modified), gives each cell a
// receiver downstream and an order from outlet to source.
function priorityFlood(h, W, H, rec, order, seen, heap, eps = 1e-5) {
  seen.fill(0); heap.clear();
  for (let x = 0; x < W; x++) for (const y of [0, H - 1]) { const i = y * W + x; if (!seen[i]) { seen[i] = 1; rec[i] = i; heap.push(i, h[i]); } }
  for (let y = 1; y < H - 1; y++) for (const x of [0, W - 1]) { const i = y * W + x; if (!seen[i]) { seen[i] = 1; rec[i] = i; heap.push(i, h[i]); } }
  let k = 0;
  while (heap.size) {
    const c = heap.pop();
    order[k++] = c;
    const cx = c % W, cy = (c / W) | 0;
    for (let d = 0; d < 8; d++) {
      const x = cx + NB[d][0], y = cy + NB[d][1];
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const n = y * W + x;
      if (seen[n]) continue;
      seen[n] = 1;
      if (h[n] <= h[c]) h[n] = h[c] + eps;
      rec[n] = c;
      heap.push(n, h[n]);
    }
  }
}

function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

export function generateTerrain(rng, mapW, mapH, onProgress = () => {}) {
  const W = Math.ceil(mapW / CS), H = Math.ceil(mapH / CS), N = W * H;
  const nShape = makeNoise(rng), nDetail = makeNoise(rng), nRidge = makeNoise(rng), nRain = makeNoise(rng), nMisc = makeNoise(rng);

  // ---- 1. Continent mask and uplift
  const blobs = [{ x: rng.range(0.42, 0.58), y: rng.range(0.42, 0.58), r: rng.range(0.34, 0.4) }];
  for (let k = rng.int(3, 5); k > 0; k--) {
    const a = rng.range(0, Math.PI * 2), d = rng.range(0.12, 0.26);
    blobs.push({ x: 0.5 + Math.cos(a) * d * 1.2, y: 0.5 + Math.sin(a) * d, r: rng.range(0.16, 0.28) });
  }
  const mask = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const x = (i % W) / W, y = ((i / W) | 0) / H;
    // Domain warp gives ragged, believable outlines.
    const wx = x + (nShape.fbm(x * 4, y * 4, 6) - 0.5) * 0.3, wy = y + (nShape.fbm(x * 4 + 9, y * 4 + 9, 6) - 0.5) * 0.3;
    let m = 0;
    for (const b of blobs) m = Math.max(m, 1 - Math.hypot((wx - b.x) / 1.35, wy - b.y) / b.r);
    const edge = Math.min(x, 1 - x, y, 1 - y);
    mask[i] = Math.max(0, Math.min(1, m * 1.6 + 0.35 + (nDetail.fbm(x * 12, y * 12, 6) - 0.5) * 0.7)) * Math.min(1, edge * 9);
  }

  // Mountain belts: a few winding ranges inland, plus a range hugging the cold north coast.
  const ranges = [];
  for (let k = rng.int(2, 4); k > 0; k--) {
    let x = rng.range(0.25, 0.75) * W, y = rng.range(0.3, 0.75) * H, a = rng.range(0, Math.PI * 2);
    const pts = [[x, y]];
    const len = rng.int(14, 26);
    for (let s = 0; s < len; s++) {
      a += rng.range(-0.35, 0.35);
      x += Math.cos(a) * W * 0.022; y += Math.sin(a) * W * 0.022;
      pts.push([x, y]);
    }
    ranges.push({ pts, h: rng.range(0.55, 0.95), w: rng.range(5, 9) * KS });
  }
  const north = [];
  for (let x = 0; x < W; x += 4) {
    let y = 0;
    while (y < H && mask[y * W + x] < 0.5) y++;
    if (y < H * 0.6) north.push([x, y + rng.range(11, 16) * KS]);
  }
  if (north.length > 4) ranges.push({ pts: north, h: rng.range(0.6, 0.85), w: 7 * KS, coastal: true });

  const h = new Float64Array(N), U = new Float32Array(N), temp = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const cx = i % W, cy = (i / W) | 0;
    let mtn = 0;
    for (const r of ranges) {
      let d = Infinity;
      for (let s = 1; s < r.pts.length; s++) d = Math.min(d, segDist(cx, cy, r.pts[s - 1][0], r.pts[s - 1][1], r.pts[s][0], r.pts[s][1]));
      mtn = Math.max(mtn, r.h * Math.exp(-(d * d) / (2 * r.w * r.w)));
    }
    const ridge = 1 - Math.abs(2 * nRidge.fbm(cx / (18 * KS), cy / (18 * KS), 5) - 1);
    const land = mask[i];
    mtn *= 0.55 + 0.45 * ridge;
    mtn *= Math.min(1, land * 2);
    h[i] = (land - 0.5) * 0.5 + mtn * 0.8 + (nDetail.fbm(cx / (12 * KS), cy / (12 * KS), 6) - 0.5) * 0.35;
    U[i] = (land > 0.45 ? 0.002 + land * 0.003 : 0) + mtn * 0.016;
    // Temperature: cold north, warm south, colder with height.
    temp[i] = 0.22 + 0.85 * (cy / H) - Math.max(0, h[i]) * 0.45 + (nMisc.fbm(cx / (40 * KS), cy / (40 * KS)) - 0.5) * 0.15;
  }

  onProgress(0.08, 'Bringing rain off the ocean');
  // ---- 2. Rain: wind off the ocean, rain shadows behind mountains.
  const rain = new Float32Array(N);
  const fromWest = rng.chance(0.65);
  for (let y = 0; y < H; y++) {
    let q = 1, prev = -1;
    for (let s = 0; s < W; s++) {
      const x = fromWest ? s : W - 1 - s, i = y * W + x;
      if (mask[i] < 0.45) { q = Math.min(1, q + 0.06 * F4); rain[i] = q * 0.06; prev = h[i]; continue; }
      const rise = prev < 0 ? 0 : Math.max(0, h[i] - prev);
      let r = q * (0.03 * F4 + rise * 7);
      r = Math.min(r, q * 0.4 * F4);
      rain[i] = r;
      q = Math.max(0.22, q - r * 0.4 + 0.008 * F4);
      prev = h[i];
    }
  }
  // Smooth and add weather noise.
  const tmp = new Float32Array(N);
  for (let pass = 0; pass < Math.round(4 * KS * KS); pass++) {
    for (let i = 0; i < N; i++) {
      const x = i % W, y = (i / W) | 0;
      let s = 0, c = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
        s += rain[yy * W + xx]; c++;
      }
      tmp[i] = s / c;
    }
    rain.set(tmp);
  }
  const landRain = [];
  for (let i = 0; i < N; i++) { rain[i] *= 0.75 + 0.5 * nRain.fbm((i % W) / (30 * KS), ((i / W) | 0) / (30 * KS)); if (mask[i] > 0.5) landRain.push(rain[i]); }
  landRain.sort((a, b) => a - b);
  const r90 = landRain[Math.floor(landRain.length * 0.9)] || 1;
  for (let i = 0; i < N; i++) rain[i] = Math.min(1, (rain[i] / r90) * 0.9);

  // ---- 3. Erosion: uplift vs stream power, plus a little hillslope diffusion.
  const rec = new Int32Array(N), order = new Int32Array(N), seen = new Uint8Array(N), A = new Float64Array(N);
  const heap = makeHeap(N);
  for (let x = 0; x < W; x++) { h[x] = -0.6; h[(H - 1) * W + x] = -0.6; }
  for (let y = 0; y < H; y++) { h[y * W] = -0.6; h[y * W + W - 1] = -0.6; }
  const K = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const glacial = Math.max(0, Math.min(1, (0.45 - temp[i]) * 4));
    K[i] = 0.004 * (1 + glacial * 5);
  }
  const ITER = 60, dt = 1, m = 0.5;
  const hn = new Float64Array(N);
  for (let it = 0; it < ITER; it++) {
    onProgress(0.15 + 0.75 * (it / ITER), `Eroding the land (${it + 1} of ${ITER})`);
    priorityFlood(h, W, H, rec, order, seen, heap);
    for (let i = 0; i < N; i++) A[i] = 0.2 + rain[i];
    for (let k = N - 1; k >= 0; k--) { const i = order[k], r = rec[i]; if (r !== i) A[r] += A[i]; }
    for (let k = 0; k < N; k++) {
      const i = order[k], r = rec[i];
      if (r === i) continue;
      const dx = Math.abs((i % W) - (r % W)), dy = Math.abs(((i / W) | 0) - ((r / W) | 0));
      const d = dx && dy ? Math.SQRT2 : 1;
      const F = (K[i] * dt * Math.pow(A[i], m)) / d;
      h[i] = (h[i] + dt * U[i] + F * h[r]) / (1 + F);
    }
    // Hillslope diffusion
    hn.set(h);
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      hn[i] = h[i] + (0.03 / (F4 * F4)) * (h[i - 1] + h[i + 1] + h[i - W] + h[i + W] - 4 * h[i]);
    }
    h.set(hn);
  }

  // Final routing on a copy so we can see where basins were filled (lakes).
  const filled = Float64Array.from(h);
  priorityFlood(filled, W, H, rec, order, seen, heap, 1e-6);
  for (let i = 0; i < N; i++) A[i] = 0.2 + rain[i];
  for (let k = N - 1; k >= 0; k--) { const i = order[k], r = rec[i]; if (r !== i) A[r] += A[i]; }

  onProgress(0.92, 'Filling the oceans');
  // ---- 4. Fill the oceans.
  let landCells = 0;
  for (let i = 0; i < N; i++) if (mask[i] > 0.5) landCells++;
  const sorted = Float64Array.from(h).sort();
  const sea = sorted[Math.floor(N - landCells * 0.92)];
  const water = new Uint8Array(N), lake = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    if (h[i] <= sea) water[i] = 1;
    else if (filled[i] - h[i] > 0.004) { water[i] = 1; lake[i] = 1; }
  }
  // Basins below sea level that do not touch the ocean are dry hollows, not sea.
  // (Keep it simple: anything below sea connected to the border is ocean.)
  const ocean = new Uint8Array(N);
  const stack = [];
  for (let i = 0; i < N; i++) { const x = i % W, y = (i / W) | 0; if ((x === 0 || y === 0 || x === W - 1 || y === H - 1) && h[i] <= sea) { ocean[i] = 1; stack.push(i); } }
  while (stack.length) {
    const c = stack.pop(), cx = c % W, cy = (c / W) | 0;
    for (let d = 0; d < 4; d++) {
      const x = cx + NB[d][0], y = cy + NB[d][1];
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const n = y * W + x;
      if (!ocean[n] && h[n] <= sea) { ocean[n] = 1; stack.push(n); }
    }
  }
  for (let i = 0; i < N; i++) if (water[i] && !lake[i] && !ocean[i]) { lake[i] = 1; }

  // Distance from land, for the shelf.
  const dist = new Float32Array(N).fill(1e9);
  const q = [];
  for (let i = 0; i < N; i++) if (!ocean[i]) { dist[i] = 0; q.push(i); }
  for (let qi = 0; qi < q.length; qi++) {
    const c = q[qi], cx = c % W, cy = (c / W) | 0;
    for (let d = 0; d < 4; d++) {
      const x = cx + NB[d][0], y = cy + NB[d][1];
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const n = y * W + x;
      if (dist[n] > dist[c] + 1) { dist[n] = dist[c] + 1; q.push(n); }
    }
  }
  const depth = 0.25; // nominal shelf-edge depth below sea, in height units
  for (let i = 0; i < N; i++) {
    if (!ocean[i]) continue;
    const x = i % W, y = (i / W) | 0;
    const shelf = (4 + 9 * nMisc.fbm(x / (35 * KS) + 7, y / (35 * KS) + 7)) * KS;
    const d = dist[i];
    if (d <= shelf) h[i] = Math.min(h[i], sea - 0.01 - 0.05 * (d / shelf));
    else h[i] = Math.min(h[i], sea - 0.06 - Math.min(depth * 3, ((d - shelf) * 0.05) / KS));
  }

  // Submarine canyons: the biggest rivers keep cutting across the shelf.
  const mouths = [];
  for (let i = 0; i < N; i++) if (!water[i] && ocean[rec[i]]) mouths.push(i);
  mouths.sort((a, b) => A[b] - A[a]);
  const canyonN = rng.int(1, 3);
  for (const mth of mouths.slice(0, canyonN * 3).filter(() => rng.chance(0.4)).slice(0, canyonN)) {
    let c = rec[mth];
    for (let s = 0; s < 45 * KS && ocean[c]; s++) {
      const carve = 0.08 * (1 - s / (60 * KS));
      h[c] -= carve;
      const cx = c % W, cy = (c / W) | 0;
      for (let d = 0; d < 4; d++) {
        const x = cx + NB[d][0], y = cy + NB[d][1];
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        const n = y * W + x;
        if (ocean[n]) h[n] -= carve * 0.4;
      }
      if (rec[c] === c) break;
      c = rec[c];
    }
  }

  // Fjords: on cold coasts, glaciers overdeepened the valleys before the sea came in.
  // Follow each cold river mouth upstream and drown its valley as a long narrow inlet.
  const donor = new Int32Array(N).fill(-1);
  for (let i = 0; i < N; i++) { const r = rec[i]; if (r !== i && (donor[r] < 0 || A[i] > A[donor[r]])) donor[r] = i; }
  const cold = mouths.filter((i) => temp[i] < 0.45).sort((a, b) => A[b] - A[a]);
  const fjordHeads = [];
  for (const mth of cold) {
    if (fjordHeads.length >= rng.int(5, 9)) break;
    const mx = mth % W, my = (mth / W) | 0;
    if (fjordHeads.some(([x, y]) => Math.hypot(x - mx, y - my) < 9 * KS)) continue;
    fjordHeads.push([mx, my]);
    let c = mth;
    const len = Math.round(rng.int(8, 18) * KS);
    for (let s = 0; s < len && c >= 0; s++) {
      h[c] = Math.min(h[c], sea - 0.04 * (1 - s / len) - 0.006);
      water[c] = 1; ocean[c] = 1;
      if (s < len * 0.6) {
        const cx = c % W, cy = (c / W) | 0;
        for (let d = 0; d < 4; d++) {
          const x = cx + NB[d][0], y = cy + NB[d][1];
          if (x < 0 || y < 0 || x >= W || y >= H) continue;
          const n = y * W + x;
          if (rng.chance(0.35)) { h[n] = Math.min(h[n], sea - 0.004); water[n] = 1; ocean[n] = 1; }
        }
      }
      c = donor[c];
    }
  }

  onProgress(0.97, 'Laying down deltas and sandbars');
  // ---- 5. Deposition: deltas and barrier islands.
  const deltaThr = A[mouths[Math.min(mouths.length - 1, 4)]] || Infinity;
  for (const mth of mouths) {
    if (A[mth] < deltaThr || h[mth] - sea > 0.03) continue;
    const mx = mth % W, my = (mth / W) | 0;
    const R = Math.min(8, 2 + Math.sqrt(A[mth] / (KS * KS)) / 18) * KS;
    for (let y = Math.max(0, my - Math.ceil(9 * KS)); y < Math.min(H, my + Math.ceil(10 * KS)); y++) for (let x = Math.max(0, mx - Math.ceil(9 * KS)); x < Math.min(W, mx + Math.ceil(10 * KS)); x++) {
      const i = y * W + x;
      if (!ocean[i]) continue;
      const d = Math.hypot(x - mx, y - my);
      if (d < R * (0.55 + 0.7 * nMisc.fbm(x / (5 * KS), y / (5 * KS))) && nDetail.noise(x / (2.2 * KS), y / (2.2 * KS)) > 0.32) {
        h[i] = sea + 0.002; water[i] = 0; ocean[i] = 0; mask[i] = 1;
      }
    }
  }
  for (let i = 0; i < N; i++) {
    if (!ocean[i] || dist[i] < 2 * KS || dist[i] > 3 * KS) continue;
    const x = i % W, y = (i / W) | 0;
    const shelf = (4 + 9 * nMisc.fbm(x / (35 * KS) + 7, y / (35 * KS) + 7)) * KS;
    if (shelf < 9 * KS) continue;
    // Only off low coasts.
    let low = true;
    const LR = Math.round(3 * KS);
    for (let dy = -LR; dy <= LR && low; dy++) for (let dx = -LR; dx <= LR; dx++) {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
      const n = yy * W + xx;
      if (!water[n] && h[n] - sea > 0.05) { low = false; break; }
    }
    if (low && nRidge.fbm(x / (14 * KS), y / (14 * KS), 3) > 0.5) { h[i] = sea + 0.0015; water[i] = 0; ocean[i] = 0; }
  }

  // ---- Outputs
  let hmax = sea, hmin = sea;
  for (let i = 0; i < N; i++) { if (h[i] > hmax) hmax = h[i]; if (h[i] < hmin) hmin = h[i]; }
  const elev = new Float32Array(N); // land 0..1, water -1..0
  for (let i = 0; i < N; i++) {
    if (water[i] && !lake[i]) elev[i] = -(sea - h[i]) / (sea - hmin);
    else elev[i] = Math.max(0, (h[i] - sea) / (hmax - sea));
  }
  let amax = 0;
  for (let i = 0; i < N; i++) if (!water[i]) amax = Math.max(amax, A[i]);
  const riverThr = amax * 0.018;
  const rivers = [];
  for (let i = 0; i < N; i++) {
    if (water[i] || A[i] < riverThr) continue;
    const r = rec[i];
    if (r === i) continue;
    rivers.push([(i % W + 0.5) * CS, (((i / W) | 0) + 0.5) * CS, (r % W + 0.5) * CS, (((r / W) | 0) + 0.5) * CS, A[i] / riverThr]);
  }
  return { W, H, N, CS, elev, rain, temp, flow: A, riverThr, water, lake, ocean, rivers, fromWest };
}

// Simple biome for a raster cell, used for map colors.
export function cellBiome(e, rain, t) {
  if (e > 0.85 || (e > 0.62 && t < 0.2)) return 'snow';
  if (e > 0.62) return 'mountain';
  if (t < 0.14) return 'tundra';
  if (e > 0.38) return t < 0.22 ? 'tundra' : 'hills';
  if (rain < 0.3 && t > 0.55) return 'desert';
  if (rain > 0.8 && e < 0.06) return 'swamp';
  if (rain > 0.55) return 'forest';
  if (rain > 0.38) return 'grass';
  return 'plains';
}
