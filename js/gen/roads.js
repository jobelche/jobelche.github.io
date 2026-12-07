// Road finding over the hex grid. Existing roads (even overgrown ancient ones) are
// cheaper to follow, so new roads tend to reuse old alignments, as real roads do.
import { neighbors, hexDistance } from './hexgrid.js';
import { BIOMES } from './land.js';

export function makePathfinder(hexes) {
  const stepCost = (hx) => (hx.road ? 0.5 : hx.oldRoad ? 0.7 : BIOMES[hx.biome].move || 1);
  return function findPath(a, b, limit = 3500) {
    const g = new Map([[a, 0]]), from = new Map(), open = [a];
    while (open.length) {
      let bi = 0, bf = Infinity;
      for (let q = 0; q < open.length; q++) {
        const f = g.get(open[q]) + hexDistance(open[q], b) * 0.5;
        if (f < bf) { bf = f; bi = q; }
      }
      const cur = open.splice(bi, 1)[0];
      if (cur === b) {
        const path = [b];
        let k = b;
        while (from.has(k)) { k = from.get(k); path.push(k); }
        return path.reverse();
      }
      for (const n of neighbors(cur)) {
        if (n < 0 || hexes[n].water) continue;
        const ng = g.get(cur) + stepCost(hexes[n]);
        if (ng < (g.has(n) ? g.get(n) : Infinity)) { g.set(n, ng); from.set(n, cur); if (!open.includes(n)) open.push(n); }
      }
      if (g.size > limit) break;
    }
    return null;
  };
}

// Present-day roads. Every village, mine and fort has a track to its market town. Long
// roads between towns are few: one per town, to the nearest larger place in its realm.
// New roads follow old ones where they can. Boom towns are too new for a long road.
export function buildRoads({ hexes, settlements, findPath, ancientRoads }) {
  const roads = ancientRoads.slice();
  for (const st of settlements) {
    if (st.parent < 0) continue;
    const path = findPath(st.hex, settlements[st.parent].hex);
    if (path) { path.forEach((p) => (hexes[p].road = true)); roads.push({ path, long: st.tier === 'fort' }); }
  }
  const rank = { capital: 3, city: 2, town: 1 };
  for (const st of settlements) {
    if (st.tier === 'village' || st.tier === 'capital' || st.tier === 'fort' || st.boom) continue;
    const target = settlements.filter((o) => o.tier !== 'village' && o.tier !== 'fort' && rank[o.tier] >= rank[st.tier] && o !== st && o.realm === st.realm)
      .sort((a, b) => hexDistance(st.hex, a.hex) - hexDistance(st.hex, b.hex))[0];
    if (!target || hexDistance(st.hex, target.hex) > 22) continue;
    if (ancientRoads.some((r) => r.kept && r.path.includes(st.hex) && r.path.includes(target.hex))) continue;
    const path = findPath(st.hex, target.hex);
    if (path) { path.forEach((p) => (hexes[p].road = true)); roads.push({ path, long: true }); }
  }
  // Every capital is joined to the others: realms trade and treat with one another, rarely.
  const caps = settlements.filter((s) => s.tier === 'capital');
  for (let i = 1; i < caps.length; i++) {
    const a = caps[i], b = caps.slice(0, i).sort((p, q) => hexDistance(p.hex, a.hex) - hexDistance(q.hex, a.hex))[0];
    const path = findPath(a.hex, b.hex, 6000);
    if (path) { path.forEach((p) => (hexes[p].road = true)); roads.push({ path, long: true }); }
  }
  return roads;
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
      if (sid < 0) continue;
      const st = settlements[sid];
      for (const dir of [-1, 1]) {
        const nb = p[k + dir];
        if (nb == null) continue;
        const end = dir < 0 ? p[0] : p[p.length - 1];
        const dest = placeAt(end);
        const ruin = dest < 0 && hexes[end].ruin != null ? ruins[hexes[end].ruin].name : null;
        const kind = r.ancient ? (r.kept ? 'imperial road' : 'overgrown imperial road') : r.long ? 'long road' : 'cart track';
        const angle = Math.atan2(hexes[nb].y - hexes[p[k]].y, hexes[nb].x - hexes[p[k]].x);
        const ex = st.exits.find((e) => e.via === nb);
        if (ex) {
          if (dest >= 0 && dest !== sid && !ex.to.includes(dest)) ex.to.push(dest);
          if (rank[kind] > rank[ex.kind]) ex.kind = kind;
          if (ruin && !ex.ruin) ex.ruin = ruin;
        } else st.exits.push({ via: nb, angle, kind, to: dest >= 0 && dest !== sid ? [dest] : [], ruin });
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
