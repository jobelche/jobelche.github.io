// Drawing town walls. Each material in data/walls.json names one of the ways of drawing
// below ("draw") and gives its colours, the spacing of its teeth, buttresses or posts,
// the size of its towers, and how dark it is set down on the ink map:
//   curtain     a masonry wall with battlements: a band with teeth along both edges
//   buttressed  a thick mud wall with square buttresses at intervals
//   rampart     a broad earth bank: hachures down both slopes, a walk along the top with
//               a timber breastwork on its outer edge
//   palisade    a row of posts on a low bank, with a ditch outside
// Towers and gatehouses follow the fashion of the builders (the style pack's "tower" and
// "gate"), unless the material allows only one kind (a palisade has timber platforms).
//
// On the ink map a wall is the heaviest thing in a town: stone is set down dark, brick a
// little lighter, mud brick pale with its buttresses, earth as hachures, timber as a row
// of dots, so that what a wall is made of can be read from the drawing; and each is laid
// in the colour of its stuff (grey stone, red brick, sandy mud brick, brown timber).
import { WALLS } from '../gen/styles.js';
import { theme, hued, KEEP } from './ink.js';

const path = (ctx, pts) => { ctx.beginPath(); pts.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); };
const rect = (ctx, cx, cy, w, h, a) => {
  const c = Math.cos(a), s = Math.sin(a);
  ctx.beginPath();
  [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].forEach(([u, v], k) => { const x = cx + u * c - v * s, y = cy + u * s + v * c; k ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
  ctx.closePath();
};
// A line pushed sideways, away from the town (d > 0) or into it.
function offset(pts, cx, cy, d) {
  return pts.map(([x, y], k) => {
    const [ax, ay] = pts[Math.max(0, k - 1)], [bx, by] = pts[Math.min(pts.length - 1, k + 1)];
    let nx = by - ay, ny = -(bx - ax);
    const L = Math.hypot(nx, ny) || 1;
    nx /= L; ny /= L;
    if (nx * (x - cx) + ny * (y - cy) < 0) { nx = -nx; ny = -ny; }
    return [x + nx * d, y + ny * d];
  });
}
// The colour of a wall's walk or of a tower's top: the material's own, or on the ink map
// as much ink as the material takes, with the material's colour in it.
const laid = (M, part) => (theme.ink ? hued(M.ink ? M.ink[part] : 0.3, M.colors[part], KEEP.walls) : M.colors[part]);
// Solid timber and stone standing in the open (posts, piers, floats): the edge colour, or
// nearly full ink of that colour.
const solid = (M) => (theme.ink ? hued(0.88, M.colors.edge, KEEP.walls) : M.colors.edge);
const fillIn = (ctx, M, part) => { ctx.fillStyle = laid(M, part); ctx.fill(); };
const strokeIn = (ctx, M, part, w, pts) => { ctx.lineWidth = w; ctx.strokeStyle = laid(M, part); path(ctx, pts); ctx.stroke(); };

function band(ctx, M, T, pts, px, wall) {
  const C = M.colors, lw = Math.max(0.35, 0.7 * px);
  ctx.lineCap = 'butt'; ctx.lineJoin = 'miter'; ctx.setLineDash([]);
  if (M.draw === 'palisade') {
    ctx.strokeStyle = 'rgba(150,125,85,.4)'; ctx.lineWidth = 5.5; ctx.lineJoin = 'round'; path(ctx, pts); ctx.stroke(); // the bank
    ctx.strokeStyle = C.edge; ctx.lineWidth = Math.max(0.5, lw); path(ctx, pts); ctx.stroke();
    ctx.lineCap = 'round'; ctx.lineWidth = T + 0.2; ctx.setLineDash(M.dash); path(ctx, pts); ctx.stroke(); // the posts
    ctx.setLineDash([]); ctx.lineCap = 'butt';
    return;
  }
  ctx.strokeStyle = C.edge;
  if (M.draw === 'rampart') {
    // Hachures down both slopes, close-set and fine; the walk between them; and along
    // the walk's outer edge a breastwork of stakes.
    const walk = Math.max(2.2, T * 0.3);
    ctx.lineJoin = 'round';
    ctx.lineWidth = T; ctx.setLineDash(M.dash); path(ctx, pts); ctx.stroke(); ctx.setLineDash([]);
    ctx.lineWidth = walk + Math.max(0.5, 1.2 * px); path(ctx, pts); ctx.stroke();
    strokeIn(ctx, M, 'top', walk, pts);
    if (wall && T > 5 * px) {
      ctx.strokeStyle = C.edge; ctx.lineCap = 'round'; ctx.lineWidth = Math.max(0.7, 1.3 * px); ctx.setLineDash([0.01, 1.5]);
      path(ctx, offset(pts, wall.cx, wall.cy, walk / 2)); ctx.stroke();
      ctx.setLineDash([]); ctx.lineCap = 'butt';
    }
    return;
  }
  // Teeth (a curtain wall) or buttresses (a mud wall) standing out on either side.
  ctx.lineWidth = T + (M.draw === 'buttressed' ? 3.2 : 1.5); ctx.setLineDash(M.dash); path(ctx, pts); ctx.stroke(); ctx.setLineDash([]);
  ctx.lineWidth = T; path(ctx, pts); ctx.stroke();
  strokeIn(ctx, M, 'top', Math.max(0.6, T - Math.max(1.2, 1.8 * px)), pts);
}

function tower(ctx, M, kind, t, r, px) {
  const C = M.colors, ox = Math.cos(t.a), oy = Math.sin(t.a);
  ctx.strokeStyle = C.edge; ctx.lineWidth = Math.max(0.45, 1.1 * px); ctx.setLineDash([]); ctx.lineJoin = 'miter';
  if (kind === 'platform') {
    // A timber fighting platform: a square of planks with its cross-braces.
    rect(ctx, t.x, t.y, r * 1.6, r * 1.6, t.t); fillIn(ctx, M, 'tower'); ctx.stroke();
    const c = Math.cos(t.t), s = Math.sin(t.t), h = r * 0.8;
    ctx.beginPath();
    for (const [u, v] of [[-1, -1], [1, -1]]) { ctx.moveTo(t.x + (u * c - v * s) * h, t.y + (u * s + v * c) * h); ctx.lineTo(t.x - (u * c - v * s) * h, t.y - (u * s + v * c) * h); }
    ctx.stroke();
    return;
  }
  // The fighting platform on top, inside the parapet.
  const lwIn = Math.max(0.3, 0.7 * px);
  if (kind === 'square' || kind === 'bastion') {
    // (A bastion stands forward of the wall's face and is broader than it is deep.)
    const k = kind === 'bastion' ? 0.6 : 0, w = kind === 'bastion' ? r * 2.6 : r * 2, x = t.x + ox * r * k, y = t.y + oy * r * k;
    rect(ctx, x, y, w, r * 2, t.t); fillIn(ctx, M, 'tower'); ctx.stroke();
    ctx.lineWidth = lwIn; rect(ctx, x, y, w - r * 0.8, r * 1.2, t.t); ctx.stroke();
    return;
  }
  // Round, or half-round standing out from the wall's face.
  const k = kind === 'half' ? 0.5 : 0, x = t.x + ox * r * k, y = t.y + oy * r * k;
  ctx.beginPath(); ctx.arc(x, y, r, 0, 7); fillIn(ctx, M, 'tower'); ctx.stroke();
  ctx.lineWidth = lwIn; ctx.beginPath(); ctx.arc(x, y, r * 0.58, 0, 7); ctx.stroke();
}

function gatehouse(ctx, M, wall, g, T, r, px) {
  const C = M.colors, lw = Math.max(0.45, 1.1 * px);
  let nx = -g.ty, ny = g.tx; // out of the town
  if (nx * (g.x - wall.cx) + ny * (g.y - wall.cy) < 0) { nx = -nx; ny = -ny; }
  // The way through. (From the air the road itself is seen running through the gap, or
  // is hidden under the roof of the gate tower: nothing is laid over it.)
  const road = (len, wid) => { if (theme.aerial) return; ctx.fillStyle = '#c2a77a'; rect(ctx, g.x, g.y, wid, len, g.ta); ctx.fill(); };
  ctx.strokeStyle = C.edge; ctx.lineWidth = lw; ctx.setLineDash([]); ctx.lineJoin = 'miter';
  const side = (k, f) => f(g.x + g.tx * k, g.y + g.ty * k);
  const kind = wall.gate;
  if (kind === 'timber') {
    // A gap in the palisade or the bank, a post each side, and a walk carried over it.
    road(T + 3, g.w + 0.6);
    if (M.draw === 'rampart') {
      // (The bank's cut ends, faced with timber.)
      ctx.lineWidth = Math.max(0.6, 1.4 * px);
      for (const k of [-1, 1]) side(k * (g.w / 2 + 0.5), (x, y) => { ctx.beginPath(); ctx.moveTo(x - nx * (T / 2), y - ny * (T / 2)); ctx.lineTo(x + nx * (T / 2), y + ny * (T / 2)); ctx.stroke(); });
      ctx.lineWidth = lw;
    }
    rect(ctx, g.x, g.y, g.w + 4.4, 3.2, g.ta); fillIn(ctx, M, 'tower'); ctx.stroke(); // the walk over the gate
    ctx.fillStyle = solid(M);
    for (const k of [-1, 1]) side(k * (g.w / 2 + 1.3), (x, y) => { rect(ctx, x, y, 1.9, 4.6, g.ta); ctx.fill(); });
    return;
  }
  if (kind === 'tower' || kind === 'barbican') {
    if (kind === 'barbican') {
      // An outer court before the gate, entered from the side, so no ram has a straight run.
      const d = 13, wd = g.w + 15, cxo = g.x + nx * (T / 2 + d / 2), cyo = g.y + ny * (T / 2 + d / 2);
      const P = (u, v) => [cxo + g.tx * u + nx * v, cyo + g.ty * u + ny * v];
      band(ctx, M, Math.min(T, 3.2), [P(-wd / 2, -d / 2), P(-wd / 2, d / 2), P(wd / 2, d / 2), P(wd / 2, d / 2 - d * 0.55)], px);
      ctx.strokeStyle = C.edge; ctx.lineWidth = lw;
    }
    // One great tower with the road through it.
    rect(ctx, g.x, g.y, g.w + r * 2.4, T + 5, g.ta); fillIn(ctx, M, 'tower'); ctx.stroke();
    road(T + 5.4, g.w * 0.8);
    return;
  }
  road(T + 3, g.w + 0.6);
  if (kind === 'pylon') {
    // Two great sloping masses of brick, one each side of the way in.
    for (const k of [-1, 1]) side(k * (g.w / 2 + r * 1.2), (x, y) => {
      ctx.lineWidth = lw; rect(ctx, x, y, r * 2.4, T + 3.4, g.ta); fillIn(ctx, M, 'tower'); ctx.stroke();
      ctx.lineWidth = Math.max(0.3, 0.7 * px); rect(ctx, x, y, r * 1.7, T + 1, g.ta); ctx.stroke();
    });
    return;
  }
  for (const k of [-1, 1]) side(k * (g.w / 2 + r * 0.9), (x, y) => tower(ctx, M, wall.tower === 'bastion' ? 'square' : wall.tower, { x, y, a: Math.atan2(ny, nx), t: g.ta }, r, px));
  ctx.strokeStyle = C.edge; ctx.lineWidth = lw * 1.4;
  ctx.beginPath(); ctx.moveTo(g.x - g.tx * g.w / 2 + nx * T / 2, g.y - g.ty * g.w / 2 + ny * T / 2); ctx.lineTo(g.x + g.tx * g.w / 2 + nx * T / 2, g.y + g.ty * g.w / 2 + ny * T / 2); ctx.stroke(); // the doors
}

// Where the wall meets a river.
function crossing(ctx, M, w, T, px) {
  const C = M.colors, L = w.w || 1, ux = (w.bx - w.ax) / L, uy = (w.by - w.ay) / L;
  const line = [[w.ax, w.ay], [w.bx, w.by]];
  ctx.setLineDash([]); ctx.lineCap = 'butt'; ctx.lineJoin = 'miter';
  if (w.kind === 'arches') {
    // The wall carried over on arches. Its piers stand in the stream, pointed up and
    // down it to part the water; in each arch hangs a grating.
    const n = Math.max(2, Math.round(L / 7.5)), span = L / n, half = T / 2 + 2.2;
    ctx.strokeStyle = C.edge; ctx.lineWidth = Math.max(0.4, 0.8 * px); ctx.setLineDash([0.5, 0.7]); path(ctx, line); ctx.stroke(); ctx.setLineDash([]); // the gratings
    ctx.fillStyle = solid(M);
    for (let k = 1; k < n; k++) {
      const x = w.ax + ux * span * k, y = w.ay + uy * span * k;
      ctx.beginPath();
      [[-1, -half * 0.55], [0, -half], [1, -half * 0.55], [1, half * 0.55], [0, half], [-1, half * 0.55]].forEach(([u, v], j) => { const X = x + ux * u - uy * v, Y = y + uy * u + ux * v; j ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); });
      ctx.closePath(); ctx.fill();
    }
    const Tw = Math.max(1.6, T * 0.8);
    ctx.strokeStyle = C.edge; ctx.lineWidth = Tw; path(ctx, line); ctx.stroke();
    strokeIn(ctx, M, 'top', Math.max(0.5, Tw - Math.max(1.1, 1.8 * px)), line);
    return;
  }
  if (w.kind === 'piles') {
    // Stakes driven across the stream, with a gap for boats closed by a floating log.
    const a = 0.39, b = 0.61, at = (f) => [w.ax + ux * L * f, w.ay + uy * L * f];
    ctx.strokeStyle = C.edge; ctx.lineCap = 'round'; ctx.lineWidth = Math.max(1.2, T * 0.8); ctx.setLineDash([0.01, 2.4]);
    path(ctx, [at(0), at(a)]); ctx.stroke(); path(ctx, [at(b), at(1)]); ctx.stroke();
    ctx.setLineDash([]); ctx.lineCap = 'butt'; ctx.lineWidth = Math.max(0.5, 1 * px); path(ctx, [at(a), at(b)]); ctx.stroke();
    return;
  }
  // A chain from bank to bank, sagging with the stream, buoyed on floats.
  const sag = L * 0.07, mx = (w.ax + w.bx) / 2 - uy * sag, my = (w.ay + w.by) / 2 + ux * sag;
  ctx.strokeStyle = C.edge; ctx.lineWidth = Math.max(0.6, 1.1 * px); ctx.setLineDash([1.9, 1.3]);
  ctx.beginPath(); ctx.moveTo(w.ax, w.ay); ctx.quadraticCurveTo(mx, my, w.bx, w.by); ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = solid(M);
  for (let k = 1, n = Math.max(2, Math.round(L / 14)); k < n; k++) {
    const f = k / n, x = (1 - f) * (1 - f) * w.ax + 2 * f * (1 - f) * mx + f * f * w.bx, y = (1 - f) * (1 - f) * w.ay + 2 * f * (1 - f) * my + f * f * w.by;
    ctx.beginPath(); ctx.arc(x, y, 1.1, 0, 7); ctx.fill();
  }
}

// far: seen from the country, where a wall is a line and its towers are dots.
export function drawWall(ctx, wall, px, far) {
  if (!wall || !wall.runs) return;
  const M = WALLS[wall.material] || Object.values(WALLS)[0], T = wall.T || M.thickness, r = M.towerSize || Math.max(3.6, T * 1.25), C = M.colors;
  ctx.save();
  // From far enough off that the wall would be a hair's breadth, it is drawn as a firm
  // line whatever it is made of, its towers as dots and its gates as gaps.
  if (far || Math.min(T, 4) < 3.4 * px) {
    ctx.strokeStyle = theme.ink ? solid(M) : C.edge; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.lineWidth = Math.max(Math.min(T, 3.4) * 0.9, 1.9 * px);
    if (M.draw === 'palisade') ctx.setLineDash([0.01, Math.max(2.4, 2.6 * px)]);
    if (M.draw === 'rampart') { ctx.lineCap = 'butt'; ctx.setLineDash([Math.max(0.5, 0.9 * px), Math.max(0.6, 1.1 * px)]); ctx.lineWidth = Math.max(Math.min(T, 5), 2.6 * px); }
    for (const run of [...wall.runs, ...wall.spurs]) { path(ctx, run); ctx.stroke(); }
    ctx.setLineDash([]); ctx.lineCap = 'round';
    for (const w of wall.water) {
      ctx.lineWidth = Math.max(1, 1 * px);
      if (w.kind !== 'arches') ctx.setLineDash([2 * px, 2 * px]);
      path(ctx, [[w.ax, w.ay], [w.bx, w.by]]); ctx.stroke(); ctx.setLineDash([]);
    }
    if (px < 6) { ctx.fillStyle = solid(M); for (const t of wall.towers) { ctx.beginPath(); ctx.arc(t.x, t.y, Math.max(r * 0.8, 2.1 * px), 0, 7); ctx.fill(); } }
    ctx.fillStyle = '#c2a77a';
    for (const g of wall.gates) { ctx.beginPath(); ctx.arc(g.x, g.y, Math.max(g.w * 0.6, 2 * px), 0, 7); ctx.fill(); }
    ctx.restore();
    return;
  }
  if (M.draw === 'palisade' || M.draw === 'rampart') {
    // The ditch the bank was dug from.
    ctx.strokeStyle = 'rgba(70,55,35,.55)'; ctx.lineWidth = Math.max(0.5, 0.9 * px); ctx.setLineDash([2.6, 1.6]);
    for (const run of wall.runs) { path(ctx, offset(run, wall.cx, wall.cy, T / 2 + (M.draw === 'rampart' ? 2.2 : 5.6))); ctx.stroke(); }
    ctx.setLineDash([]);
  }
  for (const w of wall.water) crossing(ctx, M, w, T, px);
  for (const run of [...wall.runs, ...wall.spurs]) band(ctx, M, T, run, px, wall);
  for (const t of wall.towers) tower(ctx, M, wall.tower, t, t.kind === 'bank' || t.kind === 'end' ? r * 1.2 : r, px);
  for (const g of wall.gates) gatehouse(ctx, M, wall, g, T, r, px);
  ctx.restore();
}
