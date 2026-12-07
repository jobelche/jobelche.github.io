// Builds a few worlds and checks that the rules of the setting hold.
// Run with: node tests/run.mjs
import { generateWorld } from '../js/gen/world.js';
import { generateCity } from '../js/places/city.js';
import { generateBuilding } from '../js/places/building.js';
import { backgroundsFor, jobsFor } from '../js/rules/jobs.js';
import { exploreHex } from '../js/gen/hexcrawl.js';

let failures = 0;
const check = (ok, msg) => { if (!ok) { failures++; console.log('  FAIL', msg); } };

for (const seed of process.argv.slice(2).length ? process.argv.slice(2) : ['test', 'dune', 'amber-oak-3', 'x']) {
  const t0 = Date.now();
  const w = generateWorld(seed);
  const ms = Date.now() - t0;
  const S = w.settlements;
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
  let buildings = 0, jobs = 0;
  for (const s of S) {
    const c = generateCity(s);
    check(c.buildings.length > 0, `${seed}: ${s.name} has no buildings`);
    if (s.kind !== 'estate') check(c.buildings.some((b) => b.type === 'tavern' || b.type === 'inn'), `${seed}: ${s.name} has nowhere to drink`);
    for (const b of c.buildings) { generateBuilding(b, c, w); buildings++; }
    if (s.tier !== 'village') for (const bg of backgroundsFor(w, c)) jobs += jobsFor(w, s, bg).length;
  }
  for (const hx of w.hexes) exploreHex(w, hx);
  const land = w.hexes.filter((h) => !h.water);
  const unmapped = land.filter((h) => h.know < 0.15).length / land.length;
  check(unmapped > 0.1, `${seed}: almost nothing is unmapped (${unmapped.toFixed(2)})`);
  console.log(`${seed}: ${ms} ms, ${S.length} places, ${buildings} buildings, ${jobs} jobs, ${(unmapped * 100).toFixed(0)}% of land unmapped`);
}
console.log(failures ? `${failures} failures` : 'all checks passed');
process.exit(failures ? 1 : 0);
