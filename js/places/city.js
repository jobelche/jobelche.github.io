// Town layout, grown the way towns grow.
//
// 1. The site: the land surface around the town comes from the world map. The sea or
//    lake lies on the side the world map shows, the river runs the way it runs there,
//    and the local ground rises and falls a little.
// 2. Anchors: what the town grew up around. The first is whatever made the town (a
//    harbour, a river crossing, a crossroads market); bigger towns add later ones (a new
//    temple, a castle on high ground, a second market), each with its own dense core.
// 3. Density: high near each anchor, falling away with distance.
// 4. Streets: main roads come in from the world map's roads and run to the anchors;
//    side streets branch off them, more often and longer where density is high, and
//    lanes branch off those in the crowded cores.
// 5. Buildings: lots line every street, narrow and packed in the cores, wide and
//    gappy on the edges. The densest lots fill first, so towns thin out naturally.
// 6. Walls (where the town has them) wrap the dense core; suburbs spill outside.
import { makeRng } from '../gen/rng.js';
import { makeNoise } from '../gen/noise.js';
import { TYPES, WARD_TYPES, WARDS } from './types.js';
import { WARD_SHOPS, shopAllowed } from '../rules/economy.js';
import { settlementProfile } from './profile.js';
import { personName, familyName, tavernName, deity } from '../gen/names.js';
import { CULTURES } from '../gen/culture.js';

const G = 2; // occupancy grid cell, metres
const lerp = (a, b, t) => a + (b - a) * Math.max(0, Math.min(1, t));

export function generateCity(s) {
  const rng = makeRng(s.seed);
  const nz = makeNoise(rng);
  const profile = settlementProfile(s);
  const village = s.tier === 'village', fort = s.tier === 'fort';
  const camp = s.kind === 'mining camp', crossroads = s.kind === 'crossroads hamlet', estate = s.kind === 'estate';

  // Size of the dense core from population; buildings at roughly one per household.
  const pop = Math.max(30, s.pop || 200);
  const target = s.kind === 'guard post' ? 3 : crossroads ? 7 : estate ? 12 : Math.round(Math.max(8, Math.min(1500, pop / (village ? 5 : 6))));
  // Core radius from the ground the buildings need: about 150 m² each with yards and lanes.
  const R = Math.max(30, Math.min(420, Math.sqrt((target * 150) / Math.PI) * 1.15)) * (fort ? 0.9 : 1);
  const B = R * 3.2; // extent of the town map

  // ---- 1. Site: water from the world map, plus a gentle local relief.
  let water = null, river = null;
  const shoreDir = s.coastal && s.coastDir != null ? s.coastDir : s.lakeside && s.lakeDir != null ? s.lakeDir : null;
  // When the hex map says exactly where the shore and river are, use that, so the two
  // maps join; water too far off to touch the town is left to the hex map around it.
  const near = (d) => d == null || Math.abs(d) < R * 2.5;
  if (shoreDir != null && !fort && near(s.shoreDist)) {
    const c = s.shoreDist != null ? Math.max(R * 0.25, s.shoreDist) : R * rng.range(0.35, 0.7);
    water = { nx: Math.cos(shoreDir), ny: Math.sin(shoreDir), c, amp: R * 0.25, lake: !s.coastal, ph: rng.range(0, 100) };
  }
  if (s.river && !fort && near(s.riverOff)) {
    const dir = s.riverDir != null ? s.riverDir : rng.range(0, Math.PI * 2);
    const side = s.riverSide || (rng.chance(0.5) ? 1 : -1);
    const off = s.riverOff != null ? Math.max(-R * 2.5, Math.min(R * 2.5, s.riverOff)) : -side * R * rng.range(0.12, 0.35);
    river = { ux: Math.cos(dir), uy: Math.sin(dir), off, amp: R * (s.riverOff != null ? rng.range(0.04, 0.1) : rng.range(0.08, 0.2)), f: rng.range(0.8, 1.6) / R, ph: rng.range(0, 6.28),
      hw: s.riverW ? Math.max(3, Math.min(60, s.riverW / 2)) : village ? 5 : s.tier === 'town' ? 8 : s.tier === 'city' ? 11 : 14 };
  }
  const shoreAt = (t) => water.c + water.amp * (nz.fbm(t / (R * 0.9) + water.ph, 3.7, 3) - 0.5) * 2;
  const inSea = (x, y, pad = 0) => {
    if (!water) return false;
    const along = x * water.nx + y * water.ny, t = -x * water.ny + y * water.nx;
    return along > shoreAt(t) - pad;
  };
  // The river's wiggle is zero at the town's centre line, so it crosses where the hex says.
  const riverLat = (t) => river.off + river.amp * (Math.sin(t * river.f + river.ph) - Math.sin(river.ph)) + R * 0.06 * (nz.noise(t / (R * 0.4), 9.1) - nz.noise(0, 9.1));
  const inRiver = (x, y, pad = 0) => {
    if (!river) return false;
    const t = x * river.ux + y * river.uy, l = -x * river.uy + y * river.ux;
    return Math.abs(l - riverLat(t)) < river.hw + pad;
  };
  const inWater = (x, y, pad = 0) => inSea(x, y, pad) || inRiver(x, y, pad);
  const height = (x, y) => nz.fbm(x / (R * 1.5) + 40, y / (R * 1.5) + 40, 3) - (water ? ((x * water.nx + y * water.ny) / R) * 0.15 : 0);

  // ---- 2. Anchors
  const anchors = [];
  const dry = (x, y, pad = 6) => !inWater(x, y, pad);
  const findDry = (x, y) => {
    for (let r = 0; r < R; r += 6) for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2, px = x + Math.cos(a) * r, py = y + Math.sin(a) * r;
      if (dry(px, py, 10)) return [px, py];
    }
    return [x, y];
  };
  let first;
  if (water && !water.lake && !village) {
    const c = shoreAt(0) - 14;
    first = { type: 'port', x: water.nx * c, y: water.ny * c };
  } else if (water && water.lake && !village) {
    const c = shoreAt(0) - 12;
    first = { type: 'quay', x: water.nx * c, y: water.ny * c };
  } else if (river) {
    const l = riverLat(0) + (river.hw + 10) * (rng.chance(0.5) ? 1 : -1);
    first = { type: 'bridge', x: -river.uy * l, y: river.ux * l };
  } else first = { type: estate ? 'manor' : fort ? 'keep' : 'market', x: 0, y: 0 };
  [first.x, first.y] = findDry(first.x, first.y);
  anchors.push({ ...first, sigma: R * 0.55, strength: 1, old: true });
  const extra = fort || crossroads || estate || camp ? [] : village ? [] : s.tier === 'town' ? (rng.chance(0.6) ? ['temple'] : [])
    : s.tier === 'city' ? ['market', rng.pick(['temple', 'keep'])] : ['temple', 'keep', 'market'];
  if (first.type !== 'market' && !village && !extra.includes('market') && !fort && !crossroads && !estate && !camp) extra.unshift('market');
  for (const type of extra) {
    let best = null, bs = -Infinity;
    for (let k = 0; k < 30; k++) {
      const a = rng.range(0, Math.PI * 2), r = R * rng.range(0.35, 0.95);
      const x = first.x + Math.cos(a) * r, y = first.y + Math.sin(a) * r;
      if (!dry(x, y, 18)) continue;
      if (anchors.some((o) => Math.hypot(o.x - x, o.y - y) < R * 0.35)) continue;
      const score = type === 'keep' ? height(x, y) * 3 : -Math.hypot(x, y) / R + rng.next() * 0.5;
      if (score > bs) { bs = score; best = [x, y]; }
    }
    if (best) anchors.push({ type, x: best[0], y: best[1], sigma: R * 0.35, strength: 0.85, old: false });
  }
  // Culture: the ruling people's ways, blended with neighbours' near borders, and an older
  // empire's style surviving in the old core of towns it founded.
  const ck = CULTURES[s.culture] ? s.culture : 'hearth';
  const C = CULTURES[ck];
  const mix = s.cultureMix && s.cultureMix.length ? s.cultureMix : [[ck, 1]];
  const planned = C.planned && (s.tier === 'city' || s.tier === 'capital');
  if (planned) {
    // A planned city: square walls facing the four directions, the governor's seat in the
    // middle, markets and temple on the main axes.
    anchors.length = 0;
    anchors.push({ type: 'keep', x: 0, y: 0, sigma: R, strength: 0.9, old: true });
    for (const [type, x, y] of [['market', 0, R * 0.55], ['temple', 0, -R * 0.55]]) if (!inWater(x, y, 20)) anchors.push({ type, x, y, sigma: R * 0.4, strength: 0.9, old: false });
  }
  const cultureAt = (x, y) => {
    const old = anchors[0];
    if (s.oldCulture && Math.hypot(x - old.x, y - old.y) < old.sigma * 0.8 && rng.chance(0.45)) return s.oldCulture;
    let r = rng.next();
    for (const [c, w] of mix) { if ((r -= w) <= 0) return c; }
    return ck;
  };
  const density = (x, y) => {
    if (planned) {
      const out = Math.max(0, Math.abs(x) - R, Math.abs(y) - R);
      return 0.85 * Math.exp(-(out * out) / (2 * (R * 0.25) ** 2));
    }
    let d = 0;
    for (const a of anchors) d = Math.max(d, a.strength * Math.exp(-((x - a.x) ** 2 + (y - a.y) ** 2) / (2 * a.sigma * a.sigma)));
    return d;
  };

  // ---- Occupancy grid: 1 street, 2 building, 3 open space (plaza, quay, keep yard)
  const GW = Math.ceil((2 * B) / G);
  const grid = new Uint8Array(GW * GW);
  const gi = (x, y) => { const gx = Math.floor((x + B) / G), gy = Math.floor((y + B) / G); return gx < 0 || gy < 0 || gx >= GW || gy >= GW ? -1 : gy * GW + gx; };
  const markDisc = (x, y, r, v) => {
    for (let yy = y - r; yy <= y + r; yy += G) for (let xx = x - r; xx <= x + r; xx += G) {
      if ((xx - x) ** 2 + (yy - y) ** 2 > r * r) continue;
      const k = gi(xx, yy); if (k >= 0 && grid[k] === 0) grid[k] = v;
    }
  };
  const markLine = (ax, ay, bx, by, w, v) => {
    const L = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.ceil(L / (G * 0.7)));
    for (let i = 0; i <= n; i++) markDisc(ax + ((bx - ax) * i) / n, ay + ((by - ay) * i) / n, w / 2, v);
  };
  const rectFree = (cx, cy, w, h, rot, pad = 0.8) => {
    const c = Math.cos(rot), sn = Math.sin(rot);
    for (let v = -h / 2 - pad; v <= h / 2 + pad; v += G * 0.8) for (let u = -w / 2 - pad; u <= w / 2 + pad; u += G * 0.8) {
      const x = cx + u * c - v * sn, y = cy + u * sn + v * c;
      const k = gi(x, y);
      if (k < 0 || grid[k] !== 0 || inWater(x, y, 1)) return false;
    }
    return true;
  };
  const markRect = (cx, cy, w, h, rot, v = 2) => {
    const c = Math.cos(rot), sn = Math.sin(rot);
    for (let vv = -h / 2; vv <= h / 2; vv += G * 0.7) for (let u = -w / 2; u <= w / 2; u += G * 0.7) {
      const k = gi(cx + u * c - vv * sn, cy + u * sn + vv * c);
      if (k >= 0) grid[k] = v;
    }
  };

  // Open spaces at anchors
  const plazas = [];
  for (const a of anchors) {
    if (a.type === 'market') { const r = Math.max(10, R * 0.1); plazas.push({ x: a.x, y: a.y, r, kind: village ? 'green' : ck === 'qasr' ? 'bazaar' : 'market' }); markDisc(a.x, a.y, r, 3); }
    if (a.type === 'temple') {
      const r = Math.max(14, R * 0.09);
      plazas.push({ x: a.x, y: a.y, r, kind: 'temple' });
      if (C.tank) { const tx = a.x + r * 1.6, ty = a.y; const ts = Math.max(10, r * 0.8); plazas.push({ x: tx, y: ty, r: ts, kind: 'tank' }); markDisc(tx, ty, ts, 3); }
    }
    if (a.type === 'keep') { const r = Math.max(18, R * 0.12); plazas.push({ x: a.x, y: a.y, r, kind: 'keep' }); }
    if (a.type === 'port' || a.type === 'quay') { const r = Math.max(10, R * 0.08); plazas.push({ x: a.x, y: a.y, r, kind: 'quay' }); markDisc(a.x, a.y, r, 3); }
  }

  // ---- 4. Streets: a network grown the way towns grow. Roads come in from the world map
  // and join the network as soon as they meet it; side streets branch off at near right
  // angles and end where they meet another street, closing a block. A street that would
  // run close alongside another is dropped, so streets never bundle.
  const streets = [], segs = [];
  const SH = 24, shash = new Map();
  const addSeg = (ax, ay, bx, by, w, kind) => {
    const id = segs.length;
    segs.push({ ax, ay, bx, by, w, kind });
    for (let cy = Math.floor(Math.min(ay, by) / SH); cy <= Math.floor(Math.max(ay, by) / SH); cy++)
      for (let cx = Math.floor(Math.min(ax, bx) / SH); cx <= Math.floor(Math.max(ax, bx) / SH); cx++) {
        const k = cx * 100003 + cy;
        if (!shash.has(k)) shash.set(k, []);
        shash.get(k).push(id);
      }
  };
  const nearSegs = (x, y, r) => {
    const out = new Set();
    for (let cy = Math.floor((y - r) / SH); cy <= Math.floor((y + r) / SH); cy++)
      for (let cx = Math.floor((x - r) / SH); cx <= Math.floor((x + r) / SH); cx++) for (const id of shash.get(cx * 100003 + cy) || []) out.add(id);
    return out;
  };
  const toSeg = (sg, x, y) => {
    const dx = sg.bx - sg.ax, dy = sg.by - sg.ay, L2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - sg.ax) * dx + (y - sg.ay) * dy) / L2));
    const px = sg.ax + t * dx, py = sg.ay + t * dy;
    return { d: Math.hypot(x - px, y - py), px, py, ang: Math.atan2(dy, dx) };
  };
  const cross = (ax, ay, bx, by, sg) => {
    const rx = bx - ax, ry = by - ay, sx = sg.bx - sg.ax, sy = sg.by - sg.ay, den = rx * sy - ry * sx;
    if (Math.abs(den) < 1e-9) return null;
    const t = ((sg.ax - ax) * sy - (sg.ay - ay) * sx) / den, u = ((sg.ax - ax) * ry - (sg.ay - ay) * rx) / den;
    return t > 0 && t <= 1 && u >= 0 && u <= 1 ? { x: ax + rx * t, y: ay + ry * t } : null;
  };
  const addStreet = (pts, w, kind) => {
    for (let i = 1; i < pts.length; i++) {
      markLine(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], Math.max(w + 1, G * 1.5), 1);
      addSeg(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], w, kind);
    }
    const st = { pts, w, kind };
    streets.push(st);
    return st;
  };
  const angGap = (a, b) => { const d = Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))); return Math.min(d, Math.PI - d); };
  // Grow a street from (x, y) heading h. It stops where it meets the network (a junction),
  // at the water, where the town thins out, or at its length; it is dropped if it would
  // run alongside another street.
  const grow = (x, y, h, o) => {
    const pts = [[x, y]];
    let len = 0;
    for (let i = 0; i < 300; i++) {
      if (o.target) {
        const want = Math.atan2(o.target[1] - y, o.target[0] - x);
        h += Math.atan2(Math.sin(want - h), Math.cos(want - h)) * 0.3;
      }
      h += (nz.noise(x / 140 + 31, y / 140 + o.seed) - 0.5) * o.curve;
      let nx = x + Math.cos(h) * o.step, ny = y + Math.sin(h) * o.step;
      const wet = o.bridge ? (px, py) => inSea(px, py, 3) : (px, py) => inWater(px, py, 3); // main roads bridge rivers
      if (wet(nx, ny)) {
        let ok = false;
        for (const turn of [0.5, -0.5, 1, -1]) {
          const hh = h + turn, ax = x + Math.cos(hh) * o.step, ay = y + Math.sin(hh) * o.step;
          if (!wet(ax, ay)) { h = hh; nx = ax; ny = ay; ok = true; break; }
        }
        if (!ok) break;
      }
      if (Math.abs(nx) > B * 0.99 || Math.abs(ny) > B * 0.99) break;
      if (len >= o.free) {
        let hit = null, hd = Infinity;
        for (const id of nearSegs(nx, ny, o.snap + o.step)) {
          const sg = segs[id];
          const c = cross(x, y, nx, ny, sg);
          if (c) { const d = Math.hypot(c.x - x, c.y - y); if (d < hd) { hd = d; hit = c; } continue; }
          const q = toSeg(sg, nx, ny);
          if (q.d < o.snap && q.d < hd) { hd = q.d; hit = { x: q.px, y: q.py }; }
          if (o.noParallel && q.d < o.noParallel && angGap(h, q.ang) < 0.45) return null;
        }
        if (hit) { pts.push([hit.x, hit.y]); len += Math.hypot(hit.x - x, hit.y - y); return { pts, len, joined: true }; }
      }
      x = nx; y = ny; pts.push([x, y]); len += o.step;
      if (o.target && Math.hypot(o.target[0] - x, o.target[1] - y) < o.step) { pts.push([o.target[0], o.target[1]]); return { pts, len, joined: true }; }
      if (len >= o.max || (o.minD && density(x, y) < o.minD)) break;
    }
    return { pts, len, joined: false };
  };
  // Main roads: the roads that reach this place on the world map.
  const exitRoads = [];
  const exits = (s.exits || []).slice();
  if (!exits.length) exits.push({ angle: rng.range(0, Math.PI * 2), kind: 'cart track', toNames: [] });
  const ROADW = { 'imperial road': 9, 'long road': 7, 'cart track': 5, 'overgrown imperial road': 5 };
  for (const e of exits) {
    let ox = Math.cos(e.angle) * B * 0.98, oy = Math.sin(e.angle) * B * 0.98;
    if (inSea(ox, oy, 0)) {
      // A road that leaves along the coast: start where the land meets the map edge.
      for (let k = 1; k < 30; k++) {
        const a2 = e.angle + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.08;
        const x2 = Math.cos(a2) * B * 0.98, y2 = Math.sin(a2) * B * 0.98;
        if (!inSea(x2, y2, 0)) { ox = x2; oy = y2; break; }
      }
    }
    let target = anchors.slice().sort((a, b) => Math.hypot(a.x - ox, a.y - oy) - Math.hypot(b.x - ox, b.y - oy))[0];
    if (planned) {
      // Roads come in at the gate in the middle of the nearest wall.
      const gates = [[R, 0], [-R, 0], [0, R], [0, -R]].filter(([x, y]) => !inWater(x, y, 8));
      const g = gates.sort((a, b) => Math.hypot(a[0] - ox, a[1] - oy) - Math.hypot(b[0] - ox, b[1] - oy))[0] || [0, 0];
      target = { x: g[0] * 1.05, y: g[1] * 1.05 };
    }
    const g = grow(ox, oy, Math.atan2(target.y - oy, target.x - ox), { step: 10, curve: 0.12, snap: 12, free: 30, target: [target.x, target.y], max: B * 3, seed: exitRoads.length * 7, bridge: true });
    const pts = g.pts.reverse();
    const st = addStreet(pts, ROADW[e.kind] || 5, 'main');
    st.road = e.kind;
    exitRoads.push({ street: st, kind: e.kind, names: e.toNames || [], end: pts[pts.length - 1] });
  }
  // Planned grid
  if (planned) {
    const S = rng.range(48, 64);
    const n = Math.floor(R / S);
    for (let i = -n; i <= n; i++) {
      const p = i * S, main = i === 0;
      for (const vertical of [true, false]) {
        let seg = [];
        for (let t = -R; t <= R + 0.1; t += 8) {
          const x = vertical ? p : t, y = vertical ? t : p;
          if (inWater(x, y, 2)) { if (seg.length > 2) addStreet(seg, main ? 10 : 5, main ? 'main' : 'street'); seg = []; continue; }
          seg.push([x, y]);
        }
        if (seg.length > 2) addStreet(seg, main ? 10 : 5, main ? 'main' : 'street');
      }
    }
  }
  // Streets joining the anchors (they too stop when they meet the network).
  for (let i = 1; i < anchors.length && !planned; i++) {
    const a = anchors[i];
    const b = anchors.slice(0, i).sort((p, q) => Math.hypot(p.x - a.x, p.y - a.y) - Math.hypot(q.x - a.x, q.y - a.y))[0];
    const g = grow(a.x, a.y, Math.atan2(b.y - a.y, b.x - a.x), { step: 8, curve: 0.1, snap: 9, free: 16, target: [b.x, b.y], max: R * 3, seed: 50 + i, bridge: true });
    if (g.pts.length > 1) addStreet(g.pts, 7, 'main');
  }
  // Side streets and lanes branch off at near right angles where the town is dense.
  const inPlaza = (x, y) => plazas.some((p) => Math.hypot(p.x - x, p.y - y) < p.r + 6);
  const queue = planned ? [] : streets.map((st) => ({ st, level: 0 }));
  const maxStreets = fort ? 10 : crossroads || estate ? 4 : 20 + target / 8;
  let guard = 0;
  while (queue.length && streets.length < maxStreets && guard++ < 4000) {
    const { st, level } = queue.shift();
    const pts = st.pts;
    let next = rng.range(10, 30), along = 0;
    for (let i = 1; i < pts.length && streets.length < maxStreets; i++) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
      const L = Math.hypot(bx - ax, by - ay);
      const ang = Math.atan2(by - ay, bx - ax);
      while (next < along + L) {
        const d = next - along;
        const x = ax + Math.cos(ang) * d, y = ay + Math.sin(ang) * d;
        const D = density(x, y);
        const spacing = lerp(80, 34, D) * (level ? 1.25 : 1);
        if (D > (level ? 0.4 : 0.15) && level < 3 && !inPlaza(x, y)) {
          for (const side of [1, -1]) {
            if (!rng.chance(Math.min(0.92, 0.35 + D))) continue;
            const h = ang + side * Math.PI / 2 + rng.range(-0.15, 0.15);
            const sx = x + Math.cos(h) * (st.w / 2 + 0.5), sy = y + Math.sin(h) * (st.w / 2 + 0.5);
            // Don't start a street right next to another junction.
            const crowd = [...nearSegs(sx, sy, 14)].some((id) => { const sg = segs[id], q = toSeg(sg, sx + Math.cos(h) * 10, sy + Math.sin(h) * 10); return q.d < 7; });
            if (crowd) continue;
            const w = level === 0 ? 5 : level === 1 ? 4 : 3.2;
            const g = grow(sx, sy, h, { step: 7, curve: 0.08, snap: 7, free: 10, noParallel: 16, max: lerp(40, level ? 90 : 170, D) * rng.range(0.8, 1.2), minD: 0.07, seed: streets.length });
            if (!g || (!g.joined && g.len < 30) || g.len < 12) continue;
            const ns = addStreet(g.pts, w, level === 0 ? 'street' : 'lane');
            queue.push({ st: ns, level: level + 1 });
          }
        }
        next += spacing * rng.range(0.85, 1.15);
      }
      along += L;
    }
  }

  // ---- 5. Buildings: candidate lots along every street, densest first.
  const cands = [];
  for (const st of streets) {
    for (let i = 1; i < st.pts.length; i++) {
      const [ax, ay] = st.pts[i - 1], [bx, by] = st.pts[i];
      const L = Math.hypot(bx - ax, by - ay), ang = Math.atan2(by - ay, bx - ax);
      const vx = -Math.sin(ang), vy = Math.cos(ang);
      for (const side of [1, -1]) {
        let d = rng.range(0, 4);
        while (d < L) {
          const mx = ax + Math.cos(ang) * d, my = ay + Math.sin(ang) * d;
          const D = density(mx, my);
          const lotW = lerp(15, 6.5, D) * rng.range(0.85, 1.2);
          if (D > 0.04) {
            const depth = lerp(8, 14, D) * rng.range(0.8, 1.2);
            const set = (1 - D) * rng.range(0, 7);
            const gap = lerp(4, 0.3, D);
            const off = st.w / 2 + 0.6 + set + depth / 2;
            cands.push({ cx: mx + Math.cos(ang) * (lotW / 2) + vx * side * off, cy: my + Math.sin(ang) * (lotW / 2) + vy * side * off,
              w: Math.max(4, lotW - gap), h: depth, rot: ang, D, score: D + rng.next() * 0.15 });
            // In crowded cores, buildings fill the backs of the lots too (courtyard blocks).
            for (let row = 1; row <= (D > 0.6 ? 2 : D > 0.35 ? 1 : 0); row++) {
              const off2 = off + row * (depth + 1.2);
              cands.push({ cx: mx + Math.cos(ang) * (lotW / 2) + vx * side * off2, cy: my + Math.sin(ang) * (lotW / 2) + vy * side * off2,
                w: Math.max(4, lotW - gap), h: depth * 0.9, rot: ang, D: D * 0.95, score: D - 0.05 * row + rng.next() * 0.15 });
            }
          }
          d += lotW;
        }
      }
    }
  }
  cands.sort((a, b) => b.score - a.score);

  const buildings = [];
  const god = deity(rng, ck);
  let tavernIdx = 0;
  const westernTaverns = ck === 'hearth' || ck === 'thalassa';
  const nextTavernName = () => (westernTaverns && profile.tavernNames[tavernIdx++]) || tavernName(rng, ck);
  const addBuilding = (r, type, ward, b) => {
    const id = buildings.length;
    const bd = { id, cx: r.cx, cy: r.cy, w: r.w, h: r.h, rot: r.rot || 0, x: r.cx - r.w / 2, y: r.cy - r.h / 2, ward, type, district: b.district, seed: `${s.seed}:b${id}` };
    const bc = r.culture || ck;
    bd.culture = bc;
    const owner = personName(rng, bc);
    bd.owner = owner;
    if (type === 'shop') {
      const kinds = (WARD_SHOPS[ward] || WARD_SHOPS.residential).filter((k) => shopAllowed(k, s.tier));
      bd.shop = rng.pick(kinds);
      bd.name = rng.chance(0.5) ? `${owner.split(' ')[0]}'s ${bd.shop}` : `${familyName(rng)} ${bd.shop}`;
    } else if (type === 'tavern' || type === 'inn') bd.name = nextTavernName();
    else if (type === 'temple') bd.name = `Temple of ${god.name}`;
    else if (type === 'shrine') bd.name = `${CULTURES[bc].labels.shrine || 'Shrine'} of ${deity(rng, bc).name}`;
    else if (type === 'manor') bd.name = `${owner.split(' ').slice(-1)[0]} Manor`;
    else if (type === 'keep') bd.name = `${C.labels.keep || 'Keep'} of ${s.name}`;
    else if (type === 'guildhall') bd.name = `${['Merchants', 'Masons', 'Weavers', 'Smiths', 'Brewers', 'Millers', 'Shipwrights'][rng.int(0, 6)]}' Guildhall`;
    else bd.name = `${CULTURES[bc].labels[type] || TYPES[type].label} of ${owner}`;
    if (CULTURES[bc].labels[type]) bd.label = CULTURES[bc].labels[type];
    if (CULTURES[bc].labels[type]) bd.label = CULTURES[bc].labels[type];
    bd.shape = r.shape || 'rect';
    if (r.pen) bd.pen = r.pen;
    buildings.push(bd);
    return bd;
  };
  // Building shape by culture and setting; round and square shapes are made square-ish.
  const HALLS = new Set(['manor', 'keep', 'guildhall', 'inn']);
  const shapeFor = (type, bc, rural) => {
    const S = CULTURES[bc].shapes;
    const cat = type === 'temple' || type === 'shrine' ? 'temple' : HALLS.has(type) ? 'hall' : rural ? 'rural' : 'urban';
    return rng.weighted(S[cat]);
  };
  const fitShape = (c, shape) => {
    if (['round', 'dome', 'ring', 'pagoda', 'tower'].includes(shape)) { const d = Math.max(6, Math.min(c.w, c.h) * 1.05); return { ...c, w: d, h: d, shape }; }
    if (shape === 'square') { const d = Math.max(6, (c.w + c.h) / 2); return { ...c, w: d, h: d, shape }; }
    if (shape === 'long') return { ...c, w: Math.max(c.w, c.h) * 1.5, h: Math.max(5, Math.min(c.w, c.h) * 0.75), shape };
    if (shape === 'courtyard') return { ...c, w: Math.max(10, c.w * 1.2), h: Math.max(10, c.h * 1.1), shape };
    return { ...c, shape };
  };
  // Round houses in pen-keeping cultures get a round stock pen behind them.
  const tryPen = (c, bc, rural) => {
    const K = CULTURES[bc];
    if (!rural || !rng.chance(K.pens)) return null;
    const r = K.bigPens ? rng.range(9, 15) : rng.range(5, 8);
    for (const side of [1, -1]) {
      const off = c.h / 2 + r + 1.5;
      const px = c.cx - Math.sin(c.rot) * off * side, py = c.cy + Math.cos(c.rot) * off * side;
      if (rectFree(px, py, r * 1.6, r * 1.6, 0, 0.5)) { markDisc(px, py, r, 2); return { x: px, y: py, r }; }
    }
    return null;
  };

  // Districts: one per anchor first, then others spread around.
  if (camp) profile.districts = [{ name: 'The Diggings', trait: { key: 'Mining', desc: 'Huts, the minehead, ore sheds and spoil heaps, all within a shout of each other.' } }];
  if (fort) profile.districts = [{ name: 'The Garrison', trait: { key: 'Military', desc: "Barracks, stores, stables and the commander's hall, all inside one wall." } }];
  const districts = profile.districts.map((d, k) => {
    if (anchors[k]) return { ...d, x: anchors[k].x, y: anchors[k].y };
    const a = rng.range(0, Math.PI * 2), r = R * rng.range(0.5, 1.1);
    return { ...d, x: first.x + Math.cos(a) * r, y: first.y + Math.sin(a) * r };
  });
  const districtOf = (x, y) => {
    let best = 0, bd = Infinity;
    districts.forEach((p, k) => { const d = Math.hypot(p.x - x, p.y - y); if (d < bd) { bd = d; best = k; } });
    return best;
  };

  // Landmark buildings at their anchors.
  const anchorSize = { temple: [Math.min(46, 16 + R * 0.06), Math.min(26, 10 + R * 0.035)], keep: [Math.min(54, 18 + R * 0.07), Math.min(54, 18 + R * 0.07)], manor: [24, 16] };
  for (const a of anchors) {
    let sz = anchorSize[a.type === 'market' && fort ? 'keep' : a.type];
    if (sz) sz = sz.slice();
    if (!sz) continue;
    const rot = rng.range(-0.3, 0.3);
    // On the anchor if there is room; otherwise the nearest free ground facing it, smaller if need be.
    let spot = null;
    for (let shrink = 1; shrink >= 0.6 && !spot; shrink -= 0.2) {
      const w0 = sz[0] * shrink, h0 = sz[1] * shrink;
      for (let r = 0; r <= R * 0.35 && !spot; r += 6) {
        const n = r ? Math.max(8, Math.round(r / 4)) : 1;
        for (let k = 0; k < n; k++) {
          const t = (k / n) * Math.PI * 2, x = a.x + Math.cos(t) * r, y = a.y + Math.sin(t) * r;
          if (!inWater(x, y, Math.max(w0, h0) / 2) && rectFree(x, y, w0, h0, rot, 0)) { spot = { x, y, w: w0, h: h0 }; break; }
        }
      }
    }
    if (spot) {
      a.x = spot.x; a.y = spot.y; sz[0] = spot.w; sz[1] = spot.h;
      markRect(a.x, a.y, sz[0] + 6, sz[1] + 6, rot, 3);
      const type = a.type === 'keep' ? (fort ? 'barracks' : 'keep') : a.type === 'temple' ? 'temple' : 'manor';
      const bc = a.old && s.oldCulture ? s.oldCulture : ck;
      const shaped = fitShape({ cx: a.x, cy: a.y, w: sz[0], h: sz[1], rot }, shapeFor(type, bc, false));
      const bd = addBuilding({ ...shaped, culture: bc }, type, 'market', { district: districtOf(a.x, a.y) });
      if (a.type === 'manor') { bd.name = `${bd.owner.split(' ').slice(-1)[0]} ${rng.pick(['Villa', 'Hall', 'House', 'Court'])}`; bd.estateHouse = true; }
    }
  }
  // Village buildings follow what the village produces.
  const VT = {
    grain: [['farmhouse', 30], ['granary', 4]], cattle: [['farmhouse', 30]], pigs: [['farmhouse', 25]], goats: [['farmhouse', 20]],
    sheep: [['farmhouse', 25]], apples: [['farmhouse', 25]], honey: [['farmhouse', 20]],
    timber: [['woodcutter', 25]], charcoal: [['woodcutter', 25]], game: [['woodcutter', 12], ['farmhouse', 8]], furs: [['woodcutter', 15]],
    fish: [['fisherhut', 30]], salt: [['fisherhut', 20]], eels: [['fisherhut', 20]],
    iron: [['house', 15]], copper: [['house', 15]], stone: [['house', 15]], peat: [['house', 10], ['farmhouse', 10]],
  };
  const villageWeights = [['house', 20], ['smithy', 2]];
  for (const p of s.produce || []) villageWeights.push(...VT[p]);
  const nearAnchor = (x, y) => {
    let best = anchors[0], bd = Infinity;
    for (const a of anchors) { const d = Math.hypot(a.x - x, a.y - y) / a.sigma; if (d < bd) { bd = d; best = a; } }
    return [best, bd];
  };
  const wardFor = (c) => {
    if (fort) return 'fort';
    if (village) return 'village';
    const [a, rel] = nearAnchor(c.cx, c.cy);
    if ((a.type === 'port' || a.type === 'quay') && rel < 0.9) return 'docks';
    if (water && !water.lake && inSea(c.cx, c.cy, 30) && rng.chance(0.6)) return 'docks';
    if (a.type === 'market' && rel < 0.55) return 'market';
    if (a.type === 'port' && rel < 1.3 && c.D > 0.6) return 'market';
    if ((s.tier === 'city' || s.tier === 'capital') && c.D > 0.25 && c.D < 0.75 && height(c.cx, c.cy) > 0.56) return 'noble';
    if (c.D < 0.18 && s.tier !== 'town') return 'slums';
    if (c.D < 0.12) return rng.chance(0.4) ? 'slums' : 'residential';
    return rng.chance(0.3) ? 'craft' : 'residential';
  };
  for (const c0 of cands) {
    if (buildings.length >= target) break;
    const ward = wardFor(c0);
    const type = rng.weighted(ward === 'village' ? villageWeights : WARD_TYPES[ward]);
    const bc = cultureAt(c0.cx, c0.cy), rural = village || c0.D < 0.25;
    const c = { ...fitShape(c0, shapeFor(type, bc, rural)), culture: bc };
    if (!rectFree(c.cx, c.cy, c.w, c.h, c.rot)) continue;
    markRect(c.cx, c.cy, c.w, c.h, c.rot);
    if (['house', 'farmhouse', 'hovel'].includes(type)) c.pen = tryPen(c, bc, rural);
    addBuilding(c, type, ward, { district: districtOf(c.cx, c.cy) });
  }

  // Infill: in crowded cores, yards and gardens behind the street fronts fill up with
  // more buildings, packed around the anchors.
  if (!crossroads && !estate) {
    for (let tries = 0; tries < target * 16 && buildings.length < target; tries++) {
      const a = anchors[rng.int(0, anchors.length - 1)];
      const gx = (rng.next() + rng.next() + rng.next() - 1.5) * a.sigma * 1.6, gy = (rng.next() + rng.next() + rng.next() - 1.5) * a.sigma * 1.6;
      const x = a.x + gx, y = a.y + gy;
      const D = density(x, y);
      if (D < 0.2 || rng.next() > D * 1.3) continue;
      const rot = Math.atan2(gy, gx) + (rng.chance(0.5) ? Math.PI / 2 : 0) + rng.range(-0.15, 0.15);
      const w = lerp(11, 7, D) * rng.range(0.85, 1.2), h = lerp(8, 11, D) * rng.range(0.85, 1.15);
      const c0 = { cx: x, cy: y, w, h, rot, D };
      const ward = wardFor(c0);
      const type = rng.weighted(ward === 'village' ? villageWeights : WARD_TYPES[ward]);
      const bc = cultureAt(x, y);
      const c = { ...fitShape(c0, shapeFor(type, bc, village)), culture: bc };
      if (!rectFree(c.cx, c.cy, c.w, c.h, c.rot, 0.7)) continue;
      markRect(c.cx, c.cy, c.w, c.h, c.rot);
      addBuilding(c, type, ward, { district: districtOf(x, y) });
    }
  }

  // ---- Rules every place follows (same as before the rewrite).
  const ensure = (type, n, from = ['house', 'farmhouse'], minArea = 60) => {
    const have = buildings.filter((x) => x.type === type).length;
    const cs = buildings.filter((x) => from.includes(x.type) && x.w * x.h > minArea).sort((a, b) => density(b.cx, b.cy) - density(a.cx, a.cy)).slice(0, 40);
    for (let k = have; k < n && cs.length; k++) {
      const bd = cs.splice(rng.int(0, cs.length - 1), 1)[0];
      bd.type = type;
      bd.name = type === 'tavern' || type === 'inn' ? nextTavernName()
        : type === 'barracks' ? (s.tier === 'town' ? "Reeve's Hall" : "Sheriff's Office")
        : type === 'mill' ? `${s.name} Mill` : `${TYPES[type].label} of ${bd.owner}`;
    }
  };
  for (const bd of buildings) if (bd.type === 'barracks') bd.name = rng.chance(0.5) ? 'Watch House' : 'Guard Post';
  ensure('tavern', s.boom ? 6 : 1, ['house', 'farmhouse', 'fisherhut', 'woodcutter', 'hovel'].concat(fort ? ['warehouse', 'smithy', 'granary', 'shrine'] : []), village || fort ? 12 : 50);
  if (s.boom) {
    const gh = buildings.filter((x) => x.type === 'house' && x.w * x.h > 60).slice(0, 2);
    for (const bd of gh) { bd.type = 'shop'; bd.shop = 'Gambling House'; bd.name = `${bd.owner.split(' ')[0]}'s Gambling House`; }
  }
  if (!village && !fort) { ensure('inn', 1, ['house', 'shop'], 50); ensure('barracks', 1, ['house', 'shop', 'workshop'], 60); }
  if (fort) ensure('barracks', 2, ['house', 'warehouse', 'granary'], 20);
  // A small post that is nothing but barracks turns one of them into the canteen.
  if (fort && !buildings.some((x) => x.type === 'tavern')) {
    const bs = buildings.filter((x) => x.type === 'barracks').sort((x, y) => x.w * x.h - y.w * y.h);
    if (bs.length > 1) { bs[0].type = 'tavern'; bs[0].name = nextTavernName(); }
  }
  const sheriff = buildings.slice().sort((x, y) => y.w * y.h - x.w * x.h).find((x) => x.type === 'barracks');
  if (sheriff && !village) { sheriff.name = fort ? "Commander's Hall" : s.tier === 'town' ? "Reeve's Hall" : "Sheriff's Office"; sheriff.chief = true; }
  const prod = s.produce || [];
  if (village) {
    if ((prod.includes('grain') || s.river) && !crossroads) {
      // The mill stands by the river if there is one.
      const byRiver = river ? buildings.filter((x) => inRiver(x.cx, x.cy, 25) && x.type !== 'tavern').sort((a, b) => b.w * b.h - a.w * a.h)[0] : null;
      if (byRiver) { byRiver.type = 'mill'; byRiver.name = `${s.name} Mill`; } else ensure('mill', 1, ['house', 'farmhouse', 'granary'], 30);
    }
    if (prod.some((p) => ['iron', 'copper', 'stone'].includes(p))) ensure('minehead', 1, ['house', 'farmhouse'], 25);
    if (rng.chance(0.6) && !estate) ensure('shrine', 1, ['house'], 25);
    if (crossroads) {
      const order = ['tavern', 'smithy', 'shop', 'shrine'];
      const near = buildings.slice().sort((a, b) => Math.hypot(a.cx, a.cy) - Math.hypot(b.cx, b.cy));
      order.forEach((type, k) => {
        const bd = near[k];
        if (!bd) return;
        bd.type = type;
        bd.name = type === 'tavern' ? nextTavernName() : type === 'shop' ? `${bd.owner.split(' ')[0]}'s General Store` : type === 'shrine' ? `Shrine of ${deity(rng).name}` : `Smithy of ${bd.owner}`;
        if (type === 'shop') bd.shop = 'General Store';
      });
      for (const bd of near.slice(order.length)) { bd.type = 'house'; bd.name = `House of ${bd.owner}`; }
    } else if (estate) {
      ensure('granary', 2, ['house', 'farmhouse'], 20);
      for (const bd of buildings) if ((bd.type === 'house' || bd.type === 'farmhouse') && rng.chance(0.6)) { bd.type = 'hovel'; bd.name = "Labourers' cottage"; }
    } else if (!camp) {
      const m = buildings.filter((x) => x.type === 'house' || x.type === 'farmhouse').sort((x, y) => y.w * y.h - x.w * x.h)[0];
      if (m) { m.type = 'manor'; m.name = `The Manor of ${s.name}`; }
    }
  }

  // ---- Fields and farms outside the built-up area.
  const fields = [];
  const placeField = (cx, cy, w, h, rot, c) => {
    if (inWater(cx, cy, 8) || !rectFree(cx, cy, w, h, rot, 2)) return false;
    markRect(cx, cy, w, h, rot, 3);
    fields.push({ cx, cy, w, h, rot, c });
    return true;
  };
  if (crossroads) {
    for (let n = 0; n < 40 && fields.length < 16; n++) {
      const a = rng.range(0, Math.PI * 2), r = R * rng.range(1.6, 2.9);
      const cx = first.x + Math.cos(a) * r, cy = first.y + Math.sin(a) * r, rot = rng.range(-0.5, 0.5);
      if (!placeField(cx, cy, rng.range(40, 70), rng.range(30, 50), rot, rng.int(0, 3))) continue;
      const fc = fitShape({ cx: cx - 12, cy: cy - 8, w: rng.range(7, 11), h: rng.range(5, 8), rot }, shapeFor('farmhouse', ck, true));
      const bd = addBuilding({ ...fc, culture: ck }, 'farmhouse', 'village', { district: 0 });
      bd.name = `${bd.owner.split(' ').slice(-1)[0]} Farm`;
      bd.homestead = true;
    }
  } else {
    const nF = camp ? 12 : fort ? 10 : Math.min(160, 25 + target / 6) * (s.biome === 'desert' ? 0.3 : 1);
    for (let n = 0; n < nF * 4 && fields.length < nF; n++) {
      const a = rng.range(0, Math.PI * 2), r = R * rng.range(1.1, 2.8);
      const cx = first.x + Math.cos(a) * r, cy = first.y + Math.sin(a) * r;
      if (density(cx, cy) > 0.12) continue;
      const rot = a + rng.range(-0.3, 0.3);
      if (camp) placeField(cx, cy, rng.range(10, 25), rng.range(8, 18), rot, 4);
      else placeField(cx, cy, rng.range(30, 70), rng.range(20, 45), rot, rng.int(0, 3));
    }
  }

  // ---- 6. Walls around the dense core.
  const walled = !s.boom && !village && (planned || fort || (s.tier === 'town' ? rng.chance(0.6) : true) || (s.founded < -600 && rng.chance(0.8)));
  let wall = null;
  if (walled) {
    const core = buildings.filter((b) => density(b.cx, b.cy) > (fort ? 0 : 0.32));
    const wc = core.length ? [core.reduce((a, b) => a + b.cx, 0) / core.length, core.reduce((a, b) => a + b.cy, 0) / core.length] : [first.x, first.y];
    const BINS = 72, rad = new Float32Array(BINS);
    for (const b of core) {
      const a = Math.atan2(b.cy - wc[1], b.cx - wc[0]);
      const k = ((Math.round((a / (2 * Math.PI)) * BINS) % BINS) + BINS) % BINS;
      rad[k] = Math.max(rad[k], Math.hypot(b.cx - wc[0], b.cy - wc[1]) + Math.max(b.w, b.h) / 2 + 6);
    }
    const sm = new Float32Array(BINS);
    // Fill gaps, then smooth: walls run in long straight-ish stretches between towers.
    for (let pass = 0; pass < 3; pass++) {
      for (let k = 0; k < BINS; k++) sm[k] = Math.max(rad[k], (rad[(k + 1) % BINS] + rad[(k + BINS - 1) % BINS]) / 2 * 0.97, rad[(k + 2) % BINS] * 0.9, rad[(k + BINS - 2) % BINS] * 0.9);
      rad.set(sm);
    }
    for (let pass = 0; pass < 4; pass++) {
      for (let k = 0; k < BINS; k++) sm[k] = Math.max(rad[k] * 0.98, (rad[(k + 1) % BINS] + rad[k] * 2 + rad[(k + BINS - 1) % BINS]) / 4);
      rad.set(sm);
    }
    const minR = Math.max(...rad) * 0.45;
    if (planned) {
      const L = R + 8, pts = [];
      for (const [ax, ay, bx, by] of [[-L, -L, L, -L], [L, -L, L, L], [L, L, -L, L], [-L, L, -L, -L]]) for (let t = 0; t < 1; t += 1 / 18) pts.push([ax + (bx - ax) * t, ay + (by - ay) * t]);
      for (let k = 0; k < BINS; k++) rad[k] = 0;
      wall = { pts, cx: 0, cy: 0 };
    } else wall = { pts: [...rad].map((r, k) => { const a = (k / BINS) * Math.PI * 2, rr = Math.max(r, minR); return [wc[0] + Math.cos(a) * rr, wc[1] + Math.sin(a) * rr]; }), cx: wc[0], cy: wc[1] };
    // Gates: where main roads cross the wall line.
    wall.gates = [];
    const n = wall.pts.length;
    for (const st of streets.filter((x) => x.kind === 'main')) {
      for (let i = 1; i < st.pts.length; i++) {
        const [ax, ay] = st.pts[i - 1], [bx, by] = st.pts[i];
        for (let k = 0; k < n; k++) {
          const [cx, cy] = wall.pts[k], [dx, dy] = wall.pts[(k + 1) % n];
          const den = (bx - ax) * (dy - cy) - (by - ay) * (dx - cx);
          if (Math.abs(den) < 1e-9) continue;
          const t = ((cx - ax) * (dy - cy) - (cy - ay) * (dx - cx)) / den, u = ((cx - ax) * (by - ay) - (cy - ay) * (bx - ax)) / den;
          if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
            const gx = ax + (bx - ax) * t, gy = ay + (by - ay) * t;
            if (!inWater(gx, gy, 2) && !wall.gates.some((g) => Math.hypot(g.x - gx, g.y - gy) < 20)) wall.gates.push({ x: gx, y: gy, a: Math.atan2(by - ay, bx - ax), w: st.w });
          }
        }
      }
    }
  }

  // Old ruins beside the town.
  let ruins = null;
  if (s.ruinBeside) {
    for (let k = 0; k < 20 && !ruins; k++) {
      const a = rng.range(0, Math.PI * 2), r = R * rng.range(1.3, 1.9);
      const cx = first.x + Math.cos(a) * r, cy = first.y + Math.sin(a) * r;
      if (inWater(cx, cy, 30)) continue;
      const size = Math.max(25, R * 0.25), walls = [];
      for (let j = 0; j < 26; j++) {
        const x = cx + rng.range(-size, size), y = cy + rng.range(-size, size);
        if (inWater(x, y, 4)) continue;
        walls.push({ x, y, w: rng.range(6, 18), h: rng.range(6, 18), broken: rng.int(0, 3) });
      }
      ruins = { x: cx, y: cy, walls, name: s.ruinBeside };
    }
  }

  // Bounds for framing the view.
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const b of buildings) { x0 = Math.min(x0, b.cx); y0 = Math.min(y0, b.cy); x1 = Math.max(x1, b.cx); y1 = Math.max(y1, b.cy); }
  if (!buildings.length) { x0 = y0 = -R; x1 = y1 = R; }
  if (ruins) { x0 = Math.min(x0, ruins.x - 30); y0 = Math.min(y0, ruins.y - 30); x1 = Math.max(x1, ruins.x + 30); y1 = Math.max(y1, ruins.y + 30); }
  const m = Math.max(40, R * 0.3);

  return {
    settlement: s, profile, R, B, angle: 0, anchors, plazas, streets, exitRoads, buildings, fields, wall, walled: !!wall,
    water, river, shoreAt, riverLat, inWater, inSea, inRiver, districts, god, ruins,
    bounds: { x0: x0 - m, y0: y0 - m, x1: x1 + m, y1: y1 + m },
  };
}
