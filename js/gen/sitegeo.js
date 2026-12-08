// Where the water lies around each settlement, read from the world terrain, so that
// town maps put the sea, lake or river on the same side as the world map does.
// Angles are in map coordinates (x east, y south), like everything else.
import { HEX } from './hexgrid.js';
import { makeRng } from './rng.js';
import { makeWater } from '../render/detailtile.js';
import { riverLines, nearestRiver } from './riverlines.js';
import { makeSampler } from './sample.js';

const MI = 12 / (HEX * Math.sqrt(3)); // miles per map unit

// Where in its hex each settlement stands (s.x, s.y in map units): the one spot used on
// every level, from the continent down to the town. A river town stands on its river,
// a port at the water's edge, the rest near the middle of their hex on dry land.
export function siteSettlements({ seed, hexes, settlements, terrain: T }) {
  const wet = makeWater(T, seed);
  const lines = riverLines(T, seed);
  const riverDist = (x, y) => nearestRiver(lines, x, y, HEX).d * MI;
  const shoreDist = (x, y) => { // miles to the nearest water, by rings
    for (let r = 0.25; r <= 2; r += 0.25) for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      if (wet(x + (Math.cos(a) * r) / MI, y + (Math.sin(a) * r) / MI) > 0.5) return r;
    }
    return 9;
  };
  const at = makeSampler(T);
  const elev = (x, y) => Math.max(0, at(x, y)(T.elev));
  // The lie of the land at a spot: how far it stands above the land within two miles
  // (elevation units; 0.01 is about 24 m), how steep it is, and whether it faces the sun.
  const lie = (x, y) => {
    const r = 2 / MI, d = 0.25 / MI;
    let m = 0;
    for (let k = 0; k < 8; k++) { const a = k * 0.785; m += elev(x + Math.cos(a) * r, y + Math.sin(a) * r); }
    const gx = (elev(x + d, y) - elev(x - d, y)) / 0.5, gy = (elev(x, y + d) - elev(x, y - d)) / 0.5; // per mile
    return { rel: elev(x, y) - m / 8, slope: Math.hypot(gx, gy), sunny: -gy }; // falling to the south faces the sun
  };
  for (const s of settlements) {
    const hx = hexes[s.hex], rng = makeRng(`${seed}:site:${s.id}`);
    const fort = s.tier === 'fort' || s.kind === 'guard post', camp = s.kind === 'mining camp';
    let best = [hx.x, hx.y], bs = -Infinity;
    for (let k = 0; k < 160; k++) {
      const u = k ? rng.range(-4.5, 4.5) : 0, v = k ? rng.range(-4.5, 4.5) : 0;
      const x = hx.x + u / MI, y = hx.y + v / MI;
      if (wet(x, y) > 0.42) continue; // dry, with a little margin
      let sc = -Math.hypot(u, v) * 0.15;
      // Forts take the high ground; towns and villages sit low, in the valley or on its
      // edge, on gentle ground, and in hill country on the slope that faces the sun.
      const L = lie(x, y);
      if (fort) sc += L.rel * 2400 * 0.08; // metres above the land around
      else if (!camp) sc += -Math.max(0, L.rel) * 70 + Math.min(0, L.rel) * 10 - L.slope * 45 + Math.max(0, L.sunny) * 25;
      if (s.river && !fort) { const d = riverDist(x, y); sc -= Math.abs(d - 0.25) * 4; }
      if ((s.coastal || s.lakeside) && !fort) { const d = shoreDist(x, y); sc -= Math.abs(d - 0.3) * 2.5; }
      if (sc > bs) { bs = sc; best = [x, y]; }
    }
    s.x = Math.round(best[0] * 100) / 100; s.y = Math.round(best[1] * 100) / 100;
  }
}

export function siteGeometry({ hexes, settlements, terrain }) {
  const { W, H, CS, water, ocean, lake, rivers } = terrain;
  for (const s of settlements) {
    const hx = s.x != null ? { x: s.x, y: s.y } : hexes[s.hex];
    const R = HEX * 1.6;
    let sx = 0, sy = 0, lx = 0, ly = 0;
    const x0 = Math.max(0, Math.floor((hx.x - R) / CS)), x1 = Math.min(W - 1, Math.floor((hx.x + R) / CS));
    const y0 = Math.max(0, Math.floor((hx.y - R) / CS)), y1 = Math.min(H - 1, Math.floor((hx.y + R) / CS));
    for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
      const k = cy * W + cx;
      if (!water[k]) continue;
      const dx = (cx + 0.5) * CS - hx.x, dy = (cy + 0.5) * CS - hx.y, d = Math.hypot(dx, dy);
      if (d > R || d < 1e-6) continue;
      const w = 1 / (d + CS);
      if (lake[k]) { lx += (dx / d) * w; ly += (dy / d) * w; } else if (ocean[k]) { sx += (dx / d) * w; sy += (dy / d) * w; }
    }
    if (s.coastal && (sx || sy)) s.coastDir = Math.atan2(sy, sx);
    if (s.lakeside && (lx || ly)) s.lakeDir = Math.atan2(ly, lx);
    // River: the biggest river segment near the town gives its line and which side of
    // the town centre it passes.
    if (s.river) {
      let best = null, bd = Infinity;
      for (const seg of rivers) {
        const [ax, ay, bx, by, a] = seg;
        const mx = (ax + bx) / 2, my = (ay + by) / 2;
        const d = Math.hypot(mx - hx.x, my - hx.y);
        if (d > HEX * 1.2) continue;
        const score = d - Math.sqrt(a) * 2;
        if (score < bd) { bd = score; best = seg; }
      }
      if (best) {
        const [ax, ay, bx, by] = best;
        s.riverDir = Math.atan2(by - ay, bx - ax); // downstream
        // Signed distance of the town centre from the river line (+ = left of flow).
        const ux = Math.cos(s.riverDir), uy = Math.sin(s.riverDir);
        s.riverSide = Math.sign(-(hx.x - ax) * uy + (hx.y - ay) * ux) || 1;
      }
    }
  }
}
