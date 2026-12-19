// Writes into sw.js the list of the site's own files, to be kept for use without the
// network. Run it after adding, moving or removing a file:  node tools/offline.mjs
// (tests/offline.mjs fails while the list is out of date).
import { readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export function siteFiles() {
  const out = ['./', 'manifest.webmanifest'];
  const walk = (dir) => { for (const f of readdirSync(join(root, dir)).sort()) { const p = `${dir}/${f}`; if (statSync(join(root, p)).isDirectory()) walk(p); else out.push(p); } };
  for (const d of ['css', 'js', 'data', 'icons']) walk(d);
  return out;
}
export function listedFiles() {
  const s = readFileSync(join(root, 'sw.js'), 'utf8'), m = s.match(/\/\* FILES \*\/\nconst FILES = (\[[\s\S]*?\]);\n\/\* \/FILES \*\//);
  return m ? JSON.parse(m[1]) : null;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const p = join(root, 'sw.js'), s = readFileSync(p, 'utf8'), files = siteFiles();
  const next = s.replace(/\/\* FILES \*\/\n[\s\S]*?\n\/\* \/FILES \*\//, `/* FILES */\nconst FILES = ${JSON.stringify(files, null, 1)};\n/* /FILES */`);
  writeFileSync(p, next);
  console.log(`sw.js lists ${files.length} files`);
}
