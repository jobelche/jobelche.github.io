// A road finds its way over the land, from one point of it to another.
//
// The way is looked for on the land's own grid of spots (a fifth of a hex apart:
// gen/habitability.js): by the easiest going, round water, across a river where it is
// waded, ferried or (where enough passes) bridged, and along a road already there rather
// than beside it. Nothing here knows of hexes: a way is a line of spots, and a road that
// is made of one is marked on the land (lay) for the ways that come after.
import { HEX, hexAt } from './hexgrid.js';
import { landGrid } from './habitability.js';
import { TABLES } from './tables.js';

const STEP = HEX * Math.sqrt(3);
// What a hex step costs along a road already made, and along an old one.
const ON_ROAD = 0.5, ON_OLD = 0.7;
const AROUND = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];

// The hexes a way passes through, in order, each once (for the hexes laid over the land
// afterwards, and for the few stages that still ask them): a way that came back into a hex
// has that loop cut.
export function hexesOf(way) {
  const path = [], at = new Map();
  for (const [x, y] of way) {
    const h = hexAt(x, y);
    if (h < 0 || h === path[path.length - 1]) continue;
    if (at.has(h)) { for (let k = path.length - 1; k > at.get(h); k--) at.delete(path.pop()); continue; }
    at.set(h, path.length); path.push(h);
  }
  path.way = way;
  return path;
}
// How near a way passes a point, in hex steps.
export function nearWay(way, at) { let b = Infinity; for (const [x, y] of way) { const d = Math.hypot(x - at[0], y - at[1]); if (d < b) b = d; } return b / STEP; }

export function makeLandPathfinder(world) {
  const R = TABLES.setting.founding.routes;
  let G = null, made = null;
  const ready = () => { if (G) return; G = landGrid(world); made = new Uint8Array(G.n); }; // made: 0 no road, 1 an old road, 2 a road
  const cellNear = (x, y) => {
    const i0 = Math.max(0, Math.min(G.w - 1, Math.floor(x / G.SPOT))), j0 = Math.max(0, Math.min(G.h - 1, Math.floor(y / G.SPOT)));
    for (let r = 0; r < 8; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
      if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
      const i = i0 + di, j = j0 + dj;
      if (i >= 0 && j >= 0 && i < G.w && j < G.h && G.kind[j * G.w + i]) return j * G.w + i;
    }
    return -1;
  };
  // from, to: points of the land. opts.block(x, y): ground the way may not cross.
  // Returns { way: [[x, y], ...] (the spots it passes), cost (in hex steps), cells } or null.
  function findWay(from, to, opts = {}) {
    ready();
    const qa = cellNear(from[0], from[1]), qb = cellNear(to[0], to[1]);
    if (qa < 0 || qb < 0) return null;
    const bx = qb % G.w, by = (qb / G.w) | 0, ax = qa % G.w, ay = (qa / G.w) | 0, unit = G.SPOT / STEP, span = Math.hypot(ax - bx, ay - by), block = opts.block;
    const search = (corridor) => {
      const g = new Map([[qa, 0]]), prev = new Map(), closed = new Set(), hc = [0], hi = [qa];
      const push = (c, i) => { let j = hc.length; hc.push(c); hi.push(i); while (j > 0) { const p = (j - 1) >> 1; if (hc[p] <= c) break; hc[j] = hc[p]; hi[j] = hi[p]; j = p; } hc[j] = c; hi[j] = i; };
      const pop = () => { const i = hi[0], lc = hc.pop(), li = hi.pop(), m = hc.length; if (m) { let j = 0; for (;;) { let k = 2 * j + 1; if (k >= m) break; if (k + 1 < m && hc[k + 1] < hc[k]) k++; if (hc[k] >= lc) break; hc[j] = hc[k]; hi[j] = hi[k]; j = k; } hc[j] = lc; hi[j] = li; } return i; };
      while (hc.length) {
        const cur = pop();
        if (closed.has(cur)) continue;
        closed.add(cur);
        if (cur === qb) return { g: g.get(qb), prev };
        const x = cur % G.w, y = (cur / G.w) | 0;
        for (const [dx, dy, len] of AROUND) {
          const x1 = x + dx, y1 = y + dy;
          if (x1 < 0 || y1 < 0 || x1 >= G.w || y1 >= G.h) continue;
          const q = y1 * G.w + x1;
          if (!G.kind[q] || closed.has(q)) continue;
          if (corridor && Math.hypot(x1 - ax, y1 - ay) + Math.hypot(x1 - bx, y1 - by) > span * 1.45 + 14) continue;
          if (block && q !== qb && block((x1 + 0.5) * G.SPOT, (y1 + 0.5) * G.SPOT)) continue;
          let step = len * unit * (made[q] === 2 ? ON_ROAD : made[q] === 1 ? ON_OLD : (G.going[q] + G.going[cur]) / 2);
          // A river to cross: waded, ferried or bridged (what the ways of travel made of it), unless a road crosses here already.
          if (G.kind[q] === 2 && G.kind[cur] !== 2 && !made[q]) step += (G.toll ? G.toll[q] : G.wide[q] ? R.ferry : R.ford) * unit;
          const ng = g.get(cur) + step;
          if (ng < (g.get(q) ?? Infinity)) { g.set(q, ng); prev.set(q, cur); push(ng + Math.hypot(x1 - bx, y1 - by) * unit * ON_ROAD, q); }
        }
      }
      return null;
    };
    const found = search(true) || search(false);
    if (!found) return null;
    const cells = [qb];
    for (let q = qb; found.prev.has(q);) { q = found.prev.get(q); cells.push(q); }
    cells.reverse();
    return { cells, cost: found.g, way: cells.map((q) => [((q % G.w) + 0.5) * G.SPOT, (((q / G.w) | 0) + 0.5) * G.SPOT]) };
  }
  // A way that has been made a road (kind 2) or was an old empire's (kind 1) is cheap to follow from now on.
  function lay(found, kind = 2) { ready(); for (const q of found.cells || []) if (made[q] < kind) made[q] = kind; }
  // The spots that can be reached from a point along the roads there are, keeping to ground
  // that allow(x, y) passes: as a test of a point (is it reached?).
  function alongRoads(from, allow) {
    ready();
    const start = cellNear(from[0], from[1]), seen = new Set([start]), q = [start];
    for (let k = 0; k < q.length; k++) {
      const x = q[k] % G.w, y = (q[k] / G.w) | 0;
      for (const [dx, dy] of AROUND) {
        const x1 = x + dx, y1 = y + dy, c = y1 * G.w + x1;
        if (x1 < 0 || y1 < 0 || x1 >= G.w || y1 >= G.h || seen.has(c) || made[c] !== 2 || !allow((x1 + 0.5) * G.SPOT, (y1 + 0.5) * G.SPOT)) continue;
        seen.add(c); q.push(c);
      }
    }
    return (at) => seen.has(cellNear(at[0], at[1]));
  }
  return { findWay, lay, alongRoads };
}
// Of a finished world: what can be reached from a point along its roads over ground that
// allow(x, y) passes. It is asked of the land the roads were laid on, spot by spot, as
// alongRoads above asks it while the world is made, and not of the hexes laid over it
// afterwards: a road may keep to its own realm's land and still cut the corner of a hex
// that is mostly another's. Returns a test of a point.
const REACH = new WeakMap();
export function roadReach(world, from, allow) {
  const G = landGrid(world);
  let made = REACH.get(world);
  if (!made) {
    made = new Uint8Array(G.n);
    for (const r of world.roads) { if (r.ancient && !r.kept) continue; for (const [x, y] of r.way || []) made[Math.max(0, Math.min(G.h - 1, Math.floor(y / G.SPOT))) * G.w + Math.max(0, Math.min(G.w - 1, Math.floor(x / G.SPOT)))] = 1; }
    REACH.set(world, made);
  }
  const cellNear = (x, y) => {
    const i0 = Math.max(0, Math.min(G.w - 1, Math.floor(x / G.SPOT))), j0 = Math.max(0, Math.min(G.h - 1, Math.floor(y / G.SPOT)));
    for (let r = 0; r < 8; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
      if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
      const i = i0 + di, j = j0 + dj;
      if (i >= 0 && j >= 0 && i < G.w && j < G.h && G.kind[j * G.w + i]) return j * G.w + i;
    }
    return -1;
  };
  const start = cellNear(from[0], from[1]), seen = new Set([start]), q = [start];
  for (let k = 0; k < q.length; k++) {
    const x = q[k] % G.w, y = (q[k] / G.w) | 0;
    for (const [dx, dy] of AROUND) {
      const x1 = x + dx, y1 = y + dy, c = y1 * G.w + x1;
      if (x1 < 0 || y1 < 0 || x1 >= G.w || y1 >= G.h || seen.has(c) || !made[c] || !allow((x1 + 0.5) * G.SPOT, (y1 + 0.5) * G.SPOT)) continue;
      seen.add(c); q.push(c);
    }
  }
  return (at) => seen.has(cellNear(at[0], at[1]));
}
// A road of the map, from a way that was found for it: the way itself, and (for the hexes
// laid over the land afterwards) the hexes it passes through.
export const roadOf = (found, more = {}) => ({ ...more, way: found.way });
