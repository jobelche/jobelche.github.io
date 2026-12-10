// Black ink on bleached parchment: the map drawn in one colour. Land is told apart by
// drawn symbols (trees, tufts, reeds, dots of sand, hills and peaks) instead of by tint;
// water is a pale wash of the same ink, with fine lines following the shore. This file
// holds what every ink layer shares, and nothing that needs a page (the tile worker
// loads it too): the paper and ink themselves, the mottling of the sheet, how far each
// bit of water is from land, and the tracing of a line through a field of numbers.
import { makeNoise } from '../gen/noise.js';
import { makeRng } from '../gen/rng.js';

// Which style the map is drawn in. Ink unless the reader has asked for colour.
export const theme = { ink: true };

export const PAPER = [246, 241, 229], INK = [24, 20, 16];
// Ink thinned with so much water (0 paper .. 1 full ink), as an [r, g, b].
export const wash = (k) => [PAPER[0] + (INK[0] - PAPER[0]) * k, PAPER[1] + (INK[1] - PAPER[1]) * k, PAPER[2] + (INK[2] - PAPER[2]) * k];
export const WATER = wash(0.1);             // the tint laid over sea and lake
export const UNKNOWN = [236, 227, 206];     // unbleached sheet, where nobody has mapped
export const css = (c, a = 1) => (a >= 1 ? `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})` : `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`);
export const ink = (a = 1) => css(INK, a);
export const paper = (a = 1) => css(PAPER, a);

// The sheet is not one flat tone: broad clouding and a finer mottle, the same wherever
// and however closely it is drawn. Returns a factor near 1 to multiply the paper by.
const pn = makeNoise(makeRng('parchment'));
export function paperAt(u, v) {
  return 1 + (pn.noise(u / 110, v / 110) - 0.5) * 0.04 + (pn.noise(u / 13 + 7, v / 13 + 3) - 0.5) * 0.022;
}

// A speck of grain for one pixel, about -1 to 1 of a shade: it keeps the slow clouding of
// the sheet from showing as bands when a picture of it is stretched.
export function grain(x, y) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (((h ^ (h >>> 16)) >>> 0) / 4294967296 - 0.5) * 2.4;
}

// How far out from land each cell of water lies, in map units (0 on land; capped), for
// the lines drawn round a shore. A two-pass chamfer over the terrain grid.
const shoreCache = new WeakMap();
export function shoreField(T) {
  let d = shoreCache.get(T.water);
  if (d) return d;
  const { W, H, CS } = T, N = W * H, FAR = 12;
  d = new Float32Array(N);
  for (let k = 0; k < N; k++) d[k] = T.water[k] ? FAR : 0;
  const A = 1, B = Math.SQRT2;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const k = y * W + x;
    if (!d[k]) continue;
    let m = d[k];
    if (x > 0) m = Math.min(m, d[k - 1] + A);
    if (y > 0) { m = Math.min(m, d[k - W] + A); if (x > 0) m = Math.min(m, d[k - W - 1] + B); if (x < W - 1) m = Math.min(m, d[k - W + 1] + B); }
    d[k] = m;
  }
  for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) {
    const k = y * W + x;
    if (!d[k]) continue;
    let m = d[k];
    if (x < W - 1) m = Math.min(m, d[k + 1] + A);
    if (y < H - 1) { m = Math.min(m, d[k + W] + A); if (x < W - 1) m = Math.min(m, d[k + W + 1] + B); if (x > 0) m = Math.min(m, d[k + W - 1] + B); }
    d[k] = m;
  }
  for (let k = 0; k < N; k++) d[k] *= CS;
  shoreCache.set(T.water, d);
  return d;
}
// Lines are drawn this far out from the shore (map units), each fainter than the last.
export const SHORE_LINES = [[2.3, 0.6], [4.6, 0.42], [7.6, 0.27]];

// Trace where a field of numbers crosses a level (marching squares, with the crossing
// found along each cell edge). vals holds (nx + 1) x (ny + 1) corner values, row by row;
// the cells are step wide, the first corner at (x0, y0). Each piece of line is handed to
// seg(x1, y1, x2, y2).
export function trace(vals, nx, ny, level, x0, y0, step, seg) {
  const row = nx + 1;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = j * row + i;
    const a = vals[k] - level, b = vals[k + 1] - level, c = vals[k + row + 1] - level, d = vals[k + row] - level;
    const code = (a > 0 ? 8 : 0) | (b > 0 ? 4 : 0) | (c > 0 ? 2 : 0) | (d > 0 ? 1 : 0);
    if (code === 0 || code === 15) continue;
    const X = x0 + i * step, Y = y0 + j * step;
    // Where the level is crossed on the top, right, bottom and left edges.
    const tx = X + (a / (a - b)) * step, ry = Y + (b / (b - c)) * step, bx = X + (d / (d - c)) * step, ly = Y + (a / (a - d)) * step;
    switch (code) {
      case 1: case 14: seg(X, ly, bx, Y + step); break;
      case 2: case 13: seg(bx, Y + step, X + step, ry); break;
      case 3: case 12: seg(X, ly, X + step, ry); break;
      case 4: case 11: seg(tx, Y, X + step, ry); break;
      case 6: case 9: seg(tx, Y, bx, Y + step); break;
      case 7: case 8: seg(X, ly, tx, Y); break;
      case 5: seg(X, ly, tx, Y); seg(bx, Y + step, X + step, ry); break;
      default: seg(tx, Y, X + step, ry); seg(X, ly, bx, Y + step); // 10
    }
  }
}

// ---- Any colour as ink ---------------------------------------------------------------
// The town and building maps were painted in colour. In ink they keep their drawing and
// lose their paint: every colour becomes the one ink, thinned by how light the colour
// was, so that dark outlines stay dark and roofs, streets and yards become pale washes.
// Grass and leaves, which are most of a map, are let go nearly to bare paper; water
// takes the tint water has on the country map.
function parseColor(col) {
  let m;
  if (col[0] === '#') {
    const h = col.slice(1);
    if (h.length === 3 || h.length === 4) return [parseInt(h[0] + h[0], 16), parseInt(h[1] + h[1], 16), parseInt(h[2] + h[2], 16), h.length === 4 ? parseInt(h[3] + h[3], 16) / 255 : 1];
    if (h.length === 6 || h.length === 8) return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1];
    return null;
  }
  if ((m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,/\s]+([\d.]+))?\s*\)$/.exec(col))) return [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]];
  if (col === 'white') return [255, 255, 255, 1];
  if (col === 'black') return [0, 0, 0, 1];
  return null;
}
// How much paper shows through (0 full ink .. 1 bare paper) for a colour.
function toneOf(r, g, b, line) {
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  if (b > r * 1.25 && b > g * 1.08) return 0.9;                       // water
  if (lum > 0.93) return 1;
  if (line && lum < 0.45) return lum * 0.85;                          // a drawn line of any dark colour is a pen line
  let t = lum < 0.22 ? lum * 1.2 : 0.68 + ((lum - 0.22) / 0.78) * 0.32;
  if (g > r * 1.04 && g > b * 1.08) t = Math.max(t, Math.min(0.98, 0.8 + lum * 0.28)); // grass and leaves
  return t;
}
const KEEP = new Set(['#ffd54a', '#2e7d32', 'rgba(255,213,74,.35)']); // the marks a reader makes on the map stay as they are
const toned = [new Map(), new Map()];
export function tone(col, line = false) {
  if (typeof col !== 'string' || KEEP.has(col)) return col;
  const memo = toned[line ? 1 : 0];
  let out = memo.get(col);
  if (out === undefined) {
    const c = parseColor(col);
    out = c ? css(wash(1 - toneOf(c[0], c[1], c[2], line)), c[3]) : col;
    if (memo.size > 5000) memo.clear();
    memo.set(col, out);
  }
  return out;
}
// The same for a picture's worth of pixels (an icon, say), in place.
export function tonePixels(data) {
  for (let o = 0; o < data.length; o += 4) {
    if (!data[o + 3]) continue;
    const k = 1 - toneOf(data[o], data[o + 1], data[o + 2]);
    data[o] = PAPER[0] + (INK[0] - PAPER[0]) * k; data[o + 1] = PAPER[1] + (INK[1] - PAPER[1]) * k; data[o + 2] = PAPER[2] + (INK[2] - PAPER[2]) * k;
  }
}

// Turn a canvas's pen to ink, or back: while it is on, whatever colour is asked for is
// set as its ink tone instead. (Done on the one context, not on every canvas there is.)
let fillDesc = null, strokeDesc = null;
export function inkPen(ctx, on) {
  // (Counted, so that a drawing inside another may each ask for the pen and hand it back.)
  ctx._inkPen = (ctx._inkPen || 0) + (on ? 1 : -1);
  if (!on) { if (ctx._inkPen <= 0) { ctx._inkPen = 0; delete ctx.fillStyle; delete ctx.strokeStyle; } return; }
  if (ctx._inkPen > 1) return;
  if (!fillDesc) {
    const proto = Object.getPrototypeOf(ctx);
    fillDesc = Object.getOwnPropertyDescriptor(proto, 'fillStyle'); strokeDesc = Object.getOwnPropertyDescriptor(proto, 'strokeStyle');
  }
  if (!fillDesc || !strokeDesc) return;
  Object.defineProperty(ctx, 'fillStyle', { configurable: true, enumerable: true, get() { return fillDesc.get.call(this); }, set(v) { fillDesc.set.call(this, tone(v)); } });
  Object.defineProperty(ctx, 'strokeStyle', { configurable: true, enumerable: true, get() { return strokeDesc.get.call(this); }, set(v) { strokeDesc.set.call(this, tone(v, true)); } });
}

