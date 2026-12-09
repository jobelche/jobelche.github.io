// Roads. Which places are joined, and how busy each link is, follows Galin et al.,
// "Authoring Hierarchical Road Networks" (2011): a proximity graph on travel cost, so a
// link is kept only if no other town lies "between" its two ends. Each road's line on the
// land is then found on the fine terrain grid, as in Galin et al., "Procedural Generation
// of Roads" (2010): it avoids steep slopes and open water, pays to cross rivers, and joins
// roads already built.
import { neighbors, hexDistance, HEX } from './hexgrid.js';
import { BIOMES } from './land.js';

// A* over the hex grid with a binary heap. Existing roads (even overgrown ancient ones)
// are cheaper to follow. The path carries its cost.
export function makePathfinder(hexes) {
  const stepCost = (hx) => (hx.road ? 0.5 : hx.oldRoad ? 0.7 : BIOMES[hx.biome].move || 1);
  return function findPath(a, b, limit = 6000) {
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
        const ng = g.get(cur) + stepCost(hexes[n]);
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

// The line of each road on the land: least-cost paths on the terrain grid inside a
// corridor around the road's hexes, with 16 directions of travel so roads curve rather
// than zig-zag. Main roads go first, so tracks join them.
export function roadGeometry({ terrain: T, hexes, roads, settlements = [] }) {
  const { W, H, CS, elev, water, flow, riverThr } = T, N = W * H;
  const used = new Uint8Array(N), near = new Uint8Array(N), inCorr = new Int32Array(N), g = new Float32Array(N), seen = new Int32Array(N), from = new Int32Array(N);
  let stamp = 0, seenStamp = 0;
  const STEPS = [];
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    if ((!dx && !dy) || Math.abs(dx) + Math.abs(dy) === 4 || ((Math.abs(dx) === 2 || Math.abs(dy) === 2) && (dx % 2 === 0 && dy % 2 === 0))) continue;
    STEPS.push([dx, dy, Math.hypot(dx, dy)]);
  }
  const HW = 0.34; // A* guess per cell; must not exceed the cheapest step (an existing road)
  const cellOf = (x, y) => Math.max(0, Math.min(H - 1, Math.floor(y / CS))) * W + Math.max(0, Math.min(W - 1, Math.floor(x / CS)));
  // Old roads first, so new ones follow the old roadbeds; then main roads, then tracks.
  const rank = (r) => (r.ancient && r.kept ? 0 : r.ancient ? 1 : r.long ? 2 : 3);
  const order = roads.map((r, i) => i).sort((a, b) => rank(roads[a]) - rank(roads[b]));
  for (const ri of order) {
    const r = roads[ri];
    if (!r.path || r.path.length < 2) continue;
    stamp++;
    // Corridor: cells within about a hex of the road's hex line.
    // Through each hex's middle, or through its town where it has one.
    const pts = r.path.map((i) => { const st = settlements[hexes[i].settlement]; return st && st.x != null ? [st.x, st.y] : [hexes[i].x, hexes[i].y]; });
    const R = HEX * 1.05;
    for (let k = 0; k < pts.length - 1; k++) {
      const [ax, ay] = pts[k], [bx, by] = pts[k + 1];
      const x0 = Math.floor((Math.min(ax, bx) - R * 1.8) / CS), x1 = Math.ceil((Math.max(ax, bx) + R * 1.8) / CS);
      const y0 = Math.floor((Math.min(ay, by) - R * 1.8) / CS), y1 = Math.ceil((Math.max(ay, by) + R * 1.8) / CS);
      const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1;
      for (let y = Math.max(0, y0); y <= Math.min(H - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(W - 1, x1); x++) {
        const px = (x + 0.5) * CS, py = (y + 0.5) * CS;
        const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L2));
        const d = Math.hypot(px - ax - t * dx, py - ay - t * dy), n = y * W + x;
        if (d <= R || (d <= R * 1.8 && used[n])) inCorr[n] = stamp; // reach an existing road nearby
      }
    }
    // The road is found leg by leg between the places on its way, so it passes through
    // each of them (a road through a village's country goes through the village).
    // If the strict search fails (a port cut off by a bay on the coarse grid, say), a
    // loose one may leave the corridor and cross a little water at a heavy price: a
    // causeway or a ferry, rather than no road at all.
    const leg = (a, b, loose = false) => {
      const s = cellOf(...a), goal = cellOf(...b);
      const bx0 = Math.min(s % W, goal % W) - 24, bx1 = Math.max(s % W, goal % W) + 24, by0 = Math.min((s / W) | 0, (goal / W) | 0) - 24, by1 = Math.max((s / W) | 0, (goal / W) | 0) + 24;
      if (s === goal) return [a, b];
      inCorr[s] = stamp; inCorr[goal] = stamp;
      const mark = ++seenStamp;
      const gx = goal % W, gy = (goal / W) | 0;
      const heap = [];
      const push = (f, n) => { heap.push([f, n]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
      const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = i * 2 + 1, rr = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (rr < heap.length && heap[rr][0] < heap[m][0]) m = rr; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
      g[s] = 0; seen[s] = mark; from[s] = -1;
      push(0, s);
      let found = false;
      while (heap.length) {
        const [f, c] = pop();
        if (c === goal) { found = true; break; }
        const cx = c % W, cy = (c / W) | 0, gc = g[c];
        if (f - Math.hypot(cx - gx, cy - gy) * HW > gc + 1e-6) continue; // stale entry
        for (const [dx, dy, d] of STEPS) {
          const x = cx + dx, y = cy + dy;
          if (x < 0 || y < 0 || x >= W || y >= H) continue;
          const n = y * W + x;
          if (loose ? x < bx0 || x > bx1 || y < by0 || y > by1 : inCorr[n] !== stamp) continue;
          const sea = water[n] && n !== goal;
          if (sea && !loose) continue;
          const slope = Math.abs(Math.max(0, elev[n]) - Math.max(0, elev[c])) / d;
          let k = 1 + (slope / 0.012) ** 2;
          if (sea) k += 14;
          if (slope > 0.07) k *= 6;
          if (flow[n] >= riverThr && flow[c] < riverThr) k += 3 / d; // a ford or a bridge
          // Join a road already built rather than run beside it: travelling on one is cheap,
          // and the strip just beside one is dear, so two roads never run side by side.
          if (used[n]) k = 0.35; // the road is already there, hills and fords and all
          else if (near[n]) k *= 4;
          const ng = gc + d * k;
          if (seen[n] !== mark || ng < g[n]) { seen[n] = mark; g[n] = ng; from[n] = c; push(ng + Math.hypot(x - gx, y - gy) * HW, n); }
        }
      }
      if (!found) return null;
      const line = [], cells = [];
      // Where this road runs within a cell of a road already built, put it exactly on that
      // road, so the two are drawn as one line rather than a braid.
      const raw = [];
      for (let c = goal; c !== -1; c = from[c]) raw.push(c);
      for (const c0 of raw) {
        let c = c0;
        if (!used[c0]) {
          const cx = c0 % W, cy = (c0 / W) | 0;
          let bd = 9;
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
            const x = cx + dx, y = cy + dy, n = y * W + x;
            if (x >= 0 && y >= 0 && x < W && y < H && used[n] === 2 && dx * dx + dy * dy < bd) { bd = dx * dx + dy * dy; c = n; }
          }
        }
        if (cells.length && cells[cells.length - 1] === c) continue;
        if (cells.length > 1 && cells[cells.length - 2] === c) { cells.pop(); continue; } // no doubling back
        cells.push(c);
      }
      for (const c of cells) {
        line.push([((c % W) + 0.5) * CS, (((c / W) | 0) + 0.5) * CS]); if (!used[c]) used[c] = 1;
        const cx = c % W, cy = (c / W) | 0;
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const x = cx + dx, y = cy + dy; if (x >= 0 && y >= 0 && x < W && y < H) near[y * W + x] = 1; }
      }
      for (const c of cells) used[c] = 2; // built: later roads snap onto it
      line.reverse();
      if (line.length < 2) return [a, b];
      line[0] = a; line[line.length - 1] = b;
      // Round the corners; the ends stay where the places are.
      let p = line;
      for (let it = 0; it < 2; it++) {
        const q = [p[0]];
        for (let i = 0; i < p.length - 1; i++) q.push([p[i][0] * 0.75 + p[i + 1][0] * 0.25, p[i][1] * 0.75 + p[i + 1][1] * 0.25], [p[i][0] * 0.25 + p[i + 1][0] * 0.75, p[i][1] * 0.25 + p[i + 1][1] * 0.75]);
        q.push(p[p.length - 1]); p = q;
      }
      return p.map(([x, y], k) => (k === 0 || k === p.length - 1 ? [x, y] : [Math.round(x * 100) / 100, Math.round(y * 100) / 100]));
    };
    const stops = [];
    r.path.forEach((i, k) => { if (k === 0 || k === r.path.length - 1 || (hexes[i].settlement >= 0 && settlements[hexes[i].settlement] && settlements[hexes[i].settlement].x != null)) stops.push(k); });
    let out = [];
    for (let q = 1; q < stops.length && out; q++) {
      const part = leg(pts[stops[q - 1]], pts[stops[q]]) || leg(pts[stops[q - 1]], pts[stops[q]], true);
      out = part ? out.concat(out.length ? part.slice(1) : part) : null;
    }
    if (!out) out = leg(pts[0], pts[pts.length - 1]) || leg(pts[0], pts[pts.length - 1], true); // some stop could not be reached: go straight for the end
    if (!out) continue;
    r.pts = out;
  }
}

// The direction a road leaves a place, from its line on the land a few miles out.
function leaveAngle(r, k, dir, hexes) {
  const h = hexes[r.path[k]];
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
      if (sid < 0) continue;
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
  }
  const tr = { capital: 4, city: 3, town: 2, fort: 1, village: 0 };
  for (const st of settlements) for (const e of st.exits) {
    e.to.sort((x, y) => tr[settlements[y].tier] - tr[settlements[x].tier]);
    e.toNames = e.to.map((id) => settlements[id].name);
    if (!e.toNames.length && e.ruin) e.toNames = [`the ruins of ${e.ruin}`];
  }
}
