// A road finds its way over the land, not from hex to hex.
//
// Between two places the way is looked for on the land's own grid of spots (a fifth of a
// hex apart: gen/habitability.js): by the easiest going, round water, across a river where
// it is waded, ferried or (where enough passes) bridged, and along a road already there
// rather than beside it. The hexes it passes through are then read off the way, for the
// stages that still ask a hex; the way itself goes with them (path.way) so that the road
// is laid where it was found.
import { hexAt, HEX } from './hexgrid.js';
import { landGrid } from './habitability.js';
import { TABLES } from './tables.js';

const STEP = HEX * Math.sqrt(3);
// What a hex step costs along a road already made, and along an old one (as before, when
// ways were found by the hex).
const ON_ROAD = 0.5, ON_OLD = 0.7;

export function makeLandPathfinder(world) {
  const hexes = world.hexes, R = TABLES.setting.founding.routes;
  let G = null, hexOf = null, made = null, pending = [];
  const ready = () => {
    if (G) return;
    G = landGrid(world);
    hexOf = new Int32Array(G.n).fill(-2);
    made = new Uint8Array(G.n); // 0 no road, 1 an old road, 2 a road
  };
  const hexAtCell = (q) => { if (hexOf[q] === -2) hexOf[q] = hexAt(((q % G.w) + 0.5) * G.SPOT, (((q / G.w) | 0) + 0.5) * G.SPOT); return hexOf[q]; };
  const cellNear = (x, y) => {
    const i0 = Math.max(0, Math.min(G.w - 1, Math.floor(x / G.SPOT))), j0 = Math.max(0, Math.min(G.h - 1, Math.floor(y / G.SPOT)));
    for (let r = 0; r < 8; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
      if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
      const i = i0 + di, j = j0 + dj;
      if (i < 0 || j < 0 || i >= G.w || j >= G.h) continue;
      const q = j * G.w + i;
      if (G.kind[q] && hexAtCell(q) >= 0 && !hexes[hexAtCell(q)].water) return q;
    }
    return -1;
  };
  // Where a hex's place stands (a town founded at a spot of its own), or its middle.
  const spotOf = (i) => { const hx = hexes[i], s = hx.settlement >= 0 && world.settlements ? world.settlements[hx.settlement] : null; return s && s.at ? s.at : [hx.x, hx.y]; };
  // A way that has since been made a road (its hexes are marked so) is cheap to follow.
  const settle = () => {
    pending = pending.filter(({ cells, path }) => {
      const v = path.every((h) => hexes[h].road) ? 2 : path.every((h) => hexes[h].oldRoad) ? 1 : 0;
      if (!v) return pending.length < 400;
      for (const q of cells) if (made[q] < v) made[q] = v;
      return false;
    });
  };
  const D = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];

  // (ends: { from, to }, the very spots the way runs between, where they are not the hexes' own places.)
  return function findPath(a, b, limit = 6000, toll = null, ends = null) {
    ready(); settle();
    const A = (ends && ends.from) || spotOf(a), B = (ends && ends.to) || spotOf(b), qa = cellNear(A[0], A[1]), qb = cellNear(B[0], B[1]);
    if (qa < 0 || qb < 0) return null;
    const bx = qb % G.w, by = (qb / G.w) | 0, ax = qa % G.w, ay = (qa / G.w) | 0, unit = G.SPOT / STEP, span = Math.hypot(ax - bx, ay - by);
    const search = (corridor) => {
      const g = new Map([[qa, 0]]), from = new Map(), closed = new Set(), hc = [0], hi = [qa];
      const push = (c, i) => { let j = hc.length; hc.push(c); hi.push(i); while (j > 0) { const p = (j - 1) >> 1; if (hc[p] <= c) break; hc[j] = hc[p]; hi[j] = hi[p]; j = p; } hc[j] = c; hi[j] = i; };
      const pop = () => { const i = hi[0], lc = hc.pop(), li = hi.pop(), m = hc.length; if (m) { let j = 0; for (;;) { let k = 2 * j + 1; if (k >= m) break; if (k + 1 < m && hc[k + 1] < hc[k]) k++; if (hc[k] >= lc) break; hc[j] = hc[k]; hi[j] = hi[k]; j = k; } hc[j] = lc; hi[j] = li; } return i; };
      while (hc.length) {
        const cur = pop();
        if (closed.has(cur)) continue;
        closed.add(cur);
        if (cur === qb) return { g: g.get(qb), from };
        const x = cur % G.w, y = (cur / G.w) | 0, hcur = hexAtCell(cur);
        for (const [dx, dy, len] of D) {
          const x1 = x + dx, y1 = y + dy;
          if (x1 < 0 || y1 < 0 || x1 >= G.w || y1 >= G.h) continue;
          const q = y1 * G.w + x1;
          if (!G.kind[q] || closed.has(q)) continue;
          if (corridor && Math.hypot(x1 - ax, y1 - ay) + Math.hypot(x1 - bx, y1 - by) > span * 1.45 + 14) continue;
          const hq = hexAtCell(q);
          if (hq < 0 || hexes[hq].water) continue; // (a way keeps to hexes that are land: the stages after still ask)
          let step = len * unit * (made[q] === 2 ? ON_ROAD : made[q] === 1 ? ON_OLD : (G.going[q] + G.going[cur]) / 2);
          // A river to cross: waded, ferried or bridged (what the ways of travel made of it), unless a road crosses here already.
          if (G.kind[q] === 2 && G.kind[cur] !== 2 && !made[q]) step += (G.toll ? G.toll[q] : G.wide[q] ? R.ferry : R.ford) * unit;
          if (toll && hq !== hcur) { const extra = toll(hexes[hq]); if (extra === Infinity) continue; step += extra; }
          const ng = g.get(cur) + step;
          if (ng < (g.get(q) ?? Infinity)) { g.set(q, ng); from.set(q, cur); push(ng + Math.hypot(x1 - bx, y1 - by) * unit * ON_ROAD, q); }
        }
      }
      return null;
    };
    const found = search(true) || search(false);
    if (!found) return null;
    const cells = [qb];
    for (let q = qb; found.from.has(q);) { q = found.from.get(q); cells.push(q); }
    cells.reverse();
    // The hexes it passes through, in order, each once (a way that came back into a hex has that loop cut).
    const path = [a], at = new Map([[a, 0]]), way = [];
    for (const q of cells) {
      const h = hexAtCell(q);
      way.push([((q % G.w) + 0.5) * G.SPOT, (((q / G.w) | 0) + 0.5) * G.SPOT, h]);
      if (h === path[path.length - 1]) continue;
      if (at.has(h)) { for (let k = path.length - 1; k > at.get(h); k--) at.delete(path.pop()); continue; }
      at.set(h, path.length); path.push(h);
    }
    if (path[path.length - 1] !== b) { if (at.has(b)) path.length = at.get(b) + 1; else path.push(b); }
    path.cost = found.g;
    path.way = way;
    pending.push({ cells, path });
    return path;
  };
}
