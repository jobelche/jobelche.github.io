// The plans of the insides of buildings (places/furnish.js): every room can be reached
// from the street, by foot, round the furniture; nothing stands in a wall, in a door's way
// or on top of anything else; and every room there is has something to put in it.
//   node tests/plans.mjs [seed]
import { generateWorld } from '../js/gen/world.js';
import { generateCity } from '../js/places/city.js';
import { generateBuilding } from '../js/places/building.js';
import { districtMap } from '../js/places/country.js';
import { districtsOf } from '../js/places/districts.js';
import { siteTown } from '../js/places/townsite.js';
import { doorsOf, furnish, sizeOf, wallKind, areaOf } from '../js/places/furnish.js';
import { squaresOf } from '../js/render/building.js';
import { TABLES } from '../js/gen/tables.js';

const F = TABLES.furniture, seed = process.argv[2] || 'test';
let n = 0, bad = 0;
const check = (ok, what) => { n++; if (!ok) { bad++; if (bad < 40) console.log(`FAIL ${what}`); } };
// The table: every piece named is one there is, drawn in shapes the page knows, in tones there are.
for (const r of F.rooms) for (const p of r.put) check(!!F.pieces[p.a], `${r.of[0]} is to have a "${p.a}", which is no piece`);
for (const [k, P] of Object.entries(F.pieces)) {
  check(!P.less || F.pieces[P.less], `${k}: its lesser, "${P.less}", is no piece`);
  check(['wall', 'corner', 'floor', 'middle'].includes(P.at) && F.tones[P.tone], `${k}: stands nowhere, or has no tone`);
  for (const [shape, ...v] of P.draw) check(shape === 'line' ? v.length % 2 === 0 : shape === 'box' ? v.length >= 4 && (!v[4] || F.tones[v[4]]) : shape === 'round' && v.length >= 3 && (!v[3] || F.tones[v[3]]), `${k}: a shape nobody can draw (${shape} ${v})`);
}
for (const [a, b] of Object.entries(F.swaps.for)) check(F.pieces[a] && F.pieces[b], `${a} is exchanged for "${b}", which is no piece`);
const known = new Set(F.rooms.flatMap((r) => r.of));
for (const t of TABLES.buildings) for (const l of [...t.ground, ...(t.upper || [])]) check(known.has(l), `nothing is said of what stands in a ${l} (${t.key})`);
for (const l of TABLES.households.cellar) check(known.has(l), `nothing is said of what stands in a ${l}`);
for (const t of TABLES.temples) for (const l of t.rooms || []) check(known.has(l), `nothing is said of what stands in a ${l} (${t.key})`);

const w = generateWorld(seed), maps = new Map(), get = (d) => { if (!maps.has(d)) maps.set(d, districtMap(w, d)); return maps.get(d); };
const S = [...w.settlements].sort((a, b) => b.pop - a.pop), towns = [1, 5, 12, 30, 60, 90, 120].map((k) => S[k]).filter(Boolean);
const inBox = (t, x, y, grow = 0) => { const c = Math.cos(t.t), s = Math.sin(t.t), dx = x - t.x, dy = y - t.y; return Math.abs(dx * c + dy * s) < t.w / 2 + grow && Math.abs(-dx * s + dy * c) < t.d / 2 + grow; };
// (A ring of stones round a fire is round: its corners are floor.)
const stands = (t, x, y, grow) => (F.pieces[t.a].round ? Math.hypot(x - t.x, y - t.y) < t.w / 2 + grow : inBox(t, x, y, grow));
const sure = (r, x, y) => { if (r.kind !== 'sector') return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h; const d = Math.hypot(x, y); if (d < r.r0 || d > r.r1) return false; let a = Math.atan2(y, x); while (a < r.a0) a += Math.PI * 2; while (a >= r.a0 + Math.PI * 2) a -= Math.PI * 2; return a <= r.a1; };
let floors = 0, pieces = 0, rooms = 0, bare = 0;
const seen = new Map();
for (const s of towns) {
  const c = generateCity(siteTown(s, get(districtsOf(w).of(s)), w, get));
  for (const b of c.buildings) {
    const key = `${b.type}|${b.shape || 'rect'}`, k = seen.get(key) || 0;
    if (k >= 12) continue;
    seen.set(key, k + 1);
    const d = generateBuilding(b, c, w), again = generateBuilding(b, c, w);
    d.floors.forEach((f, i) => {
      floors++;
      const tag = `${s.name}: ${b.name} (${key}), ${f.name}`, doors = doorsOf(b, d, i), T = furnish(b, d, i), { W, H } = sizeOf(b), th = wallKind(d).thick;
      check(JSON.stringify(T) === JSON.stringify(furnish(b, again, i)), `${tag}: furnished two ways`);
      check(i !== 0 || doors.filter((q) => q.street).length === 1, `${tag}: no street door`);
      const G = squaresOf(b, d, i);
      check(Math.abs((G.x1 - G.x0) / G.u - Math.round((G.x1 - G.x0) / G.u)) < 1e-6 && G.x0 <= -Math.min(W, G.x1 * 2) / 2 + 1e-6, `${tag}: its squares are not whole`);
      pieces += T.length; rooms += f.rooms.length;
      for (const r of f.rooms) if (areaOf(r) > 7 && known.has(r.label) && !/^(Stairs|Steps)/.test(r.label) && !T.some((t) => sure(r, t.x, t.y))) bare++;
      for (const t of T) for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const x = t.x + (u * t.w * Math.cos(t.t) - v * t.d * Math.sin(t.t)) / 2, y = t.y + (u * t.w * Math.sin(t.t) + v * t.d * Math.cos(t.t)) / 2;
        const held = f.shape === 'round' || f.shape === 'ring' ? Math.hypot(x, y) < Math.min(W, H) / 2 - th / 2 + 0.01 : Math.abs(x) < W / 2 - th / 2 + 0.01 && Math.abs(y) < H / 2 - th / 2 + 0.01;
        if (!held) { check(false, `${tag}: a ${t.a} stands in the wall`); break; }
      }
      const solid = T.filter((t) => !F.pieces[t.a].flat && !F.pieces[t.a].walk); // (a rug and a stair are walked on)
      for (let p = 0; p < solid.length; p++) for (let q = 0; q < solid.length; q++) if (p !== q && inBox(solid[p], solid[q].x, solid[q].y)) check(false, `${tag}: a ${solid[q].a} stands on a ${solid[p].a}`);
      // Walked: from the first door (or the stairs) over a net of points a foot apart,
      // through doors and round furniture, into every room.
      const u = 0.2, m = Math.max(W, H) / 2 + 0.2, N = Math.ceil((2 * m) / u);
      if (N > 160) return; // (the great keeps are too big to be walked here)
      const room = (x, y) => f.rooms.findIndex((r) => sure(r, x, y));
      const cell = new Int8Array(N * N).fill(-1);
      for (let j = 0; j < N; j++) for (let q = 0; q < N; q++) { const x = -m + q * u, y = -m + j * u, k = room(x, y); if (k >= 0 && !solid.some((t) => stands(t, x, y, 0.12))) cell[j * N + q] = k; }
      const through = (x, y) => doors.some((D) => { const dx = x - D.x, dy = y - D.y, a = dx * D.ux + dy * D.uy, v = dx * D.vx + dy * D.vy; return a > 0.02 && a < D.w - 0.02 && Math.abs(v) < 0.3; });
      const start = doors.find((q) => q.street) || doors[0];
      if (!start) { check(f.rooms.length === 1, `${tag}: rooms and no door`); return; }
      const ax = start.x + (start.ux * start.w) / 2 + start.vx * 0.5, ay = start.y + (start.uy * start.w) / 2 + start.vy * 0.5;
      const first = Math.round((ay + m) / u) * N + Math.round((ax + m) / u), been = new Uint8Array(N * N), todo = [first], got = new Set();
      been[first] = 1;
      while (todo.length) {
        const k = todo.pop(), q = k % N, j = (k / N) | 0; if (cell[k] >= 0) got.add(cell[k]);
        for (const [dq, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const q1 = q + dq, j1 = j + dj, k1 = j1 * N + q1;
          if (q1 < 0 || j1 < 0 || q1 >= N || j1 >= N || been[k1] || cell[k1] < 0) continue;
          if (cell[k1] !== cell[k] && !through(-m + (q + dq / 2) * u, -m + (j + dj / 2) * u)) continue;
          been[k1] = 1; todo.push(k1);
        }
      }
      f.rooms.forEach((r, k) => check(got.has(k), `${tag}: nobody can get into the ${r.label} (${areaOf(r).toFixed(1)} sq m)`));
    });
  }
}
check(bare < rooms * 0.02, `${bare} of ${rooms} rooms stand empty`);
console.log(`  ${seed}: ${floors} floors of ${seen.size} kinds of building, ${rooms} rooms, ${pieces} pieces of furniture, ${bare} rooms empty`);
console.log(bad ? `${bad} of ${n} checks FAILED` : `all ${n} checks passed`);
process.exit(bad ? 1 : 0);
