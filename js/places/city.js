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
import { TYPES, WARD_TYPES, WARDS, ROLE } from './types.js';
import { shopChoices, perFor } from '../rules/economy.js';
import { TABLES, byKey } from '../gen/tables.js';
import { allowed } from '../gen/traits.js';
import { settlementProfile } from './profile.js';
import { personName, familyName, tavernName, deity } from '../gen/names.js';
import { CULTURES, customTraits } from '../gen/culture.js';
import { nameThing, nameKind } from '../gen/naming.js';
import { defaultFaith, TEMPLES, patronOf } from '../gen/faith.js';
import { PACKS, WALLS, ECONOMIES } from '../gen/styles.js';
import { buildWall, wallBlocks, wallGrade, wallSizes, wallReach, WALL_RULE } from './walls.js';
import { PRODUCE } from '../gen/land.js';
import { townSize, boatable, dockReach, BARGE_RIVER } from './size.js';
import { fieldSystem, fieldsOverlap, fieldCorners, plotOutline, plotRows, FIELDS, USE_KEYS } from './fields.js';
import { layGraves } from './graves.js';
import { nameTrees } from './trees.js';
import { makePulls, PULLS } from './pulls.js';
import { riteOf } from '../gen/burial.js';

const EST = byKey(TABLES.establishments); // kinds of house of business, by key
// (A town with two moneys keeps the shops of one that pays in coin: economies.json, "as".)
const ECON = byKey(TABLES.economies), payAs = (k) => (ECON[k] && ECON[k].as) || k || 'coin';
const WORDS = TABLES.townWords;                // the set names and phrases of a town (data/town_words.json)
const G = 2; // occupancy grid cell, metres
const lerp = (a, b, t) => a + (b - a) * Math.max(0, Math.min(1, t));

// Whether a town has a castle in it: a capital has, and a city its people laid out round
// the governor's seat; of other cities every second one. (Settled by the place itself, so
// that the map of the world can say where the castles are with no town laid out.)
export function holdsKeep(s) {
  const C = CULTURES[s.culture] || {};
  return s.tier === 'capital' || (s.tier === 'city' && (!!C.planned || makeRng(`${s.seed}:keep`).chance(0.5)));
}

export function generateCity(s) {
  const rng = makeRng(s.seed);
  const nz = makeNoise(rng);
  const profile = settlementProfile(s);
  const village = s.tier === 'village', fort = s.tier === 'fort';
  const camp = s.kind === 'mining camp', crossroads = s.kind === 'crossroads hamlet', estate = s.kind === 'estate';

  // Size of the dense core from population (size.js).
  const { pop, target, R } = townSize(s);
  const B = R * 3.2; // extent of the town map

  // ---- 1. Site: water from the world map, plus a gentle local relief.
  let water = null, river = null;
  const shoreDir = s.coastal && s.coastDir != null ? s.coastDir : s.lakeside && s.lakeDir != null ? s.lakeDir : null;
  // When the hex map says exactly where the shore and river are, use that, so the two
  // maps join; water too far off to touch the town is left to the hex map around it.
  const near = (d) => d == null || Math.abs(d) < R * 3.2;
  // Rivers: the continent's own river lines through the town's ground (s.rivers, in
  // metres from the town's middle), so the town, its hex and the continent show one
  // river. Without them (a town built on its own, with no hex), a river is made up.
  let riverLines = s.rivers ? s.rivers.filter((r) => r.pts.length > 1) : null;
  if (!riverLines && s.river && !fort && near(s.riverOff)) {
    const dir = s.riverDir != null ? s.riverDir : rng.range(0, Math.PI * 2);
    const side = s.riverSide || (rng.chance(0.5) ? 1 : -1);
    const off = s.riverOff != null ? Math.max(-R * 2.5, Math.min(R * 2.5, s.riverOff)) : -side * R * rng.range(0.12, 0.35);
    const ux = Math.cos(dir), uy = Math.sin(dir), amp = R * rng.range(0.08, 0.2), f = rng.range(0.8, 1.6) / R, ph = rng.range(0, 6.28);
    const pts = [];
    for (let t = -B * 1.6; t <= B * 1.6; t += 10) {
      const l = off + amp * (Math.sin(t * f + ph) - Math.sin(ph)) + R * 0.06 * (nz.noise(t / (R * 0.4), 9.1) - nz.noise(0, 9.1));
      pts.push([t * ux - l * uy, t * uy + l * ux]);
    }
    riverLines = [{ pts, hw: s.riverW ? Math.max(3, Math.min(175, s.riverW / 2)) : village ? 5 : s.tier === 'town' ? 8 : s.tier === 'city' ? 11 : 14 }];
  }
  // Every stretch of river in or near the map, and for each patch of ground which stretch
  // is nearest, so "how far is the water from here" is quick to answer.
  const rsegs = [];
  (riverLines || []).forEach((ln, li) => {
    for (let k = 1; k < ln.pts.length; k++) {
      const [ax, ay] = ln.pts[k - 1], [bx, by] = ln.pts[k], lim = B + ln.hw + 300;
      if (Math.min(Math.abs(ax), Math.abs(bx)) > lim || Math.min(Math.abs(ay), Math.abs(by)) > lim) continue;
      const len = Math.hypot(bx - ax, by - ay);
      if (len > 0.01) rsegs.push({ ax, ay, bx, by, hw: ln.hw, li, k, len, ux: (bx - ax) / len, uy: (by - ay) / len });
    }
  });
  if (rsegs.length) river = { lines: riverLines, hw: rsegs[0].hw };
  const RG = 8, RB = B + 24, RN = Math.ceil((2 * RB) / RG), RREACH = 270;
  const rnear = river ? new Int32Array(RN * RN).fill(-1) : null;
  const toRiverSeg = (sg, x, y) => {
    const t = Math.max(0, Math.min(sg.len, (x - sg.ax) * sg.ux + (y - sg.ay) * sg.uy));
    return Math.hypot(x - sg.ax - sg.ux * t, y - sg.ay - sg.uy * t) - sg.hw; // metres from the bank; negative in the water
  };
  if (river) {
    const best = new Float32Array(RN * RN).fill(1e9);
    rsegs.forEach((sg, i) => {
      const reach = sg.hw + RREACH;
      const x0 = Math.max(0, Math.floor((Math.min(sg.ax, sg.bx) - reach + RB) / RG)), x1 = Math.min(RN - 1, Math.floor((Math.max(sg.ax, sg.bx) + reach + RB) / RG));
      const y0 = Math.max(0, Math.floor((Math.min(sg.ay, sg.by) - reach + RB) / RG)), y1 = Math.min(RN - 1, Math.floor((Math.max(sg.ay, sg.by) + reach + RB) / RG));
      for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
        const d = toRiverSeg(sg, -RB + (cx + 0.5) * RG, -RB + (cy + 0.5) * RG), c = cy * RN + cx;
        if (d < best[c] && d < RREACH) { best[c] = d; rnear[c] = i; }
      }
    });
  }
  // The river at a spot: RQ.d is metres from the nearest bank (negative in the water, huge
  // when no river is near), RQ.sg that stretch, RQ.px/py the point on its middle line.
  const RQ = { d: 1e9, sg: null, px: 0, py: 0 };
  const riverAt = (x, y) => {
    RQ.d = 1e9; RQ.sg = null;
    if (!river) return RQ;
    const cx = Math.floor((x + RB) / RG), cy = Math.floor((y + RB) / RG);
    if (cx < 0 || cy < 0 || cx >= RN || cy >= RN) return RQ;
    const i = rnear[cy * RN + cx];
    if (i < 0) return RQ;
    for (let j = i - 1; j <= i + 1; j++) {
      const sg = rsegs[j];
      if (!sg || sg.li !== rsegs[i].li) continue;
      const d = toRiverSeg(sg, x, y);
      if (d < RQ.d) { RQ.d = d; RQ.sg = sg; }
    }
    const sg = RQ.sg, t = Math.max(0, Math.min(sg.len, (x - sg.ax) * sg.ux + (y - sg.ay) * sg.uy));
    RQ.px = sg.ax + sg.ux * t; RQ.py = sg.ay + sg.uy * t;
    return RQ;
  };
  // Sea or lake: the continent's own waterline (s.wet: how wet the land is on a grid
  // around the place, over 0.5 being water). Without it (a town built on its own), a
  // shore is made up.
  let wetVal = null;
  if (s.wet) {
    const g = s.wet, n = g.n;
    wetVal = (x, y) => {
      const fx = Math.max(0, Math.min(n - 1.001, (x + g.half) / g.step)), fy = Math.max(0, Math.min(n - 1.001, (y + g.half) / g.step));
      const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0, k = y0 * n + x0;
      return (g.data[k] * (1 - tx) + g.data[k + 1] * tx) * (1 - ty) + (g.data[k + n] * (1 - tx) + g.data[k + n + 1] * tx) * ty;
    };
  } else if (!s.rivers && shoreDir != null && !fort && near(s.shoreDist)) {
    const c = s.shoreDist != null ? Math.max(R * 0.25, s.shoreDist) : R * rng.range(0.35, 0.7), nx = Math.cos(shoreDir), ny = Math.sin(shoreDir), ph = rng.range(0, 100);
    wetVal = (x, y) => 0.5 + (x * nx + y * ny - c - R * 0.25 * (nz.fbm((-x * ny + y * nx) / (R * 0.9) + ph, 3.7, 3) - 0.5) * 2) * 0.0005;
  }
  // Metres from the waterline (negative in the water), on the same grid as the river's,
  // judged from how fast the wetness changes.
  let seaD = null;
  if (wetVal) {
    seaD = new Float32Array(RN * RN);
    let any = false;
    for (let cy = 0; cy < RN; cy++) for (let cx = 0; cx < RN; cx++) {
      const x = -RB + (cx + 0.5) * RG, y = -RB + (cy + 0.5) * RG, w = wetVal(x, y);
      const g = Math.hypot(wetVal(x + 15, y) - wetVal(x - 15, y), wetVal(x, y + 15) - wetVal(x, y - 15)) / 30;
      const d = g < 2e-5 ? (w > 0.5 ? -400 : 400) : Math.max(-400, Math.min(400, (0.5 - w) / g));
      seaD[cy * RN + cx] = d;
      if (d < 0) any = true;
    }
    if (!any) seaD = null;
  }
  const seaAt = (x, y) => {
    if (!seaD) return 400;
    const fx = Math.max(0, Math.min(RN - 1.001, (x + RB) / RG - 0.5)), fy = Math.max(0, Math.min(RN - 1.001, (y + RB) / RG - 0.5));
    const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0, k = y0 * RN + x0;
    return (seaD[k] * (1 - tx) + seaD[k + 1] * tx) * (1 - ty) + (seaD[k + RN] * (1 - tx) + seaD[k + RN + 1] * tx) * ty;
  };
  const inSea = (x, y, pad = 0) => seaD !== null && seaAt(x, y) < pad;
  if (seaD) {
    // Which way the water lies from the middle of the place, and how far off.
    find: for (let r = 0; r < B * 1.3; r += 6) for (let k = 0; k < 32; k++) {
      const a = (k / 32) * Math.PI * 2;
      if (seaAt(Math.cos(a) * r, Math.sin(a) * r) < 0) { water = { nx: Math.cos(a), ny: Math.sin(a), c: r, lake: s.harbour === 'sea' ? false : s.harbour === 'lake' ? true : !s.coastal }; break find; }
    }
  }
  // How far along that line you can go and still be this many metres short of the water.
  const shoreBack = (back) => { let r = water.c; while (r > 0 && seaAt(water.nx * r, water.ny * r) < back) r -= 2; return r; };
  const inRiver = (x, y, pad = 0) => river !== null && riverAt(x, y).d < pad;
  const inWater = (x, y, pad = 0) => inSea(x, y, pad) || inRiver(x, y, pad);
  // Height of the ground in metres, relative to the middle of town: from the hex map when
  // it is known (s.relief, a grid of heights around the place), otherwise gentle hills by
  // terrain; plus small local bumps, and falling toward the river and the shore.
  const RH = { mountain: 55, snow: 55, hills: 32, forest: 12, tundra: 10, desert: 12 }[s.biome] || 7;
  const reliefAt = s.relief ? (x, y) => {
    const g = s.relief, n = g.n, f = (v) => ((v + g.half) / (2 * g.half)) * (n - 1);
    const fx = Math.max(0, Math.min(n - 1.001, f(x))), fy = Math.max(0, Math.min(n - 1.001, f(y)));
    const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0, k = y0 * n + x0;
    return (g.data[k] * (1 - tx) + g.data[k + 1] * tx) * (1 - ty) + (g.data[k + n] * (1 - tx) + g.data[k + n + 1] * tx) * ty;
  } : (x, y) => (nz.fbm(x / 650 + 40, y / 650 + 40, 3) - 0.5) * RH * 2;
  // A river runs in its own valley: a steep bank a couple of metres high, then a flat
  // floodplain (meadow that floods in spring), then the valley sides rising to the
  // land around. The floodplain is wider for bigger rivers.
  const floodOf = (hw) => Math.max(village ? 12 : 25, Math.min(160, hw * (village ? 2.5 : 4)));
  const elevM = (x, y) => {
    let e = reliefAt(x, y) + (nz.noise(x / 45 + 90, y / 45) - 0.5) * 3;
    if (river) {
      const q = riverAt(x, y);
      if (q.d < 250) {
        const d = Math.max(0, q.d), floodW = floodOf(q.sg.hw);
        if (d < floodW + 90) {
          // The water's level here: the land on the river's line, a little lower.
          const level = reliefAt(q.px, q.py) - 2;
          const bank = Math.min(2.5, d * 1.2); // the bank rises steeply from the water
          const plain = level + bank + Math.max(0, d - 3) * 0.015;
          const w = d < floodW ? 1 : 1 - (d - floodW) / 90, k = w * w * (3 - 2 * w);
          e = Math.min(e, e * (1 - k) + plain * k);
        }
      }
    }
    if (water) { const d = seaAt(x, y); if (d < 90) e -= (90 - Math.max(-60, d)) * 0.05; } // the land falls to the shore
    return e;
  };
  const height = (x, y) => elevM(x, y) / 30;
  // On the floodplain: meadow that floods in spring, not houses.
  const onFloodplain = (x, y) => { if (!river) return false; const q = riverAt(x, y); return q.sg !== null && q.d < floodOf(q.sg.hw) * 0.85; };
  // How far a spot stands above the land around it (m): hilltops high, valleys low.
  const prominence = (x, y, r = 60) => { let m = 0; for (let k = 0; k < 8; k++) { const a = k * 0.785; m += elevM(x + Math.cos(a) * r, y + Math.sin(a) * r); } return elevM(x, y) - m / 8; };
  // Mountain folk build on terraces; elsewhere nobody builds on a slope steeper than 1 in 3.
  const steepMax = RH > 40 ? 0.55 : 0.33;
  const slopeAt = (x, y) => Math.hypot(elevM(x + 4, y) - elevM(x - 4, y), elevM(x, y + 4) - elevM(x, y - 4)) / 8;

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
  // The sea or a lake makes a place a port only when it is within reach (dockReach):
  // water that is merely on the same map is scenery, and the place grew up round
  // something else.
  const waterNear = water !== null && water.c < dockReach(s);
  if (waterNear && !water.lake && !village) {
    const c = shoreBack(14);
    first = { type: 'port', x: water.nx * c, y: water.ny * c };
  } else if (waterNear && water.lake && !village) {
    const c = shoreBack(12);
    first = { type: 'quay', x: water.nx * c, y: water.ny * c };
  } else if (river && rsegs.some((sg) => toRiverSeg(sg, 0, 0) < R * 1.3)) {
    // The old heart of a river town is at the crossing: where a road crosses the river
    // near the middle of town, or else on the bank nearest the middle.
    let sg = null, px = 0, py = 0, bd = R * 1.5;
    for (const rd of s.roads || []) for (let k = 1; k < rd.pts.length; k++) {
      const [ax, ay] = rd.pts[k - 1], [bx, by] = rd.pts[k];
      if (Math.min(Math.hypot(ax, ay), Math.hypot(bx, by)) > R * 1.5 + 200) continue;
      for (const g of rsegs) {
        const rx = bx - ax, ry = by - ay, den = rx * g.uy - ry * g.ux;
        if (Math.abs(den) < 1e-9) continue;
        const t = ((g.ax - ax) * g.uy - (g.ay - ay) * g.ux) / den, u = ((g.ax - ax) * ry - (g.ay - ay) * rx) / den;
        if (t < 0 || t > 1 || u < 0 || u > g.len) continue;
        const x = ax + rx * t, y = ay + ry * t, d = Math.hypot(x, y);
        if (d < bd) { bd = d; sg = g; px = x; py = y; }
      }
    }
    if (!sg) {
      bd = Infinity;
      for (const g of rsegs) { const d = toRiverSeg(g, 0, 0); if (d < bd) { bd = d; sg = g; } }
      const t = Math.max(0, Math.min(sg.len, -sg.ax * sg.ux - sg.ay * sg.uy));
      px = sg.ax + sg.ux * t; py = sg.ay + sg.uy * t;
    }
    // On the bank on the town's side of the water.
    const side = (-px) * -sg.uy + (-py) * sg.ux >= 0 ? 1 : -1;
    first = { type: 'bridge', x: px - sg.uy * side * (sg.hw + 10), y: py + sg.ux * side * (sg.hw + 10) };
  } else first = { type: estate ? 'manor' : fort ? 'keep' : 'market', x: 0, y: 0 };
  // A fort, or a manor, takes the high ground near its site.
  if (first.type === 'keep' || first.type === 'manor') {
    let bs = -Infinity;
    for (let k = 0; k < 90; k++) {
      const a = rng.range(0, Math.PI * 2), r = R * Math.sqrt(rng.next()) * 1.1, x = Math.cos(a) * r, y = Math.sin(a) * r;
      if (!dry(x, y, 10)) continue;
      const sc = elevM(x, y) * 0.5 + prominence(x, y) * 2 - r / R * 3;
      if (sc > bs) { bs = sc; first.x = x; first.y = y; }
    }
  }
  [first.x, first.y] = findDry(first.x, first.y);
  anchors.push({ ...first, sigma: R * 0.55, strength: 1, old: true });
  const extra = fort || crossroads || estate || camp ? [] : village ? [] : s.tier === 'town' ? (rng.chance(0.6) ? ['temple'] : [])
    : s.tier === 'city' ? ['market', holdsKeep(s) ? 'keep' : 'temple'] : ['temple', 'keep', 'market'];
  // What the place's rulers cannot do without (a temple, where priests rule: data/fsg.json, "wants").
  for (const type of profile.wants) {
    if (extra.includes(type) || first.type === type || fort || village) continue;
    extra.push(type);
  }
  if (first.type !== 'market' && !village && !extra.includes('market') && !fort && !crossroads && !estate && !camp) extra.unshift('market');
  for (const type of extra) {
    let best = null, bs = -Infinity;
    for (let k = 0; k < (type === 'keep' ? 90 : 30); k++) {
      const a = rng.range(0, Math.PI * 2), r = R * rng.range(0.35, type === 'keep' ? 1.3 : 0.95);
      const x = first.x + Math.cos(a) * r, y = first.y + Math.sin(a) * r;
      if (!dry(x, y, 18)) continue;
      if (anchors.some((o) => Math.hypot(o.x - x, o.y - y) < R * 0.35)) continue;
      // The castle on the hill above the town; markets and temples on level ground,
      // above the floods.
      const score = type === 'keep' ? elevM(x, y) * 0.4 + prominence(x, y) * 2.5 - Math.hypot(x - first.x, y - first.y) / R * 2
        : -Math.hypot(x, y) / R + rng.next() * 0.5 - slopeAt(x, y) * 6 - (onFloodplain(x, y) ? 2 : 0);
      if (score > bs) { bs = score; best = [x, y]; }
    }
    if (best) anchors.push({ type, x: best[0], y: best[1], sigma: R * 0.35, strength: 0.85, old: false });
  }
  // Culture: the ruling people's ways, blended with neighbours' near borders, and an older
  // empire's style surviving in the old core of towns it founded.
  const ck = CULTURES[s.culture] ? s.culture : Object.keys(CULTURES)[0];
  const C = CULTURES[ck];
  // How this place builds and what it believes (gen/styles.js). A town sited in a world
  // brings its style with it; one built on its own takes its culture's usual ways.
  const usual = (bc) => { const K = CULTURES[bc] || C; return { pack: (K.packs && K.packs[0]) || Object.keys(PACKS)[0], faith: defaultFaith(bc, CULTURES) }; };
  const style = s.style || { ...usual(ck), of: {}, tint: { h: 0, l: 0 }, bias: 0, wall: Object.keys(WALLS)[0], traits: {} };
  const styleFor = (bc) => (bc === ck ? style : style.of[bc] || (style.of[bc] = usual(bc)));
  const mix = s.cultureMix && s.cultureMix.length ? s.cultureMix : [[ck, 1]];
  const planned = C.planned && (s.tier === 'city' || s.tier === 'capital');
  if (planned) {
    // A planned city: square walls facing the four directions, the governor's seat in the
    // middle, markets and temple on the main axes.
    anchors.length = 0;
    anchors.push({ type: 'keep', x: 0, y: 0, sigma: R, strength: 0.9, old: true });
    for (const [type, x, y] of [['market', 0, R * 0.55], ['temple', 0, -R * 0.55]]) if (!inWater(x, y, 20)) anchors.push({ type, x, y, sigma: R * 0.4, strength: 0.9, old: false });
  }
  // ---- 2b. The waterfront. Boats are kept wherever there is water for them: a harbour
  // of piers at a town on the sea, jetties at a town on a lake, a wharf along the bank of
  // a river that carries barges, and at a village a landing with its boats drawn up on
  // the shore. Each is sized by the people who use it (DESIGN.md, 10b). It is laid out
  // now, before the streets, so that streets lead to it and warehouses line it.
  const drng = makeRng(`${s.seed}:docks`);
  const cl = (v, a, b) => Math.max(a, Math.min(b, v));
  const small = village || fort || crossroads || estate || camp;
  const big = s.tier === 'city' || s.tier === 'capital';
  const fishing = (s.produce || []).some((p) => PRODUCE[p] && PRODUCE[p].boats);
  const quays = [], piers = [], boats = [], ferries = [];
  let harbour = null, dock = null, quayStreet = null;
  // Which way open water lies from a spot near the shore, and the waterline nearest it.
  const seaOut = (x, y) => { const gx = seaAt(x + 5, y) - seaAt(x - 5, y), gy = seaAt(x, y + 5) - seaAt(x, y - 5), L = Math.hypot(gx, gy); return L < 1e-6 ? null : [-gx / L, -gy / L]; };
  const toShore = (x, y) => {
    for (let n = 0; n < 50; n++) {
      const d = seaAt(x, y);
      if (Math.abs(d) < 0.7) return [x, y];
      const o = seaOut(x, y);
      if (!o) return null;
      const st = cl(d, -8, 8);
      x += o[0] * st; y += o[1] * st;
    }
    return null;
  };
  // The waterline walked from a spot on it, one way (dir 1) or the other (-1), for so
  // many metres: it stops at a river's mouth, at the edge of the map, or where the shore
  // turns back on itself.
  const shoreWalk = (p0, len, dir) => {
    const pts = [], o0 = seaOut(p0[0], p0[1]);
    if (!o0) return pts;
    let p = p0, tx = -o0[1] * dir, ty = o0[0] * dir;
    for (let L = 0; L < len; L += 6) {
      const q = toShore(p[0] + tx * 6, p[1] + ty * 6);
      if (!q || Math.max(Math.abs(q[0]), Math.abs(q[1])) > B * 0.9 || inRiver(q[0], q[1], 10)) break;
      const o = seaOut(q[0], q[1]);
      if (!o) break;
      const nx = -o[1] * dir, ny = o[0] * dir;
      if (nx * tx + ny * ty < 0.3) break;
      tx = nx; ty = ny; p = q; pts.push(q);
    }
    return pts;
  };
  // Water with room to float in: so far from the nearest shore or bank, and on the map.
  const afloat = (x, y, pad = 1) => Math.max(Math.abs(x), Math.abs(y)) < B * 0.97 && (seaAt(x, y) < -pad || (river !== null && riverAt(x, y).d < -pad));
  // Do two piers or boats (each a rectangle: x, y, a, len, w) lie closer than pad?
  const hits = (A, Q, pad) => {
    for (const P of [A, Q]) for (const turn of [0, Math.PI / 2]) {
      const ux = Math.cos(P.a + turn), uy = Math.sin(P.a + turn);
      const ext = (r) => (Math.abs(Math.cos(r.a) * ux + Math.sin(r.a) * uy) * r.len + Math.abs(-Math.sin(r.a) * ux + Math.cos(r.a) * uy) * r.w) / 2;
      if (Math.abs((A.x - Q.x) * ux + (A.y - Q.y) * uy) > ext(A) + ext(Q) + pad) return false;
    }
    return true;
  };
  // Hulls, length and beam in metres: a skiff or punt, a fishing boat, a river barge, a
  // trading ship, and the flat ferry that carries a cart across.
  const HULL = { skiff: [4.6, 1.5], boat: [7.5, 2.5], barge: [15, 4.2], ship: [21, 6.2], ferry: [8.5, 3.8] };
  const addBoat = (x, y, a, kind, beached = false) => {
    const [l, w] = HULL[kind];
    const bt = { x, y, a, len: l * drng.range(0.88, 1.15), w: w * drng.range(0.92, 1.08), kind, beached };
    const c = Math.cos(a), sn = Math.sin(a);
    if (beached) { if (inWater(x, y, 0.5) || Math.max(Math.abs(x), Math.abs(y)) > B * 0.95) return null; }
    else for (const [u, v] of [[0, 0], [0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]]) if (!afloat(x + c * u * bt.len - sn * v * bt.w, y + sn * u * bt.len + c * v * bt.w, 0.3)) return null;
    for (const o of boats) if (hits(bt, o, 0.6)) return null;
    for (const p of piers) if (hits(bt, p, 0.25)) return null;
    boats.push(bt);
    return bt;
  };
  // A pier or jetty run out over the water from (px, py) on the waterline, as far as it
  // is wanted or the water allows.
  const addPier = (px, py, ox, oy, want, w) => {
    let len = 0;
    for (let t = 2; t <= want + 0.01; t += 2) { if (!afloat(px + ox * t, py + oy * t, 0.4)) break; len = t; }
    if (len < 7) return null;
    const p = { x: px + (ox * (len - 3)) / 2, y: py + (oy * (len - 3)) / 2, a: Math.atan2(oy, ox), len: len + 3, w, fx: px, fy: py, out: len };
    for (const o of piers) if (hits(p, o, 7)) return null;
    piers.push(p);
    return p;
  };
  // Boats tied up along both sides of a pier, the bigger ones at its outer end.
  const moor = (p, pick, chance) => {
    const c = Math.cos(p.a), sn = Math.sin(p.a);
    for (const side of [1, -1]) {
      let t = 4 + drng.range(0, 3);
      for (let n = 0; n < 8 && t < p.out - 3; n++) {
        const kind = pick(t, p.out), [l, w] = HULL[kind];
        if (t + l * 0.75 > p.out + 2) break;
        if (drng.chance(chance)) {
          const off = p.w / 2 + w * 0.56 + 0.5, u = t + l / 2;
          addBoat(p.fx + c * u - sn * side * off, p.fy + sn * u + c * side * off, p.a + (drng.chance(0.5) ? Math.PI : 0), kind);
        }
        t += l * 1.15 + 1.5;
      }
    }
  };
  const pathLen = (pts) => { let L = 0; for (let k = 1; k < pts.length; k++) L += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]); return L; };

  // On the sea or a lake.
  if (waterNear) {
    let hp = toShore(water.nx * water.c, water.ny * water.c);
    // At a river's mouth the harbour stands on the shore beside it, clear of the current.
    if (hp && inRiver(hp[0], hp[1], 12)) {
      const o = seaOut(hp[0], hp[1]), hw = riverAt(hp[0], hp[1]).sg.hw;
      let alt = null;
      if (o) for (const d of [hw + 20, -hw - 20, hw + 45, -hw - 45, hw + 80, -hw - 80, hw * 2 + 60, -hw * 2 - 60]) {
        const q = toShore(hp[0] - o[1] * d, hp[1] + o[0] * d);
        if (q && !inRiver(q[0], q[1], 16) && Math.hypot(q[0], q[1]) < dockReach(s)) { alt = q; break; }
      }
      hp = alt;
    }
    const out = hp && seaOut(hp[0], hp[1]);
    if (out && Math.max(Math.abs(hp[0]), Math.abs(hp[1])) < B * 0.88) {
      const sea = !water.lake;
      if (!small) {
        // A town's harbour: a quay along the waterfront and piers run out from it, one
        // for every thousand people or so on the sea, fewer and shorter on a lake.
        const nP = sea ? cl(Math.round(pop / 1100), 1, 9) : cl(Math.round(pop / 1600), 1, 5);
        const gap = sea ? 27 : 21, half = ((nP - 1) * gap) / 2 + 24;
        const before = shoreWalk(hp, half, -1).reverse(), line = [...before, hp, ...shoreWalk(hp, half, 1)];
        const cum = [0];
        for (let k = 1; k < line.length; k++) cum.push(cum[k - 1] + Math.hypot(line[k][0] - line[k - 1][0], line[k][1] - line[k - 1][1]));
        const at = (d) => {
          let k = 1;
          while (k < line.length - 1 && cum[k] < d) k++;
          const f = cl((d - cum[k - 1]) / Math.max(1e-6, cum[k] - cum[k - 1]), 0, 1);
          return [line[k - 1][0] + (line[k][0] - line[k - 1][0]) * f, line[k - 1][1] + (line[k][1] - line[k - 1][1]) * f];
        };
        // (Beside a river's mouth the shore runs on one way only: the piers keep to it.)
        const total = cum[cum.length - 1], room = ((nP - 1) * gap) / 2 + 6;
        const mid = cl(cum[before.length], Math.min(total / 2, room), Math.max(total / 2, total - room));
        if (line.length > 3) {
          for (let k = 0; k < nP; k++) {
            const d = mid + (k - (nP - 1) / 2) * gap + drng.range(-2, 2);
            if (d < 2 || d > total - 2) continue;
            const q = at(d), o = seaOut(q[0], q[1]);
            if (!o) continue;
            const p = addPier(q[0], q[1], o[0], o[1], sea ? drng.range(26, 40) + (big ? 8 : 0) : drng.range(14, 24) + (big ? 5 : 0), sea ? (big ? 5 : 4) : 3);
            if (!p) continue;
            if (sea) moor(p, (t, len) => (len - t > 20 && drng.chance(big ? 0.5 : pop > 2500 ? 0.25 : 0.08) ? 'ship' : 'boat'), 0.6);
            else moor(p, (t, len) => (big && len - t > 15 && drng.chance(0.3) ? 'barge' : 'boat'), 0.6);
          }
          const inland = (d) => line.map((q) => { const o = seaOut(q[0], q[1]) || out; return [q[0] - o[0] * d, q[1] - o[1] * d]; });
          const stone = big || (sea && pop >= 3000);
          quays.push({ pts: inland(2.2), w: 5, stone });
          quayStreet = { pts: inland(9.5), w: 6 };
          harbour = { water: sea ? 'sea' : 'lake', kind: 'harbour', quay: Math.round(total), stone };
          dock = { x: hp[0] - out[0] * 14, y: hp[1] - out[1] * 14, r: half + 50 };
          // (A planned city is laid out round its governor's seat; its harbour is still its harbour.)
          if (!anchors.some((a) => a.type === 'port' || a.type === 'quay') && dry(dock.x, dock.y, 4)) anchors.push({ type: sea ? 'port' : 'quay', x: dock.x, y: dock.y, sigma: R * 0.3, strength: 0.8, old: false });
        }
      } else if (Math.hypot(hp[0], hp[1]) < dockReach(s)) {
        // A village's landing: its boats drawn up on the shore, and once there are
        // enough hands to build one, a jetty.
        const nB = cl(Math.round((pop / 55) * (fishing ? 1.6 : 1)), 1, 7), kind = pop < 60 ? 'skiff' : 'boat';
        let left = nB;
        const jetty = pop >= 110 ? addPier(hp[0], hp[1], out[0], out[1], drng.range(10, 16), 2.4) : null;
        if (jetty) for (const side of [1, -1]) {
          if (left <= 1 && !fishing) break;
          const off = jetty.w / 2 + 1.9, u = jetty.out * drng.range(0.45, 0.7);
          if (addBoat(hp[0] + out[0] * u - out[1] * side * off, hp[1] + out[1] * u + out[0] * side * off, jetty.a + (drng.chance(0.5) ? Math.PI : 0), kind)) left--;
        }
        const a = shoreWalk(hp, 48, -1), b = shoreWalk(hp, 48, 1), spots = [];
        for (let k = 0; k < Math.max(a.length, b.length); k++) { if (a[k]) spots.push(a[k]); if (b[k]) spots.push(b[k]); }
        if (!jetty) spots.unshift(hp);
        for (const q of spots) {
          if (left <= 0) break;
          const o = seaOut(q[0], q[1]);
          if (!o) continue;
          const up = HULL[kind][0] / 2 - 0.6; // bow up the beach, stern at the water's edge
          if (addBoat(q[0] - o[0] * up, q[1] - o[1] * up, Math.atan2(-o[1], -o[0]) + drng.range(-0.3, 0.3), kind, true)) left--;
        }
        if (boats.length) {
          harbour = { water: sea ? 'sea' : 'lake', kind: 'landing' };
          dock = { x: hp[0] - out[0] * 8, y: hp[1] - out[1] * 8, r: 30, lane: true };
        }
      }
    }
  }

  // On a river that carries boats: the stretch of it nearest the old heart of the place.
  if (!harbour && river) {
    const a0 = anchors[0];
    let bj = -1, bd = Infinity;
    rsegs.forEach((sg, j) => { if (!boatable(sg.hw * 2, s.biome)) return; const d = toRiverSeg(sg, a0.x, a0.y); if (d < bd) { bd = d; bj = j; } });
    if (bj >= 0 && bd < dockReach(s)) {
      const sg0 = rsegs[bj], wide = sg0.hw * 2;
      const t0 = cl((a0.x - sg0.ax) * sg0.ux + (a0.y - sg0.ay) * sg0.uy, 0, sg0.len);
      const side = (a0.x - sg0.ax) * -sg0.uy + (a0.y - sg0.ay) * sg0.ux >= 0 ? 1 : -1;
      // A spot on the river's middle line, so many metres downstream (or up) of there.
      const walk = (ds) => {
        let j = bj, sg = sg0, t = t0 + ds;
        while (t > sg.len) { const nx = rsegs[j + 1]; if (!nx || nx.li !== sg.li || nx.k !== sg.k + 1) return null; t -= sg.len; j++; sg = nx; }
        while (t < 0) { const pv = rsegs[j - 1]; if (!pv || pv.li !== sg.li || pv.k !== sg.k - 1) return null; j--; sg = pv; t += sg.len; }
        return { x: sg.ax + sg.ux * t, y: sg.ay + sg.uy * t, ux: sg.ux, uy: sg.uy, hw: sg.hw };
      };
      // ...and the spot so far back from the bank on the town's side (off < 0: out on the water).
      const off = (q, d) => [q.x - q.uy * side * (q.hw + d), q.y + q.ux * side * (q.hw + d)];
      // Where the world's roads cross this river: a wharf keeps clear of the bridge.
      const xs = [];
      for (const rd of s.roads || []) for (let k = 1; k < rd.pts.length; k++) {
        const [ax, ay] = rd.pts[k - 1], [bx, by] = rd.pts[k];
        for (const g of rsegs) {
          const rx = bx - ax, ry = by - ay, den = rx * g.uy - ry * g.ux;
          if (Math.abs(den) < 1e-9) continue;
          const t = ((g.ax - ax) * g.uy - (g.ay - ay) * g.ux) / den, u = ((g.ax - ax) * ry - (g.ay - ay) * rx) / den;
          if (t >= 0 && t <= 1 && u >= 0 && u <= g.len) xs.push([ax + rx * t, ay + ry * t]);
        }
      }
      const okBank = (q) => {
        if (!q) return false;
        const [x, y] = off(q, 3);
        return Math.max(Math.abs(x), Math.abs(y)) < B * 0.88 && !inSea(x, y, 6) && riverAt(x, y).d > 1 && !xs.some((c) => Math.abs((c[0] - x) * q.ux + (c[1] - y) * q.uy) < 11 && Math.hypot(c[0] - x, c[1] - y) < q.hw + 30);
      };
      // The longest clear run of bank within the stretch wanted, tried at a few places.
      const run = (L, starts) => {
        let best = [];
        for (const st of starts) {
          let cur = [];
          for (let d = st; d <= st + L + 0.01; d += 4) {
            const q = walk(d);
            if (okBank(q)) { cur.push(q); if (cur.length > best.length) best = cur; } else cur = [];
          }
          if (best.length >= (Math.floor(L / 4) + 1) * 0.8) break;
        }
        return best;
      };
      const atBridge = first.type === 'bridge';
      const along = (qs, kinds, every) => {
        for (let k = 1; k < qs.length - 1; k += every) {
          const q = qs[k], kind = kinds(), [l, w] = HULL[kind];
          if (l > (qs.length - 1 - k) * 4 + 6) continue;
          const p = off(q, -(w * 0.56 + 0.8));
          addBoat(p[0], p[1], Math.atan2(q.uy, q.ux) + (drng.chance(0.5) ? Math.PI : 0), kind);
        }
      };
      if (!small) {
        // A town's wharf: a timber or stone quay along the bank, as long as its trade
        // needs, below the bridge where there is one (boats with masts stop there).
        const L = cl(pop / 30, 24, 240) * (wide < BARGE_RIVER ? 0.6 : 1);
        // (Where the bank is too bent or too short for it, a shorter one.)
        let qs = [];
        for (const l of [L, L * 0.6, Math.max(18, L * 0.35)]) { qs = run(l, atBridge ? [14, -l - 14, 40, -l - 40] : [-l / 2, 14, -l - 14, l / 2, -l * 1.5]); if (qs.length >= 5) break; }
        if (qs.length >= 5) {
          quays.push({ pts: qs.map((q) => off(q, 2.2)), w: 4.5, stone: big, river: true });
          quayStreet = { pts: qs.map((q) => off(q, 8.5)), w: 5.5 };
          // A broad river has room for jetties as well.
          if (wide >= 60) {
            const nJ = cl(Math.round(pop / 3500), 1, 4);
            for (let k = 0; k < nJ; k++) {
              const q = qs[Math.round(((k + 0.5) / nJ) * (qs.length - 1))], p0 = off(q, 0);
              const p = addPier(p0[0], p0[1], q.uy * side, -q.ux * side, Math.min(20, wide * 0.16), 3.2);
              if (p) moor(p, () => 'boat', 0.6);
            }
          }
          along(qs, () => (wide >= BARGE_RIVER && drng.chance(0.7) ? 'barge' : wide < 22 && drng.chance(0.5) ? 'skiff' : 'boat'), wide >= BARGE_RIVER ? 5 : 3);
          const m = qs[qs.length >> 1], [dx, dy] = off(m, 16);
          harbour = { water: 'river', kind: 'wharf', quay: Math.round((qs.length - 1) * 4), stone: big, riverW: Math.round(wide) };
          dock = { x: dx, y: dy, r: (qs.length * 4) / 2 + 45 };
          if (dry(dx, dy, 4)) anchors.push({ type: 'wharf', x: dx, y: dy, sigma: R * 0.3, strength: 0.8, old: false });
        }
      } else if (pop >= 60) {
        // A village's landing stage: a few yards of planking on the bank and its boats.
        const L = drng.range(8, 14), qs = run(L, atBridge ? [12, -L - 12, 24, -L - 24] : [-L / 2, 12, -L - 12, 30, -L - 30]);
        if (qs.length >= 3) {
          quays.push({ pts: qs.map((q) => off(q, 1.2)), w: 2.6, stone: false, river: true });
          const nB = cl(Math.round((pop / 90) * (fishing ? 1.5 : 1)), 1, 4), kind = wide >= BARGE_RIVER ? 'boat' : 'skiff';
          for (let k = 0, n = 0; k < 12 && n < nB; k++) {
            const q = walk((atBridge ? 12 : -L / 2) + (k % 2 ? -1 : 1) * Math.ceil(k / 2) * (HULL[kind][0] + 1.5) + L / 2), p = q && off(q, -(HULL[kind][1] * 0.56 + 0.8));
            if (p && okBank(q) && addBoat(p[0], p[1], Math.atan2(q.uy, q.ux) + (drng.chance(0.5) ? Math.PI : 0), kind)) n++;
          }
          const m = qs[qs.length >> 1], [dx, dy] = off(m, 6);
          harbour = { water: 'river', kind: 'stage', riverW: Math.round(wide) };
          dock = { x: dx, y: dy, r: 28, lane: true };
        }
      } else if (drng.chance(0.6)) {
        // A farm or a hamlet: a skiff tied to the bank.
        const qs = run(6, [-3, 10, -16]);
        if (qs.length) { const p = off(qs[0], -1.7); if (addBoat(p[0], p[1], Math.atan2(qs[0].uy, qs[0].ux), 'skiff')) harbour = { water: 'river', kind: 'mooring', riverW: Math.round(wide) }; }
      }
    }
  }

  // Where the world's road crosses the river here by ferry or by ford there is no
  // bridge, and none of the place's own streets has one either: a river that the
  // highway's traffic cannot pay to bridge is not bridged for a side street.
  const xings = (s.crossings || []).filter((c) => Math.max(Math.abs(c.x), Math.abs(c.y)) < B && river !== null && riverAt(c.x, c.y).d < 40);
  const noBridge = xings.length > 0 && !xings.some((c) => c.kind === 'bridge');
  const crossKind = (x, y) => {
    let best = noBridge ? xings[0].kind : 'bridge', bd = 80;
    for (const c of xings) { const d = Math.hypot(c.x - x, c.y - y); if (d < bd) { bd = d; best = c.kind; } }
    return best;
  };
  for (const c of xings) {
    if (c.kind !== 'ferry') continue;
    const q = riverAt(c.x, c.y), sg = q.sg, mx = q.px, my = q.py;
    if (ferries.some((f) => Math.hypot(f.x - mx, f.y - my) < 40)) continue;
    // The ferry runs straight across; its boat waits a little off one bank.
    const f = { x: mx, y: my, a: Math.atan2(sg.ux, -sg.uy), w: sg.hw * 2 };
    ferries.push(f);
    const sd = drng.chance(0.5) ? 1 : -1, k = Math.max(0, sg.hw - 6) * sd;
    addBoat(mx - sg.uy * k, my + sg.ux * k, f.a, 'ferry');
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
      let d = 0.85 * Math.exp(-(out * out) / (2 * (R * 0.25) ** 2));
      // (Its harbour or wharf, outside the square, gathers a quarter of its own.)
      for (const a of anchors) if (a.type === 'wharf' || a.type === 'port' || a.type === 'quay') d = Math.max(d, a.strength * Math.exp(-((x - a.x) ** 2 + (y - a.y) ** 2) / (2 * a.sigma * a.sigma)));
      return d;
    }
    let d = 0;
    for (const a of anchors) d = Math.max(d, a.strength * Math.exp(-((x - a.x) ** 2 + (y - a.y) ** 2) / (2 * a.sigma * a.sigma)));
    return d;
  };

  // ---- Occupancy grid: 1 street, 2 building, 3 open space (plaza, quay, keep yard, own field), 4 a field of the hex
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
  const rectFree = (cx, cy, w, h, rot, pad = 0.8, wet = 1) => {
    const c = Math.cos(rot), sn = Math.sin(rot);
    for (let v = -h / 2 - pad; v <= h / 2 + pad; v += G * 0.8) for (let u = -w / 2 - pad; u <= w / 2 + pad; u += G * 0.8) {
      const x = cx + u * c - v * sn, y = cy + u * sn + v * c;
      const k = gi(x, y);
      if (k < 0 || grid[k] !== 0 || inWater(x, y, wet)) return false;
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

  // The hex's own fields around the place (s.outerFields) are already someone's land:
  // nothing is built on them, and the place's own closes fit in around them.
  const outerFields = (s.outerFields || []).filter((f) => Math.abs(f.cx) < B + 300 && Math.abs(f.cy) < B + 300);
  for (const f of outerFields) {
    const c = Math.cos(f.rot), sn = Math.sin(f.rot);
    for (let v = -f.h / 2; v <= f.h / 2; v += G * 0.9) for (let u = -f.w / 2; u <= f.w / 2; u += G * 0.9) {
      const k = gi(f.cx + u * c - v * sn, f.cy + u * sn + v * c);
      if (k >= 0) grid[k] = 4;
    }
  }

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
    if (a.type === 'wharf') { const r = Math.max(9, R * 0.05); plazas.push({ x: a.x, y: a.y, r, kind: 'quay' }); markDisc(a.x, a.y, r, 3); }
  }
  // The waterfront is kept clear: nothing is built on a quay, a pier or a beached boat.
  for (const q of quays) for (let k = 1; k < q.pts.length; k++) markLine(q.pts[k - 1][0], q.pts[k - 1][1], q.pts[k][0], q.pts[k][1], q.w + 1, 3);
  for (const o of [...piers, ...boats]) markRect(o.x, o.y, o.len + 2, o.w + 2, o.a, 3);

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
  // How many times the straight line between two spots crosses a river.
  const riverCrossings = (ax, ay, bx, by) => {
    let n = 0;
    for (const sg of rsegs) {
      const rx = bx - ax, ry = by - ay, sx = sg.bx - sg.ax, sy = sg.by - sg.ay, den = rx * sy - ry * sx;
      if (Math.abs(den) < 1e-9) continue;
      const t = ((sg.ax - ax) * sy - (sg.ay - ay) * sx) / den, u = ((sg.ax - ax) * ry - (sg.ay - ay) * rx) / den;
      if (t >= 0 && t < 1 && u >= 0 && u < 1) n++;
    }
    return n;
  };
  const grow = (x, y, h, o) => {
    const pts = [[x, y]];
    let len = 0, bridging = false;
    for (let i = 0; i < 300; i++) {
      if (!bridging) {
        if (o.target) {
          const want = Math.atan2(o.target[1] - y, o.target[0] - x);
          h += Math.atan2(Math.sin(want - h), Math.cos(want - h)) * 0.3;
        }
        h += (nz.noise(x / 140 + 31, y / 140 + o.seed) - 0.5) * o.curve;
        // On a slope, bend along it rather than straight up it.
        const climb = (hh) => Math.abs(elevM(x + Math.cos(hh) * o.step, y + Math.sin(hh) * o.step) - elevM(x, y)) / o.step;
        if (climb(h) > (o.target ? 0.14 : 0.09)) {
          let bh = h, bs = climb(h);
          for (const turn of o.target ? [0.25, -0.25, 0.5, -0.5] : [0.35, -0.35, 0.7, -0.7]) { const sc = climb(h + turn) + Math.abs(turn) * 0.12; if (sc < bs) { bs = sc; bh = h + turn; } }
          h = bh;
        }
      }
      let nx = x + Math.cos(h) * o.step, ny = y + Math.sin(h) * o.step;
      // Main roads bridge rivers, but only to get to the other side: the bridge goes
      // straight across, and a road whose goal is on this bank goes round the bend.
      let goRound = false;
      if (o.bridge && river && !noBridge) {
        const next = inRiver(nx, ny, 3);
        if (bridging && !next) bridging = false;
        else if (!bridging && next) {
          if (!o.target || riverCrossings(x, y, o.target[0], o.target[1]) % 2 === 1) {
            const sg = riverAt(nx, ny).sg, perp = Math.atan2(sg.ux, -sg.uy);
            h = Math.cos(h - perp) >= 0 ? perp : perp + Math.PI;
            nx = x + Math.cos(h) * o.step; ny = y + Math.sin(h) * o.step;
            bridging = true;
          } else goRound = true;
        }
      }
      const wet = o.bridge && !goRound && !noBridge ? (px, py) => inSea(px, py, 3) : (px, py) => inWater(px, py, 3);
      if (wet(nx, ny)) {
        let ok = false;
        for (const turn of [0.5, -0.5, 1, -1]) {
          const hh = h + turn, ax = x + Math.cos(hh) * o.step, ay = y + Math.sin(hh) * o.step;
          if (!wet(ax, ay)) { h = hh; nx = ax; ny = ay; ok = true; break; }
        }
        if (!ok) break;
      }
      if (Math.abs(nx) > B * 0.99 || Math.abs(ny) > B * 0.99) break;
      if (!o.bridge) { const k = gi(nx, ny); if (k >= 0 && grid[k] === 4) break; } // side streets end at the fields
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
  // Main roads: the hex's own roads and tracks through the place (s.roads, in metres from
  // its middle), so the town's roads are the continent's roads and its bridges stand where
  // those roads cross the river. In a planned city they run to the gates instead.
  const exitRoads = [];
  const exits = (s.exits || []).slice();
  const ROADW = { 'imperial road': 9, 'long road': 7, 'cart track': 5, 'overgrown imperial road': 5 };
  const RANK = { 'imperial road': 0, 'long road': 1, 'overgrown imperial road': 2, 'cart track': 3 };
  const adopted = [], gateStubs = [];
  {
    const lim = B * 0.985;
    const onMain = (x, y) => { for (const id of nearSegs(x, y, 5)) if (toSeg(segs[id], x, y).d < 3) return true; return false; };
    const inCore = (x, y) => planned && Math.max(Math.abs(x), Math.abs(y)) < R * 1.9;
    for (const rd of (s.roads || []).slice().sort((a, b) => RANK[a.kind] - RANK[b.kind])) {
      let run = [], lastShared = null, wasCore = false;
      const flush = () => {
        let L = 0;
        for (let k = 1; k < run.length; k++) L += Math.hypot(run[k][0] - run[k - 1][0], run[k][1] - run[k - 1][1]);
        if (run.length > 1 && L > 12) { const st = addStreet(run, ROADW[rd.kind] || 5, 'main'); st.road = rd.kind; st.adopted = true; adopted.push(st); }
        run = [];
      };
      for (let k = 1; k < rd.pts.length; k++) {
        const [ax, ay] = rd.pts[k - 1], [bx, by] = rd.pts[k], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 10));
        for (let q = k === 1 ? 0 : 1; q <= n; q++) {
          const x = ax + ((bx - ax) * q) / n, y = ay + ((by - ay) * q) / n;
          const core = inCore(x, y);
          if (Math.abs(x) > lim || Math.abs(y) > lim || inSea(x, y, 0) || core) {
            if (core && run.length) gateStubs.push({ at: run[run.length - 1], kind: rd.kind });
            flush(); lastShared = null; wasCore = core;
            continue;
          }
          if (wasCore) { gateStubs.push({ at: [x, y], kind: rd.kind }); wasCore = false; }
          // Where this road runs along one already laid, they are one road.
          if (onMain(x, y)) { if (run.length) { run.push([x, y]); flush(); } lastShared = [x, y]; continue; }
          if (!run.length && lastShared) run.push(lastShared);
          lastShared = null;
          run.push([x, y]);
        }
      }
      flush();
    }
  }
  if (adopted.length) {
    // In a planned city each road runs on to the gate in the middle of the nearest wall.
    const gates = [[R, 0], [-R, 0], [0, R], [0, -R]].filter(([x, y]) => !inWater(x, y, 8));
    for (const g of gateStubs) {
      if (gateStubs.indexOf(g) !== gateStubs.findIndex((o) => Math.hypot(o.at[0] - g.at[0], o.at[1] - g.at[1]) < 20)) continue;
      const t = gates.slice().sort((a, b) => Math.hypot(a[0] - g.at[0], a[1] - g.at[1]) - Math.hypot(b[0] - g.at[0], b[1] - g.at[1]))[0] || [0, 0];
      const gr = grow(g.at[0], g.at[1], Math.atan2(t[1] - g.at[1], t[0] - g.at[0]), { step: 10, curve: 0.08, snap: 12, free: 30, target: [t[0] * 1.05, t[1] * 1.05], max: B * 2, seed: 3 + gateStubs.indexOf(g), bridge: true });
      if (gr.pts.length > 1) { const st = addStreet(gr.pts, ROADW[g.kind] || 5, 'main'); st.road = g.kind; }
    }
    // The old heart of the place joins the road if the road does not pass through it.
    if (!planned) {
      const a = anchors[0];
      let best = null, bd = Infinity;
      for (const sg of segs) { const q = toSeg(sg, a.x, a.y); if (q.d < bd) { bd = q.d; best = q; } }
      if (best && bd > 10) {
        const gr = grow(a.x, a.y, Math.atan2(best.py - a.y, best.px - a.x), { step: 8, curve: 0.06, snap: 9, free: 0, target: [best.px, best.py], max: B * 2, seed: 41, bridge: true });
        if (gr.pts.length > 1) addStreet(gr.pts, 7, 'main');
      }
    }
    // Name the roads where they leave the map, by the way each of the world's roads goes.
    const ends = [];
    for (const st of adopted) for (const k of [0, st.pts.length - 1]) {
      const [x, y] = st.pts[k];
      if (Math.max(Math.abs(x), Math.abs(y)) > B * 0.9) {
        // The name goes where the road is about to leave the built-up ground.
        let at = st.pts[k], bd = Infinity;
        for (const p of st.pts) { const d = Math.abs(Math.hypot(p[0], p[1]) - R * 1.9); if (d < bd) { bd = d; at = p; } }
        ends.push({ st, x, y, at, a: Math.atan2(y, x) });
      }
    }
    for (const e of exits) {
      let best = null, bd = 0.8;
      for (const q of ends) { if (q.used) continue; const d = Math.abs(Math.atan2(Math.sin(q.a - e.angle), Math.cos(q.a - e.angle))); if (d < bd) { bd = d; best = q; } }
      if (!best) continue;
      best.used = true;
      // Two of the world's roads leaving by the same way share one name board.
      const same = exitRoads.find((o) => Math.hypot(o.labelAt[0] - best.at[0], o.labelAt[1] - best.at[1]) < 80);
      if (same) { for (const n of e.toNames || []) if (!same.names.includes(n)) same.names.push(n); }
      else exitRoads.push({ street: best.st, kind: e.kind, names: (e.toNames || []).slice(), end: [best.x, best.y], labelAt: best.at });
    }
  } else {
    // A place with no road on the map (or built on its own): roads made up from its exits.
    if (!exits.length) exits.push({ angle: rng.range(0, Math.PI * 2), kind: 'cart track', toNames: [] });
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
          // The two great avenues, and every third street, bridge a river; the rest stop at it.
          if ((main || i % 3 === 0) && seg.length ? inSea(x, y, 2) : inWater(x, y, 2)) { if (seg.length > 2) addStreet(seg, main ? 10 : 5, main ? 'main' : 'street'); seg = []; continue; }
          seg.push([x, y]);
        }
        if (seg.length > 2) addStreet(seg, main ? 10 : 5, main ? 'main' : 'street');
      }
    }
    // The two great avenues run on through a gate in the middle of each wall, to meet
    // the roads that come in there.
    for (const [gx, gy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (inWater(gx * R, gy * R, 8) || inWater(gx * (R * 1.05 + 6), gy * (R * 1.05 + 6), 2)) continue;
      addStreet([[gx * (R - 4), gy * (R - 4)], [gx * (R * 1.05 + 6), gy * (R * 1.05 + 6)]], 10, 'main');
    }
  }
  // Streets joining the anchors (they too stop when they meet the network).
  for (let i = 1; i < anchors.length && !planned; i++) {
    const a = anchors[i];
    const b = anchors.slice(0, i).sort((p, q) => Math.hypot(p.x - a.x, p.y - a.y) - Math.hypot(q.x - a.x, q.y - a.y))[0];
    const g = grow(a.x, a.y, Math.atan2(b.y - a.y, b.x - a.x), { step: 8, curve: 0.1, snap: 9, free: 16, target: [b.x, b.y], max: R * 3, seed: 50 + i, bridge: true });
    if (g.pts.length > 1) addStreet(g.pts, 7, 'main');
  }
  // The street along the quay, where it is not already a road; and the path from a
  // village down to its landing.
  const onNet = (x, y, r) => { for (const id of nearSegs(x, y, r)) if (toSeg(segs[id], x, y).d < r) return true; return false; };
  if (quayStreet) {
    let run = [];
    const flush = () => { if (run.length > 2) addStreet(run, quayStreet.w, 'street'); run = []; };
    const pts = quayStreet.pts.filter(([x, y]) => !inWater(x, y, 2));
    const taken = pts.map(([x, y]) => onNet(x, y, 9));
    pts.forEach((q, k) => { if (taken[k] && taken[k + 1] !== false && taken[k - 1] !== false) flush(); else run.push(q); });
    flush();
  }
  if (dock && dock.lane && streets.length && !onNet(dock.x, dock.y, 10)) {
    const a = anchors[0];
    const g = grow(dock.x, dock.y, Math.atan2(a.y - dock.y, a.x - dock.x), { step: 7, curve: 0.1, snap: 8, free: 8, target: [a.x, a.y], max: R * 4 + 200, seed: 77 });
    if (g && g.pts.length > 1) addStreet(g.pts, 3, 'lane');
  } else if (dock && planned) {
    // A planned city's quay lies outside its walls: a road runs from it to the nearest gate.
    const t = [[R, 0], [-R, 0], [0, R], [0, -R]].sort((p, q) => Math.hypot(p[0] - dock.x, p[1] - dock.y) - Math.hypot(q[0] - dock.x, q[1] - dock.y))[0];
    const g = grow(dock.x, dock.y, Math.atan2(t[1] - dock.y, t[0] - dock.x), { step: 8, curve: 0.08, snap: 9, free: 14, target: [t[0] * 1.02, t[1] * 1.02], max: R * 4 + 200, seed: 78 });
    if (g && g.pts.length > 1) addStreet(g.pts, 6, 'main');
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

  // (The docks stand on the floodplain because that is where the water is.)
  const byDock = (x, y) => dock !== null && Math.hypot(x - dock.x, y - dock.y) < dock.r;
  // The waterfront is the first ground a port builds on, not the last.
  const frontage = (x, y) => dock !== null && !dock.lane && Math.hypot(x - dock.x, y - dock.y) < dock.r * 0.8;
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
          // Crowded streets are lined with terraces: buildings wall to wall along the
          // street, an alley now and then, yards behind. Thinner places keep detached
          // houses with gaps and gardens between them.
          const tight = D > 0.45 && !village;
          const lotW = (tight ? lerp(9, 5, D) * rng.range(0.8, 1.35) : lerp(12, 5.5, D) * rng.range(0.85, 1.25));
          if (tight && rng.chance(0.1)) { d += rng.range(1.6, 2.6); continue; } // an alley through to the yards
          if (D > 0.04 && slopeAt(mx, my) < steepMax && !(onFloodplain(mx + vx * side * 8, my + vy * side * 8) && D < 0.8 && !crossroads && !estate && !byDock(mx, my) && rng.chance(village || R < 150 ? 0.3 : 0.8))) {
            const depth = lerp(9, 14, D) * rng.range(0.85, 1.2);
            const set = tight ? 0 : (1 - D) * (1 - D) * rng.range(0, 5); // houses front the street, more so in town
            const gap = tight ? 0 : lerp(2.5, 0.4, D);
            const off = st.w / 2 + 0.6 + set + depth / 2;
            cands.push({ cx: mx + Math.cos(ang) * (lotW / 2) + vx * side * off, cy: my + Math.sin(ang) * (lotW / 2) + vy * side * off,
              w: Math.max(4, lotW - gap), h: depth, rot: ang, D, tight, fx: vx * side, fy: vy * side, score: D + rng.next() * 0.15 + (frontage(mx, my) ? 0.5 : 0) });
            // Behind a terrace: a yard, and sometimes a workshop, stable or shed at its back.
            if (tight && rng.chance(D > 0.65 ? 0.45 : 0.25)) {
              const bd = depth * rng.range(0.4, 0.6), off2 = off + depth / 2 + rng.range(3, 6) + bd / 2;
              cands.push({ cx: mx + Math.cos(ang) * (lotW / 2) + vx * side * off2, cy: my + Math.sin(ang) * (lotW / 2) + vy * side * off2,
                w: Math.max(3.5, lotW * rng.range(0.6, 0.9)), h: bd, rot: ang, D: D * 0.9, back: true, score: D - 0.1 + rng.next() * 0.15 });
            }
          }
          d += lotW;
        }
      }
    }
  }
  cands.sort((a, b) => b.score - a.score);

  const buildings = [];
  // The god the town looks to is one of its own people's faith (gen/faith.js), with the
  // office that god holds everywhere in this world. (A number is still drawn here, as it
  // always was, so that nothing else about the town moves.)
  deity(rng, ck);
  const patrons = {}, patronFor = (bc) => patrons[bc] || (patrons[bc] = patronOf(styleFor(bc).faith, `${s.seed}:${bc}`));
  const god = { name: patronFor(ck).name, office: patronFor(ck).office, domain: patronFor(ck).domain || null, faith: style.faith ? style.faith.name : null };
  let tavernIdx = 0;
  // (A kin that eats off the griddle has the plain tavern names of fsg.json beside its own.)
  const plainTaverns = !!C.generic;
  // Names already given to this town's notable buildings (no two alike), and the kinds
  // of building too ordinary to have a name of their own.
  const taken = new Set(), PLAIN = ROLE.plain;
  // (What its people are; and whether it is a great crossroads, which keeps moneychangers.)
  const nature = [...customTraits(ck), ...((style.traits || {}).hub >= 0.5 ? ['hub'] : [])];
  let storeNo = 0;
  // No two inns of one town share a name. A sign already hanging over another door is
  // drawn again, from a stream of its own, so that nothing else about the town changes
  // for it. A people has only so many signs, and a great city has more inns than that:
  // when no free sign turns up, the house is known by its keeper ("Shelin's Kettle House"),
  // as most alehouses were.
  const signs = new Set(), signAgain = makeRng(`${s.seed}:signs`), nameAgain = makeRng(`${s.seed}:names`);
  const nextTavernName = (bd, word) => {
    const bc = (bd && bd.culture) || ck; // (a house is named, as it is built, in the way of the people who keep it)
    let name = (plainTaverns && tavernIdx < 4 && profile.tavernNames[tavernIdx++]) || tavernName(rng, bc);
    for (let tries = 0; signs.has(name) && tries < 12; tries++) name = tavernName(signAgain, bc);
    if (signs.has(name) && bd && bd.owner) {
      const what = word || CULTURES[bd.culture || ck].labels.tavern || TYPES.tavern.label;
      name = WORDS.names.keeper.replace('{owner}', bd.owner.split(' ')[0]).replace('{word}', what);
      if (signs.has(name)) name = WORDS.names.plain.replace('{word}', what).replace('{owner}', bd.owner);
      // (Two keepers of one name: the later house is the New one, or the Old, or the Lower.)
      if (signs.has(name)) { const base = name; name = TABLES.names.again.map((w) => `The ${w} ${base}`).find((t) => !signs.has(t)) || base; }
    }
    signs.add(name);
    return name;
  };
  // A building is named the way its people name things (gen/naming.js): after its owner,
  // a patron, a god, a painted sign, a lucky phrase. What it is called as a kind of
  // building ("Fire Temple", "Brokers' House") is its people's word for it; a temple's
  // is its faith's. (Also used whenever a building is later put to another use.)
  const rename = (bd) => {
    const bc = bd.culture, type = bd.type, F = styleFor(bc).faith;
    // (A house of business may be a kind with a word of its own: a caravanserai is an
    // inn, a common house is where a tavern would be: data/establishments.json.)
    const E = bd.est && EST[bd.est] && EST[bd.est].type === type ? EST[bd.est] : null;
    const word = (E && (E.label || CULTURES[bc].labels[E.labelKey])) || (type === 'temple' ? F.label : type === 'shrine' ? F.shrineLabel : CULTURES[bc].labels[type] || TYPES[type].label);
    if (E && E.key === 'storehouse') bd.name = WORDS.names.store.replace('{word}', word).replace('{n}', ++storeNo);
    else if (E && E.plain) bd.name = nameThing(rng, bc, 'guildhall', { owner: bd.owner, town: s.name, label: word, taken });
    else if (type === 'tavern' || type === 'inn') bd.name = nextTavernName(bd, word);
    else if (PLAIN.has(type)) bd.name = WORDS.names.plain.replace('{word}', word).replace('{owner}', bd.owner);
    else if (type === 'shop') bd.name = bd.shop ? nameThing(rng, bc, 'shop', { owner: bd.owner, trade: bd.shop, town: s.name, taken }) : WORDS.names.plain.replace('{word}', word).replace('{owner}', bd.owner);
    else bd.name = nameThing(rng, bc, nameKind(type), { owner: bd.owner, town: s.name, label: word, taken, god: type === 'temple' || type === 'shrine' ? (F.oneGod ? F.god : type === 'temple' ? patronFor(bc).name : null) : null });
    if (word !== TYPES[type].label) bd.label = word; else delete bd.label;
  };
  const addBuilding = (r, type, ward, b) => {
    const id = buildings.length;
    const bd = { id, cx: r.cx, cy: r.cy, w: r.w, h: r.h, rot: r.rot || 0, x: r.cx - r.w / 2, y: r.cy - r.h / 2, ward, type, district: b.district, seed: `${s.seed}:b${id}` };
    const bc = r.culture || ck;
    bd.culture = bc;
    const owner = personName(rng, bc);
    bd.owner = owner;
    // Whoever rules from here keeps the keep: the realm's ruler in a capital, the governor
    // in a province's seat (gen/realms.js). Nobody else in the town bears the same name.
    if (s.lord && s.lord.name) {
      if (type === 'keep') bd.owner = s.lord.name;
      else for (let k = 0; bd.owner === s.lord.name && k < 8; k++) bd.owner = personName(nameAgain, bc);
    }
    if (type === 'shop') { bd.shop = rng.weighted(shopChoices(ward, s.tier, style.traits, nature, pulls.shopLocal(r.cx, r.cy, districts[b.district] && districts[b.district].shop))); pulls.noteShop(bd); }
    pulls.mark(bd);
    rename(bd);
    if (styleFor(bc).pack !== style.pack) bd.pack = styleFor(bc).pack;
    bd.shape = r.shape || 'rect';
    if (r.pen) bd.pen = r.pen;
    if (r.terrace) bd.terrace = true;
    buildings.push(bd);
    return bd;
  };
  // Building shape by culture and setting; round and square shapes are made square-ish.
  const HALLS = ROLE.hall;
  const shapeFor = (type, bc, rural) => {
    // A temple has the shape its faith builds in this world (gen/faith.js).
    if (type === 'temple') return styleFor(bc).faith.form;
    if (type === 'shrine') return styleFor(bc).faith.shrine;
    const S = CULTURES[bc].shapes;
    const cat = type === 'temple' || type === 'shrine' ? 'temple' : HALLS.has(type) ? 'hall' : rural ? 'rural' : 'urban';
    return rng.weighted(S[cat]);
  };
  const fitShape = (c, shape) => {
    const T = TEMPLES[shape];
    if (shape === 'cairn') { const d = Math.max(4, Math.min(c.w, c.h) * 0.6); return { ...c, w: d, h: d, shape }; }
    if (shape === 'round' || (T && T.plan === 'round')) { const d = Math.max(T ? 8 : 6, Math.min(c.w, c.h) * 1.05); return { ...c, w: d, h: d, shape }; }
    if (T && T.plan === 'court') return { ...c, w: Math.max(12, c.w * 1.25), h: Math.max(12, c.h * 1.15), shape };
    if (T && T.plan === 'long') return { ...c, w: Math.max(c.w, c.h) * 1.3, h: Math.max(7, Math.min(c.w, c.h) * 0.85), shape };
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

  // ---- What draws people where (places/pulls.js): the waterfront, the old middle, the
  // barracks, the gates, the edge, the temple, the high ground, the foul end, the works.
  // Nothing below is ruled by them; everything is made likelier or rarer.
  const pulls = makePulls({
    s, R, anchors, density, height, plain: village || fort || camp || crossroads || estate,
    harbour: () => harbour,
    shore: (x, y) => (!harbour ? 0 : harbour.water === 'river' ? (inRiver(x, y, 25) ? 0.6 : inRiver(x, y, 55) ? 0.3 : 0) : inSea(x, y, 25) ? 0.75 : inSea(x, y, 55) ? 0.4 : 0),
    exits: () => exitRoads.filter((e) => e.street && e.street.pts && e.street.pts.length > 1).map((e) => e.street.pts),
    river: rsegs, dry: (x, y) => !inWater(x, y, 8),
  });

  // Districts: one per anchor first, then others spread around.
  if (camp) profile.districts = [{ name: WORDS.districts.camp.name, trait: { ...WORDS.districts.camp.trait } }];
  if (fort) profile.districts = [{ name: WORDS.districts.fort.name, trait: { ...WORDS.districts.fort.trait } }];
  const districts = profile.districts.map((d, k) => {
    if (anchors[k]) return { ...d, x: anchors[k].x, y: anchors[k].y };
    const a = rng.range(0, Math.PI * 2), r = R * rng.range(0.5, 1.1);
    return { ...d, x: first.x + Math.cos(a) * r, y: first.y + Math.sin(a) * r };
  });
  // A quarter of a kind that belongs somewhere is put there: the soldiers' quarter by the
  // barracks, the porters' by the water, the rich on the hill (which pull suits which kind
  // of quarter is in data/pulls.json). The first, the old middle, stays where it is.
  if (!camp && !fort && districts.length > 1) {
    // (The old middle is a quarter of a kind that belongs in a middle, if the town has one.)
    const suits = (d, key) => !!(d.trait && d.trait.key && (PULLS[key].traits || []).includes(d.trait.key));
    const elsewhere = (d) => !!(d.trait && d.trait.key && Object.keys(PULLS).some((k) => k !== 'centre' && suits(d, k)));
    if (elsewhere(districts[0])) {
      const k = districts.findIndex((d) => suits(d, 'centre')), j = k >= 0 ? k : districts.findIndex((d) => !elsewhere(d));
      if (j > 0) { const [x, y] = [districts[0].x, districts[0].y]; districts[0].x = districts[j].x; districts[0].y = districts[j].y; districts[j].x = x; districts[j].y = y; districts[j].held = true; }
    }
    const placed = districts.filter((d, k) => (k === 0 && !elsewhere(d)) || d.held);
    for (const d of districts) {
      if (placed.includes(d)) continue;
      const seat = d.trait && d.trait.key ? pulls.seat(d.trait.key, placed) : null;
      if (seat) { d.x = seat.x; d.y = seat.y; d.pull = seat.pull; }
      placed.push(d);
    }
  }
  // A quarter is named the way its people name things (gen/naming.js): for the trade
  // carried on in it, for what stands there, for the family that founded it or the god
  // whose house it holds, or for the side of town it lies on. What kind of quarter it
  // is says which trades and places there are to name it after (data/fsg.json).
  for (const d of districts) {
    if (d.name) continue;
    const dx = d.x - first.x, dy = d.y - first.y, T = d.trait || {};
    const dir = Math.hypot(dx, dy) > R * 0.3 ? (Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'East' : 'West') : dy > 0 ? 'South' : 'North') : null;
    const trade = T.trades ? rng.pick(T.trades) : null;
    d.name = nameThing(rng, ck, 'district', {
      dir, trades: trade, place: T.places ? rng.pick(T.places) : null,
      owner: personName(rng, ck), god: god.name, town: s.name, label: C.labels.quarter || 'Quarter', taken,
    });
  }
  // (A quarter named for a trade is where that trade's shops are likeliest to be.)
  for (const d of districts) { const word = Object.keys(TABLES.pulls.shops.tradeShops).find((w) => d.name && d.name.includes(w)); if (word) d.shop = TABLES.pulls.shops.tradeShops[word]; }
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
          // (Clear of the water by the building's full reach, whatever shape it takes.)
          if (!inWater(x, y, Math.max(w0, h0) * 0.9) && rectFree(x, y, w0, h0, rot, 0)) { spot = { x, y, w: w0, h: h0 }; break; }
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
      // (With its people's word for such a house: some habits of naming call an estate "the {label} of {owner}".)
      if (a.type === 'manor') { bd.name = nameThing(rng, bd.culture, 'estate', { owner: bd.owner, town: s.name, label: CULTURES[bd.culture].labels.manor || TYPES.manor.label, taken }); bd.estateHouse = true; }
    }
  }
  // Village buildings follow what the village produces (each kind of produce lists the
  // homes of those who live by it, in data/produce.json).
  const villageWeights = [['house', 20], ['smithy', 2]];
  for (const p of s.produce || []) villageWeights.push(...((PRODUCE[p] && PRODUCE[p].homes) || [['farmhouse', 20]]));
  // A village with boats has people who live by them.
  if (harbour && harbour.kind !== 'mooring' && !(s.produce || []).some((p) => PRODUCE[p] && PRODUCE[p].cat === 'fishing')) villageWeights.push(['fisherhut', harbour.water === 'river' ? 5 : 12]);
  const nearAnchor = (x, y) => {
    let best = anchors[0], bd = Infinity;
    for (const a of anchors) { const d = Math.hypot(a.x - x, a.y - y) / a.sigma; if (d < bd) { bd = d; best = a; } }
    return [best, bd];
  };
  // (What the pulls may bring to a spot: boats' buildings only where there are boats, a
  // woodcutter only where there is wood, a great house only in a town.)
  const canBuild = (type) => !((type === 'fisherhut' || type === 'boatyard' || type === 'fishmonger') && !harbour) && !(type === 'woodcutter' && s.biome === 'desert') && !(type === 'manor' && s.tier === 'village');
  const wardFor = (c) => {
    if (fort) return 'fort';
    if (village) return 'village';
    const [a, rel] = nearAnchor(c.cx, c.cy);
    if ((a.type === 'port' || a.type === 'quay' || a.type === 'wharf') && rel < 0.9) return 'docks';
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
    const type = rng.weighted(pulls.mix(ward === 'village' ? villageWeights : WARD_TYPES[ward], c0.cx, c0.cy, canBuild));
    const bc = cultureAt(c0.cx, c0.cy), rural = village || c0.D < 0.25;
    // Terraced lots keep their street shape and may touch their neighbours: they are
    // tested a little inside their edges and claim only their middle on the grid.
    const c = { ...(c0.tight ? { ...c0, shape: 'rect' } : fitShape(c0, shapeFor(type, bc, rural))), culture: bc };
    if (c0.tight) {
      // The street's own cells on the grid spill a little past its edge, so the front
      // of the lot is tested further in than the sides and back.
      if (!rectFree(c.cx + c0.fx * 0.9, c.cy + c0.fy * 0.9, c.w, c.h - 1.8, c.rot, -0.5)) continue;
      const cr = Math.cos(c.rot), sr = Math.sin(c.rot);
      if ([[-1, -1], [1, -1], [1, 1], [-1, 1]].some(([i, j]) => inWater(c.cx + (i * c.w / 2) * cr - (j * c.h / 2) * sr, c.cy + (i * c.w / 2) * sr + (j * c.h / 2) * cr, 1.5))) continue;
      markRect(c.cx, c.cy, Math.max(0.5, c.w - 3.2), Math.max(0.5, c.h - 3.2), c.rot);
      c.terrace = true;
    } else {
      if (!rectFree(c.cx, c.cy, c.w, c.h, c.rot)) continue;
      markRect(c.cx, c.cy, c.w, c.h, c.rot);
    }
    if (ROLE.dwelling.has(type) && !c0.tight) c.pen = tryPen(c, bc, rural);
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
      if (D < 0.2 || D > 0.45 || rng.next() > D * 1.3) continue; // terraced cores keep their yards
      const rot = Math.atan2(gy, gx) + (rng.chance(0.5) ? Math.PI / 2 : 0) + rng.range(-0.15, 0.15);
      const w = lerp(11, 7, D) * rng.range(0.85, 1.2), h = lerp(8, 11, D) * rng.range(0.85, 1.15);
      const c0 = { cx: x, cy: y, w, h, rot, D };
      const ward = wardFor(c0);
      const type = rng.weighted(pulls.mix(ward === 'village' ? villageWeights : WARD_TYPES[ward], x, y, canBuild));
      const bc = cultureAt(x, y);
      const c = { ...fitShape(c0, shapeFor(type, bc, village)), culture: bc };
      if (!rectFree(c.cx, c.cy, c.w, c.h, c.rot, 0.7)) continue;
      markRect(c.cx, c.cy, c.w, c.h, c.rot);
      addBuilding(c, type, ward, { district: districtOf(x, y) });
    }
  }

  // ---- Hemmed in. A place whose own ground would not take the houses its people need (a
  // river through the middle of it, the sea, a slope too steep, the fields of the country
  // pressing close) builds on outward: more houses beside those it has, on dry ground clear
  // of the flood, nearer the middle sooner than farther off. (A third of the villages on
  // rivers had half their houses and a third of their people "beyond the plan"; a place
  // that already has the houses it needs is not touched by this.)
  if (!crossroads && !fort && !camp && buildings.length && buildings.length < target * 0.9) {
    const want = Math.round(target * 0.9), reach = Math.min(B * 0.85, R * 2.6);
    // (A town keeps off its flood meadow altogether. A village set wholly on a river's
    // meadow has nowhere else to go: it builds on the higher parts of it, as its first
    // houses did, and keeps back only from the bank itself.)
    const tooLow = (x, y) => { if (!village) return onFloodplain(x, y); if (!river) return false; const q = riverAt(x, y); return q.sg !== null && q.d < floodOf(q.sg.hw) * 0.4; };
    for (let tries = 0; tries < target * 40 && buildings.length < want; tries++) {
      // (Beside one of two houses taken at random: the one nearer the middle.)
      const p = buildings[rng.int(0, buildings.length - 1)], q = buildings[rng.int(0, buildings.length - 1)];
      const b = Math.hypot(p.cx, p.cy) <= Math.hypot(q.cx, q.cy) ? p : q;
      const a = rng.range(0, Math.PI * 2), d = Math.max(b.w, b.h) / 2 + rng.range(7, 16);
      const x = b.cx + Math.cos(a) * d, y = b.cy + Math.sin(a) * d;
      if (Math.hypot(x, y) > reach || slopeAt(x, y) >= steepMax || tooLow(x, y)) continue;
      const c0 = { cx: x, cy: y, w: rng.range(7.5, 10.5), h: rng.range(6.5, 9), rot: b.rot + (rng.chance(0.3) ? Math.PI / 2 : 0) + rng.range(-0.12, 0.12), D: density(x, y) };
      const ward = wardFor(c0);
      const type = rng.weighted(pulls.mix(ward === 'village' ? villageWeights : WARD_TYPES[ward], x, y, canBuild));
      const bc = cultureAt(x, y);
      const c = { ...fitShape(c0, shapeFor(type, bc, true)), culture: bc };
      if (!rectFree(c.cx, c.cy, c.w, c.h, c.rot, 1.5)) continue;
      markRect(c.cx, c.cy, c.w, c.h, c.rot);
      addBuilding(c, type, ward, { district: districtOf(x, y) });
    }
  }

  // ---- Houses of business in proportion to the people (data/establishments.json).
  // Each kind is kept by so many people: an alehouse to every 150 among ale-drinkers, a
  // coffeehouse to every 700, an inn to every 2,000, no bakery at all where the staple
  // is rice or maize. The numbers differ by what the people are and by how they pay, and what the
  // place allows (its economy, where strangers may sleep) rules some kinds out. A place
  // too small for a whole one has that much chance of one. Too many of a kind become
  // homes, the outlying ones first; too few take over houses near the middle.
  const census = () => {
    if (crossroads || estate || camp) return;
    const econ = payAs(style.economy);
    const HOMES = ROLE.home;
    // (A great city is drawn with fewer houses than it has; the census counts the
    // people the houses on the map stand for.)
    const people = Math.min(pop, buildings.length * 7);
    const wantOf = (E) => {
      if (!allowed(E, style.traits)) return 0;
      let per = perFor(E, nature);
      if (E.econPer && econ in E.econPer) per = E.econPer[econ];
      if (!per) return 0;
      const x = (people / per) * rng.range(0.75, 1.3);
      let n = Math.floor(x) + (rng.chance(x - Math.floor(x)) ? 1 : 0);
      if (E.min) n = Math.max(n, E.min);
      if (E.minTown && !village && !fort) n = Math.max(n, E.minTown);
      if (E.max != null) n = Math.min(n, E.max);
      return n;
    };
    const dens = (b) => density(b.cx, b.cy);
    for (const type of [...new Set(TABLES.establishments.map((e) => e.type))]) {
      const entries = TABLES.establishments.filter((e) => e.type === type), wants = entries.map(wantOf);
      const total = wants.reduce((a, b) => a + b, 0), limits = entries.some((e) => !e.adds);
      const have = buildings.filter((b) => b.type === type && !b.estateHouse).sort((a, b) => dens(b) - dens(a));
      const fresh = new Set();
      // (Too many: those that suit their spot least go first. Too few: houses take the
      // trade up, the likelier the better the spot suits it: places/pulls.js.)
      if (limits) { have.sort((a, b) => dens(b) * pulls.fit(type, b) - dens(a) * pulls.fit(type, a)); while (have.length > total) { const b = have.pop(); b.type = 'house'; pulls.dropShop(b); delete b.shop; delete b.est; rename(b); } }
      if (have.length < total) {
        const cs = buildings.filter((b) => HOMES.has(b.type) && !b.estateHouse && b.w * b.h > (village || fort ? 12 : 40)).sort((a, b) => dens(b) - dens(a)).slice(0, 40 + total * 2);
        while (have.length < total && cs.length) {
          const ws = cs.map((c) => pulls.fit(type, c));
          let pick = rng.next() * ws.reduce((a, w) => a + w, 0), at = 0;
          for (; at < cs.length - 1 && (pick -= ws[at]) > 0; at++);
          const b = cs.splice(at, 1)[0];
          b.type = type;
          if (type === 'shop') { b.shop = rng.weighted(shopChoices(b.ward, s.tier, style.traits, nature, pulls.shopLocal(b.cx, b.cy, districts[b.district] && districts[b.district].shop))); pulls.noteShop(b); }
          have.push(b); fresh.add(b);
        }
      }
      // Which is which: the kinds with a place of their own first (out by the road for a
      // caravanserai), the plain kind last.
      const pool = have.slice();
      entries.map((E, k) => [E, wants[k]]).sort((a, b) => (b[0].place || b[0].plain ? 1 : 0) - (a[0].place || a[0].plain ? 1 : 0)).forEach(([E, n]) => {
        for (; n > 0 && pool.length; n--) {
          const i = E.place === 'gate' || E.place === 'outside' ? pool.reduce((m, b, k) => (dens(b) < dens(pool[m]) ? k : m), 0) : rng.int(0, pool.length - 1);
          const b = pool.splice(i, 1)[0], was = b.est;
          b.est = E.key;
          if (fresh.has(b) || ((E.label || E.labelKey || E.plain) && was !== E.key)) rename(b);
        }
      });
    }
  };

  // ---- Rules every place follows (same as before the rewrite).
  const ensure = (type, n, from = ['house', 'farmhouse'], minArea = 60) => {
    const have = buildings.filter((x) => x.type === type).length;
    const cs = buildings.filter((x) => from.includes(x.type) && x.w * x.h > minArea).sort((a, b) => density(b.cx, b.cy) - density(a.cx, a.cy)).slice(0, 40);
    for (let k = have; k < n && cs.length; k++) {
      const bd = cs.splice(rng.int(0, cs.length - 1), 1)[0];
      bd.type = type; delete bd.est; delete bd.shop;
      if (type === 'barracks') bd.name = s.tier === 'town' ? WORDS.names.sheriff.town : WORDS.names.sheriff.default; else rename(bd);
    }
  };
  for (const bd of buildings) if (bd.type === 'barracks') bd.name = rng.chance(0.5) ? WORDS.names.watch[0] : WORDS.names.watch[1];
  census();
  if (s.boom) ensure('tavern', 6, ['house', 'farmhouse', 'fisherhut', 'woodcutter', 'hovel'], 12);
  // (A boom town's gambling houses are shops: where the way of paying keeps no shops at
  // all, the storehouse or the gift, there is nothing to stake and none are opened.
  // data/establishments.json says which economies keep shops.)
  const shopsKept = !(EST.shop && EST.shop.econPer && payAs(style.economy) in EST.shop.econPer && EST.shop.econPer[payAs(style.economy)] === null);
  if (s.boom && shopsKept) {
    const gh = buildings.filter((x) => x.type === 'house' && x.w * x.h > 60).slice(0, 2);
    for (const bd of gh) { bd.type = 'shop'; bd.shop = WORDS.shops.boom; rename(bd); }
  }
  if (!village && !fort) ensure('barracks', 1, ['house', 'shop', 'workshop'], 60);
  if (fort) ensure('barracks', 2, ['house', 'warehouse', 'granary'], 20);
  // A small post that is nothing but barracks turns one of them into the canteen.
  if (fort && !buildings.some((x) => x.type === 'tavern')) {
    const bs = buildings.filter((x) => x.type === 'barracks').sort((x, y) => x.w * x.h - y.w * y.h);
    if (bs.length > 1) { bs[0].type = 'tavern'; bs[0].name = nextTavernName(bs[0]); }
  }
  const sheriff = buildings.slice().sort((x, y) => y.w * y.h - x.w * x.h).find((x) => x.type === 'barracks');
  if (sheriff && !village) { sheriff.name = fort ? WORDS.names.sheriff.fort : s.tier === 'town' ? WORDS.names.sheriff.town : WORDS.names.sheriff.default; sheriff.chief = true; }
  const prod = s.produce || [];
  if (village) {
    if (prod.some((p) => PRODUCE[p] && PRODUCE[p].pit)) ensure('minehead', 1, ['house', 'farmhouse'], 25);
    if (rng.chance(0.6) && !estate) ensure('shrine', 1, ['house'], 25);
    if (crossroads) {
      const order = ['tavern', 'smithy', 'shop', 'shrine'];
      const near = buildings.slice().sort((a, b) => Math.hypot(a.cx, a.cy) - Math.hypot(b.cx, b.cy));
      order.forEach((type, k) => {
        const bd = near[k];
        if (!bd) return;
        bd.type = type;
        if (type === 'shop') bd.shop = WORDS.shops.village;
        rename(bd);
      });
      for (const bd of near.slice(order.length)) { bd.type = 'house'; bd.name = WORDS.names.house.replace('{owner}', bd.owner); }
    } else if (estate) {
      ensure('granary', 2, ['house', 'farmhouse'], 20);
      for (const bd of buildings) if ((bd.type === 'house' || bd.type === 'farmhouse') && rng.chance(0.6)) { bd.type = 'hovel'; bd.name = "Labourers' cottage"; }
    } else if (!camp) {
      const m = buildings.filter((x) => x.type === 'house' || x.type === 'farmhouse').sort((x, y) => y.w * y.h - x.w * x.h)[0];
      if (m) { m.type = 'manor'; m.name = WORDS.names.manor.replace('{town}', s.name); }
    }
  }

  // Terraces claimed only their middles while the rows were laid; now claim them whole.
  for (const b of buildings) if (b.terrace) markRect(b.cx, b.cy, b.w, b.h, b.rot);

  // ---- The underworld: every town of any size has someone working outside the law, and
  // a front they work from. (Names and details are filled in when someone asks.)
  let underworld = null;
  if (!village && !crossroads && !estate && pop >= 800) {
    const port = !!(water && !water.lake) || anchors.some((a) => a.type === 'port');
    const U = WORDS.underworld;
    let kind = fort ? U.fort : port && rng.chance(0.6) ? U.port : pop > 8000 && rng.chance(0.7) ? U.great : rng.pick(U.small);
    // Where nothing is bought or sold there is nothing to fence or to gamble for: what goes
    // on outside the law is what the way of paying leaves room for (data/economies.json).
    const E = ECONOMIES[style.economy];
    if (E && E.underworld && !fort && kind !== U.port) kind = E.underworld;
    const fronts = buildings.filter((b) => ROLE.front.has(b.type) && density(b.cx, b.cy) < 0.75);
    const front = fronts.length ? fronts[rng.int(0, fronts.length - 1)] : null;
    const reach = pop > 12000 ? U.reach.great : pop > 4000 ? U.reach.middling : U.reach.small;
    underworld = { kind, front: front ? front.id : -1, reach, strength: Math.round(pop / (kind === U.great ? U.members.great : U.members.other)) };
    if (front) front.secret = U.secret.replace('{kind}', kind);
  }

  // ---- Works: mills and waterworks, by the people's own ways and what the site allows.
  // Not every town has a watermill and not every city a windmill; each people has its own
  // chances, higher in bigger places. Where no mill is built, flour is ground by hand.
  const qanats = [], aqueducts = [];
  if (!crossroads && s.kind !== 'guard post') {
    const T = C.tech || {};
    const tierK = { village: 0.6, town: 1, city: 1.3, capital: 1.45, fort: 0.3 }[s.tier] || 1;
    const has = (k) => rng.chance(Math.min(0.95, (T[k] || 0) * tierK));
    const dry = ['desert', 'plains', 'grass', 'hills'].includes(s.biome);
    const open = !['forest', 'swamp'].includes(s.biome);
    const grain = prod.some((p) => PRODUCE[p] && PRODUCE[p].milled) || !village;
    const put = (type, x, y, w, h, rot, shape, name) => {
      const bd = addBuilding({ cx: x, cy: y, w, h, rot, shape }, type, 'craft', { district: null });
      if (name && PLAIN.has(type)) bd.name = name;
      markRect(x, y, w + 2, h + 2, rot, 2);
      return bd;
    };
    const free = (x, y, w, h, rot, wet = 1) => Math.abs(x) < B * 0.95 && Math.abs(y) < B * 0.95 && rectFree(x, y, w, h, rot, wet ? 1 : 0.3, wet) && !inWater(x, y, 1);
    const riverSpot = (w, h) => {
      if (!river) return null;
      for (let k = 0; k < 160; k++) {
        const sg = rsegs[rng.int(0, rsegs.length - 1)], t = rng.range(0, sg.len), side = rng.chance(0.5) ? 1 : -1;
        const nx = -sg.uy * side, ny = sg.ux * side, off = sg.hw + h / 2 + 0.8;
        const x = sg.ax + sg.ux * t + nx * off, y = sg.ay + sg.uy * t + ny * off, D = density(x, y);
        if (D < 0.05 || D > 0.85) continue;
        const rot = Math.atan2(sg.uy, sg.ux);
        if (free(x, y, w, h, rot, 0)) return { x, y, rot, side, nx, ny };
      }
      return null;
    };
    const highSpot = (w, h) => {
      let best = null, bs = -Infinity;
      for (let k = 0; k < 160; k++) {
        const a = rng.range(0, Math.PI * 2), d = R * rng.range(0.7, 1.5), x = Math.cos(a) * d, y = Math.sin(a) * d;
        if (density(x, y) > 0.3 || !free(x, y, w, h, 0)) continue;
        const sc = elevM(x, y) - Math.abs(d - R) / R * 4 + rng.next() * 2;
        if (sc > bs) { bs = sc; best = { x, y }; }
      }
      return best;
    };
    const coastSpot = (w, h) => {
      if (!water || water.lake) return null;
      for (let k = 0; k < 200; k++) {
        // A spot near the shore, slid along the fall of the land to the water's edge.
        let x = first.x + rng.range(-R * 1.3, R * 1.3), y = first.y + rng.range(-R * 1.3, R * 1.3);
        const d = seaAt(x, y);
        if (d < 0 || d > 150) continue;
        const gx = seaAt(x + 6, y) - seaAt(x - 6, y), gy = seaAt(x, y + 6) - seaAt(x, y - 6), L = Math.hypot(gx, gy);
        if (L < 1e-6) continue;
        const wx = -gx / L, wy = -gy / L, move = d - (h / 2 + 1.2);
        x += wx * move; y += wy * move;
        if (density(x, y) < 0.05) continue;
        const rot = Math.atan2(wx, -wy); // long side along the shore, wheel side to the water
        if (free(x, y, w, h, rot, 0)) return { x, y, rot };
      }
      return null;
    };
    const convert = (type, name, shape, near = null) => {
      const pool = buildings.filter((x) => ROLE.dwelling.has(x.type) && x.w * x.h > 50)
        .sort((a, b) => (near ? Math.hypot(a.cx - near[0], a.cy - near[1]) - Math.hypot(b.cx - near[0], b.cy - near[1]) : Math.abs(density(a.cx, a.cy) - 0.5) - Math.abs(density(b.cx, b.cy) - 0.5)));
      const bd = pool[near ? 0 : rng.int(0, Math.min(6, pool.length - 1))];
      if (!bd) return null;
      bd.type = type; rename(bd);
      if (shape) { bd.shape = shape; const m = Math.min(bd.w, bd.h); if (shape === 'round') { bd.w = bd.h = m; } }
      return bd;
    };
    const HOMEISH = ROLE.millable;
    // Grinding grain: as many kinds of mill as the people use, but a village has one at most.
    const mills = [];
    if (grain) {
      if (river && has('watermill')) mills.push('watermill');
      if (water && !water.lake && has('tidemill')) mills.push('tidemill');
      if (open && has('windmill')) mills.push('windmill');
      if (has('horsemill')) mills.push('horsemill');
    }
    if (village && mills.length > 1) mills.splice(1);
    for (const m of mills) {
      const n = m === 'watermill' && !village ? (s.tier === 'town' ? 1 : rng.int(2, 3)) : m === 'windmill' && !village ? rng.int(1, 2) : 1;
      for (let k = 0; k < n; k++) {
        if (m === 'watermill' && !riverSpot(11, 8) && k === 0) {
          // No open bank: the biggest house by the water becomes the mill.
          const byRiver = buildings.filter((x) => HOMEISH.has(x.type) && inRiver(x.cx, x.cy, 14)).sort((a, b) => b.w * b.h - a.w * a.h)[0];
          if (byRiver) { byRiver.type = 'watermill'; byRiver.name = WORDS.names.mill.replace('{town}', s.name); byRiver.wheelSide = 1; }
          continue;
        }
        if (m === 'watermill') { const p = riverSpot(11, 8); if (p) { const bd = put('watermill', p.x, p.y, 11, 8, p.rot, 'rect', (k ? WORDS.names.lowerMill : WORDS.names.mill).replace('{town}', s.name)); bd.wheelSide = -p.side; } }
        if (m === 'tidemill') { const p = coastSpot(12, 9); if (p) put('tidemill', p.x, p.y, 12, 9, p.rot, 'rect', WORDS.names.tideMill.replace('{town}', s.name)); }
        if (m === 'windmill') { const p = highSpot(7, 7); if (p) put('windmill', p.x, p.y, 7, 7, 0, 'round', k ? WORDS.names.hillWindmill : WORDS.names.windmill.replace('{town}', s.name)); }
        if (m === 'horsemill') convert('horsemill', WORDS.names.animalMill.replace('{label}', C.labels.horsemill || WORDS.names.animalMillLabel).replace('{town}', s.name), 'round');
      }
    }
    // Lifting and keeping water.
    if (river && dry && has('noria')) {
      for (let k = 0; k < (village ? 1 : rng.int(1, 3)); k++) { const p = riverSpot(9, 9); if (p) put('noria', p.x - p.nx * 4.5, p.y - p.ny * 4.5, 9, 9, p.rot, 'round', WORDS.names.waterWheel); } // the wheel dips into the stream
    }
    const towardHills = () => {
      let best = 0, bh = -Infinity;
      for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2, h = elevM(Math.cos(a) * B * 0.8, Math.sin(a) * B * 0.8); if (h > bh && !inWater(Math.cos(a) * B * 0.8, Math.sin(a) * B * 0.8, 0)) { bh = h; best = a; } }
      return best;
    };
    const hub = anchors[0] ? [anchors[0].x, anchors[0].y] : [0, 0];
    if (dry && !river && has('qanat')) {
      // A qanat: a channel dug underground from the hills, marked by a line of shafts.
      const a = towardHills(), src = [Math.cos(a) * B * 0.95, Math.sin(a) * B * 0.95];
      const end = [hub[0] + Math.cos(a) * R * 0.25, hub[1] + Math.sin(a) * R * 0.25];
      qanats.push({ pts: [src, end] });
      convert('cistern', WORDS.names.channelCistern, 'round', end);
    }
    if ((s.tier === 'city' || s.tier === 'capital') && has('aqueduct')) {
      const a = towardHills(), src = [Math.cos(a) * B * 0.98, Math.sin(a) * B * 0.98];
      const end = [hub[0] + Math.cos(a) * R * 0.3, hub[1] + Math.sin(a) * R * 0.3];
      aqueducts.push({ pts: [src, [(src[0] + end[0]) / 2 + Math.sin(a) * R * 0.1, (src[1] + end[1]) / 2 - Math.cos(a) * R * 0.1], end] });
      convert('cistern', WORDS.names.aqueductCistern, 'round', end);
    }
    if (dry && has('cistern') && !buildings.some((x) => x.type === 'cistern')) convert('cistern', WORDS.names.publicCistern, 'round', hub);
    if (has('stepwell')) convert('stepwell', WORDS.names.stepwell.replace('{label}', C.labels.stepwell || WORDS.names.stepwellLabel).replace('{town}', s.name), 'rect', hub);
  }

  // ---- Fields and farms outside the built-up area.
  const fields = [], PLOT = (fieldSystem(s.farming) || {}).plot || 'quad';
  const placeField = (cx, cy, w, h, rot, c) => {
    if (inWater(cx, cy, 8) || !rectFree(cx, cy, w, h, rot, 2)) return false;
    markRect(cx, cy, w, h, rot, 6); // (6: one of the place's own closes)
    // (A close is a box of ground; how it is shaped inside its box is the habit of the
    // people who farm round here: places/fields.js, plotOutline.)
    fields.push({ cx, cy, w, h, rot, c, ...(c < 4 ? { plot: PLOT } : {}) });
    return true;
  };
  if (crossroads) {
    for (let n = 0; n < 40 && fields.length < 16; n++) {
      const a = rng.range(0, Math.PI * 2), r = R * rng.range(1.6, 2.9);
      const cx = first.x + Math.cos(a) * r, cy = first.y + Math.sin(a) * r, rot = rng.range(-0.5, 0.5);
      const fw = rng.range(40, 70), fh = rng.range(30, 50);
      if (!placeField(cx, cy, fw, fh, rot, rng.int(0, 3))) continue;
      // The farmhouse stands at the end of its field, not on it.
      let fc = null;
      for (const side of rng.chance(0.5) ? [1, -1] : [-1, 1]) {
        const hw = rng.range(7, 11), hh = rng.range(5, 8), d = side * (fw / 2 + hw / 2 + 4);
        const t = fitShape({ cx: cx + Math.cos(rot) * d, cy: cy + Math.sin(rot) * d, w: hw, h: hh, rot }, shapeFor('farmhouse', ck, true));
        if (rectFree(t.cx, t.cy, t.w, t.h, t.rot, 1.5)) { fc = t; break; }
      }
      if (!fc) continue;
      markRect(fc.cx, fc.cy, fc.w, fc.h, fc.rot);
      const bd = addBuilding({ ...fc, culture: ck }, 'farmhouse', 'village', { district: 0 });
      bd.name = nameThing(rng, ck, 'farm', { owner: bd.owner });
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

  // ---- Trees: in back gardens, by the water, and in clumps out among the fields; more
  // in wooded country, few in dry. Each is [x, y, crown radius, kind].
  const trees = [];
  {
    const TD = { forest: 1.8, swamp: 1.3, hills: 1, grass: 0.8, plains: 0.7, tundra: 0.35, mountain: 0.5, snow: 0.1, desert: 0.12, beach: 0.4 }[s.biome] ?? 0.7;
    const kind = s.biome === 'desert' || (ck === 'qasr' && rng.chance(0.6)) ? 'palm' : ['tundra', 'mountain', 'snow'].includes(s.biome) ? 'pine' : 'leaf';
    const tryTree = (x, y, r, where) => {
      const k = gi(x, y);
      if (k < 0 || grid[k] !== 0 || inWater(x, y, r * 0.6)) return false;
      if (Math.abs(x) > B * 0.98 || Math.abs(y) > B * 0.98) return false;
      trees.push([Math.round(x * 10) / 10, Math.round(y * 10) / 10, Math.round(r * 10) / 10, kind, where]);
      return true;
    };
    // Gardens behind houses outside the dense core.
    for (const b of buildings) {
      const D = density(b.cx, b.cy);
      if (D > 0.8 || !rng.chance(Math.min(0.95, TD * (1.1 - D)))) continue;
      const n = rng.int(1, 4);
      for (let k = 0; k < n; k++) {
        for (let t = 0; t < 5; t++) {
          const a = b.rot + (rng.chance(0.5) ? Math.PI / 2 : -Math.PI / 2) + rng.range(-0.9, 0.9), d = Math.max(b.w, b.h) / 2 + rng.range(2.5, 10);
          if (tryTree(b.cx + Math.cos(a) * d, b.cy + Math.sin(a) * d, rng.range(2, 4))) break;
        }
      }
    }
    // Along the river bank.
    for (const sg of rsegs) {
      for (let t = rng.range(0, 12); t < sg.len; t += rng.range(6, 16)) {
        if (!rng.chance(Math.min(0.85, TD * 0.6))) continue;
        const side = rng.chance(0.5) ? 1 : -1, off = sg.hw + rng.range(3, 8);
        tryTree(sg.ax + sg.ux * t - sg.uy * side * off, sg.ay + sg.uy * t + sg.ux * side * off, rng.range(2.5, 4.5), 'water');
      }
    }
    // Clumps and hedgerow trees in the open country.
    const clumps = Math.round(TD * (12 + R / 12));
    for (let c = 0; c < clumps; c++) {
      const a = rng.range(0, Math.PI * 2), d = R * rng.range(0.9, 2.6);
      const cx = first.x + Math.cos(a) * d, cy = first.y + Math.sin(a) * d;
      if (density(cx, cy) > 0.25) continue;
      const n = rng.int(3, Math.round(6 + TD * 10));
      for (let k = 0; k < n; k++) tryTree(cx + (rng.next() + rng.next() - 1) * 14, cy + (rng.next() + rng.next() - 1) * 14, rng.range(2.5, 5));
    }
  }

  // ---- 6. Defences. What a place has was settled with its style (gen/styles.js: its
  // people's own habit, its situation, and chance): nothing at all, bars across the
  // roads, a wall, an old wall inside a newer one, or a citadel with the town open
  // below it.
  const WALL_SPARES = ROLE.standing;
  const P = PACKS[style.pack] || {}, mainsOut = streets.filter((x) => x.kind === 'main');
  // A wall round a set of buildings. o.square: a planned city's four straight walls;
  // o.centre: where the line is measured from; o.passes and o.reach: how readily the
  // line moves out to take in houses just beyond it; o.clear: the strip kept free.
  // (How great this town's wall is: its place between a small town's wall and a great
  // city's, by its people, its rank, its wealth and a little chance of its own.)
  const wallRng = makeRng(`${s.seed}:wall`), wallG = wallGrade(s, style.traits || {}, wallRng.range(0, 1));
  // (A ditch can be a moat only where a river runs by to fill it, and is not always then.)
  const moated = !!river && wallRng.chance(WALL_RULE.moatShare ?? 0.6);
  const wallRound = (core, M, o = {}) => {
    // Its measures: o.grade, another grade than the town's (an old wall's); o.ditch false,
    // no ditch.
    const Z = wallSizes(M, o.grade ?? wallG, { ditch: o.ditch, water: moated });
    const wc = o.centre || (core.length ? [core.reduce((a, b) => a + b.cx, 0) / core.length, core.reduce((a, b) => a + b.cy, 0) / core.length] : [first.x, first.y]);
    const BINS = 72, rad = new Float32Array(BINS);
    for (const b of core) {
      const a = Math.atan2(b.cy - wc[1], b.cx - wc[0]);
      const k = ((Math.round((a / (2 * Math.PI)) * BINS) % BINS) + BINS) % BINS;
      rad[k] = Math.max(rad[k], Math.hypot(b.cx - wc[0], b.cy - wc[1]) + Math.max(b.w, b.h) / 2 + 6);
    }
    const sm = new Float32Array(BINS);
    // (A yard walled round one house, a citadel's, has few buildings to go by, and none at
    // all on some sides: there the line keeps o.least from the middle, and is nowhere much
    // nearer than it is on the sides that are built. Without it the line ran in to the
    // middle on an empty side, and across the town to get back.)
    if (o.least) {
      let sum = 0, n = 0;
      for (let k = 0; k < BINS; k++) if (rad[k] > 0) { sum += rad[k]; n++; }
      const floor = Math.max(o.least, n ? (sum / n) * 0.75 : 0);
      for (let k = 0; k < BINS; k++) rad[k] = Math.max(rad[k], floor);
    }
    // Fill gaps, then smooth: walls run in long straight-ish stretches between towers.
    for (let pass = 0; pass < 3; pass++) {
      for (let k = 0; k < BINS; k++) sm[k] = Math.max(rad[k], (rad[(k + 1) % BINS] + rad[(k + BINS - 1) % BINS]) / 2 * 0.97, rad[(k + 2) % BINS] * 0.9, rad[(k + BINS - 2) % BINS] * 0.9);
      rad.set(sm);
    }
    for (let pass = 0; pass < 4; pass++) {
      for (let k = 0; k < BINS; k++) sm[k] = Math.max(rad[k] * 0.98, (rad[(k + 1) % BINS] + rad[k] * 2 + rad[(k + BINS - 1) % BINS]) / 4);
      rad.set(sm);
    }
    // However the line was smoothed, it stays clear of every building it was drawn
    // round, by the wall's own thickness and the strip kept free behind it.
    const MB = o.clear != null ? { ...M, clear: o.clear } : M;
    const room = Z.T / 2 + (MB.clear ?? 2.5) + 1.5;
    let first0 = null;
    const goRound = (b, within = Infinity) => {
      const d = Math.hypot(b.cx - wc[0], b.cy - wc[1]), half = Math.hypot(b.w, b.h) / 2, a = Math.atan2(b.cy - wc[1], b.cx - wc[0]);
      const span = Math.atan2(half + room, Math.max(1, d)) / (2 * Math.PI) * BINS, at = (a / (2 * Math.PI)) * BINS, need = d + half + room;
      if (need > (first0 || rad)[((Math.round(at) % BINS) + BINS) % BINS] + within) return false;
      for (let k = Math.floor(at - span); k <= Math.ceil(at + span); k++) { const kk = ((k % BINS) + BINS) % BINS; rad[kk] = Math.max(rad[kk], need); }
      return true;
    };
    for (const b of core) goRound(b);
    // (A citadel's yard, o.hold, goes out round its neighbours no further than `reach` from
    // where it was first drawn, however many times it is looked over: left to creep a
    // street at a time it took in a quarter of the town, and pulled down a wide ring of it.)
    first0 = o.hold ? Float32Array.from(rad) : null;
    // The wall itself (places/walls.js): straight stretches between towers, gates where
    // the main roads go out, and water gates, booms and shore towers where it meets
    // water.
    let L = R + 8;
    const squareOf = () => { const sq = []; for (const [ax, ay, bx, by] of [[-L, -L, L, -L], [L, -L, L, L], [L, L, -L, L], [-L, L, -L, -L]]) for (let t = 0; t < 1; t += 1 / 18) sq.push([ax + (bx - ax) * t, ay + (by - ay) * t]); return sq; };
    const raise = (named) => {
      const minR = Math.max(12, Math.max(...rad) * 0.45);
      const line = o.square ? { pts: squareOf(), cx: 0, cy: 0, corners: [[-L, -L], [L, -L], [L, L], [-L, L]] }
        : { pts: [...rad].map((r, k) => { const a = (k / BINS) * Math.PI * 2, rr = Math.max(r, minR); return [wc[0] + Math.cos(a) * rr, wc[1] + Math.sin(a) * rr]; }), cx: wc[0], cy: wc[1] };
      return buildWall({
        ring: line.pts, cx: line.cx, cy: line.cy, corners: line.corners, mains: mainsOut, inRiver, inSea, seaAt: seaD ? seaAt : null,
        // (Towers and gates in the builders' own fashion, unless the material allows one kind only.)
        material: M.key, T: Z.T, sizes: Z, every: o.every || Z.every, towerSize: Z.towerR, tower: M.tower || style.tower || P.tower || 'round', gate: M.gate || style.gate || P.gate || 'twin', exitRoads,
        gateToward: o.gateToward,
        nameGate: named ? (ctx) => nameThing(rng, ck, 'gate', { ...ctx, town: s.name, taken }) : null,
      });
    };
    // A planned city's square is drawn as far out as costs the fewest houses: its straight
    // walls cannot go round them, but the square can be the larger by a street or two.
    if (o.square) {
      let bestL = L, fewest = Infinity;
      for (const more of [0, 12, 24, 36, 48, 60]) {
        L = R + 8 + more;
        const tr = wallBlocks(raise(false), MB);
        let n = 0;
        for (const b of buildings) if (tr.rect(b.cx, b.cy, b.w, b.h, b.rot)) n++;
        if (n < fewest) { fewest = n; bestL = L; }
      }
      L = bestL;
    }
    // A wall is laid out to take in the houses standing just outside its first line
    // rather than pull them down: the line is moved out round whatever it would have
    // run through, if that is near.
    for (let pass = 0; pass < (o.passes ?? 6) && !o.square; pass++) {
      const trial = wallBlocks(raise(false), MB);
      let moved = false;
      for (const b of buildings) if (trial.rect(b.cx, b.cy, b.w, b.h, b.rot) && goRound(b, (o.reach ?? 26) + (Z.ditch ? Z.berm + Z.ditch : 0))) moved = true; // (the further out for a ditch's width: houses in its way are taken in before any is pulled down)
      if (!moved) break;
    }
    return raise(true);
  };
  // Nothing is built into a wall: the houses, sheds, pens and trees that stood on its
  // line or hard against it were cleared when it went up. (The town's great buildings
  // were there first, and stay.)
  // (An old wall inside the town is different: houses have long since been built up
  // against it on both sides, and only what stands right on its line is gone.)
  const clearFor = (W, M, against = false) => {
    const blocks = wallBlocks(W, M), front = underworld && underworld.front >= 0 ? buildings[underworld.front] : null;
    const inWay = (b) => (against ? blocks.disc(b.cx, b.cy, Math.min(b.w, b.h) * 0.25) : blocks.rect(b.cx, b.cy, b.w, b.h, b.rot));
    const stays = (b) => b === front || b.estateHouse || WALL_SPARES.has(b.type) || !inWay(b);
    const kept = buildings.filter(stays);
    // (A town is not left with nowhere to drink because its only tavern stood where the
    // wall was to go: the tavern moves into the nearest house left standing, which it is
    // exchanged with.)
    if (!village && !kept.some((b) => b.type === 'tavern' || b.type === 'inn')) {
      const lost = buildings.find((b) => !stays(b) && (b.type === 'tavern' || b.type === 'inn'));
      const home = lost && kept.filter((b) => b.type === 'house').sort((a, b) => Math.hypot(a.cx - lost.cx, a.cy - lost.cy) - Math.hypot(b.cx - lost.cx, b.cy - lost.cy))[0];
      if (home) {
        const PLACE = new Set(['id', 'cx', 'cy', 'w', 'h', 'rot', 'x', 'y', 'ward', 'district', 'shape', 'terrace']);
        for (const k of new Set([...Object.keys(lost), ...Object.keys(home)])) if (!PLACE.has(k)) { const v = lost[k]; if (home[k] === undefined) delete lost[k]; else lost[k] = home[k]; if (v === undefined) delete home[k]; else home[k] = v; }
      }
    }
    if (kept.length < buildings.length) {
      W.cleared = buildings.length - kept.length;
      buildings.splice(0, buildings.length, ...kept);
      buildings.forEach((b, k) => { b.id = k; });
      if (front) underworld.front = front.id;
    }
    for (const b of buildings) if (b.pen && blocks.disc(b.pen.x, b.pen.y, b.pen.r)) delete b.pen;
    const standing = trees.filter(([x, y, r]) => !blocks.disc(x, y, r * 0.6));
    trees.splice(0, trees.length, ...standing);
  };
  const defence = fort ? 'wall' : s.boom || s.kind ? 'open' : style.defence || 'open';
  const M = WALLS[style.wall] || Object.values(WALLS)[0];
  const denser = (t) => buildings.filter((b) => density(b.cx, b.cy) > t);
  let wall = null, innerWall = null;
  if (defence === 'wall' || defence === 'two-walls') {
    // A town that outgrew its first wall: the old one still stands round the old town,
    // with houses built right up against it, and is of whatever the town could afford
    // when it was smaller.
    if (defence === 'two-walls' && !planned && !fort && !village) {
      const old = denser(0.62), all = denser(0.32);
      if (old.length >= 30 && all.length >= 160 && old.length < all.length * 0.6) {
        const MO = { ...(WALLS[style.wallOld] || M), clear: 0.8 };
        // (Of its towers only those at the corners and the gates are left.)
        innerWall = wallRound(old, MO, { clear: 0.8, passes: 1, reach: 10, every: 100000, gateToward: [first.x, first.y], grade: wallG * WALL_RULE.old, ditch: false });
        innerWall.old = true;
        clearFor(innerWall, { ...MO, clear: -innerWall.T / 4 }, true);
      }
    }
    wall = wallRound(planned ? [] : denser(fort || village ? 0 : 0.32), M, { square: planned, gateToward: [first.x, first.y] });
    clearFor(wall, M);
  } else if (defence === 'citadel') {
    // Only the lord's stronghold is walled, with whatever stands in its yard.
    const keep = buildings.find((b) => b.type === 'keep');
    if (keep) {
      // (How much of the town its yard takes in was settled by what had to come down for
      // it: of a wide yard, a middling and a close one, the one that cleared fewest houses.)
      const reach = Math.max(36, Math.max(keep.w, keep.h) * 1.4);
      let fewest = Infinity;
      for (const part of [1, 0.82, 0.66]) {
        const yard = Math.max(reach * part, Math.max(keep.w, keep.h) * 0.9 + 8);
        const trial = wallRound(buildings.filter((b) => Math.hypot(b.cx - keep.cx, b.cy - keep.cy) < yard), M, { centre: [keep.cx, keep.cy], least: Math.hypot(keep.w, keep.h) / 2 + 10, hold: true, passes: 4, reach: 18, gateToward: [first.x, first.y], ditch: false, grade: wallG * (WALL_RULE.citadel ?? 0.4) });
        const blocks = wallBlocks(trial, M), down = buildings.filter((b) => !b.estateHouse && !WALL_SPARES.has(b.type) && blocks.rect(b.cx, b.cy, b.w, b.h, b.rot)).length;
        if (down < fewest) { fewest = down; wall = trial; }
      }
      wall.citadel = true;
      clearFor(wall, M);
    }
  } else if (defence === 'gates') {
    // No wall: a ditch, and bars across the roads where the tolls are taken.
    const line = wallRound(denser(village ? 0 : 0.32), WALLS.timber || M, { passes: 0, ditch: false });
    if (line.gates.length) wall = { bars: true, pts: line.pts, cx: line.cx, cy: line.cy, gates: line.gates, towers: [], water: [], spurs: [], runs: [], material: (WALLS.timber || M).key, tower: 'platform', gate: 'timber', T: 1.4 };
  }

  // ---- Where strangers sleep (data/strangers.json), now that the gates are known.
  const lodging = style.lodging || 'inns';
  const ringPts = wall && !wall.citadel ? wall.pts : null;
  const within = (x, y) => {
    if (!ringPts) return true;
    let c = false;
    for (let a = 0, b = ringPts.length - 1; a < ringPts.length; b = a++) { const [xa, ya] = ringPts[a], [xb, yb] = ringPts[b]; if ((ya > y) !== (yb > y) && x < ((xb - xa) * (y - ya)) / (yb - ya) + xa) c = !c; }
    return c;
  };
  const homely = (b) => ROLE.dwelling.has(b.type) && !b.estateHouse;
  const makeInn = (b, est) => { b.type = 'inn'; b.est = est; delete b.shop; rename(b); };
  const makeHome = (b) => { b.type = 'house'; delete b.est; delete b.shop; rename(b); };
  let foreignQuarter = -1;
  if (lodging === 'outside' && ringPts && wall.gates.length) {
    // No stranger sleeps inside: every inn within the line becomes a house, and the
    // lodging stands outside a gate, in a house already there or one built for it.
    const nearGate = (b) => Math.min(...wall.gates.map((g) => Math.hypot(g.x - b.cx, g.y - b.cy)));
    const inns = buildings.filter((b) => b.type === 'inn');
    const spots = buildings.filter((b) => homely(b) && !within(b.cx, b.cy) && nearGate(b) < 90 && b.w * b.h > 30).sort((a, b) => nearGate(a) - nearGate(b));
    let placed = inns.filter((b) => !within(b.cx, b.cy)).length;
    for (const inn of inns) {
      if (!within(inn.cx, inn.cy)) continue;
      const spot = spots.shift();
      if (spot) { makeInn(spot, placed ? inn.est : 'strangers'); placed++; }
      makeHome(inn);
    }
    for (const g of wall.gates) {
      if (placed) break;
      // (A house put up outside the gate, beside the road.)
      let nx = -g.ty, ny = g.tx;
      if (nx * (g.x - wall.cx) + ny * (g.y - wall.cy) < 0) { nx = -nx; ny = -ny; }
      // (Beyond the ditch, where the wall has one; and further off where the wall turns
      // towards it.)
      const outBy = Math.max(22, wallReach(wall) + 8.5), ditchOf = wallBlocks(wall, M);
      for (const [more, side] of [[0, 1], [0, -1], [7, 1], [7, -1], [15, 1], [15, -1], [26, 1], [26, -1]]) {
        const x = g.x + nx * (outBy + more) + g.tx * side * (g.w / 2 + 9), y = g.y + ny * (outBy + more) + g.ty * side * (g.w / 2 + 9);
        if (placed || within(x, y) || inWater(x, y, 8) || !rectFree(x, y, 14, 9, g.ta, 0.5) || ditchOf.rect(x, y, 14, 9, g.ta)) continue;
        markRect(x, y, 14, 9, g.ta);
        const b = addBuilding({ cx: x, cy: y, w: 14, h: 9, rot: g.ta, shape: 'rect' }, 'inn', 'residential', { district: districtOf(x, y) });
        b.est = 'strangers'; rename(b); placed++;
      }
    }
  } else if (lodging === 'quarter') {
    // Foreigners keep to one quarter: the one already known for them, or else the
    // quarter furthest from the middle of the town. The inns are all there.
    foreignQuarter = districts.findIndex((d) => d.trait && d.trait.key === 'Foreign');
    if (foreignQuarter < 0 && districts.length > 1) {
      foreignQuarter = districts.reduce((m, d, k) => (Math.hypot(d.x - first.x, d.y - first.y) > Math.hypot(districts[m].x - first.x, districts[m].y - first.y) ? k : m), 0);
      const FT = TABLES.fsg.district_trait.find((r) => r.key === 'Foreign'), d = districts[foreignQuarter];
      if (FT) { d.trait = FT; d.name = nameThing(rng, ck, 'district', { trades: rng.pick(FT.trades), place: rng.pick(FT.places), town: s.name, label: C.labels.quarter || 'Quarter', taken }); }
    }
    if (foreignQuarter >= 0) {
      districts[foreignQuarter].foreign = true;
      const q = districts[foreignQuarter], spots = buildings.filter((b) => homely(b) && b.district === foreignQuarter && b.w * b.h > 30).sort((a, b) => Math.hypot(a.cx - q.x, a.cy - q.y) - Math.hypot(b.cx - q.x, b.cy - q.y));
      // (A great house the wall was built round, standing hard against it, is not made a
      // dwelling: the wall spared it for what it was, and it stays what it was.)
      const band = wall && !wall.bars ? wallBlocks(wall, M) : null, byWall = (x) => !!band && band.rect(x.cx, x.cy, x.w, x.h, x.rot);
      for (const b of buildings.filter((x) => ((x.type === 'inn' && x.district !== foreignQuarter) || (x.est === 'factory' && x.district !== foreignQuarter)) && !byWall(x))) {
        const spot = spots.shift();
        if (!spot) break;
        if (b.type === 'inn') makeInn(spot, b.est); else { spot.type = b.type; spot.est = b.est; rename(spot); }
        makeHome(b);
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

  // ---- The waterfront, finished. A boat or a jetty that a bridge has since been built
  // over is gone; a harbour or a wharf of any size has a boatyard, its slip at the
  // water's edge with a hull on it.
  {
    const bridged = (o) => {
      for (const u of [-0.4, 0, 0.4]) {
        const x = o.x + Math.cos(o.a) * o.len * u, y = o.y + Math.sin(o.a) * o.len * u;
        for (const id of nearSegs(x, y, 14)) { const sg = segs[id]; if (sg.kind !== 'lane' && toSeg(sg, x, y).d < sg.w / 2 + o.w / 2 + 1.5) return true; }
      }
      return false;
    };
    for (let k = boats.length - 1; k >= 0; k--) if (!boats[k].beached && bridged(boats[k])) boats.splice(k, 1);
    for (let k = piers.length - 1; k >= 0; k--) if (bridged(piers[k])) piers.splice(k, 1);
    if (harbour && pop >= 1000 && (harbour.kind === 'harbour' || (harbour.kind === 'wharf' && harbour.riverW >= BARGE_RIVER && pop >= 1500))) {
      // The building of the docks that stands nearest the water becomes the yard.
      const toWater = (b) => { const q = river ? riverAt(b.cx, b.cy).d : 1e9; return Math.min(q, seaAt(b.cx, b.cy)); };
      const yards = buildings.filter((b) => (b.type === 'warehouse' || b.type === 'house') && b.w * b.h >= 45 && byDock(b.cx, b.cy) && toWater(b) < 45).sort((a, b) => toWater(a) - toWater(b));
      for (const yd of yards.slice(0, big ? 2 : 1)) {
        yd.type = 'boatyard'; delete yd.label; delete yd.shop;
        yd.name = `${yd.owner.split(' ').pop()}'s ${harbour.water === 'sea' ? 'Shipyard' : 'Boatyard'}`;
        // Its slip: from the yard straight down to the water.
        let wx = 0, wy = 0, found = false;
        for (let r = 4; r < 60 && !found; r += 2) for (let k = 0; k < 16; k++) { const a = k * 0.3927; wx = yd.cx + Math.cos(a) * r; wy = yd.cy + Math.sin(a) * r; if (inWater(wx, wy, 0)) { found = true; break; } }
        if (!found) continue;
        const L = Math.hypot(wx - yd.cx, wy - yd.cy), ux = (wx - yd.cx) / L, uy = (wy - yd.cy) / L, kind = harbour.water === 'sea' && pop >= 2500 ? 'ship' : harbour.water === 'river' ? 'barge' : 'boat';
        const up = HULL[kind][0] / 2 + 1, sx = wx - ux * up, sy = wy - uy * up;
        if (L > up + 3 && rectFree(sx, sy, HULL[kind][0], HULL[kind][1], Math.atan2(uy, ux), 0.2, 0)) {
          const bt = addBoat(sx, sy, Math.atan2(-uy, -ux), kind, true);
          if (bt) { bt.slip = true; markRect(bt.x, bt.y, bt.len + 1, bt.w + 1, bt.a, 3); }
        }
      }
    }
    if (harbour) { harbour.piers = piers.length; harbour.boats = boats.length; }
  }

  // ---- What the wall keeps clear (places/walls.js), for everything laid out after it.
  const wallIn = wall && !wall.bars ? wallBlocks(wall, M) : null;
  // (The wall was raised after the closes were laid out: one that it runs across is gone,
  // taken for the wall and the clear ground along it.)
  if (wallIn) fields.splice(0, fields.length, ...fields.filter((f) => !wallIn.rect(f.cx, f.cy, f.w, f.h, f.rot)));

  // ---- The ground the place keeps for its dead (gen/burial.js, places/graves.js). It is
  // laid out late, when the wall and the houses are known, and with dice of its own,
  // so that nothing else in the town is moved by its being there: it lies outside the
  // wall and clear of it, on ground nobody has built on and nobody ploughs. It may take
  // ground that has nothing on it but one of the place's own closes (those closes are
  // then gone: the dead were there first); the fields of the country round it, which every
  // level of the map shares, it leaves alone.
  // (A wide piece of ground is looked over a little more coarsely than a house lot: every
  // 2.4 m for what stands on it, and every other one of those for water, which lies in
  // bodies far wider than that.)
  const groundFree = (cx, cy, w, h, rot, pad, closesToo) => {
    const c = Math.cos(rot), sn = Math.sin(rot);
    // (Its corners and the middles of its sides first: no part of it may be in the water.)
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, -1], [1, 0], [0, 1], [-1, 0], [0, 0]]) if (inWater(cx + (u * (w / 2 + pad)) * c - (v * (h / 2 + pad)) * sn, cy + (u * (w / 2 + pad)) * sn + (v * (h / 2 + pad)) * c, 1)) return false;
    let row = 0;
    for (let v = -h / 2 - pad; v <= h / 2 + pad; v += 2.4, row++) {
      let col = 0;
      for (let u = -w / 2 - pad; u <= w / 2 + pad; u += 2.4, col++) {
        const x = cx + u * c - v * sn, y = cy + u * sn + v * c, k = gi(x, y);
        if (k < 0 || (grid[k] !== 0 && !(closesToo && grid[k] === 6))) return false;
        if (row % 2 === 0 && col % 2 === 0 && inWater(x, y, 1)) return false;
      }
    }
    return true;
  };
  const barred = (cx, cy, w, h, rot) => {
    if (wallIn && wallIn.rect(cx, cy, w + 8, h + 8, rot)) return true;
    const c = Math.cos(rot), sn = Math.sin(rot);
    if (ringPts) for (const [u, v] of [[0, 0], [-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]]) if (within(cx + u * c - v * sn, cy + u * sn + v * c)) return true;
    return !!ruins && Math.hypot(cx - ruins.x, cy - ruins.y) < Math.hypot(w, h) / 2 + 45;
  };
  const graves = s.rite ? layGraves({
    s, R, B, buildings, exitRoads, elevM, inWater, barred,
    free: (cx, cy, w, h, rot, pad) => groundFree(cx, cy, w, h, rot, pad, false), loose: (cx, cy, w, h, rot, pad) => groundFree(cx, cy, w, h, rot, pad, true),
    mark: (cx, cy, w, h, rot) => markRect(cx, cy, w, h, rot, 3),
  }) : null;
  if (graves && graves.marks) {
    // The closes and trees that stood where the ground now is are gone.
    const gc = Math.cos(graves.rot), gs = Math.sin(graves.rot);
    const inside = (x, y, pad) => Math.abs((x - graves.cx) * gc + (y - graves.cy) * gs) < graves.w / 2 + pad && Math.abs(-(x - graves.cx) * gs + (y - graves.cy) * gc) < graves.h / 2 + pad;
    const G0 = { x: graves.cx, y: graves.cy, w: graves.w + 2, h: graves.h + 2, rot: graves.rot };
    const left = fields.filter((f) => !fieldsOverlap({ x: f.cx, y: f.cy, w: f.w, h: f.h, rot: f.rot }, G0, 0));
    fields.splice(0, fields.length, ...left);
    const standing = trees.filter(([x, y, r]) => !inside(x, y, r));
    trees.splice(0, trees.length, ...standing);
    // The trees of a grove of the dead stand among the town's own trees.
    for (const m of graves.marks) if (m[0] === 'tree') trees.push([m[1], m[2], Math.round((2.4 + ((Math.abs(m[1] * 3 + m[2] * 7)) % 1.6)) * 10) / 10, ['tundra', 'mountain', 'snow'].includes(s.biome) ? 'pine' : 'leaf', 'grave']);
    // The one building of it, where its rite has one (a bone house, a bearers' lodge, a
    // chapel over catacombs): added after all the town's houses, so each of those keeps its number.
    if (graves.house) {
      const g = graves.house, rite = riteOf(graves.rite), id = buildings.length;
      const bd = { id, cx: g.cx, cy: g.cy, w: g.w, h: g.h, rot: g.rot, x: g.cx - g.w / 2, y: g.cy - g.h / 2, ward: 'village', type: 'deadhouse', district: 0, seed: `${s.seed}:b${id}`, culture: ck, shape: g.shape };
      bd.owner = personName(makeRng(`${s.seed}:gravekeeper`), ck);
      bd.name = rite.house.label; bd.label = rite.house.label;
      bd.form = { label: rite.house.label, rooms: rite.house.rooms, keeper: rite.house.keeper, note: rite.house.note, entered: rite.house.entered };
      buildings.push(bd);
      g.id = id;
    }
  }

  // ---- Barns and stables (data/buildings.json, "beside"). A barn stands in a farm's
  // yard, a stable beside an inn, a manor, a keep. Each kind of outbuilding says which
  // buildings it goes with and how often, by what the place makes and how its people
  // live, and how far from its house it may stand ("yard"); one is built only where
  // there is free ground for it, so the crowded middle of a town has fewer. They are
  // raised after everything else (the burial ground too, which keeps the place it had),
  // with dice of their own, and are the last buildings of the place, so that every other
  // building keeps its number, its name and its people. A stable may have a paddock: the close it stands
  // by, or a small one fenced beside it.
  {
    const orng = makeRng(`${s.seed}:yards`), known = style.traits || {}, first0 = buildings.length;
    const OUT = TABLES.buildings.filter((t) => t.beside && allowed(t, known));
    // (Nor is one built on the line of the old wall inside the town, or among old ruins.)
    const oldIn = innerWall ? wallBlocks(innerWall, { ...(WALLS[style.wallOld] || M), clear: 0 }) : null;
    // (Nor inside the bounds of another building: a keep or a great house is not all roof,
    // and the open ground within it is its own court.)
    const boxed = (cx, cy, w, h, rot) => buildings.some((o) => Math.abs(o.cx - cx) < 110 && Math.abs(o.cy - cy) < 110 && fieldsOverlap({ x: cx, y: cy, w, h, rot }, { x: o.cx, y: o.cy, w: o.w, h: o.h, rot: o.rot }, 0));
    const clear = (cx, cy, w, h, rot, pad) => rectFree(cx, cy, w, h, rot, pad) && !(wallIn && wallIn.rect(cx, cy, w + 2, h + 2, rot)) && !(oldIn && oldIn.rect(cx, cy, w, h, rot)) && !(ruins && Math.hypot(cx - ruins.x, cy - ruins.y) < 50) && !boxed(cx, cy, w, h, rot);
    for (let bi = 0; bi < first0; bi++) {
      const b = buildings[bi];
      for (const T of OUT) {
        const rule = T.beside.find((r) => r.of.includes(b.type) && allowed(r, known));
        if (!rule) continue;
        const Y = T.yard;
        let chance = rule.chance;
        for (const [k, v] of Object.entries(rule.likes || {})) chance += v * (known[k] || 0);
        // (Every die is thrown whether or not there is room, so one yard does not change the next.)
        const roll = orng.next(), w0 = orng.range(rule.w[0], rule.w[1]), h0 = orng.range(rule.h[0], rule.h[1]), turn = orng.int(0, 7), gap = orng.range(Y.gap[0], Y.gap[1]), pad = orng.next(), pw = orng.next(), ph = orng.next(), keeper = personName(orng, b.culture || ck);
        if (roll >= Math.min(Y.most, chance)) continue;
        // Round the house, nearest first: against each of its four sides, lying along it
        // or end on, in the middle of the side or toward a corner; then a little
        // smaller; then farther off, across the yard or the lane.
        let spot = null;
        search: for (const far of Y.reach) for (const size of [1, Y.shrink]) for (const slide of [0, 1, -1]) for (let k = 0; k < 8; k++) {
          const side = (turn + k) % 4, along = (turn + k) % 8 < 4, a = b.rot + side * Math.PI / 2, rot = a + (along ? Math.PI / 2 : 0), w = w0 * size, h = h0 * size;
          const face = side % 2 ? b.w : b.h, reach = (side % 2 ? b.h : b.w) / 2 + (along ? h : w) / 2 + gap + far, t = slide * face * 0.5;
          const cx = b.cx + Math.cos(a) * reach - Math.sin(a) * t, cy = b.cy + Math.sin(a) * reach + Math.cos(a) * t;
          if (clear(cx, cy, w, h, rot, Y.pad)) { spot = { cx, cy, rot, w, h }; break search; }
        }
        if (!spot) continue;
        const { w, h } = spot;
        markRect(spot.cx, spot.cy, w + 1, h + 1, spot.rot, 2);
        const id = buildings.length, bc = b.culture || ck, called = (T.called || []).find((c) => allowed(c, known)), label = called ? called.label : CULTURES[bc].labels[T.key] || T.label;
        const bd = { id, cx: Math.round(spot.cx * 10) / 10, cy: Math.round(spot.cy * 10) / 10, w: Math.round(w * 10) / 10, h: Math.round(h * 10) / 10, rot: spot.rot, ward: b.ward, type: T.key, district: b.district, seed: `${s.seed}:b${id}`, culture: bc, shape: 'rect', owner: keeper, beside: b.id };
        bd.x = bd.cx - bd.w / 2; bd.y = bd.cy - bd.h / 2;
        bd.name = rule.name.replace('{label}', label).replace('{owner}', b.owner).replace('{parent}', b.name);
        if (label !== T.label) bd.label = label;
        if (b.pack) bd.pack = b.pack;
        buildings.push(bd);
        // Its paddock: the place's own close, if it stands by one; or else a small one
        // fenced beside it, where there is room.
        const PD = T.paddock;
        if (PD && pad < PD.chance) {
          const beast = ((PD.beasts || []).find((c) => allowed(c, known)) || PD).beast;
          let close = null, cd = PD.within;
          for (const f of fields) {
            if (f.yard != null || f.c >= 4) continue;
            const d = Math.hypot(f.cx - bd.cx, f.cy - bd.cy) - Math.hypot(f.w, f.h) / 2 - Math.hypot(w, h) / 2;
            if (d < cd) { cd = d; close = f; }
          }
          if (close) { close.u = PD.use; close.t = beast; close.yard = id; }
          else {
            const qw = PD.w[0] + (PD.w[1] - PD.w[0]) * pw, qh = PD.h[0] + (PD.h[1] - PD.h[0]) * ph;
            fence: for (const size of [1, PD.shrink]) for (const slide of [0, 1, -1]) for (let k = 0; k < 4; k++) {
              const j = (turn + k) % 4, a = spot.rot + j * Math.PI / 2, pw2 = qw * size, ph2 = qh * size;
              const reach = (j % 2 ? h : w) / 2 + (j % 2 ? ph2 : pw2) / 2 + PD.gap, t = slide * (j % 2 ? w : h) * 0.5;
              const cx = bd.cx + Math.cos(a) * reach - Math.sin(a) * t, cy = bd.cy + Math.sin(a) * reach + Math.cos(a) * t;
              if (!clear(cx, cy, pw2, ph2, spot.rot, 0.6)) continue;
              markRect(cx, cy, pw2, ph2, spot.rot, 6);
              fields.push({ cx, cy, w: pw2, h: ph2, rot: spot.rot, c: 1, plot: 'rect', u: PD.use, t: beast, yard: id });
              break fence;
            }
          }
        }
      }
    }
    // (No tree stands in a barn.)
    if (buildings.length > first0) {
      const added = buildings.slice(first0), standing = trees.filter(([x, y, r]) => !added.some((b) => Math.hypot(x - b.cx, y - b.cy) < Math.hypot(b.w, b.h) / 2 + r * 0.5));
      trees.splice(0, trees.length, ...standing);
    }
  }

  // ---- What the place's own closes are used for, and the trees of its orchards
  // (data/fields.json "uses"; data/produce.json "plot"). A place that grows apples has
  // orchards, one that makes wine vineyards, one that keeps beasts paddocks, each taking
  // its share of the closes: orchards nearest the houses, vines on the slope, paddocks
  // on the lower and further ground. Nothing is thrown for it: which close is which
  // follows from where each lies. The trees of an orchard are real trees, in rows, among
  // the town's own; so are those of the orchards in the country round it.
  {
    const USES = FIELDS.uses, mine = fields.filter((f) => f.c < 4), want = {};
    for (const k of s.produce || []) { const q = PRODUCE[k] && PRODUCE[k].plot; if (q) { const w = (want[q.use] = want[q.use] || { share: 0, t: q.tree || q.beast || null, sp: q.species || null }); w.share += q.share; } }
    const all = Object.values(want).reduce((a, w) => a + w.share, 0), scale = all > USES.most ? USES.most / all : 1;
    const land = mine.reduce((a, f) => a + f.w * f.h, 0), far = Math.max(1, ...mine.map((f) => Math.hypot(f.cx - first.x, f.cy - first.y)));
    // (A number from 0 to 1 that belongs to the close: from where it lies.)
    const lot = (f, salt) => { let h = (Math.imul(Math.round(f.cx * 5) | 0, 73856093) ^ Math.imul(Math.round(f.cy * 5) | 0, 19349663) ^ Math.imul(salt, 83492791)) >>> 0; h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0; h ^= h >>> 13; return (h >>> 8) / 16777216; };
    USE_KEYS.forEach((use, ui) => {
      const w = want[use], U = USES[use];
      if (!w || !mine.length) return;
      let left = land * w.share * scale;
      const ranked = mine.filter((f) => !f.u).map((f) => [f, U.near * (1 - Math.hypot(f.cx - first.x, f.cy - first.y) / far) + U.steep * Math.min(1, slopeAt(f.cx, f.cy) / 0.08) + U.water * (onFloodplain(f.cx, f.cy) ? 1 : 0) + U.luck * lot(f, ui + 1)]).sort((a, b) => b[1] - a[1]);
      for (const [f] of ranked) {
        const a = f.w * f.h;
        if (left <= 0) break;
        if (a > left && lot(f, 9 + ui) > left / a) break; // (the last one, by its chance)
        f.u = use; if (w.t) f.t = w.t; if (w.sp) f.sp = w.sp;
        left -= a;
      }
    });
    // (The uses that are drawn as trees: each tree of them is planted here.)
    let planted = 0;
    for (const f of [...mine, ...outerFields]) {
      const O = f.u && USES[f.u];
      if (!O || O.drawn !== 'trees' || planted > 4000) continue;
      const outline = f.pts || (f.plot && f.plot !== 'rect' ? plotOutline(f) : fieldCorners({ x: f.cx, y: f.cy, w: f.w, h: f.h, rot: f.rot }));
      for (const [x, y] of plotRows(outline, f.rot, O.apart, O.apart * 0.45)) {
        if (Math.abs(x) > B * 0.98 || Math.abs(y) > B * 0.98 || (wallIn && wallIn.disc(x, y, 2))) continue;
        const r = O.crown[0] + (O.crown[1] - O.crown[0]) * lot({ cx: x, cy: y }, 3);
        trees.push([Math.round(x * 10) / 10, Math.round(y * 10) / 10, Math.round(r * 10) / 10, f.t || O.tree, { orchard: `${f.cx},${f.cy}`, at: [f.cx, f.cy], species: f.sp || null }]);
        planted++;
      }
    }
  }

  // What draws on each building (those added after the houses too), and what has gathered where.
  for (const b of buildings) if (!b.pulls) pulls.mark(b);
  const gathered = pulls.gathered(buildings, (k) => (TYPES[k] ? TYPES[k].label : k));
  // What each tree is: by the land, but for orchards and a town's few exotics (places/trees.js).
  const treeNames = nameTrees(s, trees, R, (x, y) => inWater(x, y, 12));

  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const b of buildings) { x0 = Math.min(x0, b.cx); y0 = Math.min(y0, b.cy); x1 = Math.max(x1, b.cx); y1 = Math.max(y1, b.cy); }
  if (!buildings.length) { x0 = y0 = -R; x1 = y1 = R; }
  if (ruins) { x0 = Math.min(x0, ruins.x - 30); y0 = Math.min(y0, ruins.y - 30); x1 = Math.max(x1, ruins.x + 30); y1 = Math.max(y1, ruins.y + 30); }
  if (graves && graves.marks) { const d = Math.hypot(graves.w, graves.h) / 2; x0 = Math.min(x0, graves.cx - d); y0 = Math.min(y0, graves.cy - d); x1 = Math.max(x1, graves.cx + d); y1 = Math.max(y1, graves.cy + d); }
  const m = Math.max(40, R * 0.3);

  // (A building put to another use since the census is no longer the kind it was counted as.)
  for (const b of buildings) if (b.est && (!EST[b.est] || EST[b.est].type !== b.type)) delete b.est;
  // ---- Who lives where (data/households.json, "census"). Every kept building holds its
  // keeper's household; the rest of the people live in the houses, one household to a
  // house and then more, the middle of the town first, as far as floors and custom allow.
  // Whoever is left lives beyond the plan. So the houses drawn, the households in them
  // and the people of the place add up.
  const housing = (() => {
    const K = TABLES.households.census, P = K.household, garrison = (t) => (TYPES[t].garrison ? (TYPES[t].garrison[0] + TYPES[t].garrison[1]) / 2 : 0);
    const homes = buildings.filter((b) => ROLE.dwelling.has(b.type)), kept = buildings.filter((b) => !ROLE.dwelling.has(b.type) && !K.empty.includes(b.type));
    for (const b of buildings) delete b.households;
    for (const b of homes) b.households = 1;
    const soldiers = Math.round(buildings.reduce((a, b) => a + garrison(b.type), 0));
    let left = (s.pop || pop) - kept.length * P - soldiers - homes.length * P; // (its true number: a guard post of ten is not thirty)
    const most = K.share[s.kind] || K.share[s.tier] || 2;
    if (left > 0 && homes.length) {
      // How many more households each house could take: by its floors, and by custom.
      const room = homes.map((b) => Math.max(0, Math.min(most, Math.floor((b.w * b.h * TYPES[b.type].floors[1]) / (K.room * P))) - 1));
      const weight = homes.map((b, k) => room[k] * (0.35 + density(b.cx, b.cy)));
      const want = Math.ceil(left / P), total = weight.reduce((a, b) => a + b, 0), all = room.reduce((a, b) => a + b, 0);
      if (all <= want) homes.forEach((b, k) => { b.households += room[k]; });
      else {
        // Shares by weight, the largest remainders making up the count.
        const exact = weight.map((w) => (want * w) / total), give = exact.map((x, k) => Math.min(room[k], Math.floor(x)));
        let short = want - give.reduce((a, b) => a + b, 0);
        const order = exact.map((x, k) => [x - Math.floor(x), k]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
        for (let pass = 0; short > 0 && pass < 6; pass++) for (const [, k] of order) { if (short <= 0) break; if (give[k] < room[k]) { give[k]++; short--; } }
        homes.forEach((b, k) => { b.households += give[k]; });
      }
      left -= homes.reduce((a, b) => a + (b.households - 1), 0) * P;
    }
    const households = homes.reduce((a, b) => a + b.households, 0) + kept.length;
    return { houses: homes.length, kept: kept.length, households, soldiers, beyond: Math.max(0, Math.round(left / 10) * 10), most: Math.max(1, ...homes.map((b) => b.households)), shared: homes.filter((b) => b.households > 1).length };
  })();

  return {
    settlement: s, profile, R, B, angle: 0, treeNames, gathered, sorting: Math.round(pulls.sort * 100) / 100, pullAt: pulls.at, valueAt: (x, y) => pulls.valueOf(pulls.at(x, y)), builtAt: density, folkAt: pulls.folk, lean: { sort: pulls.sort, cats: pulls.cats }, graves, housing, anchors, plazas, streets, exitRoads, buildings, fields, wall, innerWall, walled: !!(wall && !wall.bars && !wall.citadel), defence: wall ? defence : 'open', foreignQuarter, elevM, qanats, aqueducts, trees, underworld, outerFields,
    water, river, inWater, inSea, inRiver, piers, quays, boats, ferries, harbour, crossKind, sea: seaD ? { d: seaD, n: RN, half: RB, step: RG } : null, districts, god, ruins,
    bounds: { x0: x0 - m, y0: y0 - m, x1: x1 + m, y1: y1 + m },
  };
}
