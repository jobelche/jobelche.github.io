// What a people's customs leave in its streets (data/hearts.json, "drawn"): lamps on posts
// where they live by night and white stones along their roads, a painted line on every sill
// where there are no doors, a hive at the wall, a scaffold on a house nobody means to finish,
// the scorched ring in the square where the books are burned. Which of them a town has, goes
// by its people's 'marks' (gen/kin.js); where they stand is worked out once for the town, from
// its streets and houses as they are, so nothing about the town is moved by it.
import { TABLES } from '../gen/tables.js';
import { CULTURES } from '../gen/culture.js';
import { makeRng } from '../gen/rng.js';
import { asIs } from './aerial.js';

const D = TABLES.hearts.drawn, made = new WeakMap();
// Points along a line, so many metres apart, each a little to one side of it.
function along(pts, every, side, out) {
  let left = every / 2;
  for (let k = 1; k < pts.length; k++) {
    const [ax, ay] = pts[k - 1], [bx, by] = pts[k], L = Math.hypot(bx - ax, by - ay) || 1, nx = -(by - ay) / L, ny = (bx - ax) / L;
    for (; left < L; left += every) out((ax + ((bx - ax) * left) / L) + nx * side, (ay + ((by - ay) * left) / L) + ny * side);
    left -= L;
  }
}
export function marksOf(city) {
  let M = made.get(city);
  if (M) return M;
  M = []; made.set(city, M);
  const s = city.settlement, C = s && CULTURES[s.culture], kinds = (C && C.marks) || [], rng = makeRng(`${(s && s.seed) || 0}:marks`);
  if (!kinds.length) return M;
  const homes = city.buildings.filter((b) => D.homes.includes(b.type));
  // (A corner of a house, and the middle of its longer side that is nearer a street.)
  const at = (b, u, v) => { const c = Math.cos(b.rot || 0), t = Math.sin(b.rot || 0), x = (u * b.w) / 2, y = (v * b.h) / 2; return [b.cx + x * c - y * t, b.cy + x * t + y * c]; };
  const near = (p) => { let m = Infinity; for (const st of city.streets) for (let k = 0; k < st.pts.length; k += 2) m = Math.min(m, (st.pts[k][0] - p[0]) ** 2 + (st.pts[k][1] - p[1]) ** 2); return m; };
  const frontOf = (b) => { const long = b.w >= b.h, a = long ? [0, 1] : [1, 0], z = [-a[0], -a[1]]; return near(at(b, ...a)) <= near(at(b, ...z)) ? { p: at(b, ...a), along: long ? 0 : Math.PI / 2 } : { p: at(b, ...z), along: long ? 0 : Math.PI / 2 }; };
  for (const kind of kinds) {
    const K = D[kind];
    if (!K) continue;
    if (kind === 'lamps') { let side = 1; for (const st of city.streets) along(st.pts, K.every, 0, (x, y) => { side = -side; const o = (st.w || 4) / 2 + K.off; M.push([kind, x, y + side * o * 0.7]); }); }
    else if (kind === 'whitestones') { for (const st of city.streets.filter((q) => q.road)) for (const side of [1, -1]) along(st.pts, K.every, side * ((st.w || 5) / 2 + K.off), (x, y) => M.push([kind, x, y])); }
    else if (kind === 'sills') { for (const b of homes) { const f = frontOf(b); M.push([kind, f.p[0], f.p[1], (b.rot || 0) + f.along, rng.weighted(K.colors)]); } }
    else if (kind === 'hives') { for (const b of homes) if (rng.chance(K.share)) { const p = at(b, rng.chance(0.5) ? 1 : -1, rng.range(-0.6, 0.6)); M.push([kind, p[0], p[1]]); } }
    else if (kind === 'scaffolds') { for (const b of city.buildings) if (rng.chance(D.homes.includes(b.type) ? K.share : K.great)) { const u = rng.chance(0.5) ? 1 : -1, v = rng.chance(0.5) ? 1 : -1, p = at(b, u, v); M.push([kind, p[0], p[1], b.rot || 0, Math.min(b.w, b.h) * K.size]); } }
    else if (kind === 'ash') { const p = city.plazas.filter((q) => q.kind !== 'tank').sort((a, b) => b.r - a.r)[0]; if (p) M.push([kind, p.x, p.y, 0, p.r * K.size]); }
  }
  return M;
}
export function drawMarks(ctx, city, px, box) {
  const M = marksOf(city);
  if (!M.length) return;
  ctx.save();
  for (const [kind, x, y, rot, more] of M) {
    const K = D[kind];
    if (px > K.upTo || x < box.x0 - 20 || x > box.x1 + 20 || y < box.y0 - 20 || y > box.y1 + 20) continue;
    if (kind === 'lamps') {
      ctx.fillStyle = asIs(K.glow); ctx.beginPath(); ctx.arc(x, y, K.halo, 0, 7); ctx.fill();
      ctx.fillStyle = asIs(K.post); ctx.beginPath(); ctx.arc(x, y, Math.max(K.r, px * 0.9), 0, 7); ctx.fill();
      ctx.fillStyle = asIs(K.flame); ctx.beginPath(); ctx.arc(x, y, Math.max(K.r, px * 0.9) * 0.6, 0, 7); ctx.fill();
    } else if (kind === 'whitestones' || kind === 'hives') {
      if (K.edge) { ctx.fillStyle = asIs(K.edge); ctx.beginPath(); ctx.arc(x, y, K.r * 1.35, 0, 7); ctx.fill(); }
      ctx.fillStyle = asIs(K.fill); ctx.beginPath(); ctx.arc(x, y, Math.max(K.r, px * 0.6), 0, 7); ctx.fill();
    } else if (kind === 'sills') {
      const c = Math.cos(rot) * K.long, t = Math.sin(rot) * K.long;
      ctx.strokeStyle = asIs(more); ctx.lineWidth = Math.max(K.wide, px * 0.9); ctx.beginPath(); ctx.moveTo(x - c, y - t); ctx.lineTo(x + c, y + t); ctx.stroke();
    } else if (kind === 'scaffolds') {
      ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.strokeStyle = asIs(K.pole); ctx.lineWidth = Math.max(K.wide, px * 0.7);
      ctx.beginPath(); for (let k = -1; k <= 1; k++) { ctx.moveTo(-more, k * more * 0.6); ctx.lineTo(more, k * more * 0.6); ctx.moveTo(k * more * 0.6, -more); ctx.lineTo(k * more * 0.6, more); } ctx.stroke(); ctx.restore();
    } else if (kind === 'ash') {
      const g = ctx.createRadialGradient(x, y, 0, x, y, more); g.addColorStop(0, K.fill); g.addColorStop(0.65, K.fill); g.addColorStop(1, K.fade);
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, more, 0, 7); ctx.fill();
    }
  }
  ctx.restore();
}
