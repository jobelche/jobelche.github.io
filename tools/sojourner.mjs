// The sojourner from the command line: the same journey the site's Sojourner panel runs,
// for as many worlds as are named, written out as one JSON file.
//
//   node tools/sojourner.mjs dune x fenwick                     three worlds, to sojourner.json
//   node tools/sojourner.mjs --random 20 --out many.json        twenty worlds with seeds of their own
//   node tools/sojourner.mjs dune --journal dune.txt            also the journey as a journal
//   node tools/sojourner.mjs --random 40 --jobs 6               six worlds at a time
//   node tools/sojourner.mjs --random 200 --out many.json.gz    the same record, gzipped (a sixth of the size)
//
// Each world is built and walked in a process of its own, so a machine with several
// cores does several at once (--jobs; by default one fewer than it has).
import { fork } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const flag = (name, fallback) => { const k = args.indexOf(`--${name}`); if (k < 0) return fallback; const v = args[k + 1]; args.splice(k, 2); return v; };

if (process.env.SOJOURNER_CHILD) {
  // One world: build it, walk it, send the record back.
  const { generateWorld } = await import('../js/gen/world.js');
  const { sojourn } = await import('../js/sojourn/sojourn.js');
  const { GEN_VERSION } = await import('../js/gen/version.js');
  process.on('message', ({ seed }) => {
    const t0 = Date.now();
    const world = generateWorld(seed);
    const record = sojourn(world);
    record.generator = GEN_VERSION;
    record.seconds = Math.round((Date.now() - t0) / 100) / 10;
    process.send({ seed, record });
  });
} else {
  const out = flag('out', 'sojourner.json'), journal = flag('journal', null), random = Number(flag('random', 0));
  const jobs = Math.max(1, Number(flag('jobs', Math.max(1, cpus().length - 1))));
  const seeds = args.filter((a) => !a.startsWith('--'));
  for (let k = 0; k < random; k++) seeds.push(Math.random().toString(36).slice(2, 10));
  if (!seeds.length) { console.error('Name at least one seed, or ask for --random N.'); process.exit(1); }
  const { GEN_VERSION } = await import('../js/gen/version.js');
  const { FORMAT } = await import('../js/sojourn/sojourn.js');
  const { journalText } = await import('../js/sojourn/journal.js');
  const records = new Map(), queue = seeds.slice(), self = fileURLToPath(import.meta.url);
  await new Promise((done) => {
    let running = 0;
    const next = () => {
      if (!queue.length) { if (!running) done(); return; }
      const seed = queue.shift(), child = fork(self, [], { env: { ...process.env, SOJOURNER_CHILD: '1' } });
      running++;
      child.on('message', ({ record }) => {
        records.set(seed, record);
        console.error(`${record.world.name} (seed "${seed}"): ${record.totals.miles} miles, ${record.totals.towns} towns, ${record.audit.flawed} kinds of contradiction, ${record.audit.instances} in all; ${record.seconds} s`);
        child.kill();
      });
      child.on('exit', () => { running--; if (!records.has(seed)) console.error(`seed "${seed}" failed`); next(); });
      child.send({ seed });
    };
    for (let k = 0; k < Math.min(jobs, seeds.length); k++) next();
  });
  const worlds = seeds.map((s) => records.get(s)).filter(Boolean);
  const text = JSON.stringify({ format: FORMAT, generator: GEN_VERSION, made: new Date().toISOString(), worlds });
  writeFileSync(out, out.endsWith('.gz') ? gzipSync(text) : text);
  console.error(`wrote ${out}: ${worlds.length} world${worlds.length === 1 ? '' : 's'}`);
  if (journal && worlds.length) { writeFileSync(journal, worlds.map(journalText).join('\n\n\n')); console.error(`wrote ${journal}`); }
}
