// The ink map's shoreline, and the fine lines drawn round it out on the water, as pen
// lines: traced from the same water every other layer uses, in small tiles at whatever
// grain the zoom calls for, so the line is as sharp at a harbour's quay as it is across
// a whole sea. Only the neighbourhood of a shore is ever looked at closely.
import { makeWater } from './detailtile.js';
import { makeSpline } from '../gen/ground.js';
import { makeTarns } from '../gen/tarns.js';
import { shoreField, SHORE_LINES, trace, ink, dye } from './ink.js';

const CELLS = 64; // fine cells along one side of a tile
const BLOCK = 8;  // ...looked at in blocks of this many

export function makeInkLines(world, onReady) {
  const T = world.terrain, { W, H, CS } = T;
  const wet = makeWater(T, world.seed), tarns = makeTarns(T, world.seed);
  const field = shoreField(T), dist = makeSpline(T, field);
  const cache = new Map(); // "cell:tx:ty" -> { coast, lines } (insertion order = least recently used first)
  const FAR = SHORE_LINES[SHORE_LINES.length - 1][0];

  // What the terrain grid says of a patch (with a margin): is there water, is there
  // land, and how far out from shore does its water run.
  function look(x0, y0, x1, y1) {
    const cx0 = Math.max(0, Math.floor((x0 - 1.6) / CS)), cx1 = Math.min(W - 1, Math.floor((x1 + 1.6) / CS));
    const cy0 = Math.max(0, Math.floor((y0 - 1.6) / CS)), cy1 = Math.min(H - 1, Math.floor((y1 + 1.6) / CS));
    let water = false, land = false, dmin = Infinity, dmax = 0;
    for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
      const k = cy * W + cx;
      if (T.water[k]) { water = true; const d = field[k]; if (d < dmin) dmin = d; if (d > dmax) dmax = d; } else land = true;
    }
    // Off the edge of the grid is open sea.
    if (x0 < 0 || y0 < 0 || x1 > W * CS || y1 > H * CS) water = true;
    return { water, land, dmin, dmax };
  }
  const tarnNear = (x0, y0, x1, y1) => {
    for (let y = y0; y <= y1 + 3.99; y += 4) for (let x = x0; x <= x1 + 3.99; x += 4) if (tarns.near(Math.min(x, x1), Math.min(y, y1))) return true;
    return false;
  };

  function build(c, tx, ty) {
    const size = CELLS * c, X0 = tx * size, Y0 = ty * size, B = BLOCK * c, row = BLOCK + 1;
    const whole = look(X0, Y0, X0 + size, Y0 + size);
    const out = { coast: null, lines: null };
    if (!(whole.water || tarnNear(X0, Y0, X0 + size, Y0 + size))) return out;
    const vals = new Float32Array(row * row), half = BLOCK / 2, hv = new Float32Array((half + 1) * (half + 1));
    let coast = null, lines = null;
    const toCoast = (x1, y1, x2, y2) => { if (!coast) coast = new Path2D(); coast.moveTo(x1, y1); coast.lineTo(x2, y2); };
    for (let by = 0; by < CELLS / BLOCK; by++) for (let bx = 0; bx < CELLS / BLOCK; bx++) {
      const x0 = X0 + bx * B, y0 = Y0 + by * B, f = B >= size ? whole : look(x0, y0, x0 + B, y0 + B);
      // The shore itself: where wet meets dry.
      if ((f.water && f.land) || tarnNear(x0, y0, x0 + B, y0 + B)) {
        // A small block well clear of the waterline has no shore in it.
        let need = true;
        if (B <= 0.5 && Math.abs(wet(x0 + B / 2, y0 + B / 2) - 0.5) > 1.3 * B + 0.05) need = false;
        if (need) {
          for (let j = 0; j < row; j++) for (let i = 0; i < row; i++) vals[j * row + i] = wet(x0 + i * c, y0 + j * c);
          trace(vals, BLOCK, BLOCK, 0.5, x0, y0, c, toCoast);
        }
      }
      // The lines round the shore, out on the water.
      if (f.water && f.dmin - 2.9 <= FAR && f.dmax + 2.9 >= SHORE_LINES[0][0]) {
        let filled = false;
        SHORE_LINES.forEach(([level], n) => {
          if (f.dmin - 2.9 > level || f.dmax + 2.9 < level) return;
          if (!filled) { for (let j = 0; j <= half; j++) for (let i = 0; i <= half; i++) hv[j * (half + 1) + i] = dist(x0 + i * 2 * c, y0 + j * 2 * c); filled = true; }
          trace(hv, half, half, level, x0, y0, 2 * c, (x1, y1, x2, y2) => {
            if (!lines) lines = SHORE_LINES.map(() => null);
            if (!lines[n]) lines[n] = new Path2D();
            lines[n].moveTo(x1, y1); lines[n].lineTo(x2, y2);
          });
        });
      }
    }
    out.coast = coast; out.lines = lines;
    return out;
  }

  return {
    // Draws what is in view. Tiles not yet traced are made a few at a time, with the
    // nearest coarser or finer tracing standing in for them meanwhile.
    // (For a picture to be saved all of them are made at once: `whole`.)
    draw(ctx, cam, view, dpr, whole = false) {
      const ppu = cam.s * dpr, px = 1 / cam.s;
      const c = Math.min(1, Math.max(1 / 256, Math.pow(2, Math.ceil(Math.log2(2.2 / ppu)))));
      const size = CELLS * c;
      const x0 = cam.x - view.w / 2 / cam.s, x1 = cam.x + view.w / 2 / cam.s, y0 = cam.y - view.h / 2 / cam.s, y1 = cam.y + view.h / 2 / cam.s;
      const tx0 = Math.floor(Math.max(-size, x0) / size), tx1 = Math.floor(Math.min(W * CS + size, x1) / size);
      const ty0 = Math.floor(Math.max(-size, y0) / size), ty1 = Math.floor(Math.min(H * CS + size, y1) / size);
      const t0 = performance.now(), show = new Set();
      let made = 0, missing = false;
      for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
        const key = `${c}:${tx}:${ty}`;
        let t = cache.get(key);
        if (t) { cache.delete(key); cache.set(key, t); }
        else if (whole || made < 2 || performance.now() - t0 < 6) { t = build(c, tx, ty); cache.set(key, t); made++; }
        else {
          missing = true;
          const up = cache.get(`${c * 2}:${Math.floor(tx / 2)}:${Math.floor(ty / 2)}`);
          if (up) show.add(up);
          else for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const dn = cache.get(`${c / 2}:${tx * 2 + dx}:${ty * 2 + dy}`); if (dn) show.add(dn); }
          continue;
        }
        show.add(t);
      }
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      SHORE_LINES.forEach(([, a], n) => {
        ctx.strokeStyle = dye('shore', Math.min(1, a * 1.5)); ctx.lineWidth = 0.75 * px; // (blue ink, as the water is)
        for (const t of show) if (t.lines && t.lines[n]) ctx.stroke(t.lines[n]);
      });
      return { missing, show };
    },
    // The shoreline is inked last of the water, over the rivers' mouths' banks.
    coast(ctx, cam, shown) {
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.strokeStyle = ink(1); ctx.lineWidth = 1.2 / cam.s;
      for (const t of shown.show) if (t.coast) ctx.stroke(t.coast);
      while (cache.size > 700) cache.delete(cache.keys().next().value);
      if (shown.missing) onReady();
    },
  };
}
