// What a town or village map takes from the land around it. Everything here is read off
// the detail of the place's hex, so every level shows the same rivers, shore, roads,
// fields and slopes. The app and the tests both build towns through these functions.
import { countryAt } from '../gen/population.js';
import { makeRng } from '../gen/rng.js';
import { placeName, personName } from '../gen/names.js';
import { produceFor } from '../gen/land.js';
import { hexPlacePop, hexPlaceKind, townSize } from './size.js';
import { HEX, hexAt } from '../gen/hexgrid.js';
import { districtsOf } from './districts.js';
import { groundAt } from '../gen/landread.js';
import { CULTURES, peoplesAt } from '../gen/culture.js';

const MI_U = 12 / (HEX * Math.sqrt(3)); // miles per map unit
import { styleOf } from '../gen/styles.js';
import { defaultFaith } from '../gen/faith.js';
import { nameThing } from '../gen/naming.js';
import { burialFor } from '../gen/burial.js';
// How a place builds, what it believes and what is known of its land (gen/styles.js).
const styleFor = (world, s) => styleOf(world, s, CULTURES, (ck) => defaultFaith(ck, CULTURES));

const M = 1609.34; // metres in a mile
const RELIEF_M = 2400; // metres for one unit of world height

// The rivers near a spot in a hex (x, y in the hex's miles), as lines in metres from
// that spot, each with its half width. These are the continent's own river lines.
export function localRivers(hm, x, y, radM = 2400) {
  const out = [];
  for (const r of hm.rivers) {
    let run = [];
    const flush = () => { if (run.length > 1) out.push({ pts: run, hw: (r.w * M) / 2 }); run = []; };
    const P = r.pts.map(([u, v]) => [(u - x) * M, (v - y) * M]);
    const near = P.map(([px, py]) => Math.abs(px) < radM && Math.abs(py) < radM);
    for (let k = 0; k < P.length; k++) {
      if (near[k] || near[k - 1] || near[k + 1]) run.push([Math.round(P[k][0] * 10) / 10, Math.round(P[k][1] * 10) / 10]);
      else flush();
    }
    flush();
  }
  return out;
}

// The sea or lake around a place: how wet the land is (over 0.5 is water) on a grid of
// 25 m squares covering the place's own map, or null when no water is near. This is the
// continent's own waterline.
export function wetFor(hm, x, y, s) {
  const half = townSize(s).R * 3.2 + 150, step = 25, n = Math.ceil((2 * half) / step) + 1, data = new Float32Array(n * n);
  let any = false;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const w = hm.wetness(x + (-half + i * step) / M, y + (-half + j * step) / M);
    data[j * n + i] = w;
    if (w > 0.4) any = true;
  }
  return any ? { n, half, step, data } : null;
}

// The hex's roads and tracks near a spot, as lines in metres from that spot. Long
// stretches are cut into pieces of 150 m or less so none is missed.
export function localRoads(hm, x, y, radM = 2400) {
  const out = [];
  const add = (pts, kind) => {
    const P = [];
    for (let k = 0; k < pts.length; k++) {
      const p = [(pts[k][0] - x) * M, (pts[k][1] - y) * M];
      if (k) {
        const a = P[P.length - 1], n = Math.ceil(Math.hypot(p[0] - a[0], p[1] - a[1]) / 150);
        for (let q = 1; q < n; q++) P.push([a[0] + ((p[0] - a[0]) * q) / n, a[1] + ((p[1] - a[1]) * q) / n]);
      }
      P.push(p);
    }
    let run = [];
    const flush = () => { if (run.length > 1) out.push({ pts: run, kind }); run = []; };
    const near = P.map(([px, py]) => Math.abs(px) < radM && Math.abs(py) < radM);
    for (let k = 0; k < P.length; k++) {
      if (near[k] || near[k - 1] || near[k + 1]) run.push([Math.round(P[k][0] * 10) / 10, Math.round(P[k][1] * 10) / 10]);
      else flush();
    }
    flush();
  };
  for (const r of hm.roads) add(r.pts, r.kind);
  for (const t of hm.tracks) add(t, 'cart track');
  return out;
}

// Where roads and lanes cross rivers near a spot, in metres from it, and how each is
// crossed (bridge, ford, ferry, or the ruin of a bridge): the world's own crossings for
// its roads, the district's for its lanes. A town map draws what the country map shows.
export function localCrossings(world, hm, x, y, radM = 2400) {
  const out = [], hx = hm;
  for (const c of world.crossings || []) {
    const cx = ((c.x - hx.x) * MI - x) * M, cy = ((c.y - hx.y) * MI - y) * M;
    if (Math.abs(cx) < radM && Math.abs(cy) < radM) out.push({ x: Math.round(cx), y: Math.round(cy), kind: c.kind, w: c.w });
  }
  for (const f of hm.fords || []) {
    const cx = (f.x - x) * M, cy = (f.y - y) * M;
    if (Math.abs(cx) < radM && Math.abs(cy) < radM) out.push({ x: Math.round(cx), y: Math.round(cy), kind: f.kind, w: f.w });
  }
  return out;
}

// The district's fields near a spot, in metres from that spot: each the box it was cut from
// and, where it is not a rectangle, its true outline (pts); with the strips it is ploughed
// in (n, and d for which way) and its field system (k: data/fields.json).
export function localFields(hm, x, y, radM = 2400) {
  const out = [];
  for (const f of hm.fields || []) {
    const cx = (f.x - x) * M, cy = (f.y - y) * M;
    if (Math.abs(cx) > radM || Math.abs(cy) > radM) continue;
    const g = { cx, cy, w: f.w * M, h: f.h * M, rot: f.rot, c: f.c };
    if (f.poly) g.pts = f.poly.map(([px, py]) => [Math.round((px - x) * M * 10) / 10, Math.round((py - y) * M * 10) / 10]);
    if (f.n) { g.n = f.n; if (f.d) g.d = f.d; }
    if (f.k != null) g.k = f.k;
    if (f.u) { g.u = f.u; if (f.t) g.t = f.t; if (f.sp) g.sp = f.sp; } // (an orchard, a vineyard or a paddock, and its kind of tree or beast)
    out.push(g);
  }
  return out;
}

// The fields around a place, including those of the next district where the place stands
// near the bound of its own (getHex gives the detail of another district).
const MI = 12 / (HEX * Math.sqrt(3)); // miles per map unit
export function fieldsAround(world, hm, x, y, s, getHex) {
  const radM = townSize(s).R * 3.2 + 320, out = localFields(hm, x, y, radM);
  if (!getHex || hm.inside(x, y, -radM / M)) return out; // well inside its own district
  const DG = districtsOf(world);
  for (const n of DG.list[hm.d].nb) {
    const o = DG.list[n];
    const dx = (o.x - hm.x) * MI, dy = (o.y - hm.y) * MI;
    if (Math.hypot(x - dx, y - dy) > o.R + radM / M) continue;
    out.push(...localFields(getHex(n), x - dx, y - dy, radM));
  }
  return out;
}

// The lie of the land around a place, from its district's map: heights in metres relative to the
// place itself, on a grid 4 km across. Water counts as the water's level.
export function reliefFor(hm, cx, cy) {
  const n = 41, half = 2000, out = new Float32Array(n * n);
  const at = (u, v) => {
    const fx = Math.max(0, Math.min(hm.N - 1.001, (u + hm.RAD) / hm.RES - 0.5)), fy = Math.max(0, Math.min(hm.N - 1.001, (v + hm.RAD) / hm.RES - 0.5));
    const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0, k = y0 * hm.N + x0;
    const e = (j) => hm.level[j];
    return (e(k) * (1 - tx) + e(k + 1) * tx) * (1 - ty) + (e(k + hm.N) * (1 - tx) + e(k + hm.N + 1) * tx) * ty;
  };
  const e0 = at(cx, cy);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = cx + (((x / (n - 1)) * 2 - 1) * half) / M, v = cy + (((y / (n - 1)) * 2 - 1) * half) / M;
    out[y * n + x] = (at(u, v) - e0) * RELIEF_M;
  }
  return { n, half, data: out };
}

// Places inside a district get their names only when someone looks at them.
export function hexPlaceName(world, i, it) {
  if (it.name) return it.name;
  const r = makeRng(it.seed), c = districtsOf(world).list[i].culture;
  // A farm or an estate is named the way its people name such things (gen/naming.js).
  if (it.kind === 'farm' || it.kind === 'estate') return nameThing(r, c, it.kind, { owner: personName(r, c) });
  return placeName(r, c);
}

// A village, hamlet, estate or farm inside a district (number i), as a settlement a town
// map can be built for.
export function hexPlace(world, hm, i, idx, getHex) {
  const it = hm.items.find((x) => x.idx === idx && x.seed);
  if (!it) return null;
  const hx = districtsOf(world).list[i], r = makeRng(`${it.seed}:place`);
  // (Its market is the place its own ground is worked from, read off the land where it stands.)
  const here = countryAt(world, hx.x + it.x / MI_U, hx.y + it.y / MI_U);
  const parentId = hm.main ? hm.main.sid : here && here.served >= 0 ? here.served : hx.servedBy >= 0 ? hx.servedBy : -1;
  const parent = parentId >= 0 ? world.settlements[parentId] : null;
  const produce = produceFor(hx, r);
  const rivers = localRivers(hm, it.x, it.y);
  const size = { tier: 'village', kind: hexPlaceKind(it), pop: hexPlacePop(it) };
  const place = {
    id: `d${i}:${idx}`, synthetic: true, hexItem: it, ...size,
    // (Where it stands on the map, the district it is of, and the hex that lies over it.)
    name: hexPlaceName(world, i, it), district: i, at: [hm.x + it.x / MI_U, hm.y + it.y / MI_U], hex: world.hexes ? hexAt(hm.x + it.x / MI_U, hm.y + it.y / MI_U) : -1,
    wet: wetFor(hm, it.x, it.y, size),
    climate: { t: hx.t, m: hx.m }, // (how warm and wet its district is: what trees grow there)
    // (Its blend of peoples is the land's where it stands, not its hex's.)
    culture: hx.culture || (parent && parent.culture), cultureMix: ((m) => (m.length ? m : hx.cultureMix))(peoplesAt(world, hx.x + it.x / MI_U, hx.y + it.y / MI_U).mix), produce, supply: parent ? parent.supply : [],
    parent: parentId, realm: hx.realm, province: hx.province, biome: hx.biome, pattern: hm.pattern, farming: hm.farming ? hm.farming.main : null,
    river: it.riverDir != null, rivers, outerFields: fieldsAround(world, hm, it.x, it.y, size, getHex), roads: localRoads(hm, it.x, it.y),
    crossings: localCrossings(world, hm, it.x, it.y),
    // The water beside it is the sea where its district has the sea's shore, else a lake or a tarn.
    coastal: it.coastDir != null && !!hx.coastal, lakeside: it.coastDir != null && !hx.coastal,
    relief: reliefFor(hm, it.x, it.y),
    seed: it.seed, villages: [], founded: parent && parent.founded != null ? Math.min(-5, parent.founded + r.int(20, 300)) : -r.int(50, 400),
    exits: it.trackDir != null ? [{ angle: it.trackDir, kind: 'cart track', to: parent ? [parentId] : [], toNames: parent ? [parent.name] : [] }] : [],
  };
  place.style = styleFor(world, place);
  { const rite = burialFor(world, place); place.rite = rite ? rite.key : null; }
  return place;
}

// A town of the world map takes its land from its district: the rivers themselves, the shore
// on the same side, the fields around it, the slopes, and roads leaving the way the
// district's do. The mark of a place of the map in its district's close-up: its own,
// whether it is the district's chief place or a lesser one.
export const placeItem = (hm, s) => hm.items.find((it) => it.kind === 'main' && it.sid === s.id) || null;
export function siteTown(s, hm, world, getHex) {
  const m = placeItem(hm, s);
  if (!m) return s;
  // (A companion has no road of the map's own: its way out is the lane the country gave it.)
  if (m.companion && !(s.exits && s.exits.length) && m.trackDir != null) { const parent = world && s.parent >= 0 ? world.settlements[s.parent] : null; s.exits = [{ angle: m.trackDir, kind: 'cart track', to: parent ? [parent.id] : [], toNames: parent ? [parent.name] : [] }]; }
  s.wet = wetFor(hm, m.x, m.y, s);
  // (How warm and how wet its own ground is: what trees grow there, places/trees.js.)
  if (world && world.terrain && s.at) { const g = groundAt(world, s.at, 'village'); s.climate = { t: g.t, m: g.m }; }
  s.rivers = localRivers(hm, m.x, m.y);
  s.outerFields = world ? fieldsAround(world, hm, m.x, m.y, s, getHex) : localFields(hm, m.x, m.y);
  s.farming = hm.farming ? hm.farming.main : null; // (how the country round it is farmed: places/fields.js)
  s.farmed = hm.farming || null;
  // What it does with its dead (gen/burial.js), and whose tomb a capital has: its realm's founder's.
  if (world) {
    const rite = burialFor(world, s), realm = s.realm >= 0 ? world.realms[s.realm] : null;
    s.rite = rite ? rite.key : null;
    s.founderTomb = realm && realm.capital === s.id && realm.founder ? realm.founder : null;
  }
  s.roads = localRoads(hm, m.x, m.y);
  s.crossings = world ? localCrossings(world, hm, m.x, m.y) : [];
  // Each road leaves town the way the country's road does just outside it.
  if (!s._exitsSited) {
    const dirs = [];
    for (const r of hm.roads) {
      let k0 = -1, bd = 0.6;
      r.pts.forEach(([x, y], k) => { const d = Math.hypot(x - m.x, y - m.y); if (d < bd) { bd = d; k0 = k; } });
      if (k0 < 0) continue;
      for (const step of [-1, 1]) {
        for (let k = k0; k >= 0 && k < r.pts.length; k += step) {
          const [x, y] = r.pts[k];
          if (Math.hypot(x - m.x, y - m.y) >= 0.45) { dirs.push(Math.atan2(y - m.y, x - m.x)); break; }
        }
      }
    }
    const used = new Set();
    for (const e of s.exits || []) {
      let best = -1, bd = 0.9; // only nudge exits by up to about 50 degrees
      dirs.forEach((a, k) => { if (used.has(k)) return; const d = Math.abs(Math.atan2(Math.sin(a - e.angle), Math.cos(a - e.angle))); if (d < bd) { bd = d; best = k; } });
      if (best >= 0) { used.add(best); e.angle = dirs[best]; }
    }
    s._exitsSited = true;
  }
  s.relief = reliefFor(hm, m.x, m.y);
  if (world) s.style = styleFor(world, s);
  return s;
}
