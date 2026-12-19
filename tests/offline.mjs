// The site can be put on a phone's home screen and used without the network: the list of
// files kept for that (in sw.js) is the files there are, and the manifest names marks
// that exist.  node tests/offline.mjs
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { siteFiles, listedFiles } from '../tools/offline.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let failures = 0;
const check = (ok, msg) => { if (!ok) { failures++; console.log('FAIL', msg); } };
const have = siteFiles(), listed = listedFiles();
check(!!listed, 'sw.js has no list of files');
if (listed) {
  const missing = have.filter((f) => !listed.includes(f)), gone = listed.filter((f) => !have.includes(f));
  check(!missing.length, `sw.js does not list ${missing.length} files (run node tools/offline.mjs): ${missing.slice(0, 5).join(', ')}`);
  check(!gone.length, `sw.js lists ${gone.length} files that are not there (run node tools/offline.mjs): ${gone.slice(0, 5).join(', ')}`);
}
const man = JSON.parse(readFileSync(join(root, 'manifest.webmanifest'), 'utf8'));
check(man.name && man.short_name && man.start_url && man.display === 'standalone', 'the manifest lacks a name, a start or a standalone display');
check(man.icons.some((i) => i.sizes === '192x192') && man.icons.some((i) => i.sizes === '512x512') && man.icons.some((i) => i.purpose === 'maskable'), 'the manifest lacks a 192, a 512 or a maskable mark');
for (const i of man.icons) check(existsSync(join(root, i.src)), `the manifest names ${i.src}, which is not there`);
const html = readFileSync(join(root, 'index.html'), 'utf8');
check(html.includes('rel="manifest"') && html.includes('theme-color'), 'index.html does not link the manifest or set a theme colour');
// (Every worker and every table the page can ask for is among the files kept.)
for (const w of ['js/gen/worker.js', 'js/places/worker.js', 'js/render/detailworker.js', 'js/sojourn/worker.js', 'data/setting.json']) check(have.includes(w), `${w} is not among the site's files`);
console.log(failures ? `${failures} failures` : `all checks passed (${have.length} files kept for use without the network)`);
process.exit(failures ? 1 : 0);
