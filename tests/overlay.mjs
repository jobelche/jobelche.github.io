// The hexes are an overlay: the world must come out the same wherever the hex grid is laid.
// Builds a world twice, the second time with the grid moved, and compares the LAND after
// every stage: places (where founded, where they stand, what they are), roads (their ways
// and lines), ruins, empires, and every raster of the land. Nothing that only says which
// hex a thing is in is compared. Then the country close up: the districts (which come
// from the land, places/districts.js) and a sample of their maps, place for place, lane
// for lane and field for field; only the finds of the hex crawl, which are of the hexes,
// are left out. Prints the first stage at which anything differs.
// Run with: node tests/overlay.mjs [seed] [dx dy]
import { setOverlayShift } from '../js/gen/hexgrid.js';
import { generateWorld } from '../js/gen/world.js';
import { districtsOf } from '../js/places/districts.js';
import { districtMap } from '../js/places/country.js';

const seed = process.argv[2] || 'dune', dx = +(process.argv[3] ?? 7.3), dy = +(process.argv[4] ?? 5.1);
const r2 = (v) => (v == null ? null : Math.round(v * 100) / 100);
const sum = (a) => { if (!a) return 0; let h = 2166136261; for (let i = 0; i < a.length; i++) { h ^= a[i] & 0xffff; h = Math.imul(h, 16777619); } return h >>> 0; };
const line = (pts) => (pts && pts.length ? `${pts.length}:${r2(pts[0][0])},${r2(pts[0][1])}>${r2(pts[pts.length - 1][0])},${r2(pts[pts.length - 1][1])}:${r2(pts.reduce((a, p) => a + p[0] * 0.37 + p[1] * 0.61, 0))}` : '-');
function digest(W) {
  const D = W.domains || {}, out = {};
  out.places = (W.settlements || []).map((s) => [s.tier, s.kind || '', s.at ? `${r2(s.at[0])},${r2(s.at[1])}` : '', `${r2(s.x)},${r2(s.y)}`, s.pop, s.name, s.parent, s.culture || '', s.realm ?? '', s.province ?? '', s.biome, +!!s.coastal, +!!s.river, +!!s.lakeside, +!!s.spring, +!!s.cistern, (s.produce || []).join('+'), s.founded ?? '', s.harbour || '', (s.exits || []).length].join('|'));
  out.roads = (W.roads || []).map((r) => [line(r.way || (r.path && r.path.way)), line(r.pts), r.grade || '', +!!r.ancient, +!!r.kept, +!!r.long].join('|'));
  out.ruins = (W.ruins || []).map((r) => [r2(r.x), r2(r.y), r.name, r.kind, r.beside ?? ''].join('|'));
  out.empires = (W.empires || []).map((e) => [e.at ? `${r2(e.at[0])},${r2(e.at[1])}` : '', e.radius, e.name, e.cities.length, e.culture || ''].join('|'));
  out.realms = (W.realms || []).map((r) => [r.name, r.capital, r.culture || '', (r.provinces || []).length].join('|'));
  out.crossings = (W.crossings || []).map((c) => [r2(c.x), r2(c.y), c.kind].join('|'));
  out.rasters = ['realm', 'province', 'sphere', 'know'].map((k) => `${k}:${sum(D[k])}`).concat(D.peoples ? [`peoples:${sum(D.peoples.share)}`] : [], D.country ? [`custom:${sum(D.country.custom)}`, `people:${sum(D.country.people)}`, `served:${sum(D.country.served)}`] : []);
  out.sea = (W.seaRoutes || []).map((r) => line(r.pts || r)).slice(0, 400);
  out.names = [W.name || '', ...Object.entries(W.features || {}).map(([k, v]) => `${k}:${v.map((f) => f.name).join(',')}`)];
  return out;
}
// Everything the finished world says, but for what only tells which hex a thing is in
// (those are readings of the overlay, and move with it), and but for the hexes themselves.
const OVERLAY = new Set(['hex', 'hexes', 'center', 'path', 'coreHex', 'via', 'lane', 'terrain', 'rng', 'landGrid', 'ground', 'ways']);
function whole(world) {
  const out = {};
  const flat = (v) => JSON.stringify(v, (k, x) => (OVERLAY.has(k) ? undefined : typeof x === 'number' ? Math.round(x * 100) / 100 : ArrayBuffer.isView(x) ? `raster:${sum(x)}` : x instanceof Map || x instanceof Set ? [...x] : x));
  for (const key of Object.keys(world)) {
    if (OVERLAY.has(key)) continue;
    const v = world[key];
    out[key] = Array.isArray(v) ? v.map((x) => flat(x)) : [flat(v)];
  }
  return out;
}
// The country close up: every district, and a sample of their maps in full.
function closeUp(world) {
  const L = districtsOf(world).list, out = {};
  out.districts = L.map((D) => [r2(D.x), r2(D.y), r2(D.sx), r2(D.sy), D.R, D.places.join(','), D.ruins.join(','), D.ruralPop, D.pattern, D.servedBy, D.nb.join(','), D.biome, D.culture || '', +D.way].join('|'));
  const busy = L.filter((D) => D.ruralPop > 300), pick = busy.filter((D, k) => k % Math.ceil(busy.length / 12) === 0);
  out.maps = pick.map((D) => {
    const hm = districtMap(world, D.i);
    return JSON.stringify({ d: D.i, items: hm.items.filter((it) => !it.find).map((it) => [it.kind, r2(it.x), r2(it.y), it.pop || 0, it.sid ?? '', it.ruin ?? '', r2(it.trackDir)].join(',')), tracks: hm.tracks.map(line), fords: hm.fords.map((f) => [r2(f.x), r2(f.y), f.kind].join(',')), fields: [hm.fields.length, r2(hm.fields.reduce((a, f) => a + f.x * 0.37 + f.y * 0.61 + f.w + f.h, 0))], fertile: r2(hm.fertileSqMi), farming: hm.farming ? hm.farming.main : '' });
  });
  return out;
}
function build(shiftX, shiftY) {
  setOverlayShift(shiftX, shiftY);
  const stages = [];
  const world = generateWorld(seed, () => {}, (label, W) => stages.push([label, digest(W)]));
  stages.push(['(the finished world)', digest(world)]);
  stages.push(['(everything the finished world says)', whole(world)]);
  stages.push(['(the country close up)', closeUp(world)]);
  return stages;
}
const a = build(0, 0), b = build(dx, dy);
setOverlayShift(0, 0);
let bad = null;
for (let k = 0; k < a.length && !bad; k++) {
  for (const part of Object.keys(a[k][1])) {
    const x = a[k][1][part], y = b[k][1][part];
    if (JSON.stringify(x) === JSON.stringify(y)) continue;
    let at = 0; while (at < Math.min(x.length, y.length) && x[at] === y[at]) at++;
    let here = x[at], there = y[at];
    // (Where two records differ: the first thing in them that does.)
    try {
      const walk = (p, q, path) => { if (JSON.stringify(p) === JSON.stringify(q)) return null; if (p && q && typeof p === 'object' && typeof q === 'object') { for (const key of new Set([...Object.keys(p), ...Object.keys(q)])) { const f = walk(p[key], q[key], `${path}.${key}`); if (f) return f; } } return [path, JSON.stringify(p), JSON.stringify(q)]; };
      const f = walk(JSON.parse(here), JSON.parse(there), '');
      if (f) { here = `${f[0]}: ${f[1]}`; there = `${f[0]}: ${f[2]}`; }
    } catch (e) { /* not records: shown as they are */ }
    bad = { stage: a[k][0], part, counts: [x.length, y.length], first: at, here, there };
    break;
  }
}
if (bad) { console.log(`${seed}: the land differs when the hexes are moved by ${dx}, ${dy}: first at "${bad.stage}", in ${bad.part} (${bad.counts[0]} against ${bad.counts[1]}), item ${bad.first}:\n  ${String(bad.here).slice(0, 300)}\n  ${String(bad.there).slice(0, 300)}`); process.exitCode = 1; }
else console.log(`${seed}: the same land wherever the hexes are laid (moved by ${dx}, ${dy}; ${a.length} stages compared, the last of them ${a[a.length - 1][1].districts.length} districts and ${a[a.length - 1][1].maps.length} of their maps close up)`);
