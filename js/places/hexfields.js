// One set of fields for a hex. Every field is a piece of land that belongs to that field
// alone: none overlaps another, lies on water, crosses a road, track or river, or runs
// into the ground a town or village keeps for its houses. The hex view, the continent's
// close-up and the town maps all draw these same fields.
//
// Fields lie only on fertile ground (gen/fertility.js), and only within reach of a place
// whose people work them; fertile ground nobody lives near stays meadow and waste.
//
// They are not all square. How the land is cut up is the habit of the people who farm it
// and the lie of the ground: open fields in strips, crooked hedged closes, long lots
// running back from a road, terraces along a slope, paddies, flood basins, walled gardens,
// round hoed plots, clearings in the forest, raised beds, measured squares, wedges round
// a village. The systems are data (data/fields.json), each with what it needs and likes
// (gen/traits.js): a hex's people draw one for themselves, and each stretch of country a
// mile or so across keeps to it unless the ground there calls for another.
//
// A field is { x, y, w, h, rot, c }: a rectangle about its middle (miles from the hex's
// middle), c its crop's colour. One that is not a rectangle has poly as well, its true
// outline (a convex shape), and x, y, w, h, rot are then the box it was cut from, which
// town maps use to know roughly what ground is spoken for. k is its system's place in the
// table; n and d are the strips it is ploughed in and which way they run; u is what it is
// used for when that is not the plough (orchard, vineyard, paddock), and t the kind of tree
// or beast on it.
import { makeRng } from '../gen/rng.js';
import { hexPlacePop, hexPlaceKind, clearRadius } from './size.js';
import { neighbors, HEX } from '../gen/hexgrid.js';
import { FERTILE } from '../gen/fertility.js';
import { TABLES } from '../gen/tables.js';
import { landTraits, plus, offers, allowed, fit } from '../gen/traits.js';
import { CULTURES } from '../gen/culture.js';
import { produceFor } from '../gen/land.js';

export const FIELDS = TABLES.fields;
// What a plot may be used for besides the plough (the table's "uses"), in the table's
// order. Each says how it is drawn: as trees, as rows, or as a fence with beasts in it.
export const USE_KEYS = Object.keys(FIELDS.uses).filter((k) => FIELDS.uses[k] && typeof FIELDS.uses[k] === 'object');
const SYSTEMS = FIELDS.systems;

const M = 1609.34;
const HEX_R = 12 / Math.sqrt(3);
const RELIEF_M = 2400; // metres for one unit of world height
const inHex = (x, y) => { const ax = Math.abs(x), ay = Math.abs(y); return ax <= 5.99 && ay <= HEX_R - 0.012 - ax / Math.sqrt(3); };

export const fieldCorners = (f) => {
  const c = Math.cos(f.rot), s = Math.sin(f.rot), a = f.w / 2, b = f.h / 2;
  return [[-a, -b], [a, -b], [a, b], [-a, b]].map(([u, v]) => [f.x + u * c - v * s, f.y + u * s + v * c]);
};
// The outline a field is drawn with and judged by: its own shape where it has one.
export const fieldOutline = (f) => f.poly || fieldCorners(f);

// ---- Convex shapes.
const isConvex = (P) => {
  let sign = 0;
  for (let k = 0; k < P.length; k++) {
    const a = P[k], b = P[(k + 1) % P.length], c = P[(k + 2) % P.length];
    const cr = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(cr) < 1e-12) continue;
    if (sign && (cr > 0) !== (sign > 0)) return false;
    sign = cr > 0 ? 1 : -1;
  }
  return sign !== 0;
};
// Do two convex shapes overlap by more than tol? (Separating axes.)
function polysOverlap(A, B, tol) {
  for (const P of [A, B]) for (let k = 0; k < P.length; k++) {
    const a = P[k], b = P[(k + 1) % P.length];
    let nx = b[1] - a[1], ny = a[0] - b[0];
    const L = Math.hypot(nx, ny);
    if (L < 1e-12) continue;
    nx /= L; ny /= L;
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const [x, y] of A) { const d = x * nx + y * ny; if (d < a0) a0 = d; if (d > a1) a1 = d; }
    for (const [x, y] of B) { const d = x * nx + y * ny; if (d < b0) b0 = d; if (d > b1) b1 = d; }
    if (a1 - b0 < tol || b1 - a0 < tol) return false;
  }
  return true;
}
// Does a line from a to b pass within pad of a convex shape? (Separating axes again: the
// shape's sides, and the line's own two directions.)
function segHitsPoly(ax, ay, bx, by, P, pad) {
  const test = (nx, ny) => {
    let p0 = Infinity, p1 = -Infinity;
    for (const [x, y] of P) { const d = x * nx + y * ny; if (d < p0) p0 = d; if (d > p1) p1 = d; }
    const s0 = ax * nx + ay * ny, s1 = bx * nx + by * ny;
    return Math.min(s0, s1) - p1 > pad || p0 - Math.max(s0, s1) > pad; // apart on this axis
  };
  for (let k = 0; k < P.length; k++) {
    const a = P[k], b = P[(k + 1) % P.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L > 1e-12 && test((b[1] - a[1]) / L, (a[0] - b[0]) / L)) return false;
  }
  const L = Math.hypot(bx - ax, by - ay);
  if (L > 1e-12 && (test((by - ay) / L, (ax - bx) / L) || test((bx - ax) / L, (by - ay) / L))) return false;
  return true;
}
// Is a spot within r of a convex shape (or inside it)?
function discHitsPoly(x, y, r, P) {
  let sign = 0, inside = true, best = Infinity;
  for (let k = 0; k < P.length; k++) {
    const a = P[k], b = P[(k + 1) % P.length], dx = b[0] - a[0], dy = b[1] - a[1];
    const cr = dx * (y - a[1]) - dy * (x - a[0]);
    if (cr !== 0) { if (sign && (cr > 0) !== (sign > 0)) inside = false; sign = cr > 0 ? 1 : -1; }
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy));
  }
  return inside || best < r;
}
// A convex shape drawn in by d on every side (null if there is nothing left of it).
function inset(P, d) {
  const n = P.length;
  let area = 0;
  for (let k = 0; k < n; k++) { const a = P[k], b = P[(k + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
  const sg = area > 0 ? 1 : -1, lines = [];
  for (let k = 0; k < n; k++) {
    const a = P[k], b = P[(k + 1) % n], ex = b[0] - a[0], ey = b[1] - a[1], L = Math.hypot(ex, ey);
    if (L < 1e-9) return null;
    lines.push([a[0] - (ey / L) * sg * d, a[1] + (ex / L) * sg * d, ex, ey]);
  }
  const out = [];
  for (let k = 0; k < n; k++) {
    const [px, py, ex, ey] = lines[(k + n - 1) % n], [qx, qy, fx, fy] = lines[k], den = ex * fy - ey * fx;
    if (Math.abs(den) < 1e-12) return null;
    const t = ((qx - px) * fy - (qy - py) * fx) / den;
    out.push([px + ex * t, py + ey * t]);
  }
  let a2 = 0;
  for (let k = 0; k < n; k++) { const a = out[k], b = out[(k + 1) % n]; a2 += a[0] * b[1] - b[0] * a[1]; }
  return (a2 > 0) === (area > 0) && Math.abs(a2) > Math.abs(area) * 0.15 && isConvex(out) ? out : null;
}

// Do two fields overlap by more than tol? (Separating axes.)
export function fieldsOverlap(a, b, tol = 0) {
  if (a.poly || b.poly) return polysOverlap(fieldOutline(a), fieldOutline(b), tol);
  const ca = Math.cos(a.rot), sa = Math.sin(a.rot), cb = Math.cos(b.rot), sb = Math.sin(b.rot);
  const dx = b.x - a.x, dy = b.y - a.y;
  for (const [lx, ly] of [[ca, sa], [-sa, ca], [cb, sb], [-sb, cb]]) {
    const ra = (a.w / 2) * Math.abs(ca * lx + sa * ly) + (a.h / 2) * Math.abs(-sa * lx + ca * ly);
    const rb = (b.w / 2) * Math.abs(cb * lx + sb * ly) + (b.h / 2) * Math.abs(-sb * lx + cb * ly);
    if (Math.abs(dx * lx + dy * ly) > ra + rb - tol) return false;
  }
  return true;
}
// Does a line from a to b pass within pad of a field?
export function segHitsField(ax, ay, bx, by, f, pad = 0) {
  if (f.poly) return segHitsPoly(ax, ay, bx, by, f.poly, pad);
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
  if (f.poly) return discHitsPoly(x, y, r, f.poly);
  const c = Math.cos(f.rot), s = Math.sin(f.rot);
  const u = Math.abs((x - f.x) * c + (y - f.y) * s) - f.w / 2, v = Math.abs(-(x - f.x) * s + (y - f.y) * c) - f.h / 2;
  return Math.hypot(Math.max(0, u), Math.max(0, v)) < r;
};

// ---- What a field is ploughed in: the lines across it that part its strips, or (with no
// strips) a few furrows the long way of it. For a four-sided field the lines run from one
// side to the side opposite, so they fan as the field does; for any other shape they are
// cut straight across it. Each line is [x0, y0, x1, y1]; `keep` shortens a furrow so it
// stops short of the hedge.
export function fieldLines(P, n, along, keep = 1) {
  const out = [];
  if (n < 1) return out;
  if (P.length === 4) {
    // (along: the lines run the way of the field's first side, from its fourth to its second.)
    const [a, b, c, d] = along ? [P[0], P[3], P[1], P[2]] : [P[0], P[1], P[3], P[2]];
    for (let k = 1; k <= n; k++) {
      const t = k / (n + 1), x0 = a[0] + (b[0] - a[0]) * t, y0 = a[1] + (b[1] - a[1]) * t, x1 = c[0] + (d[0] - c[0]) * t, y1 = c[1] + (d[1] - c[1]) * t;
      const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
      out.push([mx + (x0 - mx) * keep, my + (y0 - my) * keep, mx + (x1 - mx) * keep, my + (y1 - my) * keep]);
    }
    return out;
  }
  // Any other shape: straight lines along its longest reach, cut off at its edge.
  let cx = 0, cy = 0, far = 0, ang = 0;
  for (const [x, y] of P) { cx += x / P.length; cy += y / P.length; }
  for (const [x, y] of P) { const d = Math.hypot(x - cx, y - cy); if (d > far) { far = d; ang = Math.atan2(y - cy, x - cx); } }
  const ux = Math.cos(ang), uy = Math.sin(ang);
  let lo = Infinity, hi = -Infinity;
  for (const [x, y] of P) { const v = -(x - cx) * uy + (y - cy) * ux; if (v < lo) lo = v; if (v > hi) hi = v; }
  for (let k = 1; k <= n; k++) {
    const v = lo + ((hi - lo) * k) / (n + 1), ox = cx - uy * v, oy = cy + ux * v;
    let t0 = -Infinity, t1 = Infinity, ok = true;
    for (let e = 0; e < P.length && ok; e++) {
      const p = P[e], q = P[(e + 1) % P.length], nx = q[1] - p[1], ny = p[0] - q[0];
      const den = ux * nx + uy * ny, num = (p[0] - ox) * nx + (p[1] - oy) * ny, inside = (cx - p[0]) * nx + (cy - p[1]) * ny;
      if (Math.abs(den) < 1e-12) { if ((num > 0) === (inside > 0) && num !== 0) ok = false; continue; }
      const t = num / den;
      if ((den > 0) === (inside > 0)) t0 = Math.max(t0, t); else t1 = Math.min(t1, t);
    }
    if (!ok || !(t1 > t0)) continue;
    const m = (t0 + t1) / 2, h = ((t1 - t0) / 2) * keep;
    out.push([ox + ux * (m - h), oy + uy * (m - h), ox + ux * (m + h), oy + uy * (m + h)]);
  }
  return out;
}
// Points in rows inside a convex outline: `apart` from each other, `in` from its edge,
// the rows running the way of `rot`. (The trees of an orchard, the beasts of a paddock.)
// If there would be more than `most`, they stand further apart, evenly.
export function plotRows(P, rot, apart, inFrom = 0, most = Infinity) {
  const c = Math.cos(rot), s = Math.sin(rot);
  let cx = 0, cy = 0, u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity, area = 0;
  for (const [x, y] of P) { cx += x / P.length; cy += y / P.length; }
  for (let k = 0; k < P.length; k++) {
    const [x, y] = P[k], q = P[(k + 1) % P.length], u = (x - cx) * c + (y - cy) * s, v = -(x - cx) * s + (y - cy) * c;
    u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    area += x * q[1] - q[0] * y;
  }
  area = Math.abs(area) / 2;
  const step = Math.max(apart, Number.isFinite(most) ? Math.sqrt(area / most) : 0), out = [];
  // (Inside, and at least `in` from every side.)
  const deep = (x, y) => {
    let sign = 0;
    for (let k = 0; k < P.length; k++) {
      const a = P[k], b = P[(k + 1) % P.length], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
      const d = (dx * (y - a[1]) - dy * (x - a[0])) / L;
      if (Math.abs(d) < inFrom) return false;
      if (sign && (d > 0) !== (sign > 0)) return false;
      sign = d > 0 ? 1 : -1;
    }
    return true;
  };
  const nu = Math.max(1, Math.floor((u1 - u0) / step)), nv = Math.max(1, Math.floor((v1 - v0) / step));
  const ou = (u1 - u0 - (nu - 1) * step) / 2, ov = (v1 - v0 - (nv - 1) * step) / 2;
  for (let j = 0; j < nv; j++) for (let k = 0; k < nu; k++) {
    const u = u0 + ou + k * step, v = v0 + ov + j * step, x = cx + u * c - v * s, y = cy + u * s + v * c;
    if (deep(x, y)) out.push([x, y]);
  }
  out.step = step; // (how far apart they came to stand)
  return out;
}

// How many lines a field is drawn with, and which way: its strips if it has them, else
// furrows the long way (about one to every `every` miles of its width).
export function fieldPlough(f, every = 0.022) {
  const long = f.w >= f.h;
  if (f.n) return { n: f.n - 1, along: f.d ? !long : long, keep: 1, strips: true };
  return { n: Math.max(1, Math.min(4, Math.round((long ? f.h : f.w) / every))), along: long, keep: 0.9, strips: false };
}

// How a people farm, as far as the tables know them: who they are, how they are
// settled, and what the place that this country feeds grows. (hm: the hex's detail, or
// just { culture, pattern }.)
export function farmTraits(world, hm, hx) {
  const K = CULTURES[hm.culture] || {}, give = [...(K.gives || []), ...(K.traits || [])];
  if (hm.pattern) give.push(`pattern:${hm.pattern}`);
  const town = world.settlements[hx.settlement >= 0 ? hx.settlement : hx.servedBy];
  for (const p of (town && town.produce) || []) give.push(`makes:${p}`);
  return plus(landTraits(hx), give);
}

function hullOf(P) {
  const pts = [...P].sort((a, b) => a[0] - b[0] || a[1] - b[1]), cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const p of pts) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (const p of pts.reverse()) { while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  const H = lo.slice(0, -1).concat(up.slice(0, -1));
  return H.length === P.length || H.length < 3 ? (H.length < 3 ? P : H) : H;
}
export function layoutFields(world, hm, i) {
  const rng = makeRng(`${world.seed}:fields:${i}`);
  const fields = [];
  // (In this district: the hex with its edges moved a little, places/cells.js; a field keeps
  // a few yards inside its bounds, as it did inside the hex's edge.)
  const own = (x, y) => { const p = hm.shifted ? hm.shifted(x, y) : [x, y]; return inHex(p[0], p[1]); };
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
      places.push({ it, x: it.x, y: it.y, clear: clearRadius(s) / M, reach: quiet ? 0.35 : Math.max(0.8, Math.min(1.8, 0.7 + s.pop / 9000)), village: !quiet });
    } else if (it.seed) {
      const s = { tier: 'village', kind: hexPlaceKind(it), pop: hexPlacePop(it) };
      // How far out its people go to their fields: a lone farm works the ground round it.
      const reach = it.rough ? 0 : { village: 0.9, estate: 0.9, hamlet: 0.5, farm: 0.3 }[it.kind];
      places.push({ it, x: it.x, y: it.y, clear: clearRadius(s) / M, reach, village: it.kind === 'village' });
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
    const o = n >= 0 ? world.hexes[n] : null;
    for (const id of (o && (o.places || (o.settlement >= 0 ? [o.settlement] : []))) || []) { const s = world.settlements[id]; if (s && s.x != null) places.push({ x: (s.x - hx.x) * MI, y: (s.y - hx.y) * MI, clear: clearRadius(s) / M, reach: 0 }); }
  }
  const free = (f) => {
    const cs = fieldOutline(f), n = cs.length;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, mx = 0, my = 0;
    for (const [x, y] of cs) {
      if (!own(x, y) || wet(x, y)) return false;
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); mx += x / n; my += y / n;
    }
    if (wet(mx, my)) return false;
    for (let k = 0; k < n; k++) if (wet((cs[k][0] + cs[(k + 1) % n][0]) / 2, (cs[k][1] + cs[(k + 1) % n][1]) / 2)) return false;
    for (const p of places) if (Math.abs(p.x - mx) < p.clear + 0.6 && discHitsField(p.x, p.y, p.clear, f)) return false;
    for (let iy = ci(y0); iy <= ci(y1); iy++) for (let ix = ci(x0); ix <= ci(x1); ix++) {
      const k = key(ix, iy);
      for (const [ax, ay, bx, by, pad] of shash.get(k) || []) if (segHitsField(ax, ay, bx, by, f, pad)) return false;
      for (const g of fhash.get(k) || []) if (fieldsOverlap(f, g, 0.001)) return false;
    }
    return true;
  };
  const keep = (f) => {
    const cs = fieldOutline(f);
    add(fhash, Math.min(...cs.map((c) => c[0])), Math.min(...cs.map((c) => c[1])), Math.max(...cs.map((c) => c[0])), Math.max(...cs.map((c) => c[1])), f);
    fields.push(f);
  };
  const farmed = places.filter((p) => p.reach > 0);
  const worked = (x, y) => farmed.some((p) => { const d = Math.hypot(x - p.x, y - p.y); return d <= p.reach && d >= p.clear; });

  // ---- The lie of the ground: how steep it is and which way the hill runs (from the
  // hex's own heights), and how near the river is.
  const eAt = (x, y) => {
    const gx = Math.max(0, Math.min(N - 1.001, (x + hm.RAD) / hm.RES - 0.5)), gy = Math.max(0, Math.min(N - 1.001, (y + hm.RAD) / hm.RES - 0.5));
    const x0 = Math.floor(gx), y0 = Math.floor(gy), fx = gx - x0, fy = gy - y0, E = hm.elev;
    return (E[y0 * N + x0] * (1 - fx) + E[y0 * N + x0 + 1] * fx) * (1 - fy) + (E[(y0 + 1) * N + x0] * (1 - fx) + E[(y0 + 1) * N + x0 + 1] * fx) * fy;
  };
  const slope = (x, y, d = 0.2) => {
    const gx = (eAt(x + d, y) - eAt(x - d, y)) / (2 * d), gy = (eAt(x, y + d) - eAt(x, y - d)) / (2 * d);
    return { grade: (Math.hypot(gx, gy) * RELIEF_M) / M, dir: Math.atan2(gy, gx) }; // dir: uphill
  };
  const riverNear = (x, y) => {
    let best = Infinity, dir = 0;
    for (const r of hm.rivers) for (let k = 1; k < r.pts.length; k++) {
      const [ax, ay] = r.pts[k - 1], [bx, by] = r.pts[k], dx = bx - ax, dy = by - ay;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      const d = Math.hypot(x - ax - t * dx, y - ay - t * dy);
      if (d < best) { best = d; dir = Math.atan2(dy, dx); }
    }
    return { d: best, dir };
  };

  // ---- How this country is farmed (data/fields.json). The people of the hex have a way
  // of their own, drawn by what they are and what their land is like; every stretch of
  // country a mile or so across then keeps to it, unless the ground there (a slope, the
  // river's bank, forest) suits another way much better.
  const CH = FIELDS.choice, REG = 1.2;
  const base = farmTraits(world, hm, hx);
  const steepOf = (grade) => Math.max(0, Math.min(1, (grade - CH.steep.from) / (CH.steep.full - CH.steep.from)));
  {
    let sum = 0;
    for (const [x, y] of hm.fertileSpots) sum += steepOf(slope(x, y).grade);
    base.steep = hm.fertileSpots.length ? sum / hm.fertileSpots.length : 0;
    base.waterside = hx.biome === 'swamp' || hx.lakeside || hx.river ? 1 : 0;
  }
  // (The draw is thrown once for a people in a province, not hex by hex: neighbours of
  // one people farm alike wherever their land and their way of settling are alike, and a
  // field system does not change at the edge of every hex.)
  const zone = hx.province >= 0 ? `p${hx.province}` : hx.realm >= 0 ? `r${hx.realm}` : `h${i}`;
  const ownRng = makeRng(`${world.seed}:farming:${hm.culture}:${zone}`), sysRng = makeRng(`${world.seed}:farming:${i}`);
  const sharp = (list) => list.map(([e, w]) => [e, Math.pow(w, CH.sharp ?? 1)]);
  const main = ownRng.weighted(sharp(offers(SYSTEMS, base, { base: CH.base, pull: CH.pull })));
  // (Their way on ordinary ground, for the stretches their own way cannot be used on: a
  // people of the terraces still farm the level valley floor.)
  const level = main.ground ? ownRng.weighted(sharp(offers(SYSTEMS, { ...base, steep: 0 }, { base: CH.base, pull: CH.pull, skip: (e) => e.ground }))) : main;
  const weigh = (e, ctx) => (e.weight ?? 3) * (CH.base + CH.pull * fit(e.likes, ctx));
  const regKey = (x, y) => Math.floor((x + 12) / REG) * 64 + Math.floor((y + 12) / REG);
  const regSys = new Map();
  const sysAt = (x, y) => {
    const q = regKey(x, y);
    if (!regSys.has(q)) {
      const cx = (Math.floor((x + 12) / REG) + 0.5) * REG - 12, cy = (Math.floor((y + 12) / REG) + 0.5) * REG - 12;
      const sl = slope(cx, cy, 0.3), rv = hm.rivers.length ? riverNear(cx, cy) : { d: Infinity, dir: 0 };
      // (Beside water: a river near, or the shore of a lake, or marsh all round.)
      let shore = hx.biome === 'swamp' || rv.d < CH.riverside;
      for (let q = 0; q < 8 && !shore; q++) shore = hm.isWet(cx + Math.cos(q * 0.785) * CH.riverside, cy + Math.sin(q * 0.785) * CH.riverside) && !hx.coastal;
      const here = { ...base, steep: steepOf(sl.grade), river: rv.d < CH.riverside ? 1 : 0, waterside: shore ? 1 : 0 };
      // The people's own way where the ground allows it, else their way on ordinary ground;
      // and only a way that answers to the ground of one stretch may take it from them.
      let top = allowed(main, here) ? main : level, ts = weigh(top, here) + CH.keep + sysRng.next() * CH.luck;
      for (const e of SYSTEMS) {
        if (!e.ground || e === top || !allowed(e, here)) continue;
        const sc = weigh(e, here) + sysRng.next() * CH.luck;
        if (sc > ts) { ts = sc; top = e; }
      }
      regSys.set(q, { sys: top, cx, cy, hill: sl.dir, river: rv });
    }
    return regSys.get(q);
  };
  const used = new Map();
  const note = (sys) => used.set(sys.key, (used.get(sys.key) || 0) + 1);
  const pick = (r) => r[0] + (r[1] - r[0]) * rng.next();
  const round4 = (v) => Math.round(v * 1e4) / 1e4;
  const centre = (P) => { let x = 0, y = 0; for (const p of P) { x += p[0] / P.length; y += p[1] / P.length; } return [x, y]; };

  // ---- Wedges round a village: ring on ring of fields that widen as they run out.
  for (const p of farmed) {
    if (!p.village || !own(p.x, p.y)) continue;
    const R = sysAt(p.x, p.y), S = R.sys.spokes;
    if (!S) continue;
    const turn = rng.range(0, Math.PI * 2);
    for (let r0 = p.clear + 0.03, ring = 0; r0 < p.reach * 0.95 && ring < 6; ring++) {
      const depth = pick(S.depth), r1 = Math.min(r0 + depth, p.reach), n = Math.max(6, Math.floor((2 * Math.PI * r0) / pick(S.wide)));
      for (let k = 0; k < n; k++) {
        const a0 = turn + ((k + 0) / n) * Math.PI * 2, a1 = turn + ((k + 1) / n) * Math.PI * 2, g0 = S.gap / 2 / r0, g1 = S.gap / 2 / r1;
        const far = r1 - rng.range(0, depth * 0.18); // ragged at the far end
        const P = [[p.x + Math.cos(a0 + g0) * r0, p.y + Math.sin(a0 + g0) * r0], [p.x + Math.cos(a1 - g0) * r0, p.y + Math.sin(a1 - g0) * r0], [p.x + Math.cos(a1 - g1) * far, p.y + Math.sin(a1 - g1) * far], [p.x + Math.cos(a0 + g1) * far, p.y + Math.sin(a0 + g1) * far]];
        const [mx, my] = centre(P), am = (a0 + a1) / 2;
        if (rng.next() < (S.skip || 0) || !own(mx, my) || hm.fertAt(mx, my) < FERTILE * 0.8 || sysAt(mx, my).sys !== R.sys) continue;
        const f = { x: mx, y: my, w: far - r0, h: 2 * far * Math.sin((a1 - a0) / 2), rot: am, c: rng.int(0, 3), poly: P, k: SYSTEMS.indexOf(R.sys) };
        if (free(f)) { keep(f); note(R.sys); }
      }
      r0 = r1 + S.gap;
    }
  }

  // ---- Strips side by side along every road and track within reach of a place, as wide
  // and as long as the people here cut them.
  const ways = hm.roads.map((r) => [r.pts, 0.012]).concat(hm.tracks.map((t) => [t, 0.008]));
  for (const [pts, off] of ways) {
    let t = rng.range(0, 0.085);
    for (let k = 1; k < pts.length; k++) {
      const [ax, ay] = pts[k - 1], [bx, by] = pts[k], L = Math.hypot(bx - ax, by - ay);
      if (L < 1e-6) continue;
      const ux = (bx - ax) / L, uy = (by - ay) / L, rot = Math.atan2(uy, ux);
      for (; t < L;) {
        const x = ax + ux * t, y = ay + uy * t;
        const sys = own(x, y) ? sysAt(x, y).sys : null, Wy = sys && sys.ways;
        const wide = Wy ? pick(Wy.wide) : 0.08;
        t += wide + 0.005;
        if (!Wy || !worked(x, y)) continue;
        for (const side of [1, -1]) {
          const len = pick(Wy.len), c = rng.int(0, 3), narrow = 1 - rng.next() * Wy.taper;
          if (hm.fertAt(x - uy * side * 0.1, y + ux * side * 0.1) < FERTILE * 0.8) continue; // poor ground is not ploughed
          for (const h of [len, len * 0.6, Math.max(0.085, Wy.len[0] * 0.6)]) {
            const f = { x: x - uy * side * (h / 2 + off), y: y + ux * side * (h / 2 + off), w: wide, h, rot, c, k: SYSTEMS.indexOf(sys) };
            // Good ground from the road to the strip's far end, or a shorter strip.
            if (hm.fertAt(f.x, f.y) < FERTILE * 0.8 || hm.fertAt(x - uy * side * (h + off), y + ux * side * (h + off)) < FERTILE * 0.6) continue;
            if (!free(f)) continue;
            // (A strip may be narrower at its far end than at the road: it is still inside
            // the ground it was given.)
            if (narrow < 0.97) {
              const cs = fieldCorners(f), nearFirst = side > 0, pull = (1 - narrow) / 2;
              const [p0, p1, p2, p3] = cs, mid = (a, b, u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
              f.poly = nearFirst ? [p0, p1, mid(p2, p3, pull), mid(p3, p2, pull)] : [mid(p0, p1, pull), mid(p1, p0, pull), p2, p3];
            }
            keep(f); note(sys);
            break;
          }
        }
      }
      t -= L;
    }
  }

  // ---- The rest of the fertile ground in reach, a stretch of country at a time. Each
  // stretch is cut into cells in rows; where good land is plentiful the fields are
  // bigger. The corners of the cells wander (so the closes are crooked), or the rows bend
  // together along the hill (terraces), or each cell holds one rounded plot; a corner
  // moves only where all four cells round it are fields, so no field can stray onto a
  // road, a river or a neighbour.
  const big = Math.max(1, Math.min(2, Math.sqrt(hm.fertileSqMi / 20)));
  const hasGood = new Set(hm.fertileSpots.map(([x, y]) => regKey(x, y)));
  for (let ry = -6; ry < 6; ry++) for (let rx = -5; rx < 5; rx++) {
    const cx = rx * REG + REG / 2, cy = ry * REG + REG / 2;
    const any = rng.range(0, Math.PI);
    if (!hasGood.has(regKey(cx, cy))) continue;
    const R = sysAt(cx, cy), sys = R.sys, B = sys.blocks;
    if (!B) continue;
    const rot = B.along === 'contour' ? R.hill + Math.PI / 2 : B.along === 'river' && R.river.d < 3 ? R.river.dir + Math.PI / 2 : any;
    const c = Math.cos(rot), sn = Math.sin(rot), scale = 1 + (big - 1) * (B.grow ?? 0.5);
    const bw = pick(B.w) * scale, bh = pick(B.h) * scale, span = REG * 0.75;
    // The lines between the columns and between the rows.
    const cut = (size) => { const out = [-span - rng.next() * size]; while (out[out.length - 1] < span) out.push(out[out.length - 1] + Math.max(0.012, size * (1 + B.vary * (rng.next() * 2 - 1)))); return out; };
    const xs = cut(bw), ys = cut(bh), nx = xs.length - 1, ny = ys.length - 1;
    const at = (lx, ly) => [cx + lx * c - ly * sn, cy + lx * sn + ly * c];
    const ok = new Uint8Array(nx * ny), tint = new Uint8Array(nx * ny);
    for (let j = 0; j < ny; j++) for (let k = 0; k < nx; k++) {
      const [x, y] = at((xs[k] + xs[k + 1]) / 2, (ys[j] + ys[j + 1]) / 2);
      tint[j * nx + k] = rng.int(0, 3);
      const drop = rng.next() < B.skip;
      if (drop || Math.abs(x - cx) > REG / 2 || Math.abs(y - cy) > REG / 2) continue; // each keeps to its own stretch
      if (hm.fertAt(x, y) < FERTILE || !worked(x, y)) continue;
      if (free({ x, y, w: xs[k + 1] - xs[k] - B.gap, h: ys[j + 1] - ys[j] - B.gap, rot })) ok[j * nx + k] = 1;
    }
    const isOk = (k, j) => k >= 0 && j >= 0 && k < nx && j < ny && ok[j * nx + k] === 1;
    // Where the corners stand.
    const phase = rng.range(0, 6.28), wavelen = rng.range(0.5, 0.9), V = new Array((nx + 1) * (ny + 1));
    for (let j = 0; j <= ny; j++) for (let k = 0; k <= nx; k++) {
      let lx = xs[k], ly = ys[j];
      const r1 = rng.next() * 2 - 1, r2 = rng.next() * 2 - 1;
      if (isOk(k - 1, j - 1) && isOk(k, j - 1) && isOk(k - 1, j) && isOk(k, j)) {
        const wx = Math.min(xs[k] - xs[k - 1], xs[k + 1] - xs[k]), wy = Math.min(ys[j] - ys[j - 1], ys[j + 1] - ys[j]);
        if (B.warp) { lx += r1 * B.warp * wx; ly += r2 * B.warp * wy; }
        if (B.wave) ly += Math.sin(phase + (xs[k] / wavelen) * 6.28) * B.wave * wy * 0.42 + r2 * wy * 0.06;
      }
      V[j * (nx + 1) + k] = [lx, ly];
    }
    for (let j = 0; j < ny; j++) for (let k = 0; k < nx; k++) {
      if (!ok[j * nx + k]) continue;
      const w = xs[k + 1] - xs[k] - B.gap, h = ys[j + 1] - ys[j] - B.gap, [x, y] = at((xs[k] + xs[k + 1]) / 2, (ys[j] + ys[j + 1]) / 2);
      const f = { x, y, w, h, rot, c: tint[j * nx + k], k: SYSTEMS.indexOf(sys) };
      if (B.shape === 'round') {
        // One rounded plot somewhere in the cell: an uneven ring of points about its middle.
        const size = pick(B.size), a = (w / 2) * size, b = (h / 2) * size, ox = (w / 2 - a) * (rng.next() * 2 - 1), oy = (h / 2 - b) * (rng.next() * 2 - 1), n = 11, turn = rng.range(0, 6.28);
        let P = [], lump = 1;
        for (let q = 0; q < n; q++) {
          lump = 1 - (B.blob || 0) * rng.next();
          const th = turn + (q / n) * 6.28;
          P.push(at((xs[k] + xs[k + 1]) / 2 + ox + Math.cos(th) * a * lump, (ys[j] + ys[j + 1]) / 2 + oy + Math.sin(th) * b * lump));
        }
        if (!isConvex(P)) { P = []; for (let q = 0; q < n; q++) { const th = turn + (q / n) * 6.28; P.push(at((xs[k] + xs[k + 1]) / 2 + ox + Math.cos(th) * a * 0.9, (ys[j] + ys[j + 1]) / 2 + oy + Math.sin(th) * b * 0.9)); } }
        const [mx, my] = centre(P);
        f.poly = P; f.x = mx; f.y = my; f.w = 2 * a; f.h = 2 * b;
      } else {
        // (A corner the cells round it could not share, at the edge of the fields or by a
        // road, is drawn in a little way into its own cell instead: still crooked, and
        // still on its own ground.)
        const home = [[xs[k], ys[j]], [xs[k + 1], ys[j]], [xs[k + 1], ys[j + 1]], [xs[k], ys[j + 1]]], inward = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
        const corners = [V[j * (nx + 1) + k], V[j * (nx + 1) + k + 1], V[(j + 1) * (nx + 1) + k + 1], V[(j + 1) * (nx + 1) + k]].map((p, q) => {
          const r1 = rng.next(), r2 = rng.next();
          if (!B.warp || p[0] !== home[q][0] || p[1] !== home[q][1]) return p;
          return [p[0] + inward[q][0] * r1 * B.warp * 0.8 * (w + B.gap), p[1] + inward[q][1] * r2 * B.warp * 0.8 * (h + B.gap)];
        });
        const moved = corners.some((p, q) => p[0] !== home[q][0] || p[1] !== home[q][1]);
        if (moved) {
          const P = inset(corners.map(([lx, ly]) => at(lx, ly)), B.gap / 2);
          if (P) { const [mx, my] = centre(P); f.poly = P; f.x = mx; f.y = my; }
        }
        if (B.strips) { f.n = rng.int(B.strips[0], B.strips[1]); if (Math.abs(w - h) < Math.max(w, h) * 0.35 && rng.chance(0.5)) f.d = 1; }
      }
      keep(f); note(sys);
    }
  }
  for (const f of fields) {
    f.x = round4(f.x); f.y = round4(f.y); f.w = round4(f.w); f.h = round4(f.h); f.rot = Math.round(f.rot * 1e3) / 1e3;
    if (f.poly) f.poly = f.poly.map(([x, y]) => [round4(x), round4(y)]);
  }
  // ---- What each field is used for (data/fields.json, "uses"). Not everything is under
  // the plough: a place that grows apples has orchards, one that makes wine has
  // vineyards, one that keeps cattle or horses has paddocks, each taking the share of the
  // place's land that its produce asks (data/produce.json, "plot"). A field belongs to
  // the place it is nearest, reckoned by how far that place's people walk to their work;
  // and each use takes the fields that suit it: orchards near the houses, vines on the
  // slope, paddocks by the water and on the poorer ground. Its own dice, thrown after the
  // fields are laid, so no field is moved by it.
  const USES = FIELDS.uses, PLOT = Object.fromEntries(TABLES.produce.filter((p) => p.plot).map((p) => [p.key, p.plot]));
  const useRng = makeRng(`${world.seed}:uses:${i}`), tally = {};
  {
    const produceOf = (p) => (p.it.kind === 'main' ? world.settlements[p.it.sid].produce || [] : p.it.seed ? produceFor(hx, makeRng(`${p.it.seed}:place`)) : []);
    const owners = farmed.filter((p) => p.it).map((p) => ({ p, list: [], makes: produceOf(p) }));
    for (const f of fields) {
      let best = null, bs = Infinity;
      for (const o of owners) { const d = Math.hypot(f.x - o.p.x, f.y - o.p.y) / o.p.reach; if (d < bs) { bs = d; best = o; } }
      if (!best) continue;
      f._d = Math.min(1, bs);
      best.list.push(f);
      // (A system that is all of one use: the herders' paddocks.)
      const sys = SYSTEMS[f.k];
      if (sys && sys.use) { f.u = sys.use; const beast = best.makes.map((k) => PLOT[k]).find((q) => q && q.use === sys.use && q.beast); if (beast) f.t = beast.beast; }
    }
    const sizeOf = (f) => f.w * f.h;
    for (const o of owners) {
      const want = {};
      for (const k of o.makes) { const q = PLOT[k]; if (q) { const w = (want[q.use] = want[q.use] || { share: 0, t: q.tree || q.beast || null }); w.share += q.share; } }
      const all = Object.values(want).reduce((a, w) => a + w.share, 0), scale = all > USES.most ? USES.most / all : 1;
      const land = o.list.reduce((a, f) => a + sizeOf(f), 0);
      for (const use of USE_KEYS) {
        const w = want[use], U = USES[use];
        if (!w || !o.list.length) continue;
        let left = land * w.share * scale;
        const ranked = o.list.filter((f) => !f.u).map((f) => {
          // (How the field lies is worked out once, whatever uses ask after it.)
          if (!f._lie) f._lie = [SYSTEMS[f.k] && SYSTEMS[f.k].key === 'terraces' ? 1 : steepOf(slope(f.x, f.y).grade), hm.rivers.length && riverNear(f.x, f.y).d < CH.riverside ? 1 : 0, Math.min(1, hm.fertAt(f.x, f.y))];
          const [terr, wet2, fert] = f._lie;
          return [f, U.near * (1 - f._d) + U.steep * terr + U.water * wet2 + U.poor * (1 - fert) + U.luck * useRng.next()];
        }).sort((a, b) => b[1] - a[1]);
        for (const [f] of ranked) {
          const a = sizeOf(f);
          if (left <= 0) break;
          if (a > left && useRng.next() > left / a) { left = 0; break; } // (the last one, by its chance)
          f.u = use; if (w.t) f.t = w.t;
          left -= a;
        }
      }
    }
    for (const f of fields) { delete f._d; delete f._lie; if (f.u) { delete f.n; delete f.d; tally[f.u] = (tally[f.u] || 0) + 1; } }
  }
  // What the hex is farmed in, for the telling of it: the people's own way, and every
  // way in use with how many fields it has.
  hm.farming = { main: main.key, pattern: hm.pattern || null, used: [...used.entries()].sort((a, b) => b[1] - a[1]).map(([k, n]) => ({ key: k, fields: n })), uses: tally, fields: fields.length };
  // (An outline is convex: one that chance has dented is given its hull.)
  for (const f of fields) if (f.poly && f.poly.length > 3) {
    const H = hullOf(f.poly);
    if (H.length === f.poly.length) continue; // it was convex already
    // (Drawn in a little about its middle, so that it does not lie over the neighbour that filled the dent.)
    const cx = H.reduce((a, p) => a + p[0], 0) / H.length, cy = H.reduce((a, p) => a + p[1], 0) / H.length;
    f.poly = H.map(([x, y]) => [cx + (x - cx) * 0.86, cy + (y - cy) * 0.86]); f.mended = true;
  }
  // (A last look: of two fields that still lie over one another, the later is not laid.)
  const gone = new Set();
  for (let a = 0; a < fields.length; a++) {
    if (gone.has(a)) continue;
    const f = fields[a];
    for (let b = a + 1; b < fields.length; b++) if (!gone.has(b) && Math.abs(f.x - fields[b].x) < 0.5 && Math.abs(f.y - fields[b].y) < 0.5 && fieldsOverlap(f, fields[b], 0.002)) gone.add(b);
  }
  if (gone.size) return fields.filter((f, k) => !gone.has(k));
  return fields;
}

// The small closes a town keeps for itself (places/city.js) are boxes { cx, cy, w, h, rot }
// in metres, each with the shape its people give a plot (plot: 'quad', 'round', 'strip',
// or 'rect'). This is the outline one is drawn with: always inside its own box, and the
// same every time it is asked for (it is worked out from where the close lies).
export function plotOutline(f) {
  const c = Math.cos(f.rot), s = Math.sin(f.rot), a = f.w / 2, b = f.h / 2;
  const at = (u, v) => [f.cx + u * c - v * s, f.cy + u * s + v * c];
  let h = (Math.imul(Math.round(f.cx * 7) | 0, 73856093) ^ Math.imul(Math.round(f.cy * 7) | 0, 19349663)) >>> 0;
  const r = () => { h = (Math.imul(h ^ (h >>> 15), 2246822507) + 0x9e3779b9) >>> 0; return (h >>> 8) / 16777216; };
  if (f.plot === 'round') {
    const out = [], turn = r() * 6.28;
    for (let k = 0; k < 12; k++) { const th = turn + (k / 12) * 6.28, q = 0.89 + 0.11 * r(); out.push(at(Math.cos(th) * a * q, Math.sin(th) * b * q)); }
    return out;
  }
  if (f.plot === 'quad') return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => at(u * a * (1 - 0.3 * r()), v * b * (1 - 0.3 * r())));
  if (f.plot === 'strip') { const t = 0.22 * r(), far = r() < 0.5; return far ? [at(-a, -b), at(a, -b * (1 - t)), at(a, b * (1 - t)), at(-a, b)] : [at(-a, -b * (1 - t)), at(a, -b), at(a, b), at(-a, b * (1 - t))]; }
  return [at(-a, -b), at(a, -b), at(a, b), at(-a, b)];
}

// The system of a key, and how a hex's farming is said in a line.
export const fieldSystem = (key) => SYSTEMS.find((s) => s.key === key);
export function farmingText(farming) {
  if (!farming || !farming.used.length) return '';
  const all = farming.used.reduce((a, u) => a + u.fields, 0);
  const told = farming.used.filter((u, k) => k === 0 || u.fields >= all * 0.08).slice(0, 3).map((u) => fieldSystem(u.key).name);
  // (And what is not under the plough, where there is enough of it to see: a field in forty or more.)
  const kept = Object.entries(farming.uses || {}).filter(([use, n]) => n >= Math.max(1, all / 40) && !(fieldSystem(farming.used[0].key).use === use)).sort((a, b) => b[1] - a[1]).map(([use]) => FIELDS.uses[use].name);
  return told.join('; ') + (kept.length ? `, with ${kept.length > 1 ? `${kept.slice(0, -1).join(', ')} and ${kept[kept.length - 1]}` : kept[0]}` : '');
}
