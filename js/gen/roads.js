// Roads. Which places are joined, and how busy each link is, follows Galin et al.,
// "Authoring Hierarchical Road Networks" (2011): a proximity graph on travel cost, so a
// link is kept only if no other town lies "between" its two ends. Each road's line on the
// land is then found in roadlines.js.
import { neighbors, hexDistance } from './hexgrid.js';
import { BIOMES } from './land.js';

// A* over the hex grid with a binary heap. Existing roads (even overgrown ancient ones)
// are cheaper to follow. The path carries its cost.
export function makePathfinder(hexes) {
  const stepCost = (hx) => (hx.road ? 0.5 : hx.oldRoad ? 0.7 : BIOMES[hx.biome].move || 1);
  // (`toll`, if given, adds to the cost of entering a hex; a hex it prices at Infinity is shut.)
  return function findPath(a, b, limit = 6000, toll = null) {
    const g = new Map([[a, 0]]), from = new Map(), closed = new Set();
    const heap = [[hexDistance(a, b) * 0.5, a]];
    const push = (f, n) => { heap.push([f, n]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = i * 2 + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    while (heap.length) {
      const [, cur] = pop();
      if (closed.has(cur)) continue;
      closed.add(cur);
      if (cur === b) {
        const path = [b];
        let k = b;
        while (from.has(k)) { k = from.get(k); path.push(k); }
        path.reverse();
        path.cost = g.get(b);
        return path;
      }
      for (const n of neighbors(cur)) {
        if (n < 0 || hexes[n].water || closed.has(n)) continue;
        const extra = toll ? toll(hexes[n]) : 0;
        if (extra === Infinity) continue;
        const ng = g.get(cur) + stepCost(hexes[n]) + extra;
        if (ng < (g.has(n) ? g.get(n) : Infinity)) { g.set(n, ng); from.set(n, cur); push(ng + hexDistance(n, b) * 0.5, n); }
      }
      if (closed.size > limit) break;
    }
    return null;
  };
}

// Present-day roads. Every village, mine and fort has a track to its market town. Towns
// are joined by a sparse proximity network; busy links are roads, quiet ones tracks.
// Between two realms only the single cheapest link survives. Boom towns are too new.
export function buildRoads({ hexes, settlements, findPath, ancientRoads }) {
  const roads = ancientRoads.slice();
  for (const st of settlements) {
    if (st.parent < 0) continue;
    // (A place that shares its hex with a greater one has no road of its own on the map: it
    // is joined to the ways there are by a lane, like any village of the country close up.)
    if (hexes[st.hex].settlement !== st.id) continue;
    const path = findPath(st.hex, settlements[st.parent].hex);
    if (path) { path.forEach((p) => (hexes[p].road = true)); roads.push({ path, long: st.tier === 'fort' }); }
  }
  const nodes = settlements.filter((s) => s.tier !== 'village' && s.tier !== 'fort' && !s.boom);
  const cache = new Map();
  const pathOf = (a, b) => {
    const k = a.id < b.id ? `${a.id}-${b.id}` : `${b.id}-${a.id}`;
    if (!cache.has(k)) cache.set(k, findPath(a.hex, b.hex, 6000));
    return cache.get(k);
  };
  const cost = (a, b) => { const p = pathOf(a, b); return p ? p.cost : Infinity; };
  const G = 3; // sparseness: 2 is a Gabriel graph; higher keeps fewer links
  const pairs = new Map();
  for (const a of nodes) {
    const near = nodes.filter((b) => b !== a && hexDistance(a.hex, b.hex) <= 26).sort((p, q) => hexDistance(a.hex, p.hex) - hexDistance(a.hex, q.hex)).slice(0, 6);
    for (const b of near) pairs.set(a.id < b.id ? `${a.id}-${b.id}` : `${b.id}-${a.id}`, [a, b]);
  }
  const kept = [];
  for (const [a, b] of pairs.values()) {
    const cab = cost(a, b);
    if (!isFinite(cab)) continue;
    let blocked = false;
    for (const p of nodes) {
      if (p === a || p === b) continue;
      if (hexDistance(a.hex, p.hex) + hexDistance(b.hex, p.hex) > hexDistance(a.hex, b.hex) * 1.7) continue;
      if (cab ** G >= cost(a, p) ** G + cost(b, p) ** G) { blocked = true; break; }
    }
    if (!blocked) kept.push({ a, b, cab, path: pathOf(a, b) });
  }
  const links = [], bridge = new Map();
  for (const e of kept) {
    if (e.a.realm === e.b.realm) { links.push(e); continue; }
    const k = [e.a.realm, e.b.realm].sort().join('-');
    if (!bridge.has(k) || e.cab < bridge.get(k).cab) bridge.set(k, e);
  }
  links.push(...bridge.values());
  // Traffic between the two ends: bigger places trade more, distance cuts it down.
  for (const e of links) e.traffic = (e.a.pop * e.b.pop) / (e.cab * e.cab);
  const sorted = links.map((e) => e.traffic).sort((x, y) => y - x);
  const busy = sorted[Math.floor(sorted.length * 0.45)] || 0;
  for (const e of links) {
    if (ancientRoads.some((r) => r.kept && r.path.includes(e.a.hex) && r.path.includes(e.b.hex))) continue;
    e.path.forEach((p) => (hexes[p].road = true));
    roads.push({ path: e.path, long: e.traffic >= busy || e.a.realm !== e.b.realm, link: true });
  }
  return roads;
}

// The direction a road leaves a place, from its line on the land a few miles out.
function leaveAngle(r, k, dir, hexes, at = null) {
  const h = at ? { x: at[0], y: at[1] } : hexes[r.path[k]];
  if (!r.pts) { const nb = hexes[r.path[k + dir]]; return Math.atan2(nb.y - h.y, nb.x - h.x); }
  let best = 0, bd = Infinity;
  r.pts.forEach(([x, y], i) => { const d = Math.hypot(x - h.x, y - h.y); if (d < bd) { bd = d; best = i; } });
  // Walk the line in the direction of the neighbouring hex.
  const nb = hexes[r.path[k + dir]];
  const fwd = r.pts[Math.min(r.pts.length - 1, best + 3)], back = r.pts[Math.max(0, best - 3)];
  const step = Math.hypot(fwd[0] - nb.x, fwd[1] - nb.y) < Math.hypot(back[0] - nb.x, back[1] - nb.y) ? 1 : -1;
  for (let i = best; i >= 0 && i < r.pts.length; i += step) {
    const [x, y] = r.pts[i];
    if (Math.hypot(x - h.x, y - h.y) >= 5) return Math.atan2(y - h.y, x - h.x);
  }
  return Math.atan2(nb.y - h.y, nb.x - h.x);
}

// Where each road leaves each settlement, so town maps show the same roads.
export function computeExits({ hexes, settlements, roads, ruins }) {
  const placeAt = (i) => hexes[i].settlement;
  for (const st of settlements) st.exits = [];
  const rank = { 'imperial road': 3, 'long road': 2, 'cart track': 1, 'overgrown imperial road': 0 };
  for (const r of roads) {
    const p = r.path;
    for (let k = 0; k < p.length; k++) {
      const sid = placeAt(p[k]);
      if (sid < 0 || (r.bypass && r.bypass.includes(p[k]))) continue; // the road passes this place by
      const st = settlements[sid];
      for (const dir of [-1, 1]) {
        const nb = p[k + dir];
        if (nb == null) continue;
        const end = dir < 0 ? p[0] : p[p.length - 1];
        const dest = placeAt(end);
        const ruin = dest < 0 && hexes[end].ruin != null ? ruins[hexes[end].ruin].name : null;
        const kind = r.ancient ? (r.kept ? 'imperial road' : 'overgrown imperial road') : r.long ? 'long road' : 'cart track';
        const angle = leaveAngle(r, k, dir, hexes);
        const ex = st.exits.find((e) => e.via === nb);
        if (ex) {
          if (dest >= 0 && dest !== sid && !ex.to.includes(dest)) ex.to.push(dest);
          if (rank[kind] > rank[ex.kind]) ex.kind = kind;
          if (ruin && !ex.ruin) ex.ruin = ruin;
        } else st.exits.push({ via: nb, angle, kind, to: dest >= 0 && dest !== sid ? [dest] : [], ruin });
      }
    }
    // The hexes' other places that this road goes through (its stops: gen/roadlines.js): each
    // has the road leaving it both ways, measured from where the place itself stands.
    if (r.pts && r.stops) for (const id of r.stops) {
      const st = settlements[id];
      if (!st || st.x == null || hexes[st.hex].settlement === id) continue;
      let at = 0, bd = Infinity;
      r.pts.forEach(([x, y], i) => { const d = Math.hypot(x - st.x, y - st.y); if (d < bd) { bd = d; at = i; } });
      const kind = r.ancient ? (r.kept ? 'imperial road' : 'overgrown imperial road') : r.long ? 'long road' : 'cart track';
      for (const dir of [-1, 1]) {
        let far = null;
        for (let i = at + dir; i >= 0 && i < r.pts.length; i += dir) { far = r.pts[i]; if (Math.hypot(far[0] - st.x, far[1] - st.y) >= 5) break; }
        if (!far || Math.hypot(far[0] - st.x, far[1] - st.y) < 1) continue;
        const angle = Math.atan2(far[1] - st.y, far[0] - st.x), end = dir < 0 ? p[0] : p[p.length - 1], dest = placeAt(end), via = `by${Math.round(angle * 3)}`;
        const ex = st.exits.find((e) => e.via === via);
        if (ex) { if (dest >= 0 && dest !== id && !ex.to.includes(dest)) ex.to.push(dest); if (rank[kind] > rank[ex.kind]) ex.kind = kind; }
        else st.exits.push({ via, angle, kind, to: dest >= 0 && dest !== id ? [dest] : [], ruin: null });
      }
    }
  }
  const tr = { capital: 4, city: 3, town: 2, fort: 1, village: 0 };
  for (const st of settlements) for (const e of st.exits) {
    e.to.sort((x, y) => tr[settlements[y].tier] - tr[settlements[x].tier]);
    e.toNames = e.to.map((id) => settlements[id].name);
    if (!e.toNames.length && e.ruin) e.toNames = [`the ruins of ${e.ruin}`];
  }
}
