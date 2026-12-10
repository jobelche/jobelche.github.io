// Town map: organic streets, lots, water, walls and fields. Local coordinates are in
// metres with the same orientation as the world map (x east, y south).
import { theme, ink, paper, css, WATER, inkPen, tonePixels, trace } from './ink.js';
import { TYPES } from '../places/types.js';
import { SHOPS } from '../rules/economy.js';
import { label } from './common.js';
import { CULTURES } from '../gen/culture.js';
import { riverColor, FIELD_TINTS } from './palette.js';

const GROUND = { desert: '#dcc896', tundra: '#cfd5c6', swamp: '#8fa06f', forest: '#93b06e', snow: '#e8ecee', mountain: '#b9b39f', hills: '#b9bb88' };
const FIELD_COLORS = ['#c9c27a', '#b4c57a', '#d6c58b', '#a8bf6e', '#8f887c'];
const STREET = { main: '#c2a77a', street: '#cdb68f', lane: '#d3bf9a' };
const ROAD = { 'imperial road': '#a39d90', 'long road': '#bfa478', 'cart track': '#c8b48c', 'overgrown imperial road': '#a9b08e' };
const PLAZA = { market: '#dccfae', green: '#8db466', temple: '#d9d0bb', keep: '#c9c2b0', quay: '#cfc4a8', bazaar: '#d8c39a', tank: '#5f93bf' };
const HOMES = new Set(['house', 'hovel', 'farmhouse', 'fisherhut', 'woodcutter', 'granary', 'workshop', 'warehouse']);
const ICON_TYPES = new Set(['tavern', 'inn', 'shop', 'smithy', 'temple', 'keep', 'guildhall', 'bakery', 'fishmonger', 'boatyard', 'barracks', 'shrine', 'mill', 'granary', 'woodcutter', 'fisherhut', 'minehead', 'manor', 'watermill', 'windmill', 'horsemill', 'tidemill', 'noria', 'cistern', 'stepwell']);
const TYPE_ICON = { tavern: '🍺', inn: '🛏️', smithy: '⚒️', temple: '⛪', keep: '🏰', guildhall: '🏛️', bakery: '🍞', fishmonger: '🐟', boatyard: '⚓', barracks: '⚖️', shrine: '🕯️', mill: '🌾', granary: '🌾', woodcutter: '🪓', fisherhut: '🐟', minehead: '⛏️', manor: '🏡', watermill: '💧', windmill: '🌬️', horsemill: '🐂', tidemill: '🌊', noria: '🎡', cistern: '🚰', stepwell: '🪜' };

// Roofs vary a little from house to house; some peoples use several roof materials.
function roofOf(K, b) {
  let h = 0;
  for (const ch of String(b.seed || b.id)) h = (h * 31 + ch.charCodeAt(0)) | 0;
  const list = K.palette.roofs || [K.palette.roof];
  const base = list[Math.abs(h) % list.length];
  const amt = (((h >>> 8) & 15) - 7.5) / 90; // about ±8%
  return shadeHex(base, amt);
}
// Any CSS colour we use ('#rrggbb' or 'rgb(r,g,b)') lightened (amt > 0) or darkened.
function shade(col, amt) {
  let r, g, b;
  if (col[0] === '#') { const n = parseInt(col.slice(1, 7), 16); r = n >> 16; g = (n >> 8) & 255; b = n & 255; }
  else { const m = col.match(/[\d.]+/g) || [128, 128, 128]; [r, g, b] = m.map(Number); }
  const f = (c) => Math.max(0, Math.min(255, Math.round(amt < 0 ? c * (1 + amt) : c + (255 - c) * amt)));
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}
const LIGHT = [-0.62, -0.62, 0.48]; // sun from the north-west, fairly high
// A pitched roof seen from above: a ridge along the long side (gable), or hips all round
// when the building is nearly square; each slope shaded by how it faces the sun.
function pitchedRoof(ctx, b, fill, hip) {
  const c = Math.cos(b.rot), sn = Math.sin(b.rot);
  const long = b.w >= b.h, L = (long ? b.w : b.h) / 2, S = (long ? b.h : b.w) / 2;
  const ridge = hip ? Math.max(0, L - S) : L;
  // Local axes: a along the ridge, n across it.
  const ax = long ? c : -sn, ay = long ? sn : c, nx = -ay, ny = ax;
  const P = (u, v) => [b.cx + ax * u + nx * v, b.cy + ay * u + ny * v];
  const faces = [
    { pts: [P(-L, -S), P(L, -S), P(ridge, 0), P(-ridge, 0)], n: [-nx, -ny] },
    { pts: [P(-L, S), P(L, S), P(ridge, 0), P(-ridge, 0)], n: [nx, ny] },
  ];
  if (hip) faces.push({ pts: [P(L, -S), P(L, S), P(ridge, 0)], n: [ax, ay] }, { pts: [P(-L, -S), P(-L, S), P(-ridge, 0)], n: [-ax, -ay] });
  for (const f of faces) {
    const lit = (f.n[0] * LIGHT[0] + f.n[1] * LIGHT[1]) * 0.7 + LIGHT[2] * 0.5 - 0.24;
    ctx.fillStyle = shade(fill, lit > 0 ? lit * 0.5 : lit * 0.7);
    ctx.beginPath(); f.pts.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.fill();
  }
  ctx.strokeStyle = 'rgba(40,28,18,.35)'; ctx.lineWidth *= 0.7;
  ctx.beginPath();
  const [r0, r1] = [P(-ridge, 0), P(ridge, 0)];
  ctx.moveTo(r0[0], r0[1]); ctx.lineTo(r1[0], r1[1]);
  if (hip) for (const [u, v] of [[L, -S], [L, S]]) { const q = P(u, v); ctx.moveTo(q[0], q[1]); ctx.lineTo(r1[0], r1[1]); }
  if (hip) for (const [u, v] of [[-L, -S], [-L, S]]) { const q = P(u, v); ctx.moveTo(q[0], q[1]); ctx.lineTo(r0[0], r0[1]); }
  ctx.stroke();
}
// A soft shadow cast to the south-east by each building.
function buildingShadow(ctx, b, off) {
  if (b.shape === 'ring') return;
  ctx.beginPath();
  if (b.shape === 'round') ctx.arc(b.cx + off, b.cy + off, Math.min(b.w, b.h) / 2, 0, 7);
  else rotRect(ctx, b.cx + off, b.cy + off, b.w, b.h, b.rot);
  ctx.fill();
}
// Trees: a shadow, a dark crown and a sunlit side.
const TREE_COL = { leaf: ['#4f7a3a', '#6f9a4c', '#8db55e'], pine: ['#3f5f3f', '#557a50', '#6c9160'], palm: ['#5e8a3e', '#7ea852', '#a4c46a'] };
function drawTrees(ctx, trees, px) {
  if (!trees || !trees.length) return;
  if (theme.ink) {
    // A tree in ink: a ring of bare paper, its edge penned, a stroke of shade inside it;
    // a fir is a ring with a dot, a palm a star of fronds.
    ctx.fillStyle = paper(); ctx.strokeStyle = ink(0.78); ctx.lineWidth = Math.max(0.35, 0.75 * px);
    ctx.beginPath();
    for (const [x, y, r, k] of trees) { if (k === 'palm') continue; ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, 7); }
    ctx.fill(); ctx.stroke();
    ctx.beginPath();
    for (const [x, y, r, k] of trees) {
      if (k === 'palm') { for (let i = 0; i < 6; i++) { const a = i * 1.047 + x; ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } }
      else if (k === 'pine') { ctx.moveTo(x + r * 0.28, y); ctx.arc(x, y, r * 0.28, 0, 7); }
      else { ctx.moveTo(x + r * 0.62 * Math.cos(0.3), y + r * 0.62 * Math.sin(0.3)); ctx.arc(x, y, r * 0.62, 0.3, 1.9); }
    }
    ctx.strokeStyle = ink(0.6); ctx.stroke();
    return;
  }
  ctx.fillStyle = 'rgba(30,40,20,.22)';
  ctx.beginPath();
  for (const [x, y, r] of trees) { ctx.moveTo(x + r * 0.45 + r, y + r * 0.45); ctx.arc(x + r * 0.45, y + r * 0.45, r, 0, 7); }
  ctx.fill();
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
function shadeHex(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const f = (c) => Math.max(0, Math.min(255, Math.round(amt < 0 ? c * (1 + amt) : c + (255 - c) * amt)));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

// A shop's sign is a little coloured picture (an emoji). For the ink map each is drawn
// once and its colours turned to ink, like everything else.
const inkIcons = new Map();
function inkIcon(ch) {
  if (!ch || typeof document === 'undefined') return null;
  let c = inkIcons.get(ch);
  if (c === undefined) {
    c = document.createElement('canvas'); c.width = c.height = 48;
    const g = c.getContext('2d', { willReadFrequently: true });
    try {
      g.font = '36px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(ch, 24, 26);
      const img = g.getImageData(0, 0, 48, 48);
      tonePixels(img.data);
      // Strengthen it a little: a sign in thin wash is hard to read.
      for (let o = 0; o < img.data.length; o += 4) { img.data[o] *= 0.82; img.data[o + 1] *= 0.82; img.data[o + 2] *= 0.82; }
      g.putImageData(img, 0, 0);
    } catch (e) { c = null; }
    inkIcons.set(ch, c);
  }
  return c;
}

export function iconFor(b) {
  return b.type === 'shop' ? SHOPS[b.shop].icon : TYPE_ICON[b.type] || '';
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
// Where a town's wall is not built: in the water, and along the shore of the sea or a
// lake, where the town lies open to its harbour.
const wallGap = (city, x, y) => city.inWater(x, y, 1) || city.inSea(x, y, 34);

// The waterfront: quays and wharves along the water's edge, piers and jetties run out
// from them, the boats tied up alongside or drawn up on the shore, and the ferries.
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

export function drawCity(ctx, city, cam, view, opts) {
  if (!theme.ink) return drawCityIn(ctx, city, cam, view, opts);
  // In ink: the same drawing, every colour of it set as its tone of the one ink
  // (render/ink.js), with the trees, the water's edge and the shop signs done by hand.
  inkPen(ctx, true);
  try { return drawCityIn(ctx, city, cam, view, opts); } finally { inkPen(ctx, false); }
}
function drawCityIn(ctx, city, cam, view, opts) {
  const s = city.settlement, B = city.B, px = 1 / cam.s, inked = theme.ink;
  if (opts.backdrop) {
    // The town stands on the land of its hex: the same ground, fields and roads as the
    // map of the country, with no patch of its own.
    opts.backdrop(ctx);
  } else {
    ctx.fillStyle = inked ? paper() : GROUND[s.biome] || '#a9bf7d';
    ctx.fillRect(-B * 2, -B * 2, B * 4, B * 4);
  }
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const pat = !inked && 1 / px > 1.2 && grain(ctx);
  if (pat) { ctx.save(); ctx.scale(0.5, 0.5); ctx.fillStyle = pat; ctx.fillRect(-B * 6, -B * 6, B * 12, B * 12); ctx.restore(); }

  // Fields: first the hex's own fields around the town (the same ones the map of the
  // country shows), with their furrows; then the closes the town keeps for itself.
  for (const f of opts.backdrop ? [] : city.outerFields || []) { // (with the hex drawn behind, they are already there)
    if (Math.abs(f.cx) > B * 1.05 + f.h || Math.abs(f.cy) > B * 1.05 + f.h) continue;
    ctx.save(); ctx.translate(f.cx, f.cy); ctx.rotate(f.rot);
    ctx.fillStyle = FIELD_TINTS[f.c & 3];
    ctx.fillRect(-f.w / 2, -f.h / 2, f.w, f.h);
    ctx.strokeStyle = 'rgba(90,80,40,.16)'; ctx.lineWidth = 0.7;
    ctx.beginPath();
    for (let k = -f.w / 2 + 4; k < f.w / 2; k += 6) { ctx.moveTo(k, -f.h / 2); ctx.lineTo(k, f.h / 2); }
    ctx.stroke();
    ctx.strokeStyle = 'rgba(86,96,52,.45)'; ctx.lineWidth = Math.max(1.2, px);
    ctx.strokeRect(-f.w / 2, -f.h / 2, f.w, f.h);
    ctx.restore();
  }
  for (const f of city.fields) {
    ctx.fillStyle = FIELD_COLORS[f.c];
    ctx.beginPath(); rotRect(ctx, f.cx, f.cy, f.w, f.h, f.rot); ctx.fill();
    if (f.c < 4) {
      ctx.save(); ctx.translate(f.cx, f.cy); ctx.rotate(f.rot);
      ctx.strokeStyle = 'rgba(90,80,40,.22)'; ctx.lineWidth = 0.6;
      ctx.beginPath();
      for (let k = -f.h / 2 + 3; k < f.h / 2; k += 4) { ctx.moveTo(-f.w / 2, k); ctx.lineTo(f.w / 2, k); }
      ctx.stroke(); ctx.restore();
    }
  }

  // The lie of the land: shading and contours.
  const rel = city.elevM && reliefCanvas(city);
  if (rel) {
    ctx.save();
    if (opts.backdrop) { ctx.beginPath(); ctx.arc(0, 0, B, 0, 7); ctx.clip(); }
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(rel, -B, -B, 2 * B, 2 * B);
    rel.contours.forEach((L, heavy) => {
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
  for (const p of city.plazas) {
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
    if (p.kind === 'bazaar') {
      // Rows of covered stalls.
      ctx.fillStyle = 'rgba(150,90,50,.45)';
      for (let k = -2; k <= 2; k++) ctx.fillRect(p.x - p.r * 0.7, p.y + k * p.r * 0.3 - 1.2, p.r * 1.4, 2.4);
    }
  }

  // Streets: roads in from outside, then streets and lanes.
  // A darker edge under every street first, so they read as worn ways with verges.
  ctx.strokeStyle = 'rgba(95,75,50,.35)';
  for (const st of city.streets) {
    if (st.road === 'overgrown imperial road') continue;
    ctx.lineWidth = st.w + Math.max(1.2, 1.5 * px);
    polyline(ctx, st.pts); ctx.stroke();
  }
  for (const kind of ['main', 'street', 'lane']) {
    for (const st of city.streets) {
      if (st.kind !== kind) continue;
      ctx.strokeStyle = st.road ? ROAD[st.road] : STREET[kind];
      ctx.lineWidth = st.w;
      ctx.setLineDash(st.road === 'overgrown imperial road' ? [6, 5] : []);
      polyline(ctx, st.pts); ctx.stroke();
    }
  }
  ctx.setLineDash([]);

  // Water: the river, the sea or lake, then bridges where streets cross the river. With land drawn
  // around the town, its water stops at the town's edge and the hex's carries on.
  ctx.save();
  if (opts.backdrop) { ctx.beginPath(); ctx.arc(0, 0, B * 0.98, 0, 7); ctx.clip(); }
  if (city.river) {
    // The continent's own river lines, at their true width.
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    // (In ink: each bank a pen line, and the wash between them.)
    if (inked) for (const ln of city.river.lines) {
      ctx.strokeStyle = ink(0.92); ctx.lineWidth = ln.hw * 2 + Math.max(1.4, 1.6 * px);
      polyline(ctx, ln.pts); ctx.stroke();
    }
    for (const ln of city.river.lines) {
      ctx.strokeStyle = inked ? css(WATER) : riverColor((ln.hw * 2) / 1609.34 / 0.06);
      ctx.lineWidth = ln.hw * 2;
      polyline(ctx, ln.pts); ctx.stroke();
    }
  }
  // (The sea goes over the river: a river ends at its mouth, not out in the bay.)
  const sea = seaPath(city);
  if (sea) {
    ctx.fillStyle = ctx.strokeStyle = inked ? css(WATER) : city.water && city.water.lake ? '#6c9fc8' : '#5b8fbd';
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
    for (const st of city.streets) {
      if (st.kind === 'lane') continue;
      for (let i = 1; i < st.pts.length; i++) {
        const [ax, ay] = st.pts[i - 1], [bx, by] = st.pts[i], mx = (ax + bx) / 2, my = (ay + by) / 2;
        if (!city.inRiver(mx, my, 2) || city.inSea(mx, my)) continue;
        const kind = city.crossKind ? city.crossKind(mx, my) : 'bridge';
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
  ctx.fillStyle = 'rgba(35,28,18,.28)';
  for (const b of city.buildings) buildingShadow(ctx, b, Math.min(2.2, 0.8 + Math.min(b.w, b.h) * 0.08));
  for (const b of city.buildings) {
    const K = CULTURES[b.culture] || CULTURES.hearth;
    const fill = HOMES.has(b.type) ? roofOf(K, b) : TYPES[b.type].color;
    drawShape(ctx, b, fill, K, lw);
    if (WORKS_DRAWN.has(b.type)) drawWorks(ctx, b, px);
  }
  drawTrees(ctx, city.trees, px);

  // Walls and gates
  if (city.wall) {
    const pts = city.wall.pts, n = pts.length;
    ctx.strokeStyle = '#5d554b'; ctx.lineWidth = 4;
    ctx.beginPath();
    let pen = false;
    for (let k = 0; k <= n; k++) {
      const [x, y] = pts[k % n];
      if (wallGap(city, x, y)) { pen = false; continue; }
      pen ? ctx.lineTo(x, y) : ctx.moveTo(x, y); pen = true;
    }
    ctx.stroke();
    ctx.fillStyle = '#5d554b';
    pts.forEach(([x, y], k) => { if (k % 6 === 0 && !wallGap(city, x, y)) { ctx.beginPath(); ctx.arc(x, y, 4.5, 0, 7); ctx.fill(); } });
    for (const g of city.wall.gates) {
      ctx.fillStyle = '#c2a77a';
      ctx.beginPath(); ctx.arc(g.x, g.y, Math.max(5, g.w * 0.7), 0, 7); ctx.fill();
      ctx.fillStyle = '#4a433b';
      const nx = -Math.sin(g.a), ny = Math.cos(g.a), off = Math.max(7, g.w * 0.9);
      ctx.fillRect(g.x + nx * off - 3.5, g.y + ny * off - 3.5, 7, 7);
      ctx.fillRect(g.x - nx * off - 3.5, g.y - ny * off - 3.5, 7, 7);
    }
  }

  if (sel) {
    ctx.strokeStyle = '#ffd54a'; ctx.lineWidth = 3 * px;
    ctx.beginPath();
    if (['round', 'ring'].includes(sel.shape)) ctx.arc(sel.cx, sel.cy, sel.w / 2 + px * 2, 0, 7); else rotRect(ctx, sel.cx, sel.cy, sel.w + px * 4, sel.h + px * 4, sel.rot);
    ctx.stroke();
  }

  // Labels and icons
  const zoom = cam.s / opts.fitS;
  if (zoom > 1.6) {
    const fs = 12 * px;
    for (const b of city.buildings) {
      if (!ICON_TYPES.has(b.type)) continue;
      // A steady-sized icon on a pale badge, so it reads at any zoom.
      const r = 9 * px;
      ctx.fillStyle = 'rgba(250,244,228,0.92)'; ctx.strokeStyle = 'rgba(60,45,30,0.7)'; ctx.lineWidth = px;
      ctx.beginPath(); ctx.arc(b.cx, b.cy, r, 0, 7); ctx.fill(); ctx.stroke();
      const sign = inked && inkIcon(iconFor(b));
      if (sign) ctx.drawImage(sign, b.cx - 8 * px, b.cy - 8 * px, 16 * px, 16 * px);
      else {
        ctx.font = `${12 * px}px sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#000';
        ctx.fillText(iconFor(b), b.cx, b.cy + px * 0.5);
      }
      if (zoom > 3.2 && ['tavern', 'inn', 'shop', 'temple', 'keep', 'guildhall', 'barracks', 'mill', 'minehead', 'manor', 'watermill', 'windmill', 'tidemill'].includes(b.type)) {
        label(ctx, b.name, b.cx, b.cy + Math.max(b.w, b.h) / 2 + fs * 0.7, fs * 0.85, {});
      }
    }
  }
  for (const e of city.exitRoads) {
    if (!e.names.length) continue;
    const P = e.street.pts, n = P.length;
    const [x, y] = e.labelAt || P[Math.max(0, n - 8)];
    const [x2, y2] = e.labelAt || P[Math.max(0, n - 12)];
    label(ctx, `to ${e.names.join(' & ')}`, x + (x2 - x) * 0.5, y + (y2 - y) * 0.5 - 10 * px, 12 * px, { serif: true, color: 'rgba(60,45,30,.95)' });
  }
  if (city.ruins) label(ctx, `Ruins of ${city.ruins.name}`, city.ruins.x, city.ruins.y, 13 * px, { serif: true, color: 'rgba(80,65,50,.95)' });
  if (zoom < 3) for (const d of city.districts) label(ctx, d.name, d.x, d.y, 14 * px, { serif: true, color: 'rgba(110,30,25,.9)', halo: 'rgba(244,236,216,.75)' });
}

const WORKS_DRAWN = new Set(['watermill', 'windmill', 'horsemill', 'tidemill', 'noria', 'cistern', 'stepwell']);
function drawShape(ctx, b, fill, K, lw) {
  const c = Math.cos(b.rot), s = Math.sin(b.rot), r = Math.min(b.w, b.h) / 2;
  ctx.lineWidth = lw;
  ctx.strokeStyle = 'rgba(40,30,20,.85)';
  ctx.fillStyle = fill;
  switch (b.shape) {
    case 'round': {
      const g = ctx.createLinearGradient(b.cx - r * 0.7, b.cy - r * 0.7, b.cx + r * 0.7, b.cy + r * 0.7);
      g.addColorStop(0, shade(fill, 0.22)); g.addColorStop(1, shade(fill, -0.28));
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(b.cx, b.cy, r, 0, 7); ctx.fill(); ctx.stroke();
      // Conical roof: lines to the peak.
      ctx.strokeStyle = 'rgba(0,0,0,.22)';
      ctx.beginPath();
      for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2 + b.rot; ctx.moveTo(b.cx, b.cy); ctx.lineTo(b.cx + Math.cos(a) * r, b.cy + Math.sin(a) * r); }
      ctx.stroke();
      return;
    }
    case 'ring': {
      // Stone circle: standing stones around a grassy ring.
      ctx.fillStyle = '#9fb77a'; ctx.beginPath(); ctx.arc(b.cx, b.cy, r, 0, 7); ctx.fill();
      ctx.fillStyle = '#8b857a';
      for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; ctx.beginPath(); ctx.arc(b.cx + Math.cos(a) * r * 0.85, b.cy + Math.sin(a) * r * 0.85, Math.max(0.8, r * 0.09), 0, 7); ctx.fill(); }
      return;
    }
    case 'dome': {
      ctx.beginPath(); rotRect(ctx, b.cx, b.cy, b.w, b.h, b.rot); ctx.fill(); ctx.stroke();
      const g = ctx.createRadialGradient(b.cx - r * 0.25, b.cy - r * 0.25, r * 0.1, b.cx, b.cy, r * 0.75);
      g.addColorStop(0, '#f3ead8'); g.addColorStop(1, K === undefined ? '#bba' : '#9fb3b8');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(b.cx, b.cy, r * 0.7, 0, 7); ctx.fill(); ctx.stroke();
      return;
    }
    case 'pagoda': case 'tower': {
      ctx.beginPath(); rotRect(ctx, b.cx, b.cy, b.w, b.h, b.rot); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = 'rgba(0,0,0,.3)';
      for (const f of [0.72, 0.46, 0.22]) {
        ctx.beginPath();
        if (b.shape === 'pagoda') rotRect(ctx, b.cx, b.cy, b.w * f, b.h * f, b.rot);
        else rotRect(ctx, b.cx, b.cy, b.w * f, b.h * f, b.rot + Math.PI / 4);
        ctx.stroke();
      }
      return;
    }
    case 'courtyard': {
      pitchedRoof(ctx, b, fill, true);
      ctx.lineWidth = lw; ctx.strokeStyle = 'rgba(40,30,20,.85)';
      ctx.beginPath(); rotRect(ctx, b.cx, b.cy, b.w, b.h, b.rot); ctx.stroke();
      ctx.fillStyle = '#d9cba8';
      ctx.beginPath(); rotRect(ctx, b.cx, b.cy, b.w * 0.45, b.h * 0.45, b.rot); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.stroke();
      return;
    }
    case 'colonnade': {
      ctx.beginPath(); rotRect(ctx, b.cx, b.cy, b.w, b.h, b.rot); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(90,80,70,.7)';
      const nx = 6, ny = 4;
      for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) {
        if (i > 0 && i < nx && j > 0 && j < ny) continue;
        const u = -b.w / 2 + (b.w * i) / nx, v = -b.h / 2 + (b.h * j) / ny;
        ctx.beginPath(); ctx.arc(b.cx + u * c - v * s, b.cy + u * s + v * c, Math.max(0.5, b.w * 0.025), 0, 7); ctx.fill();
      }
      return;
    }
    default: {
      // Long buildings get a gable roof, squarish ones a hipped roof.
      const asp = Math.max(b.w, b.h) / Math.min(b.w, b.h);
      pitchedRoof(ctx, b, fill, asp < 1.45 || (b.seed && String(b.seed).length % 3 === 0));
      ctx.lineWidth = lw; ctx.strokeStyle = 'rgba(40,30,20,.85)';
      ctx.beginPath(); rotRect(ctx, b.cx, b.cy, b.w, b.h, b.rot); ctx.stroke();
      if (b.type === 'temple' || b.type === 'keep') {
        ctx.fillStyle = b.type === 'temple' ? '#b9ad94' : '#5f5c57';
        ctx.beginPath(); rotRect(ctx, b.cx, b.cy, b.w * 0.35, b.h * 0.35, b.rot); ctx.fill();
      }
    }
  }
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

// The town's closes as two pen paths for the ink map: their edges, and a few furrows.
function closePaths(fields) {
  const edge = new Path2D(), furrows = new Path2D();
  for (const f of fields) {
    const c = Math.cos(f.rot), s = Math.sin(f.rot), a = f.w / 2, b = f.h / 2;
    const at = (u, v) => [f.cx + u * c - v * s, f.cy + u * s + v * c];
    const p = [at(-a, -b), at(a, -b), at(a, b), at(-a, b)];
    edge.moveTo(p[0][0], p[0][1]);
    for (let k = 1; k < 4; k++) edge.lineTo(p[k][0], p[k][1]);
    edge.closePath();
    if (f.c >= 4) continue;
    const n = Math.max(1, Math.min(5, Math.round(f.h / 8)));
    for (let k = 1; k <= n; k++) {
      const v = -b + (2 * b * k) / (n + 1), p0 = at(-a * 0.9, v), p1 = at(a * 0.9, v);
      furrows.moveTo(p0[0], p0[1]); furrows.lineTo(p1[0], p1[1]);
    }
  }
  return { edge, furrows };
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
    // The town's own closes, drawn as the fields of the country are: cleared paper with
    // a pen line round it and, close up, the furrows.
    const F = city._closes || (city._closes = closePaths(city.fields));
    ctx.fillStyle = paper(); ctx.fill(F.edge);
    ctx.strokeStyle = ink(0.5); ctx.lineWidth = 0.7 / pxPerMetre; ctx.stroke(F.edge);
    if (pxPerMetre > 0.12) { ctx.strokeStyle = ink(0.26); ctx.lineWidth = 0.55 / pxPerMetre; ctx.stroke(F.furrows); }
  } else {
    for (const f of city.fields) {
      ctx.fillStyle = FIELD_COLORS[f.c];
      ctx.globalAlpha = 0.6;
      ctx.beginPath(); rotRect(ctx, f.cx, f.cy, f.w, f.h, f.rot); ctx.fill();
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
    // In ink, from this far off, a town is its buildings as solid blocks: the streets
    // are the paper left between them.
    ctx.fillStyle = ink(0.8);
    ctx.beginPath();
    for (const b of city.buildings) {
      if (b.shape === 'round' || b.shape === 'ring') { ctx.moveTo(b.cx + b.w / 2, b.cy); ctx.arc(b.cx, b.cy, b.w / 2, 0, 7); } else rotRect(ctx, b.cx, b.cy, b.w, b.h, b.rot);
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
  if (pxPerMetre > 0.2) { ctx.fillStyle = 'rgba(35,28,18,.25)'; for (const b of city.buildings) buildingShadow(ctx, b, 1.4); }
  for (const b of city.buildings) {
    const K = CULTURES[b.culture] || CULTURES.hearth;
    drawShape(ctx, b, HOMES.has(b.type) ? roofOf(K, b) : TYPES[b.type].color, K, lw);
    if (WORKS_DRAWN.has(b.type) && pxPerMetre > 0.25) drawWorks(ctx, b, 1 / pxPerMetre);
  }
  }
  drawWaterfront(ctx, city, 1 / pxPerMetre, pxPerMetre > 0.3);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  if (pxPerMetre > 0.15) drawTrees(ctx, city.trees, 1 / pxPerMetre);
  if (city.wall) {
    const pts = city.wall.pts, n = pts.length;
    ctx.strokeStyle = '#5d554b'; ctx.lineWidth = Math.max(3, 1.5 / pxPerMetre);
    ctx.beginPath();
    let pen = false;
    for (let k = 0; k <= n; k++) {
      const [x, y] = pts[k % n];
      if (wallGap(city, x, y)) { pen = false; continue; }
      pen ? ctx.lineTo(x, y) : ctx.moveTo(x, y); pen = true;
    }
    ctx.stroke();
  }
}
