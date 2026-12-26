// Notes saved to a file and brought back lose nothing.  node tests/notes.mjs
import { gatherNotes, restoreNotes, placeKey, hexOf } from '../js/ui/notes.js';
let failures = 0;
const check = (ok, msg) => { if (!ok) { failures++; console.log('FAIL', msg); } };
const store = (o = {}) => { const m = new Map(Object.entries(o)); return { get length() { return m.size; }, key: (i) => [...m.keys()][i], getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), all: m }; };
const a = store({ 'note:dune:12': 'A troll', 'note:a:b:7': 'seed with a colon', 'home:dune': '3', 'company:dune': 'Ann~guild:1', 'home:x': '-1', layers: '{}', 'note:dune:9': '' });
const file = gatherNotes(a);
check(file.count === 2 && file.worlds['a:b'].notes['7'] === 'seed with a colon', 'the notes are not all gathered');
check(!JSON.stringify(file).includes('layers') && !file.worlds.x, 'something that is not a note is in the file');
const b = store();
let r = restoreNotes(JSON.stringify(file), b);
check(r.added === 2 && b.getItem('note:dune:12') === 'A troll' && b.getItem('home:dune') === '3' && b.getItem('company:dune') === 'Ann~guild:1', 'an empty browser does not get everything back');
r = restoreNotes(JSON.stringify(file), b);
check(r.added === 0 && r.same === 2 && b.getItem('note:dune:12') === 'A troll', 'bringing a file back twice changes something');
const c = store({ 'note:dune:12': 'A bridge', 'home:dune': '5' });
r = restoreNotes(JSON.stringify(file), c);
check(r.joined === 1 && c.getItem('note:dune:12').startsWith('A bridge') && c.getItem('note:dune:12').includes('A troll') && c.getItem('home:dune') === '5', 'what was here already is lost');
r = restoreNotes(JSON.stringify(file), c);
check(r.joined === 0, 'a file joined once is joined again');
for (const bad of ['', '[]', '{"format":"other"}', '{"format":"world-notes/1","worlds":null}']) { let threw = false; try { restoreNotes(bad, store()); } catch (e) { threw = true; } check(threw, `a wrong file is taken: ${bad}`); }
// Notes on towns, on places of the close-up country and on houses in either.
const keys = [placeKey(12), placeKey(12, 87), placeKey('d40:3'), placeKey('d40:3', 5)];
check(keys.join() === 't12,t12b87,d40.3,d40.3b5', `a place is written wrongly: ${keys}`);
const d = store(Object.fromEntries(keys.map((k) => [`note:a:b~5:${k}`, `of ${k}`]))), kept = gatherNotes(d), e = store();
check(kept.count === 4 && Object.keys(kept.worlds).join() === 'a:b~5', 'notes on towns and houses are not all gathered');
r = restoreNotes(JSON.stringify(kept), e);
check(r.added === 4 && keys.every((k) => e.getItem(`note:a:b~5:${k}`) === `of ${k}`), 'notes on towns and houses do not come back');
r = restoreNotes(JSON.stringify({ ...kept, worlds: { x: { notes: { 't1;alert': 'no', __proto__x: 'no', 't4c2': 'no' } } } }), store());
check(r.added === 0, 'a note on nothing there could be is taken');
const W = { hexes: { 9: {} }, settlements: { 12: { hex: 9 } } };
check(hexOf('9', W) === 9 && hexOf('t12b87', W) === 9 && hexOf('t13', W) === -1 && hexOf('8', W) === -1, 'a note is marked on the wrong hex');
console.log(failures ? `${failures} failures` : 'all checks passed');
process.exit(failures ? 1 : 0);
