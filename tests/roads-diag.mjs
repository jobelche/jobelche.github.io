// Measures the road network of a world: how often roads cross rivers (and how often they
// weave back and forth across the same one), how steep and how straight they are, what
// kind of crossing each river gets and how much traffic it carries, and inside a sample
// of hexes how many villages there are and how their tracks run.
// Run with: node tests/roads-diag.mjs [seed] [hexes to sample]
import { generateWorld } from '../js/gen/world.js';
import { districtMap } from '../js/places/country.js';
import { districtsOf } from '../js/places/districts.js';
import { riverLines } from '../js/gen/riverlines.js';
import { makeSampler } from '../js/gen/sample.js';
import { HEX } from '../js/gen/hexgrid.js';

const seed = process.argv[2] || 'test', SAMPLE = +(process.argv[3] || 40);
const MI = 12 / (HEX * Math.sqrt(3));
const t0 = Date.now();
let last = t0, lastLabel = '';
const times = [];
const world = generateWorld(seed, (f, label) => { const now = Date.now(); if (label !== lastLabel) { if (lastLabel) times.push([lastLabel, now - last]); last = now; lastLabel = label; } });
console.log(`world "${seed}" in ${((Date.now() - t0) / 1000).toFixed(1)} s; slowest stages:`, times.sort((a, b) => b[1] - a[1]).slice(0, 4).map(([l, t]) => `${l} ${t} ms`).join('; '));

const T = world.terrain;
const lines = riverLines(T, seed);
// River pieces in a hash of 4-unit buckets.
const B = 4, buckets = new Map();
lines.forEach((r, ri) => { for (let k = 1; k < r.pts.length; k++) { const [ax, ay] = r.pts[k - 1], [bx, by] = r.pts[k]; const key = `${Math.floor((ax + bx) / 2 / B)},${Math.floor((ay + by) / 2 / B)}`; if (!buckets.has(key)) buckets.set(key, []); buckets.get(key).push([ax, ay, bx, by, ri]); } });
const hits = (ax, ay, bx, by) => {
  const out = [];
  for (let gx = Math.floor(Math.min(ax, bx) / B) - 1; gx <= Math.floor(Math.max(ax, bx) / B) + 1; gx++) for (let gy = Math.floor(Math.min(ay, by) / B) - 1; gy <= Math.floor(Math.max(ay, by) / B) + 1; gy++) {
    for (const [cx, cy, dx, dy, ri] of buckets.get(`${gx},${gy}`) || []) {
      const d = (bx - ax) * (dy - cy) - (by - ay) * (dx - cx);
      if (!d) continue;
      const t = ((cx - ax) * (dy - cy) - (cy - ay) * (dx - cx)) / d, u = ((cx - ax) * (by - ay) - (cy - ay) * (bx - ax)) / d;
      if (t >= 0 && t < 1 && u >= 0 && u < 1) out.push({ t, ri, x: ax + (bx - ax) * t, y: ay + (by - ay) * t });
    }
  }
  return out.sort((p, q) => p.t - q.t);
};
// Which river each line belongs to: lines of one river follow end to start.
const riverOf = lines.map((r, i) => i);
const find = (i) => (riverOf[i] === i ? i : (riverOf[i] = find(riverOf[i])));
const starts = new Map();
lines.forEach((r, i) => starts.set(r.pts[0].join(','), i));
lines.forEach((r, i) => { const j = starts.get(r.pts[r.pts.length - 1].join(',')); if (j != null && j !== i) riverOf[find(i)] = find(j); });
const at = makeSampler(T);
const elevM = (x, y) => Math.max(0, at(x, y)(T.elev)) * 2400;
const kindOf = (r) => (r.ancient ? (r.kept ? 'imperial' : 'overgrown') : r.long ? 'long road' : 'track');
const stats = {};
let weave = 0, total = 0;
const spots = [];
const worst = [], weaves = [];
for (const r of world.roads) {
  if (!r.pts) continue;
  const k = kindOf(r), s = (stats[k] = stats[k] || { n: 0, len: 0, chord: 0, cross: 0, weave: 0, steep: 0, grade: [], bends: 0 });
  let len = 0, cross = [], lastTurn = null, bends = 0;
  for (let i = 1; i < r.pts.length; i++) {
    const [ax, ay] = r.pts[i - 1], [bx, by] = r.pts[i], d = Math.hypot(bx - ax, by - ay);
    for (const h of hits(ax, ay, bx, by)) cross.push({ at: len + d * h.t, ri: h.ri, x: h.x, y: h.y });
    if (d > 0.3) { const g = Math.abs(elevM(bx, by) - elevM(ax, ay)) / (d * 929); s.grade.push(g); if (g > 0.08) s.steep += d; }
    const a = Math.atan2(by - ay, bx - ax);
    if (lastTurn != null) { let da = Math.abs(a - lastTurn); if (da > Math.PI) da = 2 * Math.PI - da; bends += da; }
    lastTurn = a;
    len += d;
  }
  // Weaving: crossing the same river again within 8 miles of road.
  let w = 0;
  for (let i = 1; i < cross.length; i++) if (cross[i].at - cross[i - 1].at < 8 / MI && find(cross[i].ri) === find(cross[i - 1].ri)) { w++; weaves.push([k, Math.round(cross[i].x), Math.round(cross[i].y), Math.round(lines[cross[i].ri].w), ((cross[i].at - cross[i - 1].at) * MI).toFixed(1)]); }
  const [x0, y0] = r.pts[0], [x1, y1] = r.pts[r.pts.length - 1];
  s.n++; s.len += len; s.chord += Math.hypot(x1 - x0, y1 - y0); s.cross += cross.length; s.weave += w; s.bends += bends;
  weave += w; total += cross.length;
  for (const c of cross) spots.push(c);
  if (cross.length >= 3) worst.push([cross.length, w, k, (len * MI).toFixed(0)]);
}
console.log('\nRoads by kind (miles; crossings; weaving = crossing the same river again within 8 miles):');
for (const [k, s] of Object.entries(stats)) {
  s.grade.sort((a, b) => a - b);
  console.log(`  ${k.padEnd(10)} n=${String(s.n).padStart(4)} ${String(Math.round(s.len * MI)).padStart(6)} mi  winding ${(s.len / s.chord).toFixed(2)}  turn ${(s.bends * 57.3 / (s.len * MI)).toFixed(1)}°/mi  crossings ${String(s.cross).padStart(4)} (${(s.cross / (s.len * MI) * 100).toFixed(1)} per 100 mi)  weaving ${String(s.weave).padStart(4)}  steeper than 8%: ${(s.steep / s.len * 100).toFixed(1)}%  grade p50 ${(s.grade[s.grade.length >> 1] * 100).toFixed(1)}% p95 ${(s.grade[Math.floor(s.grade.length * 0.95)] * 100).toFixed(1)}%`);
}
// Distinct crossing places (roads sharing a line share the crossing).
const uniq = [];
for (const c of spots) if (!uniq.some((u) => Math.hypot(u.x - c.x, u.y - c.y) < 0.35)) uniq.push(c);
console.log(`  all: ${total} crossings at ${uniq.length} places, ${weave} of them weaving back`);
worst.sort((a, b) => b[1] - a[1] || b[0] - a[0]);
console.log('  worst roads (crossings, weaving, kind, miles):', worst.slice(0, 8).map((w) => w.join('/')).join('  '));
console.log('  weaves (kind, x, y, river width m, miles apart):', weaves.slice(0, 14).map((w) => w.join('/')).join('  '));
if (world.crossings) {
  const by = {};
  for (const c of world.crossings) { const k = `${c.kind}`; (by[k] = by[k] || []).push(c); }
  console.log('\nCrossings as the world records them:');
  for (const [k, list] of Object.entries(by)) {
    const ws = list.map((c) => c.w).sort((a, b) => a - b), ts = list.map((c) => c.traffic || 0).sort((a, b) => a - b);
    console.log(`  ${k.padEnd(12)} ${String(list.length).padStart(4)}  river width m: median ${ws[ws.length >> 1].toFixed(0)}, widest ${ws[ws.length - 1].toFixed(0)}  traffic/day: median ${ts[ts.length >> 1].toFixed(0)}, least ${ts[0].toFixed(0)}, most ${ts[ts.length - 1].toFixed(0)}`);
  }
}

// ---- Inside the hexes: places and their tracks.
const cand = districtsOf(world).list.filter((h) => (h.ruralPop || 0) > 150);
const step = Math.max(1, Math.floor(cand.length / SAMPLE));
const agg = { hexes: 0, village: 0, hamlet: 0, estate: 0, farm: 0, tracks: 0, trackMi: 0, straight: 0, wading: 0, wadeWide: 0, ms: 0, maxPlaces: 0, pop: 0 };
const counts = [];
for (let q = 0; q < cand.length && agg.hexes < SAMPLE; q += step) {
  const h = cand[q], t1 = Date.now();
  const hm = districtMap(world, h.i);
  agg.ms += Date.now() - t1; agg.hexes++; agg.pop += h.ruralPop || 0;
  let places = 0;
  for (const it of hm.items) if (agg[it.kind] != null) { agg[it.kind]++; if (it.kind !== 'farm') places++; }
  counts.push(places); agg.maxPlaces = Math.max(agg.maxPlaces, places);
  for (const tr of hm.tracks) {
    agg.tracks++;
    if (tr.length === 2) agg.straight++;
    for (let k = 1; k < tr.length; k++) {
      const [ax, ay] = tr[k - 1], [bx, by] = tr[k], d = Math.hypot(bx - ax, by - ay);
      agg.trackMi += d;
      for (const rv of hm.rivers) for (let j = 1; j < rv.pts.length; j++) {
        const [cx, cy] = rv.pts[j - 1], [dx, dy] = rv.pts[j];
        const den = (bx - ax) * (dy - cy) - (by - ay) * (dx - cx);
        if (!den) continue;
        const t = ((cx - ax) * (dy - cy) - (cy - ay) * (dx - cx)) / den, u = ((cx - ax) * (by - ay) - (cy - ay) * (bx - ax)) / den;
        if (t >= 0 && t < 1 && u >= 0 && u < 1) { agg.wading++; if (rv.w * 1609 > 30) agg.wadeWide++; }
      }
    }
  }
}
counts.sort((a, b) => a - b);
console.log(`\nInside ${agg.hexes} settled hexes (${Math.round(agg.ms / agg.hexes)} ms each to build; ${Math.round(agg.pop / agg.hexes)} country folk each):`);
console.log(`  per hex: ${(agg.village / agg.hexes).toFixed(1)} villages, ${(agg.hamlet / agg.hexes).toFixed(1)} hamlets, ${(agg.estate / agg.hexes).toFixed(1)} estates, ${(agg.farm / agg.hexes).toFixed(1)} farms; places per hex median ${counts[counts.length >> 1]}, most ${agg.maxPlaces}`);
console.log(`  tracks: ${agg.tracks} (${agg.trackMi.toFixed(0)} mi), ${agg.straight} of them one straight line; ${agg.wading} river crossings (${agg.wadeWide} over rivers wider than 30 m)`);
