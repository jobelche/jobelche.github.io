// Physical terrain on a fine raster, built the way real landscapes form:
//   1. Raise a continent and its mountain belts (uplift).
//   2. Blow rain in off the ocean; mountains wring it out (rain shadows).
//   3. Erode with the stream power law (Cordonnier et al. 2016): rivers carve valleys
//      down to a base level far below the future sea. Cold coasts get glacial carving.
//   4. Only then fill the oceans: valleys below sea level drown into fjords and rias,
//      big rivers keep cutting across the shelf as submarine canyons.
//   5. Deposit sediment: deltas at big river mouths, sandbars and barrier islands
//      along gentle shelves.
//   6. Dam a few valleys, so there are lakes (erosion on its own leaves none).
// Flow routing uses priority-flood, which fills closed basins; water behind a dam finds
// its own level and its own shore.
import { makeNoise } from './noise.js';
import { makeRng } from './rng.js';
import { TABLES } from './tables.js';

export const CS = 2; // raster cell size in map units (a hex is 12 units in radius)

// Many distances below were tuned in cells at CS = 6; KS rescales them for other CS.
const KS = 6 / CS;
// The rain and hillslope steps below were tuned per cell at CS = 4; F4 keeps them the same per mile.
const F4 = CS / 4;
const NB = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const NBX = Int8Array.from(NB, (v) => v[0]), NBY = Int8Array.from(NB, (v) => v[1]);
const ND = [1, 1, 1, 1, Math.SQRT2, Math.SQRT2, Math.SQRT2, Math.SQRT2];

function makeHeap(n) {
  const idx = new Int32Array(n), pri = new Float64Array(n);
  let size = 0;
  return {
    idx, pri, // (the flood below works these directly: the same heap, without the calls)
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
function priorityFlood(h, W, H, rec, order, seen, heap, eps = 1e-5, sinks = null) {
  seen.fill(0); heap.clear();
  for (let x = 0; x < W; x++) for (const y of [0, H - 1]) { const i = y * W + x; if (!seen[i]) { seen[i] = 1; rec[i] = i; heap.push(i, h[i]); } }
  for (let y = 1; y < H - 1; y++) for (const x of [0, W - 1]) { const i = y * W + x; if (!seen[i]) { seen[i] = 1; rec[i] = i; heap.push(i, h[i]); } }
  // The bottom of a closed basin is an end for water too: what runs in never leaves.
  if (sinks) for (const i of sinks) if (!seen[i]) { seen[i] = 1; rec[i] = i; heap.push(i, h[i]); }
  // (This runs sixty times over every cell of the land, and was the longest single thing in
  // the making of a world; so the heap is worked here in place. It is the same heap, popped
  // and pushed in the same order: the land that comes of it is the same to the last bit.)
  const idx = heap.idx, pri = heap.pri;
  let size = heap.size, k = 0;
  while (size) {
    // pop
    const c = idx[0];
    {
      const li = idx[--size], lp = pri[size];
      let j = 0;
      for (;;) {
        let ch = 2 * j + 1;
        if (ch >= size) break;
        if (ch + 1 < size && pri[ch + 1] < pri[ch]) ch++;
        if (pri[ch] >= lp) break;
        idx[j] = idx[ch]; pri[j] = pri[ch]; j = ch;
      }
      idx[j] = li; pri[j] = lp;
    }
    order[k++] = c;
    const cx = c % W, cy = (c / W) | 0, hc = h[c];
    for (let d = 0; d < 8; d++) {
      const x = cx + NBX[d], y = cy + NBY[d];
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const n = y * W + x;
      if (seen[n]) continue;
      seen[n] = 1;
      let p = h[n];
      if (p <= hc) { p = hc + eps; h[n] = p; }
      rec[n] = c;
      // push
      let j = size++;
      while (j > 0) {
        const parent = (j - 1) >> 1;
        if (pri[parent] <= p) break;
        idx[j] = idx[parent]; pri[j] = pri[parent]; j = parent;
      }
      idx[j] = n; pri[j] = p;
    }
  }
  heap.clear();
}

export function generateTerrain(rng, mapW, mapH, onProgress = () => {}, seed = 'world') {
  const W = Math.ceil(mapW / CS), H = Math.ceil(mapH / CS), N = W * H;
  const nShape = makeNoise(rng), nDetail = makeNoise(rng), nRidge = makeNoise(rng), nRain = makeNoise(rng), nMisc = makeNoise(rng);

  // ---- 1. Continent mask and uplift
  const blobs = [{ x: rng.range(0.42, 0.58), y: rng.range(0.42, 0.58), r: rng.range(0.34, 0.4) }];
  for (let k = rng.int(3, 5); k > 0; k--) {
    const a = rng.range(0, Math.PI * 2), d = rng.range(0.12, 0.26);
    blobs.push({ x: 0.5 + Math.cos(a) * d * 1.2, y: 0.5 + Math.sin(a) * d, r: rng.range(0.16, 0.28) });
  }
  const mask = new Float32Array(N);
  // (These two passes over every cell are the longest quiet stretch of the whole build, so
  // each reports as it goes: a progress bar that stands still looks like a page that has hung.)
  const TICK = W * 12;
  for (let i = 0; i < N; i++) {
    if (i % TICK === 0) onProgress(0.04 * (i / N), 'Shaping the continent');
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
  let most = 0;
  for (const r of ranges) {
    const g = (r.segs = new Float64Array((r.pts.length - 1) * 5));
    for (let s = 1; s < r.pts.length; s++) {
      const ax = r.pts[s - 1][0], ay = r.pts[s - 1][1], dx = r.pts[s][0] - ax, dy = r.pts[s][1] - ay, o = (s - 1) * 5;
      g[o] = ax; g[o + 1] = ay; g[o + 2] = dx; g[o + 3] = dy; g[o + 4] = dx * dx + dy * dy || 1;
    }
    most = Math.max(most, r.pts.length);
  }
  const segX = new Float64Array(most), segY = new Float64Array(most), segQ = new Float64Array(most);
  for (let i = 0; i < N; i++) {
    if (i % TICK === 0) onProgress(0.04 + 0.04 * (i / N), 'Raising the mountains');
    const cx = i % W, cy = (i / W) | 0;
    let mtn = 0;
    // (Out at sea the mountains count for nothing, being multiplied by no land at all: not
    // worked out there. On land, the nearest stretch of each range is found by the squares
    // of the distances, and the distance itself taken only for the nearest: the same
    // numbers as measuring every stretch, a good deal sooner.)
    if (mask[i] > 0) for (const r of ranges) {
      const g = r.segs, ns = g.length / 5;
      let best = Infinity;
      for (let s = 0, o = 0; s < ns; s++, o += 5) {
        const ax = g[o], ay = g[o + 1], dx = g[o + 2], dy = g[o + 3];
        const t = Math.max(0, Math.min(1, ((cx - ax) * dx + (cy - ay) * dy) / g[o + 4]));
        const ex = cx - ax - t * dx, ey = cy - ay - t * dy, q = ex * ex + ey * ey;
        segX[s] = ex; segY[s] = ey; segQ[s] = q;
        if (q < best) best = q;
      }
      let d = Infinity;
      const near = best * (1 + 1e-9);
      for (let s = 0; s < ns; s++) if (segQ[s] <= near) d = Math.min(d, Math.hypot(segX[s], segY[s]));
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
      if (x > 0 && y > 0 && x < W - 1 && y < H - 1) { // (away from the edge: the same nine, added in the same order)
        const a = i - W, b = i + W;
        tmp[i] = (0 + rain[a - 1] + rain[a] + rain[a + 1] + rain[i - 1] + rain[i] + rain[i + 1] + rain[b - 1] + rain[b] + rain[b + 1]) / 9;
        continue;
      }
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
      const q = r - i, d = q === 1 || q === -1 || q === W || q === -W ? 1 : Math.SQRT2; // (straight or cornerwise to where its water goes)
      const F = (K[i] * dt * Math.sqrt(A[i])) / d; // (the square root: m is a half)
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

  // ---- 3b. Lakes. Erosion alone leaves none: every hollow is filled as it forms, so that
  // water can run to the sea. A real lake is held up by something its river has not yet
  // cut through: a moraine left by the ice, a landslide, a bar of hard rock. So a few
  // valleys get such a dam, and the water behind it finds its own level and its own
  // shore. Most are in cool, wet country, where the ice lay; dry country has few. Most
  // are ten to forty square miles.
  onProgress(0.9, 'Damming the lakes');
  const lr = makeRng(`${seed}:lakes`), sinks = [];
  {
    priorityFlood(h, W, H, rec, order, seen, heap);
    for (let i = 0; i < N; i++) A[i] = 0.2 + rain[i];
    for (let k = N - 1; k >= 0; k--) { const i = order[k], r = rec[i]; if (r !== i) A[r] += A[i]; }
    let land0 = 0;
    for (let i = 0; i < N; i++) if (mask[i] > 0.5) land0++;
    const sea0 = Float64Array.from(h).sort()[Math.floor(N - land0 * 0.92)];
    // Number the cells so that everything upstream of a cell is one run of numbers.
    const cnt = new Int32Array(N + 1);
    for (let i = 0; i < N; i++) if (rec[i] !== i) cnt[rec[i] + 1]++;
    for (let i = 0; i < N; i++) cnt[i + 1] += cnt[i];
    const at = cnt.slice(0, N), don = new Int32Array(N), tin = new Int32Array(N), tout = new Int32Array(N), stk = [];
    for (let i = 0; i < N; i++) if (rec[i] !== i) don[at[rec[i]]++] = i;
    let clock = 0;
    for (let root = 0; root < N; root++) {
      if (rec[root] !== root) continue;
      stk.push(root);
      while (stk.length) {
        const c = stk.pop();
        if (c < 0) { tout[~c] = clock; continue; }
        tin[c] = clock++;
        stk.push(~c);
        for (let q = cnt[c]; q < cnt[c + 1]; q++) stk.push(don[q]);
      }
    }
    const above = (u, v) => tin[u] >= tin[v] && tin[u] < tout[v]; // u drains through v
    // Where a lake might be: on a stream, clear of the coast; likelier where it is wet and cold.
    let amax = 0, landN = 0, wLand = 0;
    for (let i = 0; i < N; i++) if (h[i] > sea0) amax = Math.max(amax, A[i]);
    const cand = [], cum = [];
    let wsum = 0;
    for (let i = 0; i < N; i++) {
      if (h[i] <= sea0) continue;
      const cold = Math.max(0, Math.min(1, (0.45 - temp[i]) * 4)), wet = Math.max(0, Math.min(1, (rain[i] - 0.15) / 0.25)), w = wet * (0.25 + cold);
      landN++; wLand += w;
      if (A[i] < amax * 0.004 || h[i] < sea0 + 0.012 || w <= 0) continue;
      cand.push(i); wsum += w; cum.push(wsum);
    }
    const want = Math.round((landN / 200000) * (6 + 24 * (wLand / Math.max(1, landN))) * KS * KS / 9);
    // A dam of height D at cell s: the ground it would drown (everything upstream of s
    // lying below its crest), and the low ground beside s that the dam must also close.
    // No lake if the water would find another way out, or run off the map.
    const mark = new Int32Array(N), taken = new Uint8Array(N);
    let run = 0;
    const tryDam = (s, D) => {
      const c = h[s] + D, sx = s % W, sy = (s / W) | 0, q = [s], dam = [];
      mark[s] = ++run;
      let area = 0;
      for (let qi = 0; qi < q.length; qi++) {
        const u = q[qi], ux = u % W, uy = (u / W) | 0;
        if (taken[u] && u !== s) return null;
        if (u !== s && c - h[u] >= 0.004) area++;
        if (q.length > 7000) return null;
        for (let d = 0; d < 8; d++) {
          const x = ux + NB[d][0], y = uy + NB[d][1];
          if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) return null;
          const v = y * W + x;
          if (mark[v] === run || h[v] >= c) continue;
          mark[v] = run;
          if (above(v, s)) q.push(v);
          else if (Math.hypot(x - sx, y - sy) > 3) return null;
          else dam.push(v);
        }
      }
      return { c, area, cells: q, dam };
    };
    const pick = () => { // a spot, by weight
      const t = lr.next() * wsum;
      let lo = 0, hi = cum.length - 1;
      while (lo < hi) { const m2 = (lo + hi) >> 1; if (cum[m2] < t) lo = m2 + 1; else hi = m2; }
      return cand[lo];
    };
    const sills = [];
    const clear = (s, gap) => { const sx = s % W, sy = (s / W) | 0; return !taken[s] && !sills.some((o) => Math.hypot((o % W) - sx, ((o / W) | 0) - sy) < gap); };

    // The larger lakes (sixty to six hundred square miles) lie in a basin, not a valley:
    // ground the ice scoured out or the earth let sink. The land is lowered in a broad
    // uneven bowl, deep enough that the water it holds covers the area wanted; where it
    // spills is where its rim is lowest. Returns the bowl's lowest cell, or -1.
    const fillTo = new Float64Array(N);
    const basin = (s, target, high = false) => {
      const cx = s % W, cy = (s / W) | 0;
      const R = Math.sqrt(target / Math.PI) * 1.4, aspect = lr.range(1, 3), th = lr.range(0, Math.PI);
      const ra = R * Math.sqrt(aspect), rb = R / Math.sqrt(aspect), pad = Math.ceil(ra * 1.6) + 4;
      const x0 = cx - pad, y0 = cy - pad, x1 = cx + pad, y1 = cy + pad, ww = x1 - x0 + 1;
      if (x0 < 2 || y0 < 2 || x1 >= W - 2 || y1 >= H - 2) return -1;
      const sh = new Float32Array(ww * (y1 - y0 + 1));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        if (h[y * W + x] <= sea0 || taken[y * W + x]) return -1;
        const dx = x - cx, dy = y - cy, u = dx * Math.cos(th) + dy * Math.sin(th), v = -dx * Math.sin(th) + dy * Math.cos(th);
        // The bowl is lobed and ragged, not round: its reach varies with direction and place.
        const rho = Math.hypot(u / ra, v / rb) / (0.45 + 1.1 * nMisc.fbm(x / (R * 0.8) + 31, y / (R * 0.8) + 17, 4));
        sh[(y - y0) * ww + (x - x0)] = rho < 1 ? (1 - rho * rho) * (1 - rho * rho) : 0;
      }
      const hh = (x, y, D) => Math.max(sea0 + 0.003, h[y * W + x] - D * sh[(y - y0) * ww + (x - x0)]);
      // How much of the bowl fills, for a given depth: flood the window from its edge.
      const flooded = (D) => {
        run++; heap.clear();
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (x === x0 || y === y0 || x === x1 || y === y1) { const v = y * W + x; mark[v] = run; fillTo[v] = hh(x, y, D); heap.push(v, fillTo[v]); }
        let area = 0;
        while (heap.size) {
          const c = heap.pop(), px = c % W, py = (c / W) | 0;
          for (let d = 0; d < 8; d++) {
            const x = px + NB[d][0], y = py + NB[d][1];
            if (x < x0 || y < y0 || x > x1 || y > y1) continue;
            const v = y * W + x;
            if (mark[v] === run) continue;
            mark[v] = run;
            const e = hh(x, y, D);
            fillTo[v] = Math.max(e, fillTo[c]);
            if (fillTo[v] - e > 0.004) area++;
            heap.push(v, fillTo[v]);
          }
        }
        return area;
      };
      let dLo = 0.004, dHi = 0.14, bestD = 0, bestA = 0;
      for (let it = 0; it < 9; it++) { const D = (dLo + dHi) / 2, a = flooded(D); if (a <= target * 1.2) { bestD = D; bestA = a; dLo = D; } else dHi = D; }
      if (bestA < target * 0.45) return -1;
      // A basin that must keep its own shape (a salt lake's) cannot bottom out near sea level.
      if (high) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const k = (y - y0) * ww + (x - x0); if (sh[k] > 0 && h[y * W + x] - bestD * sh[k] < sea0 + 0.003) return -1; }
      let low = -1;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const k = (y - y0) * ww + (x - x0); if (sh[k] > 0) { const v = y * W + x; h[v] = hh(x, y, bestD); taken[v] = 1; if (low < 0 || h[v] < h[low]) low = v; } }
      return low;
    };
    const great = Math.max(2, Math.min(4, Math.round(want * 0.2)));
    for (let tries = 0, made = 0; tries < great * 30 && made < great && cand.length; tries++) {
      const s = pick();
      if (!clear(s, 30 * KS)) continue;
      if (basin(s, Math.exp(lr.range(Math.log(50), Math.log(450))) * KS * KS / 9) < 0) continue;
      sills.push(s); made++;
    }

    // Salt lakes. In hot dry country a hollow with no way out keeps what little runs into
    // it until the sun takes it, and the salt stays behind: a shallow salt lake in the
    // bottom of the basin, ringed by white flats. No river leaves it. One for about every
    // twelve thousand square miles of desert, on small streams, not on a great river
    // (which has the water to fill a basin and run on to the sea).
    const dry = [];
    let desertN = 0;
    for (let i = 0; i < N; i++) if (h[i] > sea0 + 0.006 && rain[i] < 0.3 && temp[i] > 0.55) { desertN++; if (rain[i] < 0.24 && A[i] < amax * 0.02) dry.push(i); } // the basin itself in the driest part
    const nSalt = Math.min(3, Math.round(desertN / (9000 * KS * KS / 9)));
    for (let tries = 0; tries < nSalt * 40 && sinks.length < nSalt && dry.length; tries++) {
      const s = dry[lr.int(0, dry.length - 1)];
      if (!clear(s, 22 * KS)) continue;
      const low = basin(s, lr.range(60, 200) * KS * KS / 9, true);
      if (low < 0) continue;
      sills.push(s); sinks.push(low);
    }

    // The rest lie in valleys, behind dams.
    for (let tries = 0; tries < want * 14 && sills.length < want && cand.length; tries++) {
      const s = pick();
      if (!clear(s, 8 * KS)) continue;
      let down = s, coast = false;
      for (let k = 0; k < 4 * KS && !coast; k++) { down = rec[down]; if (h[down] <= sea0) coast = true; }
      if (coast) continue;
      const target = (lr.chance(0.65) ? lr.range(8, 30) : lr.range(30, 110)) * KS * KS / 9;
      let dLo = 0.006, dHi = 0.1, best = null;
      for (let it = 0; it < 9; it++) {
        const D = (dLo + dHi) / 2, got = tryDam(s, D);
        if (got && got.area <= target * 1.25) { best = got; dLo = D; } else dHi = D;
      }
      if (!best || best.area < Math.max(5, target * 0.35)) continue;
      h[s] = best.c;
      for (const v of best.dam) h[v] = best.c;
      for (const v of best.cells) taken[v] = 1;
      for (const v of best.dam) taken[v] = 1;
      sills.push(s);
    }
  }

  // Final routing on a copy so we can see where basins were filled (lakes).
  const filled = Float64Array.from(h);
  priorityFlood(filled, W, H, rec, order, seen, heap, 1e-6, sinks);
  for (let i = 0; i < N; i++) A[i] = 0.2 + rain[i];
  for (let k = N - 1; k >= 0; k--) { const i = order[k], r = rec[i]; if (r !== i) A[r] += A[i]; }

  onProgress(0.92, 'Filling the oceans');
  // ---- 4. Fill the oceans.
  let landCells = 0;
  for (let i = 0; i < N; i++) if (mask[i] > 0.5) landCells++;
  const sorted = Float64Array.from(h).sort();
  const sea = sorted[Math.floor(N - landCells * 0.92)];
  const water = new Uint8Array(N), lake = new Uint8Array(N), salt = new Uint8Array(N); // salt: 1 salt water, 2 salt flat
  for (let i = 0; i < N; i++) {
    if (h[i] <= sea) water[i] = 1;
    else if (filled[i] - h[i] > 0.004) { water[i] = 1; lake[i] = 1; }
  }
  // A closed basin's lake is what the sun leaves of what runs in: its size follows its
  // inflow, not its rim. The lowest ground holds the water; the next lowest, flooded only
  // in a wet year, is salt flat.
  {
    const got = new Uint8Array(N);
    for (const s of sinks) {
      const waterN = Math.max(6, Math.min(150, Math.round(A[s] * 0.03))) * KS * KS / 9, flatN = waterN * lr.range(1, 2.5);
      const sx = s % W, sy = (s / W) | 0;
      heap.clear(); heap.push(s, h[s]); got[s] = 1;
      let level = h[s], n = 0;
      while (heap.size && n < waterN + flatN) {
        const c = heap.pop();
        if (h[c] < level - 0.002 || water[c]) break; // over the rim, or into another water: the basin is full
        level = Math.max(level, h[c]);
        if (n < waterN) { water[c] = 1; lake[c] = 1; salt[c] = 1; } else salt[c] = 2;
        n++;
        const cx = c % W, cy = (c / W) | 0;
        for (let d = 0; d < 8; d++) {
          const x = cx + NB[d][0], y = cy + NB[d][1];
          if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) continue;
          const v = y * W + x;
          if (!got[v]) { got[v] = 1; heap.push(v, h[v] + 1e-7 * Math.hypot(x - sx, y - sy)); } // on level ground, nearest the middle first
        }
      }
      // The lake lies level, at the height of its highest wet ground.
      let top = h[s];
      for (let i = 0; i < N; i++) if (salt[i] === 1 && got[i] === 1) top = Math.max(top, h[i]);
      for (let i = 0; i < N; i++) if (salt[i] === 1 && got[i] === 1) { filled[i] = top; got[i] = 2; }
    }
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
    else elev[i] = Math.max(0, ((lake[i] ? Math.max(h[i], filled[i]) : h[i]) - sea) / (hmax - sea)); // a lake lies level, at its surface
  }
  let amax = 0;
  for (let i = 0; i < N; i++) if (!water[i]) amax = Math.max(amax, A[i]);
  const riverThr = amax * 0.018;
  const rivers = [];
  // A river runs on land, and out of a lake at the one place the lake spills.
  const spill = new Map(); // land cell a lake drains to → the lake cell that carries most water to it
  for (let i = 0; i < N; i++) { const r = rec[i]; if (lake[i] && !salt[i] && r !== i && !water[r] && (!spill.has(r) || A[i] > A[spill.get(r)])) spill.set(r, i); } // (nothing runs out of a salt lake)
  for (let i = 0; i < N; i++) {
    const r = rec[i];
    if (A[i] < riverThr || r === i || (water[i] && spill.get(r) !== i)) continue;
    rivers.push([(i % W + 0.5) * CS, (((i / W) | 0) + 0.5) * CS, (r % W + 0.5) * CS, (((r / W) | 0) + 0.5) * CS, A[i] / riverThr]);
  }
  // ---- The stream every lake lies on.
  // The lakes were dammed on streams (3b), and most of those streams carry too little to
  // be drawn as rivers: so most lakes stood on the map with no river in or out, which in
  // the world is a rare thing (a lake is a wide place in a stream). The stream a lake
  // lies on is therefore drawn whatever it carries: out of the lake at its spill and down
  // to the next water on the map (a river, another lake, the sea), and into the lake by
  // its largest feeder, up to where that carries a small share of what it brings. A salt
  // lake keeps what runs in until the sun takes it: it has feeders and no outlet, and its
  // feeders run only after rain (a wash). These are the brooks: [x1, y1, x2, y2, a, kind],
  // a being the flow by the same measure as a river's (so under 1) and kind 0 for a
  // brook, 1 for a wash. Nothing but the map's drawing reads them: farmland, towns and
  // roads take a brook as they take every other stream too small to be on the map.
  const brooks = [], lakes = [];
  {
    const FEED = TABLES.water.lakes.feeder;
    const lakeOf = new Int32Array(N).fill(-1);
    for (let i = 0; i < N; i++) {
      if (!lake[i] || lakeOf[i] >= 0) continue;
      const id = lakes.length, cells = [i], briny = salt[i] === 1;
      lakeOf[i] = id;
      let mx = 0, my = 0;
      for (let k = 0; k < cells.length; k++) {
        const c = cells[k], cx = c % W, cy = (c / W) | 0;
        mx += cx; my += cy;
        for (let d = 0; d < 8; d++) {
          const x = cx + NB[d][0], y = cy + NB[d][1];
          if (x < 0 || y < 0 || x >= W || y >= H) continue;
          const v = y * W + x;
          if (lake[v] && lakeOf[v] < 0 && (salt[v] === 1) === briny) { lakeOf[v] = id; cells.push(v); }
        }
      }
      lakes.push({ cells: cells.length, salt: briny, x: (mx / cells.length + 0.5) * CS, y: (my / cells.length + 0.5) * CS, feeder: -1, spill: -1 });
    }
    // The largest stream into each lake, and the place each spills onto land.
    for (let i = 0; i < N; i++) {
      const r = rec[i];
      if (r === i) continue;
      if (!water[i] && lakeOf[r] >= 0) { const L = lakes[lakeOf[r]]; if (L.feeder < 0 || A[i] > A[L.feeder]) L.feeder = i; }
      else if (lakeOf[i] >= 0 && !water[r]) { const L = lakes[lakeOf[i]]; if (!L.salt && (L.spill < 0 || A[i] > A[L.spill])) L.spill = i; }
    }
    // The stream above every cell: the one that brings it most.
    const donor = new Int32Array(N).fill(-1);
    for (let i = 0; i < N; i++) { const r = rec[i]; if (r !== i && (donor[r] < 0 || A[i] > A[donor[r]])) donor[r] = i; }
    const done = new Uint8Array(N);
    const add = (i, kind) => {
      if (done[i]) return;
      done[i] = 1;
      const r = rec[i];
      brooks.push([(i % W + 0.5) * CS, (((i / W) | 0) + 0.5) * CS, (r % W + 0.5) * CS, (((r / W) | 0) + 0.5) * CS, A[i] / riverThr, kind]);
    };
    for (const L of lakes) {
      if (L.spill >= 0 && A[L.spill] < riverThr) {
        add(L.spill, 0);
        for (let c = rec[L.spill]; !water[c] && A[c] < riverThr && rec[c] !== c; c = rec[c]) add(c, 0);
      }
      if (L.feeder >= 0 && A[L.feeder] < riverThr) {
        const least = A[L.feeder] * FEED.until;
        for (let c = L.feeder, n = 0; c >= 0 && !water[c] && n < FEED.atMost && (n < FEED.atLeast || A[c] >= least); c = donor[c], n++) add(c, L.salt ? 1 : 0);
      }
      // What the map shows of it (1 is the least flow drawn as a river).
      L.in = L.feeder >= 0 ? A[L.feeder] / riverThr : 0;
      L.out = L.spill >= 0 ? A[L.spill] / riverThr : 0;
      delete L.feeder; delete L.spill;
    }
  }
  return { W, H, N, CS, elev, rain, temp, flow: A, riverThr, water, lake, salt, ocean, rivers, brooks, lakes, fromWest };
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
