// One district of the country in detail, built only when someone looks at it.
//
// A district is a stretch of country round a named place, or a stretch of open country
// of about the same size (places/districts.js): it comes from the land, and the hexes the
// map is read by have no part in it. The land comes from the world terrain under the
// district, sampled finely and roughened with local relief; rivers and coasts follow the
// world's. On it go the district's own named places (from the world), and everything
// else its ground has room for: the villages, hamlets, estates or homesteads its people
// live in (from the world's population and the custom of the ground), tracks between
// them, fields and ruins. Nothing here is named until it is clicked.
//
// Last of all, and shaping nothing, what the hex crawl finds in the hexes laid over this
// ground is marked where it lies (the "finds": features and landmarks).
import { TABLES } from '../gen/tables.js';
import { districtsOf } from './districts.js';
import { makeRng } from '../gen/rng.js';
import { makeNoise } from '../gen/noise.js';
import { HEX } from '../gen/hexgrid.js';
import { cellBiome } from '../gen/terrain.js';
import { exploreHex } from '../gen/hexcrawl.js';
import { makeSpline } from '../gen/ground.js';
import { makeWater } from '../render/detailtile.js';
import { streamLines } from '../gen/riverlines.js';
import { layoutFields } from './fields.js';
import { makeFertility, FERTILE } from '../gen/fertility.js';
import { FARM_DENSITY, countryAt } from '../gen/population.js';
import { layTracks } from './tracks.js';

export const MI = 12 / (HEX * Math.sqrt(3)); // miles per world map unit
export const HEX_R = 12 / Math.sqrt(3); // corner radius of a 12-mile hex, in miles (for the hexes drawn over the country)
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
  // Pointy-top hex, 12 miles flat-to-flat (x), centred on (0,0). (For drawing the hex
  // that is laid over the country; no part of the country is laid out by it.)
  const ax = Math.abs(x), ay = Math.abs(y);
  return ax <= 6 && ay <= HEX_R - ax / Math.sqrt(3);
}

// The questions a district's map answers about its ground: is this spot water, how
// fertile is it, is it the district's own. They are functions, and functions cannot be
// sent from one thread to another: a map made on another thread (places/worker.js) arrives
// without them and is given them here, read off the same numbers the map itself carries.
export function dressMap(world, hm) {
  const D = districtsOf(world).list[hm.d], fr = districtsOf(world).frame(hm.d);
  const wetness = makeWater(world.terrain, world.seed);
  const { RAD, RES, N, water } = hm, { gn, GS, soilG, easeG, sn, SS, siltG } = hm.soil;
  const cellAt = (u, v) => {
    const x = Math.floor((u + RAD) / RES), y = Math.floor((v + RAD) / RES);
    return x < 0 || y < 0 || x >= N || y >= N ? -1 : y * N + x;
  };
  const isWet = (u, v) => { const k = cellAt(u, v); return k < 0 || water[k] === 1; };
  const wetVal = (u, v) => wetness(D.x + u / MI, D.y + v / MI);
  const lerpG = (G, n, step, u, v) => {
    const fx = Math.max(0, Math.min(n - 1.001, (u + RAD) / step)), fy = Math.max(0, Math.min(n - 1.001, (v + RAD) / step));
    const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0, k = y0 * n + x0;
    return (G[k] * (1 - tx) + G[k + 1] * tx) * (1 - ty) + (G[k + n] * (1 - tx) + G[k + n + 1] * tx) * ty;
  };
  hm.isWet = isWet; hm.wetness = wetVal; hm.wetAt = (u, v) => wetVal(u, v) > 0.5;
  hm.fertAt = (u, v) => (isWet(u, v) ? 0 : Math.max(lerpG(soilG, gn, GS, u, v), lerpG(siltG, sn, SS, u, v) * lerpG(easeG, gn, GS, u, v)));
  hm.owns = fr.owns; hm.shifted = fr.shifted; hm.inside = fr.inside;
  return hm;
}
// A map as it can be sent between threads: its numbers, without its functions.
export function bareMap(hm) {
  const out = {};
  for (const [k, v] of Object.entries(hm)) if (typeof v !== 'function') out[k] = v;
  return out;
}

const SHORE_FADE = 0.25; // how far from the waterline (in the map's own measure of wetness) the land keeps its full relief
export function districtMap(world, d) {
  const DG = districtsOf(world), D = DG.list[d];
  const T = world.terrain;
  const rng = makeRng(`${world.seed}:district:${d}`);
  const nz = makeNoise(rng);
  const RAD = D.R + 2.2; // include a margin of the neighbouring land
  const N = Math.ceil((2 * RAD) / RES);
  const toWorld = (u, v) => [D.x + u / MI, D.y + v / MI];
  const wetness = makeWater(T, world.seed);
  const splines = new Map();
  const sample = (arr, wx, wy) => { let f = splines.get(arr); if (!f) splines.set(arr, (f = makeSpline(T, arr))); return f(wx, wy); };

  // The district's own ground: the points of the land nearer its middles than any other's,
  // by bounds that wander a little (places/districts.js).
  const district = DG.frame(d);
  const owns = district.owns;
  // How far inside the district's bound a point is, in miles (less than nothing: outside it).
  const KEEP = TABLES.setting.districts.keep;
  const fromBound = district.fromBound;

  // ---- Land
  // (A named place stands on dry ground by the true waterline, though it may be at the
  // water's very edge: the cell of this grid it stands in is counted land, whichever side
  // of the shore the cell's own middle falls.)
  const stand = new Set();
  for (const id of D.places) { const o = world.settlements[id]; if (o && o.x != null) stand.add(Math.floor(((o.y - D.y) * MI + RAD) / RES) * N + Math.floor(((o.x - D.x) * MI + RAD) / RES)); }
  const elev = new Float32Array(N * N), level = new Float32Array(N * N), water = new Uint8Array(N * N), biome = new Array(N * N), rainA = new Float32Array(N * N), tempA = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = -RAD + (x + 0.5) * RES, v = -RAD + (y + 0.5) * RES;
    const [wx, wy] = toWorld(u, v);
    const e = sample(T.elev, wx, wy);
    const wf = wetness(wx, wy); // the same coastline as the continent's close-up map
    const k = y * N + x;
    const isWater = wf > 0.5 && !stand.has(k);
    water[k] = isWater ? 1 : 0;
    // The district's own bumps die away toward the water, so that the land comes down to a
    // shore and does not stand over it as a bank. They die away gently and over a good way
    // (most of a mile on a steep coast, more on a flat one): over the single furlong they
    // once had, a hill two hundred metres high made a cliff of itself all along the shore,
    // and a harbour town set there had no ground it could build on (the sojourner found one
    // with fourteen houses for a thousand people).
    const shore = Math.max(0, Math.min(1, (0.5 - wf) / SHORE_FADE));
    const relief = (nz.fbm(u / 1.6, v / 1.6, 5) - 0.5) * (0.05 + Math.max(0, e) * 0.35) * shore * shore * (3 - 2 * shore);
    elev[k] = isWater ? Math.min(-0.01, e) : Math.max(0.002, e + relief);
    // The height of what you would stand or float on: the land, or the water's own
    // surface (a lake lies at its own height, not at the sea's).
    level[k] = isWater ? Math.max(0, e) : elev[k];
    rainA[k] = sample(T.rain, wx, wy) + (nz.noise(u / 0.7, v / 0.7) - 0.5) * 0.12; tempA[k] = sample(T.temp, wx, wy);
    biome[k] = isWater ? null : cellBiome(elev[k], rainA[k], tempA[k]);
  }
  const cellAt = (u, v) => {
    const x = Math.floor((u + RAD) / RES), y = Math.floor((v + RAD) / RES);
    return x < 0 || y < 0 || x >= N || y >= N ? -1 : y * N + x;
  };
  const isWet = (u, v) => { const k = cellAt(u, v); return k < 0 || water[k] === 1; };

  // ---- Rivers: the world's own river lines (the same ones the continent map draws).
  const rivers = [];
  // (And the brooks the lakes lie on: houses and fields keep off a brook as they keep off
  // a river, and a lane fords it. A wash is dry ground but for a few days a year, and is
  // not counted.)
  for (const r of streamLines(T, world.seed)) {
    const reach = (RAD + 1) / MI;
    if (r.wash || r.x1 < D.x - reach || r.x0 > D.x + reach || r.y1 < D.y - reach || r.y0 > D.y + reach) continue;
    rivers.push({ pts: r.pts.map(([x, y]) => [(x - D.x) * MI, (y - D.y) * MI]), w: r.w / 1609.34, ...(r.brook ? { brook: true } : {}) }); // miles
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
  // exactly where the country's map has them.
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

  // ---- The district's named places, each where the world put it (so it is in the same
  // place on the continent map). The greatest is its chief place; the others are places
  // of the map like it, with pages of their own: here they are joined to the ways by lanes
  // and farm the ground round them.
  const items = [];
  const S = D.settlement >= 0 ? world.settlements[D.settlement] : null;
  let main = null;
  const companions = [];
  for (const id of D.places) {
    const o = world.settlements[id];
    if (!o || o.x == null) continue;
    const it = { kind: 'main', sid: o.id, x: (o.x - D.x) * MI, y: (o.y - D.y) * MI };
    // Town maps take their water from here, so the two always agree.
    siteWater(it, 1.5);
    items.push(it);
    if (id === D.settlement) main = it; else { it.companion = true; companions.push(it); }
  }
  for (const id of D.ruins) {
    // (Where the world put it, if that is dry ground of this district; or as near as may be.)
    const R0 = world.ruins[id], r0 = [(R0.x - D.x) * MI, (R0.y - D.y) * MI];
    // (Of sixty spots about it, the nearest that will do.)
    let spot = null, off = Infinity;
    for (let k = 0; k < 60 && off > 0; k++) {
      const far = Math.min(3, k * 0.06), u = r0[0] + (k ? rng.range(-far, far) : 0), v = r0[1] + (k ? rng.range(-far, far) : 0), d = Math.hypot(u - r0[0], v - r0[1]);
      if (d >= off || !owns(u, v) || isWet(u, v)) continue;
      if (main && Math.hypot(u - main.x, v - main.y) < (R0.beside != null ? 0.6 : 1.5)) continue;
      spot = [u, v]; off = d;
    }
    if (spot) items.push({ kind: 'ruin', ruin: id, x: spot[0], y: spot[1] });
  }

  // ---- Roads: the world's roads, along the same lines on the land as on the world map.
  // Near the settlement they bend to meet it where this map has put it.
  const roads = [];
  const kindOf = (r) => (r.ancient ? (r.kept ? 'imperial road' : 'overgrown imperial road') : r.long ? 'long road' : 'cart track');
  const reach = (RAD + 1) / MI;
  for (const r of world.roads) {
    // (Any road whose line passes near: asked of the line itself.)
    const src = r.pts || r.way;
    if (!src || !src.some(([x, y]) => Math.hypot(x - D.x, y - D.y) < reach)) continue;
    const local = src.map(([x, y]) => [(x - D.x) * MI, (y - D.y) * MI]);
    // Keep the part near this district (one point either side so it runs off the edge).
    let pts = [];
    local.forEach((p, k) => {
      const near = Math.hypot(p[0], p[1]) < RAD + 1;
      const nextNear = k + 1 < local.length && Math.hypot(local[k + 1][0], local[k + 1][1]) < RAD + 1;
      const prevNear = k > 0 && Math.hypot(local[k - 1][0], local[k - 1][1]) < RAD + 1;
      if (near || nextNear || prevNear) pts.push(p.slice());
    });
    if (pts.length < 2) continue;
    roads.push({ pts, kind: kindOf(r) }); // exactly the continent map's line
  }

  // ---- Fertile ground (gen/fertility.js): the same map the world's population was
  // worked out from. The soil itself changes slowly, so it is read every quarter mile;
  // river silt lies in narrow bands, so that is read twice as finely.
  const F = makeFertility(T, world.seed);
  const GS = RES * 4, gn = Math.ceil((2 * RAD) / GS) + 2, soilG = new Float32Array(gn * gn), easeG = new Float32Array(gn * gn);
  for (let y = 0; y < gn; y++) for (let x = 0; x < gn; x++) {
    const g = F.ground(D.x + (-RAD + x * GS) / MI, D.y + (-RAD + y * GS) / MI);
    soilG[y * gn + x] = g.soil; easeG[y * gn + x] = g.ease;
  }
  const SS = RES * 2, sn = Math.ceil((2 * RAD) / SS) + 2, siltG = new Float32Array(sn * sn);
  if (rivers.length) for (let y = 0; y < sn; y++) for (let x = 0; x < sn; x++) siltG[y * sn + x] = F.silt(D.x + (-RAD + x * SS) / MI, D.y + (-RAD + y * SS) / MI);
  const lerpG = (G, n, step, u, v) => {
    const fx = Math.max(0, Math.min(n - 1.001, (u + RAD) / step)), fy = Math.max(0, Math.min(n - 1.001, (v + RAD) / step));
    const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0, k = y0 * n + x0;
    return (G[k] * (1 - tx) + G[k + 1] * tx) * (1 - ty) + (G[k + n] * (1 - tx) + G[k + n + 1] * tx) * ty;
  };
  // How fertile a spot is, 0 to 1; FERTILE and over is ground worth ploughing.
  const fertAt = (u, v) => (isWet(u, v) ? 0 : Math.max(lerpG(soilG, gn, GS, u, v), lerpG(siltG, sn, SS, u, v) * lerpG(easeG, gn, GS, u, v)));
  // Every spot of fertile ground in the district, an eighth of a mile apart.
  const fertileSpots = [];
  const EXT = Math.ceil(D.R / SS) * SS;
  for (let v = -EXT; v <= EXT; v += SS) for (let u = -EXT; u <= EXT; u += SS) if (owns(u, v) && fertAt(u, v) >= FERTILE) fertileSpots.push([u, v]);
  const fertileSqMi = fertileSpots.length * SS * SS;

  // ---- Countryside: places stand where the land within a walk can feed them. A village
  // needs about a square mile of plough-land inside a mile (150 people at four acres a
  // head; fields further off are not worth the walk: Chisholm's rule), and grows to
  // some 500 where there is more. A pocket of good ground too small for that, and too
  // far from any village to be worked from it, has a hamlet; elsewhere people live in
  // hamlets or on single farms by custom (the ground's own); and where there is no
  // good ground at all, a few herders. Each place takes the ground nearest it, so the
  // next must find its own: how many places a district holds is what its land allows.
  const pattern = D.pattern || 'nucleated';
  const pop = D.ruralPop || 0;
  // (How people settle, and whether a market reaches them, is read off the land for each
  // piece of ground and not taken for the whole district: gen/population.js, countryAt. So
  // where villages give way to lone farms is a line across the country, not a bound.)
  const SPOT = SS * SS, densityOf = (g) => (g === 'homesteads' ? FARM_DENSITY.homesteads : FARM_DENSITY.villages), perSqMi = densityOf(pattern);
  const groupAt = (u, v) => { const c = countryAt(world, D.x + u / MI, D.y + v / MI); return !c ? (D.servedBy < 0 ? 'unserved' : pattern) : c.served < 0 ? 'unserved' : c.custom || pattern; };
  const ORDERS = { nucleated: ['village', 'outlier'], estates: ['estate', 'outlier'], hamlets: ['hamlet'], homesteads: ['farm'], unserved: ['farm'] };
  const sortsOf = (g) => ORDERS[g] || ORDERS.nucleated;
  const claimed = new Uint8Array(fertileSpots.length), fhash = new Map();
  const fbk = (u, v) => Math.floor((u + 32) / 0.5) + Math.floor((v + 32) / 0.5) * 256;
  fertileSpots.forEach(([u, v], k) => { const q = fbk(u, v); if (!fhash.has(q)) fhash.set(q, []); fhash.get(q).push(k); });
  // Unclaimed fertile spots within r miles of a spot, as [distance, index].
  const landNear = (u, v, r) => {
    const out = [];
    for (let dv = -Math.ceil(r / 0.5) * 0.5; dv <= r + 0.5; dv += 0.5) for (let du = -Math.ceil(r / 0.5) * 0.5; du <= r + 0.5; du += 0.5) for (const k of fhash.get(fbk(u + du, v + dv)) || []) {
      if (claimed[k]) continue;
      const d = Math.hypot(fertileSpots[k][0] - u, fertileSpots[k][1] - v);
      if (d <= r) out.push([d, k]);
    }
    return out;
  };
  // A place takes the nearest ground for so many people; returns how many it can feed.
  const take = (u, v, r, people, per = perSqMi) => {
    const list = landNear(u, v, r).sort((a, b) => a[0] - b[0]), want = Math.ceil(people / per / SPOT);
    let n = 0;
    for (const [, k] of list) { if (n >= want) break; claimed[k] = 1; n++; }
    return Math.round(n * SPOT * per);
  };
  // The district's own town or village farms the ground round it first.
  if (main) take(main.x, main.y, 1.8, S.tier === 'village' ? S.pop : Math.min(900, S.pop * 0.25));
  for (const o of companions) take(o.x, o.y, 1.2, Math.min(500, world.settlements[o.sid].pop));
  //         walk to the fields, fewest and most people, room between places, room from the town, spots tried
  const SORTS = {
    village: { kind: 'village', reach: 1.0, min: 150, max: 500, gap: 1.2, clear: 1.2, tries: 100, need: 0.3, most: 30 },
    estate: { kind: 'estate', reach: 0.8, min: 40, max: 160, gap: 1.1, clear: 1.2, tries: 80, need: 0.3, most: 22 },
    hamlet: { kind: 'hamlet', reach: 0.5, min: 20, max: 60, gap: 0.7, clear: 0.9, tries: 30, need: 0, most: 36 },
    // Where people live in villages or on estates, a hamlet is an outlier: a pocket of
    // good ground too far from any village to be worked from it.
    outlier: { kind: 'hamlet', reach: 0.5, min: 30, max: 60, gap: 0.7, clear: 1.2, tries: 30, need: 0, most: 4, far: 1.3 },
    farm: { kind: 'farm', reach: 0.25, min: 6, max: 22, gap: 0.3, clear: 0.5, tries: 8, need: FERTILE, most: 140 },
  };
  // Is there a river within about half a mile? (Roughly: by half-mile squares.)
  const rivSq = new Set();
  for (const r of rivers) for (const [u, v] of r.pts) rivSq.add(fbk(u, v));
  const byRiver = (u, v) => rivSq.has(fbk(u, v)) || rivSq.has(fbk(u + 0.35, v)) || rivSq.has(fbk(u - 0.35, v)) || rivSq.has(fbk(u, v + 0.35)) || rivSq.has(fbk(u, v - 0.35));
  const placed = [];
  const room = (u, v, gap, clear) => {
    if (!owns(u, v) || isWet(u, v) || wetness(D.x + u / MI, D.y + v / MI) > 0.46) return false; // clear of the true waterline
    // (A district does not know what its neighbour has put on the other side of their
    // bound, so each keeps a part of its room back from it: two villages either side of a
    // bound are then no nearer than villages are anywhere. data/setting.json, districts.keep.)
    if (fromBound(u, v) < gap * KEEP) return false;
    if (main && Math.hypot(u - main.x, v - main.y) < clear) return false;
    if (companions.some((o) => Math.hypot(u - o.x, v - o.y) < Math.min(clear, 0.9))) return false;
    if (placed.some((p) => Math.hypot(p.x - u, p.y - v) < Math.min(gap, p.gap))) return false;
    if (items.some((p) => p.kind !== 'main' && !p.seed && Math.hypot(p.x - u, p.y - v) < 0.4)) return false;
    // On the bank of a river, never in it: fifty yards back from the water for the houses.
    if (rivers.length && byRiver(u, v)) { const q = distToRiver(u, v); if (q.d < q.w / 2 + 0.035) return false; }
    return true;
  };
  const put = (kind, u, v, gap, extra) => {
    const it = { kind, x: u, y: v, seed: `${world.seed}:district${d}:${placed.length}`, idx: placed.length, gap, ...extra };
    placed.push(it); items.push(it);
    return it;
  };
  // The people to be housed, by the custom of the ground that feeds them: each custom's
  // share of the good ground still free, at what that custom keeps to the square mile.
  const groupOf = fertileSpots.map(([u, v]) => groupAt(u, v)), feeds = {};
  fertileSpots.forEach((_, k) => { if (!claimed[k]) feeds[groupOf[k]] = (feeds[groupOf[k]] || 0) + SPOT * densityOf(groupOf[k]); });
  const room4 = Object.values(feeds).reduce((a, b) => a + b, 0), toHouse = Math.min(pop, Math.round(room4));
  const budget = {};
  for (const g of Object.keys(feeds)) budget[g] = room4 ? (toHouse * feeds[g]) / room4 : 0;
  const roughFolk = Math.max(0, pop - toHouse);
  for (const sort of fertileSpots.length ? ['village', 'estate', 'outlier', 'hamlet', 'farm'] : []) {
    const K = SORTS[sort], kind = K.kind, among = Object.keys(budget).filter((g) => sortsOf(g).includes(sort));
    for (let count = 0; count < K.most && among.some((g) => budget[g] >= K.min); count++) {
      let best = null;
      for (let t = 0; t < K.tries; t++) {
        const k = rng.int(0, fertileSpots.length - 1);
        if (claimed[k]) continue;
        if (!among.includes(groupOf[k])) continue;
        const u = fertileSpots[k][0] + rng.range(-0.06, 0.06), v = fertileSpots[k][1] + rng.range(-0.06, 0.06);
        // (By the custom of the very ground it would stand on, a few yards from that spot.)
        const g = groupAt(u, v), per = densityOf(g);
        if (!among.includes(g) || !(budget[g] >= K.min)) continue;
        if (!room(u, v, K.gap, K.clear) || fertAt(u, v) < K.need) continue;
        if (K.far && placed.some((p) => (p.kind === 'village' || p.kind === 'estate') && Math.hypot(p.x - u, p.y - v) < K.far)) continue;
        const land = landNear(u, v, K.reach).length * SPOT * per; // people the ground in reach can feed
        if (land < K.min) continue;
        let score = Math.min(land, K.max);
        if (kind !== 'farm') {
          // Villages and hamlets keep to the valleys and the foot of the slopes, near water.
          let m = 0;
          for (let q = 0; q < 6; q++) { const a = q * 1.047, kk = cellAt(u + Math.cos(a) * 0.9, v + Math.sin(a) * 0.9); m += kk >= 0 ? Math.max(0, elev[kk]) : 0; }
          const rel = Math.max(0, elev[cellAt(u, v)]) - m / 6;
          if (rel > 0.004) score *= 1 - Math.min(0.7, rel * 100);
          if (byRiver(u, v)) score *= 1.15;
        }
        if (!best || score > best.score) best = { u, v, land, score, g, per };
      }
      if (!best) break;
      const fed = take(best.u, best.v, K.reach, Math.min(K.max, best.land, budget[best.g]), best.per);
      if (fed < K.min * 0.8) break;
      put(kind, best.u, best.v, K.gap, { pop: Math.max(K.min, kind === 'farm' ? fed : Math.round(fed / 10) * 10) });
      budget[best.g] -= fed;
    }
  }
  // Herders, woodcutters and the like on the rough ground: a few lone steadings, and
  // where the district has no other place at all, one hamlet of theirs.
  for (let got = 0, tries = 0, n = D.servedBy < 0 || main || placed.some((p) => p.kind !== 'farm') || roughFolk < 200 ? 0 : 1; got < n && tries < 160; tries++) {
    const u = rng.range(-D.R, D.R), v = rng.range(-D.R, D.R);
    if (!room(u, v, 1.6, 1.2) || fertAt(u, v) >= FERTILE || !(byRiver(u, v) || rng.chance(0.25))) continue;
    put('hamlet', u, v, 1.6, { rough: true, pop: rng.int(20, 45) });
    got++;
  }
  for (let got = 0, tries = 0, n = Math.min(6, Math.round(roughFolk / 60)); got < n && tries < n * 100; tries++) {
    const u = rng.range(-D.R, D.R), v = rng.range(-D.R, D.R);
    if (!room(u, v, 1.5, 1.1) || fertAt(u, v) >= FERTILE) continue;
    const k = cellAt(u, v), rv = rivers.length ? distToRiver(u, v).d : 9;
    if (rng.next() * 3 > ({ plains: 3, grass: 2.5, beach: 1, forest: 1, hills: 0.8, swamp: 0.3, tundra: 0.3, desert: 0.1, mountain: 0.05, snow: 0 }[biome[k]] || 0) + (rv < 0.6 ? 1 : 0)) continue;
    put('farm', u, v, 1.5, { rough: true });
    got++;
  }
  for (const it of placed) delete it.gap;

  // ---- Lanes: each village, hamlet and estate joins the nearest way there is, over the
  // lie of the land (tracks.js).
  const wetVal = (u, v) => wetness(D.x + u / MI, D.y + v / MI);
  const laid = layTracks(world, d, { RAD, rivers, roads, main, inside: district.inside, places: [...companions, ...placed.filter((p) => p.kind !== 'farm')], farms: placed.filter((p) => p.kind === 'farm'), wetVal, isWet, anyWater: water.includes(1) });
  const tracks = laid.tracks;
  for (const p of placed) siteWater(p, 0.5);

  // The waterline exactly (the same test the continent's close-up map draws from); the
  // grid above is only as fine as its cells.
  const hm = { d, x: D.x, y: D.y, R: D.R, RAD, RES, N, elev, level, water, biome, rain: rainA, temp: tempA, rivers, roads, tracks, fords: laid.fords, items, main, pattern, culture: D.culture, soil: { gn, GS, soilG, easeG, sn, SS, siltG }, fertileSpots, fertileSqMi, fertileStep: SS };
  dressMap(world, hm);
  // ---- Fields: one layout for the whole district, shared by every level (fields.js).
  hm.fields = layoutFields(world, hm, d);
  // ---- The finds of the hex crawl, marked where they lie. They are of the hexes laid
  // over the country and not of the country: each hex's find lies at a spot of that hex
  // (the same spot whoever asks), and is marked on the map of whichever district that
  // spot is in. Nothing above knows of them.
  const reachH = RAD / MI + HEX;
  for (const h of world.hexes || []) {
    if (h.water || Math.abs(h.x - D.x) > reachH || Math.abs(h.y - D.y) > reachH) continue;
    const ex = exploreHex(world, h), fr = makeRng(`${world.seed}:finds:${h.i}`);
    for (const [kind, data] of [['feature', ex.feature], ['landmark', ex.landmark]]) {
      let spot = null;
      for (let k = 0; k < 60 && !spot; k++) { const u = fr.range(-5, 5), v = fr.range(-5, 5); if (inHex(u, v) && wetness(h.x + u / MI, h.y + v / MI) < 0.4) spot = [h.x + u / MI, h.y + v / MI]; }
      if (!data || !spot || DG.at(spot[0], spot[1]) !== d) continue;
      items.push({ kind, x: (spot[0] - D.x) * MI, y: (spot[1] - D.y) * MI, data, hex: h.i, find: true });
    }
  }
  // (Each thing on the map knows whose map it is on.)
  for (const it of items) it.d = d;
  return hm;
}
