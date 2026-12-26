// What a building's floor holds besides its rooms: the doors between them, and the
// furniture that stands in them (data/furniture.json). Both are settled here, before
// anything is drawn, because each has to keep out of the other's way: a table is never set
// where a door swings, and every room can be walked into.
//
// Lengths are metres and the middle of the building is (0, 0), as in places/building.js.
// A piece is { a, x, y, w, d, t }: which piece it is, its middle, its width and depth, and
// how far it is turned, its back being toward (sin t, -cos t).
import { makeRng } from '../gen/rng.js';
import { TABLES } from '../gen/tables.js';

const PLAN = TABLES.plans, FURN = TABLES.furniture, TAU = Math.PI * 2;
// The first row of a list one of whose words is found in what the walls are built of.
export const byWalls = (rows, material, other) => rows.find((k) => k.of.some((w) => material.includes(w))) || other;
export const materialOf = (detail) => String((detail.built && detail.built.walls) || '').toLowerCase();
export const wallKind = (detail) => byWalls(PLAN.walls.kinds, materialOf(detail), PLAN.walls.other);
export const isRound = (floor) => floor.shape === 'round' || floor.shape === 'ring';
export const sizeOf = (b) => ({ W: Math.round(b.w * 2) / 2, H: Math.round(b.h * 2) / 2 });
export const areaOf = (r) => (r.kind === 'sector' ? ((r.a1 - r.a0) / 2) * (r.r1 ** 2 - r.r0 ** 2) : r.w * r.h);
const whole = (r) => r.a1 - r.a0 >= TAU - 1e-6;

// ---- Doors --------------------------------------------------------------------------
// Two rooms share a wall where their sides lie together for longer than a door is wide,
// and a door goes in the middle of what they share. Not in every such wall: enough that
// every room can be reached (the rooms joined by the longest walls first, the first room,
// the one off the street, sooner than the rest), and here and there one more.
// A door is { x, y, ux, uy, vx, vy, w, room }: its hinge, the way along the wall to the
// other jamb, the way its leaf opens, its width, and the room the leaf opens into.
export function doorsOf(b, detail, idx) {
  const floor = detail.floors[idx];
  if (floor._doors) return floor._doors;
  const D = PLAN.doors, rooms = floor.rooms, { W, H } = sizeOf(b), rng = makeRng(`${b.seed}:doors:${idx}`), out = [];
  const group = rooms.map((r, k) => k), root = (k) => { while (group[k] !== k) k = group[k]; return k; };
  const join = (i, j) => { const a = root(i), c = root(j); if (a === c) return false; group[c] = a; return true; };
  if (isRound(floor)) {
    // In a round house each room opens on the middle one; a wedge too thin for a door
    // there has one in the wall between it and the next.
    const mid = rooms.findIndex((r) => r.kind === 'sector' && !(r.r0 > 0));
    rooms.forEach((r, k) => {
      if (r.kind !== 'sector' || !(r.r0 > 0) || (r.a1 - r.a0) * r.r0 < D.width * 1.3) return;
      const am = (r.a0 + r.a1) / 2 - D.width / 2 / r.r0;
      out.push({ x: Math.cos(am) * r.r0, y: Math.sin(am) * r.r0, ux: -Math.sin(am), uy: Math.cos(am), vx: Math.cos(am), vy: Math.sin(am), w: D.width, room: r });
      join(k, mid);
    });
    const ring = rooms.map((r, k) => k).filter((k) => rooms[k].kind === 'sector' && rooms[k].r0 > 0);
    ring.forEach((k, n) => {
      const next = ring[(n + 1) % ring.length], r = rooms[k];
      if (next === k || r.r1 - r.r0 < D.width * 1.4 || !join(k, next)) return;
      const c = Math.cos(r.a1), s = Math.sin(r.a1), at = (r.r0 + r.r1) / 2 - D.width / 2, q = areaOf(rooms[next]) > areaOf(r) ? 1 : -1;
      out.push({ x: c * at, y: s * at, ux: c, uy: s, vx: -s * q, vy: c * q, w: D.width, room: q > 0 ? rooms[next] : r });
    });
  } else {
    const walls = [], eps = 0.02;
    for (let i = 0; i < rooms.length; i++) for (let j = 0; j < rooms.length; j++) {
      const r = rooms[i], q = rooms[j];
      if (i === j || r.kind === 'sector' || q.kind === 'sector') continue;
      const side = Math.abs(r.x + r.w - q.x) < eps, foot = Math.abs(r.y + r.h - q.y) < eps;
      if (!side && !foot) continue;
      const lo = side ? Math.max(r.y, q.y) : Math.max(r.x, q.x), hi = side ? Math.min(r.y + r.h, q.y + q.h) : Math.min(r.x + r.w, q.x + q.w);
      if (hi - lo < D.width + 0.24) continue;
      const first = i === 0 || j === 0, open = r.court || q.court;
      walls.push({ i, j, side, at: side ? r.x + r.w : r.y + r.h, mid: (lo + hi) / 2, len: hi - lo, rank: Math.min(hi - lo, 4) * (first ? 2 : 1) * (open ? 1.6 : 1) * rng.range(0.85, 1.15) });
    }
    walls.sort((a, c) => c.rank - a.rank);
    for (const w of walls) {
      if (!join(w.i, w.j) && !(w.len > D.more.from && rng.chance(D.more.odds))) continue;
      const r = rooms[w.i], q = rooms[w.j];
      // (The leaf opens into the larger room, and out of a court into the house.)
      const into = r.court ? 1 : q.court ? -1 : areaOf(q) > areaOf(r) ? 1 : -1, room = into > 0 ? q : r, from = w.mid - D.width / 2;
      out.push(w.side ? { x: w.at, y: from, ux: 0, uy: 1, vx: into, vy: 0, w: D.width, room } : { x: from, y: w.at, ux: 1, uy: 0, vx: 0, vy: into, w: D.width, room });
    }
  }
  // The street door, on the ground floor: in the front wall, as near the middle of it as
  // it can stand and still open into one room, the first room if that lies along the front.
  if (idx === 0) {
    const w = D.front, half = w / 2 + 0.12;
    if (isRound(floor)) out.push({ x: -w / 2, y: Math.min(W, H) / 2, ux: 1, uy: 0, vx: 0, vy: -1, w, room: rooms.find((r) => r.kind === 'sector' && r.r0 > 0) || rooms[0], street: true });
    else {
      const T = wallKind(detail).thick / 2;
      const front = rooms.filter((r) => r.kind !== 'sector' && Math.abs(r.y + r.h - H / 2) < 0.02).map((r) => {
        const lo = r.x + half + (Math.abs(r.x + W / 2) < 0.02 ? T : 0), hi = r.x + r.w - half - (Math.abs(r.x + r.w - W / 2) < 0.02 ? T : 0);
        return { r, x: lo > hi ? r.x + r.w / 2 : Math.max(lo, Math.min(hi, 0)), off: (lo > hi ? 100 : 0) + (r === rooms[0] ? 0 : 50) + (/^(Stairs|Steps)/.test(r.label) ? 40 : 0) };
      }).sort((a, c) => a.off + Math.abs(a.x) - c.off - Math.abs(c.x))[0];
      const x = front ? front.x : 0;
      out.push({ x: x - w / 2, y: H / 2, ux: 1, uy: 0, vx: 0, vy: -1, w, room: front ? front.r : rooms[0], street: true });
    }
  }
  Object.defineProperty(floor, '_doors', { value: out, enumerable: false });
  return out;
}

// ---- Furniture ----------------------------------------------------------------------
// A turned box is kept as its middle, its two half-widths and the cosine and sine of its turn.
const box = (x, y, w, d, t) => ({ x, y, hw: w / 2, hd: d / 2, c: Math.cos(t), s: Math.sin(t) });
const at = (o, u, v) => [o.x + u * o.c - v * o.s, o.y + u * o.s + v * o.c];
function apart(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  if (Math.hypot(dx, dy) > Math.hypot(a.hw, a.hd) + Math.hypot(b.hw, b.hd)) return true;
  const c = Math.abs(a.c * b.c + a.s * b.s), s = Math.abs(a.c * b.s - a.s * b.c), e = 1e-6;
  return Math.abs(dx * a.c + dy * a.s) > a.hw + b.hw * c + b.hd * s - e || Math.abs(-dx * a.s + dy * a.c) > a.hd + b.hw * s + b.hd * c - e
    || Math.abs(dx * b.c + dy * b.s) > b.hw + a.hw * c + a.hd * s - e || Math.abs(-dx * b.s + dy * b.c) > b.hd + a.hw * s + a.hd * c - e;
}
// The room inside its walls: whether a point is in it, and the box and walls it has.
function spaceOf(r, W, H, thick) {
  const inner = PLAN.walls.inner / 2 + 0.02, outer = thick / 2 + 0.02;
  if (r.kind === 'sector') {
    const r1 = r.r1 - outer, r0 = r.r0 > 0 ? r.r0 + inner : 0, full = whole(r);
    const has = (x, y, m = 0) => {
      const d = Math.hypot(x, y);
      if (d > r1 - m + 1e-6 || (r0 && d < r0 + m - 1e-6)) return false;
      if (full) return true;
      let a = Math.atan2(y, x); while (a < r.a0) a += TAU; while (a >= r.a0 + TAU) a -= TAU;
      if (a > r.a1) return false;
      const off = (e) => (Math.abs(a - e) < Math.PI / 2 ? d * Math.sin(Math.abs(a - e)) : d);
      return off(r.a0) >= inner + m && off(r.a1) >= inner + m;
    };
    return { r, r0, r1, full, has, round: true };
  }
  const eps = 0.02, on = (a, e) => (Math.abs(a - e) < eps ? outer : inner);
  const x0 = r.x + on(r.x, -W / 2), y0 = r.y + on(r.y, -H / 2), x1 = r.x + r.w - on(r.x + r.w, W / 2), y1 = r.y + r.h - on(r.y + r.h, H / 2);
  return { r, x0, y0, x1, y1, has: (x, y, m = 0) => x >= x0 + m - 1e-6 && x <= x1 - m + 1e-6 && y >= y0 + m - 1e-6 && y <= y1 - m + 1e-6,
    out: [Math.abs(r.y + H / 2) < eps, Math.abs(r.x + r.w - W / 2) < eps, Math.abs(r.y + r.h - H / 2) < eps, Math.abs(r.x + W / 2) < eps] };
}
const inside = (S, o, m = 0) => {
  for (const [u, v] of [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]]) { const p = at(o, u * o.hw, v * o.hd); if (!S.has(p[0], p[1], m)) return false; }
  return true;
};

// Whether a room can be walked: from every door of it to every other, and to the most of
// its floor, over points a foot or less apart. (A great hall has room enough of itself.)
function walkable(S, area, doors, things) {
  if (area > 160) return true;
  const u = 0.2, x0 = S.round ? -S.r1 : S.x0, y0 = S.round ? -S.r1 : S.y0, nx = Math.ceil((S.round ? 2 * S.r1 : S.x1 - S.x0) / u), ny = Math.ceil((S.round ? 2 * S.r1 : S.y1 - S.y0) / u);
  const solid = things.filter((t) => !FURN.pieces[t.a].flat && !FURN.pieces[t.a].walk).map((t) => ({ ...box(t.x, t.y, t.w + 0.34, t.d + 0.34, t.t), ring: FURN.pieces[t.a].round ? t.w / 2 + 0.15 : 0 }));
  const cell = new Uint8Array(nx * ny); let open = 0;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const x = x0 + (i + 0.5) * u, y = y0 + (j + 0.5) * u;
    if (!S.has(x, y, 0) || solid.some((o) => { const dx = x - o.x, dy = y - o.y; return o.ring ? Math.hypot(dx, dy) < o.ring : Math.abs(dx * o.c + dy * o.s) < o.hw && Math.abs(-dx * o.s + dy * o.c) < o.hd; })) continue;
    cell[j * nx + i] = 1; open++;
  }
  let mark = 1;
  for (const d of doors) {
    // (The step just inside the room from this door, if it is one of the room's.)
    const mx = d.x + (d.ux * d.w) / 2, my = d.y + (d.uy * d.w) / 2, side = [0.42, -0.42].find((q) => S.has(mx + d.vx * q, my + d.vy * q));
    if (side === undefined) continue;
    const i0 = Math.floor((mx + d.vx * side - x0) / u), j0 = Math.floor((my + d.vy * side - y0) / u), k0 = j0 * nx + i0;
    if (!cell[k0]) return false;
    if (mark > 1) { if (cell[k0] !== 2) return false; continue; } // (it must be of the ground reached from the first)
    mark = 2;
    const todo = [k0]; let got = 0; cell[k0] = 2;
    while (todo.length) {
      const k = todo.pop(), i = k % nx; got++;
      for (const q of [i > 0 ? k - 1 : -1, i < nx - 1 ? k + 1 : -1, k - nx, k + nx]) if (q >= 0 && q < cell.length && cell[q] === 1) { cell[q] = 2; todo.push(q); }
    }
    if (got < open * 0.7) return false;
  }
  return true;
}

const TRIES = 46;
export function furnish(b, detail, idx) {
  const floor = detail.floors[idx];
  if (floor._things) return floor._things;
  const rng = makeRng(`${b.seed}:furniture:${idx}`), { W, H } = sizeOf(b), material = materialOf(detail), thick = wallKind(detail).thick;
  const L = FURN.least, swap = FURN.swaps.of.some((w) => material.includes(w)) ? FURN.swaps.for : {}, all = [];
  // (Where each door swings, and the step before it and behind it: nothing stands there.)
  const ways = doorsOf(b, detail, idx).map((d) => {
    const t = Math.atan2(d.uy, d.ux), on = d.w + 0.1, back = d.street ? 0 : L.way + 0.1, mx = d.x + d.ux * d.w / 2, my = d.y + d.uy * d.w / 2, off = (on - back) / 2;
    return box(mx + d.vx * off, my + d.vy * off, d.w + 0.1, on + back, t);
  });
  for (const room of floor.rooms) {
    if (/^(Stairs|Steps|Stair Down)/.test(room.label) && room.kind !== 'sector') continue; // (its treads are drawn)
    const row = FURN.rooms.find((q) => q.of.includes(room.label));
    if (!row) continue;
    const S = spaceOf(room, W, H, thick), area = areaOf(room), here = [], open = []; // (what stands here, and what is kept clear before it)
    let fires = false;
    const first = all.length;
    const free = (o, gap, flat, mid) => (mid || ways.every((q) => apart(o, q))) && here.every((q) => (flat && !q.flat) || (q.flat && !flat) || apart({ ...o, hw: o.hw + gap, hd: o.hd + gap }, q.o));
    const turns = {}; // (which way the first of a kind that stands in rows was turned: the rest go with it)
    const place = (key, tries = 0) => {
      key = swap[key] || key;
      const P = FURN.pieces[key];
      if (!P || (P.alone && fires)) return false;
      const less = () => (P.less && tries < 3 ? place(P.less, tries + 1) : false);
      const d = P.size[1], w = P.to ? rng.range(P.size[0], P.to) : P.size[0];
      let best = null;
      const offer = (x, y, t, ww, score, m, gap) => {
        if (best && best.score <= score) return;
        const o = box(x, y, ww, d, t);
        // (The fire in the middle of a round house stands among the doors that open on it.)
        if (!inside(S, o, m) || !free(o, gap, P.flat, P.at === 'middle' && S.full && !S.r0)) return;
        // (Nothing out on the floor stands in front of what must be got at, and nothing
        // that must be got at has its front to something that is there already.)
        if (!P.flat && !open.every((q) => apart(o, q))) return;
        let clear = null;
        if (P.clear) {
          const p = at(o, 0, d / 2 + P.clear / 2 + 0.02);
          clear = box(p[0], p[1], ww * 0.8, P.clear, t);
          if (!inside(S, clear) || !here.every((q) => q.flat || apart(clear, q.o))) return;
        }
        best = { score, o, clear, t, w: ww };
      };
      for (let n = 0; n < TRIES; n++) {
        const ww = n < TRIES / 2 ? w : P.size[0]; // (as wide as was wished, then as wide as it must be)
        if (P.at === 'floor' || P.at === 'middle') {
          const m = P.at === 'floor' ? (n < TRIES * 0.7 ? L.way : 0.2) : 0.05, gap = P.at === 'floor' && n < TRIES * 0.7 ? L.way : 0.15;
          const mid = P.at === 'middle' && n < 6;
          if (S.round) {
            const am = (room.a0 + room.a1) / 2, rm = S.full && !S.r0 ? 0 : (S.r0 + S.r1) / 2;
            const a = mid ? am : rng.range(room.a0, room.a1), q = mid ? rm : Math.sqrt(rng.range(S.r0 ** 2, S.r1 ** 2)), x = Math.cos(a) * q, y = Math.sin(a) * q;
            offer(x, y, a + Math.PI / 2, ww, P.at === 'middle' ? Math.hypot(x - Math.cos(am) * rm, y - Math.sin(am) * rm) : rng.next(), m, gap);
          } else {
            const long = S.x1 - S.x0 >= S.y1 - S.y0, t = (ww >= d) === long ? 0 : Math.PI / 2, turn = P.rows && turns[key] !== undefined ? turns[key] : n % 3 === 2 && !P.rows ? t + Math.PI / 2 : t;
            const cx = (S.x0 + S.x1) / 2, cy = (S.y0 + S.y1) / 2, x = mid ? cx : rng.range(S.x0, S.x1), y = mid ? cy : rng.range(S.y0, S.y1);
            offer(x, y, turn, ww, P.at === 'middle' ? Math.hypot(x - cx, y - cy) : rng.next(), m, gap);
          }
          continue;
        }
        // Against a wall, its back to it.
        const corner = P.at === 'corner';
        if (S.round) {
          const side = !S.full && n % 3 === 2;
          if (side) {
            const first = rng.chance(0.5), a = first ? room.a0 : room.a1, dir = first ? 1 : -1, q = rng.range(S.r0 + ww / 2, S.r1 - ww / 2), h = d / 2 + PLAN.walls.inner / 2 + 0.04;
            offer(Math.cos(a) * q - Math.sin(a) * dir * h, Math.sin(a) * q + Math.cos(a) * dir * h, first ? a : a + Math.PI, ww, rng.next() + (P.outer ? 1 : 0), 0, L.gap);
          } else {
            const a = rng.range(room.a0, room.a1), q = Math.sqrt(Math.max(0, (S.r1 - 0.01) ** 2 - (ww / 2) ** 2)) - d / 2;
            if (q > 0) offer(Math.cos(a) * q, Math.sin(a) * q, a + Math.PI / 2, ww, rng.next(), 0, L.gap);
          }
        } else {
          const k = rng.int(0, 3), along = k % 2 ? S.y1 - S.y0 : S.x1 - S.x0;
          if (along < ww) continue;
          const far = along - ww, u = corner || n % 5 === 0 ? (rng.chance(0.5) ? 0 : far) : P.outer ? far * rng.range(0.25, 0.75) : far * rng.next();
          const score = rng.next() * 0.9 + (P.outer && !S.out[k] ? 1 : 0) + (corner ? Math.min(u, far - u) * 2 : 0);
          if (k === 0) offer(S.x0 + u + ww / 2, S.y0 + d / 2, 0, ww, score, 0, L.gap);
          else if (k === 1) offer(S.x1 - d / 2, S.y0 + u + ww / 2, Math.PI / 2, ww, score, 0, L.gap);
          else if (k === 2) offer(S.x0 + u + ww / 2, S.y1 - d / 2, Math.PI, ww, score, 0, L.gap);
          else offer(S.x0 + d / 2, S.y0 + u + ww / 2, -Math.PI / 2, ww, score, 0, L.gap);
        }
      }
      if (!best) return less();
      if (P.rows) turns[key] = best.t;
      const thing = { a: key, x: best.o.x, y: best.o.y, w: best.w, d, t: best.t };
      here.push({ o: best.o, flat: !!P.flat });
      if (best.clear) open.push(best.clear);
      if (P.alone) fires = true;
      all.push(thing);
      return true;
    };
    for (const p of row.put) {
      if (p.odds && !rng.chance(p.odds)) continue;
      if (p.unless && floor.rooms.some((q) => q.label === p.unless)) continue;
      const n = p.per ? Math.max(1, Math.min(p.most, Math.round((area / p.per) * rng.range(0.8, 1.15)))) : Array.isArray(p.n) ? rng.int(p.n[0], p.n[1]) : p.n || 1;
      for (let k = 0; k < n; k++) if (!place(p.a)) break;
    }
    // (Each keeps out of a door's way, but several together may still wall off a corner or
    // the way from one door to the next: the last put in are taken out until none do.)
    const mine = all.splice(first), doors = doorsOf(b, detail, idx);
    while (mine.length && !walkable(S, area, doors, mine)) mine.pop();
    all.push(...mine);
  }
  // (What lies flat is drawn first, under the rest.)
  all.sort((p, q) => (FURN.pieces[q.a].flat ? 1 : 0) - (FURN.pieces[p.a].flat ? 1 : 0));
  Object.defineProperty(floor, '_things', { value: all, enumerable: false });
  return all;
}
// What stands in one room, told in words: the names of the pieces, each with its number.
export function thingsIn(b, detail, idx, room) {
  const W = sizeOf(b), S = spaceOf(room, W.W, W.H, 0), n = new Map();
  for (const t of furnish(b, detail, idx)) if (S.has(t.x, t.y)) n.set(t.a, (n.get(t.a) || 0) + 1);
  return [...n].map(([k, v]) => ({ name: FURN.pieces[k].name, n: v }));
}
