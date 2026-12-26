// The lanes inside a district: from each village, hamlet and estate to the nearest way
// already there (the district's town, a road through it, or a lane laid before), found the
// way roads are (gen/roadlines.js) but on a grid of 200 yards: over the same land the map
// shades, easier on a way already worn, wading only streams narrow enough to wade, and
// never crossing a wide river that it can go round to a bridge or ferry. Lanes are
// nobody's work but the feet that wore them, so they wander with the ground and join each
// other like the branches of a tree (Helbing's trail model).
//
// A district with no road of its own sends its lanes out across its bound toward its
// market, and the district next door carries them on from the same point of the bound.
// (Districts and their bounds are of the land: places/districts.js. No hex is asked.)
import { districtsOf, MI } from './districts.js';
import { TABLES } from '../gen/tables.js';
import { makeGround } from '../gen/ground.js';
import { makeNoise } from '../gen/noise.js';
import { makeRng } from '../gen/rng.js';
import { makeWater } from '../render/detailtile.js';
import { riverLines, nearestRiver } from '../gen/riverlines.js';

const M = 1609.34;
const TS = 0.12; // miles between grid nodes
const CRIT = 0.1; // the grade a loaded packhorse takes without zig-zagging
const WAY = 0.3; // going on a way already there, against 1 for open level ground

// How many districts each district is from one with a road or a place in it.
function wayDist(world) {
  const DG = districtsOf(world);
  if (DG.memo.has('wayDist')) return DG.memo.get('wayDist');
  const L = DG.list, d = new Int16Array(L.length).fill(-1), q = [];
  for (const D of L) if (D.way) { d[D.i] = 0; q.push(D.i); }
  for (let k = 0; k < q.length; k++) for (const n of L[q[k]].nb) if (d[n] < 0) { d[n] = d[q[k]] + 1; q.push(n); }
  DG.memo.set('wayDist', d);
  return d;
}
// The neighbour a roadless district's lanes leave by: one nearer to a road, toward its market.
export function trackOutlet(world, j) {
  const DG = districtsOf(world), L = DG.list, d = wayDist(world);
  if (d[j] <= 0) return -1;
  const market = L[j].servedBy >= 0 ? world.settlements[L[j].servedBy] : null;
  let best = -1, bs = Infinity;
  for (const n of L[j].nb) {
    if (d[n] < 0 || d[n] >= d[j]) continue;
    const s = (market ? Math.hypot(L[n].sx - market.x, L[n].sy - market.y) * MI / 12 : 0) + n * 1e-6;
    if (s < bs) { bs = s; best = n; }
  }
  return best;
}
// Does a lane leave this district at all? Only if it has villages of its own, or carries
// the lanes of a district beyond it.
export function carriesTracks(world, j) {
  const DG = districtsOf(world), memo = DG.memo.get('carries') || DG.memo.set('carries', new Map()).get('carries');
  if (memo.has(j)) return memo.get(j);
  const h = DG.list[j];
  let c = h.servedBy >= 0 && (h.ruralPop || 0) >= 150 && h.pattern !== 'homesteads';
  memo.set(j, c);
  if (!c) for (const n of h.nb) if (trackOutlet(world, n) === j && carriesTracks(world, n)) { c = true; break; }
  memo.set(j, c);
  return c;
}
// Where a lane crosses the bound between two districts: the lowest dry spot along it,
// clear of any river, and toward its middle rather than its ends. The same point
// whichever district asks. In map units; null if the bound is all water.
export function gateway(world, a, b) {
  const DG = districtsOf(world), lo = Math.min(a, b), hi = Math.max(a, b), key = lo * 100000 + hi;
  const memo = DG.memo.get('gates') || DG.memo.set('gates', new Map()).get('gates');
  if (memo.has(key)) return memo.get(key);
  const pts = DG.boundOf(lo, hi);
  const ground = makeGround(world.terrain, world.seed), wet = makeWater(world.terrain, world.seed), lines = riverLines(world.terrain, world.seed);
  let best = null, bs = Infinity;
  if (pts.length) {
    const mx = pts.reduce((t, p) => t + p[0], 0) / pts.length, my = pts.reduce((t, p) => t + p[1], 0) / pts.length;
    const far = Math.max(...pts.map((p) => Math.hypot(p[0] - mx, p[1] - my))) || 1;
    for (const [x, y] of pts) {
      const off = Math.hypot(x - mx, y - my);
      if (off > far * 0.7 || wet(x, y) > 0.4) continue;
      const r = nearestRiver(lines, x, y, 0.5);
      if (r.d < 0.25 + (r.r ? r.r.w / 2 / (MI * M) : 0)) continue;
      const s = ground.metres(x, y) + off * MI; // ties go to the middle of the bound
      if (s < bs) { bs = s; best = [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000]; }
    }
  }
  memo.set(key, best);
  return best;
}

// Whether a lane joins two neighbouring districts: both worked from a market and peopled
// enough to have lanes of their own, and then by the fall of the dice for that pair.
export function joined(world, a, b) {
  const L = TABLES.setting.districts.lanes, DG = districtsOf(world), A = DG.list[a], B = DG.list[b];
  const peopled = (h) => h.servedBy >= 0 && (h.ruralPop || 0) >= L.folk;
  if (!peopled(A) || !peopled(B)) return false;
  // (By where the two middles are, so the same pair has the same dice however they are numbered.)
  const k = (D) => `${Math.round(D.sx * 10)},${Math.round(D.sy * 10)}`, [p, q] = [k(A), k(B)].sort();
  return makeRng(`${world.seed}:lane:${p}:${q}`).next() < L.share;
}

const chaikin = (p, passes) => {
  for (let it = 0; it < passes; it++) {
    const q = [p[0]];
    for (let i = 0; i < p.length - 1; i++) q.push([p[i][0] * 0.75 + p[i + 1][0] * 0.25, p[i][1] * 0.75 + p[i + 1][1] * 0.25], [p[i][0] * 0.25 + p[i + 1][0] * 0.75, p[i][1] * 0.25 + p[i + 1][1] * 0.75]);
    q.push(p[p.length - 1]); p = q;
  }
  return p;
};

// env: { RAD, rivers [{pts, w} in miles], roads [{pts} in miles], main {x, y} or null,
//        places [{x, y, ...}] to be joined up (each gets trackDir), wetVal(u, v) (the
//        waterline exactly), isWet(u, v) (the district's own grid), anyWater }
// Returns { tracks: [polyline in miles], fords: [{ x, y, w (metres), kind }] }.
export function layTracks(world, i, env) {
  const DG = districtsOf(world);
  const { RAD, rivers, roads, main, places, wetVal, isWet, anyWater } = env;
  const hx = DG.list[i], ground = makeGround(world.terrain, world.seed), going = makeNoise(makeRng(`${world.seed}:going`));
  const TN = Math.ceil((2 * RAD) / TS), NN = TN * TN;
  const ux = (c) => -RAD + ((c % TN) + 0.5) * TS, vy = (c) => -RAD + (((c / TN) | 0) + 0.5) * TS;
  const cellAt = (u, v) => { const x = Math.floor((u + RAD) / TS), y = Math.floor((v + RAD) / TS); return x < 0 || y < 0 || x >= TN || y >= TN ? -1 : y * TN + x; };
  // (Inside the district, or within so far of its bound: places/districts.js.)
  const inside = env.inside;

  // ---- Rivers as lines, in buckets half a mile square.
  const BS = 0.5, bk = (u, v) => Math.floor((u + 40) / BS) + Math.floor((v + 40) / BS) * 256, buckets = new Map(), piece = [];
  for (const r of rivers) for (let k = 0; k < r.pts.length - 1; k += 3) {
    const a = r.pts[k], b = r.pts[Math.min(r.pts.length - 1, k + 3)], id = piece.length;
    piece.push([a[0], a[1], b[0], b[1], r.w]);
    for (let v = Math.min(a[1], b[1]); v <= Math.max(a[1], b[1]) + BS; v += BS) for (let u = Math.min(a[0], b[0]); u <= Math.max(a[0], b[0]) + BS; u += BS) {
      const q = bk(Math.min(u, Math.max(a[0], b[0])), Math.min(v, Math.max(a[1], b[1])));
      let L = buckets.get(q);
      if (!L) buckets.set(q, (L = []));
      if (L[L.length - 1] !== id) L.push(id);
    }
  }
  // Distance from a spot to the nearest river's water, in miles (under 0 is in it).
  const gapR = (u, v) => {
    let best = Infinity;
    for (let dv = -BS; dv <= BS; dv += BS) for (let du = -BS; du <= BS; du += BS) for (const id of buckets.get(bk(u + du, v + dv)) || []) {
      const p = piece[id], dx = p[2] - p[0], dy = p[3] - p[1], L2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((u - p[0]) * dx + (v - p[1]) * dy) / L2)), d = Math.hypot(u - p[0] - t * dx, v - p[1] - t * dy) - p[4] / 2;
      if (d < best) best = d;
    }
    return best;
  };
  const stamp = new Int32Array(piece.length);
  let mark = 0;
  const crossR = (ax, ay, bx, by) => {
    let out = null;
    mark++;
    const rx = bx - ax, ry = by - ay;
    for (let v = Math.min(ay, by); v <= Math.max(ay, by) + BS; v += BS) for (let u = Math.min(ax, bx); u <= Math.max(ax, bx) + BS; u += BS) for (const id of buckets.get(bk(Math.min(u, Math.max(ax, bx)), Math.min(v, Math.max(ay, by)))) || []) {
      if (stamp[id] === mark) continue;
      stamp[id] = mark;
      const p = piece[id], sx = p[2] - p[0], sy = p[3] - p[1], den = rx * sy - ry * sx;
      if (Math.abs(den) < 1e-12) continue;
      const t = ((p[0] - ax) * sy - (p[1] - ay) * sx) / den, w = ((p[0] - ax) * ry - (p[1] - ay) * rx) / den;
      if (t < 0 || t >= 1 || w < 0 || w >= 1) continue;
      (out || (out = [])).push({ x: ax + rx * t, y: ay + ry * t, w: p[4] * M });
    }
    return out;
  };

  // ---- The ground, looked at as it is needed: 1 open, 2 soft ground by a river, 3 no way.
  // rn marks nodes with a river within a third of a mile (only steps from those can cross).
  const st = new Uint8Array(NN), rn = new Uint8Array(NN), hgt = new Float32Array(NN), kc = new Float32Array(NN);
  const look = (c) => {
    if (st[c]) return st[c];
    const u = ux(c), v = vy(c);
    let s = 1;
    if (!inside(u, v, 0.2) || isWet(u, v) || (anyWater && wetVal(u, v) > 0.45)) s = 3;
    else {
      const g = rivers.length ? gapR(u, v) : Infinity;
      if (g < 0.3) rn[c] = 1;
      if (g < 0.012) s = 3;
      else {
        if (g < 0.08) s = 2;
        const wx = hx.x + u / MI, wy = hx.y + v / MI;
        hgt[c] = ground.metres(wx, wy);
        kc[c] = (1 + 0.5 * (going.fbm(wx / 3.1, wy / 3.1, 2) - 0.5) + 0.6 * (going.noise(wx / 0.37 + 9, wy / 0.37) - 0.5)) * (s === 2 ? 1.6 : 1);
      }
    }
    return (st[c] = s);
  };
  // Where a lane passes within a grid cell: a little off its middle, away from water.
  const pos = (c) => {
    const u = ux(c), v = vy(c);
    if (look(c) !== 1) return [u, v];
    const r3 = (x) => Math.round(x * 1000) / 1000;
    return [r3(u + (going.noise(u * 9.1 + hx.x, v * 9.1) - 0.5) * 0.07), r3(v + (going.noise(u * 9.1, v * 9.1 + hx.y) - 0.5) * 0.07)];
  };

  // ---- The ways already there: the town, the roads, and the way out of a roadless district.
  const way = new Uint8Array(NN), owner = new Int32Array(NN).fill(-1), wayPt = new Map();
  const fix = (u, v) => { const c = cellAt(u, v); if (c < 0) return; const b = wayPt.get(c), d = Math.hypot(u - ux(c), v - vy(c)); if (!way[c] || d < b.d) { way[c] = 1; wayPt.set(c, { p: [u, v], d }); } };
  for (const r of roads) for (let k = 1; k < r.pts.length; k++) {
    const [ax, ay] = r.pts[k - 1], [bx, by] = r.pts[k], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 0.03));
    for (let q = 0; q <= n; q++) { const u = ax + ((bx - ax) * q) / n, v = ay + ((by - ay) * q) / n; if (inside(u, v, 0.2)) fix(u, v); }
  }
  if (main) { const c = cellAt(main.x, main.y); if (c >= 0) { way[c] = 1; wayPt.set(c, { p: [main.x, main.y], d: -1 }); } }
  const local = (g) => [(g[0] - hx.x) * MI, (g[1] - hx.y) * MI];
  const out = trackOutlet(world, i), gateOut = out >= 0 && carriesTracks(world, i) ? gateway(world, i, out) : null;
  if (gateOut) { const [u, v] = local(gateOut), c = cellAt(u, v); if (c >= 0) { way[c] = 1; wayPt.set(c, { p: [u, v], d: -1 }); } }
  // Lanes coming in from roadless districts beyond are carried on from the bound.
  const todo = places.map((p) => ({ x: p.x, y: p.y, place: p }));
  for (const n of hx.nb) {
    if (trackOutlet(world, n) !== i || !carriesTracks(world, n)) continue;
    const g = gateway(world, n, i);
    if (g) { const [u, v] = local(g); todo.push({ x: u, y: v, gate: true }); }
  }
  // Neighbouring districts are joined by a lane where both are peopled: it passes their
  // bound at the same point whichever side asks, and each side carries it on to the nearest
  // way it has. (Not across every bound: over 'share' of them. data/setting.json, districts.lanes.)
  for (const n of hx.nb) {
    if (!joined(world, i, n)) continue;
    const g = gateway(world, n, i);
    if (!g) continue;
    const [u, v] = local(g);
    if (!todo.some((t) => t.gate && Math.hypot(t.x - u, t.y - v) < 0.01)) todo.push({ x: u, y: v, gate: true });
  }
  if (!todo.length) return { tracks: [], fords: [] };
  let any = false;
  for (let c = 0; c < NN && !any; c++) any = way[c] === 1;
  // (Where there is no road and no village, a lane coming in goes to the nearest farm.)
  const steading = () => (env.farms || []).filter((f) => { const c = cellAt(f.x, f.y); return c >= 0 && look(c) !== 3; }).sort((p, q) => Math.hypot(p.x - todo[0].x, p.y - todo[0].y) - Math.hypot(q.x - todo[0].x, q.y - todo[0].y))[0];
  if (!any) { const p = todo.find((t) => t.place) || steading() || todo[0], c = cellAt(p.x, p.y); if (c >= 0) { way[c] = 1; wayPt.set(c, { p: [p.x, p.y], d: -1 }); } }
  // Nearest first, so the far ones join the near ones' lanes.
  const ways = [];
  for (let c = 0; c < NN; c++) if (way[c]) ways.push(wayPt.get(c).p);
  const reach = (t) => { let b = Infinity; for (const w of ways) b = Math.min(b, Math.hypot(w[0] - t.x, w[1] - t.y)); return b; };
  todo.forEach((t) => (t.d = reach(t)));
  todo.sort((a, b) => a.d - b.d);

  // Crossings there already (the roads' own bridges, fords and ferries), in miles.
  const xs = (world.crossings || []).map((c) => local([c.x, c.y])).filter(([u, v]) => Math.abs(u) < RAD && Math.abs(v) < RAD);
  const fords = [];
  const ford = (q) => {
    for (const x of xs) if (Math.hypot(x[0] - q.x, x[1] - q.y) < 0.12) return 0.15;
    return q.w <= 20 ? 0.8 : q.w <= 45 ? 2.5 : 14;
  };

  // ---- Each place in turn: the cheapest way to any way there is.
  const DX = [], DY = [], DL = [];
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    if ((!dx && !dy) || Math.abs(dx) + Math.abs(dy) === 4 || ((Math.abs(dx) === 2 || Math.abs(dy) === 2) && dx % 2 === 0 && dy % 2 === 0)) continue;
    DX.push(dx); DY.push(dy); DL.push(Math.hypot(dx, dy) * TS);
  }
  const dist = new Float32Array(NN), prev = new Int32Array(NN), seen = new Int32Array(NN), done = new Int32Array(NN);
  let run = 0;
  // A binary heap of (cost, cell) in typed arrays.
  let hc = new Float32Array(4096), hn = new Int32Array(4096), hs = 0;
  const push = (d, c) => {
    if (hs === hc.length) { const a = new Float32Array(hs * 2), b = new Int32Array(hs * 2); a.set(hc); b.set(hn); hc = a; hn = b; }
    let k = hs++;
    while (k > 0) { const p = (k - 1) >> 1; if (hc[p] <= d) break; hc[k] = hc[p]; hn[k] = hn[p]; k = p; }
    hc[k] = d; hn[k] = c;
  };
  const pop = () => {
    const top = hn[0], d = hc[--hs], c = hn[hs];
    let k = 0;
    for (;;) { let m = 2 * k + 1; if (m >= hs) break; if (m + 1 < hs && hc[m + 1] < hc[m]) m++; if (hc[m] >= d) break; hc[k] = hc[m]; hn[k] = hn[m]; k = m; }
    hc[k] = d; hn[k] = c;
    return top;
  };
  const raw = []; // each lane: { pts, cells (the grid cell of each point, or -1), pins }
  for (const t of todo) {
    let cs = cellAt(t.x, t.y);
    if (cs < 0) continue;
    if (way[cs]) { // already on a way: a village beside the road needs no lane
      if (t.place) t.place.onWay = true;
      continue;
    }
    if (look(cs) === 3) { // a place at the water's edge: start from the nearest firm ground
      let best = -1, bd = Infinity;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const c = cs + dy * TN + dx; if (c >= 0 && c < NN && look(c) !== 3) { const d = Math.hypot(ux(c) - t.x, vy(c) - t.y); if (d < bd) { bd = d; best = c; } } }
      if (best < 0) continue;
      cs = best;
    }
    run++; hs = 0;
    dist[cs] = 0; seen[cs] = run; prev[cs] = -1; push(0, cs);
    let found = -1;
    while (hs) {
      const d = hc[0], c = pop();
      if (done[c] === run) continue;
      done[c] = run;
      if (way[c]) { found = c; break; }
      const cx = c % TN, cy = (c / TN) | 0, au = ux(c), av = vy(c), sa = look(c);
      for (let q = 0; q < 16; q++) {
        const nx = cx + DX[q], ny = cy + DY[q];
        if (nx < 0 || ny < 0 || nx >= TN || ny >= TN) continue;
        const n = ny * TN + nx;
        if (done[n] === run) continue;
        const sb = way[n] ? look(n) || 1 : look(n);
        if (sb === 3 && !way[n]) continue;
        const len = DL[q];
        if (anyWater && len > TS * 1.5 && isWet(au + DX[q] * TS * 0.5, av + DY[q] * TS * 0.5)) continue;
        const g = sb === 3 || sa === 3 ? 0 : Math.abs(hgt[n] - hgt[c]) / (len * M);
        let cost = len * 0.5 * ((kc[c] || 1) + (way[n] ? WAY : kc[n] || 1)) * (g <= CRIT ? 1 + (g / CRIT) * (g / CRIT) : (2 * g) / CRIT);
        if (rn[c] || rn[n]) { const X = crossR(au, av, au + DX[q] * TS, av + DY[q] * TS); if (X) for (const x of X) cost += ford(x); }
        const nd = d + cost;
        if (seen[n] !== run || nd < dist[n]) { seen[n] = run; dist[n] = nd; prev[n] = c; push(nd, n); }
      }
    }
    if (found < 0) continue;
    const cells = [];
    for (let c = found; c !== -1; c = prev[c]) cells.push(c);
    cells.reverse(); // from the place to the way it joins
    const ti = raw.length, pts = [[t.x, t.y]], at = [-1];
    for (let k = 1; k < cells.length - 1; k++) { pts.push(pos(cells[k])); at.push(cells[k]); }
    const join = wayPt.get(found).p;
    if (owner[found] >= 0) raw[owner[found]].pins.add(found);
    pts.push(join); at.push(-1);
    raw.push({ pts, at, pins: new Set(), place: t.place });
    // The lane is a way from now on, and its fords are there for the next to use.
    cells.forEach((c, k) => { if (k === cells.length - 1 || way[c]) return; way[c] = 1; owner[c] = ti; wayPt.set(c, { p: k === 0 ? [t.x, t.y] : pts[k], d: 0 }); });
    for (let k = 1; k < pts.length; k++) {
      const X = rivers.length ? crossR(pts[k - 1][0], pts[k - 1][1], pts[k][0], pts[k][1]) : null;
      if (X) for (const x of X) { if (xs.some((o) => Math.hypot(o[0] - x.x, o[1] - x.y) < 0.12)) continue; xs.push([x.x, x.y]); fords.push({ x: Math.round(x.x * 1000) / 1000, y: Math.round(x.y * 1000) / 1000, w: Math.round(x.w), a: Math.round(Math.atan2(pts[k][1] - pts[k - 1][1], pts[k][0] - pts[k - 1][0]) * 100) / 100, kind: x.w <= 45 ? 'ford' : 'ferry' }); }
    }
  }

  // ---- Round the corners, but keep the points where one lane joins another.
  const tracks = [];
  for (const t of raw) {
    let line = [], piece2 = [t.pts[0]];
    // (A stretch between two fixed points that is a single long stride does not run ruler
    // straight: it goes by the ground half way along.)
    const flush = () => {
      if (piece2.length === 2 && Math.hypot(piece2[1][0] - piece2[0][0], piece2[1][1] - piece2[0][1]) > TS * 2) {
        const c = cellAt((piece2[0][0] + piece2[1][0]) / 2, (piece2[0][1] + piece2[1][1]) / 2);
        if (c >= 0 && look(c) !== 3) piece2 = [piece2[0], pos(c), piece2[1]];
      }
      const p = piece2.length > 2 ? chaikin(piece2, 2) : piece2; line = line.concat(line.length ? p.slice(1) : p);
    };
    for (let k = 1; k < t.pts.length; k++) {
      piece2.push(t.pts[k]);
      if (k < t.pts.length - 1 && t.pins.has(t.at[k])) { flush(); piece2 = [t.pts[k]]; }
    }
    flush();
    line = line.map(([u, v], k) => (k === 0 || k === line.length - 1 ? [u, v] : [Math.round(u * 1000) / 1000, Math.round(v * 1000) / 1000]));
    tracks.push(line);
    if (t.place && line.length > 1) { const q = line[Math.min(line.length - 1, 4)]; t.place.trackDir = Math.atan2(q[1] - t.place.y, q[0] - t.place.x); }
  }
  return { tracks, fords };
}
