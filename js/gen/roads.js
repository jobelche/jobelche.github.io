// Roads. Which places are joined, and how busy each link is, follows Galin et al.,
// "Authoring Hierarchical Road Networks" (2011): a proximity graph on travel cost, so a
// link is kept only if no other town lies "between" its two ends. Each road's line on the
// land is then found in roadlines.js.
import { roadOf, nearWay } from './landways.js';
import { HEX } from './hexgrid.js';
import { BIOMES } from './land.js';

// Present-day roads. Every village, mine and fort has a track to its market town. Towns
// are joined by a sparse proximity network; busy links are roads, quiet ones tracks.
// Between two realms only the single cheapest link survives. Boom towns are too new.
export function buildRoads({ hexes, settlements, ways, ancientRoads }) {
  const roads = ancientRoads.slice(), STEP = HEX * Math.sqrt(3);
  const steps = (a, b) => Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]) / STEP;
  for (const st of settlements) {
    if (st.parent < 0) continue;
    const found = ways.findWay(st.at, settlements[st.parent].at);
    if (found && found.way.length > 1) { ways.lay(found); roads.push(roadOf(found, { long: st.tier === 'fort', a: st.id, b: st.parent })); }
  }
  const nodes = settlements.filter((s) => s.tier !== 'village' && s.tier !== 'fort' && !s.boom);
  const cache = new Map();
  const pathOf = (a, b) => {
    const k = a.id < b.id ? `${a.id}-${b.id}` : `${b.id}-${a.id}`;
    if (!cache.has(k)) cache.set(k, a.id < b.id ? ways.findWay(a.at, b.at) : ways.findWay(b.at, a.at));
    return cache.get(k);
  };
  const cost = (a, b) => { const p = pathOf(a, b); return p ? p.cost : Infinity; };
  const G = 3; // sparseness: 2 is a Gabriel graph; higher keeps fewer links
  const pairs = new Map();
  for (const a of nodes) {
    const near = nodes.filter((b) => b !== a && steps(a, b) <= 26).sort((p, q) => steps(a, p) - steps(a, q) || p.id - q.id).slice(0, 6);
    for (const b of near) pairs.set(a.id < b.id ? `${a.id}-${b.id}` : `${b.id}-${a.id}`, a.id < b.id ? [a, b] : [b, a]);
  }
  const kept = [];
  for (const [a, b] of pairs.values()) {
    const cab = cost(a, b);
    if (!isFinite(cab)) continue;
    let blocked = false;
    for (const p of nodes) {
      if (p === a || p === b) continue;
      if (steps(a, p) + steps(b, p) > steps(a, b) * 1.7) continue;
      if (cab ** G >= cost(a, p) ** G + cost(b, p) ** G) { blocked = true; break; }
    }
    if (!blocked) kept.push({ a, b, cab, found: pathOf(a, b) });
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
    // (An old road still kept up passes both towns already.)
    if (ancientRoads.some((r) => r.kept && nearWay(r.way, e.a.at) < 0.6 && nearWay(r.way, e.b.at) < 0.6)) continue;
    ways.lay(e.found);
    roads.push(roadOf(e.found, { long: e.traffic >= busy || e.a.realm !== e.b.realm, link: true, a: e.a.id, b: e.b.id }));
  }
  return roads;
}

// Where each road leaves each settlement, so town maps show the same roads. Read off the
// roads' own lines: a road leaves a place it goes through (its stops: gen/roadlines.js)
// both ways along its line, measured from where the place stands, and is told by where
// that way leads. Roads that leave by much the same way are one exit.
export function computeExits({ settlements, roads, ruins }) {
  for (const st of settlements) st.exits = [];
  const rank = { 'imperial road': 3, 'long road': 2, 'cart track': 1, 'overgrown imperial road': 0 };
  for (const r of roads) {
    if (!r.pts || !r.stops) continue;
    const kind = r.ancient ? (r.kept ? 'imperial road' : 'overgrown imperial road') : r.long ? 'long road' : 'cart track';
    for (const id of r.stops) {
      const st = settlements[id];
      if (!st || st.x == null) continue;
      let at = 0, bd = Infinity;
      r.pts.forEach(([x, y], i) => { const d = Math.hypot(x - st.x, y - st.y); if (d < bd) { bd = d; at = i; } });
      for (const dir of [-1, 1]) {
        let far = null;
        for (let i = at + dir; i >= 0 && i < r.pts.length; i += dir) { far = r.pts[i]; if (Math.hypot(far[0] - st.x, far[1] - st.y) >= 5) break; }
        if (!far || Math.hypot(far[0] - st.x, far[1] - st.y) < 1) continue;
        const angle = Math.atan2(far[1] - st.y, far[0] - st.x), dest = dir < 0 ? r.a : r.b, ruinId = dir < 0 ? r.ra : r.rb;
        const ruin = dest == null && ruinId != null && ruins && ruins[ruinId] ? ruins[ruinId].name : null;
        // (The same exit as another road's that leaves within about a sixth of a turn of it.)
        const ex = st.exits.find((e) => Math.abs(Math.atan2(Math.sin(e.angle - angle), Math.cos(e.angle - angle))) < 0.5);
        if (ex) {
          if (dest != null && dest !== id && !ex.to.includes(dest)) ex.to.push(dest);
          if (rank[kind] > rank[ex.kind]) ex.kind = kind;
          if (ruin && !ex.ruin) ex.ruin = ruin;
        } else st.exits.push({ angle, kind, to: dest != null && dest !== id ? [dest] : [], ruin });
      }
    }
  }
  // (Told by what lies nearest along it, as a finger-post would: the towns first, then the
  // forts, then the villages.)
  const tr = { capital: 2, city: 2, town: 2, fort: 1, village: 0 };
  for (const st of settlements) for (const e of st.exits) {
    const off = (id) => Math.hypot((settlements[id].x ?? 0) - st.x, (settlements[id].y ?? 0) - st.y);
    e.to.sort((x, y) => tr[settlements[y].tier] - tr[settlements[x].tier] || off(x) - off(y) || x - y);
    e.toNames = e.to.map((id) => settlements[id].name);
    if (!e.toNames.length && e.ruin) e.toNames = [`the ruins of ${e.ruin}`];
  }
}
