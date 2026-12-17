// Where the water lies around each settlement, read from the world terrain, so that
// town maps put the sea, lake or river on the same side as the world map does.
// Angles are in map coordinates (x east, y south), like everything else.
import { HEX } from './hexgrid.js';
import { makeRng } from './rng.js';
import { TABLES } from './tables.js';
import { makeWater } from '../render/detailtile.js';
import { riverLines, brookLines, nearestRiver } from './riverlines.js';
import { makeSpline } from './ground.js';
import { CULTURES } from './culture.js';
import { townSize, boatable, dockReach } from '../places/size.js';

const MI = 12 / (HEX * Math.sqrt(3)); // miles per map unit

// Where in its hex each settlement stands (s.x, s.y in map units): the one spot used on
// every level, from the continent down to the town. A river town stands on the bank of
// its river, a port just back from the water's edge, the rest near the middle of their
// hex on dry land.
const M_PER_UNIT = MI * 1609.34; // metres in one map unit
const inHexMi = (u, v) => { const ax = Math.abs(u), ay = Math.abs(v); return ax <= 5.5 && ay <= 6.35 - ax / Math.sqrt(3); }; // inside the hex, clear of its edge
const inHexShore = (u, v) => { const ax = Math.abs(u), ay = Math.abs(v); return ax <= 5.75 && ay <= 6.65 - ax / Math.sqrt(3); }; // a port may stand nearer the edge: the sea is beyond it
export function siteSettlements({ seed, hexes, settlements, terrain: T }) {
  const wet = makeWater(T, seed);
  const lines = riverLines(T, seed), brooks = brookLines(T, seed).filter((r) => !r.wash);
  const base = makeSpline(T, T.elev);
  const elev = (x, y) => Math.max(0, base(x, y));
  // The lie of the land at a spot: how far it stands above the land within two miles
  // (elevation units; 0.01 is about 24 m), how steep it is, and whether it faces the sun.
  const lie = (x, y) => {
    const r = 2 / MI, d = 0.25 / MI;
    let m = 0;
    for (let k = 0; k < 8; k++) { const a = k * 0.785; m += elev(x + Math.cos(a) * r, y + Math.sin(a) * r); }
    const gx = (elev(x + d, y) - elev(x - d, y)) / 0.5, gy = (elev(x, y + d) - elev(x, y - d)) / 0.5; // per mile
    return { rel: elev(x, y) - m / 8, slope: Math.hypot(gx, gy), sunny: -gy }; // falling to the south faces the sun
  };
  const carrying = new Map(); // the rivers that carry boats, by the kind of country (found once for each)
  const sited = [], NEAR = TABLES.setting.founding.places.ground, STEP_U = HEX * Math.sqrt(3);
  for (const s of settlements) {
    const hx = hexes[s.hex], rng = makeRng(`${seed}:site:${s.id}`);
    const fort = s.tier === 'fort' || s.kind === 'guard post', camp = s.kind === 'mining camp';
    // How far back from the water the middle of the place stands (metres): room for its
    // houses between it and the bank, more for a bigger place.
    // A city laid out as a walled square stands wholly on one bank, the river by its wall.
    const square = (s.tier === 'city' || s.tier === 'capital') && CULTURES[s.culture] && CULTURES[s.culture].planned;
    const back = square ? townSize(s).R * 1.15 + 60 : { village: 45, town: 80, city: 120, capital: 140 }[s.tier] || 60;
    // On the sea or a lake the middle of the place is a short walk from the waterline, so
    // that its landing or harbour is part of it: a fishing village is all waterfront, a
    // city has streets between its market and its quay.
    // (Never nearer than 72 m: the hex map's grid is that coarse, and must show it on dry land.)
    const shoreBack = square ? back + 60 : Math.max(72, Math.min(200, townSize(s).R * 0.62));
    // (Its ground is looked for round the spot it was founded on, s.at, and not round the
    // middle of its hex; within the hex still, which holds it for the stages that ask one.)
    const spot = s.at || [hx.x, hx.y];
    const u0 = s.at ? Math.max(-4.5, Math.min(4.5, (s.at[0] - hx.x) * MI)) : 0, v0 = s.at ? Math.max(-4.5, Math.min(4.5, (s.at[1] - hx.y) * MI)) : 0;
    const cands = [[u0, v0, 0], [0, 0, 0]];
    for (let k = 0; k < 70; k++) cands.push(k % 2 ? [rng.range(-4.5, 4.5), rng.range(-4.5, 4.5), 0] : [u0 + rng.range(-2.5, 2.5), v0 + rng.range(-2.5, 2.5), 0]);
    // Spots on the banks of the rivers through this hex; of two picks, the bigger river.
    if (s.river && !fort) {
      const pool = [];
      for (const r of lines) {
        if (r.x1 < hx.x - 6 / MI || r.x0 > hx.x + 6 / MI || r.y1 < hx.y - 7 / MI || r.y0 > hx.y + 7 / MI) continue;
        for (let i = 1; i < r.pts.length; i++) if (inHexMi((r.pts[i][0] - hx.x) * MI, (r.pts[i][1] - hx.y) * MI)) pool.push([r, i]);
      }
      for (let k = 0; k < 70 && pool.length; k++) {
        let pick = pool[rng.int(0, pool.length - 1)];
        const other = pool[rng.int(0, pool.length - 1)];
        if (other[0].w > pick[0].w) pick = other;
        const [r, i] = pick, [ax, ay] = r.pts[i - 1], [bx, by] = r.pts[i], L = Math.hypot(bx - ax, by - ay) || 1;
        const side = rng.chance(0.5) ? 1 : -1, off = (r.w / 2 + back) / M_PER_UNIT;
        cands.push([(bx - ((by - ay) / L) * side * off - hx.x) * MI, (by + ((bx - ax) / L) * side * off - hx.y) * MI, 0]);
      }
    }
    // Spots just back from the shore: a coarse look for where land meets water, then a
    // fine walk to the waterline itself.
    const shore = [];
    if ((s.coastal || s.lakeside) && !fort) {
      const g = 0.15, n = Math.ceil(13.8 / g), w = new Uint8Array(n * n);
      const U = (k) => -6.9 + k * g;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) w[j * n + i] = wet(hx.x + U(i) / MI, hx.y + U(j) / MI) > 0.5 ? 1 : 0;
      for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) {
        if (w[j * n + i]) continue;
        const sx = w[j * n + i + 1] - w[j * n + i - 1], sy = w[(j + 1) * n + i] - w[(j - 1) * n + i], L = Math.hypot(sx, sy);
        if (L && inHexShore(U(i), U(j))) shore.push([U(i), U(j), sx / L, sy / L]);
      }
      for (let k = 0; k < 70 && shore.length; k++) {
        const [u, v, sx, sy] = shore[rng.int(0, shore.length - 1)];
        let t = 0;
        while (t < 0.4 && wet(hx.x + (u + sx * t) / MI, hx.y + (v + sy * t) / MI) <= 0.5) t += 0.006;
        if (t >= 0.4) continue;
        const d = t - shoreBack / 1609.34;
        cands.push([u + sx * d, v + sy * d, 1]);
      }
    }
    const shoreMi = (u, v) => { let b = 9; for (const q of shore) b = Math.min(b, Math.hypot(q[0] - u, q[1] - v)); return b + 0.07; };
    let best = [hx.x, hx.y], bs = -Infinity;
    for (const [u, v, onShore] of cands) {
      if (!(onShore ? inHexShore(u, v) : inHexMi(u, v))) continue;
      const x = hx.x + u / MI, y = hx.y + v / MI;
      if (wet(x, y) > (onShore ? 0.49 : 0.42)) continue; // dry, with a little margin (a spot measured back from the waterline needs less)
      let sc = -Math.hypot(u - u0, v - v0) * NEAR.pull;
      // (Nor does it crowd a place that already has its ground: the greater places choose first.)
      // (Two places founded near one another keep half of what lay between their spots.)
      for (const o of sited) if (Math.hypot(o[0] - x, o[1] - y) < Math.min(NEAR.sited * STEP_U, 0.5 * Math.hypot(o[2] - spot[0], o[3] - spot[1]))) { sc -= 40; break; }
      // Forts take the high ground; towns and villages sit low, in the valley or on its
      // edge, on gentle ground, and in hill country on the slope that faces the sun.
      const L = lie(x, y);
      if (fort) sc += L.rel * 2400 * 0.08; // metres above the land around
      else if (!camp) sc += -Math.max(0, L.rel) * 70 + Math.min(0, L.rel) * 10 - L.slope * 45 + Math.max(0, L.sunny) * 25;
      if (s.river && !fort) {
        const q = nearestRiver(lines, x, y, HEX);
        const bank = q.r ? (q.d * M_PER_UNIT - q.r.w / 2) / 1609.34 : 9; // miles from the water's edge
        sc -= Math.abs(bank - back / 1609.34) * 6 + (bank < 0.012 ? 50 : 0);
      }
      // Nobody builds in the bed of a brook (the stream a lake lies on: gen/terrain.js).
      if (brooks.length) { const q = nearestRiver(brooks, x, y, 0.5); if (q.r && (q.d * M_PER_UNIT - q.r.w / 2) / 1609.34 < 0.012) sc -= 50; }
      if (shore.length) sc -= Math.abs((onShore ? shoreBack / 1609.34 : shoreMi(u, v)) - shoreBack / 1609.34) * 3.5;
      if (sc > bs) { bs = sc; best = [x, y]; }
    }
    s.x = Math.round(best[0] * 1000) / 1000; s.y = Math.round(best[1] * 1000) / 1000;
    sited.push([s.x, s.y, spot[0], spot[1]]);
    // The water boats can use from here (s.harbour): the sea or a lake within reach of
    // the place, or else a river wide enough to carry them. The town map builds its docks
    // on this water; the world only needs to know which it is.
    const reach = dockReach(s);
    let shoreM = null, lakeWater = !s.coastal;
    if (s.coastal || s.lakeside) {
      out: for (let r = 0.01; r * 1609.34 <= reach; r += 0.01) for (let k = 0; k < 16; k++) {
        const wx = s.x + (Math.cos(k * 0.3927) * r) / MI, wy = s.y + (Math.sin(k * 0.3927) * r) / MI;
        if (wet(wx, wy) <= 0.5) continue;
        shoreM = Math.round(r * 1609.34);
        if (s.coastal && s.lakeside) {
          // Both the sea and a lake lie in this hex: which is this water?
          lakeWater = true;
          const cx = Math.floor(wx / T.CS), cy = Math.floor(wy / T.CS);
          for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const X = cx + i, Y = cy + j; if (X >= 0 && Y >= 0 && X < T.W && Y < T.H && T.ocean[Y * T.W + X]) lakeWater = false; }
        }
        break out;
      }
    }
    // (Whether boats can use it is judged on the river's true width, as the town's own map
    // judges it: a river an inch under the mark carries no boats in either.)
    let riverW = 0, riverTrue = 0;
    // (Asked of the land and not of the hex: a river that runs by the place is by it whether
    // or not the hex was counted a river's, and a place whose hex has a lake or the sea in
    // it but which stands out of reach of the water is not beside it.)
    { const q = nearestRiver(lines, s.x, s.y, HEX); if (q.r && q.d * M_PER_UNIT - q.r.w / 2 < reach) { riverW = Math.round(q.r.w); riverTrue = q.r.w; if (boatable(riverTrue, s.biome || hx.biome)) s.river = true; } }
    // (Not the nearest river only: a brook may run nearer the place than the river boats use,
    // and the town's own map builds its landing on any water within reach that carries them.)
    if (!boatable(riverTrue, s.biome || hx.biome)) {
      const b = s.biome || hx.biome;
      if (!carrying.has(b)) carrying.set(b, lines.filter((r) => boatable(r.w, b)));
      const q = carrying.get(b).length ? nearestRiver(carrying.get(b), s.x, s.y, HEX) : { r: null };
      if (q.r && q.d * M_PER_UNIT - q.r.w / 2 < reach) { riverW = Math.round(q.r.w); riverTrue = q.r.w; s.river = true; }
    }
    if (shoreM == null && !fort) { if (s.lakeside && !s.coastal) s.lakeside = false; }
    if (riverW) s.riverW = riverW;
    if (shoreM != null) s.shoreM = shoreM;
    s.harbour = shoreM != null ? (lakeWater ? 'lake' : 'sea') : boatable(riverTrue, s.biome || hx.biome) ? 'river' : null;
  }
}

export function siteGeometry({ hexes, settlements, terrain }) {
  const { W, H, CS, water, ocean, lake, rivers } = terrain;
  for (const s of settlements) {
    const hx = s.x != null ? { x: s.x, y: s.y } : hexes[s.hex];
    const R = HEX * 1.6;
    let sx = 0, sy = 0, lx = 0, ly = 0;
    const x0 = Math.max(0, Math.floor((hx.x - R) / CS)), x1 = Math.min(W - 1, Math.floor((hx.x + R) / CS));
    const y0 = Math.max(0, Math.floor((hx.y - R) / CS)), y1 = Math.min(H - 1, Math.floor((hx.y + R) / CS));
    for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
      const k = cy * W + cx;
      if (!water[k]) continue;
      const dx = (cx + 0.5) * CS - hx.x, dy = (cy + 0.5) * CS - hx.y, d = Math.hypot(dx, dy);
      if (d > R || d < 1e-6) continue;
      const w = 1 / (d + CS);
      if (lake[k]) { lx += (dx / d) * w; ly += (dy / d) * w; } else if (ocean[k]) { sx += (dx / d) * w; sy += (dy / d) * w; }
    }
    if (s.coastal && (sx || sy)) s.coastDir = Math.atan2(sy, sx);
    if (s.lakeside && (lx || ly)) s.lakeDir = Math.atan2(ly, lx);
    // River: the biggest river segment near the town gives its line and which side of
    // the town centre it passes.
    if (s.river) {
      let best = null, bd = Infinity;
      for (const seg of rivers) {
        const [ax, ay, bx, by, a] = seg;
        const mx = (ax + bx) / 2, my = (ay + by) / 2;
        const d = Math.hypot(mx - hx.x, my - hx.y);
        if (d > HEX * 1.2) continue;
        const score = d - Math.sqrt(a) * 2;
        if (score < bd) { bd = score; best = seg; }
      }
      if (best) {
        const [ax, ay, bx, by] = best;
        s.riverDir = Math.atan2(by - ay, bx - ax); // downstream
        // Signed distance of the town centre from the river line (+ = left of flow).
        const ux = Math.cos(s.riverDir), uy = Math.sin(s.riverDir);
        s.riverSide = Math.sign(-(hx.x - ax) * uy + (hx.y - ay) * ux) || 1;
      }
    }
  }
}
