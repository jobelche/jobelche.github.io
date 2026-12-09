// One set of fields for a hex. Every field is a rectangle of land that belongs to that
// field alone: none overlaps another, lies on water, crosses a road, track or river, or
// runs into the ground a town or village keeps for its houses. The hex view, the
// continent's close-up and the town maps all draw these same fields.
//
// Fields lie only on fertile ground (gen/fertility.js), and only within reach of a place
// whose people work them; fertile ground nobody lives near stays meadow and waste. They
// are long strips laid side by side along the roads and tracks near each place (the
// open fields of a village), then blocks of closes covering the rest of the good ground
// in reach, each stretch of country ploughed its own way. Coordinates are miles from
// the hex's middle.
import { makeRng } from '../gen/rng.js';
import { hexPlacePop, hexPlaceKind, clearRadius } from './size.js';
import { neighbors, HEX } from '../gen/hexgrid.js';
import { FERTILE } from '../gen/fertility.js';

const M = 1609.34;
const HEX_R = 12 / Math.sqrt(3);
const inHex = (x, y) => { const ax = Math.abs(x), ay = Math.abs(y); return ax <= 5.99 && ay <= HEX_R - 0.012 - ax / Math.sqrt(3); };

export const fieldCorners = (f) => {
  const c = Math.cos(f.rot), s = Math.sin(f.rot), a = f.w / 2, b = f.h / 2;
  return [[-a, -b], [a, -b], [a, b], [-a, b]].map(([u, v]) => [f.x + u * c - v * s, f.y + u * s + v * c]);
};
// Do two rectangles overlap by more than tol? (Separating axes.)
export function fieldsOverlap(a, b, tol = 0) {
  const ca = Math.cos(a.rot), sa = Math.sin(a.rot), cb = Math.cos(b.rot), sb = Math.sin(b.rot);
  const dx = b.x - a.x, dy = b.y - a.y;
  for (const [lx, ly] of [[ca, sa], [-sa, ca], [cb, sb], [-sb, cb]]) {
    const ra = (a.w / 2) * Math.abs(ca * lx + sa * ly) + (a.h / 2) * Math.abs(-sa * lx + ca * ly);
    const rb = (b.w / 2) * Math.abs(cb * lx + sb * ly) + (b.h / 2) * Math.abs(-sb * lx + cb * ly);
    if (Math.abs(dx * lx + dy * ly) > ra + rb - tol) return false;
  }
  return true;
}
// Does a line from a to b pass within pad of a rectangle?
export function segHitsField(ax, ay, bx, by, f, pad = 0) {
  const c = Math.cos(f.rot), s = Math.sin(f.rot);
  const u0 = (ax - f.x) * c + (ay - f.y) * s, v0 = -(ax - f.x) * s + (ay - f.y) * c;
  const du = (bx - f.x) * c + (by - f.y) * s - u0, dv = -(bx - f.x) * s + (by - f.y) * c - v0;
  const hw = f.w / 2 + pad, hh = f.h / 2 + pad;
  let t0 = 0, t1 = 1;
  for (const [p, q] of [[-du, u0 + hw], [du, hw - u0], [-dv, v0 + hh], [dv, hh - v0]]) {
    if (Math.abs(p) < 1e-12) { if (q < 0) return false; continue; }
    const t = q / p;
    if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; }
  }
  return true;
}
const discHitsField = (x, y, r, f) => {
  const c = Math.cos(f.rot), s = Math.sin(f.rot);
  const u = Math.abs((x - f.x) * c + (y - f.y) * s) - f.w / 2, v = Math.abs(-(x - f.x) * s + (y - f.y) * c) - f.h / 2;
  return Math.hypot(Math.max(0, u), Math.max(0, v)) < r;
};

export function layoutFields(world, hm, i) {
  const rng = makeRng(`${world.seed}:fields:${i}`);
  const fields = [];
  // Things looked up by where they are: half-mile squares.
  const CELL = 0.5, ci = (v) => Math.floor((v + 12) / CELL), key = (ix, iy) => ix * 4096 + iy;
  const fhash = new Map(), shash = new Map();
  const add = (map, x0, y0, x1, y1, v) => {
    for (let iy = ci(y0); iy <= ci(y1); iy++) for (let ix = ci(x0); ix <= ci(x1); ix++) {
      const k = key(ix, iy);
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(v);
    }
  };
  // Lines no field may cross: roads, tracks and rivers (with their banks).
  const line = (pts, pad) => {
    for (let k = 1; k < pts.length; k++) {
      const [ax, ay] = pts[k - 1], [bx, by] = pts[k];
      add(shash, Math.min(ax, bx) - pad, Math.min(ay, by) - pad, Math.max(ax, bx) + pad, Math.max(ay, by) + pad, [ax, ay, bx, by, pad]);
    }
  };
  for (const r of hm.roads) line(r.pts, 0.006);
  for (const t of hm.tracks) line(t, 0.004);
  for (const r of hm.rivers) line(r.pts, r.w / 2 + 0.012);
  // Places: the ground each keeps clear for itself, and how far out its people farm.
  const places = [];
  for (const it of hm.items) {
    if (it.kind === 'main') {
      const s = world.settlements[it.sid];
      const quiet = s.tier === 'fort' || s.kind === 'mining camp' || s.kind === 'guard post';
      places.push({ it, x: it.x, y: it.y, clear: clearRadius(s) / M, reach: quiet ? 0.35 : Math.max(0.8, Math.min(1.8, 0.7 + s.pop / 9000)) });
    } else if (it.seed) {
      const s = { tier: 'village', kind: hexPlaceKind(it), pop: hexPlacePop(it) };
      // How far out its people go to their fields: a lone farm works the ground round it.
      const reach = it.rough ? 0 : { village: 0.9, estate: 0.9, hamlet: 0.5, farm: 0.3 }[it.kind];
      places.push({ it, x: it.x, y: it.y, clear: clearRadius(s) / M, reach });
    } else places.push({ it, x: it.x, y: it.y, clear: 0.05, reach: 0 });
  }
  // Water: the hex's coarse grid first, then the exact waterline where the coast is near.
  const N = hm.N, coast = new Uint8Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (!hm.water[y * N + x]) continue;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < N && yy < N) coast[yy * N + xx] = 1; }
  }
  const wet = (x, y) => {
    if (hm.isWet(x, y)) return true;
    const cx = Math.floor((x + hm.RAD) / hm.RES), cy = Math.floor((y + hm.RAD) / hm.RES);
    return cx >= 0 && cy >= 0 && cx < N && cy < N && coast[cy * N + cx] === 1 && hm.wetness(x, y) > 0.49;
  };
  // A town just over the edge in the next hex keeps its own ground clear too.
  const hx = world.hexes[i], MI = 12 / (HEX * Math.sqrt(3));
  for (const n of neighbors(i)) {
    const o = n >= 0 ? world.hexes[n] : null, s = o && o.settlement >= 0 ? world.settlements[o.settlement] : null;
    if (s && s.x != null) places.push({ x: (s.x - hx.x) * MI, y: (s.y - hx.y) * MI, clear: clearRadius(s) / M, reach: 0 });
  }
  const free = (f) => {
    const cs = fieldCorners(f);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of cs) {
      if (!inHex(x, y) || wet(x, y)) return false;
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    }
    if (wet(f.x, f.y)) return false;
    for (let k = 0; k < 4; k++) if (wet((cs[k][0] + cs[(k + 1) & 3][0]) / 2, (cs[k][1] + cs[(k + 1) & 3][1]) / 2)) return false;
    for (const p of places) if (Math.abs(p.x - f.x) < p.clear + 0.4 && discHitsField(p.x, p.y, p.clear, f)) return false;
    for (let iy = ci(y0); iy <= ci(y1); iy++) for (let ix = ci(x0); ix <= ci(x1); ix++) {
      const k = key(ix, iy);
      for (const [ax, ay, bx, by, pad] of shash.get(k) || []) if (segHitsField(ax, ay, bx, by, f, pad)) return false;
      for (const g of fhash.get(k) || []) if (fieldsOverlap(f, g, 0.001)) return false;
    }
    return true;
  };
  const keep = (f) => {
    const cs = fieldCorners(f);
    add(fhash, Math.min(...cs.map((c) => c[0])), Math.min(...cs.map((c) => c[1])), Math.max(...cs.map((c) => c[0])), Math.max(...cs.map((c) => c[1])), f);
    fields.push(f);
  };
  const farmed = places.filter((p) => p.reach > 0);
  const worked = (x, y) => farmed.some((p) => { const d = Math.hypot(x - p.x, y - p.y); return d <= p.reach && d >= p.clear; });

  // Strips side by side along every road and track within reach of a place.
  const WIDE = 0.08, STEP = 0.085;
  const ways = hm.roads.map((r) => [r.pts, 0.012]).concat(hm.tracks.map((t) => [t, 0.008]));
  for (const [pts, off] of ways) {
    let t = rng.range(0, STEP);
    for (let k = 1; k < pts.length; k++) {
      const [ax, ay] = pts[k - 1], [bx, by] = pts[k], L = Math.hypot(bx - ax, by - ay);
      if (L < 1e-6) continue;
      const ux = (bx - ax) / L, uy = (by - ay) / L, rot = Math.atan2(uy, ux);
      for (; t < L; t += STEP) {
        const x = ax + ux * t, y = ay + uy * t;
        if (!inHex(x, y) || !worked(x, y)) continue;
        for (const side of [1, -1]) {
          const len = rng.range(0.12, 0.32), c = rng.int(0, 3);
          if (hm.fertAt(x - uy * side * 0.1, y + ux * side * 0.1) < FERTILE * 0.8) continue; // poor ground is not ploughed
          for (const h of [len, len * 0.6, 0.085]) {
            const f = { x: x - uy * side * (h / 2 + off), y: y + ux * side * (h / 2 + off), w: WIDE, h, rot, c };
            // Good ground from the road to the strip's far end, or a shorter strip.
            if (hm.fertAt(f.x, f.y) < FERTILE * 0.8 || hm.fertAt(x - uy * side * (h + off), y + ux * side * (h + off)) < FERTILE * 0.6) continue;
            if (free(f)) { keep(f); break; }
          }
        }
      }
      t -= L;
    }
  }
  // The rest of the fertile ground in reach: blocks of closes in neat field systems. Each
  // stretch of country a mile or so across is ploughed its own way. Where good land is
  // plentiful the fields are bigger.
  const big = Math.max(1, Math.min(2, Math.sqrt(hm.fertileSqMi / 20)));
  const BW = 0.11 * big, BH = 0.075 * big, REG = 1.2;
  const reg = (x, y) => Math.floor((x + 12) / REG) * 64 + Math.floor((y + 12) / REG);
  const hasGood = new Set(hm.fertileSpots.map(([x, y]) => reg(x, y)));
  for (let ry = -6; ry < 6; ry++) for (let rx = -5; rx < 5; rx++) {
    const cx = rx * REG + REG / 2, cy = ry * REG + REG / 2, rot = rng.range(0, Math.PI), c = Math.cos(rot), sn = Math.sin(rot);
    if (!hasGood.has(reg(cx, cy))) continue;
    const span = Math.ceil(REG / BH) + 1;
    for (let j = -span; j <= span; j++) for (let k = -span; k <= span; k++) {
      const lx = k * (BW + 0.004), ly = j * (BH + 0.004), x = cx + lx * c - ly * sn, y = cy + lx * sn + ly * c;
      if (Math.abs(x - cx) > REG / 2 || Math.abs(y - cy) > REG / 2) continue; // each keeps to its own stretch
      if (hm.fertAt(x, y) < FERTILE || !worked(x, y)) continue;
      const f = { x, y, w: BW, h: BH, rot, c: (k * 7 + j * 13 + rx * 3 + ry) & 3 };
      if (free(f)) keep(f);
    }
  }
  for (const f of fields) { f.x = Math.round(f.x * 1e4) / 1e4; f.y = Math.round(f.y * 1e4) / 1e4; f.w = Math.round(f.w * 1e4) / 1e4; f.h = Math.round(f.h * 1e4) / 1e4; f.rot = Math.round(f.rot * 1e3) / 1e3; }
  return fields;
}
