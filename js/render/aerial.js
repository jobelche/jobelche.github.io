// A town seen from the air. The map of the country stays a map at every zoom; a town's own
// page is drawn as it would look from above on a clear day: no pen lines, the colours a
// little faded by the air, the ground tinted and mottled, every roof, wall and tower
// throwing a shadow as long as it is high, grain over the whole and the corners darkened
// as a lens darkens them.
//
// It is the painted drawing (render/town.js, render/country.js) seen through this file:
//   airPen       every colour asked for is faded and darkened, and a drawn outline
//                becomes a soft dark edge
//   groundAir    the tint and the mottling laid over everything that lies on the ground
//   castShadows  the shadows of the buildings      wallShadow  and of a wall and its towers
//   grainAir     the grain, over the finished picture     vignetteAir  the corners darkened
// Every number and colour is data (data/aerial.json).
import { TABLES } from '../gen/tables.js';
import { parseColor, MARKED } from './ink.js';
import { NO_SHADOW, ROUND } from './roofs.js';
import { TYPES } from '../places/types.js';

export const AIR = TABLES.aerial;
const css = (c, a = c[3] ?? 1) => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${a})`;

// ---- the pen ---------------------------------------------------------------------------
// Colours that are already the view's own go through the pen as they are.
const OWN = new Set();
export const asIs = (colour) => { if (OWN.size > 2000) OWN.clear(); OWN.add(colour); return colour; };
export const airCss = (c, a) => asIs(css(c, a));
// A colour given as it should look in the finished view, for something that lies on the
// ground: the ground's tint is laid over it afterwards (groundAir), so it is set down that
// much lighter here. (Nothing on the ground can come out lighter than the tint itself.)
// (The tint is the land's own: a town in the sand is not seen through a meadow's green.)
let TINT = AIR.ground.tint;
export function groundFor(biome) { TINT = (AIR.ground.tints && AIR.ground.tints[biome]) || AIR.ground.tint; }
export const onGround = (c, a = c[3] ?? 1) => airCss([0, 1, 2].map((k) => Math.min(255, (c[k] * 255) / TINT[k])), a);
const KEPT = new Set(Object.values(MARKED)); // the marks a reader makes stay as they are
const memo = [new Map(), new Map()];
function graded(col, line) {
  if (typeof col !== 'string' || OWN.has(col) || KEPT.has(col)) return col;
  const m = memo[line ? 1 : 0];
  let out = m.get(col);
  if (out === undefined) {
    const c = parseColor(col);
    if (!c) out = col;
    else {
      const L = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2], s = AIR.grade.saturation, k = AIR.grade.light;
      // (A dark line is a pen's outline: from the air there is only the soft edge of a shadow there.)
      out = css([(L + (c[0] - L) * s) * k, (L + (c[1] - L) * s) * k, (L + (c[2] - L) * s) * k], line && L < 96 ? c[3] * AIR.grade.outline : c[3]);
    }
    if (m.size > 5000) m.clear();
    m.set(col, out);
  }
  return out;
}
let fillDesc = null, strokeDesc = null;
export function airPen(ctx, on) {
  ctx._airPen = (ctx._airPen || 0) + (on ? 1 : -1);
  if (!on) { if (ctx._airPen <= 0) { ctx._airPen = 0; delete ctx.fillStyle; delete ctx.strokeStyle; } return; }
  if (ctx._airPen > 1) return;
  if (!fillDesc) {
    const proto = Object.getPrototypeOf(ctx);
    fillDesc = Object.getOwnPropertyDescriptor(proto, 'fillStyle'); strokeDesc = Object.getOwnPropertyDescriptor(proto, 'strokeStyle');
  }
  if (!fillDesc || !strokeDesc) return;
  Object.defineProperty(ctx, 'fillStyle', { configurable: true, enumerable: true, get() { return fillDesc.get.call(this); }, set(v) { fillDesc.set.call(this, graded(v, false)); } });
  Object.defineProperty(ctx, 'strokeStyle', { configurable: true, enumerable: true, get() { return strokeDesc.get.call(this); }, set(v) { strokeDesc.set.call(this, graded(v, true)); } });
}

// ---- textures --------------------------------------------------------------------------
// Two tiles of noise, made once: soft blotches for the ground (they wrap, so the tile
// repeats without a seam) and a fine grain for the finished picture. Both are greys round
// the middle, laid on with "overlay", which lightens where they are light and darkens
// where they are dark.
let tiles = null;
function textures(ctx) {
  if (tiles !== null) return tiles;
  if (typeof document === 'undefined') return (tiles = false);
  let h = 2463534242;
  const rnd = () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 100000) / 100000; };
  // (A tile of greys; or, with holes, a tile that is there as much as the value says.)
  const tile = (n, value, holes) => {
    const c = document.createElement('canvas'); c.width = c.height = n;
    const g = c.getContext('2d'), img = g.createImageData(n, n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const o = (y * n + x) * 4, v = Math.max(0, Math.min(255, value(x, y))); img.data[o] = img.data[o + 1] = img.data[o + 2] = holes ? 0 : v; img.data[o + 3] = holes ? v : 255; }
    g.putImageData(img, 0, 0);
    return ctx.createPattern(c, 'repeat');
  };
  const N = 256, octaves = [4, 8, 16, 32, 64].map((cells) => ({ cells, at: Float32Array.from({ length: cells * cells }, rnd) }));
  const smooth = (t) => t * t * (3 - 2 * t);
  const mottle = tile(N, (x, y) => {
    let v = 0, amp = 0.5;
    for (const { cells, at } of octaves) {
      const fx = (x / N) * cells, fy = (y / N) * cells, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = smooth(fx - x0), ty = smooth(fy - y0);
      const g = (i, j) => at[((j + cells) % cells) * cells + ((i + cells) % cells)];
      v += amp * ((g(x0, y0) * (1 - tx) + g(x0 + 1, y0) * tx) * (1 - ty) + (g(x0, y0 + 1) * (1 - tx) + g(x0 + 1, y0 + 1) * tx) * ty);
      amp *= 0.55;
    }
    return 128 + (v - 0.52) * 300;
  });
  const fine = tile(128, () => 128 + (rnd() - 0.5) * 150);
  // Blotches that are there or not (for rubbing a coat of paint uneven: render ways, below).
  const blots = [3, 6, 12, 24, 48].map((cells) => ({ cells, at: Float32Array.from({ length: cells * cells }, rnd) }));
  const patch = tile(N, (x, y) => {
    let v = 0, amp = 0.5;
    for (const { cells, at } of blots) {
      const fx = (x / N) * cells, fy = (y / N) * cells, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = smooth(fx - x0), ty = smooth(fy - y0);
      const g = (i, j) => at[((j + cells) % cells) * cells + ((i + cells) % cells)];
      v += amp * ((g(x0, y0) * (1 - tx) + g(x0 + 1, y0) * tx) * (1 - ty) + (g(x0, y0 + 1) * (1 - tx) + g(x0 + 1, y0 + 1) * tx) * ty);
      amp *= 0.6;
    }
    return (v - 0.44) * 1500;
  }, true);
  return (tiles = { mottle, fine, patch });
}

// ---- the ground ------------------------------------------------------------------------
// Laid over everything that lies on the ground (the land, its fields, streets and water)
// before anything that stands on it is drawn: a tint that takes the map's bright paint
// down to what grass and earth look like from above, and soft blotches so that no stretch
// of ground is one flat colour.
export function groundAir(ctx, cam, view) {
  const hw = view.w / 2 / cam.s + 8, hh = view.h / 2 / cam.s + 8, T = textures(ctx);
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = airCss(TINT, 1);
  ctx.fillRect(cam.x - hw, cam.y - hh, hw * 2, hh * 2);
  if (T) {
    // The blotches are laid twice, at two sizes and two angles, so that the tile's own
    // repeat never shows as a grid; the finer layer fades as the town is seen from
    // farther off, where its detail would be smaller than a pixel.
    ctx.globalCompositeOperation = 'overlay'; ctx.fillStyle = T.mottle;
    const R = Math.hypot(hw, hh);
    for (const [size, turn, strength] of [[AIR.ground.patch, 0, Math.min(1, cam.s * 0.5)], [AIR.ground.patch * 4.7, 0.5, 1]]) {
      const k = size / 256, c = Math.cos(turn), sn = Math.sin(turn);
      const x = (cam.x * c + cam.y * sn) / k, y = (-cam.x * sn + cam.y * c) / k; // where the middle of the view lies on the turned tile
      ctx.save();
      ctx.globalAlpha = AIR.ground.mottle * strength;
      ctx.rotate(turn); ctx.scale(k, k);
      ctx.fillRect(x - R / k, y - R / k, (2 * R) / k, (2 * R) / k);
      ctx.restore();
    }
  }
  ctx.restore();
}

// ---- ways --------------------------------------------------------------------------------
// Roads, streets, lanes and tracks run into each other as worn ground does, with no line
// where one becomes another. They are all laid down together, in coats:
//   the verges   grass worn thin beside every way: a wide faint coat and a narrow stronger
//                one, soft at the edge and broken into patches, so that a way has no edge,
//                only a fading
//   the surface  one beaten earth for all of them, all the ways as one shape, so that
//                nothing shows where two meet
//   the stone    of a paved road, laid in that earth: soft at its sides, under earth in
//                patches, and under the earth that an earth way carries on to it where
//                the two meet
//   the wear     the middle of every way trodden paler, in streaks, sweeping round every
//                corner where one way joins another
// A coat is painted whole on a sheet of its own and laid over the picture at one strength:
// where two ways overlap it is no stronger than along either. The sheet is as much coarser
// than the picture as the coat is soft, which is what softens it (and is quick).
//
// Where ways meet is worked out once for each town or stretch of country (meetings, below):
// a way that runs into the side of another opens out into it with rounded corners, a way
// that becomes a narrower one narrows gradually, and a way that ends in the open thins
// away instead of stopping.
//
//   owner  the town or the country's hex: what is worked out is kept on it
//   make   gives { ways, areas } the first time:
//            ways   [{ pts, w, minPx, paved, old, stub, through }]: w the width; minPx the
//                   least width on the page, in pixels; old a road long grown over; stub a
//                   town's street that is the country's road (whose verge the country has
//                   drawn); through a road that goes on beyond what is drawn here
//            areas  [{ x, y, r, paved }]: a town's squares
//   m      a metre, in the picture's units        px  a pixel of the page, in the same
let sheet = null;
function coat(ctx, strength, soft, paint) {
  const c = ctx.canvas, t = ctx.getTransform(), per = Math.hypot(t.a, t.b); // pixels of the canvas to one unit of the picture
  const k = Math.max(1, Math.min(32, Math.floor((soft * per) / 1.5)));
  const w = Math.ceil(c.width / k) + 2, h = Math.ceil(c.height / k) + 2;
  if (!sheet) sheet = document.createElement('canvas');
  if (sheet.width < w || sheet.height < h) { sheet.width = Math.max(sheet.width, w); sheet.height = Math.max(sheet.height, h); }
  const g = sheet.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
  g.clearRect(0, 0, w, h);
  g.setTransform(t.a / k, t.b / k, t.c / k, t.d / k, t.e / k, t.f / k);
  g.lineJoin = 'round'; g.lineCap = 'round';
  paint(g);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = strength; ctx.imageSmoothingEnabled = true;
  ctx.drawImage(sheet, 0, 0, w, h, 0, 0, w * k, h * k);
  ctx.restore();
}
const unit = (ax, ay, bx, by) => { const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1; return [dx / L, dy / L, L]; };

// Where the ways meet, and what is done there (data/aerial.json, roads.meet).
function meetings(ways, areas, m) {
  const MEET = AIR.roads.meet;
  const used = ways.filter((w) => !w.old && w.pts.length > 1);
  const mouths = new Path2D(), turns = new Map(), spills = [], fades = [];
  let total = 0, count = 0, wmax = 0;
  for (const w of used) {
    w.cum = [0];
    for (let i = 1; i < w.pts.length; i++) { w.cum.push(w.cum[i - 1] + Math.hypot(w.pts[i][0] - w.pts[i - 1][0], w.pts[i][1] - w.pts[i - 1][1])); count++; }
    total += w.cum[w.cum.length - 1]; wmax = Math.max(wmax, w.w);
  }
  // Every stretch of every way, by the squares of a grid it lies near.
  const reach = wmax * (0.5 + MEET.fade * 2) + m, cell = Math.max(30 * m, (total / Math.max(1, count)) * 1.5, reach);
  const grid = new Map();
  used.forEach((w, wi) => {
    for (let i = 1; i < w.pts.length; i++) {
      const [ax, ay] = w.pts[i - 1], [bx, by] = w.pts[i];
      const x0 = Math.floor((Math.min(ax, bx) - reach) / cell), x1 = Math.floor((Math.max(ax, bx) + reach) / cell);
      const y0 = Math.floor((Math.min(ay, by) - reach) / cell), y1 = Math.floor((Math.max(ay, by) + reach) / cell);
      for (let gx = x0; gx <= x1; gx++) for (let gy = y0; gy <= y1; gy++) { const k = gx + ':' + gy; let a = grid.get(k); if (!a) grid.set(k, (a = [])); a.push(wi, i); }
    }
  });
  used.forEach((A, ai) => {
    const n = A.pts.length, len = A.cum[n - 1];
    if (len < 0.5 * m) return;
    for (const end of [0, 1]) {
      const E = A.pts[end ? n - 1 : 0], step = end ? -1 : 1;
      // Which way it is heading as it arrives (from a little way back, not from its last crumb of line).
      let j = end ? n - 2 : 1;
      while (j > 0 && j < n - 1 && Math.abs(A.cum[end ? n - 1 : 0] - A.cum[j]) < Math.min(len, 2 * m)) j -= step;
      const [dx, dy] = unit(A.pts[j][0], A.pts[j][1], E[0], E[1]);
      // What it runs into: the side of another way (the widest, if several), or only ends.
      let side = null, ends = null, near = false;
      const here = grid.get(Math.floor(E[0] / cell) + ':' + Math.floor(E[1] / cell)) || [];
      for (let q = 0; q < here.length; q += 2) {
        if (here[q] === ai) continue;
        const B = used[here[q]], i = here[q + 1], [ax, ay] = B.pts[i - 1], [bx, by] = B.pts[i];
        const sx = bx - ax, sy = by - ay, L2 = sx * sx + sy * sy;
        if (!L2) continue;
        const u = Math.max(0, Math.min(1, ((E[0] - ax) * sx + (E[1] - ay) * sy) / L2)), L = Math.sqrt(L2);
        const fx = ax + sx * u, fy = ay + sy * u, dist = Math.hypot(E[0] - fx, E[1] - fy);
        if (dist < B.w / 2 + A.w * MEET.fade * 2) near = true;
        if (dist > B.w / 2 + m) continue;
        const along = B.cum[i - 1] + L * u, margin = Math.max(m, B.w * 0.5);
        const hit = { B, fx, fy, tx: sx / L, ty: sy / L, dist };
        if (along > margin && along < B.cum[B.pts.length - 1] - margin) { if (!side || B.w > side.B.w || (B.w === side.B.w && dist < side.dist)) side = hit; }
        else if (!ends || B.w > ends.B.w) ends = hit;
      }
      if (side) {
        const { B, tx, ty } = side, sin = dx * ty - dy * tx, ha = A.w / 2, hb = B.w / 2;
        // Where A's own line meets B's (A may stop a little short of the middle of B).
        let X = [side.fx, side.fy];
        if (Math.abs(sin) > 0.2) { const u = ((side.fx - E[0]) * ty - (side.fy - E[1]) * tx) / sin; if (Math.abs(u) < 2 * hb + 2 * m) X = [E[0] + dx * u, E[1] + dy * u]; }
        if (A.paved !== B.paved) spills.push([X[0], X[1], MEET.spill[0] * Math.max(A.w, B.w)]);
        if (Math.abs(sin) < 0.34) continue; // (it slides in alongside: nothing to round)
        const rf = Math.min(Math.max(MEET.mouth[0] * A.w, MEET.mouth[1] * m), MEET.mouth[2] * m, 0.45 * len);
        let mx = -ty, my = tx; // out of B, on the side A comes from
        if (mx * dx + my * dy > 0) { mx = -mx; my = -my; }
        const path = mouths, e = Math.min(ha, hb, m) * 0.8;
        if (rf > 0.3 * m) for (const sd of [1, -1]) {
          const nx = -dy * sd, ny = dx * sd; // out of A, to this side
          const ex = E[0] + nx * ha, ey = E[1] + ny * ha, qx = side.fx + mx * hb, qy = side.fy + my * hb;
          const u = ((qx - ex) * ty - (qy - ey) * tx) / sin; // along A's edge to the corner it makes with B's
          if (u > ha || u < -6 * (ha + hb)) continue;
          const cx = ex + dx * u, cy = ey + dy * u, k = tx * nx + ty * ny > 0 ? 1 : -1;
          const p0x = cx - dx * rf, p0y = cy - dy * rf, p1x = cx + tx * k * rf, p1y = cy + ty * k * rf;
          // The corner filled in to a curve (and a little under both ways, so no seam shows).
          path.moveTo(p0x, p0y); path.quadraticCurveTo(cx, cy, p1x, p1y);
          path.lineTo(p1x - mx * e, p1y - my * e); path.lineTo(cx - mx * e - nx * e, cy - my * e - ny * e); path.lineTo(p0x - nx * e, p0y - ny * e); path.closePath();
        }
        if (MEET.turn) {
          const far = (hb + rf + ha) * MEET.turn, tw = Math.min(A.w, B.w);
          let tp = turns.get(tw); if (!tp) turns.set(tw, (tp = new Path2D()));
          for (const k of [1, -1]) { tp.moveTo(X[0] - dx * far, X[1] - dy * far); tp.quadraticCurveTo(X[0], X[1], X[0] + tx * k * far, X[1] + ty * k * far); }
        }
      } else if (ends) {
        const B = ends.B;
        if (!A.paved && B.paved) spills.push([E[0], E[1], MEET.spill[1] * Math.max(A.w, B.w)]);
        if (B.w > A.w * 1.08) {
          // It becomes a wider way here: it widens to meet it.
          const ha = A.w / 2, hb = B.w / 2, Lt = Math.min(len * 0.6, MEET.taper * (B.w - A.w) + A.w), L = [], Rr = [];
          let s = 0, i = end ? n - 1 : 0;
          const put = (x, y, ux, uy, at) => { const f = 1 - at / Lt, h = ha + (hb - ha) * f * f * (3 - 2 * f); L.push([x - uy * h, y + ux * h]); Rr.push([x + uy * h, y - ux * h]); };
          for (;;) {
            const a = A.pts[i], b = A.pts[i + step];
            if (!b) break;
            const [ux, uy, seg] = unit(a[0], a[1], b[0], b[1]);
            put(a[0], a[1], ux, uy, s);
            if (s + seg >= Lt) { put(a[0] + ux * (Lt - s), a[1] + uy * (Lt - s), ux, uy, Lt); break; }
            s += seg; i += step;
          }
          const path = mouths;
          L.forEach(([x, y], k) => (k ? path.lineTo(x, y) : path.moveTo(x, y)));
          for (let k = Rr.length - 1; k >= 0; k--) path.lineTo(Rr[k][0], Rr[k][1]);
          path.closePath();
        }
      } else if (!near && !A.through && !A.stub && !areas.some((a) => Math.hypot(E[0] - a.x, E[1] - a.y) < a.r + A.w)) {
        // It ends in the open: it thins away.
        const r = A.w * MEET.fade;
        if (len > r * 1.5) fades.push([E[0] + dx * A.w * 0.4, E[1] + dy * A.w * 0.4, r]);
      }
    }
  });
  // The ways themselves, as one line for each width of each kind.
  const groups = new Map();
  for (const w of ways) {
    if (w.pts.length < 2) continue;
    const key = [w.w, w.minPx || 0, w.paved ? 1 : 0, w.old ? 1 : 0, w.stub ? 1 : 0].join('|');
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { w: w.w, minPx: w.minPx || 0, paved: !!w.paved, old: !!w.old, stub: !!w.stub, path: new Path2D() }));
    g.path.moveTo(w.pts[0][0], w.pts[0][1]);
    for (let i = 1; i < w.pts.length; i++) g.path.lineTo(w.pts[i][0], w.pts[i][1]);
  }
  for (const w of used) delete w.cum;
  return { groups: [...groups.values()], mouths, turns: [...turns], spills, fades, areas };
}

export function drawWays(ctx, owner, make, m, px) {
  if (typeof document === 'undefined' || typeof Path2D === 'undefined') return;
  if (!owner._ways) { const made = make(); owner._ways = meetings(made.ways, made.areas || [], m); }
  const P = owner._ways, R = AIR.roads, T = textures(ctx);
  const t = ctx.getTransform(), per = Math.hypot(t.a, t.b), inv = t.inverse(), c = ctx.canvas;
  // What of the picture is on the page.
  const xs = [], ys = [];
  for (const [x, y] of [[0, 0], [c.width, 0], [0, c.height], [c.width, c.height]]) { xs.push(inv.a * x + inv.c * y + inv.e); ys.push(inv.b * x + inv.d * y + inv.f); }
  const X0 = Math.min(...xs), X1 = Math.max(...xs), Y0 = Math.min(...ys), Y1 = Math.max(...ys);
  const seen = (x, y, r) => x + r > X0 && x - r < X1 && y + r > Y0 && y - r < Y1;
  const earth = onGround(R.earth, 1), stone = onGround(R.paved, 1), worn = onGround(R.worn, 1), wornClear = onGround(R.worn, 0);
  const width = (g) => Math.max(g.w, g.minPx * px);
  const used = P.groups.filter((g) => !g.old), old = P.groups.filter((g) => g.old);
  const widest = used.reduce((a, g) => Math.max(a, width(g)), 0);
  const spot = (g, x, y, r, inner, from, to) => { const gd = g.createRadialGradient(x, y, r * inner, x, y, r); gd.addColorStop(0, from); gd.addColorStop(1, to); g.fillStyle = gd; g.fillRect(x - r, y - r, 2 * r, 2 * r); };
  // Rubbed out of a coat: patches of it (so that it is uneven, as worn ground is), and the
  // ends of the ways that thin away.
  const rubbed = (g, patchy, size, spilt) => {
    g.globalCompositeOperation = 'destination-out';
    if (T && patchy > 0 && size * m * per > 6) {
      T.patch.setTransform(new DOMMatrix([(size * m) / 256, 0, 0, (size * m) / 256, 0, 0]));
      g.globalAlpha = patchy; g.fillStyle = T.patch; g.fillRect(X0, Y0, X1 - X0, Y1 - Y0); g.globalAlpha = 1;
    }
    for (const [x, y, r] of spilt ? P.fades.concat(P.spills) : P.fades) if (r * per > 1.5 && seen(x, y, r)) spot(g, x, y, r, 0.3, 'rgba(0,0,0,1)', 'rgba(0,0,0,0)');
    g.globalCompositeOperation = 'source-over';
  };

  // The verges.
  for (const [extra, strength, soft, patchy] of R.verges.coats) {
    if (extra * m * per < 0.8) continue; // (too thin to see from this far off)
    coat(ctx, strength, soft * m, (g) => {
      g.strokeStyle = g.fillStyle = earth;
      for (const gr of used) if (!gr.stub) { const w = width(gr); g.lineWidth = w + 2 * Math.min(extra * m, w * 1.1); g.stroke(gr.path); }
      g.fill(P.mouths);
      for (const a of P.areas) if (seen(a.x, a.y, a.r + extra * m)) { g.beginPath(); g.arc(a.x, a.y, a.r + extra * m * 0.7, 0, Math.PI * 2); g.fill(); }
      rubbed(g, patchy, R.verges.patch);
    });
  }
  // A road long grown over: a faint trace of it.
  if (old.length) coat(ctx, R.old, 1.5 * m, (g) => { g.strokeStyle = onGround(R.overgrown, 1); for (const gr of old) { g.lineWidth = width(gr); g.stroke(gr.path); } rubbed(g, 0.5, R.verges.patch); });
  // The surface: earth for every way.
  coat(ctx, 1, R.edge * m, (g) => {
    g.strokeStyle = g.fillStyle = earth;
    for (const gr of used) { g.lineWidth = width(gr); g.stroke(gr.path); }
    g.fill(P.mouths);
    for (const a of P.areas) if (seen(a.x, a.y, a.r)) { g.beginPath(); g.arc(a.x, a.y, a.r, 0, Math.PI * 2); g.fill(); }
    rubbed(g, 0, 0);
  });
  // The stone of a paved road, laid in it.
  const [stoneShare, strong, stoneSoft, under] = R.stone.coat;
  if (used.some((g) => g.paved) || P.areas.some((a) => a.paved)) coat(ctx, strong, stoneSoft * m, (g) => {
    g.strokeStyle = g.fillStyle = stone;
    for (const gr of used) if (gr.paved) { g.lineWidth = width(gr) * stoneShare; g.stroke(gr.path); }
    for (const a of P.areas) if (a.paved && seen(a.x, a.y, a.r)) { g.beginPath(); g.arc(a.x, a.y, a.r * (0.5 + stoneShare / 2), 0, Math.PI * 2); g.fill(); }
    rubbed(g, under, R.stone.patch, true);
  });
  // The wear.
  if (widest * per > 2.5) for (const [share, strength, soft, patchy] of R.wear.coats) {
    coat(ctx, strength, soft * m, (g) => {
      g.strokeStyle = worn;
      for (const gr of used) { const w = width(gr) * share; if (w * per > 0.6) { g.lineWidth = w; g.stroke(gr.path); } }
      for (const [tw, path] of P.turns) if (tw * share * per > 0.6) { g.lineWidth = tw * share; g.stroke(path); }
      for (const a of P.areas) if (!a.paved && seen(a.x, a.y, a.r)) spot(g, a.x, a.y, a.r * 0.95, 0.35, worn, wornClear);
      rubbed(g, patchy, R.wear.patch);
    });
  }
}

// ---- shadows ---------------------------------------------------------------------------
// How high a building stands, in metres: its storeys (a kind has a range; each building
// takes its own from it, always the same one) and the rise of its roof.
export function heightOf(b) {
  const T = TYPES[b.type], f = (T && T.floors) || [1, 1], H = AIR.heights;
  const floors = f[0] + ((b.id * 7 + 3) % (f[1] - f[0] + 1));
  return floors * H.storey + H.roof + (b.type === 'keep' || b.shape === 'tower' ? H.tower : 0);
}
// Every building in the list throws its shadow: the ground its walls hide from the sun,
// which is its plan swept along the way the shadows fall, as far as it is high. All the
// shadows are filled as one shape, so that where two overlap the ground is no darker.
export function castShadows(ctx, list) {
  const [sx, sy] = AIR.sun.to, len = AIR.sun.length;
  ctx.beginPath();
  for (const b of list) {
    if (NO_SHADOW.has(b.shape)) continue;
    const h = heightOf(b) * len, dx = sx * h, dy = sy * h;
    if (ROUND.has(b.shape)) {
      const r = Math.min(b.w, b.h) / 2, nx = -sy * r, ny = sx * r;
      ctx.moveTo(b.cx + dx + r, b.cy + dy); ctx.arc(b.cx + dx, b.cy + dy, r, 0, Math.PI * 2);
      quad(ctx, [b.cx + nx, b.cy + ny], [b.cx - nx, b.cy - ny], dx, dy);
      continue;
    }
    const c = Math.cos(b.rot), s = Math.sin(b.rot), a = b.w / 2, e = b.h / 2;
    const P = [[-a, -e], [a, -e], [a, e], [-a, e]].map(([u, v]) => [b.cx + u * c - v * s, b.cy + u * s + v * c]);
    ctx.moveTo(P[0][0] + dx, P[0][1] + dy);
    for (let i = 1; i < 4; i++) ctx.lineTo(P[i][0] + dx, P[i][1] + dy);
    ctx.closePath();
    for (let i = 0; i < 4; i++) quad(ctx, P[i], P[(i + 1) % 4], dx, dy);
  }
  ctx.fillStyle = airCss(AIR.shadow);
  ctx.fill();
}
// The ground one edge hides: the edge swept along the shadow. (Always wound the same way
// round, so that the pieces of one shadow add up and never cancel.)
function quad(ctx, p, q, dx, dy) {
  if ((q[0] - p[0]) * dy - (q[1] - p[1]) * dx < 0) [p, q] = [q, p];
  ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.lineTo(q[0] + dx, q[1] + dy); ctx.lineTo(p[0] + dx, p[1] + dy); ctx.closePath();
}
// A town wall's shadow: its line laid down again and again along the way the shadows
// fall, stroked once; and a longer one for each tower.
export function wallShadow(ctx, wall, T) {
  if (!wall || !wall.runs) return;
  const [sx, sy] = AIR.sun.to, len = AIR.sun.length, H = AIR.heights, n = 4;
  // (A wall's own height and the width of its top, where it has them: places/walls.js.)
  const high = wall.high || H.wall, towerHigh = high + (H.wallTower - H.wall), wide = Math.max(2, wall.top || T);
  ctx.save();
  ctx.lineJoin = 'round'; ctx.lineCap = 'butt'; ctx.lineWidth = wide; ctx.strokeStyle = ctx.fillStyle = airCss(AIR.shadow);
  ctx.beginPath();
  for (let k = 1; k <= n; k++) {
    const d = (high * len * k) / n, dx = sx * d, dy = sy * d;
    for (const run of wall.runs) run.forEach(([x, y], i) => (i ? ctx.lineTo(x + dx, y + dy) : ctx.moveTo(x + dx, y + dy)));
  }
  ctx.stroke();
  ctx.beginPath();
  for (const t of wall.towers || []) {
    const r = wall.towerR || T * 0.9, d = towerHigh * len, dx = sx * d, dy = sy * d, nx = -sy * r, ny = sx * r;
    ctx.moveTo(t.x + dx + r, t.y + dy); ctx.arc(t.x + dx, t.y + dy, r, 0, Math.PI * 2);
    quad(ctx, [t.x + nx, t.y + ny], [t.x - nx, t.y - ny], dx, dy);
  }
  ctx.fill();
  ctx.restore();
}

// ---- the finished picture ----------------------------------------------------------------
// Over everything: a fine grain, which is the picture's own (it is taken with it and moves
// with it); and the corners darkened, which is the page's (it stays where the page is).
export function grainAir(ctx, w, h) {
  const T = textures(ctx);
  if (!T) return;
  ctx.save();
  ctx.globalCompositeOperation = 'overlay'; ctx.globalAlpha = AIR.grain; ctx.fillStyle = T.fine; ctx.fillRect(0, 0, w, h);
  ctx.restore();
}
export function vignetteAir(ctx, w, h) {
  ctx.save();
  const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.34, w / 2, h / 2, Math.hypot(w, h) * 0.62);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${AIR.vignette})`);
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  ctx.restore();
}
// The colour of ground not yet in the picture (while a wider one is being taken).
export const blankAir = () => css(TINT.map((v) => v * 0.6), 1);
