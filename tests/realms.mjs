// How many realms a world has (gen/seed.js, gen/settlements.js): a number asked for at
// the end of a seed is kept, on the same land; without one it goes by the odds.
//   node tests/realms.mjs [seed]
import { splitSeed, joinSeed, seedWords, REALMS_LEAST, REALMS_MOST } from '../js/gen/seed.js';
import { generateWorld } from '../js/gen/world.js';
let failures = 0;
const check = (ok, msg) => { if (!ok) { failures++; console.log('FAIL', msg); } };
const is = (seed, base, realms) => { const s = splitSeed(seed); check(s.base === base && s.realms === realms, `"${seed}" is read as "${s.base}" and ${s.realms}`); };
is('dune', 'dune', 0); is('dune~5', 'dune', 5); is('a ~ 4', 'a', 4); is('a~b~3', 'a~b', 3); is('~5', '~5', 0); is('dune~9', 'dune~9', 0); is('dune~1', 'dune~1', 0); is('dune~', 'dune~', 0); is('', '', 0);
check(joinSeed('dune', 4) === 'dune~4' && joinSeed('dune~5', '') === 'dune~5' && joinSeed('dune~5', 3) === 'dune~3' && joinSeed('dune', '') === 'dune', 'a number is joined to a seed wrongly');
check(seedWords('dune~5') === 'dune, with 5 realms' && seedWords('dune') === 'dune', 'a seed is told wrongly');
const seed = process.argv[2] || 'test', plain = generateWorld(seed), told = [];
for (const n of [REALMS_LEAST, 4, REALMS_MOST]) {
  const w = generateWorld(`${seed}~${n}`);
  told.push(`${n}: ${w.realms.length}`);
  check(w.key === `${seed}~${n}` && w.seed === seed, `${seed}~${n} does not know its own seed`);
  check(w.realms.length === n, `${seed}~${n} has ${w.realms.length} realms`);
  check(w.terrain.elev.every((v, k) => v === plain.terrain.elev[k]), `${seed}~${n} lies on other land than ${seed}`);
  check(w.realms.every((r) => w.settlements[r.capital].tier === 'capital' && w.settlements[r.capital].realm === r.id && r.name && r.color && r.hexes > 0), `${seed}~${n}: a realm with no seat, name or land`);
  check(new Set(w.realms.map((r) => r.name)).size === n && new Set(w.realms.map((r) => r.color)).size === n, `${seed}~${n}: two realms of one name or colour`);
  check(!w.check || !(w.check.problems || []).length, `${seed}~${n}: ${JSON.stringify(w.check && w.check.problems)}`);
}
console.log(`  ${seed}: ${plain.realms.length} by chance; asked for ${told.join(', ')}`);
console.log(failures ? `${failures} failures` : 'all checks passed');
process.exit(failures ? 1 : 0);
