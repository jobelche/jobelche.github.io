// The tables peoples are made from (gen/kin.js), checked against one another without
// building a world: node tests/cultures.mjs [how many kins to make]
import { TABLES, byKey } from '../js/gen/tables.js';
import { makeKins, composeKin, makeCustoms, makeJoins, partsOf, echoesOf, MONEY, CURRENCIES, moneyOf } from '../js/gen/kin.js';
import { isReal } from '../js/gen/tongue.js';
import { allowed, plus } from '../js/gen/traits.js';
import { makeRng } from '../js/gen/rng.js';

let passed = 0; const failures = [];
const check = (ok, what) => { if (ok) passed++; else failures.push(what); };
const H = TABLES.hearts.hearts, WAYS = TABLES.ways, J = TABLES.joins.joins, keys = (t) => new Set(t.map((e) => e.key));
const LAND = ['cold', 'warm', 'wet', 'dry', 'hot', 'desert', 'forest', 'grass', 'hills', 'high', 'mountain', 'swamp', 'river', 'coast', 'lake'];

// ---- Every trait asked for is one that something gives.
const given = new Set(LAND);
const add = (prefix, rows) => { for (const e of rows) { if (prefix) given.add(`${prefix}:${e.key}`); for (const g of e.gives || []) given.add(g); } };
add('heart', H); add('home', TABLES.homes.homes); add('kitchen', TABLES.kitchens.kitchens); add('art', TABLES.arts.arts); add('justice', TABLES.justice.justice);
add('money', CURRENCIES);
for (const s of TABLES.currencies.tokens.stuffs) for (const f of s.from || []) given.add(`from:${f.key}`); add('shuns', TABLES.currencies.aversions); add('rank', TABLES.ranks.ranks); add('offence', TABLES.offences.offences);
add(null, WAYS); add(null, TABLES.styles); add('faith', TABLES.faiths);
for (const w of WAYS) for (const g of w.gives || []) given.add(`life:${g}`);
for (const k of ['money:goods', 'trading', 'hub']) given.add(k);
const asks = (table, rows) => { for (const e of rows) for (const k of [...(e.needs || []).flat(), ...(e.not || []), ...Object.keys(e.likes || {}), ...Object.keys(e.perBy || {}).filter((x) => x !== '*')]) check(given.has(k) || /^(tier|econ|lodging|realm|makes|pattern|rule|kind|dwellers|magic):/.test(k) || ['steep', 'waterside', 'gated', 'border', 'weak', 'remote', 'road', 'small', 'rich', 'peace', 'frontier', 'old', 'seat', 'walled', 'nothing', 'or'].includes(k), `${table}: ${e.key || e.label} asks for "${k}", which nothing gives`); };
asks('hearts', H); asks('homes', TABLES.homes.homes); asks('kitchens', TABLES.kitchens.kitchens); asks('arts', TABLES.arts.arts); asks('justice', TABLES.justice.justice);
asks('currencies', CURRENCIES);
for (const m of CURRENCIES) {
  const cps = m.units.map((u) => u.cp);
  check(m.name && m.text && m.judged && moneyOf({ money: m.key }).where && !/[{}]|undefined/.test([m.name, m.text, m.judged, ...m.units.flatMap((u) => [u.name, u.plural])].join(' ')), `currencies: ${m.key} has a gap in its words`);
  check(m.reach > 0 || m.key === 'ration', `currencies: how far ${m.key} is good is not said`);
  check(!m.coin || m.reach >= 50, `currencies: ${m.key} is struck, and is good no further than a bead`);
  check(cps.every((c, k) => c > 0 && (!k || c > cps[k - 1])), `currencies: the pieces of ${m.key} are not in order of worth`);
}
// Shell is money wherever there is water that a mussel can live in, salt or fresh, and nowhere else.
{
  const shells = CURRENCIES.filter((m) => m.stuff === 'shell');
  for (const k of ['river', 'lake', 'coast', 'swamp', 'wet', 'irrigation']) for (const m of shells) check(allowed(m, { [k]: 1 }) && m.from.some((f) => allowed(f, { [k]: 1 })), `currencies: no ${m.name} where there is ${k}`);
  for (const m of shells) check(!allowed(m, { desert: 1, dry: 1, hot: 1 }) && !allowed(m, { grass: 1, hills: 1 }), `currencies: ${m.name} with no water near`);
} asks('ranks', TABLES.ranks.ranks); asks('offences', TABLES.offences.offences); asks('joins', J); asks('people_names', TABLES.peopleNames);
asks('burial', TABLES.burial.rites); asks('shops', TABLES.shops); asks('establishments', TABLES.establishments); asks('strangers', TABLES.strangers); asks('fields', TABLES.fields.systems);
for (const [type, rows] of Object.entries(TABLES.labels.labels)) { asks(`labels ${type}`, rows); check(rows.some((r) => !r.needs) || type === 'tavern', `labels: nothing plain to call a ${type}`); }
for (const k of TABLES.kitchens.kitchens) check(TABLES.labels.labels.tavern.some((r) => (r.needs || []).some((n) => k.gives.includes(n))), `labels: nowhere to drink in the ${k.key} kitchen`);

// ---- What a heart and a home point at is there.
const faiths = keys(TABLES.faiths), habits = keys(TABLES.naming), packs = keys(TABLES.styles), forms = keys(TABLES.temples), drawn = TABLES.hearts.drawn;
for (const h of H) {
  for (const [c] of h.creeds) check(faiths.has(c), `hearts: ${h.key} leans to a faith that is not there (${c})`);
  for (const [n] of h.habits) check(habits.has(n), `hearts: ${h.key} names things in a way that is not there (${n})`);
  for (const m of h.marks || []) check(drawn[m], `hearts: ${h.key} leaves a mark that is not drawn (${m})`);
  check(h.realms.every((r) => /\{n\}/.test(r[0]) && r[1] && (!r[3] || r[3] === 'council')) && h.realms.length >= 3, `hearts: ${h.key} has a kind of realm with no name or no ruler`);
  check(h.domains.length >= 6 && h.signs.length >= 5 && h.looks.length >= 5 && h.bynames.length >= 5, `hearts: ${h.key} is short of words`);
  // Whatever a people of this heart lives by, there is something to be said of the two.
  for (const w of WAYS) check(J.some((j) => j.needs[0] === `heart:${h.key}` && allowed(j, plus({ [`heart:${h.key}`]: 1 }, (w.gives || []).map((g) => `life:${g}`))) && j.needs.flat().some((n) => n.startsWith('life:'))), `joins: nothing where ${h.key} meets ${w.key}`);
}
for (const h of TABLES.homes.homes) { for (const p of h.packs) check(packs.has(p), `homes: ${h.key} builds in ${p}`); check(forms.has(h.shapes.temple[0][0]), `homes: ${h.key} has no such temple`); }
check(new Set(J.map((j) => j.key)).size === J.length, 'joins: a key is used twice');

// ---- The words. No real people, title or place; and the lines of colour as their file says.
const REAL = /\b(sultan\w*|emir\w*|khan|khagan|shah|tsar\w*|jarl\w*|thane|shogun\w*|samurai|daimyo|raja\w*|satrap\w*|pharaoh|caliph\w*|viking\w*|norse|roman\w*|greek\w*|persian\w*|arab\w*|indian\w*|chinese|japan\w*|mongol\w*|russian\w*|egypt\w*|aztec\w*|inca|mali|celt\w*|turk\w*|pagoda|mosque|minaret|madrasa|yurt|pyramid|kremlin|agora|acropolis|sake|kumis|pulque|mead|god help|christ\w*|buddh\w*|hindu\w*|muslim\w*|jews?|jewish|bible|koran)\b/i;
const ours = ['hearts', 'homes', 'kitchens', 'arts', 'justice', 'labels', 'currencies', 'ranks', 'offences', 'joins', 'flavor', 'naming', 'peopleNames', 'ways', 'temples', 'faiths', 'burial', 'styles', 'strangers', 'establishments'];
for (const t of ours) {
  const walk = (x, path) => { if (typeof x === 'string') { const m = !/about|like$|_|\.(key|kind|forms|shapes)\b/.test(path) && x.match(REAL); check(!m, `${t}${path}: "${m && m[0]}" is somebody's`); } else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) walk(v, `${path}.${k}`); };
  walk(TABLES[t], '');
}
const F = TABLES.flavor, joinKeys = new Set(J.map((j) => `join:${j.key}`));
for (const [trait, by] of Object.entries(F.lines)) {
  check(given.has(trait) || joinKeys.has(trait), `flavor: "${trait}" is no trait`);
  for (const [kind, lines] of Object.entries(by)) {
    check(F.kinds.includes(kind) && Array.isArray(lines), `flavor: ${trait} has lines of no known kind (${kind})`);
    for (const l of lines) check(typeof l === 'string' && l.length <= 200 && /[.!?)'\u2019\u201d]$/.test(l) && !(l.replace(/\{(town|kin)\}/g, '').match(/[{}]/)), `flavor: ${trait}, ${kind}: "${l}"`);
  }
}

// ---- A great many kins made: no two alike, none short of anything, no real name in any.
const N = +process.argv[2] || 60, seen = new Set(), tally = {}, LANDS = [{ grass: 0.6, river: 1 }, { coast: 1, warm: 0.8, wet: 0.4 }, { cold: 0.9, forest: 1 }, { desert: 1, dry: 0.8, warm: 0.9, hot: 1 }, { hills: 1, high: 1, cold: 0.4 }, { forest: 1, wet: 0.7, warm: 0.4 }, { swamp: 1, wet: 0.8, river: 1 }, { dry: 0.7, grass: 0.6, warm: 0.5 }];
const from = {}, moneys = {}, forms2 = {};
let names = 0, real = 0, peoples = 0, most = 0;
for (let n = 0; n < N; n++) {
  const kins = makeKins(`check-${n}`, LANDS.map((land, k) => ({ at: [k * 10, (k * 7) % 5], land }))), used = {}, met = {}, rng = makeRng(`check-${n}:customs`);
  for (const q of Object.values(kins)) {
    const K = composeKin(q), T = q.tongue, all = [T.folk, ...T.women, ...T.men, ...T.houses, ...T.gods];
    names += all.length; real += all.filter(isReal).length;
    check(T.start.length >= 12 && new Set(T.end).size >= 9, `a tongue with too few sounds to name a country (${q.name}: ${T.start.length} beginnings)`);
    tally[q.heart] = (tally[q.heart] || 0) + 1;
    for (const w of rng.shuffle(WAYS.slice()).slice(0, 3)) {
      const land = rng.pick(LANDS), ctx = plus(plus(land, K.gives), w.gives), rec = {};
      const c = makeCustoms(rng, rec, q, ctx, used), joins = makeJoins(rng, plus(c, [`faith:${rng.pick(TABLES.faiths).key}`]), w.gives || [], met), parts = partsOf(rec, q);
      peoples++;
      check(joins.length >= 1, `${q.heart} and ${w.key} have nothing where they meet`);
      check(MONEY[rec.money] && rec.rank && rec.offence, `${q.heart} and ${w.key}: a people with no money, rank or manners`);
      for (const [x, k] of Object.entries(echoesOf(parts))) { most = Math.max(most, k); check(k <= TABLES.hearts.echoes, `a people leans ${k} times on ${x}`); }
      if (MONEY[rec.money].from) { const f = MONEY[rec.money].from.find((x) => x.key === rec.from); check(f && allowed(f, c), `${rec.money} got from a ${rec.from} that is not there`); from[rec.from] = (from[rec.from] || 0) + 1; }
      const mk = MONEY[rec.money]; moneys[mk.stuff || mk.key] = (moneys[mk.stuff || mk.key] || 0) + 1; if (mk.form) forms2[mk.form] = (forms2[mk.form] || 0) + 1;
      const make = [q.heart, q.home, q.kitchen, q.arts.join('+'), q.justice, w.key, rec.money, rec.shuns, rec.rank, rec.offence].join('|');
      check(!seen.has(make), `the same people twice: ${make}`); seen.add(make);
    }
  }
}
check(!real, `${real} of ${names} invented names are real ones`);
check(H.every((h) => tally[h.key]), `hearts never drawn: ${H.filter((h) => !tally[h.key]).map((h) => h.key).join(', ')}`);
for (const [w, want] of [['Kyoto', true], ['Odin', true], ['Fatima', true], ['Ramesses', false]]) if (want) check(isReal(w), `${w} is let through`);
console.log(`cultures: ${N} worlds' kins made, ${peoples} peoples, ${seen.size} of them different; ${names} names, ${real} real; hearts: ${Object.entries(tally).map(([k, n]) => `${k} ${n}`).join(', ')}`);
console.log(`money: ${Object.entries(moneys).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', ')}; shapes: ${Object.entries(forms2).map(([k, n]) => `${k} ${n}`).join(', ')}; shell from: ${Object.entries(from).map(([k, n]) => `${k} ${n}`).join(', ')}`);
const [h, m, o, j2] = [H.length, TABLES.homes.homes.length * TABLES.kitchens.kitchens.length, TABLES.arts.arts.length * (TABLES.arts.arts.length - 1) / 2, 12];
console.log(`ways to make a kin: ${(h * m * o * j2).toLocaleString('en-US')}; a people of it: ${(WAYS.length * CURRENCIES.length * 6 * TABLES.ranks.ranks.length * 12).toLocaleString('en-US')} more`);
for (const f of failures.slice(0, 60)) console.log(`FAIL ${f}`);
console.log(`${passed} checks passed, ${failures.length} failures`);
process.exit(failures.length ? 1 : 0);
