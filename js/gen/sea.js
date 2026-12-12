// Ways by water. Places that keep boats on the sea or on a lake (s.harbour, from
// gen/sitegeo.js) are joined by the legs their ships would sail: over water only, keeping
// to the coast where they can, between places on the same sea. Towns are ports, joined
// to each other; villages and forts with boats are called at by the coasters of the
// nearest port. How far a leg may be, what each kind of water costs, how far a ship
// goes in a day and when ice shuts a leg are data (data/sea.json).
import { TABLES } from './tables.js';
import { neighbors, MILES_PER_HEX } from './hexgrid.js';
import { makeRng } from './rng.js';

export const SEA = TABLES.sea;
const PORT = new Set(['capital', 'city', 'town']);

export function chartSeas({ seed, hexes, settlements }) {
  const rng = makeRng(`${seed}:sea`), N = hexes.length;
  const kindOf = (h) => (h.water ? (h.lakeHex ? 'lake' : 'sea') : null);
  const shoreOf = (h, kind) => !h.water && (kind === 'sea' ? h.seaIn : h.lakeIn);
  // Each body of water, numbered.
  const body = new Int32Array(N).fill(-1);
  let bodies = 0;
  for (const h of hexes) {
    if (!h.water || body[h.i] >= 0) continue;
    const kind = kindOf(h), q = [h.i];
    body[h.i] = bodies;
    for (let k = 0; k < q.length; k++) for (const n of neighbors(q[k])) if (n >= 0 && body[n] < 0 && kindOf(hexes[n]) === kind) { body[n] = bodies; q.push(n); }
    bodies++;
  }
  // A place's roadstead: the water hexes its boats can get out to, along its own shore.
  const roadstead = (s) => {
    const kind = s.harbour, par = new Map([[s.hex, -1]]), out = new Map();
    let ring = [s.hex];
    for (let d = 0; d <= SEA.roadstead && ring.length; d++) {
      const next = [];
      for (const c of ring) for (const n of neighbors(c)) {
        if (n < 0 || par.has(n) || out.has(n)) continue;
        if (kindOf(hexes[n]) === kind) {
          const along = [];
          for (let x = c; x !== s.hex; x = par.get(x)) along.unshift(x);
          out.set(n, along);
        } else if (shoreOf(hexes[n], kind)) { par.set(n, c); next.push(n); }
      }
      if (out.size) break; // the nearest water will do
      ring = next;
    }
    return out; // water hex -> the shore hexes between the place and it
  };
  const places = settlements.filter((s) => s.harbour === 'sea' || s.harbour === 'lake').map((s) => ({ s, road: roadstead(s) })).filter((p) => p.road.size);
  for (const s of settlements) delete s.byWater;
  const cost = (h) => SEA.cost[h.biome] || 1;
  // Sailing from a place: the cost to every water hex within reach, and the way there.
  const sail = (p, limit) => {
    const d = new Float32Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), heap = [];
    const push = (c, i) => { heap.push([c, i]); for (let j = heap.length - 1; j > 0;) { const q = (j - 1) >> 1; if (heap[q][0] <= heap[j][0]) break; [heap[q], heap[j]] = [heap[j], heap[q]]; j = q; } };
    const pop = () => {
      const top = heap[0], last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        for (let j = 0; ;) { let m = j; const l = 2 * j + 1, r = l + 1; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === j) break; [heap[j], heap[m]] = [heap[m], heap[j]]; j = m; }
      }
      return top;
    };
    for (const i of p.road.keys()) { d[i] = cost(hexes[i]); push(d[i], i); }
    while (heap.length) {
      const [c, i] = pop();
      if (c > d[i] || c > limit) continue;
      for (const n of neighbors(i)) {
        if (n < 0 || body[n] !== body[i]) continue;
        const nc = c + cost(hexes[n]);
        if (nc < d[n]) { d[n] = nc; prev[n] = i; push(nc, n); }
      }
    }
    return { d, prev };
  };
  // The leg from one place to another: the cheapest landfall in the other's roadstead.
  const leg = (from, to, S) => {
    let best = -1;
    for (const i of to.road.keys()) if (S.d[i] < (best < 0 ? Infinity : S.d[best])) best = i;
    if (best < 0 || !isFinite(S.d[best])) return null;
    const water = [];
    for (let i = best; i >= 0; i = S.prev[i]) water.push(i);
    water.reverse();
    // (The ends of the way run along the shore from each place to its open water.)
    return { cost: S.d[best], path: [from.s.hex, ...(from.road.get(water[0]) || []), ...water, ...(to.road.get(best) || []).slice().reverse(), to.s.hex] };
  };
  const routes = [];
  const add = (a, b, L, kind) => {
    const miles = (L.path.length - 1) * MILES_PER_HEX, days = Math.max(1, Math.round((miles / SEA.milesADay) * 2) / 2);
    const cold = L.path.some((i) => hexes[i].water && hexes[i].t < SEA.iceBelow);
    routes.push({ id: routes.length, a: a.s.id, b: b.s.id, water: a.s.harbour, kind, path: L.path, miles, days, ice: cold, foreign: a.s.realm !== b.s.realm });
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
  for (const h of hexes) delete h.lane;
  for (const r of routes) for (const i of r.path) if (hexes[i].water) (hexes[i].lane = hexes[i].lane || []).push(r.id);
  return routes;
}

// A leg as a place's page tells it: where to, how far, how long.
export function legText(world, s, link) {
  const r = world.seaRoutes[link.route], W = SEA.words, to = world.settlements[link.to];
  const days = r.days <= 1 ? W.day : W.days.replace('{n}', r.days % 1 ? r.days.toFixed(1) : r.days);
  const text = (r.kind === 'call' && !PORT.has(s.tier) ? W.call : W.leg).replace('{to}', to.name).replace('{miles}', r.miles).replace('{days}', days);
  return r.ice ? `${text}; ${W.ice}` : text;
}
