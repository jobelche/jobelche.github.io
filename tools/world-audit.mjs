// The audit from the command line: every place where one part of a world contradicts
// another, counted (js/sojourn/audit.js; the list is explained in DESIGN.md 10l and 10m).
//
//   node tools/world-audit.mjs dune          one world
//   node tools/world-audit.mjs dune x test   several, one after another
//
// This looks at the world alone. The checks that need a town's own page (its temples,
// shops, homes, river and tavern talk) are made by the sojourner, who goes into every
// town: node tools/sojourner.mjs <seeds>, or the Sojourner panel on the site.
import { generateWorld } from '../js/gen/world.js';
import { auditWorld } from '../js/sojourn/audit.js';

const seeds = process.argv.slice(2);
if (!seeds.length) seeds.push('dune');
for (const seed of seeds) {
  const world = generateWorld(seed), audit = auditWorld(world);
  console.log(`\n${world.name} (seed "${seed}"): ${audit.checks.length} checks, ${audit.flawed} of them found something, ${audit.instances} times in all`);
  let group = '';
  for (const c of audit.checks) {
    if (c.group !== group) { group = c.group; console.log(`\n${group}`); }
    console.log(`  ${c.count ? '✗' : '✓'} ${c.what}: ${c.count}${c.of ? ` of ${c.of}` : ''}`);
    for (const e of c.examples.slice(0, 4)) console.log(`      ${e}`);
  }
}
