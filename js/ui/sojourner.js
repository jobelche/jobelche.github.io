// The sojourner's panel: name some worlds, walk them all on this machine, and save what
// the traveller wrote down as one file.
//
// Each world is built and walked in a worker of its own (sojourn/worker.js), as many at
// once as is asked for, so the page stays alive and a machine with many cores is put to
// use. Nothing leaves the machine: the record is saved from the browser as a file.
import { randomSeed } from '../gen/rng.js';
import { GEN_VERSION } from '../gen/version.js';
import { FORMAT } from '../sojourn/sojourn.js';
import { journalText } from '../sojourn/journal.js';
import { drawIcons } from './icons.js';

const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const nf = (n) => Math.round(n).toLocaleString('en-US');
const cores = Math.max(1, (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 2);

let box = null;
const S = { rows: [], workers: [], running: false, records: new Map() };
const $ = (id) => box.querySelector(`#${id}`);

function markup() {
  return `<div class="loadbox startbox sjbox">
    <div class="loadtitle">World checker</div>
    <p class="sub">A tool for whoever tends this site, not a part of any game.</p>
    <p>A sojourner sets out from the easternmost town of each world, walks east until the land ends, then west through every town until it ends again, and comes home by another way, writing down what this site shows of every place and counting where the world contradicts itself.</p>
    <p class="sub">The work is done on this machine, a world or more at a time, and nothing is sent anywhere. When it is finished, save the record as one file.</p>
    <label for="sjSeeds"><strong>Worlds to walk</strong> <span class="sub">(one seed to a line)</span></label>
    <textarea id="sjSeeds" rows="4" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="dune"></textarea>
    <div class="sjline">
      <label>Add <input id="sjCount" type="number" min="1" max="500" value="10" inputmode="numeric"> random worlds</label>
      <button type="button" id="sjAdd" class="btn secondary">Add</button>
    </div>
    <div class="sjline">
      <label>Walk <input id="sjJobs" type="number" min="1" max="32" value="${Math.max(1, Math.min(8, cores - 1))}" inputmode="numeric"> at once</label>
      <span class="sub">this machine has ${cores} core${cores === 1 ? '' : 's'}</span>
    </div>
    <div class="startrow">
      <button type="button" id="sjRun" class="btn">Walk these worlds</button>
      <button type="button" id="sjStop" class="btn secondary" hidden>Stop</button>
      <button type="button" id="sjBack" class="btn secondary">← Back</button>
    </div>
    <div id="sjStatus" class="loadlabel" role="status"></div>
    <div id="sjRows" class="sjrows"></div>
    <div id="sjSave" hidden>
      <div class="startrow">
        <button type="button" id="sjFlaws" class="btn" data-icon="save" data-icon-size="16">Save the findings (.json)</button>
        <button type="button" id="sjCopy" class="btn secondary">Copy the findings</button>
      </div>
      <p class="sub">The findings are all that is needed to mend a flaw: each world's seed, what was found wrong in it, and any world that could not be walked. A few thousand letters, small enough to paste. Any world can be walked again from its seed.</p>
      <div class="startrow">
        <button type="button" id="sjJson" class="btn secondary" data-icon="save" data-icon-size="16">Whole record (.json)</button>
        <button type="button" id="sjGz" class="btn secondary" data-icon="save" data-icon-size="16">Whole record, smaller (.json.gz)</button>
        <button type="button" id="sjTxt" class="btn secondary" data-icon="save" data-icon-size="16">Journals (.txt)</button>
      </div>
    </div>
    <div id="sjSummary"></div>
    <div id="sjRead" hidden><div class="startrow"><button type="button" id="sjClose" class="btn secondary">Close the journal</button></div><pre id="sjJournal" class="sjjournal"></pre></div>
  </div>`;
}

const seedsWanted = () => [...new Set($('sjSeeds').value.split(/[\n,]+/).map((x) => x.trim()).filter(Boolean))];

function rowHtml(r) {
  const rec = r.record;
  const body = rec
    ? `<strong>${esc(rec.world.name)}</strong> <small>seed: ${esc(r.seed)}</small><br><span class="sub">${nf(rec.totals.miles)} miles · ${rec.totals.towns} towns · ${rec.audit.flawed} kind${rec.audit.flawed === 1 ? '' : 's'} of contradiction (${rec.audit.instances}) · ${rec.seconds} s</span> <a class="link" data-read="${esc(r.seed)}">Read the journal</a>`
    : `<strong>Seed: ${esc(r.seed)}</strong><br><span class="sub">${esc(r.label || 'Waiting')}</span>`;
  return `<div class="sjrow${rec ? ' done' : r.failed ? ' failed' : ''}"><div>${body}</div>${rec ? '' : `<div class="loadtrack"><div class="loadbar" style="width:${((r.p || 0) * 100).toFixed(1)}%"></div></div>`}</div>`;
}
function paintRows() { $('sjRows').innerHTML = S.rows.map(rowHtml).join(''); }
function paintRow(r) {
  const k = S.rows.indexOf(r), el = $('sjRows').children[k];
  if (!el || r.record || r.failed) { paintRows(); return; }
  el.querySelector('.loadbar').style.width = `${((r.p || 0) * 100).toFixed(1)}%`;
  el.querySelector('.sub').textContent = r.label || 'Waiting';
}

// What the worlds walked so far have in common: each kind of contradiction, in how many
// worlds it turned up and how often.
function paintSummary() {
  const recs = [...S.records.values()];
  $('sjSave').hidden = !recs.length && !S.rows.some((r) => r.failed);
  if (!recs.length) { $('sjSummary').innerHTML = ''; return; }
  const kinds = new Map();
  for (const r of recs) for (const c of r.audit.checks) {
    if (!kinds.has(c.id)) kinds.set(c.id, { what: c.what, group: c.group, worlds: 0, count: 0, eg: '' });
    const k = kinds.get(c.id);
    if (c.count) { k.worlds++; k.count += c.count; if (!k.eg && c.examples[0]) k.eg = c.examples[0]; }
  }
  const bad = [...kinds.values()].filter((k) => k.count).sort((a, b) => b.worlds - a.worlds || b.count - a.count);
  const clean = kinds.size - bad.length;
  $('sjSummary').innerHTML = `<h3>What does not agree, in ${recs.length} world${recs.length === 1 ? '' : 's'}</h3>
    <p class="sub">${kinds.size} checks: ${clean} found nothing in any world.</p>
    ${bad.length ? `<table class="sjtable"><tr><th>Contradiction</th><th>Worlds</th><th>Times</th></tr>${bad.map((k) => `<tr><td>${esc(k.what)}<br><span class="sub">${esc(k.eg)}</span></td><td>${k.worlds}</td><td>${nf(k.count)}</td></tr>`).join('')}</table>` : ''}`;
}

function status() {
  const done = S.rows.filter((r) => r.record).length, failed = S.rows.filter((r) => r.failed).length;
  $('sjStatus').textContent = S.rows.length ? `Walked ${done} of ${S.rows.length}${failed ? `, ${failed} failed` : ''}${S.running ? '…' : '.'}` : '';
}

function finish(r, record) {
  r.record = record; r.p = 1;
  S.records.set(r.seed, record);
  paintRows(); paintSummary(); status();
}

function stop() {
  for (const w of S.workers) w.terminate();
  S.workers = [];
  S.running = false;
  for (const r of S.rows) if (!r.record && !r.failed) { r.label = 'Not walked'; r.p = 0; }
  $('sjRun').hidden = false; $('sjStop').hidden = true;
  paintRows(); status();
}

function run() {
  const seeds = seedsWanted();
  if (!seeds.length) { $('sjSeeds').value = randomSeed(); return run(); }
  S.rows = seeds.map((seed) => (S.records.has(seed) ? { seed, record: S.records.get(seed), p: 1 } : { seed, p: 0, label: 'Waiting' }));
  const queue = S.rows.filter((r) => !r.record);
  S.running = queue.length > 0;
  $('sjRun').hidden = S.running; $('sjStop').hidden = !S.running;
  paintRows(); paintSummary(); status();
  if (!queue.length) return;
  const jobs = Math.max(1, Math.min(32, Number($('sjJobs').value) || 1, queue.length));
  const next = (worker) => {
    const r = queue.shift();
    if (!r) {
      worker.terminate();
      S.workers = S.workers.filter((w) => w !== worker);
      if (!S.workers.length) { S.running = false; $('sjRun').hidden = false; $('sjStop').hidden = true; status(); }
      return;
    }
    r.label = 'Starting'; paintRow(r);
    worker.onmessage = (e) => {
      const m = e.data;
      if (m.type === 'progress') { r.p = m.p; r.label = m.label; paintRow(r); return; }
      if (m.type === 'done') finish(r, m.record);
      else { r.failed = true; r.error = String(m.message); r.label = `Failed: ${String(m.message).split('\n')[0]}`; paintRows(); paintSummary(); status(); }
      next(worker);
    };
    worker.onerror = (err) => { r.failed = true; r.error = err.message || 'the worker stopped'; r.label = `Failed: ${r.error}`; paintRows(); paintSummary(); status(); next(worker); };
    worker.postMessage({ seed: r.seed });
  };
  for (let k = 0; k < jobs; k++) {
    let worker = null;
    try { worker = new Worker(new URL('../sojourn/worker.js', import.meta.url), { type: 'module' }); } catch (e) { worker = null; }
    if (!worker) break;
    S.workers.push(worker);
    next(worker);
  }
  // With no workers to be had (a page opened from a file, an old browser), the worlds are
  // walked here, one after another: slower, and the page waits while each is walked.
  if (!S.workers.length) {
    (async () => {
      const [{ generateWorld }, { sojourn }] = await Promise.all([import('../gen/world.js'), import('../sojourn/sojourn.js')]);
      for (const r of queue.splice(0)) {
        if (!S.running) break;
        r.label = 'Walking (this page will wait)'; r.p = 0.5; paintRow(r);
        await new Promise((ok) => setTimeout(ok, 30));
        try {
          const t0 = Date.now(), record = sojourn(generateWorld(r.seed));
          record.generator = GEN_VERSION; record.seconds = Math.round((Date.now() - t0) / 100) / 10;
          finish(r, record);
        } catch (err) { r.failed = true; r.error = String(err.stack || err.message); r.label = `Failed: ${err.message}`; paintRows(); paintSummary(); }
      }
      S.running = false; $('sjRun').hidden = false; $('sjStop').hidden = true; status();
    })();
  }
}

// ---- Saving. The record is one file: every world walked, in the order they were named.
const allRecords = () => S.rows.map((r) => r.record).filter(Boolean);
const fileName = (ext) => `sojourner-${allRecords().length}-world${allRecords().length === 1 ? '' : 's'}-${new Date().toISOString().slice(0, 10)}.${ext}`;
const recordText = () => JSON.stringify({ format: FORMAT, generator: GEN_VERSION, made: new Date().toISOString(), worlds: allRecords() });
// The findings: what is needed to mend what the sojourner found, and nothing else. The
// whole record holds every page of every journal (half a megabyte a world); a flaw is
// mended from the world's seed and the name of what was wrong, since the world can be made
// again from its seed. So: each flawed world's seed with its flawed checks and their
// examples, the seeds found sound, each check's total over all the worlds, and any world
// that could not be walked at all, with the error it stopped on.
const FINDINGS = 'sojourner-findings/1';
function findings() {
  const recs = allRecords(), by = new Map(), flawed = [], sound = [];
  for (const rec of recs) {
    const bad = rec.audit.checks.filter((c) => c.count > 0);
    for (const c of rec.audit.checks) {
      if (!by.has(c.id)) by.set(c.id, { id: c.id, what: c.what, worlds: 0, count: 0, of: 0 });
      const t = by.get(c.id); t.of += c.of; t.count += c.count; if (c.count) t.worlds++;
    }
    if (!bad.length) { sound.push(rec.seed); continue; }
    flawed.push({ seed: rec.seed, world: rec.world.name, generator: rec.generator, flaws: bad.map(({ group, ...c }) => c) });
  }
  return {
    format: FINDINGS, generator: GEN_VERSION, made: new Date().toISOString(),
    walked: recs.length, checks: recs.length ? recs[0].audit.checks.length : 0,
    flawed, sound,
    byCheck: [...by.values()].filter((t) => t.count).sort((a, b) => b.count - a.count),
    failed: S.rows.filter((r) => r.failed).map((r) => ({ seed: r.seed, error: String(r.error || r.label || '').slice(0, 2000) })),
  };
}
const findingsText = () => JSON.stringify(findings(), null, 1);
const findingsName = () => `sojourner-findings-${allRecords().length}-world${allRecords().length === 1 ? '' : 's'}-${new Date().toISOString().slice(0, 10)}.json`;
async function copyFindings() {
  const text = findingsText();
  try { await navigator.clipboard.writeText(text); $('sjStatus').textContent = `Copied the findings (${text.length.toLocaleString()} letters).`; }
  catch (e) { $('sjStatus').textContent = 'This browser would not copy: save the findings instead.'; }
}
function save(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  $('sjStatus').textContent = `Saved ${name} (${blob.size < 100000 ? `${Math.max(1, Math.round(blob.size / 1024))} KB` : `${(blob.size / 1048576).toFixed(1)} MB`}).`;
}
async function saveGz() {
  const stream = new Blob([recordText()]).stream().pipeThrough(new CompressionStream('gzip'));
  save(await new Response(stream).blob(), fileName('json.gz'));
}

function read(seed) {
  const rec = S.records.get(seed);
  if (!rec) return;
  $('sjJournal').textContent = journalText(rec);
  $('sjRead').hidden = false;
  $('sjRead').scrollIntoView({ block: 'start' });
}

export function openSojourner(host, onBack, seeds) {
  box = host;
  if (!box.firstChild) {
    box.innerHTML = markup();
    drawIcons(box);
    $('sjAdd').onclick = () => {
      const n = Math.max(1, Math.min(500, Number($('sjCount').value) || 1)), have = seedsWanted();
      for (let k = 0; k < n; k++) have.push(randomSeed());
      $('sjSeeds').value = have.join('\n');
    };
    $('sjRun').onclick = run;
    $('sjStop').onclick = stop;
    $('sjBack').onclick = () => { box.hidden = true; onBack(); };
    $('sjFlaws').onclick = () => save(new Blob([findingsText()], { type: 'application/json' }), findingsName());
    $('sjCopy').onclick = copyFindings;
    $('sjJson').onclick = () => save(new Blob([recordText()], { type: 'application/json' }), fileName('json'));
    $('sjTxt').onclick = () => save(new Blob([allRecords().map(journalText).join('\n\n\n')], { type: 'text/plain' }), fileName('txt'));
    if (typeof CompressionStream === 'undefined') $('sjGz').hidden = true; else $('sjGz').onclick = saveGz;
    $('sjClose').onclick = () => { $('sjRead').hidden = true; };
    $('sjRows').onclick = (e) => { const a = e.target.closest('[data-read]'); if (a) read(a.dataset.read); };
  }
  if (seeds && seeds.length) $('sjSeeds').value = seeds.join('\n');
  box.hidden = false;
  if (seeds && seeds.length) run();
}
