// Road finding over the hex grid. Existing roads (even overgrown ancient ones) are
// cheaper to follow, so new roads tend to reuse old alignments, as real roads do.
import { neighbors, hexDistance } from './hexgrid.js';
import { BIOMES } from './land.js';

export function makePathfinder(hexes) {
  const stepCost = (hx) => (hx.road ? 0.5 : hx.oldRoad ? 0.7 : BIOMES[hx.biome].move || 1);
  return function findPath(a, b, limit = 3500) {
    const g = new Map([[a, 0]]), from = new Map(), open = [a];
    while (open.length) {
      let bi = 0, bf = Infinity;
      for (let q = 0; q < open.length; q++) {
        const f = g.get(open[q]) + hexDistance(open[q], b) * 0.5;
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
        const ng = g.get(cur) + stepCost(hexes[n]);
        if (ng < (g.has(n) ? g.get(n) : Infinity)) { g.set(n, ng); from.set(n, cur); if (!open.includes(n)) open.push(n); }
      }
      if (g.size > limit) break;
    }
    return null;
  };
}
