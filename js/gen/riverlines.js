// The rivers as they are drawn at every level: the terrain's river segments joined into
// whole rivers, given a gentle meander, and smoothed. Built once per world, in map
// units, and shared by the close-up map, the hex detail and the siting of towns, so a
// river is in the same place whichever level you look from.
import { makeNoise } from './noise.js';
import { makeRng } from './rng.js';
import { HEX } from './hexgrid.js';
import { TABLES } from './tables.js';

const MI = 12 / (HEX * Math.sqrt(3)); // miles per map unit
const cache = new WeakMap(), plains = new WeakMap(), becks = new WeakMap();

// How wide a river is, in metres, from its flow (in multiples of the smallest river's):
// a brook of a dozen metres, a great river a few hundred. Width grows a little faster
// than the square root of flow, so big rivers stand out on the map.
export function riverWidthM(a) { return Math.min(350, 12 * Math.pow(Math.max(1, a), 0.75)); }
// A brook's width, from the same measure of flow (which for a brook is under 1): the
// numbers are data (data/water.json).
export const WATER = TABLES.water;
const BROOK = WATER.brook.widthM;
export function brookWidthM(a) { return Math.max(BROOK.least, BROOK.at * Math.pow(Math.max(0, a), BROOK.power)); }

function chaikin(p, n) {
  for (let it = 0; it < n; it++) {
    const q = [p[0]];
    for (let i = 0; i < p.length - 1; i++) q.push([p[i][0] * 0.75 + p[i + 1][0] * 0.25, p[i][1] * 0.75 + p[i + 1][1] * 0.25], [p[i][0] * 0.25 + p[i + 1][0] * 0.75, p[i][1] * 0.25 + p[i + 1][1] * 0.75]);
    q.push(p[p.length - 1]); p = q;
  }
  return p;
}

// Each line: { pts, w (width in metres), a (largest flow), x0, y0, x1, y1 }.
export function riverLines(T, seed) { return build(T, seed, cache, false); }

// The brooks: the stream every lake lies on, where it carries too little to be a river
// (gen/terrain.js). The same kind of line as a river's, with brook: true, and wash: true
// where it runs only after rain (the feeder of a salt lake). Kept apart from the rivers,
// which are what farmland, the siting of river towns and the roads were worked out on.
export function brookLines(T, seed) { return build(T, seed, becks, false, T.brooks || [], brookWidthM); }

// Everything drawn as running water, great and small.
const both = new WeakMap();
export function streamLines(T, seed) {
  if (!both.has(T)) both.set(T, riverLines(T, seed).concat(brookLines(T, seed)));
  return both.get(T);
}

// The rivers as the farmland was measured along them (gen/fertility.js): each stretch as
// wide as the river is at the end of its course, which is how far its flood plain was
// taken to reach when the land's farmland was balanced. Kept so that the farmland of
// every world, and so its towns and their names, stays what it was; nothing else uses it.
export function floodLines(T, seed) { return build(T, seed, plains, true); }

function build(T, seed, cache, creep, list = T.rivers, widthOf = riverWidthM) {
  if (cache.has(T)) return cache.get(T);
  const nz = makeNoise(makeRng(`${seed}:meander`));
  const brook = list !== T.rivers;
  const segs = list.map(([x1, y1, x2, y2, a, kind]) => ({ x1, y1, x2, y2, a, kind: kind || 0 }));
  const key = (x, y) => `${Math.round(x * 4)},${Math.round(y * 4)}`;
  const byStart = new Map(), ends = new Set();
  for (const s of segs) { byStart.set(key(s.x1, s.y1), s); ends.add(key(s.x2, s.y2)); }
  const used = new Set(), out = [];
  const heads = segs.filter((s) => !ends.has(key(s.x1, s.y1))).concat(segs);
  // A bend between segment ends: offset across the flow, by noise over the land in miles.
  const bend = (s, t) => {
    const mx = s.x1 + (s.x2 - s.x1) * t, my = s.y1 + (s.y2 - s.y1) * t, L = Math.hypot(s.x2 - s.x1, s.y2 - s.y1) || 1;
    const off = ((nz.fbm((mx * MI) / 1.1 + 11, (my * MI) / 1.1, 3) - 0.5) * 1.4) / MI;
    return [mx - ((s.y2 - s.y1) / L) * off, my + ((s.x2 - s.x1) / L) * off];
  };
  for (const h of heads) {
    if (used.has(h)) continue;
    const chain = [];
    for (let s = h; s && !used.has(s); s = byStart.get(key(s.x2, s.y2))) { used.add(s); chain.push(s); }
    // Split long chains wherever the river has grown a quarter wider than it was at the
    // head of the stretch, so every stretch is drawn (and is, in the towns on it) about as
    // wide as the water in it makes it: a river that gathers its water little by little
    // widens little by little, and is not as wide at its head as at its mouth.
    let pts = [[chain[0].x1, chain[0].y1]], w = 0, a = 0, w0 = 0;
    const flush = () => {
      if (pts.length < 2) return;
      const p = chaikin(pts, 3);
      const xs = p.map((v) => v[0]), ys = p.map((v) => v[1]);
      out.push({ pts: p.map(([x, y]) => [Math.round(x * 100) / 100, Math.round(y * 100) / 100]), w, a, x0: Math.min(...xs) - 2, x1: Math.max(...xs) + 2, y0: Math.min(...ys) - 2, y1: Math.max(...ys) + 2, ...(brook ? { brook: true, ...(kind ? { wash: true } : {}) } : {}) });
    };
    let kind = chain[0].kind;
    for (const s of chain) {
      const sw = widthOf(s.a);
      if (s.kind !== kind && pts.length > 1) { flush(); pts = [pts[pts.length - 1]]; a = 0; w = 0; w0 = sw; } // a wash below a brook, or a brook below a wash
      kind = s.kind;
      if (creep) { if (pts.length > 1 && sw > w * 1.25 + 0.05) { flush(); pts = [pts[pts.length - 1]]; a = 0; } }
      else if (pts.length > 1 && sw > w0 * 1.25 + 0.05) { flush(); pts = [pts[pts.length - 1]]; a = 0; w = 0; w0 = sw; }
      if (!w0) w0 = sw;
      w = Math.max(w, sw); a = Math.max(a, s.a);
      for (let k = 1; k < 4; k++) pts.push(bend(s, k / 4));
      pts.push([s.x2, s.y2]);
    }
    flush();
  }
  cache.set(T, out);
  return out;
}

// Distance (map units) from a point to the nearest river line, with where and which way.
// The lines' pieces are kept in buckets four units square and searched ring by ring
// outward, which finds the same piece a search of every line would (of two equally
// near, the earlier), only much sooner.
const BUCKET = 4, index = new WeakMap();
function indexOf(lines) {
  let ix = index.get(lines);
  if (ix) return ix;
  ix = new Map();
  lines.forEach((r, li) => {
    for (let k = 1; k < r.pts.length; k++) {
      const [ax, ay] = r.pts[k - 1], [bx, by] = r.pts[k];
      for (let gy = Math.floor(Math.min(ay, by) / BUCKET); gy <= Math.floor(Math.max(ay, by) / BUCKET); gy++) for (let gx = Math.floor(Math.min(ax, bx) / BUCKET); gx <= Math.floor(Math.max(ax, bx) / BUCKET); gx++) {
        const key = gy * 8192 + gx;
        let L = ix.get(key);
        if (!L) ix.set(key, (L = []));
        L.push(li, k);
      }
    }
  });
  index.set(lines, ix);
  return ix;
}
export function nearestRiver(lines, x, y, reach = Infinity) {
  const ix = indexOf(lines), cx = Math.floor(x / BUCKET), cy = Math.floor(y / BUCKET);
  let best = { d: Infinity }, bl = -1, bk = -1;
  const scan = (gx, gy) => {
    const L = ix.get(gy * 8192 + gx);
    if (!L) return;
    for (let q = 0; q < L.length; q += 2) {
      const li = L[q], k = L[q + 1], r = lines[li];
      if (x < r.x0 - reach || x > r.x1 + reach || y < r.y0 - reach || y > r.y1 + reach) continue;
      const [ax, ay] = r.pts[k - 1], [bx, by] = r.pts[k];
      const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L2));
      const d = Math.hypot(x - ax - t * dx, y - ay - t * dy);
      if (d < best.d || (d === best.d && (li < bl || (li === bl && k < bk)))) { best = { d, r, px: ax + t * dx, py: ay + t * dy, dir: Math.atan2(dy, dx), side: Math.sign(-(x - ax) * dy + (y - ay) * dx) || 1 }; bl = li; bk = k; }
    }
  };
  // Ring j is the square of buckets j away; nothing beyond it can be nearer than j buckets.
  const far = ix.size ? Math.min(96, Math.ceil(reach / BUCKET) + 1) : -1;
  for (let j = 0; j <= far; j++) {
    if (j === 0) scan(cx, cy);
    else {
      for (let g = -j; g <= j; g++) { scan(cx + g, cy - j); scan(cx + g, cy + j); }
      for (let g = -j + 1; g <= j - 1; g++) { scan(cx - j, cy + g); scan(cx + j, cy + g); }
    }
    if (best.d <= j * BUCKET) break;
  }
  return best;
}
