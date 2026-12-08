// A single 12-mile hex in detail, built only when someone opens it.
//
// The land comes from the world terrain under the hex, sampled finely and roughened
// with local relief; rivers and coasts follow the world's. On it go the hex's own
// settlement (from the world), and everything else 12 miles has room for: the villages,
// hamlets, estates or homesteads its people live in (from the world's population and
// countryside pattern), tracks between them, fields, ruins and landmarks.
// Nothing here is named until it is clicked.
import { makeRng } from '../gen/rng.js';
import { makeNoise } from '../gen/noise.js';
import { HEX, neighbors } from '../gen/hexgrid.js';
import { cellBiome } from '../gen/terrain.js';
import { exploreHex } from '../gen/hexcrawl.js';
import { makeSampler } from '../gen/sample.js';

export const MI = 12 / (HEX * Math.sqrt(3)); // miles per world map unit
export const HEX_R = 12 / Math.sqrt(3); // corner radius of a 12-mile hex, in miles
const RES = 0.06; // miles per cell
// Round off a polyline's corners (Chaikin), keeping its ends.
function smooth(pts, n = 2) {
  for (let k = 0; k < n; k++) {
    const out = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
      out.push([ax * 0.75 + bx * 0.25, ay * 0.75 + by * 0.25], [ax * 0.25 + bx * 0.75, ay * 0.25 + by * 0.75]);
    }
    out.push(pts[pts.length - 1]);
    pts = out;
  }
  return pts;
}

export function inHex(x, y) {
  // Pointy-top hex, 12 miles flat-to-flat (x), centred on (0,0).
  const ax = Math.abs(x), ay = Math.abs(y);
  return ax <= 6 && ay <= HEX_R - ax / Math.sqrt(3);
}

export function generateHexMap(world, i) {
  const hx = world.hexes[i];
  const T = world.terrain;
  const rng = makeRng(`${world.seed}:hexmap:${i}`);
  const nz = makeNoise(rng);
  const RAD = HEX_R + 2.2; // include a margin of the neighbouring land
  const N = Math.ceil((2 * RAD) / RES);
  const toWorld = (u, v) => [hx.x + u / MI, hx.y + v / MI];
  const at = makeSampler(T);
  const sample = (arr, wx, wy) => at(wx, wy)(arr);

  // ---- Land
  const elev = new Float32Array(N * N), water = new Uint8Array(N * N), biome = new Array(N * N), rainA = new Float32Array(N * N), tempA = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = -RAD + (x + 0.5) * RES, v = -RAD + (y + 0.5) * RES;
    const [wx, wy] = toWorld(u, v);
    const e = sample(T.elev, wx, wy);
    const wf = sample(T.water, wx, wy) + (nz.fbm(u / 0.9 + 50, v / 0.9 + 50, 4) - 0.5) * 0.55;
    const k = y * N + x;
    const isWater = wf > 0.5;
    water[k] = isWater ? 1 : 0;
    const relief = (nz.fbm(u / 1.6, v / 1.6, 5) - 0.5) * (0.05 + Math.max(0, e) * 0.35);
    elev[k] = isWater ? Math.min(-0.01, e) : Math.max(0.002, e + relief);
    rainA[k] = sample(T.rain, wx, wy) + (nz.noise(u / 0.7, v / 0.7) - 0.5) * 0.12; tempA[k] = sample(T.temp, wx, wy);
    biome[k] = isWater ? null : cellBiome(elev[k], rainA[k], tempA[k]);
  }
  const cellAt = (u, v) => {
    const x = Math.floor((u + RAD) / RES), y = Math.floor((v + RAD) / RES);
    return x < 0 || y < 0 || x >= N || y >= N ? -1 : y * N + x;
  };
  const isWet = (u, v) => { const k = cellAt(u, v); return k < 0 || water[k] === 1; };

  // ---- Rivers: the world's river segments near the hex, given a meander.
  // Segments are joined into whole rivers first, so the bends run on through the joins.
  const rivers = [];
  const segs = [];
  for (const [x1, y1, x2, y2, a] of T.rivers) {
    const u1 = (x1 - hx.x) * MI, v1 = (y1 - hx.y) * MI, u2 = (x2 - hx.x) * MI, v2 = (y2 - hx.y) * MI;
    if (Math.min(Math.hypot(u1, v1), Math.hypot(u2, v2)) > RAD + 3) continue;
    segs.push({ u1, v1, u2, v2, a });
  }
  const key = (u, v) => `${Math.round(u * 20)},${Math.round(v * 20)}`;
  const byStart = new Map(), ends = new Set();
  for (const g of segs) { byStart.set(key(g.u1, g.v1), g); ends.add(key(g.u2, g.v2)); }
  const used = new Set();
  const heads = segs.filter((g) => !ends.has(key(g.u1, g.v1))).concat(segs);
  for (const h of heads) {
    if (used.has(h)) continue;
    const chain = [];
    for (let g = h; g && !used.has(g); g = byStart.get(key(g.u2, g.v2))) { used.add(g); chain.push(g); }
    const raw = [[chain[0].u1, chain[0].v1]];
    let w = 0;
    for (const g of chain) {
      for (let k = 1; k <= 4; k++) {
        const t = k / 4, mu = g.u1 + (g.u2 - g.u1) * t, mv = g.v1 + (g.v2 - g.v1) * t;
        const L = Math.hypot(g.u2 - g.u1, g.v2 - g.v1) || 1;
        const off = k === 4 ? 0 : (nz.fbm(mu / 1.1 + 11, mv / 1.1, 3) - 0.5) * 1.4;
        raw.push([mu - ((g.v2 - g.v1) / L) * off, mv + ((g.u2 - g.u1) / L) * off]);
      }
      w = Math.max(w, Math.min(0.08, 0.008 + Math.sqrt(g.a) * 0.006)); // miles: a brook ~15 m, a great river ~130 m
    }
    rivers.push({ pts: smooth(raw, 3), w });
  }
  const distToRiver = (u, v) => {
    let best = Infinity, dir = 0, side = 1, px = 0, py = 0, w = 0;
    for (const r of rivers) for (let k = 1; k < r.pts.length; k++) {
      const [ax, ay] = r.pts[k - 1], [bx, by] = r.pts[k];
      const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((u - ax) * dx + (v - ay) * dy) / L2));
      const d = Math.hypot(u - ax - t * dx, v - ay - t * dy);
      if (d < best) { best = d; w = r.w; dir = Math.atan2(dy, dx); px = ax + t * dx; py = ay + t * dy; side = Math.sign(-(u - ax) * dy / Math.sqrt(L2) + (v - ay) * dx / Math.sqrt(L2)) || 1; }
    }
    return { d: best, dir, side, px, py, w };
  };
  // Direction to open water from a point (within about a mile), or null.
  const waterDir = (u, v, R = 1.3) => {
    let sx = 0, sy = 0;
    for (let k = 0; k < 64; k++) {
      const a = (k / 64) * Math.PI * 2;
      for (let r = 0.15; r <= R; r += 0.15) if (isWet(u + Math.cos(a) * r, v + Math.sin(a) * r)) { sx += Math.cos(a) / r; sy += Math.sin(a) / r; break; }
    }
    return sx || sy ? Math.atan2(sy, sx) : null;
  };

  // Where a place's river and shore lie, in metres from it, so its own map can put them
  // exactly where the hex map has them.
  const M = 1609.34;
  const siteWater = (it, riverMax) => {
    const r = rivers.length ? distToRiver(it.x, it.y) : { d: Infinity };
    if (r.d < riverMax) {
      it.riverDir = r.dir; it.riverSide = r.side;
      const ux = Math.cos(r.dir), uy = Math.sin(r.dir);
      it.riverOff = (-(r.px - it.x) * uy + (r.py - it.y) * ux) * M; // river's offset across its own direction
      it.riverW = r.w * M;
    }
    it.coastDir = waterDir(it.x, it.y, riverMax > 1 ? 1.2 : 0.6);
    if (it.coastDir != null) {
      let d = 0;
      while (d < 2 && !isWet(it.x + Math.cos(it.coastDir) * d, it.y + Math.sin(it.coastDir) * d)) d += 0.01;
      it.shoreDist = d * M;
    }
  };

  // ---- The hex's own settlement, sited where its reason for being is.
  const items = [];
  const S = hx.settlement >= 0 ? world.settlements[hx.settlement] : null;
  let main = null;
  if (S) {
    let best = null, bs = -Infinity;
    for (let k = 0; k < 400; k++) {
      const u = rng.range(-4.5, 4.5), v = rng.range(-4.5, 4.5);
      if (!inHex(u, v) || isWet(u, v)) continue;
      let sc = -Math.hypot(u, v) * 0.15;
      if (S.river) { const r = distToRiver(u, v); sc -= Math.abs(r.d - 0.1) * 4; }
      if (S.coastal || S.lakeside) { const wd = waterDir(u, v, 0.35); sc += wd != null ? 1.5 : waterDir(u, v, 0.8) != null ? 0.5 : -1; }
      if (sc > bs) { bs = sc; best = [u, v]; }
    }
    if (best) {
      main = { kind: 'main', sid: S.id, x: best[0], y: best[1] };
      // Town maps take their water from here, so the two always agree.
      siteWater(main, 1.5);
      items.push(main);
    }
  }
  if (hx.ruin != null) {
    for (let k = 0; k < 60; k++) {
      const u = rng.range(-4.5, 4.5), v = rng.range(-4.5, 4.5);
      if (!inHex(u, v) || isWet(u, v)) continue;
      if (main && Math.hypot(u - main.x, v - main.y) < (world.ruins[hx.ruin].beside != null ? 0.6 : 1.5)) continue;
      items.push({ kind: 'ruin', ruin: hx.ruin, x: u, y: v });
      break;
    }
  }
  const ex = exploreHex(world, hx);
  for (const [kind, data] of [['feature', ex.feature], ['landmark', ex.landmark]]) {
    if (!data) continue;
    for (let k = 0; k < 60; k++) {
      const u = rng.range(-5, 5), v = rng.range(-5, 5);
      if (!inHex(u, v) || isWet(u, v)) continue;
      items.push({ kind, x: u, y: v, data });
      break;
    }
  }

  // ---- Roads: the world's roads, along the same lines on the land as on the world map.
  // Near the settlement they bend to meet it where the hex map has put it.
  const roads = [];
  const kindOf = (r) => (r.ancient ? (r.kept ? 'imperial road' : 'overgrown imperial road') : r.long ? 'long road' : 'cart track');
  const reach = (RAD + 1) / MI;
  for (const r of world.roads) {
    if (!r.path.includes(i)) {
      // A road that only clips the hex still shows if its line passes through.
      if (!r.pts || !r.pts.some(([x, y]) => Math.hypot(x - hx.x, y - hx.y) < reach)) continue;
    }
    const src = r.pts || r.path.map((k) => [world.hexes[k].x, world.hexes[k].y]);
    const local = src.map(([x, y]) => [(x - hx.x) * MI, (y - hx.y) * MI]);
    // Keep the part near this hex (one point either side so it runs off the edge).
    let pts = [];
    local.forEach((p, k) => {
      const near = Math.hypot(p[0], p[1]) < RAD + 1;
      const nextNear = k + 1 < local.length && Math.hypot(local[k + 1][0], local[k + 1][1]) < RAD + 1;
      const prevNear = k > 0 && Math.hypot(local[k - 1][0], local[k - 1][1]) < RAD + 1;
      if (near || nextNear || prevNear) pts.push(p.slice());
    });
    if (pts.length < 2) continue;
    // Through the settlement: pull the line near the hex centre over to where it stands.
    if (main && r.path.includes(i)) {
      for (const p of pts) {
        const d = Math.hypot(p[0], p[1]), w = Math.max(0, 1 - d / 3.5);
        p[0] += main.x * w; p[1] += main.y * w;
      }
    }
    // A touch of wander at the scale the world map can't show.
    pts = pts.map(([x, y]) => [x + (nz.noise(x / 0.9 + 3, y / 0.9) - 0.5) * 0.18, y + (nz.noise(x / 0.9, y / 0.9 + 7) - 0.5) * 0.18]);
    roads.push({ pts: smooth(pts, 2), kind: kindOf(r) });
  }

  // ---- Countryside: as many places as the land's people need, of the local kind.
  const pattern = hx.pattern || 'nucleated';
  const pop = hx.ruralPop || 0;
  const plan = hx.servedBy < 0 ? { kind: 'farm', n: Math.min(30, Math.round(pop / 10)), gap: 0.5 }
    : { nucleated: { kind: 'village', n: Math.min(30, Math.round(pop / 300)), gap: 1.6 },
      hamlets: { kind: 'hamlet', n: Math.min(45, Math.round(pop / 60)), gap: 0.8 },
      estates: { kind: 'estate', n: Math.min(22, Math.round(pop / 400)), gap: 1.7 },
      homesteads: { kind: 'farm', n: Math.min(260, Math.round(pop / 30)), gap: 0.33 } }[pattern];
  const GOOD = { plains: 3, grass: 2.5, beach: 1, forest: 1, hills: 0.8, swamp: 0.3, tundra: 0.3, desert: 0.1, mountain: 0.05, snow: 0 };
  const placed = [];
  for (let tries = 0; tries < plan.n * 40 && placed.length < plan.n; tries++) {
    const u = rng.range(-6, 6), v = rng.range(-HEX_R, HEX_R);
    if (!inHex(u, v) || isWet(u, v)) continue;
    const k = cellAt(u, v);
    const g = GOOD[biome[k]] || 0;
    const rv = rivers.length ? distToRiver(u, v).d : 9;
    if (rng.next() * 3 > g + (rv < 0.6 ? 1 : 0)) continue;
    if (main && Math.hypot(u - main.x, v - main.y) < 1.1) continue;
    if (placed.some((p) => Math.hypot(p.x - u, p.y - v) < plan.gap)) continue;
    if (items.some((p) => p.kind !== 'main' && Math.hypot(p.x - u, p.y - v) < 0.4)) continue;
    const it = { kind: plan.kind, x: u, y: v, seed: `${world.seed}:hex${i}:${placed.length}`, idx: placed.length };
    placed.push(it);
    items.push(it);
  }

  // ---- Tracks: each village, hamlet or estate joins the nearest place already on the
  // network (the town, a road, or a village nearer to them).
  const tracks = [];
  const net = [];
  if (main) net.push([main.x, main.y]);
  for (const r of roads) for (const p of r.pts) net.push(p);
  if (!net.length) net.push([0, 0]);
  const linkable = placed.filter((p) => p.kind !== 'farm').sort((a, b) => Math.hypot(a.x - (main ? main.x : 0), a.y - (main ? main.y : 0)) - Math.hypot(b.x - (main ? main.x : 0), b.y - (main ? main.y : 0)));
  for (const p of linkable) {
    let best = null, bd = Infinity;
    for (const q of net) { const d = Math.hypot(q[0] - p.x, q[1] - p.y); if (d < bd) { bd = d; best = q; } }
    if (!best) continue;
    tracks.push([[p.x, p.y], best]);
    p.trackDir = Math.atan2(best[1] - p.y, best[0] - p.x);
    net.push([p.x, p.y]);
  }
  for (const p of placed) siteWater(p, 0.5);

  return { i, RAD, RES, N, elev, water, biome, rain: rainA, temp: tempA, rivers, roads, tracks, items, main, pattern, culture: hx.culture, isWet };
}
