// Ink on bleached parchment, coloured by hand: the map is a pen drawing, and land is told
// apart by drawn symbols (trees, tufts, reeds, dots of sand, hills and peaks), but the
// sheet has been washed and inked with a few pigments as old maps were: a thin wash of
// its own colour over the land, a clear blue on water, and coloured inks for what people
// built (red-brown roads, red towns, roofs and walls in the colour of their stuff). This
// file holds what every ink layer shares, and nothing that needs a page (the tile worker
// loads it too): the paper, the ink and the pigments, the mottling of the sheet, how far
// each bit of water is from land, and the tracing of a line through a field of numbers.
import { makeNoise } from '../gen/noise.js';
import { makeRng } from '../gen/rng.js';
import { TABLES } from '../gen/tables.js';

// Which style the map is drawn in. Ink unless the reader has asked for colour.
// (aerial: a town's own page, seen from the air: render/aerial.js. It is set only while
// that page is drawn, and the ink is off while it is.)
export const theme = { ink: true, aerial: false };

// The colours themselves are a table (data/inks.json), so the map can be made paler or
// richer, or a pigment changed, without touching the drawing:
//   paper, ink   the sheet and the pen          unknown  unbleached sheet, where nobody has mapped
//   water        the wash on water: at the shore, and far out to sea
//   keep         how much of a thing's own colour comes through the pen, by what it is:
//                land (grass, leaves, the ground itself) a little, what is built more
//   pigments     the coloured inks and paints     marks  which pigment each kind of mark is drawn in
const P = TABLES.inks;
export const PAPER = P.paper, INK = P.ink, UNKNOWN = P.unknown;
export const WATER = P.water.shore, DEEP = P.water.deep;
export const KEEP = P.keep, PIGMENT = P.pigments, MARK = P.marks, SYMBOLS = P.symbols, READER = P.reader;
// Ink thinned with so much water (0 paper .. 1 full ink), as an [r, g, b].
export const wash = (k) => [PAPER[0] + (INK[0] - PAPER[0]) * k, PAPER[1] + (INK[1] - PAPER[1]) * k, PAPER[2] + (INK[2] - PAPER[2]) * k];
export const css = (c, a = 1) => (a >= 1 ? `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})` : `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`);
export const ink = (a = 1) => css(INK, a);
export const paper = (a = 1) => css(PAPER, a);
// The reader's own marks (data/inks.json, "reader"): the line and the finer line of what is
// picked out, the tint under them, and the ring round the home town's hex. They are the
// same on every map, in ink, in paint and from the air.
export const MARKED = { line: css(READER.select), thin: css(READER.select, READER.inner), tint: css(READER.select, READER.tint), home: css(READER.home) };
// What is picked out, marked as by hand: `trace(inset)` draws its outline, drawn in by
// `inset` (in the map's own units) for the finer line inside; `px` is one pixel.
// (`tint` is how much of the tint is laid, 0 to 1: a thing that fills the page is tinted less.)
export function handMark(ctx, px, trace, tint = 1) {
  ctx.save();
  ctx.lineJoin = 'round'; ctx.setLineDash([]);
  if (tint > 0) { const was = ctx.globalAlpha; ctx.globalAlpha = was * Math.min(1, tint); ctx.fillStyle = MARKED.tint; ctx.beginPath(); trace(0); ctx.fill(); ctx.globalAlpha = was; }
  ctx.strokeStyle = MARKED.line; ctx.lineWidth = 1.8 * px; ctx.beginPath(); trace(0); ctx.stroke();
  ctx.strokeStyle = MARKED.thin; ctx.lineWidth = 0.9 * px; ctx.beginPath(); trace(3.4 * px); ctx.stroke();
  ctx.restore();
}

// ---- Colour on the sheet ---------------------------------------------------------------
const clamp8 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
const lumOf = (c) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
// The sheet's own warmth: how far each of its channels stands from plain grey.
const PAPER_HUE = PAPER.map((v) => v - lumOf(PAPER));
// A tone taking on so much (k) of a colour's hue, its lightness left as it was. The hue
// is reckoned from the sheet's, as far as the sheet shows through the tone (t, 0 full
// ink .. 1 bare paper): so cream paint on the cream sheet stays the sheet, and grey
// paint comes out a little cooler than it, as it would.
export function tinted(base, c, k, t = 1) {
  const L = lumOf(c);
  return [clamp8(base[0] + (c[0] - L - PAPER_HUE[0] * t) * k), clamp8(base[1] + (c[1] - L - PAPER_HUE[1] * t) * k), clamp8(base[2] + (c[2] - L - PAPER_HUE[2] * t) * k)];
}
// A wash of a colour on the sheet: the paper stained so far (k) toward it, and the stain
// a little purer than the paint was (thinned paint loses its grey first).
export function washOf(c, k = KEEP.land) {
  const L = lumOf(c), p = k * 0.7;
  return [clamp8(PAPER[0] + (c[0] - PAPER[0]) * k + (c[0] - L - PAPER_HUE[0]) * p), clamp8(PAPER[1] + (c[1] - PAPER[1]) * k + (c[1] - L - PAPER_HUE[1]) * p), clamp8(PAPER[2] + (c[2] - PAPER[2]) * k + (c[2] - L - PAPER_HUE[2]) * p)];
}
// The wash on water so deep (0 at the shore .. 1 far out).
export const waterAt = (d) => [WATER[0] + (DEEP[0] - WATER[0]) * d, WATER[1] + (DEEP[1] - WATER[1]) * d, WATER[2] + (DEEP[2] - WATER[2]) * d];
// Colours that are already the map's own (a pigment, the water wash) go through the pen
// as they are.
const OWN = new Set();
export const raw = (colour) => { if (OWN.size > 4000) OWN.clear(); OWN.add(colour); return colour; };
export const water = (a = 1) => raw(css(WATER, a));
// A mark's pigment: by the name of the mark (a road, a river: data/inks.json "marks") or
// of the pigment itself.
const pig = (name) => PIGMENT[MARK[name]] || PIGMENT[name] || INK;
// A pigment as paint (for filling a shape); as a coloured ink (for a line: the pigment
// darkened with a little black, so that a thin line of it still reads); and thinned to a
// wash (for filling something large or pale).
export const paint = (name, a = 1) => raw(css(pig(name), a));
export const dyeRgb = (name, mix = 0.78) => { const p = pig(name); return [INK[0] + (p[0] - INK[0]) * mix, INK[1] + (p[1] - INK[1]) * mix, INK[2] + (p[2] - INK[2]) * mix]; };
export const dye = (name, a = 1, mix = 0.78) => raw(css(dyeRgb(name, mix), a));
export const stain = (name, k = 0.3, a = 1) => raw(css(washOf(pig(name), k), a));
// The same colours for the page's own style sheet (the map key is drawn there), as
// custom properties: --ink-road, --ink-place ... one for each kind of mark.
export function cssVars() {
  const out = { '--ink': css(INK), '--ink-paper': css(PAPER), '--ink-water': css(WATER) };
  for (const name of Object.keys(MARK)) if (PIGMENT[MARK[name]]) { out[`--ink-${name}`] = css(dyeRgb(name)); out[`--paint-${name}`] = css(pig(name)); }
  return out;
}
// Any colour thinned to a wash on the sheet (its own transparency dropped).
export const washed = (colour, k = KEEP.land) => { const c = parseColor(colour); return raw(css(c ? washOf(c, k) : PAPER)); };
// Ink laid so heavily (0 .. 1) with the hue of a colour in it: a wall's stone or brick.
export function hued(weight, colour, keep = KEEP.built, a = 1) {
  const c = parseColor(colour);
  return raw(css(c ? tinted(wash(weight), c, keep, 1 - weight) : wash(weight), a));
}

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
// most of their paint is washed out: every colour becomes ink thinned by how light the
// colour was, so that dark outlines stay dark and roofs, streets and yards become pale
// washes, and then each takes back part of its own hue (KEEP). Grass and leaves, which
// are most of a map, are let go nearly to bare paper with only a breath of green; what
// is built keeps more; water takes the wash water has on the country map.
export function parseColor(col) {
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
const MARKS = new Set(Object.values(MARKED)); // the marks a reader makes on the map stay as they are
const isWater = (r, g, b) => b > r * 1.25 && b > g * 1.08;
const isLeaf = (r, g, b) => g > r * 1.04 && g > b * 1.08;
// How much of its own colour a thing keeps: grass and leaves a little, the rest (which
// on a town map is what people built: roofs, streets, walls, wharves) more.
const keepOf = (r, g, b) => (isLeaf(r, g, b) ? KEEP.land : KEEP.built);
const toned = [new Map(), new Map()];
export function tone(col, line = false) {
  if (typeof col !== 'string' || MARKS.has(col) || OWN.has(col)) return col;
  const memo = toned[line ? 1 : 0];
  let out = memo.get(col);
  if (out === undefined) {
    const c = parseColor(col);
    // (All water takes the one wash, so that a town's water meets the country's without a seam.)
    const t = c ? toneOf(c[0], c[1], c[2], line) : 1;
    out = !c ? col : isWater(c[0], c[1], c[2]) ? css(WATER, c[3]) : css(tinted(wash(1 - t), c, keepOf(c[0], c[1], c[2]), t), c[3]);
    if (memo.size > 5000) memo.clear();
    memo.set(col, out);
  }
  return out;
}
// The same for a picture's worth of pixels (an icon, say), in place.
export function tonePixels(data) {
  for (let o = 0; o < data.length; o += 4) {
    if (!data[o + 3]) continue;
    const r = data[o], g = data[o + 1], b = data[o + 2];
    if (isWater(r, g, b)) { data[o] = WATER[0]; data[o + 1] = WATER[1]; data[o + 2] = WATER[2]; continue; }
    const t = toneOf(r, g, b), c = tinted(wash(1 - t), [r, g, b], keepOf(r, g, b), t);
    data[o] = c[0]; data[o + 1] = c[1]; data[o + 2] = c[2];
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

