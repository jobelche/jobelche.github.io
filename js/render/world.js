// World map: a physical map (shaded relief, vegetation, sea depth, rivers), with the
// hex grid appearing only as you zoom in, and fog over what nobody has mapped.
import { CORNERS, EDGE_CORNERS, HEX, MAP_W, MAP_H, neighbors, hexAt } from '../gen/hexgrid.js';
import { cellBiome } from '../gen/terrain.js';
import { hexPath, label } from './common.js';
import { seaDepthField } from './detailtile.js';
import { landColor, riverColor } from './palette.js';
import { drawLabels } from './labels.js';
import { theme, ink, paper, css, WATER, UNKNOWN, paperAt, grain, shoreField, SHORE_LINES, trace, washOf, waterAt, dye, paint, stain, MARKED, handMark } from './ink.js';
import { makeInkLines } from './inklines.js';
import { makeInkSymbols } from './inksymbols.js';
import { TABLES } from '../gen/tables.js';
import { townSize } from '../places/size.js';
const M_PER_UNIT = (12 * 1609.34) / (HEX * Math.sqrt(3)); // metres to one unit of the map
import { bordersOf, realmWash, peopleWash } from './borders.js';

// Where roads cross rivers, and what stands there: worked out with the roads themselves
// (gen/roadlines.js), by what the traffic over each crossing will pay for.
export function crossings(world) { return world.crossings || []; }

const RES = 2; // offscreen pixels per map unit for the relief image
// Running water as the map draws it: the rivers, and with them the brooks (the stream
// every lake lies on: gen/terrain.js), whose sixth number is 1 for a wash that runs only
// after rain. A wash is drawn as a broken line (dash and gap in map units).
const streams = (T) => (T.brooks && T.brooks.length ? T.rivers.concat(T.brooks) : T.rivers);
const WASH = [1.1, 0.9];

const PARCHMENT = TABLES.paints.parchment; // the sheet of the painted map (data/paints.json)

// The ink map's own layers for a world, made when first wanted: the shoreline traced
// close up (inklines.js), the land's symbols (inksymbols.js), and the shoreline of the
// whole map as the terrain grid has it, for when the map is seen from far off.
const inkOf = new WeakMap();
function inkLayers(world, redraw) {
  let K = inkOf.get(world);
  if (!K) {
    const T = world.terrain, { W, H, CS } = T, far = new Map(), PIECE = 128;
    trace(T.water, W - 1, H - 1, 0.5, CS / 2, CS / 2, CS, (x1, y1, x2, y2) => {
      const key = `${Math.floor((x1 + x2) / 2 / PIECE)}:${Math.floor((y1 + y2) / 2 / PIECE)}`;
      let p = far.get(key);
      if (!p) { p = { path: new Path2D(), x: Math.floor((x1 + x2) / 2 / PIECE) * PIECE, y: Math.floor((y1 + y2) / 2 / PIECE) * PIECE }; far.set(key, p); }
      p.path.moveTo(x1, y1); p.path.lineTo(x2, y2);
    });
    K = { lines: makeInkLines(world, () => K.redraw && K.redraw()), symbols: makeInkSymbols(world), far: [...far.values()], PIECE, redraw };
    inkOf.set(world, K);
  }
  K.redraw = redraw;
  return K;
}

// The whole map in ink, for seeing from far off: the sheet with a thin wash of the land's
// own colour on it, a blue wash on the water that deepens out to sea, the fine lines
// round every shore, and the rivers. (The shoreline itself and the land's symbols are
// drawn fresh at each zoom, so that they keep their weight.)
function prerenderInk(world) {
  const T = world.terrain, { W, H, CS } = T;
  const small = document.createElement('canvas');
  small.width = W; small.height = H;
  const sctx = small.getContext('2d'), img = sctx.createImageData(W, H);
  const { smooth } = seaDepthField(T);
  const e = (k) => (T.water[k] && !T.lake[k] ? 0 : T.elev[k]);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const k = y * W + x, p = paperAt((x + 0.5) * CS, (y + 0.5) * CS), gr = grain(x, y);
    let c;
    if (T.water[k]) c = waterAt(Math.min(1, smooth[k] * 1.6));
    else {
      const xl = Math.max(0, x - 1), xr = Math.min(W - 1, x + 1), yu = Math.max(0, y - 1), yd = Math.min(H - 1, y + 1);
      const sx = e(y * W + xr) - e(y * W + xl), sy = e(yd * W + x) - e(yu * W + x);
      c = landColor(T.elev[k], T.rain[k], T.temp[k], Math.hypot(sx, sy) / (2 * CS)).c;
      if (T.salt && T.salt[k] === 2) c = [c[0] * 0.2 + 236 * 0.8, c[1] * 0.2 + 232 * 0.8, c[2] * 0.2 + 222 * 0.8]; // salt flats
      c = washOf(c);
    }
    img.data[k * 4] = c[0] * p + gr; img.data[k * 4 + 1] = c[1] * p + gr; img.data[k * 4 + 2] = c[2] * p + gr; img.data[k * 4 + 3] = 255;
  }
  sctx.putImageData(img, 0, 0);
  const big = document.createElement('canvas');
  big.width = Math.ceil(MAP_W * RES); big.height = Math.ceil(MAP_H * RES);
  const ctx = big.getContext('2d');
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(small, 0, 0, W * CS * RES, H * CS * RES);
  ctx.scale(RES, RES);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const d = shoreField(T);
  for (const [level, a] of SHORE_LINES) {
    ctx.strokeStyle = dye('shore', Math.min(1, a * 1.5)); ctx.lineWidth = 0.4;
    ctx.beginPath();
    trace(d, W - 1, H - 1, level, CS / 2, CS / 2, CS, (x1, y1, x2, y2) => { ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); });
    ctx.stroke();
  }
  // Rivers, in blue ink: a hairline for a brook, a bold stroke for a great river; none
  // across a lake.
  ctx.strokeStyle = dye('river');
  const wetAt = (x, y) => T.water[Math.min(H - 1, Math.max(0, Math.floor(y / CS))) * W + Math.min(W - 1, Math.max(0, Math.floor(x / CS)))];
  // (With them the brooks: the stream each lake lies on, thinner than any river, and
  // broken where it runs only after rain. gen/terrain.js.)
  for (const [x1, y1, x2, y2, a, wash] of streams(T)) {
    if (wetAt(x1, y1) && wetAt(x2, y2)) continue;
    ctx.lineWidth = (0.2 + Math.min(2.8, Math.pow(a, 0.6) * 0.25)) * 0.8;
    ctx.setLineDash(wash ? WASH : []);
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  }
  ctx.setLineDash([]);
  small.width = small.height = 0;
  return big;
}

export function prerenderWorld(world) {
  if (theme.ink) return prerenderInk(world);
  const T = world.terrain;
  const { W, H, CS } = T;
  // 1. Relief image at raster resolution.
  const small = document.createElement('canvas');
  small.width = W; small.height = H;
  const sctx = small.getContext('2d');
  const img = sctx.createImageData(W, H);
  const e = (k) => (T.water[k] && !T.lake[k] ? 0 : T.elev[k]);
  // The sea is painted from a smoothed depth, so the eroded ridges left below sea level
  // don't show through the water. Only carved canyons (deeper than their surroundings)
  // are kept, as faint darker lines.
  const { depth, smooth } = seaDepthField(T);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const k = y * W + x;
    let c;
    // Hillshade from the northwest, used on land and (faintly) on the sea floor.
    const xl = Math.max(0, x - 1), xr = Math.min(W - 1, x + 1), yu = Math.max(0, y - 1), yd = Math.min(H - 1, y + 1);
    if (T.lake[k]) c = T.salt && T.salt[k] === 1 ? [150, 204, 198] : [110, 160, 196];
    else if (T.water[k]) {
      const d = Math.min(1, smooth[k] * 1.6);
      c = [Math.round(168 - d * 118), Math.round(205 - d * 118), Math.round(222 - d * 92)];
      const canyon = Math.max(0, depth[k] - smooth[k]); // only what is deeper than around it
      c = c.map((v) => v * (1 - Math.min(0.18, canyon * 0.9)));
    } else {
      const el = T.elev[k];
      const sx = e(y * W + xr) - e(y * W + xl), sy = e(yd * W + x) - e(yu * W + x);
      const lc = landColor(el, T.rain[k], T.temp[k], Math.hypot(sx, sy) / (2 * CS));
      c = lc.c;
      if (T.salt && T.salt[k] === 2) c = [c[0] * 0.2 + 236 * 0.8, c[1] * 0.2 + 232 * 0.8, c[2] * 0.2 + 222 * 0.8]; // salt flats
      const s = 1 + (-sx - sy) * 5.5 * (CS / 4);
      c = c.map((v) => v * Math.max(0.55, Math.min(1.3, s)));
    }
    img.data[k * 4] = c[0]; img.data[k * 4 + 1] = c[1]; img.data[k * 4 + 2] = c[2]; img.data[k * 4 + 3] = 255;
  }
  sctx.putImageData(img, 0, 0);

  // 2. Scale up smoothly onto the big map canvas.
  const big = document.createElement('canvas');
  big.width = Math.ceil(MAP_W * RES); big.height = Math.ceil(MAP_H * RES);
  const ctx = big.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(small, 0, 0, W * CS * RES, H * CS * RES);
  ctx.scale(RES, RES);

  // 3. Coastline by marching squares on the water mask.
  const wet = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? 1 : T.water[y * W + x] ? 1 : 0);
  ctx.strokeStyle = 'rgba(52,62,58,0.75)';
  ctx.lineWidth = 0.9;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let y = -1; y < H; y++) for (let x = -1; x < W; x++) {
    const a = wet(x, y), b = wet(x + 1, y), c = wet(x + 1, y + 1), d = wet(x, y + 1);
    const code = a * 8 + b * 4 + c * 2 + d;
    if (code === 0 || code === 15) continue;
    const px = (x + 0.5) * CS, py = (y + 0.5) * CS, hs = CS / 2;
    const T_ = [px + hs, py], R_ = [px + CS, py + hs], B_ = [px + hs, py + CS], L_ = [px, py + hs];
    const segs = {
      1: [[L_, B_]], 2: [[B_, R_]], 3: [[L_, R_]], 4: [[T_, R_]], 5: [[L_, T_], [B_, R_]], 6: [[T_, B_]], 7: [[L_, T_]],
      8: [[L_, T_]], 9: [[T_, B_]], 10: [[T_, R_], [L_, B_]], 11: [[T_, R_]], 12: [[L_, R_]], 13: [[B_, R_]], 14: [[L_, B_]],
    }[code];
    for (const [p, q] of segs) { ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); }
  }
  ctx.stroke();

  // 4. Rivers, widening downstream.
  ctx.lineCap = 'round';
  for (const [x1, y1, x2, y2, a, wash] of streams(T)) {
    const w = 0.2 + Math.min(2.8, Math.pow(a, 0.6) * 0.25); // brooks a hairline, great rivers bold
    ctx.strokeStyle = riverColor((w - 0.2) / 2.2);
    ctx.lineWidth = w;
    ctx.setLineDash(wash ? WASH : []);
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  }
  ctx.setLineDash([]);
  small.width = small.height = 0; // free it now (Safari holds canvas memory until resized)
  return big;
}

// Fog of war: parchment where knowledge is thin, like the blank edge of an old map. Land
// fades to parchment with a little pen hatching near the frontier; sea fades to a pale
// wash. Drawn small and scaled up so it is soft.
export function prerenderFog(world) {
  const FS = 2; // map units per fog pixel
  const T = world.terrain;
  const fw = Math.ceil(MAP_W / FS), fh = Math.ceil(MAP_H / FS);
  const alpha = new Float32Array(fw * fh), sea = new Uint8Array(fw * fh);
  for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) {
    const i = hexAt((x + 0.5) * FS, (y + 0.5) * FS);
    // (What is known is kept for every cell of the land: gen/knowledge.js. A world made before that has it by the hex.)
    const KD = world.domains && world.domains.know ? world.domains : null;
    const k = KD ? KD.know[Math.min(KD.H - 1, Math.floor(((y + 0.5) * FS) / KD.CS)) * KD.W + Math.min(KD.W - 1, Math.floor(((x + 0.5) * FS) / KD.CS))] / 255 : i >= 0 ? world.hexes[i].know : 0;
    const t = Math.max(0, Math.min(1, (k - 0.05) / 0.45));
    alpha[y * fw + x] = 1 - t * t * (3 - 2 * t);
    const cx = Math.min(T.W - 1, Math.floor(((x + 0.5) * FS) / T.CS)), cy = Math.min(T.H - 1, Math.floor(((y + 0.5) * FS) / T.CS));
    sea[y * fw + x] = T.water[cy * T.W + cx] && !T.lake[cy * T.W + cx] ? 1 : 0;
  }
  const tmp = new Float32Array(fw * fh);
  const R = 10;
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < fh; y++) {
      let acc = 0;
      for (let x = -R; x <= R; x++) acc += alpha[y * fw + Math.max(0, Math.min(fw - 1, x))];
      for (let x = 0; x < fw; x++) {
        tmp[y * fw + x] = acc / (2 * R + 1);
        acc += alpha[y * fw + Math.min(fw - 1, x + R + 1)] - alpha[y * fw + Math.max(0, x - R)];
      }
    }
    for (let x = 0; x < fw; x++) {
      let acc = 0;
      for (let y = -R; y <= R; y++) acc += tmp[Math.max(0, Math.min(fh - 1, y)) * fw + x];
      for (let y = 0; y < fh; y++) {
        alpha[y * fw + x] = acc / (2 * R + 1);
        acc += tmp[Math.min(fh - 1, y + R + 1) * fw + x] - tmp[Math.max(0, y - R) * fw + x];
      }
    }
  }
  const c = document.createElement('canvas');
  c.width = fw; c.height = fh;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(fw, fh);
  // (On the ink map the unknown is the sheet left unbleached, a shade darker and warmer
  // than the mapped land.)
  const WASH = theme.ink ? WATER.map((v, j) => (v + UNKNOWN[j]) / 2) : [214, 222, 218], BLANK = theme.ink ? UNKNOWN : PARCHMENT;
  for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) {
    const i = y * fw + x, a = Math.min(1, alpha[i] * 1.08);
    // The sea shows as a pale wash only near the known world; deep in the unknown it is
    // plain parchment like the land, so the fog gives no coastline away.
    const far = Math.max(0, Math.min(1, (a - 0.5) / 0.35));
    let col = sea[i] ? WASH.map((v, j) => v + (BLANK[j] - v) * far) : BLANK, aa = a;
    // Faint pen hatching in the band where the known world gives out. (On the ink map
    // the hatching is real pen lines, drawn over the fog: see below.)
    if (!theme.ink && a > 0.35 && a < 0.85 && (x + y) % 9 === 0) { col = col.map((v) => v * 0.86); aa = Math.min(1, a + 0.08); }
    img.data[i * 4] = col[0]; img.data[i * 4 + 1] = col[1]; img.data[i * 4 + 2] = col[2];
    img.data[i * 4 + 3] = Math.round(aa * 255);
  }
  ctx.putImageData(img, 0, 0);
  if (theme.ink) {
    // The same band, hatched with the pen: slanting strokes where the fog is thick but
    // not yet blank (farther out than the colour map's band, so that they cross few of
    // the land's symbols), kept as one path that is drawn fine at any zoom.
    const hatch = new Path2D(), at = (x, y) => alpha[y * fw + x] > 0.55 && alpha[y * fw + x] < 0.9;
    for (let d = 0; d < fw + fh - 1; d += 9) {
      let from = -1;
      const xa = Math.max(0, d - fh + 1), xb = Math.min(fw - 1, d);
      for (let x = xa; x <= xb + 1; x++) {
        const on = x <= xb && at(x, d - x);
        if (on && from < 0) from = x;
        else if (!on && from >= 0) {
          if (x - from > 2) { hatch.moveTo((from + 0.5) * FS, (d - from + 0.5) * FS); hatch.lineTo((x - 0.5) * FS, (d - x + 1.5) * FS); }
          from = -1;
        }
      }
    }
    c._hatch = hatch;
  }
  return c;
}

// A road's line with what is needed to draw only the part of it in view: the box it lies
// in, how far along the road each point is, and a name for each stretch between two
// points (the same whichever way it is walked), so that a stretch two roads share is
// drawn once.
const ROADS = new WeakMap();
function roadGeom(world, r) {
  const src = r.pts || r.path;
  let G = ROADS.get(r);
  if (!G || G.src !== src) {
    const pts = r.pts || r.path.map((i) => [world.hexes[i].x, world.hexes[i].y]);
    const far = new Float32Array(pts.length), box = [Infinity, Infinity, -Infinity, -Infinity];
    pts.forEach(([x, y], k) => {
      if (k) far[k] = far[k - 1] + Math.hypot(x - pts[k - 1][0], y - pts[k - 1][1]);
      box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y);
    });
    const keys = pts.slice(1).map((b, k) => { const a = pts[k], fwd = a[0] < b[0] || (a[0] === b[0] && a[1] <= b[1]); return fwd ? `${a[0]},${a[1]},${b[0]},${b[1]}` : `${b[0]},${b[1]},${a[0]},${a[1]}`; });
    ROADS.set(r, (G = { src, pts, far, box, keys }));
  }
  return G;
}

export function drawWorld(ctx, world, cam, view, opts) {
  const s = cam.s, px = 1 / s;
  const L = { roads: true, borders: true, grid: true, labels: true, political: false, culture: false, ...(opts.layers || {}) };
  const inked = theme.ink;
  // What is in view, with two hexes to spare: nothing outside it need be drawn. (It
  // matters most for broken and dotted lines, which cost by their length whether they
  // are on the page or off it, and close up nearly all of every line is off it.)
  const vx0 = cam.x - view.w / 2 / s - HEX * 2, vx1 = cam.x + view.w / 2 / s + HEX * 2;
  const vy0 = cam.y - view.h / 2 / s - HEX * 2, vy1 = cam.y + view.h / 2 / s + HEX * 2;
  const vis = (h) => h.x >= vx0 && h.x <= vx1 && h.y >= vy0 && h.y <= vy1;
  ctx.fillStyle = inked ? css(UNKNOWN) : `rgb(${PARCHMENT.join(',')})`;
  ctx.fillRect(-MAP_W, -MAP_H, MAP_W * 3, MAP_H * 3);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(opts.terrain, 0, 0, MAP_W, MAP_H);
  // Close up, redraw what is in view at screen resolution.
  const close = opts.detail ? opts.detail.draw(ctx, cam, view, opts.dpr || 1) : false;
  if (inked) {
    // In ink the water's edge and the land's symbols are pen work, drawn at the size
    // of the page: lines round the shore, rivers down to it, the shoreline over their
    // ends, the wash of a broad river over the shoreline at its mouth; then the land.
    const K = inkLayers(world, opts.redraw);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (close) {
      const shown = K.lines.draw(ctx, cam, view, opts.dpr || 1, !!opts.whole);
      const wide = opts.detail.rivers(ctx, cam, view);
      K.lines.coast(ctx, cam, shown);
      opts.detail.riverWash(ctx, cam, wide);
    } else {
      const rx = view.w / 2 / s + K.PIECE, ry = view.h / 2 / s + K.PIECE;
      ctx.strokeStyle = ink(1); ctx.lineWidth = 1.1 * px;
      for (const piece of K.far) if (Math.abs(piece.x + K.PIECE / 2 - cam.x) < rx && Math.abs(piece.y + K.PIECE / 2 - cam.y) < ry) ctx.stroke(piece.path);
    }
    K.symbols.draw(ctx, cam, view, opts.dpr || 1, !!opts.all);
  }

  // Political layer: each realm's colour washed over the land it holds (as it lies on the
  // ground: render/borders.js).
  const lines = bordersOf(world), seen = (l) => l.box[0] <= vx1 && l.box[2] >= vx0 && l.box[1] <= vy1 && l.box[3] >= vy0;
  const draw = (pts, side = 0) => {
    // (side: the line set off to the left of its going, which is the owner's side.)
    for (let k = 0; k < pts.length; k++) {
      let x = pts[k][0], y = pts[k][1];
      if (side) { const p = pts[Math.max(0, k - 1)], q = pts[Math.min(pts.length - 1, k + 1)], L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; x += (q[1] - p[1]) / L * side; y += -(q[0] - p[0]) / L * side; }
      k ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
  };
  if (L.political) {
    const wash = realmWash(world);
    if (wash) { ctx.globalAlpha = 0.14; ctx.imageSmoothingEnabled = true; ctx.drawImage(wash, 0, 0, world.domains.W * world.domains.CS, world.domains.H * world.domains.CS); ctx.globalAlpha = 1; }
  }
  // Peoples: the land tinted by the blend of peoples there, from the land's own raster
  // (render/borders.js), one people shading into the next.
  if (L.culture) {
    const tint = peopleWash(world, opts.cultureColors);
    if (tint) { ctx.globalAlpha = 0.5; ctx.imageSmoothingEnabled = true; ctx.drawImage(tint, 0, 0, world.domains.W * world.domains.CS, world.domains.H * world.domains.CS); ctx.globalAlpha = 1; }
  }
  // Province borders, faint and dotted, when the political layer is on or when zoomed in
  if (L.borders && (L.political || s > opts.fitS * 1.8)) {
    ctx.strokeStyle = inked ? ink(0.5) : 'rgba(95,70,50,0.35)';
    ctx.lineWidth = inked ? 1.2 * px : Math.min(Math.max(0.5, 0.8 * px), 1.6 * px);
    ctx.setLineDash(inked ? [0.01 * px, 3.4 * px] : [1 * px + 0.6, 2.5 * px + 1]); // (in ink, a line of dots)
    ctx.beginPath();
    if (lines) for (const l of lines.provinces) if (seen(l)) draw(l.pts);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  // Realm borders: a ribbon of each realm's colour along the inside of its border, and a
  // thin line on the border itself.
  const rib = Math.min(HEX * 0.42, 7 * px);
  if (L.borders) {
  ctx.lineCap = 'butt';
  ctx.globalAlpha = inked ? (L.political ? 0.5 : 0.3) : L.political ? 0.6 : 0.42;
  ctx.lineWidth = rib;
  for (const realm of world.realms) {
    // (On the ink map the ribbon is the same colour laid thinner, as a mapmaker tints
    // the edge of each country.)
    ctx.strokeStyle = realm.color; ctx.lineJoin = 'round';
    ctx.beginPath();
    if (lines) for (const l of lines.realms) if (l.owner === realm.id && seen(l)) draw(l.pts, -rib / 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.lineCap = 'round';
  ctx.strokeStyle = inked ? ink(0.8) : 'rgba(80,40,30,0.75)';
  // (A little heavier as the map is zoomed in, but never more than a pen's width: close
  // up, a width fixed on the land would grow into a band a furlong wide.)
  ctx.lineWidth = Math.min(Math.max(0.7, 1.1 * px), 2.4 * px);
  if (inked) ctx.setLineDash([5 * px, 2.2 * px, 0.01 * px, 2.2 * px]); // a long stroke and a dot
  ctx.beginPath();
  // (Each border between two realms is traced once from either side: one side's is drawn.)
  if (lines) for (const l of lines.realms) if (l.kind === 'between' && seen(l)) { const o = l.owner; if (lines.realms.length && o >= 0) draw(l.pts); }
  ctx.stroke();
  ctx.setLineDash([]);
  }

  // Close enough to see the countryside: each hex's fields under the roads...
  const layer = opts.hexLayer || null;
  if (layer) layer.draw(ctx, 'fields');

  // Roads, along their lines on the land. Main roads are cased (a dark edge with a pale
  // middle), imperial roads grey and paved, overgrown ones dotted, tracks thin and brown.
  // (In ink: imperial roads a double line, main roads a heavy broken line, tracks a light
  // broken line, overgrown roads dotted.)
  // Only the stretches of a road that are in view are drawn, each begun at its own place
  // in the pattern of a broken line, so the dashes stay put as the map moves.
  // Where two roads of a kind run along the same stretch (drawn: the kinds this frame has
  // already set down), it is drawn once: two broken lines laid over each other, out of
  // step, fill each other's gaps and read as an unbroken one.
  const inView = (p) => p[0] >= vx0 && p[0] <= vx1 && p[1] >= vy0 && p[1] <= vy1;
  const drawn = {};
  const line = (r, kind) => {
    const G = roadGeom(world, r), B = G.box, P = G.pts, n = P.length;
    if (B[0] > vx1 || B[2] < vx0 || B[1] > vy1 || B[3] < vy0) return;
    const whole = B[0] >= vx0 && B[2] <= vx1 && B[1] >= vy0 && B[3] <= vy1, seen = drawn[kind] || (drawn[kind] = new Set());
    let k = 0;
    while (k < n) {
      if (!whole && !inView(P[k])) { k++; continue; }
      const a = Math.max(0, k - 1);
      while (k < n && (whole || inView(P[k]))) k++;
      const b = Math.min(n - 1, k);
      let open = false;
      for (let j = a + 1; j <= b; j++) {
        const key = G.keys[j - 1];
        if (seen.has(key)) { if (open) { ctx.stroke(); open = false; } continue; }
        seen.add(key);
        if (!open) { ctx.lineDashOffset = G.far[j - 1]; ctx.beginPath(); ctx.moveTo(P[j - 1][0], P[j - 1][1]); open = true; }
        ctx.lineTo(P[j][0], P[j][1]);
      }
      if (open) ctx.stroke();
    }
    ctx.lineDashOffset = 0;
  };
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const z = Math.min(1.8, Math.max(1, Math.pow(s / opts.fitS, 0.35)));
  for (const r of L.roads ? world.roads : []) { // tracks and overgrown roads underneath
    if (r.ancient && r.kept) continue;
    if (!r.ancient && r.long) continue;
    if (r.ancient) { ctx.strokeStyle = inked ? dye('track', 0.6, 0.5) : 'rgba(95,88,78,0.55)'; ctx.lineWidth = 1.1 * px * z; ctx.setLineDash([1.2 * px * z, 2.6 * px * z]); }
    else if (inked) { ctx.strokeStyle = dye('track', 0.9); ctx.lineWidth = (r.link ? 0.95 : 0.8) * px * z; ctx.setLineDash(r.link ? [3.4 * px * z, 2.2 * px * z] : [1.8 * px * z, 1.8 * px * z]); } // tracks are broken lines
    else { ctx.strokeStyle = r.link ? 'rgba(120,82,48,0.75)' : 'rgba(120,82,48,0.6)'; ctx.lineWidth = (r.link ? 1.1 : 0.8) * px * z; ctx.setLineDash(r.link ? [3 * px * z, 2 * px * z] : []); }
    line(r, r.ancient ? 'old' : 'track');
  }
  ctx.setLineDash([]);
  // Ways by sea and lake (gen/sea.js): a line of dots over the water from port to port,
  // rounded off where it turns. (Under the fog like the roads, so far ones fade.)
  if (L.roads && world.seaRoutes && world.seaRoutes.length) {
    ctx.strokeStyle = inked ? dye('lane', 0.95, 0.9) : 'rgba(24,52,96,0.8)';
    ctx.lineWidth = 2.1 * px * z; ctx.setLineDash([0.01 * px * z, 4.6 * px * z]);
    for (const r of world.seaRoutes) {
      // (Its own line over the water, from where one place stands to where the other does.)
      const P = r.pts;
      if (!P || !P.some((q) => vis({ x: q[0], y: q[1] }))) continue;
      ctx.beginPath(); ctx.moveTo(P[0][0], P[0][1]);
      for (let k = 1; k < P.length - 1; k++) ctx.quadraticCurveTo(P[k][0], P[k][1], (P[k][0] + P[k + 1][0]) / 2, (P[k][1] + P[k + 1][1]) / 2);
      ctx.lineTo(P[P.length - 1][0], P[P.length - 1][1]);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }
  for (const pass of [0, 1]) { // main roads: casing, then the road itself
    for (const r of L.roads ? world.roads : []) {
      const imperial = r.ancient && r.kept, main = !r.ancient && r.long;
      if (!imperial && !main) continue;
      const w = (imperial ? 2.2 : 1.8) * px * z;
      if (inked) {
        // In ink: an imperial road is a double line, a main road a heavy broken one,
        // both in the red-brown that roads are drawn in.
        // (No road is a single unbroken line: on this map that is a river or a shore.)
        if (pass === 1 && !imperial) continue;
        ctx.strokeStyle = pass === 0 ? dye('road') : stain('road', 0.14);
        ctx.lineWidth = pass === 0 ? (imperial ? w + 1.3 * px * z : 1.5 * px * z) : w * 0.62;
        if (!imperial) { ctx.setLineDash([6.5 * px * z, 2.3 * px * z]); ctx.lineCap = 'butt'; }
      } else {
        ctx.strokeStyle = pass === 0 ? (imperial ? 'rgba(60,56,52,0.85)' : 'rgba(92,58,32,0.85)') : imperial ? '#d8d2c4' : '#e6cf9c';
        ctx.lineWidth = pass === 0 ? w + 1.4 * px * z : w * 0.55;
      }
      line(r, `${imperial ? 'imperial' : 'main'}${pass}`);
      if (inked && !imperial) { ctx.setLineDash([]); ctx.lineCap = 'round'; }
    }
  }

  // Bridges, fords and ferries, once there is room to see them.
  if (L.roads && s * (opts.dpr || 1) > 2.2) {
    const vx = view.w / 2 / s + 4, vy = view.h / 2 / s + 4;
    for (const c of crossings(world)) {
      if (Math.abs(c.x - cam.x) > vx || Math.abs(c.y - cam.y) > vy) continue;
      // The river as wide as it is drawn here, and the road likewise.
      const riverW = Math.max(c.w / 929, (0.6 + Math.min(3.4, Math.sqrt(c.flow) * 0.45)) * px);
      const len = riverW * c.skew + 5 * px, wid = Math.max(0.012, (c.big ? 5 : c.small ? 3 : 4) * px * z);
      ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.a);
      if (c.kind === 'ruin') {
        // A fallen bridge: a stub of the old roadway left on either bank.
        const stub = Math.min(len * 0.3, 4 * px);
        ctx.fillStyle = inked ? stain('ruin', 0.2) : 'rgba(150,146,138,.95)'; ctx.strokeStyle = inked ? dye('ruin', 0.9, 0.5) : 'rgba(60,56,52,.9)'; ctx.lineWidth = 0.8 * px;
        for (const sgn of [-1, 1]) { ctx.fillRect(sgn > 0 ? len / 2 - stub : -len / 2, -wid / 2, stub, wid); ctx.strokeRect(sgn > 0 ? len / 2 - stub : -len / 2, -wid / 2, stub, wid); }
      } else if (c.kind === 'bridge') {
        ctx.fillStyle = inked ? stain('bridge', 0.55) : '#ece4d0'; ctx.fillRect(-len / 2, -wid / 2, len, wid);
        ctx.strokeStyle = inked ? ink() : 'rgba(48,38,28,.95)'; ctx.lineWidth = 1.1 * px;
        const e = 2.2 * px;
        ctx.beginPath();
        for (const sgn of [-1, 1]) {
          ctx.moveTo(-len / 2 - e, sgn * (wid / 2 + e)); ctx.lineTo(-len / 2, sgn * wid / 2);
          ctx.lineTo(len / 2, sgn * wid / 2); ctx.lineTo(len / 2 + e, sgn * (wid / 2 + e));
        }
        ctx.stroke();
      } else {
        // A ford is a row of stepping stones; a ferry a dashed line from bank to bank.
        ctx.strokeStyle = inked ? dye('crossing') : c.kind === 'ford' ? 'rgba(236,228,208,.95)' : 'rgba(60,45,30,.9)';
        ctx.lineWidth = (c.kind === 'ford' ? (inked ? 1.9 : 2.4) : 1.2) * px; ctx.lineCap = c.kind === 'ford' ? 'round' : 'butt';
        ctx.setLineDash(c.kind === 'ford' ? [0.01 * px, 4 * px] : [3 * px, 2.5 * px]);
        ctx.beginPath(); ctx.moveTo(-len / 2, 0); ctx.lineTo(len / 2, 0); ctx.stroke();
        ctx.setLineDash([]); ctx.lineCap = 'round';
      }
      ctx.restore();
    }
  }

  // ...and its villages, farms and tracks over them.
  if (layer) layer.draw(ctx, 'places');

  // Ruins: broken walls, drawn under the fog so remote ones fade with everything else.
  for (const r of world.ruins) {
    if (layer && layer.ruins.has(r.id)) continue; // the close-up has them where they stand
    const h = r.x != null ? r : world.hexes[r.hex]; // (where the ruin stands)
    const z = Math.max(px * 4, 2.2);
    ctx.strokeStyle = inked ? dye('ruin', 0.95, 0.5) : 'rgba(70,60,50,0.9)'; ctx.lineWidth = Math.max(px * 1.2, 0.5);
    ctx.beginPath();
    ctx.moveTo(h.x - z, h.y + z * 0.2); ctx.lineTo(h.x - z, h.y - z); ctx.lineTo(h.x + z * 0.2, h.y - z);
    ctx.moveTo(h.x + z * 0.5, h.y - z); ctx.lineTo(h.x + z, h.y - z); ctx.lineTo(h.x + z, h.y + z); ctx.lineTo(h.x - z * 0.4, h.y + z);
    ctx.stroke();
  }

  // Fog over the unknown (unless the reader has cleared it away, to see the whole land
  // as it is: opts.all, which every name and mark goes by as well).
  if (!opts.all) {
  ctx.drawImage(opts.fog, 0, 0, MAP_W, MAP_H);
  if (inked && opts.fog._hatch) { ctx.strokeStyle = ink(0.26); ctx.lineWidth = 0.7 * px; ctx.stroke(opts.fog._hatch); }
  // Where trustworthy maps end and hearsay begins: a fine dotted line.
  ctx.strokeStyle = inked ? ink(0.5) : 'rgba(110,80,50,0.45)';
  ctx.lineWidth = Math.min(Math.max(0.5, 0.9 * px), 1.8 * px);
  ctx.setLineDash([Math.min(0.6 * px + 0.3, 3 * px), Math.min(2.4 * px + 0.8, 6 * px)]);
  ctx.beginPath();
  if (lines) for (const l of lines.known) if (seen(l)) draw(l.pts);
  ctx.stroke();
  ctx.setLineDash([]);
  }

  // Hex grid, only when zoomed in
  const hexPx = HEX * s;
  if (L.grid && hexPx > 13) {
    ctx.strokeStyle = `rgba(40,30,20,${Math.min(0.16, (hexPx - 13) / 60)})`;
    ctx.lineWidth = 0.8 * px;
    ctx.beginPath();
    for (const h of world.hexes) if (vis(h)) hexPath(ctx, h.x, h.y, HEX);
    ctx.stroke();
    if (hexPx > 90) {
      for (const h of world.hexes) {
        if (!vis(h) || (h.water && !opts.all && h.know < 0.15) || h.i === opts.selHex) continue;
        label(ctx, `${String(h.col).padStart(2, '0')}${String(h.row).padStart(2, '0')}`, h.x, h.y - HEX * 0.62, 9 * px, { color: 'rgba(46,36,25,.7)', halo: 'rgba(255,255,255,.35)' });
      }
    }
  }

  if (opts.home >= 0) {
    const h = world.hexes[world.settlements[opts.home].hex];
    ctx.strokeStyle = MARKED.home; ctx.lineWidth = 2.4 * px;
    ctx.beginPath(); hexPath(ctx, h.x, h.y, HEX - px); ctx.stroke();
  }
  if (opts.selHex >= 0) {
    const h = world.hexes[opts.selHex];
    // (The hex picked out: ringed twice in vermilion over a faint tint, as marked by hand.)
    handMark(ctx, px, (inset) => hexPath(ctx, h.x, h.y, HEX - px - inset), Math.min(1, 90 / Math.max(1, hexPx)));
    if (hexPx > 30) label(ctx, `${String(h.col).padStart(2, '0')}${String(h.row).padStart(2, '0')}`, h.x, h.y - HEX * 0.62, 10 * px, { color: '#2e2419', halo: 'rgba(255,255,255,.6)' });
  }

  // Settlements: hidden in unmapped country, marked uncertain where only rumored.
  const showVillages = s > opts.fitS * 2;
  const showTowns = s > opts.fitS * 1.1;
  const symbols = [];
  // (On a small page the marks are drawn smaller, or they hide the land they stand on: on a
  // phone two hundred miles of country lay under a dozen cities. They come up to their full
  // size as the map is brought closer.)
  const small = Math.max(0.55, Math.min(1, Math.sqrt(view.w / 1000))), mk = small + (1 - small) * Math.max(0, Math.min(1, (s / opts.fitS - 1) / 4));
  for (const st of world.settlements) {
    const h = world.hexes[st.hex], x = st.x ?? h.x, y = st.y ?? h.y;
    if (!opts.all && h.know < 0.15) continue;
    if (st.tier === 'village' && !showVillages && s < opts.fitS * 1.4) continue;
    // (Its mark, which it keeps however close the map is brought: never smaller than the
    // ground its houses cover.)
    const r = settlementSymbol(ctx, st, x, y, px * mk * Math.min(1.7, Math.max(1, Math.pow(s / opts.fitS, 0.3))), (townSize(st).R / M_PER_UNIT) * 0.85);
    const show = st.tier === 'capital' || st.tier === 'city' || ((st.tier === 'town' || st.tier === 'fort') && showTowns) || showVillages;
    if (show) symbols.push({ st, x, y, r, text: h.know < 0.4 && !opts.all ? `${st.name}?` : st.name, faded: h.know < 0.4 && !opts.all });
  }

  // All lettering, placed so nothing overlaps.
  if (L.labels) drawLabels(ctx, world, cam, view, opts, symbols);
}

// The mark a place is shown by (data/marks.json): its tier's, or for the lesser places
// its kind's where that has one of its own; and of the sizes that mark comes in, the last
// whose 'from' its people reach.
export function markOf(st) {
  const N = TABLES.marks.named, lesser = st.tier === 'village' || st.tier === 'fort';
  const rows = (lesser && N[st.kind]) || N[st.tier] || N.village;
  let row = rows[0];
  for (const r of rows) if ((st.pop || 0) >= (r.from || 0)) row = r;
  return row;
}
// One mark per kind and size of place, a little greater the more people it has, and never
// smaller than the ground the place itself covers ('least', in the map's units): however
// close the map is brought, a place stays a mark on it.
function settlementSymbol(ctx, st, x, y, px, least = 0) {
  const unit = px * 1.6, row = markOf(st);
  const grow = Math.max(0.8, Math.min(1.6, 0.6 + Math.log10(Math.max(50, st.pop)) * 0.22));
  // (On the ink map a place is red, as the houses on an old map are, inside a pen line.)
  const inked = theme.ink, dark = inked ? ink() : '#2e2419', light = inked ? paper() : '#fff', red = inked ? paint('place') : null;
  const pen = px * (inked ? 1.4 : 1.1), fine = px * 0.8;
  ctx.lineWidth = pen; ctx.strokeStyle = dark; // (a pen line, the same at every zoom)
  const steady = row.shape === 'tower' || row.shape === 'peak' || row.shape === 'lozenge' || row.shape === 'court';
  const r = Math.max(row.size * unit * (steady ? 1 : grow), least);
  ctx.beginPath();
  if (row.shape === 'star') {
    if (row.ring) { ctx.fillStyle = light; ctx.arc(x, y, r * 1.42, 0, 7); ctx.fill(); ctx.stroke(); ctx.beginPath(); }
    ctx.fillStyle = light; ctx.arc(x, y, r * 1.15, 0, 7); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.fillStyle = inked ? red : '#b03a2e';
    for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + (k * Math.PI) / 5, rr = k % 2 ? r * 0.42 : r; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
    ctx.closePath(); ctx.fill();
    if (inked) { ctx.lineWidth = fine; ctx.stroke(); }
  } else if (row.shape === 'block') {
    ctx.fillStyle = inked ? red : dark; ctx.rect(x - r, y - r, r * 2, r * 2); ctx.fill();
    if (inked) ctx.stroke();
    ctx.beginPath(); ctx.fillStyle = light; ctx.rect(x - r * 0.45, y - r * 0.45, r * 0.9, r * 0.9); ctx.fill();
    if (inked) { ctx.lineWidth = fine; ctx.stroke(); }
    if (row.towers) { // a tower at each corner
      const t = r * 0.36;
      ctx.lineWidth = pen; ctx.fillStyle = inked ? red : dark;
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { ctx.beginPath(); ctx.rect(x + sx * r - t, y + sy * r - t, t * 2, t * 2); ctx.fill(); if (inked) ctx.stroke(); }
    }
  } else if (row.shape === 'roundel') {
    ctx.fillStyle = light; ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.stroke();
    if (row.double) { ctx.beginPath(); ctx.lineWidth = fine; ctx.arc(x, y, r * 0.72, 0, 7); ctx.stroke(); }
    ctx.beginPath(); ctx.fillStyle = inked ? red : dark; ctx.arc(x, y, r * (inked ? 0.46 : 0.38) * (row.double ? 0.9 : 1), 0, 7); ctx.fill();
    if (inked) { ctx.lineWidth = fine; ctx.stroke(); }
  } else if (row.shape === 'tower') {
    ctx.fillStyle = inked ? red : '#7a4a2a';
    if (row.bailey) { // the yard wall it stands in
      ctx.save(); ctx.fillStyle = light; ctx.beginPath(); ctx.rect(x - r * 1.6, y + r * 0.1, r * 3.2, r * 1.15); ctx.fill(); ctx.stroke(); ctx.restore(); ctx.beginPath();
    }
    // a small tower with battlements
    ctx.moveTo(x - r, y + r); ctx.lineTo(x - r, y - r); ctx.lineTo(x - r * 0.5, y - r); ctx.lineTo(x - r * 0.5, y - r * 0.6); ctx.lineTo(x, y - r * 0.6); ctx.lineTo(x, y - r);
    ctx.lineTo(x + r * 0.5, y - r); ctx.lineTo(x + r * 0.5, y - r * 0.6); ctx.lineTo(x + r, y - r * 0.6); ctx.lineTo(x + r, y + r); ctx.closePath();
    ctx.fill(); ctx.stroke();
  } else if (row.shape === 'peak') {
    ctx.fillStyle = inked ? red : '#7a4a2a';
    ctx.moveTo(x, y - r * 1.2); ctx.lineTo(x + r, y + r * 0.8); ctx.lineTo(x - r, y + r * 0.8); ctx.closePath();
    ctx.fill(); ctx.stroke();
  } else if (row.shape === 'lozenge') {
    const loz = (q) => { ctx.beginPath(); ctx.moveTo(x, y - q); ctx.lineTo(x + q, y); ctx.lineTo(x, y + q); ctx.lineTo(x - q, y); ctx.closePath(); };
    if (row.ring) { loz(r * 1.6); ctx.fillStyle = light; ctx.fill(); ctx.lineWidth = fine; ctx.stroke(); }
    loz(r); ctx.fillStyle = inked ? dye('mine') : '#3d3a36'; ctx.fill();
  } else if (row.shape === 'court') {
    ctx.fillStyle = inked ? stain('place', 0.3) : '#e9dcc0'; ctx.rect(x - r, y - r, r * 2, r * 2); ctx.fill(); ctx.stroke();
  } else {
    if (row.ring) { ctx.fillStyle = light; ctx.arc(x, y, r * 1.6, 0, 7); ctx.fill(); ctx.lineWidth = fine; ctx.stroke(); ctx.beginPath(); }
    ctx.fillStyle = inked ? red : dark; ctx.arc(x, y, r, 0, 7); ctx.fill();
    if (inked) { ctx.lineWidth = px * 0.9; ctx.stroke(); }
  }
  // A place that keeps boats has one drawn at its side.
  const hb = TABLES.marks.harbour, reach = r * (row.ring || row.shape === 'star' ? 1.5 : row.bailey ? 1.6 : 1.1);
  if (hb && (st.harbour === 'sea' || st.harbour === 'lake')) {
    const q = Math.max(r * hb.size, 2.6 * px), bx = x + reach + q * 0.9, by = y + r * 0.55;
    ctx.beginPath(); ctx.lineWidth = fine * 1.2; ctx.strokeStyle = dark; ctx.fillStyle = light;
    ctx.moveTo(bx - q, by); ctx.quadraticCurveTo(bx, by + q * 1.1, bx + q, by); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx, by - q * 1.3); ctx.lineTo(bx + q * 0.7, by - q * 0.35); ctx.lineTo(bx, by - q * 0.35); ctx.stroke();
  }
  return reach;
}
