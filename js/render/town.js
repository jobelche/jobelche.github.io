// Town map: organic streets, lots, water, walls and fields. Local coordinates are in
// metres with the same orientation as the world map (x east, y south).
import { theme, ink, paper, css, inkPen, trace, KEEP, SYMBOLS, washed, water, dye, stain, hued, handMark } from './ink.js';
import { TYPES } from '../places/types.js';
import { SHOPS } from '../rules/economy.js';
import { label, SC_TYPE, BOOK_TYPE } from './common.js';
import { CULTURES } from '../gen/culture.js';
import { riverColor, FIELD_TINTS } from './palette.js';
import { PACKS } from '../gen/styles.js';
import { roofLook, drawShape, NO_SHADOW, ROUND } from './roofs.js';
import { drawWall } from './walls.js';
import { drawSign } from './signs.js';
import { AIR, airPen, airCss, asIs, onGround, groundAir, groundFor, castShadows, wallShadow, drawWays } from './aerial.js';
import { TABLES } from '../gen/tables.js';
import { treeStrip, TREE_CROWN, TREE_MID } from './inksymbols.js';
import { plotOutline, fieldLines, plotRows, USE_KEYS } from '../places/fields.js';

// The painted town map's colours are data (data/paints.json, "town"): the ground by the
// kind of land, fields, streets, the roads in, plazas and trees.
const PAINT = TABLES.paints.town, GROUND = PAINT.ground;
const FIELD_COLORS = PAINT.fields;
const STREET = PAINT.streets;
const ROAD = PAINT.roads;
const PLAZA = PAINT.plazas;

// How a town builds: the style it brought with it from its world (gen/styles.js), or,
// for a town built on its own, its culture's usual pack.
function styleOfCity(city) {
  const s = city.settlement;
  return s.style || city._style || (city._style = { pack: ((CULTURES[s.culture] || {}).packs || [])[0] || Object.keys(PACKS)[0], tint: { h: 0, l: 0 }, bias: 0 });
}
// A soft shadow cast to the south-east by each building.
function buildingShadow(ctx, b, off) {
  if (NO_SHADOW.has(b.shape)) return;
  ctx.beginPath();
  if (ROUND.has(b.shape)) ctx.arc(b.cx + off, b.cy + off, Math.min(b.w, b.h) / 2, 0, 7);
  else rotRect(ctx, b.cx + off, b.cy + off, b.w, b.h, b.rot);
  ctx.fill();
}
// Trees: a shadow, a dark crown and a sunlit side.
const TREE_COL = PAINT.trees;
// A town's trees in ink: each a little drawing of a tree standing where the tree stands,
// in the pen of the map's own woods, its crown as wide as the tree's. There are many
// drawings of each kind (render/inksymbols.js, treeStrip), and which one a tree gets is
// settled by where it stands, so a tree never changes. Those to the south are drawn over
// those to the north, as they would be seen.
const TREE_ORDER = new WeakMap();
function inkTrees(ctx, trees, px, box) {
  let order = TREE_ORDER.get(trees);
  if (!order) {
    const under = TABLES.trees.small.under;
    order = trees.map(([x, y, r, k, sp]) => { const h = Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453); return [x, y, r, r < under ? 'small' : typeof sp === 'string' ? sp : k === 'pine' ? 'fir' : k === 'palm' ? 'fan palm' : 'oak', h - Math.floor(h)]; }).sort((a, b) => a[1] - b[1]);
    TREE_ORDER.set(trees, order);
  }
  if (typeof document === 'undefined') return;
  // (Each species' drawings at about the size the trees are wanted: one of four sizes.)
  const need = (3 / px / TREE_CROWN) * (typeof devicePixelRatio === 'number' ? devicePixelRatio : 1), Z = need <= 1.3 ? 1 : need <= 2.6 ? 2 : need <= 5.2 ? 4 : 8;
  const was = ctx.imageSmoothingEnabled; ctx.imageSmoothingEnabled = true;
  for (const [x, y, r, species, h] of order) {
    if (box && (x < box.x0 - r * 3 || x > box.x1 + r * 3 || y < box.y0 - r * 4 || y > box.y1 + r * 2)) continue;
    const S = treeStrip(species, Z), m = r / TREE_CROWN;
    if (!S.n) continue;
    ctx.drawImage(S.canvas, Math.min(S.n - 1, Math.floor(h * S.n)) * S.w * Z, 0, S.w * Z, S.h * Z, x - S.ax * m, y + (TREE_MID - S.ay) * m, S.w * m, S.h * m);
  }
  ctx.imageSmoothingEnabled = was;
}
function drawTrees(ctx, trees, px, box = null) {
  if (!trees || !trees.length) return;
  if (theme.ink) { inkTrees(ctx, trees, px, box); return; }
  if (theme.aerial) {
    // From the air a tree throws a real shadow: its crown, as far along the ground as the
    // tree is high (taken as twice as high as its crown is wide), joined to its foot.
    const [sx, sy] = AIR.sun.to, len = AIR.sun.length;
    ctx.fillStyle = airCss(AIR.shadow);
    ctx.beginPath();
    for (const [x, y, r] of trees) {
      const d = r * 4 * len, dx = sx * d, dy = sy * d, nx = -sy * r * 0.8, ny = sx * r * 0.8;
      ctx.moveTo(x + dx + r, y + dy); ctx.arc(x + dx, y + dy, r, 0, 7);
      // (wound the same way round as the circle, so that the two add up and never cancel)
      ctx.moveTo(x - nx, y - ny); ctx.lineTo(x + dx - nx, y + dy - ny); ctx.lineTo(x + dx + nx, y + dy + ny); ctx.lineTo(x + nx, y + ny); ctx.closePath();
    }
    ctx.fill();
  } else {
    ctx.fillStyle = 'rgba(30,40,20,.22)';
    ctx.beginPath();
    for (const [x, y, r] of trees) { ctx.moveTo(x + r * 0.45 + r, y + r * 0.45); ctx.arc(x + r * 0.45, y + r * 0.45, r, 0, 7); }
    ctx.fill();
  }
  for (const layer of [0, 1, 2]) {
    for (const kind of ['leaf', 'pine', 'palm']) {
      ctx.fillStyle = TREE_COL[kind][layer];
      ctx.beginPath();
      for (const [x, y, r, k] of trees) {
        if (k !== kind) continue;
        if (kind === 'palm' && layer > 0) { // fronds
          const rr = r * (layer === 1 ? 0.95 : 0.5);
          for (let i = 0; i < 6; i++) { const a = i * 1.047 + x; ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); ctx.lineTo(x + Math.cos(a + 0.35) * rr * 0.6, y + Math.sin(a + 0.35) * rr * 0.6); }
          continue;
        }
        const rr = r * [1, 0.72, 0.38][layer], o = r * [0, -0.16, -0.32][layer];
        ctx.moveTo(x + o + rr, y + o); ctx.arc(x + o, y + o, rr, 0, 7);
      }
      ctx.fill();
    }
  }
}
// A faint grain over open ground, so it reads as grass and earth rather than flat paint.
let grainPat = null;
function grain(ctx) {
  if (grainPat === null) {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'), img = g.createImageData(64, 64);
    let h = 12345;
    for (let k = 0; k < 64 * 64; k++) {
      h = (h * 1103515245 + 12345) & 0x7fffffff;
      const v = (h >> 8) & 255, o = k * 4;
      img.data[o] = img.data[o + 1] = img.data[o + 2] = v > 128 ? 255 : 0; img.data[o + 3] = Math.abs(v - 128) / 8;
    }
    g.putImageData(img, 0, 0);
    grainPat = ctx.createPattern(c, 'repeat');
  }
  return grainPat;
}

// A shop's sign is a line drawing (render/signs.js, data/signs.json), set on a medallion:
// in ink on the ink map, and in the sepia of data/paints.json ("signs") on the painted map
// and from the air.
const SIGNS = TABLES.paints.signs;
// (How wide a medallion is on the map, and the square its sign is drawn in, in pixels:
// a sign keeps to the round middle of its square, so the square is wider than the disc's
// inside.)
const SIGN_DISC = 9.5, SIGN_ACROSS = 17;

export function iconFor(b) {
  return b.type === 'shop' ? SHOPS[b.shop].icon : TYPES[b.type].icon || '';
}

// The colour a building's roof leans to, by what draws people to its spot: the colours of
// the pulls it feels, run together (data/pulls.json, 'wash'), and how far it leans.
function pullLean(b) {
  if (b._lean !== undefined) return b._lean;
  const PT = TABLES.pulls;
  let r = 0, g = 0, bl = 0, sum = 0, most = 0;
  for (const [k, v] of Object.entries(b.pulls || {})) { const c = PT.pulls[k] && PT.pulls[k].wash; if (!c) continue; const w = v * v; r += c[0] * w; g += c[1] * w; bl += c[2] * w; sum += w; if (v > most) most = v; }
  const k = sum ? PT.wash.roofs * Math.max(0, Math.min(1, (most - PT.wash.from) / (PT.wash.full - PT.wash.from))) : 0;
  return (b._lean = k > 0.02 ? { rgb: [r / sum, g / sum, bl / sum], k: Math.round(k * 50) / 50 } : null);
}
// What draws people where (places/pulls.js), as a faint wash on the town's ground: each
// pull has a colour of its own (data/pulls.json), laid where the town is built and the
// pull is felt, and where two are felt at once their colours run together. Made once.
function pullWash(city) {
  if (city._wash !== undefined) return city._wash;
  if (typeof document === 'undefined' || !city.pullAt) return (city._wash = null);
  const PT = TABLES.pulls, W = PT.wash, keys = Object.keys(PT.pulls), B = city.B, n = 150, step = (2 * B) / n;
  const cv = document.createElement('canvas'); cv.width = cv.height = n;
  const g = cv.getContext('2d'), img = g.createImageData(n, n), D = img.data;
  const ramp = (v, a, b) => Math.max(0, Math.min(1, (v - a) / (b - a)));
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = -B + (i + 0.5) * step, y = -B + (j + 0.5) * step, built = ramp(city.builtAt(x, y), W.built[0], W.built[1]);
    if (!built || (city.inWater && city.inWater(x, y, 0))) continue;
    const P = city.pullAt(x, y);
    let r = 0, gr = 0, b = 0, sum = 0, most = 0;
    for (const k of keys) { const v = P[k] || 0; if (v < PT.show) continue; const w = v * v, c = PT.pulls[k].wash; r += c[0] * w; gr += c[1] * w; b += c[2] * w; sum += w; if (v > most) most = v; }
    if (!sum) continue;
    const o = (j * n + i) * 4;
    D[o] = r / sum; D[o + 1] = gr / sum; D[o + 2] = b / sum; D[o + 3] = 255 * W.strength * ramp(most, W.from, W.full) * built;
  }
  g.putImageData(img, 0, 0);
  return (city._wash = cv);
}
// Hill shading and 5 m contour lines for a town's ground, drawn once into a canvas.
function reliefCanvas(city) {
  if (city._relief !== undefined) return city._relief;
  const B = city.B, n = 200, e = new Float32Array((n + 1) * (n + 1)), step = (2 * B) / n;
  let lo = Infinity, hi = -Infinity;
  for (let y = 0; y <= n; y++) for (let x = 0; x <= n; x++) { const v = city.elevM(-B + x * step, -B + y * step); e[y * (n + 1) + x] = v; lo = Math.min(lo, v); hi = Math.max(hi, v); }
  if (hi - lo < 2.5 || typeof document === 'undefined') return (city._relief = null);
  const cv = document.createElement('canvas'); cv.width = cv.height = n;
  const g = cv.getContext('2d'), img = g.createImageData(n, n), D = img.data;
  const lx = -0.6, ly = -0.6, lz = 0.53; // light from the north-west
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const k = y * (n + 1) + x, a = e[k], b = e[k + 1], c = e[k + n + 1], d = e[k + n + 2];
    const dx = ((b - a) + (d - c)) / (2 * step), dy = ((c - a) + (d - b)) / (2 * step);
    const len = Math.hypot(dx, dy, 1), sh = (-dx * lx - dy * ly + lz) / len - lz;
    const o = (y * n + x) * 4;
    if (sh < 0) { D[o] = 60; D[o + 1] = 45; D[o + 2] = 30; D[o + 3] = Math.min(120, -sh * 260); }
    else { D[o] = 255; D[o + 1] = 250; D[o + 2] = 225; D[o + 3] = Math.min(70, sh * 200); }
  }
  g.putImageData(img, 0, 0);
  // Contour lines every 5 m (marching squares), every 25 m drawn heavier.
  const segs = [[], []];
  for (let lev = Math.ceil(lo / 5) * 5; lev <= hi; lev += 5) {
    const out = segs[lev % 25 === 0 ? 1 : 0];
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const k = y * (n + 1) + x, v = [e[k], e[k + 1], e[k + n + 2], e[k + n + 1]];
      const P = [[0, 0], [1, 0], [1, 1], [0, 1]], cut = [];
      for (let j = 0; j < 4; j++) {
        const a = v[j], b = v[(j + 1) & 3];
        if ((a < lev) !== (b < lev)) { const t = (lev - a) / (b - a), p0 = P[j], p1 = P[(j + 1) & 3]; cut.push(-B + (x + p0[0] + (p1[0] - p0[0]) * t) * step, -B + (y + p0[1] + (p1[1] - p0[1]) * t) * step); }
      }
      if (cut.length >= 4) out.push(cut[0], cut[1], cut[2], cut[3]);
      if (cut.length === 8) out.push(cut[4], cut[5], cut[6], cut[7]);
    }
  }
  cv.contours = segs;
  return (city._relief = cv);
}
// The parts that show what a mill or waterworks is: sails, wheels, steps, water.
function drawWorks(ctx, b, px) {
  const c = Math.cos(b.rot), s = Math.sin(b.rot), r = Math.min(b.w, b.h) / 2;
  ctx.lineWidth = Math.max(0.4, 0.8 * px);
  if (b.type === 'windmill') {
    ctx.strokeStyle = 'rgba(70,50,30,.95)'; ctx.fillStyle = 'rgba(245,238,220,.9)';
    const a0 = (b.id || 0) * 0.7;
    for (let k = 0; k < 4; k++) {
      const a = a0 + (k * Math.PI) / 2, ca = Math.cos(a), sa = Math.sin(a), L = r * 2.3, W = r * 0.45;
      ctx.beginPath(); ctx.moveTo(b.cx + ca * r * 0.3, b.cy + sa * r * 0.3);
      ctx.lineTo(b.cx + ca * L, b.cy + sa * L); ctx.lineTo(b.cx + ca * L - sa * W, b.cy + sa * L + ca * W); ctx.lineTo(b.cx + ca * r * 0.6 - sa * W, b.cy + sa * r * 0.6 + ca * W);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }
  } else if (b.type === 'watermill' || b.type === 'tidemill') {
    // The wheel sits on the water side of the long wall.
    const side = b.type === 'tidemill' ? -1 : b.wheelSide || 1, off = b.h / 2 + 1.2;
    const wx = b.cx - s * off * side, wy = b.cy + c * off * side, ww = b.w * 0.45, wh = 2.2;
    ctx.fillStyle = '#6b4c2e'; ctx.beginPath(); rotRect(ctx, wx, wy, ww, wh, b.rot); ctx.fill();
    ctx.strokeStyle = 'rgba(230,220,200,.7)'; ctx.beginPath();
    for (let k = -3; k <= 3; k++) { const t = (k / 7) * ww; ctx.moveTo(wx + c * t - s * wh / 2, wy + s * t + c * wh / 2); ctx.lineTo(wx + c * t + s * wh / 2, wy + s * t - c * wh / 2); }
    ctx.stroke();
  } else if (b.type === 'noria') {
    ctx.strokeStyle = '#5a3f26'; ctx.fillStyle = 'rgba(0,0,0,0)';
    ctx.beginPath(); ctx.arc(b.cx, b.cy, r, 0, 7); ctx.stroke();
    ctx.beginPath(); for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; ctx.moveTo(b.cx, b.cy); ctx.lineTo(b.cx + Math.cos(a) * r, b.cy + Math.sin(a) * r); } ctx.stroke();
  } else if (b.type === 'cistern') {
    ctx.fillStyle = '#6c9fc8'; ctx.beginPath(); ctx.arc(b.cx, b.cy, r * 0.55, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(60,50,40,.6)'; ctx.stroke();
  } else if (b.type === 'stepwell') {
    ctx.strokeStyle = 'rgba(110,85,55,.8)';
    for (const f of [0.8, 0.6, 0.42]) { ctx.beginPath(); rotRect(ctx, b.cx, b.cy, b.w * f, b.h * f, b.rot); ctx.stroke(); }
    ctx.fillStyle = '#5f93bf'; ctx.beginPath(); rotRect(ctx, b.cx, b.cy, b.w * 0.26, b.h * 0.26, b.rot); ctx.fill();
  } else if (b.type === 'horsemill') {
    ctx.strokeStyle = 'rgba(90,70,45,.6)'; ctx.setLineDash([1.2, 1.2]);
    ctx.beginPath(); ctx.arc(b.cx, b.cy, r * 0.65, 0, 7); ctx.stroke(); ctx.setLineDash([]);
  }
}
// The sea or lake as a shape: the part of each grid square that is under water, with the
// waterline placed between the grid's points, so the shore is smooth. Made once per town.
// The waterline of the sea or lake as a pen line, for the ink map.
function shoreInk(city) {
  if (city._shore !== undefined) return city._shore;
  const g = city.sea;
  if (!g || typeof Path2D === 'undefined') return (city._shore = null);
  const P = new Path2D();
  let any = false;
  trace(g.d, g.n - 1, g.n - 1, 0, -g.half + g.step / 2, -g.half + g.step / 2, g.step, (x1, y1, x2, y2) => { P.moveTo(x1, y1); P.lineTo(x2, y2); any = true; });
  return (city._shore = any ? P : null);
}
function seaPath(city) {
  if (city._sea !== undefined) return city._sea;
  const g = city.sea;
  if (!g || typeof Path2D === 'undefined') return (city._sea = null);
  const P = new Path2D(), { d, n, half, step } = g, X = (i) => -half + (i + 0.5) * step;
  for (let j = 0; j < n - 1; j++) {
    let run = -1;
    for (let i = 0; i < n - 1; i++) {
      const k = j * n + i, v = [d[k], d[k + 1], d[k + n + 1], d[k + n]];
      const under = (v[0] < 0) + (v[1] < 0) + (v[2] < 0) + (v[3] < 0);
      // Squares wholly under water are joined into one strip per row.
      if (under === 4) { if (run < 0) run = i; if (i < n - 2) continue; }
      if (run >= 0) { const end = under === 4 ? i + 1 : i; P.rect(X(run), X(j), (end - run) * step, step); run = -1; }
      if (under === 0 || under === 4) continue;
      const C = [[X(i), X(j)], [X(i + 1), X(j)], [X(i + 1), X(j + 1)], [X(i), X(j + 1)]];
      let first = true;
      const pt = (x, y) => { first ? P.moveTo(x, y) : P.lineTo(x, y); first = false; };
      for (let q = 0; q < 4; q++) {
        const a = v[q], b = v[(q + 1) & 3], p0 = C[q], p1 = C[(q + 1) & 3];
        if (a < 0) pt(p0[0], p0[1]);
        if ((a < 0) !== (b < 0)) { const t = a / (a - b); pt(p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t); }
      }
      P.closePath();
    }
  }
  return (city._sea = P);
}

// The waterfront: quays and wharves along the water's edge, piers and jetties run out
// from them, the boats tied up alongside or drawn up on the shore, and the ferries.
// A town's bridges from the air (data/aerial.json, bridge). Each is one deck from bank to
// bank, not a piece for each stretch of the street it carries: its shadow on the water, its
// timbers darker at the edges, the wear of the way carried across, and the road's earth
// trodden on to each end of it, so that the way runs on to the bridge and off again.
function bridgesAir(ctx, city) {
  if (!city._decks) {
    city._decks = [];
    for (const st of city.streets) {
      if (st.kind === 'lane') continue;
      let run = null;
      const done = () => { if (run && run.length > 1) city._decks.push({ pts: run, w: st.w, paved: st.road === 'imperial road' }); run = null; };
      for (let i = 1; i < st.pts.length; i++) {
        const [ax, ay] = st.pts[i - 1], [bx, by] = st.pts[i], mx = (ax + bx) / 2, my = (ay + by) / 2;
        const over = city.inRiver(mx, my, 2) && !city.inSea(mx, my) && (city.crossKind ? city.crossKind(mx, my) : 'bridge') === 'bridge';
        if (over) { if (!run) run = [[ax, ay]]; run.push([bx, by]); } else done();
      }
      done();
    }
    // Where two streets meet on a bridge it is one bridge: the first crumb of the second
    // street is no deck of its own, and where two decks meet end to end neither has the
    // bank's earth on that end.
    const D = city._decks, len = (d) => d.pts.reduce((a, p, k) => a + (k ? Math.hypot(p[0] - d.pts[k - 1][0], p[1] - d.pts[k - 1][1]) : 0), 0);
    const ends = (d) => [d.pts[0], d.pts[d.pts.length - 1]];
    const touch = (a, b) => ends(a).some((p) => ends(b).some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < Math.max(a.w, b.w) * 1.2));
    for (const d of D) d.len = len(d);
    city._decks = D.filter((d) => !(d.len < d.w * 2 && D.some((o) => o !== d && o.len > d.len && touch(d, o))));
    for (const d of city._decks) d.open = ends(d).map((p) => !city._decks.some((o) => o !== d && ends(o).some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < Math.max(d.w, o.w) * 1.2)));
  }
  const BR = AIR.bridge, [sx, sy] = AIR.sun.to, off = BR.height * AIR.sun.length;
  const line = (pts, dx = 0, dy = 0) => { ctx.beginPath(); pts.forEach(([x, y], k) => (k ? ctx.lineTo(x + dx, y + dy) : ctx.moveTo(x + dx, y + dy))); ctx.stroke(); };
  ctx.save();
  ctx.lineCap = 'butt'; ctx.lineJoin = 'round'; ctx.setLineDash([]);
  ctx.strokeStyle = airCss(AIR.shadow);
  for (const d of city._decks) { ctx.lineWidth = d.w + BR.over; line(d.pts, sx * off, sy * off); }
  // (Every deck's dark edge, then every deck: where two cross there is no edge between them.)
  ctx.strokeStyle = onGround(BR.edge);
  for (const d of city._decks) { ctx.lineWidth = d.w + BR.over; line(d.pts); }
  for (const d of city._decks) { ctx.strokeStyle = onGround(d.paved ? BR.stone : BR.timber); ctx.lineWidth = d.w + BR.over - 1; line(d.pts); }
  for (const d of city._decks) {
    ctx.strokeStyle = onGround(AIR.roads.worn, BR.wear); ctx.lineWidth = d.w * 0.5; line(d.pts);
    // The road's earth, trodden on to each end.
    for (const end of [0, 1]) {
      if (!d.open[end]) continue;
      const n = d.pts.length, a = d.pts[end ? n - 1 : 0], b = d.pts[end ? n - 2 : 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, k = Math.min(1, BR.lap / L);
      const to = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k], g = ctx.createLinearGradient(a[0], a[1], to[0], to[1]);
      g.addColorStop(0, onGround(AIR.roads.earth, 0.95)); g.addColorStop(1, onGround(AIR.roads.earth, 0));
      ctx.strokeStyle = g; ctx.lineWidth = d.w + BR.over - 1; line([a, to]);
    }
  }
  ctx.restore();
}

function drawWaterfront(ctx, city, px, withBoats) {
  ctx.lineJoin = 'round'; ctx.lineCap = 'butt';
  for (const q of city.quays || []) {
    ctx.strokeStyle = q.stone ? '#877f72' : '#6a4f33'; ctx.lineWidth = q.w + Math.max(0.8, px);
    polyline(ctx, q.pts); ctx.stroke();
    ctx.strokeStyle = q.stone ? '#c4bba8' : '#a27e54'; ctx.lineWidth = q.w;
    polyline(ctx, q.pts); ctx.stroke();
  }
  for (const f of city.ferries || []) {
    // The ferry's rope from bank to bank, and a landing stage at each end of it.
    const c = Math.cos(f.a), sn = Math.sin(f.a), h = f.w / 2;
    ctx.strokeStyle = 'rgba(60,45,30,.8)'; ctx.lineWidth = Math.max(0.6, 0.8 * px); ctx.setLineDash([3, 3]);
    ctx.beginPath(); ctx.moveTo(f.x - c * h, f.y - sn * h); ctx.lineTo(f.x + c * h, f.y + sn * h); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#8a6a45';
    for (const sd of [1, -1]) { ctx.beginPath(); rotRect(ctx, f.x + c * (h + 1) * sd, f.y + sn * (h + 1) * sd, 6, 5, f.a); ctx.fill(); }
  }
  for (const p of city.piers || []) {
    ctx.fillStyle = '#8a6a45'; ctx.beginPath(); rotRect(ctx, p.x, p.y, p.len || 34, p.w || 4, p.a); ctx.fill();
    ctx.strokeStyle = 'rgba(60,42,24,.7)'; ctx.lineWidth = Math.max(0.3, 0.5 * px); ctx.stroke();
  }
  if (withBoats) for (const b of city.boats || []) drawBoat(ctx, b, px);
}

// A boat seen from above: a pointed hull, or the blunt one of a barge or a ferry. A hull
// on a boatyard's slip is new pale timber; a ship has its mast and its yard.
function drawBoat(ctx, b, px) {
  const L = b.len / 2, W = b.w / 2;
  ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.a);
  const hull = (k) => {
    ctx.beginPath();
    if (b.kind === 'barge' || b.kind === 'ferry') {
      ctx.moveTo(-L * k, -W * 0.82 * k); ctx.lineTo(L * 0.7 * k, -W * k); ctx.quadraticCurveTo(L * 1.08 * k, 0, L * 0.7 * k, W * k); ctx.lineTo(-L * k, W * 0.82 * k); ctx.closePath();
    } else {
      ctx.moveTo(L * k, 0); ctx.quadraticCurveTo(L * 0.25 * k, -W * 1.25 * k, -L * 0.82 * k, -W * 0.78 * k);
      ctx.quadraticCurveTo(-L * 1.08 * k, 0, -L * 0.82 * k, W * 0.78 * k); ctx.quadraticCurveTo(L * 0.25 * k, W * 1.25 * k, L * k, 0);
    }
  };
  hull(1); ctx.fillStyle = b.slip ? '#b79a6e' : '#5e4228'; ctx.fill();
  ctx.strokeStyle = 'rgba(35,24,14,.85)'; ctx.lineWidth = Math.max(0.25, 0.4 * px); ctx.stroke();
  hull(0.7); ctx.fillStyle = b.slip ? '#dcc8a0' : '#a98458'; ctx.fill();
  if (b.kind === 'ship' && !b.slip) {
    ctx.strokeStyle = '#ece4d2'; ctx.lineWidth = 1.1; ctx.beginPath(); ctx.moveTo(L * 0.1, -W * 1.15); ctx.lineTo(L * 0.1, W * 1.15); ctx.stroke();
    ctx.fillStyle = '#3d2a18'; ctx.beginPath(); ctx.arc(L * 0.1, 0, 0.75, 0, 7); ctx.fill();
  } else if (b.kind === 'boat' && !b.slip) {
    ctx.strokeStyle = 'rgba(60,42,24,.75)'; ctx.lineWidth = 0.35;
    for (const t of [-0.3, 0.15]) { ctx.beginPath(); ctx.moveTo(L * t, -W * 0.62); ctx.lineTo(L * t, W * 0.62); ctx.stroke(); }
  }
  ctx.restore();
}

// A field's box as four corners, and a town's own close by the shape its people give a
// plot (places/fields.js); and either put on a path.
const boxPts = (f) => { const c = Math.cos(f.rot), s = Math.sin(f.rot); return [[-f.w / 2, -f.h / 2], [f.w / 2, -f.h / 2], [f.w / 2, f.h / 2], [-f.w / 2, f.h / 2]].map(([u, v]) => [f.cx + u * c - v * s, f.cy + u * s + v * c]); };
const closePts = (f) => (f.plot && f.plot !== 'rect' ? plotOutline(f) : boxPts(f));
function tracePts(P, pts) {
  P.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) P.lineTo(pts[i][0], pts[i][1]);
  P.closePath();
}

function rotRect(ctx, cx, cy, w, h, rot) {
  const c = Math.cos(rot), s = Math.sin(rot);
  const p = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([u, v]) => [cx + u * c - v * s, cy + u * s + v * c]);
  ctx.moveTo(p[0][0], p[0][1]);
  for (let i = 1; i < 4; i++) ctx.lineTo(p[i][0], p[i][1]);
  ctx.closePath();
}

function polyline(ctx, pts) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
}

// The building the reader has picked out, ringed. (On its own, so that a kept picture
// of the town can have it drawn over it: ui/main.js.)
export function drawPicked(ctx, sel, px) {
  // (Ringed twice, the finer line outside: the roof itself is left clear.)
  handMark(ctx, px, (inset) => { if (ROUND.has(sel.shape)) ctx.arc(sel.cx, sel.cy, sel.w / 2 + px * 2.5 + inset, 0, 7); else rotRect(ctx, sel.cx, sel.cy, sel.w + px * 5 + inset * 2, sel.h + px * 5 + inset * 2, sel.rot); });
}

export function drawCity(ctx, city, cam, view, opts) {
  // Seen from the air: the painted drawing, every colour of it taken through the air's
  // pen, with the ground tinted and mottled and long shadows cast (render/aerial.js).
  if (theme.aerial) { airPen(ctx, true); try { return drawCityIn(ctx, city, cam, view, opts); } finally { airPen(ctx, false); } }
  if (!theme.ink) return drawCityIn(ctx, city, cam, view, opts);
  // In ink: the same drawing, every colour of it set as its tone of the one ink
  // (render/ink.js), with the trees, the water's edge and the shop signs done by hand.
  inkPen(ctx, true);
  try { return drawCityIn(ctx, city, cam, view, opts); } finally { inkPen(ctx, false); }
}
function drawCityIn(ctx, city, cam, view, opts) {
  const s = city.settlement, B = city.B, px = 1 / cam.s, inked = theme.ink;
  if (theme.aerial) groundFor(s.biome);
  if (opts.backdrop) {
    // The town stands on the land of its hex: the same ground, fields and roads as the
    // map of the country, with no patch of its own.
    opts.backdrop(ctx);
  } else {
    ctx.fillStyle = inked ? washed(GROUND[s.biome] || GROUND.other) : GROUND[s.biome] || GROUND.other;
    ctx.fillRect(-B * 2, -B * 2, B * 4, B * 4);
  }
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const pat = !inked && 1 / px > 1.2 && grain(ctx);
  if (pat) { ctx.save(); ctx.scale(0.5, 0.5); ctx.fillStyle = pat; ctx.fillRect(-B * 6, -B * 6, B * 12, B * 12); ctx.restore(); }

  // Fields: first the hex's own fields around the town (the same ones the map of the
  // country shows), with their furrows; then the closes the town keeps for itself.
  for (const f of opts.backdrop ? [] : city.outerFields || []) { // (with the hex drawn behind, they are already there)
    if (Math.abs(f.cx) > B * 1.05 + f.h || Math.abs(f.cy) > B * 1.05 + f.h) continue;
    // (Each by its own outline, which is not always a rectangle; the strips it is ploughed
    // in, or else furrows the long way of it: places/fields.js.)
    const O = f.pts || boxPts(f), long = f.w >= f.h;
    if (f.u) { drawPlot(ctx, f, O, px); continue; } // (an orchard, a vineyard or a paddock)
    ctx.fillStyle = FIELD_TINTS[f.c & 3];
    ctx.beginPath(); tracePts(ctx, O); ctx.fill();
    ctx.strokeStyle = f.n ? 'rgba(86,96,52,.34)' : 'rgba(90,80,40,.16)'; ctx.lineWidth = f.n ? 0.9 : 0.7;
    ctx.beginPath();
    for (const [x0, y0, x1, y1] of fieldLines(O, f.n ? f.n - 1 : Math.max(1, Math.min(30, Math.round((long ? f.h : f.w) / 6) - 1)), f.n && f.d ? !long : long, f.n ? 1 : 0.97)) { ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); }
    ctx.stroke();
    ctx.strokeStyle = 'rgba(86,96,52,.45)'; ctx.lineWidth = Math.max(1.2, px);
    ctx.beginPath(); tracePts(ctx, O); ctx.stroke();
  }
  for (const f of city.fields) {
    const O = closePts(f);
    if (f.u) { drawPlot(ctx, f, O, px); continue; }
    ctx.fillStyle = FIELD_COLORS[f.c];
    ctx.beginPath(); tracePts(ctx, O); ctx.fill();
    if (f.c < 4) {
      ctx.strokeStyle = 'rgba(90,80,40,.22)'; ctx.lineWidth = 0.6;
      ctx.beginPath();
      for (const [x0, y0, x1, y1] of fieldLines(O, Math.max(1, Math.min(14, Math.round(f.h / 4) - 1)), true, 0.97)) { ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); }
      ctx.stroke();
    }
  }
  // The beasts in the paddocks, the town's own and those of the country round it, once
  // there is room to see a cow.
  if (1 / px > 1.1) for (const f of [...city.fields, ...(city.outerFields || [])]) if (f.u && USES[f.u] && USES[f.u].drawn === 'fence' && Math.abs(f.cx) < B * 1.05 && Math.abs(f.cy) < B * 1.05) drawBeasts(ctx, f, f.pts || closePts(f), px);

  // What draws people where, as a faint wash on the ground (not in the view from the air).
  const quarters = !theme.aerial && opts.quarters !== false && !!city.pullAt;
  const wash = quarters && pullWash(city);
  if (wash) {
    ctx.save();
    if (opts.backdrop) { ctx.beginPath(); ctx.arc(0, 0, B, 0, 7); ctx.clip(); }
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(wash, -B, -B, 2 * B, 2 * B);
    ctx.restore();
  }
  // The lie of the land: shading and contours.
  const rel = city.elevM && reliefCanvas(city);
  if (rel) {
    ctx.save();
    if (opts.backdrop) { ctx.beginPath(); ctx.arc(0, 0, B, 0, 7); ctx.clip(); }
    ctx.imageSmoothingEnabled = true;
    if (!inked) ctx.drawImage(rel, -B, -B, 2 * B, 2 * B); // (in ink the lie of the land is told by its contour lines alone, with no shading)
    if (!theme.aerial) rel.contours.forEach((L, heavy) => { // (nobody sees contour lines from the air)
      ctx.strokeStyle = heavy ? 'rgba(115,85,50,.5)' : 'rgba(115,85,50,.28)';
      ctx.lineWidth = (heavy ? 1.3 : 0.8) * px;
      ctx.beginPath();
      for (let k = 0; k < L.length; k += 4) { ctx.moveTo(L[k], L[k + 1]); ctx.lineTo(L[k + 2], L[k + 3]); }
      ctx.stroke();
    });
    ctx.restore();
  }

  // Ruins of an older place beside the town
  if (city.ruins) {
    ctx.strokeStyle = 'rgba(90,82,72,0.9)'; ctx.lineWidth = 1.6;
    for (const w of city.ruins.walls) {
      ctx.fillStyle = 'rgba(150,140,125,0.35)';
      ctx.fillRect(w.x, w.y, w.w, w.h);
      const pts = [[w.x, w.y], [w.x + w.w, w.y], [w.x + w.w, w.y + w.h], [w.x, w.y + w.h], [w.x, w.y]];
      ctx.beginPath();
      for (let k = 0; k < 4; k++) if (k !== w.broken) { ctx.moveTo(...pts[k]); ctx.lineTo(...pts[k + 1]); }
      ctx.stroke();
    }
  }

  // Plazas
  // (From the air a market square is the same beaten earth as the streets that run into
  // it, and is laid down with them: data/aerial.json says which kinds of square are.)
  const air = theme.aerial, SQUARES = AIR.roads.squares;
  const stalls = (p) => { // rows of covered stalls
    ctx.fillStyle = 'rgba(150,90,50,.45)';
    for (let k = -2; k <= 2; k++) ctx.fillRect(p.x - p.r * 0.7, p.y + k * p.r * 0.3 - 1.2, p.r * 1.4, 2.4);
  };
  for (const p of city.plazas) {
    if (air && SQUARES[p.kind]) continue;
    ctx.fillStyle = PLAZA[p.kind] || PLAZA.market;
    if (p.kind === 'tank') {
      // Temple tank: square pool with stepped stone sides.
      ctx.fillStyle = '#cbb89a'; ctx.fillRect(p.x - p.r, p.y - p.r, p.r * 2, p.r * 2);
      ctx.strokeStyle = 'rgba(120,100,70,.6)'; ctx.lineWidth = 0.5;
      for (let k = 1; k < 4; k++) { const d = p.r * (1 - k * 0.12); ctx.strokeRect(p.x - d, p.y - d, d * 2, d * 2); }
      ctx.fillStyle = PLAZA.tank; const d = p.r * 0.55; ctx.fillRect(p.x - d, p.y - d, d * 2, d * 2);
      continue;
    }
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill();
    if (p.kind === 'bazaar') stalls(p);
  }

  // Streets: roads in from outside, then streets and lanes.
  // A darker edge under every street first, so they read as worn ways with verges.
  // The ways run into each other. The verge goes under all of them first, so that no edge
  // is ever drawn across a road; then the surfaces, the lanes first and the main streets
  // last, so that the end of a lesser way is tucked under the greater one it meets. From
  // the air they are all the one beaten earth (only an imperial road is stone), and the
  // roads in from the country are that same earth at the same width: nothing shows where
  // one way becomes another.
  if (air) {
    // (render/aerial.js lays them down in coats, and works out once where they meet.)
    drawWays(ctx, city, () => ({
      ways: city.streets.map((st) => ({ pts: st.pts, w: st.w, paved: st.road === 'imperial road', old: st.road === 'overgrown imperial road', stub: !!st.adopted, through: !!st.road })),
      areas: city.plazas.filter((p) => SQUARES[p.kind]).map((p) => ({ x: p.x, y: p.y, r: p.r, paved: SQUARES[p.kind] === 'paved' })),
    }), 1, px);
    for (const p of city.plazas) if (p.kind === 'bazaar') stalls(p);
  } else {
    ctx.strokeStyle = 'rgba(95,75,50,.35)';
    for (const st of city.streets) {
      if (st.road === 'overgrown imperial road') continue;
      ctx.lineWidth = st.w + Math.max(1.2, 1.5 * px);
      polyline(ctx, st.pts); ctx.stroke();
    }
    for (const kind of ['lane', 'street', 'main']) {
      for (const st of city.streets) {
        if (st.kind !== kind) continue;
        ctx.strokeStyle = st.road ? ROAD[st.road] : STREET[st.kind];
        ctx.lineWidth = st.w;
        ctx.setLineDash(st.road === 'overgrown imperial road' ? [6, 5] : []);
        polyline(ctx, st.pts); ctx.stroke();
      }
    }
    ctx.setLineDash([]);
  }

  // Water: the river, the sea or lake, then bridges where streets cross the river. With land drawn
  // around the town, its water stops at the town's edge and the hex's carries on.
  ctx.save();
  if (opts.backdrop) { ctx.beginPath(); ctx.arc(0, 0, B * 0.98, 0, 7); ctx.clip(); }
  if (city.river) {
    // The continent's own river lines, at their true width.
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    // (In ink: each bank a pen line, and the wash between them.)
    if (inked) for (const ln of city.river.lines) {
      ctx.strokeStyle = dye('river'); ctx.lineWidth = ln.hw * 2 + Math.max(1.4, 1.6 * px);
      polyline(ctx, ln.pts); ctx.stroke();
    }
    for (const ln of city.river.lines) {
      ctx.strokeStyle = inked ? water() : theme.aerial ? onGround(AIR.water.river) : riverColor((ln.hw * 2) / 1609.34 / 0.06);
      ctx.lineWidth = ln.hw * 2;
      polyline(ctx, ln.pts); ctx.stroke();
    }
  }
  // (The sea goes over the river: a river ends at its mouth, not out in the bay.)
  const sea = seaPath(city);
  if (sea) {
    ctx.fillStyle = ctx.strokeStyle = inked ? water() : theme.aerial ? onGround(city.water && city.water.lake ? AIR.water.lake : AIR.water.sea) : city.water && city.water.lake ? '#6c9fc8' : '#5b8fbd';
    ctx.lineWidth = 1; // seals the hairlines between the pieces of the shape
    ctx.fill(sea); ctx.stroke(sea);
    const shore = inked && shoreInk(city);
    if (shore) { ctx.strokeStyle = ink(); ctx.lineWidth = Math.max(1.2, 1.3 * px); ctx.stroke(shore); }
  }
  if (city.river) {
    // Bridges. Where the world's road crosses here by a ford the stones show through
    // the water instead; where it crosses by ferry, or its bridge fell long ago, the
    // river runs unbroken.
    ctx.lineCap = 'butt';
    if (theme.aerial) bridgesAir(ctx, city);
    for (const st of city.streets) {
      if (st.kind === 'lane') continue;
      for (let i = 1; i < st.pts.length; i++) {
        const [ax, ay] = st.pts[i - 1], [bx, by] = st.pts[i], mx = (ax + bx) / 2, my = (ay + by) / 2;
        if (!city.inRiver(mx, my, 2) || city.inSea(mx, my)) continue;
        const kind = city.crossKind ? city.crossKind(mx, my) : 'bridge';
        if (kind === 'bridge' && theme.aerial) continue; // (drawn whole, above)
        if (kind === 'bridge') { ctx.strokeStyle = '#8a6a45'; ctx.setLineDash([]); ctx.lineWidth = st.w + 2; }
        else if (kind === 'ford') { ctx.strokeStyle = 'rgba(236,228,208,.9)'; ctx.setLineDash([1.5, 3.5]); ctx.lineWidth = Math.max(2.5, st.w * 0.6); }
        else continue;
        ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
      }
    }
    ctx.setLineDash([]);
  }
  ctx.restore();
  drawWaterfront(ctx, city, px, true);
  ctx.lineCap = 'round';

  // Qanats (a line of shafts over a buried channel) and aqueducts (a raised stone channel).
  for (const q of city.qanats || []) {
    const [[ax, ay], [bx, by]] = q.pts, L = Math.hypot(bx - ax, by - ay);
    ctx.strokeStyle = 'rgba(120,95,60,.35)'; ctx.lineWidth = 1; ctx.setLineDash([3, 4]);
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke(); ctx.setLineDash([]);
    for (let t = 0; t < L; t += 28) {
      const x = ax + ((bx - ax) * t) / L, y = ay + ((by - ay) * t) / L;
      ctx.fillStyle = '#c9b58e'; ctx.beginPath(); ctx.arc(x, y, 3, 0, 7); ctx.fill();
      ctx.fillStyle = '#4b3a28'; ctx.beginPath(); ctx.arc(x, y, 1.1, 0, 7); ctx.fill();
    }
  }
  for (const a of city.aqueducts || []) {
    ctx.strokeStyle = '#8e8676'; ctx.lineWidth = 5; polyline(ctx, a.pts); ctx.stroke();
    ctx.strokeStyle = '#6c9fc8'; ctx.lineWidth = 1.4; polyline(ctx, a.pts); ctx.stroke();
  }

  // The ground kept for the dead, with what stands on it (places/graves.js).
  drawGraves(ctx, city, px, 1 / px > 1.5);

  // Buildings: shape and colour follow each building's culture.
  const sel = opts.selBuilding;
  const lw = Math.max(0.3, 0.7 * px);
  for (const b of city.buildings) {
    if (!b.pen) continue;
    ctx.fillStyle = 'rgba(170,150,105,.55)'; ctx.strokeStyle = 'rgba(110,80,50,.8)'; ctx.lineWidth = Math.max(0.4, 0.8 * px);
    ctx.setLineDash([1.5, 1.2]);
    ctx.beginPath(); ctx.arc(b.pen.x, b.pen.y, b.pen.r, 0, 7); ctx.fill(); ctx.stroke();
    ctx.setLineDash([]);
  }
  // Only what is in view is drawn; close up that is a small part of a big town.
  const style = styleOfCity(city), vw = view.w / 2 / cam.s + 40, vh = view.h / 2 / cam.s + 40;
  const seen = city.buildings.filter((b) => Math.abs(b.cx - cam.x) < vw && Math.abs(b.cy - cam.y) < vh);
  if (theme.aerial) {
    // From the air: everything so far lies on the ground and takes the ground's tint and
    // mottling; what stands on it is drawn after, in full light, each thing throwing a
    // shadow as long as it is high.
    groundAir(ctx, cam, view);
    for (const w of [city.innerWall, city.wall]) if (w && w.runs) wallShadow(ctx, w, Math.max(2, w.top || w.T || 3));
    castShadows(ctx, seen);
  } else if (!inked) {
    // (A painted plan gives each building a soft shadow. An ink one has none: it is the
    // map of the country drawn closer, and a map throws no shadows.)
    ctx.fillStyle = 'rgba(35,28,18,.28)';
    for (const b of seen) buildingShadow(ctx, b, Math.min(2.2, 0.8 + Math.min(b.w, b.h) * 0.08));
  }
  for (const b of seen) {
    // The roof is the people's; a special kind of building leans toward its own colour.
    drawShape(ctx, b, roofLook(b, style, TYPES[b.type].plainRoof ? null : TYPES[b.type].color, quarters ? pullLean(b) : null), lw, Math.min(b.w, b.h) > 15 * px);
    if (TYPES[b.type].works) drawWorks(ctx, b, px);
  }
  drawTrees(ctx, city.trees, px, { x0: cam.x - vw, x1: cam.x + vw, y0: cam.y - vh, y1: cam.y + vh });

  // Walls, towers and gates, and what closes the river (render/walls.js).
  // (An older wall, where the town has outgrown one, under the newer.)
  drawWall(ctx, city.innerWall, px, false);
  drawWall(ctx, city.wall, px, false);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.setLineDash([]);

  if (sel) drawPicked(ctx, sel, px);

  drawNames(ctx, city, cam, view, opts, px, inked);
}

// ---- Names and signs --------------------------------------------------------------------
// Everything written on the town is set down so that nothing lies over anything else. The
// candidates are taken in order of how much they matter (the names of quarters, the roads
// out, the gates, then each building's sign by its kind's rank in data/buildings.json, the
// keep before the temple before the inns before the shops, and the larger building first
// among equals); each takes its place only if the place is free, and a building's name
// tries below it, above it and to either side. What finds no room waits for the map to be
// zoomed in, when the same signs stand further apart. Only what is in view (and a little
// beyond it, so that names do not come and go at the edge as the map is moved) is tried.
const widths = new Map(); // how wide a piece of text is, per unit of letter height
function textWidth(ctx, text, serif) {
  const key = (serif ? 's:' : 'p:') + text;
  let w = widths.get(key);
  if (w === undefined) {
    ctx.font = `100px ${serif ? SC_TYPE : BOOK_TYPE}`;
    w = ctx.measureText(text).width / 100;
    if (widths.size > 8000) widths.clear();
    widths.set(key, w);
  }
  return w;
}
// How large each quarter of a town is: how many of its buildings stand in it, and the
// ground they stand on (a disc as wide as they are spread). The larger quarters are named
// first, and all the names together are given a share of the town's ground to lie on.
const QUARTERS = new WeakMap();
function quartersOf(city) {
  let q = QUARTERS.get(city);
  if (q) return q;
  q = city.districts.map(() => ({ n: 0, x: 0, y: 0, d2: 0, area: 0 }));
  for (const b of city.buildings) { const k = q[b.district]; if (k) { k.n++; k.x += b.cx; k.y += b.cy; } }
  for (const k of q) if (k.n) { k.x /= k.n; k.y /= k.n; }
  for (const b of city.buildings) { const k = q[b.district]; if (k) k.d2 += (b.cx - k.x) ** 2 + (b.cy - k.y) ** 2; }
  for (const k of q) if (k.n) k.area = Math.PI * 2 * k.d2 / k.n; // (buildings spread evenly over a disc lie, on the mean, at its radius over the root of two)
  QUARTERS.set(city, q);
  return q;
}
// The names of a town's quarters may cover this share of the town's own ground, and no
// more (or of this much of the page, where the town is larger than that); and on a page
// narrower than this (a phone's) everything is lettered smaller, down to this much of its
// size.
const NAMES_SHARE = 0.24, NAMES_PAGE = 0.5, SMALL_PAGE = 420, SMALL_TYPE = 0.8;
function drawNames(ctx, city, cam, view, opts, px, inked) {
  const zoom = cam.s / opts.fitS;
  // (The page is what the reader sees: the picture drawn may be wider than it.)
  const page = opts.page || view, small = Math.max(SMALL_TYPE, Math.min(1, Math.min(page.w, page.h) / SMALL_PAGE));
  const mx = view.w / 2 * px + 160 * px, my = view.h / 2 * px + 160 * px;
  const seen = (x, y) => Math.abs(x - cam.x) < mx && Math.abs(y - cam.y) < my;
  const taken = [];                                   // the boxes already written in: [x0, y0, x1, y1]
  // (What lies over the map on the page, its tools and the chip at its corner, has its place already.)
  const fixed = (opts.avoid || []).map(([x0, y0, x1, y1]) => [cam.x + (x0 - page.w / 2) * px, cam.y + (y0 - page.h / 2) * px, cam.x + (x1 - page.w / 2) * px, cam.y + (y1 - page.h / 2) * px]);
  taken.push(...fixed);
  const free = (b) => { for (const o of taken) if (b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]) return false; return true; };
  const boxOf = (text, x, y, size, serif) => { const w = textWidth(ctx, text, serif) * size / 2 + size * 0.25, h = size * 0.62; return [x - w, y - h, x + w, y + h]; };
  const later = [];                                   // written last, over the signs
  const write = (text, x, y, size, o) => { taken.push(boxOf(text, x, y, size, o.serif)); later.push([text, x, y, size, o]); };
  // The names of the quarters, from far off; the roads out; the ruins beside the town.
  // (The names of quarters that lie close together are first moved gently apart, each
  // staying over its own quarter, so that they do not pile up in the middle of the town;
  // and as the map is brought close enough for the signs of single buildings to be read,
  // they fade and are gone.) Where the town is small on the page, so that the names of all
  // its quarters would hide it, the largest quarters are named and the rest wait until the
  // map is brought closer.
  if (zoom < 2.6) {
    const o = { serif: true, color: 'rgba(110,30,25,.9)', halo: 'rgba(244,236,216,.75)', alpha: Math.min(1, (2.6 - zoom) / 0.9) }, size = 14 * px * small;
    const Q = quartersOf(city), ground = Math.min(Q.reduce((a, k) => a + k.area, 0), page.w * page.h * px * px * NAMES_PAGE) * NAMES_SHARE;
    const edgeX = page.w / 2 * px - 6 * px, onPage = (x, y) => Math.abs(x - cam.x) < page.w / 2 * px && Math.abs(y - cam.y) < page.h / 2 * px;
    const all = city.districts.map((d, i) => ({ d, i, x: d.x, y: d.y, w: textWidth(ctx, d.name, true) * size / 2 + size * 0.25, h: size * 0.62 })).sort((a, b) => Q[b.i].n - Q[a.i].n || a.i - b.i);
    const L = [];
    let covered = 0;
    for (const l of all) { covered += 4 * l.w * l.h; if (L.length && covered > ground) break; L.push(l); }
    for (let turn = 0; turn < 16; turn++) {
      let pushed = false;
      // (out from under the page's tools first)
      for (const l of L) for (const f of fixed) {
        const ox = Math.min(l.x + l.w, f[2]) - Math.max(l.x - l.w, f[0]), oy = Math.min(l.y + l.h, f[3]) - Math.max(l.y - l.h, f[1]);
        if (ox <= 0 || oy <= 0) continue;
        pushed = true;
        if (ox < oy) l.x += l.x > (f[0] + f[2]) / 2 ? ox : -ox; else l.y += l.y > (f[1] + f[3]) / 2 ? oy : -oy;
      }
      for (let a = 0; a < L.length; a++) for (let b = a + 1; b < L.length; b++) {
        const A = L[a], B = L[b], ox = A.w + B.w + size * 0.7 - Math.abs(A.x - B.x), oy = A.h + B.h + size * 0.45 - Math.abs(A.y - B.y);
        if (ox <= 0 || oy <= 0) continue;
        pushed = true;
        if (oy < ox * 0.7) { const s = ((A.y < B.y || (A.y === B.y && a < b)) ? -1 : 1) * oy / 2; A.y += s; B.y -= s; } else { const s = (A.x <= B.x ? -1 : 1) * ox / 2; A.x += s; B.x -= s; }
      }
      for (const l of L) {
        l.x = l.d.x + Math.max(-l.w * 0.9, Math.min(l.w * 0.9, l.x - l.d.x)); l.y = l.d.y + Math.max(-size * 4.6, Math.min(size * 4.6, l.y - l.d.y));
        // (The name of a quarter that is on the page is not cut off by the page's edge.)
        if (edgeX > l.w && onPage(l.d.x, l.d.y)) l.x = Math.max(cam.x - edgeX + l.w, Math.min(cam.x + edgeX - l.w, l.x));
      }
      if (!pushed) break;
    }
    for (const l of L) {
      const box = [l.x - l.w, l.y - l.h, l.x + l.w, l.y + l.h];
      if (!free(box)) continue;
      if (o.alpha > 0.35) taken.push(box); // (a name nearly gone does not keep a sign from its place)
      later.push([l.d.name, l.x, l.y, size, o]);
    }
  }
  for (const e of city.exitRoads) {
    if (!e.names.length) continue;
    const P = e.street.pts, n = P.length;
    const [x, y] = e.labelAt || P[Math.max(0, n - 8)];
    const [x2, y2] = e.labelAt || P[Math.max(0, n - 12)];
    const size = 12 * px * small, o = { serif: true, color: 'rgba(60,45,30,.95)' };
    // (Where a road goes to more places than the page is wide, the nearest is named.)
    let text = `to ${e.names.join(' & ')}`;
    if (e.names.length > 1 && textWidth(ctx, text, true) * size > (page.w - 28) * px) text = `to ${e.names[0]} & beyond`;
    let lx = x + (x2 - x) * 0.5, ly = y + (y2 - y) * 0.5 - 10 * px;
    // (A road that leaves at the page's edge has its name kept on the page.)
    const half = textWidth(ctx, text, true) * size / 2 + size * 0.25, limX = page.w / 2 * px - half - 8 * px, limY = page.h / 2 * px - size * 1.4;
    const kept = limX > 0 && limY > 0 && Math.abs(x - cam.x) < page.w / 2 * px && Math.abs(y - cam.y) < page.h / 2 * px;
    if (kept) { lx = Math.max(cam.x - limX, Math.min(cam.x + limX, lx)); ly = Math.max(cam.y - limY, Math.min(cam.y + limY, ly)); }
    for (const dy of [0, -1.3, 1.3, -2.6, 2.6]) {
      const yy = ly + dy * size;
      if (kept && Math.abs(yy - cam.y) > limY) continue;
      // (moved sideways out from under the page's tools, where it would lie under them)
      let xx = lx;
      for (const f of fixed) { const b = boxOf(text, xx, yy, size, true); if (b[0] < f[2] && b[2] > f[0] && b[1] < f[3] && b[3] > f[1]) xx += f[0] - b[2] > b[0] - f[2] ? f[0] - b[2] - px : f[2] - b[0] + px; }
      if (kept && Math.abs(xx - cam.x) > limX) continue;
      if (free(boxOf(text, xx, yy, size, true))) { write(text, xx, yy, size, o); break; }
    }
  }
  if (city.ruins) { const text = `Ruins of ${city.ruins.name}`, size = 13 * px * small; if (free(boxOf(text, city.ruins.x, city.ruins.y, size, true))) write(text, city.ruins.x, city.ruins.y, size, { serif: true, color: 'rgba(80,65,50,.95)' }); }
  // Each gate by its name, once there is room to read it.
  if (zoom > 1.3) for (const g of [...((city.wall && city.wall.gates) || []), ...((city.innerWall && city.innerWall.gates) || [])]) {
    if (!g.name || !seen(g.x, g.y)) continue;
    const size = 10.5 * px, y = g.y - 13 * px - Math.max(5, g.w);
    if (free(boxOf(g.name, g.x, y, size, true))) write(g.name, g.x, y, size, { serif: true, color: 'rgba(60,45,30,.95)' });
  }
  // Signs: a steady-sized icon on a pale badge, so it reads at any zoom. Where two would
  // lie over each other, the one that matters more is shown.
  if (zoom > 1.6) {
    const fs = 12 * px, r = SIGN_DISC * px, gap = r * 0.86;
    const signed = city.buildings.filter((b) => (b.type === 'shop' || TYPES[b.type].icon) && seen(b.cx, b.cy));
    signed.sort((a, b) => (TYPES[a.type].sign || 99) - (TYPES[b.type].sign || 99) || b.w * b.h - a.w * a.h || a.id - b.id);
    const shown = [];
    for (const b of signed) {
      const box = [b.cx - gap, b.cy - gap, b.cx + gap, b.cy + gap];
      if (!free(box)) continue;
      taken.push(box); shown.push(b);
      // The medallion: muted parchment in a sepia ring (and, from the air, its shadow).
      const disc = inked ? 'rgba(250,244,228,0.92)' : theme.aerial ? airCss(SIGNS.disc, 0.96) : css(SIGNS.disc, 0.96), ring = inked ? 'rgba(60,45,30,0.7)' : theme.aerial ? airCss(SIGNS.ring) : css(SIGNS.ring);
      if (theme.aerial) { ctx.fillStyle = asIs(SIGNS.shade); ctx.beginPath(); ctx.arc(b.cx + 1.1 * px, b.cy + 1.5 * px, r * 1.04, 0, 7); ctx.fill(); }
      ctx.fillStyle = disc; ctx.strokeStyle = ring; ctx.lineWidth = (inked ? 1 : 1.3) * px;
      ctx.beginPath(); ctx.arc(b.cx, b.cy, r, 0, 7); ctx.fill(); ctx.stroke();
      drawSign(ctx, iconFor(b), b.cx, b.cy, SIGN_ACROSS * px, inked ? 'rgba(52,38,24,0.95)' : theme.aerial ? airCss(SIGNS.ink) : css(SIGNS.ink));
    }
    // Their names: the great houses first and from farther off, the rest close up.
    for (const b of shown) {
      const T = TYPES[b.type];
      if (!T.named || !b.name || zoom <= (T.sign <= 4 ? 2.3 : 3.2)) continue;
      const size = fs * 0.85, half = Math.max(b.w, b.h) / 2, w = textWidth(ctx, b.name, false) * size / 2;
      const spots = [[b.cx, b.cy + Math.max(half, r) + fs * 0.7], [b.cx, b.cy - Math.max(half, r) - fs * 0.7], [b.cx + r + w + 3 * px, b.cy], [b.cx - r - w - 3 * px, b.cy]];
      for (const [x, y] of spots) if (free(boxOf(b.name, x, y, size, false))) { write(b.name, x, y, size, {}); break; }
    }
  }
  for (const [text, x, y, size, o] of later) label(ctx, text, x, y, size, o);
}

export function cityHit(city, x, y) {
  let best = null, bd = 6;
  for (const b of city.buildings) {
    const c = Math.cos(-b.rot), s = Math.sin(-b.rot);
    const u = (x - b.cx) * c - (y - b.cy) * s, v = (x - b.cx) * s + (y - b.cy) * c;
    const dx = Math.max(Math.abs(u) - b.w / 2, 0), dy = Math.max(Math.abs(v) - b.h / 2, 0);
    const d = Math.hypot(dx, dy);
    if (d < bd) { bd = d; best = b; }
  }
  return best;
}

// A plot that is not ploughed (places/fields.js, data/fields.json "uses"), on the town's
// own map: the grass of an orchard (its trees are among the town's trees), a vineyard with
// its rows of vines, a paddock inside its fence.
const PLOTS = TABLES.paints.plots, BEASTS = TABLES.paints.beasts, USES = TABLES.fields.uses;
function drawPlot(ctx, f, O, px) {
  const inked = theme.ink, long = f.w >= f.h, use = USES[f.u] || {};
  ctx.fillStyle = inked ? washed(PLOTS.town[f.u], KEEP.fields) : PLOTS.town[f.u];
  ctx.beginPath(); tracePts(ctx, O); ctx.fill();
  if (use.drawn === 'rows') {
    // Rows of vines: lines of short marks the long way of the plot.
    const n = Math.max(2, Math.min(40, Math.round((long ? f.h : f.w) / use.apart) - 1));
    ctx.strokeStyle = inked ? dye('wood', 0.8, 0.8) : PLOTS.vine; ctx.lineWidth = Math.max(0.9, 1.1 * px); ctx.setLineDash([Math.max(1.1, 1.3 * px), Math.max(1.3, 1.6 * px)]);
    ctx.beginPath();
    for (const [x0, y0, x1, y1] of fieldLines(O, n, long, 0.94)) { ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); }
    ctx.stroke(); ctx.setLineDash([]);
  }
  if (use.drawn === 'fence') {
    // A rail fence: the rail, and a post every few paces.
    ctx.strokeStyle = inked ? ink(0.6) : PLOTS.fence; ctx.lineWidth = Math.max(0.35, (theme.aerial ? 1 : 0.7) * px);
    ctx.beginPath(); tracePts(ctx, O); ctx.stroke();
    ctx.lineWidth = Math.max(0.9, (theme.aerial ? 2.1 : 1.7) * px); ctx.setLineDash([Math.max(0.5, 1.1 * px), Math.max(2.6, 4 * px)]);
    ctx.beginPath(); tracePts(ctx, O); ctx.stroke(); ctx.setLineDash([]);
  } else {
    ctx.strokeStyle = inked ? ink(0.45) : 'rgba(86,96,52,.45)'; ctx.lineWidth = Math.max(0.5, 0.8 * px);
    ctx.beginPath(); tracePts(ctx, O); ctx.stroke();
  }
}
// The beasts of a paddock: a few of its kind, standing where they like. (Worked out from
// where the paddock lies, so they are the same every time it is drawn.)
function drawBeasts(ctx, f, O, px) {
  const P = USES[f.u], kind = BEASTS[f.t] ? f.t : P.beast, [len, wid] = BEASTS.size[kind], cols = BEASTS[kind];
  let h = (Math.imul(Math.round(f.cx * 5) | 0, 73856093) ^ Math.imul(Math.round(f.cy * 5) | 0, 19349663)) >>> 0;
  const r = () => { h = (Math.imul(h ^ (h >>> 15), 2246822507) + 0x9e3779b9) >>> 0; return (h >>> 8) / 16777216; };
  let area = 0;
  for (let k = 0; k < O.length; k++) { const a = O[k], b = O[(k + 1) % O.length]; area += a[0] * b[1] - b[0] * a[1]; }
  area = Math.abs(area) / 2;
  const n = Math.max(P.least, Math.min(P.many, Math.round(area / P.room)));
  const spots = plotRows(O, f.rot + 0.6, Math.max(len * 2, Math.sqrt(area / n) * 0.8), len, n * 3);
  const inked = theme.ink;
  for (let k = 0; k < n && spots.length; k++) {
    const [x0, y0] = spots.splice(Math.floor(r() * spots.length), 1)[0], a = r() * 6.283, x = x0 + (r() - 0.5) * len, y = y0 + (r() - 0.5) * len;
    const c = Math.cos(a), sn = Math.sin(a), L = Math.max(len, 2.2 * px) / 2, Wd = Math.max(wid, 1.2 * px) / 2;
    if (!inked) { ctx.fillStyle = 'rgba(35,28,18,.28)'; ctx.beginPath(); ctx.ellipse(x + 0.35, y + 0.35, L, Wd, a, 0, 7); ctx.fill(); }
    ctx.fillStyle = inked ? ink(0.72) : cols[Math.floor(r() * cols.length)];
    ctx.beginPath(); ctx.ellipse(x, y, L, Wd, a, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(x + c * (L + Wd * 0.5), y + sn * (L + Wd * 0.5), Wd * 0.62, 0, 7); ctx.fill(); // its head
  }
}

// The ground a place keeps for its dead (places/graves.js): its bound, and each thing that
// stands on it, by kind. Some rites are open ground (mounds, stones, platforms, pyres) and
// some are built (house-tombs, benches, towers); a grove's trees are among the town's own
// trees and are drawn with them. Sizes are in metres; nothing is drawn smaller than the
// eye can pick out at the scale it is seen at.
const GRAVE = TABLES.paints.graves;
function drawGraves(ctx, city, px, named) {
  const g = city.graves;
  if (!g || !g.marks) return;
  const inked = theme.ink, O = boxPts(g), lw = Math.max(0.3, 0.7 * px), least = (v, n) => Math.max(v, n * px);
  const pen = inked ? ink(0.75) : GRAVE.line, shade = inked ? ink(0.16) : GRAVE.shade;
  ctx.lineJoin = 'round'; ctx.lineCap = 'butt';
  // The ground itself, where it is fenced or walled off: turf kept short, or bare earth.
  // (An open field of mounds or cairns has no edge: they stand on the land as it is.)
  if (g.bound === 'wall' || g.bound === 'fence') {
    ctx.fillStyle = inked ? stain('ruin', 0.1) : GRAVE.ground;
    ctx.beginPath(); tracePts(ctx, O); ctx.fill();
  }
  // What is round it: a wall or a fence, open at the gate on the side toward the town.
  if (g.bound === 'wall' || g.bound === 'fence') {
    const wall = g.bound === 'wall';
    ctx.strokeStyle = inked ? ink(wall ? 0.8 : 0.5) : wall ? GRAVE.wall : GRAVE.fence; ctx.lineWidth = least(wall ? 0.9 : 0.4, wall ? 1.1 : 0.7);
    ctx.setLineDash(wall ? [] : [least(1.6, 3), least(1.2, 2)]);
    ctx.lineCap = wall ? 'square' : 'butt';
    ctx.beginPath();
    for (let k = 0; k < 4; k++) {
      const a = O[k], b = O[(k + 1) % 4], gx = (a[0] + b[0]) / 2, gy = (a[1] + b[1]) / 2;
      if (Math.hypot(gx - g.gate[0], gy - g.gate[1]) < 1.5) {
        // (The gate: a gap in the middle of this side.)
        const L = Math.hypot(b[0] - a[0], b[1] - a[1]), t = Math.min(0.2, 2.2 / L);
        ctx.moveTo(a[0], a[1]); ctx.lineTo(a[0] + (b[0] - a[0]) * (0.5 - t), a[1] + (b[1] - a[1]) * (0.5 - t));
        ctx.moveTo(a[0] + (b[0] - a[0]) * (0.5 + t), a[1] + (b[1] - a[1]) * (0.5 + t)); ctx.lineTo(b[0], b[1]);
      } else { ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); }
    }
    ctx.stroke(); ctx.setLineDash([]); ctx.lineCap = 'butt';
  }
  const box = (x, y, w, h, rot) => { const c = Math.cos(rot), sn = Math.sin(rot); return [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([u, v]) => [x + u * c - v * sn, y + u * sn + v * c]); };
  const off = theme.aerial ? 1 : 0.6; // how far a shadow falls, per metre of height
  for (const [kind, x, y, size, rot] of g.marks) {
    if (kind === 'tree') continue;
    ctx.lineWidth = lw; ctx.strokeStyle = pen;
    if (kind === 'mound' || kind === 'cairn') {
      const r = least(size, 1.3);
      if (!inked) { ctx.fillStyle = shade; ctx.beginPath(); ctx.ellipse(x + r * 0.22 * off, y + r * 0.22 * off, r, r, 0, 0, 7); ctx.fill(); }
      ctx.fillStyle = inked ? stain(kind === 'cairn' ? 'ruin' : 'wood', 0.18) : kind === 'cairn' ? GRAVE.stone : GRAVE.turf;
      ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.stroke();
      // (The lit side of the mound, or the stones of the heap.)
      ctx.strokeStyle = inked ? ink(0.35) : GRAVE.light; ctx.beginPath(); ctx.arc(x, y, r * 0.58, 3.4, 5.2); ctx.stroke();
    } else if (kind === 'stone') {
      const w = least(0.9, 1.1), h = least(0.4, 0.7);
      ctx.fillStyle = inked ? ink(0.7) : GRAVE.slab;
      ctx.beginPath(); tracePts(ctx, box(x, y, w, h, g.rot)); ctx.fill();
    } else if (kind === 'bench' || kind === 'tomb') {
      const w = least(size, 1.6), h = least(size * (kind === 'bench' ? 0.55 : 0.8), 1.3), B = box(x, y, w, h, rot);
      if (!inked) { ctx.fillStyle = shade; ctx.beginPath(); tracePts(ctx, box(x + 0.5 * off, y + 0.5 * off, w, h, rot)); ctx.fill(); }
      ctx.fillStyle = inked ? stain('ruin', 0.2) : kind === 'bench' ? GRAVE.brick : GRAVE.tomb;
      ctx.beginPath(); tracePts(ctx, B); ctx.fill(); ctx.stroke();
      if (kind === 'tomb' && w > 3 * px) { ctx.beginPath(); ctx.moveTo((B[0][0] + B[3][0]) / 2, (B[0][1] + B[3][1]) / 2); ctx.lineTo((B[1][0] + B[2][0]) / 2, (B[1][1] + B[2][1]) / 2); ctx.stroke(); } // the ridge of its roof
    } else if (kind === 'tower' || kind === 'tombtower') {
      const r = least(size, 1.5);
      if (!inked) { ctx.fillStyle = shade; ctx.beginPath(); ctx.arc(x + r * 0.35 * off, y + r * 0.35 * off, r, 0, 7); ctx.fill(); }
      ctx.fillStyle = inked ? stain('ruin', 0.25) : GRAVE.tomb;
      ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.stroke();
      if (kind === 'tower') {
        // (Open to the sky: the ring where the dead are laid, and the bone well at its middle.)
        ctx.fillStyle = inked ? paper(0.8) : GRAVE.floor; ctx.beginPath(); ctx.arc(x, y, r * 0.78, 0, 7); ctx.fill(); ctx.stroke();
        ctx.fillStyle = inked ? ink(0.7) : GRAVE.dark; ctx.beginPath(); ctx.arc(x, y, r * 0.2, 0, 7); ctx.fill();
      }
    } else if (kind === 'platform') {
      const w = least(2.4, 2.2), h = least(1.1, 1.3), B = box(x, y, w, h, rot + x);
      ctx.fillStyle = inked ? paper(0.7) : GRAVE.pale; ctx.strokeStyle = inked ? ink(0.7) : GRAVE.wood;
      ctx.beginPath(); tracePts(ctx, B); ctx.fill(); ctx.stroke();
      ctx.fillStyle = inked ? ink(0.7) : GRAVE.wood;
      for (const [cx2, cy2] of B) { ctx.beginPath(); ctx.arc(cx2, cy2, least(0.22, 0.5), 0, 7); ctx.fill(); }
    } else if (kind === 'pyre') {
      const w = least(size, 1.6);
      ctx.fillStyle = inked ? stain('ruin', 0.2) : GRAVE.pale; ctx.beginPath(); tracePts(ctx, box(x, y, w * 1.9, w * 1.9, rot)); ctx.fill(); ctx.stroke();
      ctx.fillStyle = inked ? ink(0.75) : GRAVE.dark; ctx.beginPath(); tracePts(ctx, box(x, y, w, w * 0.6, rot)); ctx.fill();
    } else if (kind === 'door') {
      const w = least(size, 1.4);
      ctx.fillStyle = inked ? ink(0.8) : GRAVE.dark; ctx.beginPath(); tracePts(ctx, box(x, y, w, w * 0.7, rot)); ctx.fill();
    } else if (kind === 'pyramid') {
      const B = box(x, y, size * 2, size * 2, rot);
      if (!inked) { ctx.fillStyle = shade; ctx.beginPath(); tracePts(ctx, box(x + size * 0.3 * off, y + size * 0.3 * off, size * 2, size * 2, rot)); ctx.fill(); }
      // (Four faces: the two that face the sun lighter.)
      B.forEach((p, k) => {
        const q = B[(k + 1) % 4];
        ctx.fillStyle = inked ? stain('ruin', k < 2 ? 0.12 : 0.3) : k < 2 ? GRAVE.tomb : GRAVE.brick;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.closePath(); ctx.fill(); ctx.stroke();
      });
    }
  }
  // The scarp the rock tombs are cut in: a line of rock along the far side of the ground.
  if (g.marks.some((m) => m[0] === 'door')) {
    const a = O[2], b = O[3], n = Math.max(4, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 5));
    ctx.strokeStyle = inked ? ink(0.7) : GRAVE.wall; ctx.lineWidth = least(1.2, 1.2);
    ctx.beginPath();
    for (let k = 0; k <= n; k++) { const t = k / n, j = ((k * 7919) % 5) * 0.35 - 0.7; const X = a[0] + (b[0] - a[0]) * t, Y = a[1] + (b[1] - a[1]) * t; if (k) ctx.lineTo(X + j, Y + j * 0.6); else ctx.moveTo(X, Y); }
    ctx.stroke();
  }
  if (named && g.name) label(ctx, g.name, g.cx, g.cy - g.h * 0.1, Math.max(9 * px, Math.min(13 * px, g.w * 0.09)), { serif: true });
}

// The town's closes as two pen paths for the ink map: their edges, and a few furrows.
function closePaths(fields) {
  const edge = new Path2D(), furrows = new Path2D(), fills = FIELD_COLORS.map((col) => [col, new Path2D()]).concat(USE_KEYS.map((u) => [PLOTS.town[u], new Path2D()]));
  for (const f of fields) {
    const p = closePts(f);
    for (const P of [edge, f.u ? fills[FIELD_COLORS.length + USE_KEYS.indexOf(f.u)][1] : (fills[f.c] || fills[0])[1]]) tracePts(P, p);
    if (f.c >= 4 || (f.u && USES[f.u].drawn !== 'rows')) continue; // (an orchard and a paddock are not ploughed)
    for (const [x0, y0, x1, y1] of fieldLines(p, Math.max(1, Math.min(f.u ? 9 : 5, Math.round(f.h / (f.u ? 5 : 8)))), true, 0.9)) { furrows.moveTo(x0, y0); furrows.lineTo(x1, y1); }
  }
  return { edge, furrows, fills };
}

// A town or village seen from its hex: streets, plazas, walls and building footprints,
// without water, ground or labels (the hex map draws those). Units are metres.
export function drawFootprint(ctx, city, pxPerMetre) {
  if (!theme.ink) return drawFootprintIn(ctx, city, pxPerMetre);
  inkPen(ctx, true);
  try { return drawFootprintIn(ctx, city, pxPerMetre); } finally { inkPen(ctx, false); }
}
function drawFootprintIn(ctx, city, pxPerMetre) {
  const lw = Math.max(0.3, 0.6 / pxPerMetre);
  if (theme.ink) {
    // The town's own closes, drawn as the fields of the country are: a wash of the
    // crop's colour with a pen line round it and, close up, the furrows.
    const F = city._closes || (city._closes = closePaths(city.fields));
    for (const [col, path] of F.fills) { ctx.fillStyle = washed(col, KEEP.fields); ctx.fill(path); }
    ctx.strokeStyle = ink(0.5); ctx.lineWidth = 0.7 / pxPerMetre; ctx.stroke(F.edge);
    if (pxPerMetre > 0.12) { ctx.strokeStyle = ink(0.26); ctx.lineWidth = 0.55 / pxPerMetre; ctx.stroke(F.furrows); }
  } else {
    for (const f of city.fields) {
      ctx.fillStyle = f.u ? PLOTS.town[f.u] : FIELD_COLORS[f.c];
      ctx.globalAlpha = 0.6;
      ctx.beginPath(); tracePts(ctx, closePts(f)); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  for (const p of city.plazas) { ctx.fillStyle = PLAZA[p.kind] || PLAZA.market; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill(); }
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  // In ink the roads of the country are pen lines already, right up to the town: only
  // the part of a road that lies in the town is drawn here, as a street.
  const R2 = (city.R * 1.25) ** 2;
  const inTown = (pts) => {
    ctx.beginPath();
    let pen = false;
    for (const [x, y] of pts) {
      if (x * x + y * y > R2) { pen = false; continue; }
      pen ? ctx.lineTo(x, y) : ctx.moveTo(x, y); pen = true;
    }
  };
  for (const kind of ['main', 'street', 'lane']) {
    if (kind === 'lane' && pxPerMetre < 0.25) continue;
    for (const st of city.streets) {
      if (st.kind !== kind) continue;
      ctx.strokeStyle = st.road ? ROAD[st.road] : STREET[kind];
      ctx.lineWidth = Math.max(st.w, 1.2 / pxPerMetre);
      if (theme.ink && st.road) inTown(st.pts); else polyline(ctx, st.pts);
      ctx.stroke();
    }
  }
  for (const b of city.buildings) {
    if (!b.pen) continue;
    ctx.fillStyle = 'rgba(170,150,105,.55)';
    ctx.beginPath(); ctx.arc(b.pen.x, b.pen.y, b.pen.r, 0, 7); ctx.fill();
  }
  if (theme.ink && pxPerMetre < 0.3) {
    // In ink, from this far off, a town is its buildings as solid blocks, in the colour
    // its people roof with (red tile here, grey slate or brown thatch there): the streets
    // are the paper left between them.
    const pack = PACKS[styleOfCity(city).pack];
    ctx.fillStyle = hued(0.56, pack ? pack.roofs[0] : '#9a5a3c', KEEP.walls);
    ctx.beginPath();
    for (const b of city.buildings) {
      if (ROUND.has(b.shape)) { ctx.moveTo(b.cx + b.w / 2, b.cy); ctx.arc(b.cx, b.cy, b.w / 2, 0, 7); } else rotRect(ctx, b.cx, b.cy, b.w, b.h, b.rot);
    }
    ctx.fill();
    // ...and the main streets are cut back through them, so the plan of the town shows
    // even where a street is narrower than the pen.
    ctx.strokeStyle = paper();
    for (const st of city.streets) {
      if (st.kind !== 'main') continue;
      ctx.lineWidth = Math.max(st.w, 1.1 / pxPerMetre);
      inTown(st.pts); ctx.stroke();
    }
  } else {
  if (pxPerMetre > 0.1) drawGraves(ctx, city, 1 / pxPerMetre, false);
  if (pxPerMetre > 0.2) { ctx.fillStyle = 'rgba(35,28,18,.25)'; for (const b of city.buildings) buildingShadow(ctx, b, 1.4); }
  const style = styleOfCity(city);
  for (const b of city.buildings) {
    drawShape(ctx, b, roofLook(b, style, TYPES[b.type].plainRoof ? null : TYPES[b.type].color), lw, false);
    if (TYPES[b.type].works && pxPerMetre > 0.25) drawWorks(ctx, b, 1 / pxPerMetre);
  }
  }
  drawWaterfront(ctx, city, 1 / pxPerMetre, pxPerMetre > 0.3);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  if (pxPerMetre > 0.15) drawTrees(ctx, city.trees, 1 / pxPerMetre);
  drawWall(ctx, city.innerWall, 1 / pxPerMetre, pxPerMetre < 0.9);
  drawWall(ctx, city.wall, 1 / pxPerMetre, pxPerMetre < 0.9);
}
