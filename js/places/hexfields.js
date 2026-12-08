// One set of fields for a hex. Every field is a rectangle of land that belongs to that
// field alone: none overlaps another, lies on water, crosses a road, track or river, or
// runs into the ground a town or village keeps for its houses. The hex view, the
// continent's close-up and the town maps all draw these same fields.
//
// Fields are long strips laid side by side along the roads and tracks near each place
// (the open fields of a village), then blocks of closes filling in around it, and a few
// small fields beside each lone farm. Coordinates are miles from the hex's middle.
import { makeRng } from '../gen/rng.js';
import { hexPlacePop, hexPlaceKind, clearRadius } from './size.js';
import { neighbors, HEX } from '../gen/hexgrid.js';

const M = 1609.34;
const HEX_R = 12 / Math.sqrt(3);
const GOOD = { plains: 3, grass: 2.5, beach: 1, forest: 1, hills: 0.8, swamp: 0.3, tundra: 0.3, desert: 0.1, mountain: 0.05, snow: 0 };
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
      places.push({ it, x: it.x, y: it.y, clear: clearRadius(s) / M, reach: quiet ? 0.35 : Math.max(0.8, Math.min(1.8, 0.7 + s.pop / 9000)), tries: quiet ? 8 : Math.min(80, 24 + s.pop / 300), big: true });
    } else if (it.seed) {
      const s = { tier: 'village', kind: hexPlaceKind(it), pop: hexPlacePop(it) };
      const reach = { village: 0.9, estate: 0.9, hamlet: 0.5, farm: 0 }[it.kind];
      places.push({ it, x: it.x, y: it.y, clear: clearRadius(s) / M, reach, tries: { village: 16, estate: 14, hamlet: 6, farm: 4 }[it.kind], farm: it.kind === 'farm' });
    } else places.push({ it, x: it.x, y: it.y, clear: 0.05, reach: 0, tries: 0 });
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
    if (s && s.x != null) places.push({ x: (s.x - hx.x) * MI, y: (s.y - hx.y) * MI, clear: clearRadius(s) / M, reach: 0, tries: 0 });
  }
  const goodAt = (x, y) => {
    const cx = Math.floor((x + hm.RAD) / hm.RES), cy = Math.floor((y + hm.RAD) / hm.RES);
    return cx < 0 || cy < 0 || cx >= hm.N || cy >= hm.N ? 0 : GOOD[hm.biome[cy * hm.N + cx]] || 0;
  };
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
          const len = rng.range(0.12, 0.32), c = rng.int(0, 3), luck = rng.next();
          if (luck > goodAt(x - uy * side * 0.1, y + ux * side * 0.1) / 1.6) continue;
          for (const h of [len, len * 0.6, 0.085]) {
            const f = { x: x - uy * side * (h / 2 + off), y: y + ux * side * (h / 2 + off), w: WIDE, h, rot, c };
            if (free(f)) { keep(f); break; }
          }
        }
      }
      t -= L;
    }
  }
  // Closes filling in around each place, and a few small fields beside each lone farm.
  for (const p of places) {
    for (let n = 0; n < p.tries; n++) {
      const a = rng.range(0, Math.PI * 2), small = p.farm ? 0.5 : p.reach < 0.6 ? 0.75 : 1;
      const w = rng.range(0.07, 0.16) * small, h = rng.range(0.05, 0.11) * small;
      const d = p.clear + h / 2 + (p.farm ? rng.range(0.005, 0.07) : rng.range(0.01, Math.max(0.12, p.reach * 0.7 - p.clear)));
      const f = { x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d, w, h, rot: a + Math.PI / 2 + rng.range(-0.25, 0.25), c: rng.int(0, 3) };
      if (rng.next() > goodAt(f.x, f.y) / 1.6) continue;
      if (free(f)) keep(f);
    }
  }
  for (const f of fields) { f.x = Math.round(f.x * 1e4) / 1e4; f.y = Math.round(f.y * 1e4) / 1e4; f.w = Math.round(f.w * 1e4) / 1e4; f.h = Math.round(f.h * 1e4) / 1e4; f.rot = Math.round(f.rot * 1e3) / 1e3; }
  return fields;
}
