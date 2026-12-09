// Builds a few worlds and checks that the rules of the setting hold.
// Run with: node tests/run.mjs
import { generateWorld } from '../js/gen/world.js';
import { generateCity } from '../js/places/city.js';
import { generateBuilding } from '../js/places/building.js';
import { backgroundsFor, jobsFor } from '../js/rules/jobs.js';
import { exploreHex } from '../js/gen/hexcrawl.js';
import { generateHexMap } from '../js/places/hexmap.js';
import { siteTown, hexPlace } from '../js/places/townsite.js';
import { fieldsOverlap, fieldCorners, segHitsField } from '../js/places/hexfields.js';

let failures = 0;
const check = (ok, msg) => { if (!ok) { failures++; console.log('  FAIL', msg); } };

// ---- One land for every level: the checks below fail if a town map disagrees with its
// hex about where the water, the roads or the fields are.
const M = 1609.34;
const toLine = (x, y, pts) => {
  let b = Infinity;
  for (let k = 1; k < pts.length; k++) {
    const [ax, ay] = pts[k - 1], [bx, by] = pts[k], dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L2));
    b = Math.min(b, Math.hypot(x - ax - t * dx, y - ay - t * dy));
  }
  return b;
};
const rect = (b) => ({ x: b.cx, y: b.cy, w: b.w, h: b.h, rot: b.rot });
const ON_WATER = new Set(['watermill', 'noria', 'tidemill']); // these stand at the water's edge on purpose
// A town or village map against its hex: (hx0, hy0) is where the place stands in the hex, in miles.
function checkTown(tag, c, hm, hx0, hy0) {
  let wetB = 0, fieldB = 0, wetF = 0, stackF = 0;
  const outer = c.outerFields.map(rect), own = c.fields.map(rect);
  for (const b of c.buildings) {
    const r = rect(b);
    const pts = fieldCorners(r).concat([[b.cx, b.cy]]);
    if (!ON_WATER.has(b.type) && pts.some(([x, y]) => {
      const u = hx0 + x / M, v = hy0 + y / M;
      return c.inSea(x, y, 0) || hm.wetAt(u, v) || hm.rivers.some((rv) => toLine(u, v, rv.pts) < rv.w / 2 - 0.3 / M);
    })) wetB++;
    if (outer.some((f) => Math.abs(f.x - r.x) < 400 && fieldsOverlap(r, f, 2.5)) || own.some((f) => fieldsOverlap(r, f, 2.5))) fieldB++;
  }
  own.forEach((f, k) => {
    if (fieldCorners(f).concat([[f.x, f.y]]).some(([x, y]) => { const u = hx0 + x / M, v = hy0 + y / M; return c.inSea(x, y, 0) || hm.wetAt(u, v) || hm.rivers.some((rv) => toLine(u, v, rv.pts) < rv.w / 2); })) wetF++;
    if (own.some((g, j) => j > k && fieldsOverlap(f, g, 1.5)) || outer.some((g) => Math.abs(g.x - f.x) < 400 && fieldsOverlap(f, g, 1.5))) stackF++;
  });
  check(!wetB, `${tag}: ${wetB} buildings stand in water`);
  check(!fieldB, `${tag}: ${fieldB} buildings stand on fields`);
  check(!wetF, `${tag}: ${wetF} fields lie on water`);
  check(!stackF, `${tag}: ${stackF} fields overlap other fields`);
  const riverInView = hm.rivers.some((rv) => rv.pts.some(([u, v]) => Math.hypot((u - hx0) * M, (v - hy0) * M) < c.B * 0.9));
  check(!riverInView || c.river, `${tag}: the river through it is missing from its map`);
}
// A hex's own fields: no overlaps, none on water, none crossed by a road, track or river.
function checkHexFields(tag, hm) {
  let stack = 0, wet = 0, cut = 0;
  const F = hm.fields;
  for (let a = 0; a < F.length; a++) {
    const f = F[a];
    for (let b = a + 1; b < F.length; b++) if (Math.abs(f.x - F[b].x) < 0.5 && Math.abs(f.y - F[b].y) < 0.5 && fieldsOverlap(f, F[b], 0.002)) stack++;
    if (fieldCorners(f).concat([[f.x, f.y]]).some(([x, y]) => hm.wetAt(x, y))) wet++;
    const lines = hm.roads.map((r) => r.pts).concat(hm.tracks, hm.rivers.map((r) => r.pts));
    if (lines.some((pts) => { for (let k = 1; k < pts.length; k++) if (segHitsField(pts[k - 1][0], pts[k - 1][1], pts[k][0], pts[k][1], f, 0)) return true; return false; })) cut++;
  }
  // Fields and farms are only where the ground is fertile (a little slack at the edges).
  const poor = F.filter((f) => hm.fertAt(f.x, f.y) < 0.3).length;
  const lost = hm.items.filter((it) => it.kind === 'farm' && !it.rough && hm.fertAt(it.x, it.y) < 0.3).length;
  check(!poor, `${tag}: ${poor} fields lie on poor ground`);
  check(!lost, `${tag}: ${lost} farms stand on poor ground`);
  check(hm.items.filter((it) => it.kind === 'farm').length <= 152, `${tag}: too many farms (${hm.items.filter((it) => it.kind === 'farm').length})`);
  check(!stack, `${tag}: ${stack} pairs of fields overlap`);
  check(!wet, `${tag}: ${wet} fields lie on water`);
  check(!cut, `${tag}: ${cut} fields are crossed by a road, track or river`);
}

for (const seed of process.argv.slice(2).length ? process.argv.slice(2) : ['test', 'dune', 'amber-oak-3', 'x']) {
  const t0 = Date.now();
  const w = generateWorld(seed);
  const ms = Date.now() - t0;
  const S = w.settlements;
  for (const pr of w.check.problems) check(false, `${seed}: ${pr}`);
  if (w.check.fixed.length) console.log(`  mended: ${w.check.fixed.join('; ')}`);
  for (const s of S) {
    const hx = w.hexes[s.hex];
    check(!hx.water, `${seed}: ${s.name} sits on water`);
    if (s.tier !== 'village' && s.tier !== 'fort') {
      check(s.river || s.coastal || s.spring || s.lakeside || s.cistern, `${seed}: town ${s.name} has no water source`);
    }
    if (s.tier === 'village' || s.tier === 'fort') check(s.parent >= 0, `${seed}: ${s.name} has no market town`);
    check(hx.know >= 0.15, `${seed}: ${s.name} is in unmapped country`);
    check(Array.isArray(s.supply) && s.supply.length > 0, `${seed}: ${s.name} has no supply`);
  }
  let buildings = 0, jobs = 0, places = 0;
  const hexes = new Map(), getHex = (j) => { if (!hexes.has(j)) hexes.set(j, generateHexMap(w, j)); return hexes.get(j); };
  for (const s of S) {
    // Towns are built the way the app builds them: on the land of their hex.
    const hm = getHex(s.hex);
    check(hm.main && hm.main.sid === s.id, `${seed}: ${s.name} is missing from its hex map`);
    if (!hm.main) continue;
    check(!hm.isWet(hm.main.x, hm.main.y), `${seed}: ${s.name} sits in water on its hex map`);
    // A place the world's roads lead to stands on those roads.
    if (s.exits && s.exits.length && hm.roads.length) check(Math.min(...hm.roads.map((r) => toLine(hm.main.x, hm.main.y, r.pts))) * M < 40, `${seed}: ${s.name} is off its own road`);
    const c = generateCity(siteTown(s, hm, w, getHex));
    checkTown(`${seed}: ${s.name}`, c, hm, hm.main.x, hm.main.y);
    checkHexFields(`${seed}: hex of ${s.name}`, hm);
    // A few of the hex's own villages and farms as well.
    if (s.id % 6 === 0) for (const it of hm.items.filter((x) => x.idx != null && x.seed).slice(0, 3)) {
      const pc = generateCity(hexPlace(w, hm, s.hex, it.idx, getHex));
      check(pc.buildings.length > 0, `${seed}: a ${it.kind} near ${s.name} has no buildings`);
      checkTown(`${seed}: ${it.kind} ${it.idx} near ${s.name}`, pc, hm, it.x, it.y);
      places++;
    }
    check(c.buildings.length > 0, `${seed}: ${s.name} has no buildings`);
    if (s.kind !== 'estate') check(c.buildings.some((b) => b.type === 'tavern' || b.type === 'inn'), `${seed}: ${s.name} has nowhere to drink`);
    for (const b of c.buildings) { generateBuilding(b, c, w); buildings++; }
    if (s.tier !== 'village') for (const bg of backgroundsFor(w, c)) jobs += jobsFor(w, s, bg).length;
  }
  for (const hx of w.hexes) exploreHex(w, hx);
  check(w.roads.every((r) => !r.path || r.path.length < 2 || r.pts), `${seed}: ${w.roads.filter((r) => r.path && r.path.length > 1 && !r.pts).length} roads have no line on the map`);
  // Unsettled country too: a sample of other hexes.
  w.hexes.filter((h) => !h.water && h.settlement < 0).forEach((h, k) => { if (k % 40 === 0) checkHexFields(`${seed}: hex ${h.i}`, generateHexMap(w, h.i)); });
  const land = w.hexes.filter((h) => !h.water);
  const unmapped = land.filter((h) => h.know < 0.15).length / land.length;
  check(unmapped > 0.1, `${seed}: almost nothing is unmapped (${unmapped.toFixed(2)})`);
  console.log(`${seed}: ${ms} ms, ${S.length} places (and ${places} hex villages and farms), ${buildings} buildings, ${jobs} jobs, ${(unmapped * 100).toFixed(0)}% of land unmapped`);
}
console.log(failures ? `${failures} failures` : 'all checks passed');
process.exit(failures ? 1 : 0);
