// How well each hex is known. Maps are made by people who travel, so knowledge is
// strongest around major towns and along roads, and fades with distance into rumor
// and then into blank parchment.
import { neighbors } from './hexgrid.js';
import { BIOMES } from './land.js';

const REACH = { capital: [17, 1], city: [14, 1], town: [10, 0.95], fort: [7, 0.85], village: [4, 0.75] };

export const KNOW_LEVELS = [
  { min: 0.7, label: 'Surveyed', note: 'Mapped and travelled often. Reliable.' },
  { min: 0.4, label: "Travellers' accounts", note: 'Known from people who have passed through. Mostly reliable.' },
  { min: 0.15, label: 'Rumor', note: 'Pieced together from hearsay. Details may be wrong.' },
  { min: 0, label: 'Unmapped', note: 'Nobody you could ask has been here.' },
];
export const knowLevel = (k) => KNOW_LEVELS.findIndex((l) => k >= l.min);

function stepCost(hx) {
  if (hx.water) return hx.biome === 'coast' || hx.biome === 'lake' ? 1.2 : hx.biome === 'ocean' ? 2 : 4;
  if (hx.road) return 0.5;
  if (hx.oldRoad) return 0.8;
  return (BIOMES[hx.biome].move || 1) * (hx.river ? 0.8 : 1);
}

export function computeKnowledge(world) {
  const { hexes, settlements } = world;
  const N = hexes.length;
  const know = new Float32Array(N);
  const cost = new Float32Array(N);
  for (const s of settlements) {
    const [R, strength] = REACH[s.tier];
    cost.fill(Infinity);
    cost[s.hex] = 0;
    const heap = [[0, s.hex]];
    while (heap.length) {
      // tiny binary heap
      const [c, i] = heap[0];
      const last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        for (let k = 0; ;) {
          let m = k; const l = 2 * k + 1, r = l + 1;
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
          if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
          if (m === k) break;
          [heap[k], heap[m]] = [heap[m], heap[k]]; k = m;
        }
      }
      if (c > cost[i]) continue;
      know[i] = Math.max(know[i], strength * (1 - c / R));
      for (const n of neighbors(i)) {
        if (n < 0) continue;
        const nc = c + stepCost(hexes[n]);
        if (nc < cost[n] && nc < R) {
          cost[n] = nc;
          heap.push([nc, n]);
          for (let k = heap.length - 1; k > 0;) {
            const p = (k - 1) >> 1;
            if (heap[p][0] <= heap[k][0]) break;
            [heap[k], heap[p]] = [heap[p], heap[k]]; k = p;
          }
        }
      }
    }
  }
  hexes.forEach((hx, i) => { hx.know = Math.min(1, know[i]); });
}
