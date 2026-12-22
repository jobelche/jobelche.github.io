// The line of each road on the land, and what it does at every river.
//
// A road is the cheapest way between its two ends for the people who made it (Galin et
// al., "Procedural Generation of Roads", 2010), searched on a grid a little over half a
// mile fine, over the same hills the close-up map shades (ground.js).
//
//   Slope    Level going costs 1 a mile. A grade g costs 1 + (g/c)², where c is the
//            "critical slope" of Llobera & Sluckin (2007): about 8% for wagons, 10% for
//            pack and foot, as Herzog (2014) found for historic cart roads. Steeper than
//            c the road zig-zags instead, so the cost grows only in step with the climb.
//            Roads therefore keep to valleys and go round hills rather than over them.
//   Ground   Hollows are wet and swells are dry, so going is dearer in the one and
//            cheaper on the other (the old ridgeways and valley-shoulder roads); woods,
//            marsh and waste are slower than open country; and the going varies from
//            mile to mile for reasons no map shows. So even on a plain a road wanders.
//   Rivers   are lines, not grid squares: a step that cuts the drawn river pays for a
//            crossing, by the river's width and by who is building (van Leusen 2002 and
//            Herzog raised this price until paths stopped weaving across streams). A
//            crossing already made costs next to nothing, so roads gather at the fords
//            and bridges there are. Ground beside a river is soft, so a road follows a
//            valley on its shoulder, along one bank.
//   Reuse    Going is cheap on a road already there (Helbing's trail model: people
//            take the worn path, and new places join the nearest one). Where two
//            roads run together they are the same line, point for point.
//   Places   A road passes through a place on its way if that costs little; a village
//            the wrong side of a wide river is left to its own track and ferry.
//   Empire   Imperial roads were surveyed and built by the state: they pay little for
//            hills or bridges and are laid out in straight stretches from one sighting
//            point to the next. Everything else is a right of way worn by use, and
//            follows the lie of the land.
//
// Then every crossing is given what its traffic will pay for: see crossingKind.
import { TABLES } from './tables.js';
import { wayOf, wayFits, peopleState } from './culture.js';
import { HEX, hexAt } from './hexgrid.js';
import { SPOT_UNITS } from './habitability.js';
import { cellBiome } from './terrain.js';
import { makeGround, HEIGHT_M } from './ground.js';
import { makeNoise } from './noise.js';
import { makeRng } from './rng.js';
import { riverLines, brookLines } from './riverlines.js';
import { makeWater } from '../render/detailtile.js';
import { makeTarns } from './tarns.js';

const MI = 12 / (HEX * Math.sqrt(3)); // miles per map unit
const STEP_U = HEX * Math.sqrt(3); // map units to a hex step
const UNIT_M = MI * 1609.34; // metres per map unit
const G = 1; // routing grid, map units
const ROADK = 0.35; // going on a road already there, against 1 for open level ground
const STRIP = 2.5; // the ground right beside a road: join it or keep away, never run alongside
const SHORE = 1.5, SEA = 15, LINK = 1.6;
const ROUGH = { forest: 0.3, swamp: 1.5, desert: 0.25, tundra: 0.2, snow: 1.5, mountain: 0.3, hills: 0.1 };

// What each kind of road is to the people who made it: the grade it takes without
// zig-zagging, how much it minds soft ground by a river and rough country, and the price
// of a new crossing over a river w metres wide, in miles-or-so of level going.
export const ROAD_KINDS = {
  imperial: { crit: 0.12, bank: 1.3, rough: 0.4, ford: (w) => 2.5 + w / 30, straight: true },
  long: { crit: 0.08, bank: 2.2, rough: 1, ford: (w) => 1.5 + w / 12 },
  track: { crit: 0.1, bank: 2.2, rough: 1, ford: (w) => 1.2 + w / 8 },
};
export const roadKind = (r) => (r.ancient ? 'imperial' : r.long ? 'long' : 'track');

// How far out of its way a road will go to pass through a place (in miles-or-so of level
// going, crossings included). A city is where the road is going; a farm estate is not.
const pullOf = (s) => (s.tier === 'capital' || s.tier === 'city' ? Infinity : s.tier === 'town' ? 40 : s.kind === 'crossroads hamlet' || s.kind === 'guard post' ? 25 : s.tier === 'fort' ? 5 : s.kind === 'estate' || s.kind === 'mining camp' ? 3 : 6);

// Travellers a day between a road's two ends: more between big places, fewer with
// distance (a gravity model). Local market traffic is added at each crossing.
function throughTraffic(r, hexes, settlements) {
  const a = settlements[r.a], b = settlements[r.b];
  if (!a || !b) return 0;
  const miles = Math.max(6, Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]) * MI);
  return (0.0026 * (a.pop || 0) * (b.pop || 0)) / (miles * miles);
}

// What stands at a crossing. A bridge costs more the longer it must be, so it needs the
// traffic to pay for it: about 40 travellers a day for a 20-metre span, 170 for 60 m, 550
// for 150 m. A town at the bridge-foot pays part (tolls, bequests, a bridge estate). The
// realm keeps the bridges of an imperial road, and a garrison builds its own in timber.
// Otherwise people wade where the river is narrow enough, and pay a ferryman where it is
// not. Where only an abandoned imperial road crosses, its bridge has fallen.
const X = TABLES.setting.crossings;

// ---- Roads and towns growing together -----------------------------------------------------
// A road is what the traffic along it pays to keep (data/setting.json, "roads"): a
// footpath, a cart track, a made road, a paved highway. Travel is sent over the roads there
// are, between every pair of towns and from each village to its market, by the quickest
// way; each road then becomes what its traffic pays for, and each town grows by what passes
// through it; and travel is sent again over the better roads and between the bigger towns.
const RD = TABLES.setting.roads;
export const roadGrade = (traffic) => { let g = RD.ladder[0]; for (const step of RD.ladder) if (traffic >= step.from) g = step; return g.key; };
// A road's next step up, and how many more travellers a day would pay for it.
export function roadNext(r) {
  if (r.ancient || !r.grade) return null;
  const k = RD.ladder.findIndex((s) => s.key === r.grade), up = RD.ladder[k + 1];
  return up ? { to: up.name, more: Math.max(1, Math.ceil(up.from - (r.traffic || 0))) } : null;
}
export const roadName = (r) => (r.ancient ? (r.kept ? 'imperial road' : 'overgrown imperial road') : (RD.ladder.find((s) => s.key === r.grade) || RD.ladder[1]).name);
// (Reckoned on the land: the roads' own ways, spot by spot, are the net that travel goes over.
// Two roads are joined wherever their ways share a spot, and a place is on the net at the
// spot its roads set out from. No hex comes into it.)
const SPOT_OF = (p) => Math.round(p[0] / SPOT_UNITS - 0.5) + 100000 * Math.round(p[1] / SPOT_UNITS - 0.5);
export function growTogether(roads, hexes, settlements, settle = false) {
  // (settle: the towns have done their growing; the roads only take up their traffic.)
  const passing = new Map();
  const used = roads.filter((r) => r.way && r.way.length >= 2), adj = new Map();
  for (const r of used) if (!r.ancient) r.grade = r.grade || 'track';
  const going = (r) => (r.ancient ? (r.kept ? RD.going.highway : RD.going.path) : RD.going[r.grade]);
  // (Each stretch between two spots, with the road it is of and its length in hex steps.)
  const link = (a, b, r, len) => { if (!adj.has(a)) adj.set(a, []); adj.get(a).push([b, r, len]); };
  for (const r of used) { r.keys = r.way.map(SPOT_OF); for (let k = 1; k < r.way.length; k++) { const len = Math.hypot(r.way[k][0] - r.way[k - 1][0], r.way[k][1] - r.way[k - 1][1]) / STEP_U; link(r.keys[k - 1], r.keys[k], r, len); link(r.keys[k], r.keys[k - 1], r, len); } }
  const node = new Map(settlements.map((s) => [s, SPOT_OF(nodeAt(adj, s.at))]));
  const on = (s) => adj.has(node.get(s)), towns = settlements.filter((s) => s.tier !== 'village' && s.tier !== 'fort' && on(s));
  // (A village's market: the town it looks to, up through any village between.)
  const marketOf = (s) => { let p = s; for (let n = 0; n < 6 && p.parent >= 0 && settlements[p.parent]; n++) { p = settlements[p.parent]; if (p.tier !== 'village') return p; } return null; };
  const villages = settlements.filter((s) => s.tier === 'village' && on(s) && marketOf(s) && on(marketOf(s)));
  const base = new Map(towns.map((s) => [s, s.pop])), grown = new Map();
  const ekey = (a, b) => (a < b ? `${a}:${b}` : `${b}:${a}`);
  for (let round = 0; round < (settle ? 1 : RD.rounds); round++) {
    const flow = new Map(), add = (a, b, t) => flow.set(ekey(a, b), (flow.get(ekey(a, b)) || 0) + t);
    for (const a of towns) {
      // The quickest way from this town to everywhere on the roads.
      const start = node.get(a), best = new Map([[start, 0]]), prev = new Map(), hc = [0], hi = [start];
      const push = (c, i) => { let j = hc.length; hc.push(c); hi.push(i); while (j > 0) { const p = (j - 1) >> 1; if (hc[p] <= c) break; hc[j] = hc[p]; hi[j] = hi[p]; j = p; } hc[j] = c; hi[j] = i; };
      const pop = () => { const c = hc[0], i = hi[0], lc = hc.pop(), li = hi.pop(), m = hc.length; if (m) { let j = 0; for (;;) { let k = 2 * j + 1; if (k >= m) break; if (k + 1 < m && hc[k + 1] < hc[k]) k++; if (hc[k] >= lc) break; hc[j] = hc[k]; hi[j] = hi[k]; j = k; } hc[j] = lc; hi[j] = li; } return [c, i]; };
      while (hc.length) {
        const [c, i] = pop();
        if (c > best.get(i)) continue;
        for (const [n, r, len] of adj.get(i) || []) { const nc = c + going(r) * len; if (nc < (best.get(n) ?? Infinity)) { best.set(n, nc); prev.set(n, i); push(nc, n); } }
      }
      const send = (from, t) => { for (let i = from; prev.has(i); i = prev.get(i)) add(i, prev.get(i), t); };
      for (const b of towns) {
        if (b.id <= a.id || !best.has(node.get(b))) continue;
        const miles = Math.max(6, Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]) * MI);
        send(node.get(b), (RD.between * a.pop * b.pop) / (miles * miles));
      }
      for (const v of villages) if (marketOf(v) === a && best.has(node.get(v))) send(node.get(v), RD.market * v.pop);
    }
    // Each road is what its traffic pays for: the traffic over it, taken along its length.
    for (const r of used) {
      let t = 0;
      for (let k = 1; k < r.keys.length; k++) t += flow.get(ekey(r.keys[k - 1], r.keys[k])) || 0;
      r.traffic = Math.round((t / (r.keys.length - 1)) * 10) / 10;
      if (!r.ancient) r.grade = roadGrade(r.traffic);
    }
    // (What passes through every place on the roads, villages too.)
    const through = (s) => { let t = 0; const seen = new Set(); for (const [n] of adj.get(node.get(s))) { if (seen.has(n)) continue; seen.add(n); t += flow.get(ekey(node.get(s), n)) || 0; } return [t, seen.size]; };
    for (const s of settlements) if (on(s)) { const [t, ways] = through(s); passing.set(s, { through: Math.round(t / 2), ways }); }
    if (settle) break;
    // Each town grows by what passes through it.
    for (const s of towns) {
      const g = Math.min(RD.grow.most, Math.max(0, RD.grow.per * Math.log2(through(s)[0] / 2 / RD.grow.from)));
      grown.set(s, g);
      s.pop = Math.round((base.get(s) * (1 + g)) / 10) * 10;
    }
  }
  // (How many pass through in a day: what makes a place a crossroads for money too, gen/money.js.)
  for (const s of settlements) { const p = passing.get(s); if (p && p.through > 0) s.passes = p.through; else delete s.passes; }
  for (const [s, g] of grown) if (g >= 0.03) s.trade = Math.round(g * 100) / 100; else delete s.trade;
  for (const r of roads) {
    delete r.keys;
    if (r.traffic === undefined) r.traffic = 0;
    // A link between two towns is a made road, kept in repair for wagons, when its traffic
    // pays for that, or half as much where it joins two realms and earns tolls.
    if (r.link && r.way && r.way.length > 1) { const a = settlements[r.a], b = settlements[r.b]; r.long = r.grade === 'road' || r.grade === 'highway' || (!!a && !!b && a.realm !== b.realm && r.traffic >= RD.tollAt); }
  }
  return passing;
}
// The spot of the roads' net a place is at: where it was founded, if a road passes there, or
// the nearest spot that one does (within a spot or two: a road sets out from the nearest land).
function nodeAt(adj, at) {
  const i0 = Math.round(at[0] / SPOT_UNITS - 0.5), j0 = Math.round(at[1] / SPOT_UNITS - 0.5);
  for (let r = 0; r <= 2; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
    if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
    if (adj.has(i0 + di + 100000 * (j0 + dj))) return [(i0 + di + 0.5) * SPOT_UNITS, (j0 + dj + 0.5) * SPOT_UNITS];
  }
  return [(i0 + 0.5) * SPOT_UNITS, (j0 + 0.5) * SPOT_UNITS];
}

// Places change their kind by growing (data/setting.json, "roads.promote"): a village
// where roads meet becomes a market town, and a town that trade has made great a city.
// Returns those that changed, so that their people can be reckoned again as what they are.
export function promotePlaces(world, passing) {
  const { hexes, settlements } = world;
  // (No place grows into what its own people would not live in: a people who scorn a fixed
  // house do not come to rule from a city because a road made their camp rich.)
  const fits = () => (world.cultures || []).every((ck) => { const way = wayOf((world.peoples || {})[ck]); return !way || wayFits(way, peopleState(world, ck)); });
  const sound = fits();
  const P = RD.promote, STEPS = (a, b) => Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]) / (HEX * Math.sqrt(3)), changed = [];
  const busy = (s) => (passing.get(s) || { through: 0, ways: 0 });
  const cities = settlements.filter((s) => s.tier === 'town' && (s.trade || 0) >= P.city.trade && busy(s).through >= P.city.through).sort((a, b) => busy(b).through - busy(a).through).slice(0, P.city.most);
  for (const s of cities) { s.tier = 'city'; if (sound && !fits()) { s.tier = 'town'; continue; } s.grewFrom = 'town'; changed.push(s); }
  const villages = settlements.filter((s) => s.tier === 'village' && (busy(s).ways >= P.town.ways || busy(s).through >= P.town.through)).sort((a, b) => busy(b).through - busy(a).through);
  let made = 0;
  for (const s of villages) {
    if (made >= P.town.most) break;
    if (busy(s).through < P.town.through / 2) continue; // roads may meet where nobody passes
    if (settlements.some((o) => o !== s && o.tier !== 'village' && o.tier !== 'fort' && STEPS(o, s) < P.town.apart)) continue;
    s.tier = 'town';
    if (sound && !fits()) { s.tier = 'village'; continue; }
    s.grewFrom = 'village'; s.crossroads = busy(s).ways >= P.town.ways; delete s.pattern; delete s.kind;
    changed.push(s); made++;
  }
  return changed;
}
// What a bridge here would need (travellers a day), and a ferry.
export const bridgeNeed = (c) => { const span = c.w * c.skew; return Math.max(X.bridge.least, X.bridge.at20m * Math.pow(span / 20, X.bridge.power) * (c.town === 2 ? X.bridge.city : c.town === 1 ? X.bridge.town : 1)); };
export const ferryNeed = (c) => X.ferry.from + X.ferry.perMetre * c.w;
export function crossingKind(c) {
  const span = c.w * c.skew;
  if (c.state) return span <= X.bridge.stateLongest ? 'bridge' : 'ferry';
  if (c.old) return c.w <= X.wade ? 'ford' : 'ruin';
  const need = c.military && span <= X.bridge.garrison ? 0 : bridgeNeed(c);
  if (c.traffic >= need && span <= X.bridge.longest) return 'bridge';
  // (A ladder: waded for nothing while it can be; ferried once a ferryman can live by it,
  // or where it cannot be waded; bridged when the traffic will pay for the span.)
  return c.w > X.wade || c.traffic >= ferryNeed(c) ? 'ferry' : 'ford';
}
// Whether a bridge is of stone: the realm's, a city's, or one with traffic to spare.
export const bridgeOfStone = (c) => crossingKind(c) === 'bridge' && (!!c.state || c.town === 2 || c.traffic >= bridgeNeed(c) * X.stone);
// The next step up for a crossing, and how many more travellers a day would pay for it:
// where a way can be improved, and by how much it falls short.
export function crossingNext(c) {
  if (c.state || c.old) return null;
  const kind = crossingKind(c), span = c.w * c.skew;
  if (kind === 'ford') return { to: 'ferry', more: Math.max(1, Math.ceil(ferryNeed(c) - c.traffic)) };
  if (kind === 'ferry') return span <= X.bridge.longest ? { to: 'bridge', more: Math.max(1, Math.ceil(bridgeNeed(c) - c.traffic)) } : null;
  if (kind === 'bridge' && !bridgeOfStone(c)) return { to: 'stone bridge', more: Math.max(1, Math.ceil(bridgeNeed(c) * X.stone - c.traffic)) };
  return null;
}

function makeHeap() {
  let hc = new Float64Array(1024), hn = new Int32Array(1024), n = 0;
  return {
    get size() { return n; },
    clear() { n = 0; },
    push(c, v) {
      if (n === hc.length) { const c2 = new Float64Array(n * 2), n2 = new Int32Array(n * 2); c2.set(hc); n2.set(hn); hc = c2; hn = n2; }
      let i = n++;
      while (i > 0) { const p = (i - 1) >> 1; if (hc[p] <= c) break; hc[i] = hc[p]; hn[i] = hn[p]; i = p; }
      hc[i] = c; hn[i] = v;
    },
    top() { return hc[0]; },
    pop() {
      const v = hn[0], c = hc[--n], w = hn[n];
      let i = 0;
      for (;;) {
        let m = 2 * i + 1;
        if (m >= n) break;
        if (m + 1 < n && hc[m + 1] < hc[m]) m++;
        if (hc[m] >= c) break;
        hc[i] = hc[m]; hn[i] = hn[m]; i = m;
      }
      hc[i] = c; hn[i] = w;
      return v;
    },
  };
}

const chaikin = (p, passes) => {
  for (let it = 0; it < passes; it++) {
    const q = [p[0]];
    for (let i = 0; i < p.length - 1; i++) q.push([p[i][0] * 0.75 + p[i + 1][0] * 0.25, p[i][1] * 0.75 + p[i + 1][1] * 0.25], [p[i][0] * 0.25 + p[i + 1][0] * 0.75, p[i][1] * 0.25 + p[i + 1][1] * 0.75]);
    q.push(p[p.length - 1]); p = q;
  }
  return p;
};
const r2 = (v) => Math.round(v * 100) / 100;

export function roadGeometry({ seed, terrain: T, hexes, roads, settlements = [] }) {
  const CS = T.CS, GW = Math.ceil((T.W * CS) / G), GH = Math.ceil((T.H * CS) / G), GN = GW * GH;
  const ground = makeGround(T, seed), wetAt = makeWater(T, seed), lines = riverLines(T, seed), tarns = makeTarns(T, seed);
  const used = new Uint8Array(GN), near = new Uint8Array(GN), info = new Uint8Array(GN), hgt = new Float32Array(GN);
  const built = new Map(); // grid cell → { r: road, i: index of the point of its line there }
  const centre = (gi) => [((gi % GW) + 0.5) * G, (((gi / GW) | 0) + 0.5) * G];
  // Where a road's line passes within a grid cell: a little off its middle, so that a
  // road over even ground does not run dead straight along the grid. Never near water.
  const spot = (gi) => {
    const x = ((gi % GW) + 0.5) * G, y = (((gi / GW) | 0) + 0.5) * G, f = look(gi);
    if ((f & 3) !== 1 || (byBucket(x, y) && gap(x, y) < 0.8)) return [x, y];
    return [x + (going.noise(x * 0.83 + 71, y * 0.83) - 0.5) * 0.7 * G, y + (going.noise(x * 0.83, y * 0.83 + 137) - 0.5) * 0.7 * G];
  };
  const cellOf = (x, y) => Math.max(0, Math.min(GH - 1, Math.floor(y / G))) * GW + Math.max(0, Math.min(GW - 1, Math.floor(x / G)));

  // ---- Rivers as lines: every second point of the drawn line (pieces a furlong long:
  // any coarser and the line cuts the corner of a tight bend by more than the width of
  // the water, and a road laid beside it ends up in it), in buckets two units square.
  const BS = 2, RZW = Math.ceil((GW * G) / BS) + 1, RZH = Math.ceil((GH * G) / BS) + 1, bk = (ix, iy) => iy * RZW + ix;
  const piece = [], buckets = new Map(), rz = new Uint8Array(RZW * RZH);
  lines.forEach((r, ri) => {
    const n = r.pts.length;
    for (let k = 0; k < n - 1; k += 2) {
      const a = r.pts[k], b = r.pts[Math.min(n - 1, k + 2)], id = piece.length;
      piece.push([a[0], a[1], b[0], b[1], ri]);
      for (let iy = Math.floor(Math.min(a[1], b[1]) / BS); iy <= Math.floor(Math.max(a[1], b[1]) / BS); iy++)
        for (let ix = Math.floor(Math.min(a[0], b[0]) / BS); ix <= Math.floor(Math.max(a[0], b[0]) / BS); ix++) {
          if (ix < 0 || iy < 0 || ix >= RZW || iy >= RZH) continue;
          const q = bk(ix, iy);
          let L = buckets.get(q);
          if (!L) buckets.set(q, (L = []));
          L.push(id); rz[q] = 1;
        }
    }
  });
  const pstamp = new Int32Array(piece.length);
  let pmark = 0;
  // Where the straight line a→b cuts rivers: null, or a list of { x, y, w, skew }.
  const crossOf = (ax, ay, bx, by) => {
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx) / BS)), x1 = Math.min(RZW - 1, Math.floor(Math.max(ax, bx) / BS)), y0 = Math.max(0, Math.floor(Math.min(ay, by) / BS)), y1 = Math.min(RZH - 1, Math.floor(Math.max(ay, by) / BS));
    const rx = bx - ax, ry = by - ay;
    let out = null;
    pmark++;
    for (let iy = y0; iy <= y1; iy++) for (let ix = x0; ix <= x1; ix++) {
      if (!rz[bk(ix, iy)]) continue;
      for (const id of buckets.get(bk(ix, iy))) {
        if (pstamp[id] === pmark) continue;
        pstamp[id] = pmark;
        const p = piece[id], sx = p[2] - p[0], sy = p[3] - p[1], den = rx * sy - ry * sx;
        if (Math.abs(den) < 1e-12) continue;
        const t = ((p[0] - ax) * sy - (p[1] - ay) * sx) / den, u = ((p[0] - ax) * ry - (p[1] - ay) * rx) / den;
        if (t < 0 || t >= 1 || u < 0 || u >= 1) continue;
        (out || (out = [])).push({ x: ax + rx * t, y: ay + ry * t, w: lines[p[4]].w, skew: Math.min(2.2, (Math.hypot(rx, ry) * Math.hypot(sx, sy)) / Math.abs(den)) });
      }
    }
    return out;
  };
  const countX = (p) => { let n = 0; for (let k = 1; k < p.length; k++) { const X = crossOf(p[k - 1][0], p[k - 1][1], p[k][0], p[k][1]); if (X) n += X.length; } return n; };
  const byBucket = (x, y) => { const ix = (x / BS) | 0, iy = (y / BS) | 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (ix + dx >= 0 && iy + dy >= 0 && ix + dx < RZW && iy + dy < RZH && rz[bk(ix + dx, iy + dy)]) return true; return false; };
  // How far a spot is from the nearest river's water (map units; under 0 is in it).
  const gap = (x, y) => {
    const x0 = Math.max(0, Math.floor((x - 0.8) / BS)), x1 = Math.min(RZW - 1, Math.floor((x + 0.8) / BS)), y0 = Math.max(0, Math.floor((y - 0.8) / BS)), y1 = Math.min(RZH - 1, Math.floor((y + 0.8) / BS));
    let best = Infinity;
    for (let iy = y0; iy <= y1; iy++) for (let ix = x0; ix <= x1; ix++) {
      if (!rz[bk(ix, iy)]) continue;
      for (const id of buckets.get(bk(ix, iy))) {
        const p = piece[id], dx = p[2] - p[0], dy = p[3] - p[1], L2 = dx * dx + dy * dy || 1;
        const t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (y - p[1]) * dy) / L2));
        const d = Math.hypot(x - p[0] - t * dx, y - p[1] - t * dy) - lines[p[4]].w / 2 / UNIT_M;
        if (d < best) best = d;
      }
    }
    return best;
  };
  // How much of a line lies in a river beyond what its crossings account for (map
  // units): a road may cross the water, never run along in it. skip leaves out the
  // first stretch, where a riverside town stands at the water's edge.
  const wading = (p, skip = 0) => {
    let wet = 0, span = 0, run = 0;
    for (let k = 1; k < p.length; k++) {
      const [ax, ay] = p[k - 1], [bx, by] = p[k], L = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.ceil(L / 0.12));
      if (L < BS && !byBucket(ax, ay) && !byBucket(bx, by)) { run += L; continue; }
      for (let q = 0; q < n; q++) { run += L / n; if (run > skip && gap(ax + ((bx - ax) * (q + 0.5)) / n, ay + ((by - ay) * (q + 0.5)) / n) < 0) wet += L / n; }
      const X = crossOf(ax, ay, bx, by);
      if (X) for (const c of X) span += (c.w / UNIT_M) * c.skew + 0.12;
    }
    return Math.max(0, wet - span);
  };
  // What a grid node is, looked at once: 1 land, 2 shore, 3 water (sea, lake, or in a
  // river); +4 soft ground by a river. Its height goes in hgt.
  const coast = new Uint8Array(T.W * T.H); // terrain cells with water within two cells
  {
    const tmp = new Uint8Array(T.W * T.H);
    for (let y = 0; y < T.H; y++) for (let x = 0; x < T.W; x++) { let w = 0; for (let d = -2; d <= 2 && !w; d++) if (x + d >= 0 && x + d < T.W && T.water[y * T.W + x + d]) w = 1; tmp[y * T.W + x] = w; }
    for (let y = 0; y < T.H; y++) for (let x = 0; x < T.W; x++) { let w = 0; for (let d = -2; d <= 2 && !w; d++) if (y + d >= 0 && y + d < T.H && tmp[(y + d) * T.W + x]) w = 1; coast[y * T.W + x] = w; }
  }
  const look = (gi) => {
    let f = info[gi];
    if (f) return f;
    const x = ((gi % GW) + 0.5) * G, y = (((gi / GW) | 0) + 0.5) * G;
    const ci = Math.min(T.H - 1, Math.floor(y / CS)) * T.W + Math.min(T.W - 1, Math.floor(x / CS));
    const tarn = tarns.near(x, y), w = coast[ci] || tarn ? wetAt(x, y) : 0;
    const gp = rz[bk(Math.min(RZW - 1, (x / BS) | 0), Math.min(RZH - 1, (y / BS) | 0))] || byBucket(x, y) ? gap(x, y) : Infinity;
    if (w > 0.5 || gp < 0.04) f = 3;
    else { hgt[gi] = ground.elev(x, y) * HEIGHT_M; f = (w > 0.42 ? 2 : 1) | (gp < 0.3 ? 4 : 0) | (tarn ? 8 : 0); } // +8: a tarn somewhere near
    return (info[gi] = f);
  };
  // How good the going is at a node, against 1 for open level ground: rough country,
  // wet hollows and dry swells, and the luck of the ground.
  const going = makeNoise(makeRng(`${seed}:going`));
  const gk = new Float32Array(GN);
  const groundK = (gi) => {
    const x = gi % GW, y = (gi / GW) | 0, h = hgt[gi];
    const at = (g) => ((look(g) & 3) === 3 ? h : hgt[g]);
    const lap = x > 0 && y > 0 && x < GW - 1 && y < GH - 1 ? (at(gi - 1) + at(gi + 1) + at(gi - GW) + at(gi + GW)) / 4 - h : 0; // + in a hollow
    const wet = Math.max(-1, Math.min(1, lap / (1.2 + 0.004 * h)));
    const px = (x + 0.5) * G, py = (y + 0.5) * G, ci = Math.min(T.H - 1, Math.floor(py / CS)) * T.W + Math.min(T.W - 1, Math.floor(px / CS));
    const rough = ROUGH[cellBiome(h / HEIGHT_M, T.rain[ci], T.temp[ci])] || 0;
    return (gk[gi] = (1 + rough) * (1 + 0.35 * wet) * (1 + 0.5 * (going.fbm(px / 3.1, py / 3.1, 2) - 0.5)));
  };
  const kn = (gi, f, cls, strip) => (used[gi] ? ROADK : (1 + ((gk[gi] || groundK(gi)) - 1) * cls.rough) * ((f & 3) === 2 ? SHORE : 1) * (f & 4 ? cls.bank : 1) * (strip ? STRIP : 1));
  const grade = (g, cls) => (g <= cls.crit ? 1 + (g / cls.crit) * (g / cls.crit) : (2 * g) / cls.crit);

  // ---- Crossings already made, so later roads use them.
  const made = new Map();
  const mkey = (x, y) => Math.floor(y) * 4096 + Math.floor(x);
  const isMade = (x, y) => {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) for (const q of made.get(mkey(x + dx, y + dy)) || []) if (Math.hypot(q[0] - x, q[1] - y) < 0.9) return true;
    return false;
  };
  const price = (q, cls, onRoad, ctx) => {
    if (onRoad && isMade(q.x, q.y)) return 0.5 + q.w / 100;
    let c = cls.ford(q.w) * q.skew;
    for (const t of ctx.towns) if (Math.hypot(t[0] - q.x, t[1] - q.y) < 1.6) { c *= t[2]; break; }
    return c;
  };
  const xmemo = new Map();
  const stepCross = (ga, gb, ax, ay, bx, by) => {
    const x0 = (Math.min(ax, bx) / BS) | 0, x1 = (Math.max(ax, bx) / BS) | 0, y0 = (Math.min(ay, by) / BS) | 0, y1 = (Math.max(ay, by) / BS) | 0;
    if (!rz[bk(x0, y0)] && !rz[bk(x1, y0)] && !rz[bk(x0, y1)] && !rz[bk(x1, y1)]) return null;
    const key = ga < gb ? ga * GN + gb : gb * GN + ga;
    let X = xmemo.get(key);
    if (X === undefined) { X = crossOf(ax, ay, bx, by); xmemo.set(key, X); }
    return X;
  };

  // A step between two dry nodes can still clip the outside of a river's bend without
  // crossing its middle line: that is running in the river, and no road does it.
  const wmemo = new Map();
  const stepWet = (ga, gb, ax, ay, bx, by) => {
    const key = ga < gb ? ga * GN + gb : gb * GN + ga;
    let v = wmemo.get(key);
    if (v === undefined) { v = wading([[ax, ay], [bx, by]]) > 0.06; wmemo.set(key, v); }
    return v;
  };

  // ---- The search. A frame is the piece of the grid one road may use: the cells within
  // about a hex of its hexes, or (loose) everything near, sea included at a ferry's price.
  const SDX = [], SDY = [], SLEN = [];
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    if ((!dx && !dy) || Math.abs(dx) + Math.abs(dy) === 4 || ((Math.abs(dx) === 2 || Math.abs(dy) === 2) && dx % 2 === 0 && dy % 2 === 0)) continue;
    SDX.push(dx); SDY.push(dy); SLEN.push(Math.hypot(dx, dy) * G);
  }
  const heap = makeHeap();
  const frameFor = (pts, hubs, loose) => {
    const R = HEX * 1.05, pad = loose ? 48 : R * 1.8;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    x0 = Math.max(0, Math.floor((x0 - pad) / G)); y0 = Math.max(0, Math.floor((y0 - pad) / G)); x1 = Math.min(GW - 1, Math.ceil((x1 + pad) / G)); y1 = Math.min(GH - 1, Math.ceil((y1 + pad) / G));
    const lw = x1 - x0 + 1, lh = y1 - y0 + 1, n = lw * lh, mask = new Uint8Array(n);
    if (loose) mask.fill(1);
    else for (let k = 0; k < pts.length - 1; k++) {
      const [ax, ay] = pts[k], [bx, by] = pts[k + 1], dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1;
      const cx0 = Math.max(x0, Math.floor((Math.min(ax, bx) - pad) / G)), cx1 = Math.min(x1, Math.ceil((Math.max(ax, bx) + pad) / G)), cy0 = Math.max(y0, Math.floor((Math.min(ay, by) - pad) / G)), cy1 = Math.min(y1, Math.ceil((Math.max(ay, by) + pad) / G));
      for (let y = cy0; y <= cy1; y++) for (let x = cx0; x <= cx1; x++) {
        const li = (y - y0) * lw + (x - x0);
        if (mask[li]) continue;
        const px = (x + 0.5) * G, py = (y + 0.5) * G, t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L2)), d = Math.hypot(px - ax - t * dx, py - ay - t * dy);
        if (d <= R || (d <= pad && used[y * GW + x])) mask[li] = 1; // may reach a road nearby
      }
    }
    // Around the places a road serves, roads fan out freely: the strip beside a road
    // already there is no dearer than anywhere else (mask value 2).
    for (const [hx, hy] of hubs) for (let y = Math.floor((hy - 2.6) / G); y <= Math.floor((hy + 2.6) / G); y++) for (let x = Math.floor((hx - 2.6) / G); x <= Math.floor((hx + 2.6) / G); x++) {
      const lx = x - x0, ly = y - y0;
      if (lx >= 0 && ly >= 0 && lx < lw && ly < lh && mask[ly * lw + lx] && Math.hypot((x + 0.5) * G - hx, (y + 0.5) * G - hy) <= 2.6) mask[ly * lw + lx] = 2;
    }
    const buf = () => ({ dist: new Float32Array(n), prev: new Int32Array(n), done: new Uint8Array(n), want: new Uint8Array(n) });
    return { x0, y0, lw, lh, mask, kf: new Float32Array(n), A: buf(), B: buf(), loose };
  };
  // The grid nodes a place joins the grid by: those around it, on land.
  const linksOf = (F, p) => {
    for (const reach of [LINK, LINK * 2.5]) {
      const out = [];
      for (let y = Math.floor((p[1] - reach) / G); y <= Math.floor((p[1] + reach) / G); y++) for (let x = Math.floor((p[0] - reach) / G); x <= Math.floor((p[0] + reach) / G); x++) {
        const lx = x - F.x0, ly = y - F.y0;
        if (lx < 0 || ly < 0 || lx >= F.lw || ly >= F.lh || Math.hypot((x + 0.5) * G - p[0], (y + 0.5) * G - p[1]) > reach) continue;
        const li = ly * F.lw + lx;
        if (F.mask[li] && (F.loose || (look(y * GW + x) & 3) !== 3)) out.push(li);
      }
      if (out.length) return out;
    }
    return [];
  };
  // From a place to a node beside it. A riverside town stands at the water's edge, so
  // the way out of it must head inland or cross: it may not run along in the river.
  const linkCost = (p, F, li, cls, ctx) => {
    const gi = (F.y0 + ((li / F.lw) | 0)) * GW + F.x0 + (li % F.lw), f = look(gi), [cx, cy] = centre(gi), d = Math.hypot(cx - p[0], cy - p[1]);
    if (d < 1e-6) return 0;
    if ((f & 3) === 3) return d * SEA;
    if (!F.loose && wetAt((cx + p[0]) / 2, (cy + p[1]) / 2) > 0.5) return Infinity;
    if (p.h == null) p.h = ground.metres(p[0], p[1]);
    let c = d * 0.5 * (1 + kn(gi, f, cls, false)) * (used[gi] ? 1 : grade(Math.abs(hgt[gi] - p.h) / (d * UNIT_M), cls));
    const X = crossOf(p[0], p[1], cx, cy);
    if (X) for (const q of X) c += price(q, cls, !!used[gi], ctx);
    return c + 25 * wading([p, [cx, cy]], 0.12);
  };
  // Cheapest going from one place to every node that matters (Dijkstra, outward from src).
  const spread = (F, B, src, needs, cls, ctx) => {
    const { x0, y0, lw, lh, mask, kf, loose } = F, { dist, prev, done, want } = B;
    dist.fill(Infinity); done.fill(0); prev.fill(-1); want.fill(0);
    heap.clear();
    let remaining = 0;
    for (const p of needs) for (const li of linksOf(F, p)) if (!want[li]) { want[li] = 1; remaining++; }
    for (const li of linksOf(F, src)) { const c = linkCost(src, F, li, cls, ctx); if (c < dist[li]) { dist[li] = c; prev[li] = -2; heap.push(c, li); } }
    const crit = cls.crit;
    while (heap.size) {
      const d = heap.top(), li = heap.pop();
      if (done[li]) continue;
      done[li] = 1;
      if (want[li] && --remaining === 0) break;
      const lx = li % lw, ly = (li / lw) | 0, gx = x0 + lx, gy = y0 + ly, gi = gy * GW + gx, fa = look(gi), wa = (fa & 3) === 3;
      const ax = (gx + 0.5) * G, ay = (gy + 0.5) * G, ha = hgt[gi], ua = used[gi];
      const ka = wa ? 0 : kf[li] || (kf[li] = kn(gi, fa, cls, near[gi] && mask[li] !== 2));
      for (let q = 0; q < 16; q++) {
        const nx = lx + SDX[q], ny = ly + SDY[q];
        if (nx < 0 || ny < 0 || nx >= lw || ny >= lh) continue;
        const lj = ny * lw + nx;
        if (done[lj] || !mask[lj]) continue;
        const gj = gi + SDY[q] * GW + SDX[q], fb = look(gj), len = SLEN[q];
        let c;
        if (wa || (fb & 3) === 3) { if (!loose) continue; c = len * SEA; }
        else {
          const road = ua && used[gj], bx = ax + SDX[q] * G, by = ay + SDY[q] * G;
          // An inlet too narrow for the grid still stops a road, and so does a tarn.
          if (!loose && !road && ((fa & 3) === 2 || (fb & 3) === 2) && wetAt((ax + bx) / 2, (ay + by) / 2) > 0.5) continue;
          if (!loose && !road && (fa | fb) & 8 && (tarns.at(ax * 0.75 + bx * 0.25, ay * 0.75 + by * 0.25) > 0 || tarns.at((ax + bx) / 2, (ay + by) / 2) > 0 || tarns.at(ax * 0.25 + bx * 0.75, ay * 0.25 + by * 0.75) > 0)) continue;
          if (!loose && !road && (fa | fb) & 4 && stepWet(gi, gj, ax, ay, bx, by)) continue;
          c = len * 0.5 * (ka + (kf[lj] || (kf[lj] = kn(gj, fb, cls, near[gj] && mask[lj] !== 2))));
          if (!road) { const g = Math.abs(hgt[gj] - ha) / (len * UNIT_M); c *= g <= crit ? 1 + (g / crit) * (g / crit) : (2 * g) / crit; }
          const X = stepCross(gi, gj, ax, ay, bx, by);
          if (X) for (const x of X) c += price(x, cls, road, ctx);
        }
        c += d;
        if (c < dist[lj]) { dist[lj] = c; prev[lj] = li; heap.push(c, lj); }
      }
    }
  };
  // The way from a place back to the source of a spread: its cost and its grid cells.
  const pathFrom = (F, B, p, cls, ctx) => {
    let best = -1, bc = Infinity;
    for (const li of linksOf(F, p)) { if (B.dist[li] === Infinity) continue; const c = linkCost(p, F, li, cls, ctx) + B.dist[li]; if (c < bc) { bc = c; best = li; } }
    if (best < 0) return null;
    const cells = [];
    for (let li = best; li >= 0; li = B.prev[li]) cells.push((F.y0 + ((li / F.lw) | 0)) * GW + F.x0 + (li % F.lw));
    return { cost: bc, cells };
  };

  // ---- From a chain of places and grid cells to the line on the map.
  const skey = (p) => `${p[0]},${p[1]}`;
  const round = (p) => p.map(([x, y], k) => (k === 0 || k === p.length - 1 ? [x, y] : [r2(x), r2(y)]));
  // An ordinary road: corners rounded, so long as that adds no river crossing and puts
  // no stretch of it in the water.
  const soften = (p) => {
    const base = countX(p), wet = wading(p) + 0.05;
    for (let passes = 2; passes > 0; passes--) { const q = round(chaikin(p, passes)); if (countX(q) <= base && wading(q) <= wet) return q; }
    return round(p);
  };
  // An imperial road: straight from one sighting point to the next, wherever a straight
  // line stays on dry land, climbs no worse than 1 in 6 and adds no bridge.
  const TOL = 1.5;
  const straighten = (p) => {
    const keep = new Uint8Array(p.length);
    keep[0] = keep[p.length - 1] = 1;
    const ok = (i, j) => {
      const [ax, ay] = p[i], [bx, by] = p[j], L = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.ceil(L / 0.5));
      let ph = null;
      for (let k = 0; k <= n; k++) {
        const x = ax + ((bx - ax) * k) / n, y = ay + ((by - ay) * k) / n;
        if (wetAt(x, y) > 0.47) return false;
        const h = ground.metres(x, y);
        if (ph != null && Math.abs(h - ph) / ((L / n) * UNIT_M) > 0.16) return false;
        ph = h;
      }
      const X = crossOf(ax, ay, bx, by);
      return (X ? X.length : 0) <= countX(p.slice(i, j + 1)) && wading([p[i], p[j]]) < 0.05;
    };
    const rec = (i, j) => {
      if (j <= i + 1) return;
      const [ax, ay] = p[i], [bx, by] = p[j], dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1;
      let far = -1, fd = 0;
      for (let k = i + 1; k < j; k++) {
        const t = Math.max(0, Math.min(1, ((p[k][0] - ax) * dx + (p[k][1] - ay) * dy) / L2)), d = Math.hypot(p[k][0] - ax - t * dx, p[k][1] - ay - t * dy);
        if (d > fd) { fd = d; far = k; }
      }
      if (fd <= TOL && ok(i, j)) return;
      if (far < 0 || fd < 0.05) far = (i + j) >> 1;
      keep[far] = 1; rec(i, far); rec(far, j);
    };
    rec(0, p.length - 1);
    const v = p.filter((q, k) => keep[k]), out = [v[0]];
    for (let k = 1; k < v.length; k++) { // points every half unit, so later roads can join anywhere
      const [ax, ay] = v[k - 1], [bx, by] = v[k], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 0.5));
      for (let q = 1; q <= n; q++) out.push([ax + ((bx - ax) * q) / n, ay + ((by - ay) * q) / n]);
    }
    return round(out);
  };
  // Points that more than one road passes through exactly: places, and the points where
  // one road joins or crosses another. "x,y" → Map(road → index of the point in its line).
  const special = new Map(), specialOf = [];
  const note = (ri, p, k) => {
    const key = skey(p);
    let m = special.get(key);
    if (!m) special.set(key, (m = new Map()));
    if (!m.has(ri)) { m.set(ri, k); (specialOf[ri] || (specialOf[ri] = [])).push(key); }
  };
  // Where road a and road b join, nearest to a spot: the index of that point in each.
  const joint = (a, b, at) => {
    let best = null, bd = 3;
    for (const key of specialOf[a] || []) {
      const m = special.get(key);
      if (!m.has(b)) continue;
      const q = roads[a].pts[m.get(a)], d = Math.hypot(q[0] - at[0], q[1] - at[1]);
      if (d < bd) { bd = d; best = { a: m.get(a), b: m.get(b) }; }
    }
    return best;
  };
  const lineOf = (chain, cls, own, marks) => {
    // The chain as places, open ground, and runs along roads already there.
    const items = [];
    for (let i = 0; i < chain.length;) {
      const c = chain[i];
      if (typeof c !== 'number') { items.push({ site: c }); i++; continue; }
      const b = built.get(c);
      if (!b) { items.push({ free: spot(c) }); i++; continue; }
      let j = i, last = b;
      while (j + 1 < chain.length && typeof chain[j + 1] === 'number') { const nb = built.get(chain[j + 1]); if (!nb || nb.r !== b.r) break; last = nb; j++; }
      items.push({ r: b.r, i0: b.i, i1: last.i });
      i = j + 1;
    }
    // A run along a road starts and ends at the exact point the two lines share: the
    // place itself if that road passes through it, or the point where two roads join.
    items.forEach((it, k) => {
      if (it.r == null) return;
      const prev = items[k - 1], next = items[k + 1];
      if (prev && prev.site) { const m = special.get(skey(prev.site)); if (m && m.has(it.r)) it.i0 = m.get(it.r); }
      if (next && next.site) { const m = special.get(skey(next.site)); if (m && m.has(it.r)) it.i1 = m.get(it.r); }
      if (next && next.r != null) { const J = joint(it.r, next.r, roads[it.r].pts[it.i1]); if (J) { it.i1 = J.a; next.i0 = J.b; } }
    });
    const out = [];
    const append = (pts) => { for (const q of pts) { const l = out[out.length - 1]; if (!l || l[0] !== q[0] || l[1] !== q[1]) out.push(q); } };
    let cur = [];
    const add = (q) => { const l = cur[cur.length - 1]; if (!l || l[0] !== q[0] || l[1] !== q[1]) cur.push(q); };
    const flush = () => {
      if (cur.length >= 2) { const p = cls.straight ? straighten(cur) : soften(cur); own.push(p); append(p); } else append(cur);
      cur = [];
    };
    items.forEach((it, k) => {
      if (it.site) { add(it.site); if (k > 0 && k < items.length - 1) { flush(); cur = [it.site]; } return; }
      if (it.free) { add(it.free); return; }
      // Along a road already there: take its very line, point for point.
      const src = roads[it.r].pts, dir = it.i1 >= it.i0 ? 1 : -1, slice = [];
      for (let q = it.i0; q !== it.i1 + dir; q += dir) slice.push(src[q]);
      add(slice[0]); flush();
      append(slice);
      marks.push({ p: slice[0], r: it.r, i: it.i0 }, { p: slice[slice.length - 1], r: it.r, i: it.i1 });
      cur = [slice[slice.length - 1]];
    });
    flush();
    return out;
  };
  // Lay a finished line on the grid: its cells are road from now on.
  const lay = (ri, pts, chain, own, marks) => {
    pts.forEach((q, k) => {
      const gi = cellOf(q[0], q[1]), [cx, cy] = centre(gi), d = (q[0] - cx) ** 2 + (q[1] - cy) ** 2, b = built.get(gi);
      if (!b) built.set(gi, { r: ri, i: k, d });
      else if (b.r === ri && d < b.d) { b.i = k; b.d = d; }
      if (!used[gi]) {
        used[gi] = 1;
        const x = gi % GW, y = (gi / GW) | 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (x + dx >= 0 && y + dy >= 0 && x + dx < GW && y + dy < GH) near[gi + dy * GW + dx] = 1;
      }
    });
    const indexOf = (c) => pts.findIndex((q) => q[0] === c[0] && q[1] === c[1]);
    for (const c of chain) { if (typeof c === 'number') continue; const k = indexOf(c); if (k >= 0) note(ri, c, k); }
    for (const m of marks) { const k = indexOf(m.p); if (k >= 0) { note(ri, m.p, k); note(m.r, m.p, m.i); } }
    for (const p of own) for (let k = 1; k < p.length; k++) {
      const X = crossOf(p[k - 1][0], p[k - 1][1], p[k][0], p[k][1]);
      if (X) for (const q of X) { const key = mkey(q.x, q.y); if (!made.has(key)) made.set(key, []); made.get(key).push([q.x, q.y]); }
    }
  };

  // ---- Every road in turn: the empire's first (new roads follow the old roadbeds), then
  // the busiest, so quiet tracks join the roads already there.
  // (A road's end that is no place, an old road's at a ruin, is the nearest dry ground to it.)
  const dry = (x, y) => {
    if (wetAt(x, y) <= 0.45) return [x, y];
    for (let r = 1; r <= 8; r++) for (let a = 0; a < 12; a++) { const u = x + Math.cos(a * 0.5236) * r, v = y + Math.sin(a * 0.5236) * r; if (wetAt(u, v) <= 0.45) return [r2(u), r2(v)]; }
    return [x, y];
  };
  growTogether(roads, hexes, settlements, true);
  // (How near its way a place must stand for a road to think of going through it, and each way's bounds.)
  const BY = 0.6 * STEP_U;
  for (const r of roads) if (r.way) { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of r.way) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } r.box = [x0, y0, x1, y1]; }
  const rank = (r) => (r.ancient && r.kept ? 0 : r.ancient ? 1 : r.long ? 2 : 3);
  const order = roads.map((r, i) => i).sort((a, b) => rank(roads[a]) - rank(roads[b]) || roads[b].traffic - roads[a].traffic || a - b);
  for (const ri of order) {
    const r = roads[ri];
    delete r.pts; delete r.bypass;
    if (!r.way || r.way.length < 2) continue;
    const cls = ROAD_KINDS[roadKind(r)];
    // The road is laid along the way that was found for it over the land (gen/landways.js):
    // from the place it sets out from to the place it goes to, each where it stands, by a
    // point of the way every hex step or so between. No hex comes into it.
    const A = r.a != null ? settlements[r.a] : null, B = r.b != null ? settlements[r.b] : null, W0 = r.way;
    const start = A && A.x != null ? [A.x, A.y] : dry(W0[0][0], W0[0][1]), goal = B && B.x != null ? [B.x, B.y] : dry(W0[W0.length - 1][0], W0[W0.length - 1][1]);
    const spine = [start];
    for (let k = 5; k < W0.length - 3; k += 5) spine.push([W0[k][0], W0[k][1]]);
    spine.push(goal);
    // The places a road may go through on its way: every place that stands within `by` of
    // the way, in the order the way comes to them. Each is gone through if that costs the
    // road less than the place is worth to it, and passed by if not.
    const mids = [], line = [start, ...W0.slice(1, -1), goal];
    for (const st of settlements) {
      if (st === A || st === B || st.x == null) continue;
      let at = -1, bd = BY * BY;
      if (st.x < r.box[0] - BY || st.x > r.box[2] + BY || st.y < r.box[1] - BY || st.y > r.box[3] + BY) continue;
      for (let k = 0; k < W0.length; k++) { const d = (W0[k][0] - st.x) ** 2 + (W0[k][1] - st.y) ** 2; if (d < bd) { bd = d; at = k; } }
      if (at < 0) continue;
      // How far along the road the place stands: where on the line from the road's start,
      // by its way, to its goal the place is nearest. (It was once the nearest point of
      // the way, and a way has a point only every few miles: two villages by one point
      // were taken in the order of their numbers, and a village lying just past the town
      // the road ends at was "on the way" to it. One walked world had a road go out past
      // its own goal to a village, back, out again, and back: across a river three times
      // where there was no bridge.) A place that is nearest the very end of the line lies
      // beyond the road, not along it, and the road does not go out to it.
      let o = -1, od = Infinity;
      for (let k = 1; k < line.length; k++) {
        const [ax, ay] = line[k - 1], [bx, by] = line[k], dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((st.x - ax) * dx + (st.y - ay) * dy) / (dx * dx + dy * dy || 1)));
        const d = (ax + t * dx - st.x) ** 2 + (ay + t * dy - st.y) ** 2;
        if (d < od) { od = d; o = k - 1 + t; }
      }
      if (o <= 1e-6 || o >= line.length - 1 - 1e-6) continue;
      mids.push({ p: [st.x, st.y], st, o });
    }
    mids.sort((m, n) => m.o - n.o || m.st.id - n.st.id);
    // A town keeps a crossing at its own door, so a new one there costs a road less.
    const ctx = { towns: [] };
    const keeps = (st) => (st.tier === 'village' || st.tier === 'fort' ? 0.85 : 0.5);
    for (const st of [A, B]) if (st && st.x != null) ctx.towns.push([st.x, st.y, keeps(st)]);
    for (const m of mids) ctx.towns.push([m.p[0], m.p[1], keeps(m.st)]);
    const hubs = [start, goal, ...mids.map((m) => m.p)], needs = [start, ...mids.map((m) => m.p)];
    let F = frameFor(spine, hubs, false);
    spread(F, F.A, goal, needs, cls, ctx);
    let head = pathFrom(F, F.A, start, cls, ctx);
    if (!head) { // cut off (a port across a bay, say): look wider, and take a boat if need be
      F = frameFor(spine, hubs, true);
      spread(F, F.A, goal, needs, cls, ctx);
      head = pathFrom(F, F.A, start, cls, ctx);
      if (!head) continue;
    }
    const chain = [start], stops = [];
    let cur = start, curCost = head.cost;
    for (const m of mids) {
      const on = pathFrom(F, F.A, m.p, cls, ctx);
      let leg = null;
      if (on) { spread(F, F.B, m.p, [cur], cls, ctx); leg = pathFrom(F, F.B, cur, cls, ctx); }
      if (!leg || leg.cost + on.cost - curCost > pullOf(m.st)) continue;
      chain.push(...leg.cells, m.p);
      cur = m.p; curCost = on.cost; stops.push(m.st.id);
    }
    const tail = cur === start ? head : pathFrom(F, F.A, cur, cls, ctx);
    chain.push(...tail.cells, goal);
    const own = [], marks = [];
    r.pts = lineOf(chain, cls, own, marks);
    // (The places it goes through, its two ends among them, in the order of its line.)
    r.stops = [...(A ? [A.id] : []), ...stops, ...(B ? [B.id] : [])];
    lay(ri, r.pts, chain, own, marks);
  }

  for (const r of roads) delete r.box;
  // Where a road crosses a brook (the stream a lake lies on: gen/terrain.js) people wade,
  // or a road with any traffic has a small bridge: the same rule, a short span. The roads
  // were laid with no thought for a brook, as for every stream too small to be a river;
  // these crossings are listed after the rivers' own, which keep their places in the list.
  const becks = brookLines(T, seed).filter((r) => !r.wash);
  const over = findCrossings({ lines, roads, settlements });
  return becks.length ? over.concat(findCrossings({ lines: becks, roads, settlements }).map((c) => ({ ...c, brook: true }))) : over;
}

// Every place a road crosses a river, once (roads that share a line share the crossing),
// with the traffic over it and what that traffic has paid for.
function findCrossings({ lines, roads, settlements }) {
  const hash = new Map(), key = (ix, iy) => iy * 4096 + ix;
  lines.forEach((r, ri) => {
    for (let k = 1; k < r.pts.length; k++) {
      const a = r.pts[k - 1], b = r.pts[k];
      for (let iy = Math.floor(Math.min(a[1], b[1])); iy <= Math.floor(Math.max(a[1], b[1])); iy++) for (let ix = Math.floor(Math.min(a[0], b[0])); ix <= Math.floor(Math.max(a[0], b[0])); ix++) {
        const q = key(ix, iy);
        if (!hash.has(q)) hash.set(q, []);
        hash.get(q).push([a[0], a[1], b[0], b[1], ri]);
      }
    }
  });
  const out = [], at = new Map();
  const near = (x, y) => { for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) for (const c of at.get(key(Math.floor(x) + dx, Math.floor(y) + dy)) || []) if (Math.hypot(c.x - x, c.y - y) < 0.25) return c; return null; };
  const isFort = (id) => settlements[id] && settlements[id].tier === 'fort';
  roads.forEach((rd, ri) => {
    if (!rd.pts) return;
    for (let k = 1; k < rd.pts.length; k++) {
      const [ax, ay] = rd.pts[k - 1], [bx, by] = rd.pts[k], rx = bx - ax, ry = by - ay;
      for (let iy = Math.floor(Math.min(ay, by)); iy <= Math.floor(Math.max(ay, by)); iy++) for (let ix = Math.floor(Math.min(ax, bx)); ix <= Math.floor(Math.max(ax, bx)); ix++)
        for (const [cx, cy, dx, dy, li] of hash.get(key(ix, iy)) || []) {
          const sx = dx - cx, sy = dy - cy, den = rx * sy - ry * sx;
          if (Math.abs(den) < 1e-12) continue;
          const t = ((cx - ax) * sy - (cy - ay) * sx) / den, u = ((cx - ax) * ry - (cy - ay) * rx) / den;
          if (t < 0 || t >= 1 || u < 0 || u >= 1) continue;
          const x = ax + rx * t, y = ay + ry * t;
          let c = near(x, y);
          if (c && c.roads.includes(ri)) continue; // the same road found twice at a bucket's edge
          if (!c) {
            c = { river: li, x: r2(x), y: r2(y), a: Math.round(Math.atan2(ry, rx) * 100) / 100, w: Math.round(lines[li].w), flow: Math.round(lines[li].a * 10) / 10, skew: Math.round(Math.min(2.5, (Math.hypot(rx, ry) * Math.hypot(sx, sy)) / Math.abs(den)) * 100) / 100, roads: [], traffic: 0, state: false, old: true, military: false, town: 0, stops: new Set() };
            out.push(c);
            const q = key(Math.floor(x), Math.floor(y));
            if (!at.has(q)) at.set(q, []);
            at.get(q).push(c);
          }
          c.roads.push(ri);
          c.traffic += rd.traffic || 0;
          if (rd.ancient && rd.kept) c.state = true;
          if (!rd.ancient) c.old = false;
          for (const id of rd.stops || []) { c.stops.add(id); if (isFort(id) && !rd.ancient) c.military = true; }
        }
    }
  });
  for (const c of out) {
    // Market traffic: country people going to the places this road serves, thinning out
    // over ten miles. A town standing at the crossing helps pay for a bridge.
    for (const id of c.stops) {
      const s = settlements[id], d = Math.hypot(s.x - c.x, s.y - c.y) * MI;
      if (d < 10) c.traffic += 0.05 * (s.pop || 0) * (1 - d / 10);
      if (d < 1) c.town = Math.max(c.town, s.tier === 'city' || s.tier === 'capital' ? 2 : s.tier === 'town' ? 1 : 0);
    }
    if (c.state) c.old = false;
    c.traffic = Math.round(c.traffic);
  }
  // A bridge draws traffic to itself: travellers who would have waded or been ferried
  // across the same river a few miles off go round by the bridge, the busiest bridge first.
  for (const b of [...out].sort((p, q) => q.traffic - p.traffic)) {
    if (crossingKind(b) !== 'bridge') continue;
    for (const o of out) {
      if (o === b || o.river !== b.river || o.state || o.old || crossingKind(o) === 'bridge' || Math.hypot(o.x - b.x, o.y - b.y) * MI > X.within) continue;
      const moved = Math.round(o.traffic * X.draw);
      o.traffic -= moved; b.traffic += moved;
    }
  }
  for (const c of out) {
    c.kind = crossingKind(c);
    if (c.kind === 'bridge') c.stone = bridgeOfStone(c);
    c.big = c.state; c.small = !c.state && !c.roads.some((ri) => roads[ri].long);
    delete c.stops;
  }
  return out;
}
