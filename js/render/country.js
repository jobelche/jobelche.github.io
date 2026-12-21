// A single hex in detail: land, rivers, roads, tracks, fields and every place in it.
// Units are miles.
import { CULTURES } from '../gen/culture.js';
import { PACKS } from '../gen/styles.js';
// A people's roofs seen from far off: the first colour of the pack it builds in.
const roofOf = (K) => (PACKS[K.packs && K.packs[0]] ? PACKS[K.packs[0]].roofs[0] : K.palette.roof);
import { label } from './common.js';
import { AIR, onGround, drawWays } from './aerial.js';
import { TABLES } from '../gen/tables.js';
import { drawFootprint } from './town.js';
import { landColor, riverColor, FIELD_TINTS, WET_FIELD } from './palette.js';
import { fieldOutline, fieldLines, fieldPlough, plotRows, FIELDS, USE_KEYS } from '../places/fields.js';
const PLOTS = TABLES.paints.plots; // the colours of orchards, vineyards and paddocks, and of what stands on them
import { theme, ink, WATER, KEEP, washOf, washed, water, dye, paint, stain, grain, inkPen, handMark } from './ink.js';

const M = 1609.34; // metres per mile


export function prerenderCountry(hm) {
  const { N, elev, water, biome } = hm;
  const c = document.createElement('canvas');
  c.width = N; c.height = N;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(N, N);
  // In ink the district's own picture is only the sheet, with the thin wash of the land's
  // colour on it, and the blue wash on its water.
  if (theme.ink) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const k = y * N + x, c = water[k] ? WATER : washOf(landColor(elev[k], hm.rain[k], hm.temp[k]).c), gr = grain(x, y);
      img.data[k * 4] = c[0] + gr; img.data[k * 4 + 1] = c[1] + gr; img.data[k * 4 + 2] = c[2] + gr; img.data[k * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const k = y * N + x;
    let col;
    if (water[k]) {
      const d = Math.min(1, -elev[k] * 2);
      col = [150 - d * 90, 190 - d * 80, 215 - d * 60];
    } else {
      const e = (kk) => (water[kk] ? 0 : elev[kk]);
      const xl = Math.max(0, x - 1), xr = Math.min(N - 1, x + 1), yu = Math.max(0, y - 1), yd = Math.min(N - 1, y + 1);
      const gx = e(y * N + xr) - e(y * N + xl), gy = e(yd * N + x) - e(yu * N + x);
      const lc = landColor(elev[k], hm.rain[k], hm.temp[k], Math.hypot(gx, gy) / (2 * hm.RES) / 12 * 20.8);
      col = lc.c;
      const sh = 1 + (-gx - gy) * 9;
      col = col.map((v) => v * Math.max(0.6, Math.min(1.3, sh)));
      if (lc.forest > 0.35) { const n = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; if (n - Math.floor(n) < 0.22) col = col.map((v) => v * (1 - 0.2 * lc.forest)); }
    }
    img.data[k * 4] = col[0]; img.data[k * 4 + 1] = col[1]; img.data[k * 4 + 2] = col[2]; img.data[k * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

// Colour, true width (miles) and narrowest width on screen (pixels).
const ROAD = Object.fromEntries(TABLES.paints.countryRoads.map((r) => [r.key, [r.color, r.miles, r.pixels]])); // (data/paints.json)

export function drawCountry(ctx, world, hm, img, cam, opts) {
  if (!theme.ink) return drawHexIn(ctx, world, hm, img, cam, opts);
  // In ink, every colour this asks for is set as its tone of the one ink.
  inkPen(ctx, true);
  try { return drawHexIn(ctx, world, hm, img, cam, opts); } finally { inkPen(ctx, false); }
}
function drawHexIn(ctx, world, hm, img, cam, opts) {
  const px = 1 / cam.s, inked = theme.ink;
  const { RAD } = hm;
  const back = !!opts.backdrop, skip = opts.skip;
  // On the continent map (phase 'fields' or 'places') the land, rivers and roads are the
  // continent's own; this draws only what the district adds, in two layers around the roads.
  const phase = opts.phase || null;
  ctx.save();
  if (!phase) {
    ctx.fillStyle = '#e8dcc0';
    ctx.fillRect(-RAD * 3, -RAD * 3, RAD * 6, RAD * 6);
    // The land of the district and round it, behind a town.
    ctx.imageSmoothingEnabled = true;
    ctx.globalAlpha = back ? 1 : 0.35;
    ctx.drawImage(img, -RAD, -RAD, RAD * 2, RAD * 2);
    ctx.globalAlpha = 1;
    ctx.beginPath(); ctx.rect(-RAD, -RAD, RAD * 2, RAD * 2); ctx.clip();
    ctx.drawImage(img, -RAD, -RAD, RAD * 2, RAD * 2);
  }
  // What is in view, in miles, so only nearby places are drawn in detail.
  const vw = opts.view ? opts.view.w / 2 / cam.s : RAD, vh = opts.view ? opts.view.h / 2 / cam.s : RAD;
  const inView = (it, pad) => Math.abs(it.x - cam.x) < vw + pad && Math.abs(it.y - cam.y) < vh + pad;
  const pxPerMetre = cam.s / M;

  // Fields: long strips laid out along the roads and tracks leading out of each place,
  // where the land is good; blocks where no road runs. Worked out once per district, then kept
  // as one shape per colour, since they don't change.
  if (phase !== 'places') {
    if (!hm._fields) hm._fields = fieldShapes(hm);
    if (inked) {
      // In ink a field is a plot washed with the colour of its crop, with a pen line
      // round it and, close up, the furrows of the plough along it.
      for (const [fill, path] of hm._fields) { ctx.fillStyle = washed(fill, KEEP.fields); ctx.fill(path); }
      ctx.strokeStyle = ink(0.5); ctx.lineWidth = Math.max(0.0015, 0.7 * px);
      for (const [, path] of hm._fields) ctx.stroke(path);
      if (pxPerMetre > 0.03) {
        if (!hm._furrows) hm._furrows = furrowPath(hm);
        ctx.strokeStyle = ink(0.26); ctx.lineWidth = Math.max(0.001, 0.55 * px);
        ctx.stroke(hm._furrows.furrows);
        ctx.strokeStyle = ink(0.4); ctx.stroke(hm._furrows.strips);
      }
    } else {
    for (const [fill, path] of hm._fields) { ctx.fillStyle = fill; ctx.fill(path); }
    // Close up, a hedge line round each field, and the strips it is ploughed in.
    if (pxPerMetre > 0.04) {
      ctx.strokeStyle = 'rgba(86,96,52,.35)'; ctx.lineWidth = Math.max(0.002, 0.8 * px);
      for (const [, path] of hm._fields) ctx.stroke(path);
      if (!hm._furrows) hm._furrows = furrowPath(hm);
      ctx.strokeStyle = 'rgba(86,96,52,.28)'; ctx.lineWidth = Math.max(0.0015, 0.6 * px);
      ctx.stroke(hm._furrows.strips);
    }
    }
    // Flooded ground (paddies, the ditches of raised beds): a wash of the water's blue.
    ctx.fillStyle = WET_FIELD; ctx.fill(hm._fields.wet);
    // What is not ploughed: the trees of the orchards, the rows of the vines, the grass of
    // the paddocks, once there is room to see them. (From the air a town's own map plants
    // real trees in the orchards round it: places/city.js.)
    if (pxPerMetre > 0.045) {
      if (!hm._plots) hm._plots = plotMarks(hm);
      ctx.lineCap = 'round';
      if (!theme.aerial) { ctx.fillStyle = inked ? dye('wood', 0.8, 0.9) : PLOTS.tree; ctx.fill(hm._plots.trees); }
      ctx.strokeStyle = inked ? dye('wood', 0.75, 0.8) : PLOTS.vine; ctx.lineWidth = Math.max(0.0012, 1.1 * px); ctx.setLineDash([Math.max(0.0015, 1.4 * px), Math.max(0.002, 1.8 * px)]);
      ctx.stroke(hm._plots.vines); ctx.setLineDash([]);
      ctx.strokeStyle = inked ? dye('wood', 0.7, 0.7) : PLOTS.vine; ctx.lineWidth = Math.max(0.001, 0.7 * px);
      ctx.stroke(hm._plots.tufts);
      // (A paddock's fence: posts along its edge, over the line every plot has.)
      ctx.strokeStyle = inked ? ink(0.8) : PLOTS.fence; ctx.lineWidth = Math.max(0.0016, 1.5 * px); ctx.setLineDash([Math.max(0.0012, 1.2 * px), Math.max(0.004, 3.6 * px)]);
      ctx.stroke(hm._plots.fence); ctx.setLineDash([]);
    }
  }
  if (phase === 'fields') { ctx.restore(); return; }
  // Rivers
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const pass of inked ? [0, 1] : [1]) for (const r of phase ? [] : hm.rivers) {
    const w = Math.max(r.w, (1.2 + r.w * 40) * px);
    // (In ink: both banks, and the wash between them; a brook is one line.)
    if (inked && pass === 1 && w * cam.s < 4.5) continue;
    ctx.strokeStyle = inked ? (pass ? water() : dye('river')) : theme.aerial ? onGround(AIR.water.river) : riverColor(r.w / 0.06);
    ctx.lineWidth = !inked ? w : pass ? w - 0.3 * px : w * cam.s < 4.5 ? Math.max(0.6 * px, w * 0.6) : w + 1.5 * px;
    ctx.beginPath(); r.pts.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
  }
  // Tracks and roads
  // From the air, tracks and roads are one thing: worn earth, laid down together in coats
  // so that each runs into the next (render/aerial.js), the same way a town lays its
  // streets, which these become.
  const air = theme.aerial && !phase;
  if (air) drawWays(ctx, hm, () => ({
    ways: hm.tracks.map((t) => ({ pts: t, w: AIR.roads.track / M, minPx: 1.2 }))
      .concat(hm.roads.map((r) => ({ pts: r.pts, w: ROAD[r.kind][1], minPx: ROAD[r.kind][2], paved: r.kind === 'imperial road', old: r.kind === 'overgrown imperial road', through: true }))),
  }), 1 / M, px);
  ctx.strokeStyle = inked ? dye('track', 0.9) : 'rgba(140,105,70,.8)'; ctx.lineWidth = Math.max(0.0015, (inked ? 1 : 1.2) * px);
  ctx.setLineDash([Math.max(0.01, 6 * px), Math.max(0.007, 4 * px)]);
  for (const t of air ? [] : hm.tracks) { ctx.beginPath(); t.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); }
  ctx.setLineDash([]);
  // Where a lane wades a stream (stepping stones) or is rowed over a river (a dashed line).
  for (const f of hm.fords || []) {
    const len = Math.max(f.w / 1609.34, 2 * px) + 5 * px;
    ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(f.a || 0);
    ctx.strokeStyle = inked ? dye('crossing') : f.kind === 'ford' ? 'rgba(236,228,208,.95)' : 'rgba(60,45,30,.9)';
    ctx.lineWidth = (f.kind === 'ford' ? (inked ? 1.7 : 2) : 1) * px; ctx.lineCap = f.kind === 'ford' ? 'round' : 'butt';
    ctx.setLineDash(f.kind === 'ford' ? [0.01 * px, 3.4 * px] : [2.6 * px, 2.2 * px]);
    ctx.beginPath(); ctx.moveTo(-len / 2, 0); ctx.lineTo(len / 2, 0); ctx.stroke();
    ctx.restore();
  }
  ctx.setLineDash([]); ctx.lineCap = 'round';
  for (const r of phase || air ? [] : hm.roads) {
    const [col, w, minPx] = ROAD[r.kind];
    ctx.strokeStyle = col; ctx.lineWidth = Math.max(w, minPx * px);
    ctx.setLineDash(r.kind === 'overgrown imperial road' ? [Math.max(0.01, 7 * px), Math.max(0.008, 5 * px)] : []);
    ctx.beginPath(); r.pts.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
  }
  ctx.setLineDash([]);

  // Places
  const K = CULTURES[hm.culture] || CULTURES.hearth;
  const roundFolk = K.shapes.rural[0][0] === 'round';
  const sel = opts.sel;
  const house = (x, y, s, round, fill) => {
    ctx.fillStyle = inked ? paint('house') : fill; ctx.strokeStyle = inked ? ink() : 'rgba(40,30,20,.8)'; ctx.lineWidth = Math.max(0.006, 0.6 * px);
    ctx.beginPath();
    if (round) ctx.arc(x, y, s / 2, 0, 7); else ctx.rect(x - s / 2, y - s / 2, s, s * 0.7);
    ctx.fill(); ctx.stroke();
  };
  const drawn = new Set();
  const CM = TABLES.marks.country;
  const markRow = (it) => { const rows = CM[it.kind]; if (!rows) return null; let row = rows[0]; for (const r of rows) if ((it.pop || 0) >= (r.from || 0)) row = r; return row; };
  // Behind a town's own map, close enough to see them: the real villages round it, and
  // each farmstead. (On the map of the country every place stays a mark: data/marks.json.)
  if (back && opts.place && pxPerMetre > 0.06) {
    for (const it of hm.items) {
      if (it === skip || !(it.kind === 'main' || it.kind === 'village' || it.kind === 'hamlet' || it.kind === 'estate') || !inView(it, 1)) continue;
      const city = opts.place(it);
      if (!city) continue;
      ctx.save(); ctx.translate(it.x, it.y); ctx.scale(1 / M, 1 / M);
      drawFootprint(ctx, city, pxPerMetre);
      ctx.restore();
      drawn.add(it);
    }
  }
  if (back && pxPerMetre > 0.12) {
    for (const it of hm.items) {
      if (it.kind !== 'farm' || !inView(it, 0.3)) continue;
      farmstead(ctx, it, hm.culture);
      drawn.add(it);
    }
  }
  for (const it of hm.items) {
    if (drawn.has(it) || it === skip || (phase && it.kind === 'main')) continue; // the continent map marks the town
    const scale = Math.max(1, 6 * px / 0.06);
    // (Its mark, by what it is and how many live there: data/marks.json, "country".)
    const row = markRow(it), hs = 0.042 * scale, at = (k) => { const a = k * 2.4, r = 0.05 * scale * Math.sqrt(k); return [it.x + Math.cos(a) * r, it.y + Math.sin(a) * r * 0.85]; };
    const pen = () => { ctx.strokeStyle = inked ? ink() : '#3b2f25'; ctx.lineWidth = Math.max(0.006, 0.6 * px); };
    if (it.kind === 'farm') {
      if (row.yard) { pen(); ctx.setLineDash([2 * px, 1.6 * px]); ctx.strokeRect(it.x - hs * 1.25, it.y - hs * 0.95, hs * 2.5, hs * 1.9); ctx.setLineDash([]); }
      for (let k = 0; k < row.houses; k++) house(it.x + (k - (row.houses - 1) / 2) * hs * 1.15, it.y + (k % 2) * hs * 0.25, 0.05 * scale * (row.houses > 1 ? 0.85 : 1), roundFolk, roofOf(K));
    } else if (it.kind === 'hamlet' || it.kind === 'village') {
      // (A village's green is left open in the middle of it, its houses round the green.)
      const from = row.green ? 2 : 0;
      if (row.green) { pen(); ctx.fillStyle = inked ? stain('grass', 0.4) : 'rgba(150,180,110,.9)'; ctx.beginPath(); ctx.arc(it.x, it.y, hs * 0.95, 0, 7); ctx.fill(); ctx.stroke(); }
      for (let k = 0; k < row.houses; k++) { const [hx, hy] = at(k + from); house(hx, hy, hs, roundFolk, roofOf(K)); }
      if (row.shrine) { // a shrine at the head of the green: a taller house under a mark of its own
        const [sx, sy] = [it.x, it.y - hs * 1.9];
        house(sx, sy, hs * 1.25, false, inked ? paint('house') : '#e6dcc4');
        pen(); ctx.lineWidth = Math.max(0.008, 0.9 * px); ctx.beginPath(); ctx.moveTo(sx, sy - hs * 0.62); ctx.lineTo(sx, sy - hs * 1.5); ctx.moveTo(sx - hs * 0.3, sy - hs * 1.15); ctx.lineTo(sx + hs * 0.3, sy - hs * 1.15); ctx.stroke();
      }
    } else if (it.kind === 'estate') {
      ctx.fillStyle = K.palette.wall; ctx.strokeStyle = '#3b2f25'; ctx.lineWidth = Math.max(0.006, 0.7 * px);
      const s = 0.09 * scale * row.court;
      if (row.wings) for (const side of [-1, 1]) { ctx.fillRect(it.x + side * s * 0.95 - s * 0.22, it.y - s * 0.3, s * 0.44, s * 0.6); ctx.strokeRect(it.x + side * s * 0.95 - s * 0.22, it.y - s * 0.3, s * 0.44, s * 0.6); }
      ctx.fillRect(it.x - s / 2, it.y - s / 2, s, s); ctx.strokeRect(it.x - s / 2, it.y - s / 2, s, s);
      ctx.fillStyle = '#d9cba8'; ctx.fillRect(it.x - s / 5, it.y - s / 5, s / 2.5, s / 2.5);
    } else if (it.kind === 'main') {
      const s = world.settlements[it.sid];
      const r = ({ capital: 0.55, city: 0.45, town: 0.32, village: 0.16, fort: 0.12 }[s.tier]) * Math.max(1, scale * 0.4);
      ctx.fillStyle = inked ? paint('place') : s.tier === 'fort' ? '#8a6f5a' : '#b0694a';
      ctx.strokeStyle = '#3b2f25'; ctx.lineWidth = Math.max(0.02, 1.2 * px);
      ctx.beginPath(); ctx.arc(it.x, it.y, r, 0, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(60,40,30,.35)';
      for (let k = 0; k < 14; k++) { const a = k * 2.4, rr = r * Math.sqrt((k + 0.5) / 14) * 0.85; ctx.fillRect(it.x + Math.cos(a) * rr - r * 0.07, it.y + Math.sin(a) * rr - r * 0.07, r * 0.14, r * 0.14); }
    } else if (it.kind === 'ruin') {
      const z = 0.09 * scale;
      ctx.strokeStyle = 'rgba(70,60,50,.95)'; ctx.lineWidth = Math.max(0.01, 1.2 * px);
      ctx.beginPath();
      ctx.moveTo(it.x - z, it.y + z * 0.2); ctx.lineTo(it.x - z, it.y - z); ctx.lineTo(it.x + z * 0.2, it.y - z);
      ctx.moveTo(it.x + z * 0.5, it.y - z); ctx.lineTo(it.x + z, it.y - z); ctx.lineTo(it.x + z, it.y + z); ctx.lineTo(it.x - z * 0.4, it.y + z);
      ctx.stroke();
    } else if (it.kind === 'landmark' || (it.kind === 'feature' && !opts.players)) {
      const z = 0.07 * scale;
      ctx.fillStyle = '#7a3b2a';
      ctx.beginPath();
      for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + (k * Math.PI) / 5, rr = k % 2 ? z * 0.45 : z; ctx.lineTo(it.x + Math.cos(a) * rr, it.y + Math.sin(a) * rr); }
      ctx.closePath(); ctx.fill();
    }
    if (sel === it) {
      handMark(ctx, px, (inset) => ctx.arc(it.x, it.y, Math.max(0.15, 11 * px) - inset, 0, 7));
    }
  }
  ctx.restore();
  // Hex edge

  // Labels: the hex's town, and anything already named by a click.
  for (const it of hm.items) {
    if (it === skip || (phase && it.kind === 'main')) continue;
    let name = null;
    if (it.kind === 'main') name = world.settlements[it.sid].name;
    else if (it.kind === 'ruin') name = `ruins of ${world.ruins[it.ruin].name}`;
    else if (it.kind === 'feature') name = opts.players ? null : it.data[0];
    else if (it.kind === 'landmark') name = it.data;
    else if (it.name) name = it.name;
    if (!name) continue;
    label(ctx, name, it.x, it.y - Math.max(0.22, 16 * px), (it.kind === 'main' ? 14 : 11) * px, { serif: true, bold: it.kind === 'main' });
  }
}

// The lines a field is ploughed in, for the ink map: the strips it is cut into, or a few
// furrows the long way of it (places/fields.js). Strips are parted by a firmer line
// than furrows, so the two are kept as two paths.
function furrowPath(hm) {
  const P = new Path2D(), S = new Path2D();
  for (const f of hm.fields) {
    if (f.u) continue; // (an orchard, a vineyard or a paddock is not ploughed: plotMarks)
    const how = fieldPlough(f);
    for (const [x0, y0, x1, y1] of fieldLines(fieldOutline(f), how.n, how.along, how.keep)) { const Q = how.strips ? S : P; Q.moveTo(x0, y0); Q.lineTo(x1, y1); }
  }
  return { furrows: P, strips: S };
}

// The district's fields (fields.js) as one shape per colour, made once per district: each field
// by its own outline, which is not always a rectangle. A field that is not ploughed (an
// orchard, a vineyard, a paddock) has the colour of its use, not of a crop. Flooded fields
// (paddies, the ditches round raised beds) are gathered in one more shape, to be washed blue.
const FIELD = FIELD_TINTS;
function fieldShapes(hm) {
  const paths = FIELD.map(() => new Path2D()), uses = USE_KEYS.map(() => new Path2D()), wet = new Path2D();
  for (const f of hm.fields) {
    const O = fieldOutline(f), sys = FIELDS.systems[f.k], own = f.u ? uses[USE_KEYS.indexOf(f.u)] : paths[f.c & 3];
    for (const P of sys && sys.wet && !f.u ? [own, wet] : [own]) {
      P.moveTo(O[0][0], O[0][1]);
      for (let k = 1; k < O.length; k++) P.lineTo(O[k][0], O[k][1]);
      P.closePath();
    }
  }
  const out = FIELD.map((f, k) => [f, paths[k]]).concat(USE_KEYS.map((u, k) => [PLOTS[u], uses[k]]));
  out.wet = wet;
  return out;
}
// What stands on the plots that are not ploughed, made once per hex: the trees of the
// orchards as dots in rows, the rows of the vineyards as lines, and tufts of grass in
// the paddocks. (Distances in the table are metres; the hex is in miles.)
function plotMarks(hm) {
  const trees = new Path2D(), vines = new Path2D(), tufts = new Path2D(), fence = new Path2D(), U = FIELDS.uses, MI_M = 1609.34;
  for (const f of hm.fields) {
    if (!f.u) continue;
    const O = fieldOutline(f), long = f.w >= f.h, use = U[f.u] || {};
    if (use.drawn === 'trees') {
      const pts = plotRows(O, f.rot, use.apart / MI_M, (use.apart * 0.45) / MI_M, use.most), r = pts.step * 0.3;
      for (const [x, y] of pts) { trees.moveTo(x + r, y); trees.arc(x, y, r, 0, 7); }
    } else if (use.drawn === 'rows') {
      const n = Math.max(2, Math.min(use.most, Math.round(((long ? f.h : f.w) * MI_M) / (use.apart * 3))));
      for (const [x0, y0, x1, y1] of fieldLines(O, n, long, 0.94)) { vines.moveTo(x0, y0); vines.lineTo(x1, y1); }
    } else if (use.drawn === 'fence') {
      const d = 28 / MI_M, t = 5 / MI_M;
      for (const [x, y] of plotRows(O, f.rot + 0.5, d, d * 0.35, 24)) { tufts.moveTo(x - t, y - t); tufts.lineTo(x, y); tufts.lineTo(x + t, y - t); }
      // (Its fence, to be drawn as a line of posts.)
      fence.moveTo(O[0][0], O[0][1]);
      for (let k = 1; k < O.length; k++) fence.lineTo(O[k][0], O[k][1]);
      fence.closePath();
    }
  }
  return { trees, vines, tufts, fence };
}

// A single farmstead: house, barn and yard, laid out by the farm's own seed.
function farmstead(ctx, it, culture) {
  let h = 0;
  for (const ch of it.seed) h = (h * 31 + ch.charCodeAt(0)) | 0;
  const r = (k) => (((h >>> (k * 3)) & 63) / 63);
  const rot = r(1) * Math.PI;
  const K = CULTURES[culture] || CULTURES.hearth, round = K.shapes.rural[0][0] === 'round';
  ctx.save(); ctx.translate(it.x, it.y); ctx.rotate(rot); ctx.scale(1 / M, 1 / M);
  ctx.fillStyle = 'rgba(190,170,120,.6)'; ctx.fillRect(-18, -14, 36, 28); // yard
  ctx.strokeStyle = 'rgba(40,30,20,.8)'; ctx.lineWidth = 0.8;
  ctx.fillStyle = roofOf(K);
  ctx.beginPath();
  if (round) ctx.arc(-6, -3, 6, 0, 7); else ctx.rect(-14, -9, 14, 9);
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#8a6f5a'; ctx.beginPath(); ctx.rect(3 + r(2) * 4, -8, 12, 16); ctx.fill(); ctx.stroke(); // barn
  ctx.restore();
}

// (What a hex-crawl turns up is not for the players' eyes: with 'players' it is neither drawn nor found by a tap.)
export const hiddenFind = (it) => it.kind === 'feature';
export function countryHit(hm, x, y, px, players = false) {
  let best = null, bd = Math.max(0.2, 14 * px);
  for (const it of hm.items) {
    if (players && hiddenFind(it)) continue;
    const d = Math.hypot(it.x - x, it.y - y) - (it.kind === 'main' ? 0.3 : 0);
    if (d < bd) { bd = d; best = it; }
  }
  return best;
}
