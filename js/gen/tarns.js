// Tarns: mountain lakes too small for the terrain grid (a few hundred yards across, in
// hollows the ice scooped out of high country).
//
// They are placed the way Minecraft places its structures: the map is cut into squares,
// each square gets at most one, and whether it has one, where exactly, and how big, all
// come from the world's seed and the square's own position, checked against the land
// there. Nothing is stored and nothing depends on what was looked at first, so the
// close-up map, a hex, a town and the road builder all find the same tarn in the same
// place, and a tarn costs nothing until someone looks at its square.
import { makeGround } from './ground.js';

const CELL = 4; // map units to a square (2.3 miles): one tarn at most in each
const SALT = 0x7a3f; // this feature's own number, so other features placed this way differ
const cache = new WeakMap();

function seedInt(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
// A number from 0 to 1 for a square, the seed and a counter (an integer hash).
function roll(seed, gx, gy, k) {
  let h = seed ^ Math.imul(gx + 0x9e37, 0x85ebca6b) ^ Math.imul(gy + 0x7f4a, 0xc2b2ae35) ^ Math.imul(k + SALT, 0x27d4eb2f);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

export function makeTarns(T, seed) {
  if (cache.has(T)) return cache.get(T);
  const ground = makeGround(T, seed), S = seedInt(`${seed}:tarns`);
  const GW = Math.ceil((T.W * T.CS) / CELL), GH = Math.ceil((T.H * T.CS) / CELL);
  const at = new Int32Array(GW * GH).fill(-1), list = [];
  for (let gy = 1; gy < GH - 1; gy++) for (let gx = 1; gx < GW - 1; gx++) {
    // The land in this square, from the terrain grid: high and cold enough to have held
    // ice (or the highest mountains anywhere), and not bone dry.
    const ci = Math.min(T.H - 1, Math.floor(((gy + 0.5) * CELL) / T.CS)) * T.W + Math.min(T.W - 1, Math.floor(((gx + 0.5) * CELL) / T.CS));
    const e = T.elev[ci];
    if (T.water[ci] || e < 0.36 || T.rain[ci] < 0.18 || !(e > 0.6 || T.temp[ci] < 0.42)) continue;
    if (roll(S, gx, gy, 0) > 0.11) continue;
    // A spot in the square, then downhill to the bottom of the nearest hollow.
    let x = (gx + 0.2 + 0.6 * roll(S, gx, gy, 1)) * CELL, y = (gy + 0.2 + 0.6 * roll(S, gx, gy, 2)) * CELL, z = ground.elev(x, y);
    for (let step = 0; step < 4; step++) {
      let bx = x, by = y, bz = z;
      for (let d = 0; d < 8; d++) { const u = x + Math.cos(d * 0.785) * 0.22, v = y + Math.sin(d * 0.785) * 0.22, w = ground.elev(u, v); if (w < bz) { bx = u; by = v; bz = w; } }
      if (bz === z) break;
      x = bx; y = by; z = bz;
    }
    // It must be a hollow (the ground round it stands higher), and stay inside its square.
    let ring = 0;
    for (let d = 0; d < 8; d++) ring += ground.elev(x + Math.cos(d * 0.785) * 0.5, y + Math.sin(d * 0.785) * 0.5);
    if (ring / 8 - z < 0.0016) continue;
    const r = 0.07 + 0.3 * roll(S, gx, gy, 3) ** 2; // 70 to 340 yards from middle to shore
    if (x - r * 1.5 < gx * CELL || x + r * 1.5 > (gx + 1) * CELL || y - r * 1.5 < gy * CELL || y + r * 1.5 > (gy + 1) * CELL) continue;
    if (T.water[Math.min(T.H - 1, Math.floor(y / T.CS)) * T.W + Math.min(T.W - 1, Math.floor(x / T.CS))]) continue;
    at[gy * GW + gx] = list.length;
    list.push({ x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000, r, squash: 0.65 + 0.35 * roll(S, gx, gy, 4), rot: roll(S, gx, gy, 5) * Math.PI, p1: roll(S, gx, gy, 6) * 6.283, p2: roll(S, gx, gy, 7) * 6.283 });
  }
  const tarns = {
    list,
    // Is there a tarn in the square this spot is in?
    near(u, v) { const gx = Math.floor(u / CELL), gy = Math.floor(v / CELL); return gx >= 0 && gy >= 0 && gx < GW && gy < GH && at[gy * GW + gx] >= 0; },
    // How far into a tarn a spot is: 0 on dry land, up to 1 at the middle of the water.
    // The shore is an uneven oval.
    at(u, v) {
      const gx = Math.floor(u / CELL), gy = Math.floor(v / CELL);
      if (gx < 0 || gy < 0 || gx >= GW || gy >= GH) return 0;
      const k = at[gy * GW + gx];
      if (k < 0) return 0;
      const t = list[k], dx = u - t.x, dy = v - t.y;
      if (Math.abs(dx) > t.r * 1.5 || Math.abs(dy) > t.r * 1.5) return 0;
      const c = Math.cos(t.rot), s = Math.sin(t.rot), a = dx * c + dy * s, b = (-dx * s + dy * c) / t.squash, th = Math.atan2(b, a);
      const d = Math.hypot(a, b) / (t.r * (1 + 0.16 * Math.sin(2 * th + t.p1) + 0.1 * Math.sin(3 * th + t.p2)));
      return d < 1 ? 1 - d * d : 0;
    },
    // The same, as a slope through the shore: 1 at the middle of the water, 0 at the
    // waterline, falling below 0 on the land beyond it; null where no tarn is near. (A
    // map that samples the water every few yards needs the shore to be a slope, not a
    // step, to find it where it is.)
    edge(u, v) {
      const gx = Math.floor(u / CELL), gy = Math.floor(v / CELL);
      if (gx < 0 || gy < 0 || gx >= GW || gy >= GH) return null;
      const k = at[gy * GW + gx];
      if (k < 0) return null;
      const t = list[k], dx = u - t.x, dy = v - t.y;
      if (Math.abs(dx) > t.r * 1.5 || Math.abs(dy) > t.r * 1.5) return null;
      const c = Math.cos(t.rot), s = Math.sin(t.rot), a = dx * c + dy * s, b = (-dx * s + dy * c) / t.squash, th = Math.atan2(b, a);
      return 1 - Math.hypot(a, b) / (t.r * (1 + 0.16 * Math.sin(2 * th + t.p1) + 0.1 * Math.sin(3 * th + t.p2)));
    },
  };
  cache.set(T, tarns);
  return tarns;
}
