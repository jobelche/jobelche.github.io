// The ink map's land: drawn symbols in place of colour. Trees for forest (firs in the
// cold, palms in the wet heat), bushes on dry plains, tufts on grassland, reeds over
// water lines for swamp, dots for sand with dunes in the desert, snow stars, humps for
// hills, and mountains that grow into snow-capped peaks.
//
// Each symbol is drawn once, small, with a pen's unevenness, and stamped wherever it is
// wanted. Where they stand is fixed to the land: a grid of spots that halves its spacing
// each time the map is zoomed to twice the size, every coarser grid's spots kept in the
// finer one, and the new spots brought in a few at a time. So a wood stays about as
// thickly drawn at any zoom, and no tree moves when the map does.
import { cellBiome } from '../gen/terrain.js';
import { hexAt } from '../gen/hexgrid.js';
import { townSize } from '../places/size.js';
import { makeLand } from './detailtile.js';
import { ink, paper, dye, stain, SYMBOLS } from './ink.js';
import { TABLES } from '../gen/tables.js';

const D = 11;           // screen pixels: symbols stand about twice this far apart
const TILE_CELLS = 16;  // spots along one side of a cached tile
const KTOP = 8;         // the coarsest grid has cells of 2^8 map units
const KMIN = -5;        // and the finest, of 1/32 (about thirty yards)

function mulberry(a) {
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
// Three numbers in 0..1 for a spot of the grid.
function hash3(k, i, j) {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k + 64, 974634777);
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  const a = (h >>> 0) / 4294967296;
  h = Math.imul(h ^ 0x9e3779b9, 2246822519); h ^= h >>> 15;
  const b = (h >>> 0) / 4294967296;
  h = Math.imul(h ^ 0x85ebca6b, 3266489917); h ^= h >>> 14;
  return [a, b, (h >>> 0) / 4294967296];
}

// ---- The pen ------------------------------------------------------------------------
// Each symbol is penned in ink that leans toward its own pigment (green for trees, brown
// for rock) and the shape inside the line is given a thin wash of it, where it used to be
// wiped back to bare paper: which pigment, and how strongly, is in data/inks.json
// ("symbols"). LINE and FILL are set for the symbol being drawn.
let LINE = ink(), FILL = paper();
function tintFor(name) {
  const kind = SYMBOLS.kinds[name];
  LINE = kind ? dye(kind, 1, SYMBOLS.line) : ink();
  FILL = kind ? stain(kind, SYMBOLS.fill) : paper();
}
const fillPaper = (g) => { g.fillStyle = FILL; g.fill(); };
const pen = (g, w = 0.95) => { g.lineWidth = w; g.strokeStyle = LINE; g.stroke(); };

function dots(g, rng, x, y, n, rx, ry, r0, r1) {
  g.fillStyle = LINE;
  for (let k = 0; k < n; k++) {
    const a = rng() * 6.283, d = Math.sqrt(rng());
    g.beginPath(); g.arc(x + Math.cos(a) * d * rx, y + Math.sin(a) * d * ry, r0 + rng() * (r1 - r0), 0, 6.3); g.fill();
  }
}
// A crown of leaves: a ring of lobes, each drawn whole and the middle wiped clean.
function crown(g, rng, cx, cy, r, n) {
  const ph = rng() * 6.283;
  for (let k = 0; k < n; k++) {
    const a = ph + (k / n) * 6.283;
    g.beginPath(); g.arc(cx + Math.cos(a) * r * 0.56, cy + Math.sin(a) * r * 0.5, r * (0.5 + rng() * 0.12), 0, 6.3); fillPaper(g); pen(g, 0.9);
  }
  g.beginPath(); g.arc(cx, cy, r * 0.67, 0, 6.3); fillPaper(g);
}
function broadleaf(g, rng, x, y, s) {
  const h = (9 + rng() * 1.5) * s, r = (3.9 + rng() * 0.6) * s;
  g.beginPath(); g.moveTo(x - 0.1, y); g.lineTo(x + 0.15, y - h + r); pen(g, 1.05);
  crown(g, rng, x, y - h + r * 0.25, r, 6);
  g.beginPath(); g.arc(x + r * 0.1, y - h + r * 0.3, r * 0.52, 0.2, 1.3); pen(g, 0.8);
  g.beginPath(); g.arc(x - r * 0.3, y - h + r * 0.05, r * 0.3, 0.6, 1.6); pen(g, 0.7);
}
function fir(g, rng, x, y, s) {
  const h = (12 + rng() * 2) * s, w = (3.9 + rng() * 0.5) * s, tiers = 3;
  const tip = (t) => [(w * (t + 0.35)) / (tiers + 0.35), y - h + ((h - 2 * s) * t) / tiers];
  g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - 2.4 * s); pen(g, 1.05);
  g.beginPath(); g.moveTo(x, y - h);
  for (let t = 1; t <= tiers; t++) { const [xo, yy] = tip(t); g.lineTo(x + xo, yy); if (t < tiers) g.lineTo(x + xo * 0.48, yy - 0.5 * s); }
  for (let t = tiers; t >= 1; t--) { const [xo, yy] = tip(t); if (t < tiers) g.lineTo(x - xo * 0.48, yy - 0.5 * s); g.lineTo(x - xo, yy); }
  g.closePath(); fillPaper(g); pen(g, 0.95);
  g.beginPath();
  for (let t = 1; t <= tiers; t++) { const [xo, yy] = tip(t); g.moveTo(x + 0.25, yy - 2.5 * s * (t === 1 ? 0.75 : 1)); g.lineTo(x + xo * 0.7, yy - 0.4 * s); }
  pen(g, 0.75);
}
function palm(g, rng, x, y, s) {
  const tx = x + (rng() - 0.3) * 2.2 * s, ty = y - (9.5 + rng() * 2) * s;
  g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + (tx - x) * 0.2 + 1.2 * s, y - 5 * s, tx, ty); pen(g, 1.15);
  g.beginPath();
  for (const a of [-2.9, -2.35, -1.8, -1.3, -0.75, -0.2, 0.35]) {
    const L = (4.6 + rng() * 1.2) * s;
    g.moveTo(tx, ty); g.quadraticCurveTo(tx + Math.cos(a) * L * 0.65, ty + Math.sin(a) * L * 0.9 - 0.9 * s, tx + Math.cos(a) * L, ty + Math.sin(a) * L * 0.75 + 2.1 * s);
  }
  pen(g, 0.9);
}
function bush(g, rng, x, y, s) {
  for (const [dx, dy, k] of [[-2.5, -2.0, 1], [2.4, -1.9, 0.95], [-0.1, -3.3, 1.12]]) {
    g.beginPath(); g.arc(x + dx * s, y + dy * s, 2.3 * s * k * (0.92 + rng() * 0.16), 0, 6.3); fillPaper(g); pen(g, 0.9);
  }
  g.beginPath(); g.arc(x, y - 2.1 * s, 2.3 * s, 0, 6.3); fillPaper(g);
  g.beginPath(); g.moveTo(x - 1 * s, y - 0.2); g.lineTo(x - 1.2 * s, y + 1.1 * s); g.moveTo(x + 0.9 * s, y - 0.2); g.lineTo(x + 1.1 * s, y + 1 * s); pen(g, 0.8);
  g.beginPath(); g.arc(x + 0.5 * s, y - 2.2 * s, 1.5 * s, 0.3, 1.4); pen(g, 0.7);
}
function tuft(g, rng, x, y, s) {
  const n = 3 + (rng() < 0.4 ? 1 : 0);
  g.beginPath();
  for (let k = 0; k < n; k++) {
    const f = k / (n - 1) - 0.5;
    g.moveTo(x + f * 2.2 * s, y); g.quadraticCurveTo(x + f * 3.2 * s, y - 2.4 * s, x + f * 6.5 * s + (rng() - 0.5) * 0.8, y - (3.8 + rng() * 2 - Math.abs(f) * 1.6) * s);
  }
  pen(g, 0.9);
}
function reed(g, rng, x, y, s) {
  g.beginPath(); g.moveTo(x - 5.6 * s, y); g.lineTo(x + 5.6 * s, y); g.moveTo(x - 3.2 * s, y + 2.3 * s); g.lineTo(x + 1.4 * s, y + 2.3 * s); g.moveTo(x + 3 * s, y + 2.3 * s); g.lineTo(x + 4.8 * s, y + 2.3 * s); pen(g, 0.8);
  for (const dx of [-2.4, 0.1, 2.5]) {
    const lean = (rng() - 0.5) * 1.6, h = (5 + rng() * 2.2) * s, X = x + dx * s;
    g.beginPath(); g.moveTo(X, y); g.lineTo(X + lean, y - h); pen(g, 0.85);
    g.beginPath(); g.moveTo(X + lean, y - h); g.lineTo(X + lean * 1.15, y - h - 1.7 * s); pen(g, 1.7);
  }
}
function dune(g, rng, x, y, s) {
  const c = (rng() - 0.5) * 2;
  g.beginPath(); g.moveTo(x - 7 * s, y + 0.4); g.quadraticCurveTo(x - 2 * s + c, y - 5.4 * s, x + 2.2 * s + c, y - 2.6 * s); g.quadraticCurveTo(x + 4.6 * s, y - 1 * s, x + 7.2 * s, y + 0.5); pen(g, 0.9);
  g.beginPath(); g.moveTo(x + 0.3 * s + c, y - 3.9 * s); g.quadraticCurveTo(x - 0.3 * s, y - 1.6 * s, x - 2 * s, y + 0.3); pen(g, 0.75);
  dots(g, rng, x + 3.6 * s, y + 0.6, 4, 3 * s, 1.1 * s, 0.4, 0.62);
}
function star(g, x, y, r) {
  g.beginPath();
  for (const a of [Math.PI / 2, Math.PI / 6, -Math.PI / 6]) { g.moveTo(x - Math.cos(a) * r, y - Math.sin(a) * r); g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
  pen(g, 0.8);
}
// Where a bent line stands at a given height.
const xAt = (pts, y) => {
  for (let k = 1; k < pts.length; k++) {
    const [ax, ay] = pts[k - 1], [bx, by] = pts[k];
    if ((y >= ay && y <= by) || (y <= ay && y >= by)) return ax + ((bx - ax) * (y - ay)) / (by - ay || 1);
  }
  return pts[pts.length - 1][0];
};
function hill(g, rng, x, y, s) {
  const w = (7.2 + rng() * 1.6) * s, h = (4.8 + rng() * 1.4) * s, lean = (rng() - 0.5) * 2 * s;
  const P = [[x - w, y + 0.4], [x - w * 0.55 + lean, y - h * 1.2], [x + w * 0.3 + lean, y - h * 1.36], [x + w, y + 0.4]];
  g.beginPath(); g.moveTo(P[0][0], P[0][1]); g.bezierCurveTo(P[1][0], P[1][1], P[2][0], P[2][1], P[3][0], P[3][1]); fillPaper(g); pen(g, 1);
  // The flank away from the light, ticked.
  const at = (t) => { const m = 1 - t; return [m * m * m * P[0][0] + 3 * m * m * t * P[1][0] + 3 * m * t * t * P[2][0] + t * t * t * P[3][0], m * m * m * P[0][1] + 3 * m * m * t * P[1][1] + 3 * m * t * t * P[2][1] + t * t * t * P[3][1]]; };
  g.beginPath();
  for (const t of [0.58, 0.7, 0.82]) { const [bx, by] = at(t), L = Math.min(2.6 * s, (y - by) * 0.75); if (L > 0.8) { g.moveTo(bx - 0.5 * s, by + 0.9 * s); g.lineTo(bx - 0.5 * s - L * 0.55, by + 0.9 * s + L); } }
  pen(g, 0.72);
}
// A small outcrop: bare rock between the mountains.
function rock(g, rng, x, y, s) {
  const top = 4 + rng() * 1.2;
  const shape = () => { g.beginPath(); g.moveTo(x - 3.8 * s, y + 0.3); g.lineTo(x - 1.5 * s, y - 3.3 * s); g.lineTo(x + 0.1 * s, y - 1.5 * s); g.lineTo(x + 1.6 * s, y - top * s); g.lineTo(x + 4 * s, y + 0.3); };
  shape(); fillPaper(g); shape(); pen(g, 0.9);
  g.beginPath(); g.moveTo(x + 1.9 * s, y - (top - 1.3) * s); g.lineTo(x + 2.7 * s, y - 0.5 * s); g.moveTo(x - 1.1 * s, y - 2.1 * s); g.lineTo(x - 0.5 * s, y - 0.4 * s); pen(g, 0.7);
}
function mountain(g, rng, x, y, s, snow) {
  const w = (8.5 + rng() * 2) * s, h = (12 + rng() * 3) * s;
  const A = [x + (rng() - 0.6) * 2.4 * s, y - h];
  const left = [[x - w, y + 0.5], [x - w * (0.42 + rng() * 0.1), y - h * (0.46 + rng() * 0.1)], A];
  const right = [A, [x + w * (0.4 + rng() * 0.12), y - h * (0.44 + rng() * 0.12)], [x + w * (0.92 + rng() * 0.12), y + 0.5]];
  const outline = () => { g.beginPath(); g.moveTo(left[0][0], left[0][1]); g.lineTo(left[1][0], left[1][1]); g.lineTo(A[0], A[1]); g.lineTo(right[1][0], right[1][1]); g.lineTo(right[2][0], right[2][1]); };
  // The snow line: a ragged edge across the mountain. The cap above it is left white.
  let line = null;
  if (snow) {
    const yy = y - h * 0.64, x0 = xAt(left, yy), x1 = xAt(right, yy), n = 5;
    line = [];
    for (let k = 0; k <= n; k++) line.push([x0 + ((x1 - x0) * k) / n, yy + (k % 2 ? 1.5 : -0.9) * s + (rng() - 0.5) * 0.8]);
  }
  outline(); fillPaper(g);
  if (line) { g.save(); outline(); g.clip(); g.beginPath(); g.moveTo(A[0], A[1] - 2); line.forEach(([px, py]) => g.lineTo(px, py)); g.closePath(); g.fillStyle = paper(); g.fill(); g.restore(); }
  outline(); pen(g, 1.1);
  // The spur running down from the summit, and the face beyond it hatched in shadow.
  const spur = [A, [A[0] + 1.4 * s, y - h * 0.68], [A[0] + 0.1 * s, y - h * 0.38], [A[0] + 1.7 * s, y - h * 0.05]];
  g.beginPath(); spur.forEach(([px, py], k) => (k ? g.lineTo(px, py) : g.moveTo(px, py))); pen(g, 0.8);
  const top = snow ? 0.42 : 0.16;
  g.beginPath();
  for (let k = 0; k < 6; k++) {
    const t = top + ((0.94 - top) * (k + 0.5)) / 6, yy = y - h * (1 - t), rx = xAt(spur, yy), sx = xAt(right, yy);
    if (sx - rx > 1.2) { g.moveTo(rx + 0.6 * s, yy); g.lineTo(rx + (sx - rx) * 0.74, yy + (1.5 + t * 1.3) * s); }
  }
  pen(g, 0.72);
  if (line) { g.beginPath(); line.forEach(([px, py], k) => (k ? g.lineTo(px, py) : g.moveTo(px, py))); pen(g, 0.8); }
}

// ---- The sheet of symbols ----------------------------------------------------------
// name: [width, height, anchor x, anchor y, variants, draw(g, rng)], in screen pixels;
// the anchor is the spot on the ground the symbol stands on.
const KINDS = {
  trees: [24, 22, 12, 18, 4, (g, r) => { broadleaf(g, r, -4.8 + r(), -2.6, 0.86); broadleaf(g, r, 4.4 + r() * 0.8, -1.7, 0.9); broadleaf(g, r, -0.4 + r() * 0.8, 1.4, 1); }],
  tree: [13, 18, 6.5, 15.5, 3, (g, r) => broadleaf(g, r, 0, 0, 1)],
  firs: [22, 24, 11, 20, 4, (g, r) => { fir(g, r, -4.6 + r(), -2.4, 0.84); fir(g, r, 4.3 + r() * 0.8, -1.5, 0.9); fir(g, r, -0.3 + r() * 0.8, 1.5, 1); }],
  fir: [12, 19, 6, 17, 3, (g, r) => fir(g, r, 0, 0, 1)],
  palms: [24, 22, 12, 19, 3, (g, r) => { palm(g, r, -4.5, -1.6, 0.85); palm(g, r, 3.6, 0.8, 1); }],
  // (Woods by their climate: birch among the firs of the north, the flat-topped pines and
  // dark cypresses of the warm dry hills, the great trees of the hot wet forest, the lone
  // thorn of the hot grassland. Each is a tree of a town drawn for the map: formAt.)
  birches: [24, 25, 12, 21, 4, (g, r) => { formAt(g, r, 'birch', -5, -2.4, 0.86); fir(g, r, 4.4 + r() * 0.8, -1.6, 0.84); formAt(g, r, 'birch', -0.2 + r() * 0.8, 1.5, 1); }],
  birch: [13, 20, 6.5, 18, 3, (g, r) => formAt(g, r, 'birch', 0, 0, 1)],
  groves: [26, 22, 13, 18.5, 4, (g, r) => { formAt(g, r, 'umbrella', -5.2, -2.2, 0.8); formAt(g, r, 'cypress', 5.4 + r() * 0.6, -1.4, 0.72); formAt(g, r, 'round', 0.2 + r() * 0.8, 1.6, 0.92); }],
  cypress: [10, 22, 5, 20, 3, (g, r) => formAt(g, r, 'cypress', 0, 0, 0.95)],
  jungle: [28, 24, 14, 20, 4, (g, r) => { formAt(g, r, 'tall', -6, -2.4, 0.9); palm(g, r, 6, -1.2, 0.85); formAt(g, r, 'banyan', 0 + r() * 0.8, 1.6, 0.9); }],
  acacia: [16, 17, 8, 15, 3, (g, r) => formAt(g, r, 'umbrella', 0, 0, 0.9)],
  bush: [13, 10, 6.5, 7.5, 3, (g, r) => bush(g, r, 0, 0, 1)],
  tuft: [11, 9, 5.5, 7.5, 4, (g, r) => tuft(g, r, 0, 0, 1)],
  reed: [15, 15, 7.5, 10, 3, (g, r) => reed(g, r, 0, 0, 1)],
  sand: [16, 11, 8, 5.5, 4, (g, r) => dots(g, r, 0, 0, 7, 6.6, 4.2, 0.45, 0.75)],
  beach: [16, 9, 8, 4.5, 3, (g, r) => dots(g, r, 0, 0, 11, 6.8, 3.2, 0.36, 0.58)],
  dune: [20, 11, 10, 8, 3, (g, r) => dune(g, r, 0, 0, 1)],
  salt: [16, 10, 8, 5, 3, (g, r) => { dots(g, r, 0, 0, 4, 6, 3.4, 0.4, 0.6); g.beginPath(); for (const dx of [-3.5, 2.5]) { const yy = (r() - 0.5) * 4; g.moveTo(dx - 1.4, yy - 1.2); g.lineTo(dx, yy + 0.4); g.lineTo(dx + 1.4, yy - 1.2); } pen(g, 0.7); }],
  snow: [16, 11, 7, 7, 3, (g, r) => { star(g, -1.8, -2.6, 2.3); if (r() < 0.65) star(g, 3.6, -0.4, 1.5); dots(g, r, 0.8, 0.6, 2, 5, 1.6, 0.38, 0.55); }],
  tundra: [14, 9, 7, 6.5, 3, (g, r) => { tuft(g, r, -1.5, 0, 0.72); dots(g, r, 3, -0.6, 3, 2.6, 1.8, 0.38, 0.56); }],
  rock: [12, 9, 6, 7.5, 4, (g, r) => rock(g, r, 0, 0, 1)],
  hill: [22, 12, 11, 10, 4, (g, r) => hill(g, r, 0, 0, 1)],
  mount: [26, 21, 13, 19, 4, (g, r) => mountain(g, r, 0, 0, 1, false)],
  crag: [34, 26, 17, 24, 4, (g, r) => { mountain(g, r, -7, -1.2, 0.82, false); mountain(g, r, 2.5, 0, 1.22, false); }],
  peak: [42, 33, 21, 31, 4, (g, r) => { mountain(g, r, -9.5, -1.4, 0.95, r() < 0.5); mountain(g, r, 3, 0, 1.52, true); }],
};
// A kind is not drawn closer together than this (map units), however far in the map
// is zoomed: a mountain stands for a mountain, not for every hundred yards of one.
const CLOSEST = { trees: 0.12, tree: 0.12, firs: 0.12, fir: 0.12, palms: 0.12, birches: 0.12, birch: 0.12, groves: 0.12, cypress: 0.12, jungle: 0.12, acacia: 0.2, bush: 0.12, tuft: 0.1, reed: 0.12, sand: 0.06, beach: 0.04, dune: 0.6, salt: 0.1, snow: 0.14, tundra: 0.2, rock: 0.12, hill: 0.8, mount: 1.6, crag: 2, peak: 2.6 };

let sheet = null;
function makeSheet(dpr) {
  const Z = Math.max(1, Math.min(3, Math.round(dpr * 2) / 2)), PAD = 2;
  let x = PAD, y = PAD, rowH = 0;
  const WIDE = 512, at = {};
  const names = Object.keys(KINDS);
  for (const name of names) {
    const [w, h, , , n] = KINDS[name];
    at[name] = [];
    for (let v = 0; v < n; v++) {
      if (x + w + PAD > WIDE) { x = PAD; y += rowH + PAD; rowH = 0; }
      at[name].push([x, y]); x += w + PAD; rowH = Math.max(rowH, h);
    }
  }
  const c = document.createElement('canvas');
  c.width = WIDE * Z; c.height = (y + rowH + PAD) * Z;
  const g = c.getContext('2d');
  g.scale(Z, Z); g.lineCap = 'round'; g.lineJoin = 'round';
  const sprites = {};
  for (const name of names) {
    const [w, h, ax, ay, , draw] = KINDS[name];
    sprites[name] = at[name].map(([sx, sy], v) => {
      g.save(); g.beginPath(); g.rect(sx, sy, w, h); g.clip(); g.translate(sx + ax, sy + ay);
      tintFor(name);
      draw(g, mulberry(names.indexOf(name) * 97 + v * 13 + 5));
      g.restore();
      return { sx: sx * Z, sy: sy * Z, sw: w * Z, sh: h * Z, w, h, ax, ay };
    });
  }
  return { canvas: c, sprites, Z };
}
function getSheet(dpr) {
  if (!sheet || sheet.dpr !== dpr || !sheet.canvas.width) { sheet = makeSheet(dpr); sheet.dpr = dpr; }
  return sheet;
}
// One symbol as a little picture, for the map key.
export function symbolImage(name, v = 0) {
  const sh = getSheet(2), sp = sh.sprites[name][v % sh.sprites[name].length];
  const c = document.createElement('canvas');
  c.width = sp.sw; c.height = sp.sh;
  c.getContext('2d').drawImage(sh.canvas, sp.sx, sp.sy, sp.sw, sp.sh, 0, 0, sp.sw, sp.sh);
  return { url: c.toDataURL(), w: sp.w, h: sp.h };
}

// ---- A town's trees ------------------------------------------------------------------
// In a town's own map every tree is drawn, each where it stands, in the same pen as the
// map's woods: but one drawing stamped a thousand times is seen at once for what it is,
// so each kind of tree comes in several forms and each form in several hands (which, and
// how many, is in data/marks.json, "trees"). Every one stands on its foot at (0, 0) with
// the middle of its crown TREE_MID above it and its crown about TREE_CROWN across the
// half, so that any of them can stand for a tree of a given size.
export const TREE_CROWN = 4.2, TREE_MID = 6.2;
// A crown that is not round: its lobes set round an oval, the middle wiped clean.
function crownOval(g, rng, cx, cy, rx, ry, n) {
  const ph = rng() * 6.283, rr = (rx + ry) / 2;
  for (let k = 0; k < n; k++) {
    const a = ph + (k / n) * 6.283;
    g.beginPath(); g.arc(cx + Math.cos(a) * rx * 0.56, cy + Math.sin(a) * ry * 0.52, rr * (0.46 + rng() * 0.12), 0, 6.3); fillPaper(g); pen(g, 0.9);
  }
  g.beginPath(); g.ellipse(cx, cy, rx * 0.68, ry * 0.68, 0, 0, 6.3); fillPaper(g);
}
const trunk = (g, x0, y0, x1, y1, w = 1.05) => { g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); pen(g, w); };
const shadeIn = (g, cx, cy, r, from = 0.2, to = 1.3, w = 0.8) => { g.beginPath(); g.arc(cx, cy, r, from, to); pen(g, w); };
const TREE_FORMS = {
  // -- broadleaves
  round: (g, r) => { const q = 3.9 + r() * 0.6, lean = (r() - 0.5) * 0.8; trunk(g, 0, 0, lean, -TREE_MID + q * 0.6); crown(g, r, lean, -TREE_MID, q, 5 + Math.floor(r() * 3)); shadeIn(g, lean + q * 0.1, -TREE_MID + q * 0.05, q * 0.52); shadeIn(g, lean - q * 0.3, -TREE_MID - q * 0.2, q * 0.3, 0.6, 1.6, 0.7); },
  tall: (g, r) => { const rx = 3 + r() * 0.5, ry = 4.9 + r() * 0.6; trunk(g, 0, 0, 0.1, -TREE_MID + ry * 0.5); crownOval(g, r, 0, -TREE_MID - 0.8, rx, ry, 6 + Math.floor(r() * 2)); shadeIn(g, 0.3, -TREE_MID - 0.6, rx * 0.6, 0.1, 1.4); if (r() < 0.6) shadeIn(g, -0.4, -TREE_MID - 2.6, rx * 0.4, 0.5, 1.7, 0.7); },
  spreading: (g, r) => { const rx = 5.2 + r() * 0.6, ry = 3.2 + r() * 0.4; trunk(g, 0, 0, 0, -TREE_MID + ry * 0.7, 1.2); trunk(g, 0, -2.2, -1.6 - r(), -TREE_MID + ry * 0.4, 0.8); trunk(g, 0, -2.4, 1.5 + r(), -TREE_MID + ry * 0.4, 0.8); crownOval(g, r, 0, -TREE_MID - 0.3, rx, ry, 7 + Math.floor(r() * 2)); shadeIn(g, 0.8, -TREE_MID - 0.1, ry * 0.7, 0.2, 1.2); shadeIn(g, -2.2, -TREE_MID - 0.3, ry * 0.45, 0.5, 1.5, 0.7); },
  tiered: (g, r) => { const q = 3.8 + r() * 0.4, up = 2.5 + r() * 0.4; trunk(g, 0, 0, 0, -TREE_MID + q * 0.6); crown(g, r, 0, -TREE_MID + 1, q, 6); crown(g, r, 0.2 * (r() - 0.5), -TREE_MID - q * 0.75, up, 5); shadeIn(g, 0.4, -TREE_MID + 1.2, q * 0.5); shadeIn(g, 0.2, -TREE_MID - q * 0.72, up * 0.5, 0.3, 1.3, 0.7); },
  twin: (g, r) => { const q = 2.9 + r() * 0.4, dx = 2.5 + r() * 0.5; trunk(g, 0, 0, 0, -2.2, 1.2); trunk(g, 0, -2.2, -dx, -TREE_MID + q * 0.5, 0.9); trunk(g, 0, -2.2, dx, -TREE_MID - 0.8 + q * 0.5, 0.9); crown(g, r, -dx, -TREE_MID + 0.2, q, 5); crown(g, r, dx, -TREE_MID - 0.9, q * 1.05, 5); shadeIn(g, -dx + 0.3, -TREE_MID + 0.3, q * 0.5); shadeIn(g, dx + 0.3, -TREE_MID - 0.8, q * 0.5); },
  poplar: (g, r) => { const w = 2 + r() * 0.5, top = -TREE_MID - 6.5 - r() * 1.2, lean = (r() - 0.5) * 0.9; trunk(g, 0, 0, 0, -2); g.beginPath(); g.moveTo(0, -1.8); g.bezierCurveTo(-w * 1.5, -3.5, -w * 1.1, top * 0.72, lean, top); g.bezierCurveTo(w * 1.1, top * 0.72, w * 1.5, -3.5, 0, -1.8); g.closePath(); fillPaper(g); pen(g, 0.95); g.beginPath(); g.moveTo(0.3, -3); g.quadraticCurveTo(w * 0.7, top * 0.5, lean * 0.6 + 0.2, top * 0.82); g.moveTo(-0.5, -4.5); g.quadraticCurveTo(-w * 0.5, top * 0.5, lean * 0.4 - 0.2, top * 0.7); pen(g, 0.7); },
  fruit: (g, r) => { const q = 3.5 + r() * 0.4; trunk(g, 0, 0, 0, -TREE_MID + q * 0.7, 1.15); crown(g, r, 0, -TREE_MID, q, 7); g.fillStyle = LINE; for (let k = 0; k < 5; k++) { const a = r() * 6.283, d = Math.sqrt(r()) * q * 0.62; g.beginPath(); g.arc(Math.cos(a) * d, -TREE_MID + Math.sin(a) * d, 0.42, 0, 6.3); g.fill(); } },
  old: (g, r) => { const q = 4.1 + r() * 0.5; trunk(g, -0.3, 0, 0.2, -TREE_MID + 1, 1.5); crown(g, r, 0.2, -TREE_MID - 0.4, q, 4 + Math.floor(r() * 2)); trunk(g, 0.1, -3.2, -q * 0.5, -TREE_MID - 0.6, 0.8); trunk(g, 0.1, -3.6, q * 0.45, -TREE_MID - 1.2, 0.8); trunk(g, 0.2, -4.4, 0.4, -TREE_MID - q * 0.5, 0.7); shadeIn(g, 0.6, -TREE_MID - 0.2, q * 0.6, 0.1, 1.1, 0.7); },
  // -- firs and pines
  fir: (g, r) => fir(g, r, 0, 0, 0.98),
  spruce: (g, r) => firOf(g, r, 4, 14.5 + r() * 1.5, 3.5 + r() * 0.4),
  slim: (g, r) => firOf(g, r, 3, 13 + r() * 1.5, 2.6 + r() * 0.3),
  broad: (g, r) => firOf(g, r, 3, 10.5 + r(), 4.6 + r() * 0.5),
  pine: (g, r) => { const q = 3.3 + r() * 0.4, lean = (r() - 0.5) * 1.6; trunk(g, 0, 0, lean, -TREE_MID - 0.6, 1.1); trunk(g, lean * 0.6, -4.2, lean - 2.4, -TREE_MID + 0.2, 0.75); crownOval(g, r, lean, -TREE_MID - 2.2, q * 1.25, q * 0.62, 6); crownOval(g, r, lean - 2.2, -TREE_MID + 0.3, q * 0.62, q * 0.4, 4); g.beginPath(); for (let k = 0; k < 4; k++) { const x = lean - q * 0.7 + k * q * 0.45; g.moveTo(x, -TREE_MID - 2.4); g.lineTo(x + 0.5, -TREE_MID - 1.5); } pen(g, 0.7); },
  // -- palms
  palm: (g, r) => palm(g, r, 0, 0, 0.92),
  'twin palm': (g, r) => { palm(g, r, -1.8, 0, 0.7); palm(g, r, 1.4, 0.2, 0.95); },
  'date palm': (g, r) => { const ty = -TREE_MID - 3.4 - r(); trunk(g, 0, 0, 0.2, ty, 1.3); g.beginPath(); for (let k = 1; k < 5; k++) { g.moveTo(-0.7, ty * k / 5.2); g.lineTo(0.8, ty * k / 5.2 - 0.5); } pen(g, 0.6); g.beginPath(); for (const a of [-2.95, -2.5, -2.05, -1.57, -1.1, -0.65, -0.2]) { const L = 4.4 + r() * 1.2; g.moveTo(0.2, ty); g.quadraticCurveTo(0.2 + Math.cos(a) * L * 0.7, ty + Math.sin(a) * L - 0.6, 0.2 + Math.cos(a) * L * 1.05, ty + Math.sin(a) * L * 0.5 + 2.6); } pen(g, 0.9); g.fillStyle = LINE; for (const dx of [-0.9, 0.2, 1.1]) { g.beginPath(); g.arc(0.2 + dx, ty + 1.2, 0.45, 0, 6.3); g.fill(); } },
  'fan palm': (g, r) => { const ty = -TREE_MID - 1.5 - r(), lean = (r() - 0.5) * 1.4; trunk(g, 0, 0, lean, ty, 1.3); g.beginPath(); for (let k = 0; k < 9; k++) { const a = -3.05 + k * 0.37, L = 4.2 + r() * 0.8; g.moveTo(lean, ty); g.lineTo(lean + Math.cos(a) * L, ty + Math.sin(a) * L * 0.95); } pen(g, 0.85); g.beginPath(); g.arc(lean, ty, 4.6, -3.05, -0.09); pen(g, 0.6); },
  // -- trees with a shape of their own
  birch: (g, r) => { const lean = (r() - 0.5) * 1.2, top = -TREE_MID - 5.5 - r(); g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(lean * 0.3, top * 0.5, lean, top); g.lineWidth = 1.5; g.strokeStyle = LINE; g.stroke(); g.lineWidth = 0.8; g.strokeStyle = FILL; g.stroke(); g.beginPath(); for (let k = 1; k < 5; k++) { const y = top * 0.16 * k; g.moveTo(-0.7 + lean * 0.16 * k * 0.3, y); g.lineTo(0.5 + lean * 0.16 * k * 0.3, y + 0.25); } pen(g, 0.6); for (const [dx, dy, q] of [[-1.9, 1.6, 2.1], [1.8, 0.6, 2.3], [-0.6, -1.6, 2.2], [1.2, -3.2, 1.7], [-1.6, -3.6, 1.5]]) { g.beginPath(); g.arc(lean + dx, -TREE_MID - 1 + dy, q * (0.85 + r() * 0.3), 0, 6.3); fillPaper(g); pen(g, 0.75); } g.beginPath(); for (let k = 0; k < 6; k++) { const x = lean - 2.5 + r() * 5, y = -TREE_MID - 4 + r() * 6; g.moveTo(x, y); g.lineTo(x + 0.5, y + 0.7); } pen(g, 0.6); },
  willow: (g, r) => { const q = 4.6 + r() * 0.5; trunk(g, 0, 0, 0.2, -TREE_MID + 1, 1.4); g.beginPath(); g.ellipse(0.2, -TREE_MID - 0.6, q, q * 0.72, 0, 3.14, 6.283); g.lineTo(q + 0.2, -TREE_MID + 2.2); g.lineTo(-q + 0.2, -TREE_MID + 2.2); g.closePath(); fillPaper(g); g.beginPath(); g.ellipse(0.2, -TREE_MID - 0.6, q, q * 0.72, 0, 3.14, 6.283); pen(g, 0.95); g.beginPath(); for (let k = 0; k < 9; k++) { const x = -q + 0.5 + (k / 8) * (2 * q - 0.6), top = -TREE_MID - 0.6 - Math.sqrt(Math.max(0, 1 - ((x - 0.2) / q) ** 2)) * q * 0.72 + 0.6, len = 3 + r() * 2.6; g.moveTo(x, top + 0.4); g.quadraticCurveTo(x + (x < 0 ? -0.6 : 0.6), top + len * 0.5, x + (r() - 0.5) * 0.6, Math.min(-0.6, top + len + 2)); } pen(g, 0.7); },
  umbrella: (g, r) => { const w = 5.6 + r() * 0.8, top = -TREE_MID - 3.4 - r(), lean = (r() - 0.5) * 1.6; trunk(g, 0, 0, lean, top + 1.6, 1.15); trunk(g, lean * 0.7, top + 4.2, lean - w * 0.55, top + 1.2, 0.75); trunk(g, lean * 0.7, top + 4, lean + w * 0.55, top + 1.2, 0.75); g.beginPath(); g.moveTo(lean - w, top + 1.5); g.quadraticCurveTo(lean - w * 0.7, top - 1.6, lean, top - 1.2 - r() * 0.5); g.quadraticCurveTo(lean + w * 0.7, top - 1.6, lean + w, top + 1.5); g.quadraticCurveTo(lean, top + 0.5, lean - w, top + 1.5); g.closePath(); fillPaper(g); pen(g, 0.95); g.beginPath(); for (let k = 0; k < 5; k++) { const x = lean - w * 0.6 + k * w * 0.3; g.moveTo(x, top - 0.2); g.lineTo(x + 0.6, top + 0.7); } pen(g, 0.65); },
  cypress: (g, r) => { const w = 1.5 + r() * 0.35, top = -TREE_MID - 7.5 - r() * 1.5; trunk(g, 0, 0, 0, -1.6); g.beginPath(); g.moveTo(0, -1.4); g.bezierCurveTo(-w * 1.7, -3, -w * 1.2, top * 0.75, 0, top); g.bezierCurveTo(w * 1.2, top * 0.75, w * 1.7, -3, 0, -1.4); g.closePath(); fillPaper(g); pen(g, 1); g.beginPath(); for (let k = 0; k < 6; k++) { const y = -2.6 + (top + 3.6) * (k / 6); g.moveTo(0.15, y); g.lineTo(w * 0.75 * (1 - k / 8), y - 1.3); } pen(g, 0.7); },
  cedar: (g, r) => { const h = 13 + r() * 1.5; trunk(g, 0, 0, 0, -h + 1.5, 1.2); for (let t = 0; t < 4; t++) { const y = -2.8 - t * (h - 4.6) / 3.2, w = (5.8 - t * 1.25) * (0.9 + r() * 0.2), up = 0.9 + r() * 0.3; g.beginPath(); g.moveTo(-w, y + 0.3); g.quadraticCurveTo(-w * 0.5, y - up * 1.5, 0, y - up); g.quadraticCurveTo(w * 0.5, y - up * 1.5, w, y + 0.3); g.quadraticCurveTo(0, y + 0.9, -w, y + 0.3); g.closePath(); fillPaper(g); pen(g, 0.9); } },
  olive: (g, r) => { const q = 3.4 + r() * 0.4; g.beginPath(); g.moveTo(-0.9, 0); g.quadraticCurveTo(0.8, -1.6, -0.9, -3.2); g.quadraticCurveTo(-1.6, -4.2, -2.2, -TREE_MID + 1.4); g.moveTo(0.8, 0); g.quadraticCurveTo(-0.4, -1.8, 0.9, -3.2); g.quadraticCurveTo(1.6, -4.2, 2.3, -TREE_MID + 1.2); pen(g, 1.15); crownOval(g, r, -1.6, -TREE_MID - 0.1, q * 0.85, q * 0.7, 5); crownOval(g, r, 2, -TREE_MID - 0.7, q * 0.8, q * 0.66, 5); g.beginPath(); for (let k = 0; k < 7; k++) { const x = -3.8 + r() * 7.6, y = -TREE_MID - 2 + r() * 3; g.moveTo(x, y); g.lineTo(x + 0.7, y - 0.4); } pen(g, 0.6); },
  baobab: (g, r) => { const w = 2.1 + r() * 0.5, top = -TREE_MID - 0.6; g.beginPath(); g.moveTo(-w * 1.15, 0); g.quadraticCurveTo(-w * 0.75, top * 0.5, -w * 0.8, top); g.lineTo(w * 0.8, top); g.quadraticCurveTo(w * 0.75, top * 0.5, w * 1.15, 0); g.closePath(); fillPaper(g); pen(g, 1.05); g.beginPath(); g.moveTo(-0.5, -1); g.lineTo(-0.4, top * 0.8); g.moveTo(0.7, -1.4); g.lineTo(0.5, top * 0.7); pen(g, 0.6); g.beginPath(); for (const a of [-2.7, -2.2, -1.75, -1.35, -0.9, -0.45]) { const L = 3.6 + r() * 1.4, bx = Math.cos(a) * w * 0.7, ex = bx + Math.cos(a) * L, ey = top + Math.sin(a) * L; g.moveTo(bx, top); g.lineTo(ex, ey); g.moveTo(bx + (ex - bx) * 0.6, top + (ey - top) * 0.6); g.lineTo(ex + (r() - 0.5) * 2, ey - 0.9); } pen(g, 0.85); for (const a of [-2.5, -1.9, -1.3, -0.65]) { g.beginPath(); g.arc(Math.cos(a) * (w * 0.7 + 4), top + Math.sin(a) * 4.4, 1.25 + r() * 0.4, 0, 6.3); fillPaper(g); pen(g, 0.7); } },
  larch: (g, r) => { const h = 13.5 + r() * 1.5; trunk(g, 0, 0, 0, -h, 1.05); g.beginPath(); for (let t = 0; t < 6; t++) { const y = -2.6 - t * (h - 4) / 5.4, w = (4.3 - t * 0.62) * (0.85 + r() * 0.3); g.moveTo(0, y - 1); g.quadraticCurveTo(-w * 0.5, y - 0.9, -w, y + 0.5); g.moveTo(0, y - 1); g.quadraticCurveTo(w * 0.5, y - 0.9, w, y + 0.5); } pen(g, 0.85); g.beginPath(); for (let k = 0; k < 8; k++) { const y = -3 - r() * (h - 6), x = (r() - 0.5) * 5 * (1 + y / h); g.moveTo(x, y); g.lineTo(x, y + 0.9); } pen(g, 0.55); },
  banyan: (g, r) => { const rx = 6 + r() * 0.6, ry = 3.4 + r() * 0.4; trunk(g, -0.4, 0, -0.2, -TREE_MID + 1.2, 1.7); g.beginPath(); for (const x of [-4.2, -2.6, 2.4, 4]) { g.moveTo(x, -TREE_MID + 1.6); g.lineTo(x + (r() - 0.5) * 0.5, -0.2 - r() * 0.8); } pen(g, 0.7); crownOval(g, r, 0, -TREE_MID - 0.8, rx, ry, 8); shadeIn(g, 1, -TREE_MID - 0.6, ry * 0.7, 0.2, 1.2); shadeIn(g, -2.6, -TREE_MID - 0.8, ry * 0.5, 0.4, 1.4, 0.7); },
  bamboo: (g, r) => { g.beginPath(); for (let k = 0; k < 6; k++) { const x0 = -2 + k * 0.8, lean = (k - 2.5) * (0.9 + r() * 0.5), top = -TREE_MID - 4.5 - r() * 2.5; g.moveTo(x0, 0); g.quadraticCurveTo(x0 + lean * 0.3, top * 0.55, x0 + lean, top); for (let j = 1; j < 4; j++) { const t = j / 4.2, x = x0 + lean * t * t, y = top * t; g.moveTo(x - 0.45, y); g.lineTo(x + 0.45, y - 0.15); } } pen(g, 0.8); g.beginPath(); for (let k = 0; k < 12; k++) { const x = -4 + r() * 8, y = -TREE_MID - 5.5 + r() * 6, a = r() * 3.14; g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 1.5, y + Math.abs(Math.sin(a)) * 1.2); } pen(g, 0.7); },
  mangrove: (g, r) => { const q = 3.6 + r() * 0.4; g.beginPath(); for (const dx of [-3.4, -1.8, 1.7, 3.3]) { g.moveTo(0, -3.4); g.quadraticCurveTo(dx * 0.9, -3.2, dx, 0); } g.moveTo(0, -3.4); g.lineTo(0, -TREE_MID + 1.5); pen(g, 0.9); crownOval(g, r, 0, -TREE_MID - 0.6, q * 1.25, q * 0.8, 7); shadeIn(g, 0.6, -TREE_MID - 0.4, q * 0.55, 0.2, 1.2); g.beginPath(); g.moveTo(-4.6, 0.3); g.quadraticCurveTo(-2.3, -0.4, 0, 0.3); g.quadraticCurveTo(2.3, 1, 4.6, 0.3); g.lineWidth = 0.6; g.strokeStyle = LINE; g.stroke(); },
  banana: (g, r) => { const ty = -TREE_MID + 1.2; trunk(g, 0, 0, 0.1, ty, 1.5); for (const a of [-2.75, -2.2, -1.57, -0.95, -0.4]) { const L = 5.6 + r() * 1.2, ex = Math.cos(a) * L, ey = ty + Math.sin(a) * L + (Math.abs(Math.cos(a)) > 0.6 ? 1.6 : 0), nx = -Math.sin(a) * 1.25, ny = Math.cos(a) * 1.25; g.beginPath(); g.moveTo(0.1, ty); g.quadraticCurveTo(ex * 0.5 + nx, ty + (ey - ty) * 0.5 + ny, ex, ey); g.quadraticCurveTo(ex * 0.5 - nx, ty + (ey - ty) * 0.5 - ny, 0.1, ty); g.closePath(); fillPaper(g); pen(g, 0.85); g.beginPath(); g.moveTo(0.1, ty); g.lineTo(ex, ey); pen(g, 0.55); } },
  feather: (g, r) => { const lean = (r() - 0.5) * 1.5; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(0.6, -2.5, lean, -TREE_MID + 1); g.moveTo(0.1, -1.6); g.quadraticCurveTo(-1.6, -3, -2.4 + lean, -TREE_MID + 0.6); g.moveTo(0.2, -2); g.quadraticCurveTo(1.8, -3.2, 2.6 + lean, -TREE_MID + 0.2); pen(g, 0.95); g.beginPath(); for (let k = 0; k < 26; k++) { const a = r() * 6.283, d = Math.sqrt(r()) * 4.6, x = lean + Math.cos(a) * d * 1.1, y = -TREE_MID - 1.2 + Math.sin(a) * d * 0.72; g.moveTo(x, y); g.quadraticCurveTo(x + 0.5, y + 0.9, x + (r() - 0.5), y + 1.8); } pen(g, 0.6); g.beginPath(); g.ellipse(lean, -TREE_MID - 1.2, 5.2, 3.5, 0, 3.3, 6.1); pen(g, 0.7); },
  // -- what is too small to be a tree
  shrub: (g, r) => bush(g, r, 0, -TREE_MID + 3.4, 0.95 + r() * 0.2),
  thicket: (g, r) => { for (const [dx, dy, k] of [[-2.8, -1.7, 0.9], [2.6, -1.6, 0.85], [-1, -3.4, 1], [1.5, -3.6, 0.9]]) { g.beginPath(); g.arc(dx, -TREE_MID + 5.2 + dy, 2.1 * k * (0.9 + r() * 0.2), 0, 6.3); fillPaper(g); pen(g, 0.9); } g.beginPath(); g.ellipse(0, -TREE_MID + 3.3, 2.6, 1.9, 0, 0, 6.3); fillPaper(g); shadeIn(g, 0.4, -TREE_MID + 3, 1.6, 0.3, 1.4, 0.7); },
};
// A fir of so many tiers, so high and so wide at the foot.
function firOf(g, rng, tiers, h, w) {
  const tip = (t) => [(w * (t + 0.35)) / (tiers + 0.35), -h + ((h - 2) * t) / tiers];
  trunk(g, 0, 0, 0, -2.4);
  g.beginPath(); g.moveTo(0, -h);
  for (let t = 1; t <= tiers; t++) { const [xo, yy] = tip(t); g.lineTo(xo, yy); if (t < tiers) g.lineTo(xo * 0.48, yy - 0.5); }
  for (let t = tiers; t >= 1; t--) { const [xo, yy] = tip(t); if (t < tiers) g.lineTo(-xo * 0.48, yy - 0.5); g.lineTo(-xo, yy); }
  g.closePath(); fillPaper(g); pen(g, 0.95);
  g.beginPath();
  for (let t = 1; t <= tiers; t++) { const [xo, yy] = tip(t); g.moveTo(0.25, yy - 2.3 * (t === 1 ? 0.75 : 1)); g.lineTo(xo * 0.7, yy - 0.4); }
  pen(g, 0.75);
}
// One of the town trees' drawings set down on the map: its foot at (x, y), so large.
function formAt(g, rng, form, x, y, s) { g.save(); g.translate(x, y); g.scale(s, s); TREE_FORMS[form](g, rng); g.restore(); }
// The pigment a species is penned in: its own ('tint' in data/trees.json), or its kind's,
// as the map's own woods are.
const KIND_PIGMENT = { leaf: 'wood', pine: 'fir', palm: 'wood' };
function tintPigment(p) { LINE = dye(p, 1, SYMBOLS.line); FILL = stain(p, SYMBOLS.fill); }
const TREE_BOX = [26, 26, 13, 23]; // each drawing's room: wide, high, and where its foot is in it
const treeStrips = new Map();
// The drawings of one species at one size (so many pixels of the strip to one of the
// drawing): every form it comes in and every hand of each, side by side. Made the first
// time a tree of that species is drawn that large, and kept. 'small' is the scrub that
// any tree too small to be a tree is drawn as.
export function treeStrip(species, Z) {
  const key = `${species}|${Z}`;
  if (treeStrips.has(key) && treeStrips.get(key).canvas.width) return treeStrips.get(key);
  const T = TABLES.trees, sp = species === 'small' ? { forms: T.small.forms, kind: 'leaf' } : T.species.find((e) => e.key === species) || T.species[0];
  const [bw, bh, ax, ay] = TREE_BOX, list = [];
  for (const [form, n] of Object.entries(sp.forms)) if (TREE_FORMS[form]) for (let v = 0; v < n; v++) list.push([form, v]);
  const c = document.createElement('canvas');
  c.width = Math.max(1, list.length) * bw * Z; c.height = bh * Z;
  const g = c.getContext('2d');
  g.lineCap = 'round'; g.lineJoin = 'round';
  let seed = 0;
  for (const ch of String(species)) seed = (seed * 31 + ch.charCodeAt(0)) | 0;
  list.forEach(([form, v], k) => {
    g.save(); g.beginPath(); g.rect(k * bw * Z, 0, bw * Z, bh * Z); g.clip(); g.translate((k * bw + ax) * Z, ay * Z); g.scale(Z, Z);
    tintPigment(sp.tint || KIND_PIGMENT[sp.kind] || 'wood');
    TREE_FORMS[form](g, mulberry(seed + k * 131 + v * 17 + 7));
    g.restore();
  });
  const strip = { canvas: c, n: list.length, w: bw, h: bh, ax, ay, Z };
  treeStrips.set(key, strip);
  return strip;
}

// ---- What stands where -----------------------------------------------------------------
// The symbol for a kind of land, or null for bare ground. a and b are the spot's own
// chance numbers, so that mixed country (bushes and grass, hills with woods on them)
// comes out mixed the same way every time. cell is how far apart spots are at the zoom
// the spot first shows at: the great symbols (a peak, a hill, a dune) are for the map
// seen from some way off, and between them, close up, the ground is filled with what
// actually lies there (rock, snow, scrub).
// The lone tree of a wooded hill, by how warm it is there.
const hillTree = (L, u) => (L.temp < 0.3 ? 'fir' : L.temp < 0.38 ? (u * 97 % 1 < 0.5 ? 'fir' : 'birch') : L.temp > 0.64 ? (u * 97 % 1 < 0.5 ? 'cypress' : 'tree') : 'tree');
function kindOf(L, a, b, cell) {
  if (L.flats > 0.25) return a < 0.6 ? 'salt' : null;
  const biome = cellBiome(L.e, L.rain, L.temp), wooded = L.rain > 0.55 && L.temp >= 0.22;
  // A beach: low, warm, dry ground hard by the water. (Seen from far off the strip is
  // taken a little wider, or no spot would ever fall on it.)
  if (L.w > Math.max(0.22, 0.42 - cell * 0.06) && L.e < 0.05 && L.temp > 0.3 && L.rain < 0.8) return a < 0.8 ? 'beach' : null;
  let kind;
  switch (biome) {
    case 'snow':
      kind = L.e > 0.7 || a < 0.6 ? 'peak' : 'crag';
      return cell >= CLOSEST[kind] ? kind : b < 0.5 ? 'snow' : b < 0.85 ? 'rock' : null;
    case 'mountain':
      kind = L.e > 0.72 ? 'crag' : 'mount';
      return cell >= CLOSEST[kind] ? kind : b < 0.62 ? 'rock' : wooded && b < 0.8 ? 'fir' : null;
    case 'hills':
      if (wooded && a < 0.45) return hillTree(L, a);
      if (cell >= CLOSEST.hill) return L.rain < 0.3 && L.temp > 0.55 && a > 0.75 ? 'sand' : 'hill';
      return wooded ? (b < 0.4 ? hillTree(L, b) : b < 0.7 ? 'tuft' : null) : L.rain > 0.38 ? (b < 0.5 ? 'tuft' : b < 0.6 ? 'bush' : null) : b < 0.3 ? 'bush' : b < 0.5 ? 'tuft' : b < 0.62 ? 'rock' : null;
    case 'tundra':
      if (L.e > 0.38 && a < 0.35 && cell >= CLOSEST.hill) return 'hill';
      return L.temp < 0.09 ? (b < 0.45 ? 'snow' : b < 0.6 ? 'tundra' : null) : b < 0.4 ? 'tundra' : b < 0.52 ? 'snow' : null;
    case 'desert': return a < 0.55 || cell < CLOSEST.dune ? (b < 0.8 ? 'sand' : null) : a < 0.8 ? 'dune' : null;
    case 'swamp': return a < 0.82 ? 'reed' : a < 0.92 ? 'tuft' : null;
    // (A wood is of the trees of its climate: firs in the cold, birch coming in among them
    // toward the temperate woods; the pines and cypresses of the warm; and in the wet heat,
    // palms and the great trees of the jungle.)
    case 'forest': return L.temp < 0.24 ? 'firs' : L.temp < 0.34 ? (a < 0.55 ? 'firs' : 'birches') : L.temp > 0.72 && L.rain > 0.68 ? (a < 0.5 ? 'palms' : 'jungle') : L.temp > 0.64 ? (a < 0.6 ? 'groves' : 'trees') : 'trees';
    case 'grass': return a < 0.5 ? 'tuft' : a > 0.93 ? (L.temp > 0.66 ? 'acacia' : 'bush') : null;
    default: return a < 0.05 && L.temp > 0.66 ? 'acacia' : a < 0.3 ? 'bush' : a < 0.55 ? 'tuft' : null; // plains: dry, open, scrubby
  }
}

export function makeInkSymbols(world) {
  const land = makeLand(world.terrain, world.seed);
  const cache = new Map();
  // Nothing is drawn across a town's own streets.
  const townsIn = new Map();
  for (const s of world.settlements) {
    const h = world.hexes[s.hex], r = (townSize(s).R * 1.05) / 929 + 0.02;
    if (!townsIn.has(s.hex)) townsIn.set(s.hex, []);
    townsIn.get(s.hex).push([s.x ?? h.x, s.y ?? h.y, r * r]);
  }
  const cellOf = (k) => Math.pow(2, k);
  // The spot of cell (i, j) of grid k: its parent's spot if that falls inside it, or
  // else one of its own. Returns [x, y, the grid it first appears in, its turn to appear].
  function spot(k, i, j) {
    const S = cellOf(k);
    if (k < KTOP) {
      const p = spot(k + 1, Math.floor(i / 2), Math.floor(j / 2));
      if (p[0] >= i * S && p[0] < (i + 1) * S && p[1] >= j * S && p[1] < (j + 1) * S) return p;
    }
    const [a, b, c] = hash3(k, i, j);
    return [(i + 0.14 + 0.72 * a) * S, (j + 0.14 + 0.72 * b) * S, k, c];
  }
  function build(k, tx, ty) {
    const out = [], S = cellOf(k);
    for (let j = ty * TILE_CELLS; j < (ty + 1) * TILE_CELLS; j++) for (let i = tx * TILE_CELLS; i < (tx + 1) * TILE_CELLS; i++) {
      const [x, y, home, turn] = spot(k, i, j);
      const hi = hexAt(x, y);
      if (hi < 0) continue;
      const hx = world.hexes[hi];
      const L = land(x, y);
      if (L.wet) continue;
      const near = townsIn.get(hi);
      if (near && near.some(([sx, sy, rr]) => (x - sx) * (x - sx) + (y - sy) * (y - sy) < rr)) continue;
      const [a, b, c] = hash3(home + 31, Math.round(x * 64), Math.round(y * 64));
      const kind = kindOf(L, a, b, cellOf(home));
      if (!kind || cellOf(home) < CLOSEST[kind]) continue;
      out.push({ x, y, kind, v: Math.floor(c * 8), home, turn, hex: hi });
    }
    out.sort((p, q) => p.y - q.y);
    return out;
  }

  return {
    draw(ctx, cam, view, dpr, all = false) {
      const sh = getSheet(dpr), px = 1 / cam.s;
      const k = Math.max(KMIN, Math.min(KTOP, Math.ceil(Math.log2(D / cam.s)))), S = cellOf(k);
      const t = Math.max(0, Math.min(1, (S * cam.s - D) / D));
      const size = S * TILE_CELLS, mx = 24 * px, my = 34 * px;
      const x0 = cam.x - view.w / 2 / cam.s - mx, x1 = cam.x + view.w / 2 / cam.s + mx, y0 = cam.y - view.h / 2 / cam.s - 4 * px, y1 = cam.y + view.h / 2 / cam.s + my;
      const list = [];
      for (let ty = Math.floor(y0 / size); ty <= Math.floor(y1 / size); ty++) for (let tx = Math.floor(x0 / size); tx <= Math.floor(x1 / size); tx++) {
        const key = `${k}:${tx}:${ty}`;
        let tile = cache.get(key);
        if (tile) { cache.delete(key); cache.set(key, tile); } else { tile = build(k, tx, ty); cache.set(key, tile); }
        for (const p of tile) {
          if (p.x < x0 || p.x > x1 || p.y < y0 || p.y > y1) continue;
          if (p.home === k && p.turn >= t) continue;      // not its turn yet
          if (!all && world.hexes[p.hex].know < 0.06) continue;   // nobody has mapped it
          list.push(p);
        }
      }
      list.sort((p, q) => p.y - q.y);
      ctx.imageSmoothingEnabled = true;
      for (const p of list) {
        const vs = sh.sprites[p.kind], sp = vs[p.v % vs.length];
        ctx.drawImage(sh.canvas, sp.sx, sp.sy, sp.sw, sp.sh, p.x - sp.ax * px, p.y - sp.ay * px, sp.w * px, sp.h * px);
      }
      while (cache.size > 500) cache.delete(cache.keys().next().value);
    },
  };
}
