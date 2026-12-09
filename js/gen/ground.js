// The lie of the land in fine detail: the terrain's heights read smoothly between its
// grid cells, plus the ridges, spurs and swells too small for that grid. One function
// for the whole world, so the close-up map shades exactly the hills that the roads
// climb and go round.
import { makeNoise } from './noise.js';
import { makeRng } from './rng.js';

const cache = new WeakMap();
export const HEIGHT_M = 2400; // metres for one unit of world height

// Any of the terrain's grids read at any spot, by cubic B-spline (the same blend as
// sample.js, written out so it can be called a million times while routing roads).
export function makeSpline(T, arr) {
  const { W, H, CS } = T, elev = arr;
  return (u, v) => {
    const fx = u / CS - 0.5, fy = v / CS - 0.5;
    const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
    const tx2 = tx * tx, tx3 = tx2 * tx, ty2 = ty * ty, ty3 = ty2 * ty;
    const ax = ((1 - tx) * (1 - tx) * (1 - tx)) / 6, bx = (3 * tx3 - 6 * tx2 + 4) / 6, cx = (-3 * tx3 + 3 * tx2 + 3 * tx + 1) / 6, dx = tx3 / 6;
    const ay = ((1 - ty) * (1 - ty) * (1 - ty)) / 6, by = (3 * ty3 - 6 * ty2 + 4) / 6, cy = (-3 * ty3 + 3 * ty2 + 3 * ty + 1) / 6, dy = ty3 / 6;
    const xa = x0 - 1 < 0 ? 0 : x0 - 1 > W - 1 ? W - 1 : x0 - 1, xb = x0 < 0 ? 0 : x0 > W - 1 ? W - 1 : x0;
    const xc = x0 + 1 < 0 ? 0 : x0 + 1 > W - 1 ? W - 1 : x0 + 1, xd = x0 + 2 < 0 ? 0 : x0 + 2 > W - 1 ? W - 1 : x0 + 2;
    const row = (y) => { const r = (y < 0 ? 0 : y > H - 1 ? H - 1 : y) * W; return ax * elev[r + xa] + bx * elev[r + xb] + cx * elev[r + xc] + dx * elev[r + xd]; };
    return ay * row(y0 - 1) + by * row(y0) + cy * row(y0 + 1) + dy * row(y0 + 2);
  };
}

export function makeGround(T, seed) {
  if (cache.has(T)) return cache.get(T);
  const { W, H, CS, elev } = T;
  const nz = makeNoise(makeRng(`${seed}:detail`)), nz2 = makeNoise(makeRng(`${seed}:detail2`));
  const base = makeSpline(T, elev);
  // Fine relief on top of a height e: ridges and spurs in high country, gentle swells in
  // the lowlands. (u, v in map units.)
  const relief = (u, v, e) => {
    const he = Math.max(0, e);
    const ridge = 1 - Math.abs(2 * nz.fbm(u / 7, v / 7, 3) - 1);
    return (ridge - 0.6) * he * 0.07 + (nz.fbm(u / 2.4, v / 2.4, 4) - 0.5) * (0.006 + he * 0.03) + (nz2.noise(u / 0.6, v / 0.6) - 0.5) * 0.002;
  };
  const G = {
    base, relief,
    // Height of the land at a spot, in world units (never below the shore).
    elev: (u, v) => { const e = base(u, v); return Math.max(0.001, e + relief(u, v, e)); },
    metres: (u, v) => G.elev(u, v) * HEIGHT_M,
  };
  cache.set(T, G);
  return G;
}
