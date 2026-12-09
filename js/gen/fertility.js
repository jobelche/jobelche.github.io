// Fertile ground: where crops actually grow well. Most land is not.
//
// Good farmland is scarce and patchy. It is found on the flood plain of a river (silt
// and water, wider for a bigger river), and on pockets of good soil in open, level,
// well-watered country. The rest is heath, rough grazing, wood, marsh, stone or sand:
// people may herd, cut wood or hunt there, but they do not plough it.
//
// Everything that depends on farmland uses this one map: how many country folk a hex can
// feed, where its villages and farms stand, and where their fields are laid out.
// Coordinates are world map units; the answer runs from 0 (barren) to 1 (the best land),
// and FERTILE and above counts as fertile ground.
import { makeNoise } from './noise.js';
import { makeRng } from './rng.js';
import { makeSampler } from './sample.js';
import { riverLines } from './riverlines.js';
import { cellBiome } from './terrain.js';
import { HEX } from './hexgrid.js';

const MI = 12 / (HEX * Math.sqrt(3)); // miles per map unit
const M_PER_UNIT = MI * 1609.34;
export const FERTILE = 0.5;

// The most that each kind of country offers on its best soil. Forest and hill country has
// only clearings and valley bottoms; marsh, sand and stone next to nothing.
const BASE = { plains: 1, grass: 0.85, beach: 0.25, forest: 0.4, hills: 0.35, swamp: 0.12, tundra: 0.04, desert: 0, mountain: 0.03, snow: 0 };
const clamp = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const cache = new WeakMap();

export function makeFertility(T, seed) {
  if (cache.has(T)) return cache.get(T);
  const nz = makeNoise(makeRng(`${seed}:soil`)), at = makeSampler(T);

  // Rivers, looked up by where they are. A river's flood plain reaches further the bigger
  // the river: a brook's meadows a few hundred yards, a great river's a mile and more.
  const CELL = 3, hash = new Map(), key = (ix, iy) => ix * 8192 + iy;
  for (const r of riverLines(T, seed)) {
    const hw = r.w / 2 / M_PER_UNIT, reach = (0.1 + r.w / 280) / MI;
    for (let k = 1; k < r.pts.length; k++) {
      const [ax, ay] = r.pts[k - 1], [bx, by] = r.pts[k], pad = reach + hw;
      const seg = [ax, ay, bx, by, hw, reach];
      for (let iy = Math.floor((Math.min(ay, by) - pad) / CELL); iy <= Math.floor((Math.max(ay, by) + pad) / CELL); iy++)
        for (let ix = Math.floor((Math.min(ax, bx) - pad) / CELL); ix <= Math.floor((Math.max(ax, bx) + pad) / CELL); ix++) {
          const q = key(ix, iy);
          if (!hash.has(q)) hash.set(q, []);
          hash.get(q).push(seg);
        }
    }
  }
  // River silt: 1 on the bank, falling to 0 at the edge of the flood plain.
  const silt = (x, y) => {
    const list = hash.get(key(Math.floor(x / CELL), Math.floor(y / CELL)));
    if (!list) return 0;
    let best = 0;
    for (const [ax, ay, bx, by, hw, reach] of list) {
      const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L2));
      const v = 1 - (Math.hypot(x - ax - t * dx, y - ay - t * dy) - hw) / reach;
      if (v > best) best = v;
    }
    return best > 1 ? 1 : best;
  };
  // The ground itself, apart from any river: `soil` is how good the upland soil is here
  // (0 to 1), and `ease` how far the slope and the cold let river silt be farmed.
  const ground = (x, y) => {
    const S = at(x, y), e = S(T.elev);
    if (e <= 0) return { soil: 0, ease: 0 };
    const rain = S(T.rain), temp = S(T.temp), biome = cellBiome(e, rain, temp);
    const d = 0.4;
    const grade = (Math.hypot(Math.max(0, at(x + d, y)(T.elev)) - Math.max(0, at(x - d, y)(T.elev)), Math.max(0, at(x, y + d)(T.elev)) - Math.max(0, at(x, y - d)(T.elev))) / (2 * d)) * (2400 / M_PER_UNIT);
    const level = clamp(1 - (grade - 0.025) / 0.06); // easy up to a 1 in 40 slope, impossible past 1 in 12
    const warm = clamp((temp - 0.1) / 0.14);
    // Broad regions of good and poor soil, and patches a mile or two across within them.
    const region = nz.fbm(x / 30 + 7.3, y / 30 + 3.1, 3), patch = nz.fbm(x / 3.4 + 91.7, y / 3.4 + 17.9, 2);
    const good = clamp((region * 0.4 + patch * 0.6 - 0.542) / 0.09);
    const wet = clamp((rain - 0.16) / 0.16); // too dry to plough without a river
    return { soil: (BASE[biome] || 0) * good * wet * warm * level, ease: level * warm * (biome === 'mountain' || biome === 'snow' ? 0.3 : 1) };
  };
  const fert = (x, y) => {
    const g = ground(x, y);
    return Math.max(g.soil, silt(x, y) * g.ease);
  };
  const F = { at: fert, ground, silt };
  cache.set(T, F);
  return F;
}

// How much of each hex is fertile ground (hx.fertile, 0 to 1), from a lattice of spots.
export function measureFertility({ seed, hexes, terrain }) {
  const F = makeFertility(terrain, seed);
  for (const hx of hexes) {
    if (hx.water) { hx.fertile = 0; continue; }
    let n = 0, good = 0;
    for (let j = -9; j <= 9; j++) for (let i = -9; i <= 9; i++) {
      // A slanted lattice, so rows don't line up with rivers running east to west.
      const u = (i + (j & 1) * 0.5) * 0.75, v = j * 0.75; // miles from the middle
      const ax = Math.abs(u), ay = Math.abs(v);
      if (ax > 6 || ay > 6.93 - ax / Math.sqrt(3)) continue;
      n++;
      if (F.at(hx.x + u / MI, hx.y + v / MI) >= FERTILE) good++;
    }
    hx.fertile = n ? Math.round((good / n) * 100) / 100 : 0;
  }
}
