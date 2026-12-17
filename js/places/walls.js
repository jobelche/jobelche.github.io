// Town walls: where they run, where their towers and gates stand, and what happens where
// they meet water. (What they are built of is chosen in gen/styles.js from the tables;
// how each material is drawn is in render/walls.js.)
//
// A wall is not a smooth ring. It runs straight from tower to tower and turns at the
// towers, so the ring that wraps the town is first cut down to its corners.
//  - Towers stand at the corners, and between them wherever a stretch is longer than a
//    bowshot or so.
//  - Gates stand where the main streets go out.
//  - At a river the wall does not simply stop. A narrow river is crossed on arches, with
//    a grating in each, between two towers: a water gate. A wide one is closed by a
//    chain or a boom of logs slung between a tower on each bank. A palisade is carried
//    across on piles.
//  - At the sea or a lake the town lies open to its harbour, as before, but each end of
//    the wall now runs down to the water and finishes in a tower standing at its edge.

import { TABLES } from '../gen/tables.js';

// ---- How great a wall is ----------------------------------------------------------------
// A kind of wall gives its measures twice over, a small town's and a great city's
// (data/walls.json): how thick it is at the foot, how high, how wide and deep its ditch,
// how far apart and how large its towers. A town's place between the two is its grade
// (data/setting.json, "defences"): by its people, more for a capital and for wealth, and
// a little by chance.
const RULE = (TABLES.setting && TABLES.setting.defences) || { from: 600, to: 30000, capital: 0.15, fort: 0.3, rich: 0.12, chance: 0.1, old: 0.45, moat: 0.35, moatShare: 0.6 };
export const WALL_RULE = RULE;
export function wallGrade(s, traits = {}, roll = 0.5) {
  const byPeople = (Math.log(Math.max(1, s.pop || 1)) - Math.log(RULE.from)) / (Math.log(RULE.to) - Math.log(RULE.from));
  const g = byPeople + (s.tier === 'capital' ? RULE.capital : 0) + (traits.rich || 0) * RULE.rich + (roll * 2 - 1) * RULE.chance;
  return Math.max(s.tier === 'fort' ? RULE.fort ?? 0 : 0, Math.min(1, g));
}
const between = (v, g) => (Array.isArray(v) ? v[0] + (v[1] - v[0]) * g : v);
const round1 = (v) => Math.round(v * 10) / 10;
// The measures of a wall of kind M at grade g. o.ditch false: no ditch (an old wall, a
// citadel); o.water: a river runs by to fill it, and a great enough wall's ditch is a moat.
export function wallSizes(M, g, o = {}) {
  const T = round1(between(M.thickness, g)), D = M.ditch, dug = D && o.ditch !== false;
  return {
    grade: Math.round(g * 100) / 100,
    T,                                              // through, at the foot
    top: round1(T * (M.top ?? 0.9)),                // through, at the walk
    high: round1(between(M.height ?? 6.5, g)),
    ditch: dug ? round1(between(D.width, g)) : 0,
    deep: dug ? round1(between(D.depth, g)) : 0,
    berm: dug ? round1(between(D.berm, g)) : 0,
    wet: !!(dug && o.water && g >= RULE.moat),
    towerR: round1(between(M.towerSize, g)),
    every: Math.round(between(M.towerEvery, g)),
  };
}
// How far out from its middle line a wall's works reach: its own foot, the berm, the ditch.
export const wallReach = (wall) => (wall.T || 0) / 2 + (wall.ditch ? (wall.berm || 0) + wall.ditch : 0);

function simplify(ring, tol) {
  const n = ring.length;
  if (n < 8) return ring.slice();
  // Start from the two points farthest apart, then keep any point that stands out from
  // the straight line between its kept neighbours by more than the tolerance.
  let a = 0, b = 0, bd = -1;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const d = (ring[i][0] - ring[j][0]) ** 2 + (ring[i][1] - ring[j][1]) ** 2; if (d > bd) { bd = d; a = i; b = j; } }
  const keep = new Set([a, b]);
  const split = (i, j) => {
    // points strictly between i and j going forward round the ring
    const len = (j - i + n) % n;
    if (len < 2) return;
    const [ax, ay] = ring[i], [bx, by] = ring[j], L = Math.hypot(bx - ax, by - ay) || 1;
    let far = -1, fd = tol;
    for (let s = 1; s < len; s++) {
      const k = (i + s) % n, d = Math.abs((bx - ax) * (ay - ring[k][1]) - (ax - ring[k][0]) * (by - ay)) / L;
      if (d > fd) { fd = d; far = k; }
    }
    if (far >= 0) { keep.add(far); split(i, far); split(far, j); }
  };
  split(a, b); split(b, a);
  return [...keep].sort((x, y) => x - y).map((k) => ring[k]);
}

// `every`: how far apart towers stand (it depends on what the wall is made of).
export function buildWall({ ring, cx, cy, corners, mains, inRiver, inSea, seaAt, material, tower, gate, T, every, towerSize, exitRoads, nameGate, gateToward, sizes }) {
  // 1. The corners, pushed out a little so that cutting them straight costs the town
  //    no ground.
  let V = corners;
  if (!V) {
    const mean = ring.reduce((a, [x, y]) => a + Math.hypot(x - cx, y - cy), 0) / ring.length;
    const tol = Math.max(6, Math.min(15, mean * 0.075));
    const out = (pts, d) => pts.map(([x, y]) => { const r = Math.hypot(x - cx, y - cy) || 1, k = (r + d) / r; return [cx + (x - cx) * k, cy + (y - cy) * k]; });
    V = out(simplify(ring, tol), tol * 0.9);
    if (V.length < 5) V = ring.filter((p, k) => k % 6 === 0);
    // The straightened wall must still go round everything the ring went round: where a
    // straight stretch would cut inside the ring, the whole wall is set a little further
    // out until it does not.
    const inside = ([x, y]) => {
      let c = false;
      for (let i = 0, j = V.length - 1; i < V.length; j = i++) { const [xi, yi] = V[i], [xj, yj] = V[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; }
      return c;
    };
    for (let k = 0; k < 8 && !ring.every(inside); k++) V = out(V, 1.5);
  }
  const n = V.length;
  // 2. Walk the wall line a few metres at a time, noting where it is dry, over a river,
  //    or on the open shore.
  const STEP = 4, S = [];
  const sharp = (k) => {
    const [ax, ay] = V[(k - 1 + n) % n], [bx, by] = V[k], [qx, qy] = V[(k + 1) % n];
    const turn = Math.atan2((bx - ax) * (qy - by) - (by - ay) * (qx - bx), (bx - ax) * (qx - bx) + (by - ay) * (qy - by));
    return Math.abs(turn) > 0.3;
  };
  for (let k = 0; k < n; k++) {
    const [ax, ay] = V[k], [bx, by] = V[(k + 1) % n], L = Math.hypot(bx - ax, by - ay), m = Math.max(1, Math.round(L / STEP));
    const tx = (bx - ax) / (L || 1), ty = (by - ay) / (L || 1);
    // The side of the wall that faces away from the town.
    let nx = ty, ny = -tx;
    if (nx * ((ax + bx) / 2 - cx) + ny * ((ay + by) / 2 - cy) < 0) { nx = -nx; ny = -ny; }
    for (let j = 0; j < m; j++) {
      const x = ax + (bx - ax) * (j / m), y = ay + (by - ay) * (j / m);
      // (Every turn of the wall is a vertex of its line; a tower stands only where it
      // turns enough to leave a blind corner.)
      S.push({ x, y, st: inSea(x, y, 34) ? 'sea' : inRiver(x, y, 1) ? 'river' : 'dry', vertex: j === 0, corner: j === 0 && sharp(k), tx, ty, nx, ny });
    }
  }
  const N = S.length;
  // Begin at the first point where the wall leaves dry ground, so that no stretch of
  // wall or water is cut in two by where the walk happens to start.
  let start = -1;
  for (let i = 0; i < N && start < 0; i++) if (S[i].st !== 'dry' && S[(i - 1 + N) % N].st === 'dry') start = i;
  const closed = start < 0 && S[0].st === 'dry';
  if (start < 0) start = 0;
  const runs = [], water = [], spurs = [], ends = [];
  for (let i = 0; i < N;) {
    const p = S[(start + i) % N];
    if (p.st === 'dry') {
      const run = [];
      while (i < N && S[(start + i) % N].st === 'dry') { run.push(S[(start + i) % N]); i++; }
      if (closed) run.push(S[start]);
      if (run.length > 1) runs.push(run);
    } else {
      const gap = [];
      while (i < N && S[(start + i) % N].st !== 'dry') { gap.push(S[(start + i) % N]); i++; }
      const a = S[(start + i - gap.length - 1 + N) % N], b = S[(start + i) % N];
      if (a.st !== 'dry' || b.st !== 'dry') continue;
      const w = Math.hypot(b.x - a.x, b.y - a.y), sea = gap.some((q) => q.st === 'sea');
      if (!sea && w <= 240) water.push({ ax: a.x, ay: a.y, bx: b.x, by: b.y, w, kind: material === 'timber' ? 'piles' : w <= 46 ? 'arches' : 'boom' });
      else if (sea && w < 26) water.push({ ax: a.x, ay: a.y, bx: b.x, by: b.y, w, kind: material === 'timber' ? 'piles' : 'arches' });
      else for (const e of [a, b]) ends.push({ ...e, sea });
    }
  }
  // 3. An end at the shore runs on down to the water, the shortest way.
  for (const e of ends) {
    const line = [[e.x, e.y]];
    let x = e.x, y = e.y, ok = false;
    if (e.sea && seaAt) {
      for (let k = 0; k < 16; k++) {
        const d = seaAt(x, y);
        if (d < 1.5) { ok = true; break; }
        const gx = seaAt(x + 2, y) - seaAt(x - 2, y), gy = seaAt(x, y + 2) - seaAt(x, y - 2), g = Math.hypot(gx, gy);
        if (g < 1e-6) break;
        const st = Math.min(4, Math.max(1.5, d * 0.6));
        x -= (gx / g) * st; y -= (gy / g) * st;
        if (inRiver(x, y, 0)) break;
        line.push([x, y]);
      }
    }
    if (ok && line.length > 1) { spurs.push(line); e.end = [x, y]; }
  }
  // 4. Gates, where the main streets cross the wall.
  const gates = [];
  for (const st of mains) {
    for (let i = 1; i < st.pts.length; i++) {
      const [ax, ay] = st.pts[i - 1], [bx, by] = st.pts[i];
      for (let k = 0; k < n; k++) {
        const [px, py] = V[k], [qx, qy] = V[(k + 1) % n];
        const den = (bx - ax) * (qy - py) - (by - ay) * (qx - px);
        if (Math.abs(den) < 1e-9) continue;
        const t = ((px - ax) * (qy - py) - (py - ay) * (qx - px)) / den, u = ((px - ax) * (by - ay) - (py - ay) * (bx - ax)) / den;
        if (t < 0 || t > 1 || u < 0 || u > 1) continue;
        const gx = ax + (bx - ax) * t, gy = ay + (by - ay) * t;
        if (inRiver(gx, gy, 2) || inSea(gx, gy, 34) || gates.some((g) => Math.hypot(g.x - gx, g.y - gy) < 20)) continue;
        const L = Math.hypot(qx - px, qy - py) || 1;
        gates.push({ x: gx, y: gy, a: Math.atan2(by - ay, bx - ax), w: st.w, ta: Math.atan2(qy - py, qx - px), tx: (qx - px) / L, ty: (qy - py) / L });
      }
    }
  }
  // A wall no main street happens to cross still has a way in: a gate on the side that
  // faces the middle of the town (a citadel's gate looks down on its town).
  if (!gates.length && gateToward) {
    let best = null, bd = Infinity;
    for (const p of S) {
      if (p.st !== 'dry' || p.vertex) continue;
      const d = Math.hypot(p.x - gateToward[0], p.y - gateToward[1]);
      if (d < bd) { bd = d; best = p; }
    }
    if (best) gates.push({ x: best.x, y: best.y, a: Math.atan2(best.ny, best.nx), w: 5, ta: Math.atan2(best.ty, best.tx), tx: best.tx, ty: best.ty });
  }
  // A gate is known by where its road goes (or however this people names gates).
  for (const g of gates) {
    const out = Math.atan2(g.y - cy, g.x - cx);
    let to = null, bd = 0.7;
    for (const e of exitRoads || []) {
      if (!e.names || !e.names.length || !e.end) continue;
      const d = Math.abs(Math.atan2(Math.sin(Math.atan2(e.end[1] - cy, e.end[0] - cx) - out), Math.cos(Math.atan2(e.end[1] - cy, e.end[0] - cx) - out)));
      if (d < bd) { bd = d; to = e.names[0]; }
    }
    const dir = Math.abs(Math.cos(out)) > Math.abs(Math.sin(out)) ? (Math.cos(out) > 0 ? 'East' : 'West') : Math.sin(out) > 0 ? 'South' : 'North';
    if (nameGate) g.name = nameGate({ toward: to, dir });
  }
  // 5. Towers: at the corners, at each bank of a water gate, at the shore ends, and
  //    between them wherever a stretch is too long to cover.
  const towers = [], gap = every || 60;
  // (No tower crowds a gatehouse, which has towers of its own.)
  const tr = towerSize || 4, gateReach = (g) => g.w / 2 + tr * (gate === 'timber' ? 1.2 : gate === 'pylon' ? 2.4 : 2) + tr * 3 + 2.5;
  const free = (x, y, d = 9) => !towers.some((t) => Math.hypot(t.x - x, t.y - y) < d) && !gates.some((g) => Math.hypot(g.x - x, g.y - y) < Math.max(13, gateReach(g)));
  const put = (p, kind) => towers.push({ x: p.x, y: p.y, a: Math.atan2(p.ny, p.nx), t: Math.atan2(p.ty, p.tx), kind });
  for (const w of water) for (const [x, y] of [[w.ax, w.ay], [w.bx, w.by]]) { const p = S.reduce((m, q) => (Math.hypot(q.x - x, q.y - y) < Math.hypot(m.x - x, m.y - y) ? q : m), S[0]); if (free(p.x, p.y, 6)) put({ ...p, x, y }, 'bank'); }
  for (const e of ends) { if (e.end) towers.push({ x: e.end[0], y: e.end[1], a: Math.atan2(e.ny, e.nx), t: Math.atan2(e.ty, e.tx), kind: 'end' }); else if (free(e.x, e.y, 6)) put(e, 'bank'); }
  for (const run of runs) for (const p of run) if (p.corner && free(p.x, p.y, gap * 0.45)) put(p, 'corner');
  for (const run of runs) {
    for (let k = 1; k < run.length - 1; k++) if (free(run[k].x, run[k].y, gap * 0.8)) put(run[k], 'mid');
  }
  // (A work so small that its gatehouses leave no corner clear of them still has two
  // towers: at the corners furthest from its gates.)
  if (towers.length < 2) {
    const far = (p) => Math.min(...gates.map((g) => Math.hypot(g.x - p.x, g.y - p.y)), Infinity);
    const corners = runs.flatMap((run) => run.filter((p) => p.corner)).sort((a, b) => far(b) - far(a));
    for (const p of corners) { if (towers.length >= 2) break; if (!towers.some((t) => Math.hypot(t.x - p.x, t.y - p.y) < tr * 2.5)) put(p, 'corner'); }
  }
  return {
    pts: V, cx, cy, gates, towers, water, spurs, material, tower, gate, T,
    // (Its measures: places/walls.js, wallSizes.)
    ...(sizes ? { grade: sizes.grade, top: sizes.top, high: sizes.high, ditch: sizes.ditch, deep: sizes.deep, berm: sizes.berm, wet: sizes.wet, towerR: sizes.towerR } : {}),
    // Each dry stretch as its corners only: the wall is straight between them.
    runs: runs.map((run) => run.filter((p, k) => k === 0 || k === run.length - 1 || p.vertex).map((p) => [p.x, p.y])),
  };
}

// What stands in a wall's way. No house is built into a town wall, and a strip is kept
// clear on both sides of it (inside for the watch to pass along, outside so that nobody
// can come up to it unseen); the same goes for its towers and gatehouses. Returns tests
// for a building's rectangle and for a round thing (a tree, a stock pen).
export function wallBlocks(wall, M) {
  const T = wall.T || between(M.thickness, 0.5), clear = M.clear ?? 2.5, r = wall.towerR || between(M.towerSize, 0.5) || Math.max(3.6, T * 1.25);
  const segs = []; // [ax, ay, bx, by, how far to either side is kept clear]
  // (Inside, the strip the watch passes along. Outside, the berm and the ditch, where
  // there is one: the band kept clear is then wider on that side, so the line it is
  // measured from is moved out to its middle.)
  const inn = T / 2 + clear, out = wall.ditch && clear >= 0 ? Math.max(inn, T / 2 + (wall.berm || 0) + wall.ditch + 1) : inn, shift = (out - inn) / 2, half = (out + inn) / 2;
  for (const run of [...wall.runs, ...wall.spurs]) for (let k = 1; k < run.length; k++) {
    const [ax, ay] = run[k - 1], [bx, by] = run[k], L = Math.hypot(bx - ax, by - ay) || 1;
    let nx = (by - ay) / L, ny = -(bx - ax) / L;
    if (nx * ((ax + bx) / 2 - wall.cx) + ny * ((ay + by) / 2 - wall.cy) < 0) { nx = -nx; ny = -ny; }
    segs.push([ax + nx * shift, ay + ny * shift, bx + nx * shift, by + ny * shift, half]);
  }
  for (const w of wall.water) segs.push([w.ax, w.ay, w.bx, w.by, T / 2 + 1]);
  for (const g of wall.gates) {
    // The gatehouse and its towers along the wall; before a barbican, its outer court.
    const reach = g.w / 2 + r * (wall.gate === 'timber' ? 0.6 : 2);
    segs.push([g.x - g.tx * reach, g.y - g.ty * reach, g.x + g.tx * reach, g.y + g.ty * reach, Math.max(T / 2 + clear, r + 1)]);
    if (wall.gate === 'barbican') {
      let nx = -g.ty, ny = g.tx;
      if (nx * (g.x - wall.cx) + ny * (g.y - wall.cy) < 0) { nx = -nx; ny = -ny; }
      segs.push([g.x, g.y, g.x + nx * (T / 2 + 14), g.y + ny * (T / 2 + 14), g.w / 2 + 8.5]);
    }
  }
  const discs = wall.towers.map((t) => [t.x, t.y, (t.kind === 'bank' || t.kind === 'end' ? r * 1.2 : r) * (wall.tower === 'round' || wall.tower === 'half' ? 1.05 : 1.45) + 1]);
  // Does the segment come within m of the box of half-sizes (hw, hh) about the origin?
  const hits = (ax, ay, bx, by, hw, hh) => {
    let t0 = 0, t1 = 1;
    const dx = bx - ax, dy = by - ay;
    for (const [p, q] of [[-dx, ax + hw], [dx, hw - ax], [-dy, ay + hh], [dy, hh - ay]]) {
      if (Math.abs(p) < 1e-12) { if (q < 0) return false; continue; }
      const u = q / p;
      if (p < 0) { if (u > t1) return false; if (u > t0) t0 = u; } else { if (u < t0) return false; if (u < t1) t1 = u; }
    }
    return true;
  };
  return {
    rect(cx, cy, w, h, rot = 0) {
      const c = Math.cos(rot), sn = Math.sin(rot);
      const loc = (x, y) => [(x - cx) * c + (y - cy) * sn, -(x - cx) * sn + (y - cy) * c];
      for (const [ax, ay, bx, by, m] of segs) { const [px, py] = loc(ax, ay), [qx, qy] = loc(bx, by); if (hits(px, py, qx, qy, w / 2 + m, h / 2 + m)) return true; }
      for (const [x, y, rad] of discs) { const [px, py] = loc(x, y); if (Math.hypot(Math.max(Math.abs(px) - w / 2, 0), Math.max(Math.abs(py) - h / 2, 0)) < rad) return true; }
      return false;
    },
    disc(x, y, rad) {
      for (const [ax, ay, bx, by, m] of segs) {
        const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L2));
        if (Math.hypot(x - ax - dx * t, y - ay - dy * t) < rad + m) return true;
      }
      return discs.some(([tx, ty, tr]) => Math.hypot(x - tx, y - ty) < rad + tr);
    },
  };
}
