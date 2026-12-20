// Ways by water. Places that keep boats on the sea or on a lake (s.harbour, from
// gen/sitegeo.js) are joined by the legs their ships would sail: over water only, keeping
// to the coast where they can, between places on the same sea. Towns are ports, joined
// to each other; villages and forts with boats are called at by the coasters of the
// nearest port. How far a leg may be, what each kind of water costs, how far a ship
// goes in a day and when ice shuts a leg are data (data/sea.json).
import { TABLES } from './tables.js';
import { makeCostHeap } from './heap.js';
import { HEX } from './hexgrid.js';
import { landGrid } from './habitability.js';
import { makeRng } from './rng.js';

export const SEA = TABLES.sea;
const PORT = new Set(['capital', 'city', 'town']);

// (Charted on the water itself: the land's grid of spots, gen/habitability.js, where a
// spot is water. A leg is a line over the water from where one place stands to where the
// other does; the hexes it passes are read off it afterwards.)
const STEP = HEX * Math.sqrt(3), MI = 12 / STEP;
// The waters themselves, read off the land once: what water each spot is, the bodies it
// lies in, and the roadstead of any place that keeps boats.
const WATERS = new WeakMap();
function waters(world) {
  if (WATERS.has(world)) return WATERS.get(world);
  const { terrain: T } = world, G = landGrid(world), n = G.n;
  // What water each spot is: 0 none (land), 1 shallows, 2 open sea, 3 deep sea, 4 lake.
  const sea = new Uint8Array(n), cold = new Uint8Array(n), CLASS = [null, 'coast', 'ocean', 'deep', 'lake'];
  for (let q = 0; q < n; q++) {
    if (G.kind[q]) continue;
    const x = ((q % G.w) + 0.5) * G.SPOT, y = (((q / G.w) | 0) + 0.5) * G.SPOT, k = Math.min(T.H - 1, Math.floor(y / T.CS)) * T.W + Math.min(T.W - 1, Math.floor(x / T.CS));
    sea[q] = T.lake[k] ? 4 : T.elev[k] > -0.1 ? 1 : T.elev[k] > -0.4 ? 2 : 3;
    if (T.temp[k] < SEA.iceBelow) cold[q] = 1;
  }
  const kindOf = (q) => (sea[q] === 4 ? 'lake' : sea[q] ? 'sea' : null);
  const STEPS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];
  // Each body of water, numbered.
  const body = new Int32Array(n).fill(-1), size = [];
  let bodies = 0;
  for (let q0 = 0; q0 < n; q0++) {
    if (!sea[q0] || body[q0] >= 0) continue;
    const kind = kindOf(q0), q = [q0];
    body[q0] = bodies;
    for (let k = 0; k < q.length; k++) { const x = q[k] % G.w, y = (q[k] / G.w) | 0; for (const [dx, dy] of STEPS) { const x1 = x + dx, y1 = y + dy, c = y1 * G.w + x1; if (x1 < 0 || y1 < 0 || x1 >= G.w || y1 >= G.h || body[c] >= 0 || kindOf(c) !== kind) continue; if (dx && dy && (kindOf(y * G.w + x1) !== kind || kindOf(y1 * G.w + x) !== kind)) continue; body[c] = bodies; q.push(c); } } // (as a boat goes: any way but between two points of land)
    size.push(q.length);
    bodies++;
  }
  // A place's roadstead: the open water its boats can get out to, the nearest of its own
  // kind within so many hex steps of where it stands.
  const roadstead = (s) => {
    const R = Math.ceil((SEA.roadstead * STEP) / G.SPOT), i0 = Math.floor(s.x / G.SPOT), j0 = Math.floor(s.y / G.SPOT);
    // (The nearest water that is open: of a body wide enough to sail, or of the greatest in
    // reach where none is; not a creek or a pool at the place's own door that leads nowhere.)
    let most = 0;
    const within = [];
    for (let dj = -R; dj <= R; dj++) for (let di = -R; di <= R; di++) {
      const i = i0 + di, j = j0 + dj, d = di * di + dj * dj, q = j * G.w + i;
      if (i < 0 || j < 0 || i >= G.w || j >= G.h || d > R * R || kindOf(q) !== s.harbour) continue;
      within.push([d, q]); if (size[body[q]] > most) most = size[body[q]];
    }
    const open = Math.min(most, SEA.open[s.harbour] || 1);
    let best = -1, bd = Infinity;
    for (const [d, q] of within) if (size[body[q]] >= open && d < bd) { bd = d; best = q; }
    return best;
  };
  const W = { G, n, sea, cold, CLASS, kindOf, STEPS, body, size, roadstead };
  WATERS.set(world, W);
  return W;
}

/** The body of water a place's boats lie on (a number; -1 for none). */
export function waterOf(world, s) {
  const W = waters(world), q = s.harbour === 'sea' || s.harbour === 'lake' ? W.roadstead(s) : -1;
  return q >= 0 ? W.body[q] : -1;
}

/** How far it is by water from one place's roadstead to each of some others', counted as a
 *  leg is counted (data/sea.json, "cost": ships keep to the coast where they can);
 *  Infinity where there is no way by water within 'limit'. Two ports may stand a hundred
 *  miles apart on the same sea and a thousand apart by water, with the land between them. */
export function sailCosts(world, a, others, limit = Infinity) {
  const W = waters(world), { G, n, sea, CLASS, STEPS, body } = W, start = a.harbour === 'sea' || a.harbour === 'lake' ? W.roadstead(a) : -1;
  if (start < 0) return others.map(() => Infinity);
  const unit = G.SPOT / STEP, cost = (q) => SEA.cost[CLASS[sea[q]]] || 1;
  const d = new Float64Array(n).fill(Infinity), heap = makeCostHeap();
  d[start] = 0; heap.push(0, start);
  while (heap.size) {
    heap.pop();
    const c = heap.c, i = heap.i;
    if (c > d[i] || c > limit) continue;
    const x = i % G.w, y = (i / G.w) | 0;
    for (const [dx, dy, len] of STEPS) {
      const x1 = x + dx, y1 = y + dy, q = y1 * G.w + x1;
      if (x1 < 0 || y1 < 0 || x1 >= G.w || y1 >= G.h || body[q] !== body[i]) continue;
      if (dx && dy && (!sea[y * G.w + x1] || !sea[y1 * G.w + x])) continue;
      const nc = c + len * unit * (cost(q) + cost(i)) / 2;
      if (nc < d[q]) { d[q] = nc; heap.push(nc, q); }
    }
  }
  return others.map((o) => { const q = o.harbour === a.harbour ? W.roadstead(o) : -1; return q >= 0 ? d[q] : Infinity; });
}

/** How a way by water lies: its miles over water, and the longest stretch of it over land
 *  between the two roadsteads (the ends, from each place down to its boats, are not counted). */
export function wayOverWater(world, r) {
  const { G } = waters(world), P = r.pts || [], MI = 12 / STEP;
  let wet = 0, dry = 0, run = 0;
  for (let k = 2; k < P.length - 1; k++) {
    const [x0, y0] = P[k - 1], [x1, y1] = P[k], len = Math.hypot(x1 - x0, y1 - y0), m = Math.max(1, Math.ceil(len / (G.SPOT / 2)));
    for (let j = 0; j < m; j++) {
      const t = (j + 0.5) / m, i = Math.floor((x0 + (x1 - x0) * t) / G.SPOT), jj = Math.floor((y0 + (y1 - y0) * t) / G.SPOT);
      const land = i < 0 || jj < 0 || i >= G.w || jj >= G.h || G.kind[jj * G.w + i] !== 0, d = (len / m) * MI;
      if (land) { run += d; if (run > dry) dry = run; } else { run = 0; wet += d; }
    }
  }
  return { wet, dry };
}

export function chartSeas(world) {
  const { seed, settlements } = world, rng = makeRng(`${seed}:sea`);
  const { G, n, sea, cold, CLASS, kindOf, STEPS, body, size, roadstead } = waters(world);
  const places = settlements.filter((s) => (s.harbour === 'sea' || s.harbour === 'lake') && s.x != null).map((s) => ({ s, road: roadstead(s) })).filter((p) => p.road >= 0);
  for (const s of settlements) delete s.byWater;
  const unit = G.SPOT / STEP, cost = (q) => SEA.cost[CLASS[sea[q]]] || 1;
  // Sailing from a place: the cost to all the water within reach, and the way there.
  const sail = (p, limit) => {
    const d = new Float64Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1), hc = [], hi = []; // (whole numbers of 64 bits: a cost kept shorter would not match the one it was queued with)
    const push = (c, i) => { let j = hc.length; hc.push(c); hi.push(i); while (j > 0) { const q = (j - 1) >> 1; if (hc[q] <= c) break; hc[j] = hc[q]; hi[j] = hi[q]; j = q; } hc[j] = c; hi[j] = i; };
    const pop = () => { const c = hc[0], i = hi[0], lc = hc.pop(), li = hi.pop(), m = hc.length; if (m) { let j = 0; for (;;) { let k = 2 * j + 1; if (k >= m) break; if (k + 1 < m && hc[k + 1] < hc[k]) k++; if (hc[k] >= lc) break; hc[j] = hc[k]; hi[j] = hi[k]; j = k; } hc[j] = lc; hi[j] = li; } return [c, i]; };
    d[p.road] = 0; push(0, p.road);
    while (hc.length) {
      const [c, i] = pop();
      if (c > d[i] || c > limit) continue;
      const x = i % G.w, y = (i / G.w) | 0;
      for (const [dx, dy, len] of STEPS) {
        const x1 = x + dx, y1 = y + dy, q = y1 * G.w + x1;
        if (x1 < 0 || y1 < 0 || x1 >= G.w || y1 >= G.h || body[q] !== body[i]) continue;
        if (dx && dy && (!sea[y * G.w + x1] || !sea[y1 * G.w + x])) continue; // (not between two points of land)
        const nc = c + len * unit * (cost(q) + cost(i)) / 2;
        if (nc < d[q]) { d[q] = nc; prev[q] = i; push(nc, q); }
      }
    }
    return { d, prev };
  };
  const at = (q) => [((q % G.w) + 0.5) * G.SPOT, (((q / G.w) | 0) + 0.5) * G.SPOT];
  // The leg from one place to another: over the water to the other's roadstead.
  const leg = (from, to, S) => {
    if (!isFinite(S.d[to.road])) return null;
    const water = [];
    for (let i = to.road; i >= 0; i = S.prev[i]) water.push(i);
    water.reverse();
    // (Every third spot of the water is kept, and the two ends where the places stand.)
    const pts = [[from.s.x, from.s.y], ...water.filter((q, k) => k % 3 === 0 || k === water.length - 1).map(at), [to.s.x, to.s.y]];
    return { cost: S.d[to.road], pts, cold: water.some((q) => cold[q]) };
  };
  const routes = [];
  const add = (a, b, L, kind) => {
    let len = 0;
    for (let k = 1; k < L.pts.length; k++) len += Math.hypot(L.pts[k][0] - L.pts[k - 1][0], L.pts[k][1] - L.pts[k - 1][1]);
    const miles = Math.max(1, Math.round(len * MI)), days = Math.max(1, Math.round((miles / SEA.milesADay) * 2) / 2);
    routes.push({ id: routes.length, a: a.s.id, b: b.s.id, water: a.s.harbour, kind, pts: L.pts.map(([x, y]) => [Math.round(x * 100) / 100, Math.round(y * 100) / 100]), miles, days, ice: L.cold, foreign: a.s.realm !== b.s.realm });
  };
  const ports = places.filter((p) => PORT.has(p.s.tier)), sailed = new Map();
  const from = (p, limit) => { if (!sailed.has(p)) sailed.set(p, sail(p, limit)); return sailed.get(p); };
  // Ports: every pair within reach, then the fewest legs that join them, then a few more.
  const pairs = [];
  for (let x = 0; x < ports.length; x++) for (let y = x + 1; y < ports.length; y++) {
    const a = ports[x], b = ports[y];
    if (a.s.harbour !== b.s.harbour) continue;
    const L = leg(a, b, from(a, SEA.maxLeg));
    if (L && L.cost <= SEA.maxLeg) pairs.push({ a, b, L });
  }
  pairs.sort((p, q) => p.L.cost - q.L.cost);
  const group = new Map(ports.map((p, k) => [p, k])), find = (p) => group.get(p);
  const linked = new Map(ports.map((p) => [p, []]));
  for (const e of pairs) {
    if (find(e.a) === find(e.b)) continue;
    const ga = find(e.a), gb = find(e.b);
    for (const p of ports) if (group.get(p) === gb) group.set(p, ga);
    add(e.a, e.b, e.L, 'lane'); linked.get(e.a).push(e); linked.get(e.b).push(e); e.used = true;
  }
  for (const p of ports) {
    const mine = pairs.filter((e) => e.a === p || e.b === p), nearest = mine[0];
    const next = mine.find((e) => !e.used);
    if (!nearest || !next || next.L.cost > nearest.L.cost * SEA.extra.within || !rng.chance(SEA.extra.chance)) continue;
    add(next.a, next.b, next.L, 'lane'); next.used = true;
  }
  // Landings: the coasters of the nearest port call.
  for (const p of places) {
    if (PORT.has(p.s.tier)) continue;
    const S = sail(p, SEA.call);
    let best = null;
    for (const o of ports) { if (o.s.harbour !== p.s.harbour) continue; const L = leg(p, o, S); if (L && L.cost <= SEA.call && (!best || L.cost < best.L.cost)) best = { o, L }; }
    if (best) add(p, best.o, best.L, 'call');
  }
  // What each place can say of it.
  for (const r of routes) for (const [me, other] of [[r.a, r.b], [r.b, r.a]]) {
    const s = settlements[me];
    (s.byWater = s.byWater || []).push({ to: other, route: r.id });
  }
  return routes;
}

// A leg as a place's page tells it: where to, how far, how long.
export function legText(world, s, link) {
  const r = world.seaRoutes[link.route], W = SEA.words, to = world.settlements[link.to];
  const days = r.days <= 1 ? W.day : W.days.replace('{n}', r.days % 1 ? r.days.toFixed(1) : r.days);
  const text = (r.kind === 'call' && !PORT.has(s.tier) ? W.call : W.leg).replace('{to}', to.name).replace('{miles}', r.miles).replace('{days}', days);
  return r.ice ? `${text}; ${W.ice}` : text;
}
