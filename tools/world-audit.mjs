// The traveller's audit: the counts behind DESIGN.md section 10l.
// Run with: node tools/world-audit.mjs <world seed>
//
// It reads a generated world the way a traveller with a tally stick would, and counts the
// places where one part of the world contradicts another: what a realm claims against
// where anyone lives, works of living people in empty country, weather against climate,
// who is said to rule a town against what the town is. Every number should fall as the
// tables behind it are given conditions.
import { generateWorld } from '../js/gen/world.js';
import { exploreHex } from '../js/gen/hexcrawl.js';
import { hexDistance } from '../js/gen/hexgrid.js';
import { settlementProfile } from '../js/places/profile.js';

const seed = process.argv[2] || 'dune';
const w = generateWorld(seed), H = w.hexes, land = H.filter((h) => !h.water);
const MILES = 12, pct = (a, b) => (b ? Math.round((100 * a) / b) : 0);
const an = (word) => `${/^[aeiou]/i.test(word) ? 'an' : 'a'} ${word}`;
console.log(`${w.name} (seed "${seed}"): ${land.length} land hexes, ${w.settlements.length} settlements`);

// ---- 1. What each realm claims, and what it holds.
console.log('\nRealms: claimed against held');
for (const r of w.realms) {
  const hx = land.filter((h) => h.realm === r.id), mine = w.settlements.filter((s) => s.realm === r.id);
  const far = Math.max(...hx.map((h) => Math.min(...mine.map((s) => hexDistance(s.hex, h.i)))));
  const unknown = hx.filter((h) => h.know < 0.15).length;
  console.log(`  ${r.name}: claims ${hx.length} hexes, ${unknown} of them beyond its own maps (${pct(unknown, hx.length)}%); ` +
    `the farthest is ${far * MILES} miles from its nearest settlement`);
}
for (const p of w.provinces) {
  const n = land.filter((h) => h.province === p.id).length;
  if (n > 300) console.log(`  one province, ${p.name}, has ${n} hexes`);
}

// ---- 2. The open country: works of living people where nobody lives.
const PEOPLE = /Toll bridge|Hunting lodge|Wayside shrine|Waystation|Charcoal|Ferry crossing|Hermit|Outlaw camp|farmstead|Standing stones/;
const c = { empty: 0, emptyFeat: 0, emptyWork: 0, emptyLocal: 0, toll: 0, tollOff: 0, ferry: 0, ferryDry: 0, charcoal: 0, charcoalBare: 0,
  cold: 0, coldHot: 0, desert: 0, desertRain: 0 };
for (const h of land) {
  const e = exploreHex(w, h), name = e.feature ? e.feature[0] : '';
  if (!h.ruralPop && !h.road) {
    c.empty++;
    if (name) { c.emptyFeat++; if (PEOPLE.test(name)) c.emptyWork++; }
    if (e.local) c.emptyLocal++;
  }
  if (/Toll bridge/.test(name)) { c.toll++; if (!h.road || !h.river) c.tollOff++; }
  if (/Ferry/.test(name)) { c.ferry++; if (!h.river && !h.lakeIn && !h.coastal) c.ferryDry++; }
  if (/Charcoal/.test(name)) { c.charcoal++; if (h.biome !== 'forest') c.charcoalBare++; }
  if (h.biome === 'snow' || h.biome === 'tundra') { c.cold++; if (e.weather === 'Hot and still') c.coldHot++; }
  if (h.biome === 'desert') { c.desert++; if (/rain/i.test(e.weather)) c.desertRain++; }
}
console.log('\nOpen country');
console.log(`  ${c.empty} land hexes have nobody and no road: ${c.emptyFeat} have a feature, ${c.emptyWork} of those a work of living people, ${c.emptyLocal} a named local`);
console.log(`  toll bridges: ${c.tollOff} of ${c.toll} are not on both a road and a river`);
console.log(`  ferry crossings: ${c.ferryDry} of ${c.ferry} have no water`);
console.log(`  charcoal burners' clearings: ${c.charcoalBare} of ${c.charcoal} are outside forest`);
console.log(`  weather: "Hot and still" in ${c.coldHot} of ${c.cold} snow and tundra hexes; rain in ${c.desertRain} of ${c.desert} desert hexes`);
for (const r of w.realms) {
  const hx = land.filter((x) => x.realm === r.id && x.ruralPop > 0), nuc = hx.filter((x) => x.pattern === 'nucleated');
  const thin = nuc.filter((x) => x.ruralPop < 1000).length;
  console.log(`  ${r.name}: ${nuc.length} of ${hx.length} peopled hexes read "houses cluster around the lord's manor and church"; ${thin} of them hold under 1,000 people`);
}

// ---- 3. Climate: how close the cold comes to the heat.
const tundra = land.filter((h) => h.biome === 'tundra'), desert = land.filter((h) => h.biome === 'desert');
let close = Infinity;
for (const a of tundra) for (const b of desert) close = Math.min(close, hexDistance(a.i, b.i));
const mean = (list, k) => (list.reduce((a, h) => a + h[k], 0) / Math.max(1, list.length)).toFixed(2);
if (tundra.length && desert.length) console.log(`\nClimate: nearest tundra to desert is ${close * MILES} miles; tundra stands at height ${mean(tundra, 'h')} against ${mean(land, 'h')} for all land`);

// ---- 4. History and office.
console.log('\nHistory and office');
const towns = w.settlements.filter((s) => s.parent < 0);
const late = towns.filter((s) => s.oldCulture).map((s) => {
  const e = w.empires.find((x) => x.culture === s.oldCulture);
  return e && s.founded > e.end ? `${s.name} (founded ${-s.founded} years ago; the ${e.name} fell ${-e.end} years ago)` : null;
}).filter(Boolean);
console.log(`  "oldest quarter in the style of the empire that founded it", on towns founded after it fell: ${late.length ? late.join('; ') : 'none'}`);
const gov = {};
for (const p of w.provinces) if (p.governor) (gov[p.governor] = gov[p.governor] || []).push(`${p.name} (${p.title})`);
const twice = Object.entries(gov).filter(([, v]) => v.length > 1).map(([k, v]) => `${k}: ${v.join(' and ')}`);
console.log(`  one name over several provinces: ${twice.length ? twice.join('; ') : 'none'}`);
console.log(`  province kinds and their rulers' titles: ${[...new Set(w.provinces.filter((p) => !p.crown).map((p) => `${p.name.split(' of ')[0]} under a ${p.title}`))].join(', ')}`);
if (w.empires.length) {
  const blank = Math.min(...w.realms.map((r) => r.founded)) - Math.max(...w.empires.map((e) => e.end));
  console.log(blank >= 0 ? `  years between the last empire's fall and the oldest realm, with nothing told of them: ${blank}`
    : `  the oldest realm was founded ${-blank} years before the last empire fell, and nothing is told of how they met`);
}

// ---- 5. Who is said to rule a town, and who is said to live in it (places/profile.js).
console.log('\nTown profiles (a free draw from data/fsg.json)');
const govs = {}, told = {}; let humansUnderHalf = 0, counted = 0;
for (const s of w.settlements) {
  const p = settlementProfile(s), g = p.government.key || String(p.government);
  if (s.tier !== 'village' && s.tier !== 'fort') {
    (govs[g] = govs[g] || []).push(s.name); counted++;
    const human = p.races.find((r) => /human/i.test(r.race));
    if (!human || human.pct < 50) humansUnderHalf++;
  } else if (/syndicate|colonist/i.test(g)) (govs[`${g} (in ${an(s.kind || s.tier)})`] = govs[`${g} (in ${an(s.kind || s.tier)})`] || []).push(s.name);
  // (The page leaves a legend out for a boom town and for a town an old empire founded: ui/main.js.)
  if (p.flavor && !s.boom && s.foundedBy == null) (told[p.flavor.slice(0, 60)] = told[p.flavor.slice(0, 60)] || []).push(s.name);
}
for (const [g, names] of Object.entries(govs).sort((a, b) => b[1].length - a[1].length)) console.log(`  ${g}: ${names.length} (${names.slice(0, 6).join(', ')}${names.length > 6 ? ', …' : ''})`);
console.log(`  humans are under half in ${humansUnderHalf} of ${counted} towns`);
const repeats = Object.entries(told).filter(([, v]) => v.length > 1);
console.log(`  legends told of more than one place: ${repeats.length} of ${Object.keys(told).length} told, covering ${repeats.reduce((a, [, v]) => a + v.length, 0)} places`);
for (const [t, names] of repeats.slice(0, 8)) console.log(`    "${t}…": ${names.join(', ')}`);

// ---- 6. What holds: the farmers the towns claim against the people the land holds.
console.log(`\nHolds together: towns claim ${towns.reduce((a, s) => a + (s.hinterland || 0), 0).toLocaleString('en')} farmers; the land holds ${Math.round(land.reduce((a, h) => a + (h.ruralPop || 0), 0)).toLocaleString('en')} country folk`);
