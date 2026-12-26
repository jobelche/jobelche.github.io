// Builds a few worlds and checks that the rules of the setting hold.
// Run with: node tests/run.mjs
import { cellAt } from '../js/gen/domains.js';
import { gateway, joined } from '../js/places/tracks.js';
import { groundAt, domainAt } from '../js/gen/settlements.js';
import { wayOverWater, sailCosts, waterOf as waterOfPlace, SEA as SEA_TABLE } from '../js/gen/sea.js';
import { roadReach } from '../js/gen/landways.js';
import { cellAt as domainCell } from '../js/gen/domains.js';
import { styleOf as styleOfPlace } from '../js/gen/styles.js';
import { defaultFaith as defaultFaithOf } from '../js/gen/faith.js';
import { countryAt } from '../js/gen/population.js';
import { nearestPlace } from '../js/gen/hexcrawl.js';
import { generateWorld } from '../js/gen/world.js';
import { generateCity, holdsKeep } from '../js/places/city.js';
import { generateBuilding } from '../js/places/building.js';
import { drawBuilding } from '../js/render/building.js';
import { backgroundsFor, jobsFor } from '../js/rules/jobs.js';
import { exploreHex } from '../js/gen/hexcrawl.js';
import { districtMap, dressMap, bareMap } from '../js/places/country.js';
import { viewOf, bareCity } from '../js/places/townview.js';
import { districtsOf } from '../js/places/districts.js';
import { storiesOf, rumoursFor, placeAt as placeAtStory } from '../js/gen/stories.js';
import { siteTown, hexPlace, placeItem } from '../js/places/townsite.js';
import { fieldsOverlap, fieldCorners, fieldOutline, segHitsField, FIELDS, fieldSystem, USE_KEYS } from '../js/places/fields.js';
import { riteOf } from '../js/gen/burial.js';
import { riverLines, nearestRiver } from '../js/gen/riverlines.js';
import { crossingKind } from '../js/gen/roadlines.js';
import { HEX, neighbors, hexAt } from '../js/gen/hexgrid.js';
import { makeTarns } from '../js/gen/tarns.js';
import { makeWater } from '../js/render/detailtile.js';
import { CULTURES, peoplesAt, customsOf } from '../js/gen/culture.js';
import { partsOf, echoesOf } from '../js/gen/kin.js';
import { isReal } from '../js/gen/tongue.js';
import { hubOf, purseOf } from '../js/gen/money.js';
import { TABLES, byKey } from '../js/gen/tables.js';
import { landTraits, allowed, plus } from '../js/gen/traits.js';
import { treeLand, SPECIES } from '../js/places/trees.js';
const treesSeen = new Set();
const PULL_KINDS = { water: ['warehouse', 'fishmonger', 'fisherhut', 'boatyard'], high: ['manor'], edge: ['farmhouse', 'hovel', 'woodcutter'], foul: ['workshop', 'hovel'], centre: ['shop', 'inn', 'guildhall'] };
const pullSeen = {}, soldiers = { near: [0, 0], far: [0, 0] };
import { PRODUCE } from '../js/gen/land.js';
import { PACKS, WALLS } from '../js/gen/styles.js';
import { TEMPLES } from '../js/gen/faith.js';
import { wallBlocks } from '../js/places/walls.js';
import { auditWorld } from '../js/sojourn/audit.js';
import { sojourn, FORMAT } from '../js/sojourn/sojourn.js';
import { journalText } from '../js/sojourn/journal.js';
import { MILES_PER_HEX, hexDistance } from '../js/gen/hexgrid.js';
import { YEAR_DAYS, calendarOf, dateOf } from '../js/gen/calendar.js';
import { TABLES as ALL_TABLES } from '../js/gen/tables.js';
const PRODUCE_ROWS = ALL_TABLES.produce;
import { seasonOf } from '../js/gen/hexcrawl.js';

let failures = 0;
const check = (ok, msg) => { if (!ok) { failures++; console.log('  FAIL', msg); } };

// ---- One land for every level: the checks below fail if a town map disagrees with its
// hex about where the water, the roads or the fields are.
const M = 1609.34;
const toLine = (x, y, pts) => {
  let b = Infinity;
  for (let k = 1; k < pts.length; k++) {
    const [ax, ay] = pts[k - 1], [bx, by] = pts[k], dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L2));
    b = Math.min(b, Math.hypot(x - ax - t * dx, y - ay - t * dy));
  }
  return b;
};
const rect = (b) => ({ x: b.cx, y: b.cy, w: b.w, h: b.h, rot: b.rot });
const ON_WATER = new Set(['watermill', 'noria', 'tidemill']); // these stand at the water's edge on purpose
// ---- Peoples, produce, names and walls come out of the tables under the rule of
// traits (DESIGN.md 10d, 10e): nothing may turn up where its table says it cannot.
const WAYS = byKey(TABLES.ways);
function checkPeoples(seed, w) {
  check(w.cultures.length >= 4, `${seed}: only ${w.cultures.length} peoples`);
  const names = new Set(), ways = new Set();
  for (const [key, p] of Object.entries(w.peoples)) {
    const C = CULTURES[key];
    check(C && C.name === p.name, `${seed}: people ${key} is not registered`);
    check(!names.has(p.name) && !ways.has(p.way), `${seed}: ${p.name} repeats a name or a way of life`);
    names.add(p.name); ways.add(p.way);
    check(WAYS[p.way] && PACKS[p.pack] && TABLES.naming.some((h) => h.key === p.habit), `${seed}: ${p.name} has a way, pack or habit that is in no table`);
    check(TABLES.homes.homes.find((h) => h.key === w.kins[p.family].home).packs.includes(p.pack), `${seed}: ${p.name} builds in ${p.pack}, which its kin does not know`);
    // A tent town needs a nomad people.
    if (PACKS[p.pack].gives.includes('build:tent')) check((WAYS[p.way].gives || []).includes('nomad'), `${seed}: ${p.name} live in tents but are no nomads`);
  }
  // What a people is made of (gen/kin.js): every part of it, no two peoples of one make, no
  // real tradition leant on more than twice, something said of where its traits meet, and
  // not a name that is really anybody's.
  const makes = new Set(), hearts = new Set();
  for (const q of Object.values(w.kins)) {
    check(!hearts.has(q.heart), `${seed}: two kins have the heart ${q.heart}`); hearts.add(q.heart);
    const T = q.tongue, real = [T.folk, ...T.women, ...T.men, ...T.houses, ...T.gods].filter(isReal);
    check(!real.length, `${seed}: the ${q.name} use real names: ${real.join(', ')}`);
    check(new Set([...T.women, ...T.men]).size === T.women.length + T.men.length, `${seed}: the ${q.name} have a given name twice`);
  }
  for (const [key, p] of Object.entries(w.peoples)) {
    const parts = partsOf(p, w.kins[p.family]), make = [p.family, p.way, p.money, p.rank, p.offence].join('|'), n = echoesOf(parts), cu = customsOf(key);
    check(parts.length >= 9, `${seed}: ${p.name} lack some of what a people is made of`);
    check(!makes.has(make), `${seed}: ${p.name} are made like another people`); makes.add(make);
    for (const [x, k] of Object.entries(n)) check(k <= TABLES.hearts.echoes, `${seed}: ${p.name} lean ${k} times on one real tradition (${x})`);
    check(cu && cu.joins.length >= 1, `${seed}: ${p.name} have nothing where their traits meet`);
  }
  {
    const real = [...w.settlements, ...w.ruins].map((x) => x.name).filter((x) => isReal(x));
    check(!real.length, `${seed}: ${real.length} places bear real names or words (${real.slice(0, 5).join(', ')})`);
    console.log(`${seed}: peoples: ${Object.values(w.kins).map((q) => `${q.name} (${q.heart})`).join(', ')}`);
  }
  // Money (gen/money.js): the more of the world comes through a town, the likelier it deals
  // in struck coin and the more foreign money it knows; no money is worth more further from
  // home than nearer; and struck metal is worth something anywhere it is not shunned.
  {
    const by = [[0, 0, 0], [0, 0, 0]];
    for (const s of w.settlements) {
      const v = styleOfPlace(w, s, CULTURES, (ck) => defaultFaithOf(ck, CULTURES)), h = hubOf(w, s), P = purseOf(w, s, v), C = CULTURES[s.culture];
      check(h >= 0 && h <= 1, `${seed}: ${s.name} is a crossroads to the amount of ${h}`);
      check(v.economy !== 'both' || (C.money && s.tier !== 'village'), `${seed}: ${s.name}, a ${s.tier}, has two moneys and only one of its own`);
      if (v.economy === 'gift' || v.economy === 'storehouse') { check(!P.rows.length && !P.metal.worth, `${seed}: money is worth something in ${s.name}, where nothing is sold`); continue; }
      for (const r of P.rows) check(r.key !== (C.coinage || {}).key && r.worth > 0 && r.worth <= 1, `${seed}: ${r.name} fetches ${r.worth} in ${s.name}`);
      if (s.kind || s.tier === 'fort') continue;
      const g = by[h >= 0.4 ? 1 : h < 0.1 ? 0 : -1];
      if (g) { g[0]++; if (['coin', 'both'].includes(v.economy)) g[1]++; g[2] += P.rows.length; }
    }
    const [deep, busy] = by.map(([n, coin, rows]) => [coin / Math.max(1, n), rows / Math.max(1, n)]);
    console.log(`${seed}: struck coin passes in ${Math.round(busy[0] * 100)}% of ${by[1][0]} busy places and ${Math.round(deep[0] * 100)}% of ${by[0][0]} out-of-the-way ones, which know ${busy[1].toFixed(1)} and ${deep[1].toFixed(1)} foreign moneys`);
    if (by[1][0] >= 8) check(busy[0] > deep[0] * 1.5 && busy[1] > deep[1], `${seed}: trade makes no difference to money (${busy.map((x) => x.toFixed(2))} against ${deep.map((x) => x.toFixed(2))})`);
  }
  for (const f of w.faiths) check(TEMPLES[f.form] && f.name && f.label, `${seed}: faith ${f.name} has no temple form`);
  // A place has the facts of its own ground: its kind of country is that of the spot it was
  // founded on, and it is by the sea, a lake or a river only if that lies within reach of
  // the spot (data/setting.json, founding.places.ground.water).
  {
    const wrong = w.settlements.filter((s) => s.at && s.biome !== groundAt(w, s.at, w.hexes[s.hex], s.tier).biome);
    check(!wrong.length, `${seed}: ${wrong.length} places are not of the country of their own ground (${wrong.slice(0, 3).map((s) => s.name).join(', ')})`);
    const far = w.settlements.filter((s) => s.at && s.coastal && !['village', 'town', 'city', 'capital'].some((t) => groundAt(w, s.at, w.hexes[s.hex], t).coastal));
    check(!far.length, `${seed}: ${far.length} places are said to be on the coast with no sea within reach of them (${far.slice(0, 3).map((s) => s.name).join(', ')})`);
    console.log(`${seed}: ground: ${w.settlements.filter((s) => s.biome !== w.hexes[s.hex].biome).length} of ${w.settlements.length} places stand in country unlike their hex's; ${w.settlements.filter((s) => s.coastal).length} on the coast`);
  }
  for (const s of w.settlements) {
    // (By the ground the place stands on, not its hex: gen/settlements.js, groundAt. A place
    // that has grown since reaches further for its water, so either reckoning will do.)
    const hx = w.hexes[s.hex], grounds = [groundAt(w, s.at, hx, s.tier), groundAt(w, s.at, hx, 'village')], ctxs = grounds.map(landTraits), g0 = grounds[0];
    for (const k of s.produce || []) {
      const e = PRODUCE[k];
      check(!!e, `${seed}: ${s.name} produces ${k}, which is in no table`);
      // (Forts and posts are given goats or game whatever the land; mining camps dig.)
      if (e && s.tier !== 'fort' && !s.kind) check(ctxs.some((ctx) => allowed(e, ctx)), `${seed}: ${s.name} (${g0.biome}, t ${g0.t.toFixed(2)}, m ${g0.m.toFixed(2)}) produces ${k}, which cannot grow there`);
    }
    check(CULTURES[s.culture] && w.peoples[s.culture], `${seed}: ${s.name} belongs to no people of this world`);
  }
}
const BAD_NAME = /Nameless|undefined|null|\{|\}|\|/;
function checkNames(tag, c) {
  for (const b of c.buildings) check(b.name && !BAD_NAME.test(b.name), `${tag}: a ${b.type} is called "${b.name}"`);
  for (const d of c.districts) check(d.name && !BAD_NAME.test(d.name), `${tag}: a district is called "${d.name}"`);
  check(new Set(c.districts.map((d) => d.name)).size === c.districts.length, `${tag}: two districts share a name`);
  c.buildings.forEach((b, k) => check(b.id === k, `${tag}: building ${k} has id ${b.id}`));
  if (c.underworld && c.underworld.front >= 0) check(!!c.buildings[c.underworld.front], `${tag}: the underworld's front is a building that is not there`);
  // A guild house is never named for the trade inside it.
  for (const b of c.buildings) if (b.type === 'guildhall') check(!/Bards|Thieves|Mages|Assassins/.test(b.name), `${tag}: guild house named "${b.name}"`);
}
const WALL_SPARES = new Set(['temple', 'keep', 'manor', 'guildhall', 'barracks', 'boatyard', 'watermill', 'tidemill', 'noria', 'cistern', 'stepwell', 'minehead']);
// A wall's measures (data/walls.json, data/setting.json "defences"): tallied over every
// world tried, to see that greater towns have the greater walls.
const WALLSIZE = { n: 0, ditched: 0, moats: 0, by: {} };
function checkWall(tag, c) {
  for (const [W, old] of [[c.wall, false], [c.innerWall, true]]) {
    if (!W) continue;
    const M = WALLS[W.material];
    check(!!M, `${tag}: wall of ${W.material}, which is in no table`);
    if (!M) continue;
    for (const g of W.gates) check(g.name && !BAD_NAME.test(g.name), `${tag}: a gate is called "${g.name}"`);
    check(W.gates.length > 0, `${tag}: ${W.bars ? 'bars' : W.citadel ? 'a citadel' : old ? 'an old wall' : 'a wall'} with no gate`);
    if (W.bars) { check(!W.runs.length && !W.towers.length, `${tag}: toll bars with a wall behind them`); continue; }
    // (An old wall kept inside a newer one has towers only at its corners and gates: one may be all.)
    check(W.runs.length > 0 && W.towers.length >= (old ? 1 : 2), `${tag}: wall with ${W.runs.length} stretches and ${W.towers.length} towers`);
    // Its measures are its kind's, between a small town's and a great city's; a town's own
    // wall has a ditch before it, an old wall and a citadel's have none; and a moat needs a river.
    const within = (v, [a, b]) => v >= Math.min(a, b) - 0.06 && v <= Math.max(a, b) + 0.06;
    check(within(W.T, M.thickness) && within(W.high, M.height) && within(W.towerR, M.towerSize), `${tag}: a ${M.key} wall ${W.T} m thick and ${W.high} m high, with towers of ${W.towerR} m`);
    check(W.top > 0 && W.top <= W.T, `${tag}: a wall ${W.T} m through at the foot and ${W.top} m at the top`);
    check(old || W.citadel ? !W.ditch : W.ditch > 0 && within(W.ditch, M.ditch.width) && W.berm > 0, `${tag}: ${old ? 'an old wall' : W.citadel ? 'a citadel' : 'a wall'} with a ditch of ${W.ditch} m`);
    check(!W.wet || (W.ditch > 0 && !!c.river), `${tag}: a moat with no river to fill it`);
    if (!old && !W.citadel) {
      const t = (WALLSIZE.by[M.key] = WALLSIZE.by[M.key] || []);
      t.push([c.settlement.pop, W.T, W.high, c.settlement.tier === 'fort']); WALLSIZE.n++; WALLSIZE.ditched += W.ditch > 0 ? 1 : 0; WALLSIZE.moats += W.wet ? 1 : 0;
    }
    check(M.key !== 'timber' || W.water.every((x) => x.kind === 'piles'), `${tag}: a palisade crosses water on something other than piles`);
    for (const x of W.water) check(x.kind !== 'arches' || x.w <= 46.5, `${tag}: arches ${x.w.toFixed(0)} m long`);
    // Nothing but the town's great buildings stands in the wall's way.
    const front = c.underworld && c.underworld.front >= 0 ? c.buildings[c.underworld.front] : null;
    const bl = wallBlocks(W, old ? { ...M, clear: -W.T / 4 } : M), inWay = c.buildings.filter((b) => b !== front && !b.estateHouse && !WALL_SPARES.has(b.type) && (old ? bl.disc(b.cx, b.cy, Math.min(b.w, b.h) * 0.25) : bl.rect(b.cx, b.cy, b.w, b.h, b.rot)));
    check(!inWay.length, `${tag}: ${inWay.length} buildings stand in the ${old ? 'old ' : ''}wall (${inWay.slice(0, 3).map((b) => b.type).join(', ')})`);
    // (A wall with a ditch takes more ground: a planned city's straight walls cannot go round the houses outside them.)
    check((W.cleared || 0) <= Math.max(12, c.buildings.length * 0.12), `${tag}: ${W.cleared} of ${c.buildings.length + (W.cleared || 0)} buildings cleared for the wall`);
  }
  check(!c.innerWall || (c.wall && c.wall.runs.length > 0), `${tag}: an old wall with no newer one round it`);
}
// How a place pays, where its strangers sleep, and what the census left standing
// (DESIGN.md 10f-10h).
const ECON = byKey(TABLES.economies), LODGE = byKey(TABLES.strangers), ESTS = byKey(TABLES.establishments);
const inRing = (pts, x, y) => { let c = false; for (let a = 0, b = pts.length - 1; a < pts.length; b = a++) { const [xa, ya] = pts[a], [xb, yb] = pts[b]; if ((ya > y) !== (yb > y) && x < ((xb - xa) * (y - ya)) / (yb - ya) + xa) c = !c; } return c; };
function checkCivics(tag, s, c, tally) {
  const v = s.style, n = (t) => c.buildings.filter((b) => b.type === t).length;
  check(v && ECON[v.economy] && LODGE[v.lodging] && TABLES.defences.some((d) => d.key === v.defence), `${tag}: civic choices that are in no table`);
  if (!v) return;
  const tier = s.kind ? 'other' : s.tier;
  for (const [what, k] of [['defence', c.defence], ['economy', v.economy], ['lodging', v.lodging]]) { tally[`${what} ${tier}`] = tally[`${what} ${tier}`] || {}; tally[`${what} ${tier}`][k] = (tally[`${what} ${tier}`][k] || 0) + 1; }
  // Armies need treasure: nothing bigger than a village runs on what neighbours remember.
  if (s.tier === 'capital' || s.tier === 'city' || s.tier === 'fort') check(['coin', 'both', 'goods', 'storehouse'].includes(v.economy), `${tag}: a ${s.tier} that pays by ${v.economy}`);
  if (v.economy === 'gift') {
    check(s.tier === 'village' && s.pop <= 300, `${tag}: a gift economy in a ${s.tier} of ${s.pop}`);
    if (!s.kind) check(n('shop') === 0 && n('inn') === 0, `${tag}: shops or inns where nothing is sold`);
  }
  if (v.economy === 'storehouse' && !s.kind) check(n('shop') === 0, `${tag}: shops under the storehouse`);
  for (const b of c.buildings) if (b.est) check(ESTS[b.est] && ESTS[b.est].type === b.type, `${tag}: a ${b.type} set up as ${b.est}`);
  // Where strangers may not sleep inside, no inn stands inside.
  const W = c.wall;
  if (v.lodging === 'outside' && W && !W.citadel && W.gates.length) {
    const inside = c.buildings.filter((b) => b.type === 'inn' && inRing(W.pts, b.cx, b.cy));
    check(!inside.length, `${tag}: ${inside.length} inns inside the gates of a town that lodges strangers outside`);
  }
  if (c.foreignQuarter >= 0) check(c.buildings.every((b) => b.type !== 'inn' || b.district === c.foreignQuarter) || c.buildings.filter((b) => b.district === c.foreignQuarter).length < 6, `${tag}: an inn outside the foreign quarter`);
}

// A town or village map against its hex: (hx0, hy0) is where the place stands in the hex, in miles.
// A town and its district's map can be sent to another thread and still tell the page all
// it asks (places/worker.js): as plain numbers they say what the town's own workings say.
const sentTowns = new WeakMap();
function checkSent(tag, c, hm, world) {
  if (!world || (sentTowns.get(world) | 0) >= 3) return;
  sentTowns.set(world, (sentTowns.get(world) | 0) + 1);
  let sent = null, land = null;
  try { sent = structuredClone(bareCity(c)); land = dressMap(world, structuredClone(bareMap(hm))); } catch (e) { check(false, `${tag}: cannot be sent between threads (${e.message})`); return; }
  check(!Object.values(sent).some((v) => typeof v === 'function') && sent.view && sent.buildings.length === c.buildings.length, `${tag}: the town sent between threads is not whole`);
  const V = sent.view;
  let wrong = 0;
  c.streets.forEach((st, si) => { if (st.kind === 'lane') return; for (let i = 1; i < st.pts.length; i++) {
    const mx = (st.pts[i - 1][0] + st.pts[i][0]) / 2, my = (st.pts[i - 1][1] + st.pts[i][1]) / 2, over = c.inRiver(mx, my, 2) && !c.inSea(mx, my);
    if (over !== V.spans.some((sp) => sp[0] === si && sp[1] === i)) wrong++;
  } });
  check(wrong === 0, `${tag}: ${wrong} street crossings differ in the town sent between threads`);
  const n = V.relief.n, B = c.B;
  for (const [i, j] of [[0, 0], [n >> 1, n >> 1], [n, 7], [33, n]]) if (Math.abs(V.relief.e[j * (n + 1) + i] - c.elevM(-B + i * (2 * B) / n, -B + j * (2 * B) / n)) > 1e-3) wrong++;
  check(wrong === 0, `${tag}: the ground's height differs in the town sent between threads`);
  check(!!V.wash === !!c.pullAt && (!V.wash || V.wash.built.some((v) => v > 0)), `${tag}: no built ground in the town sent between threads`);
  const b = sent.buildings.find((x) => x.type === 'house' && x.pulls && Object.keys(x.pulls).length);
  if (b) check(JSON.stringify(generateBuilding(b, sent, world).people) === JSON.stringify(generateBuilding(c.buildings[b.id], c, world).people), `${tag}: a household differs in the town sent between threads`);
  let off = 0;
  for (let k = 0; k < 400; k++) { const u = ((k * 37) % 200) / 100 * hm.RAD - hm.RAD, v = ((k * 91) % 200) / 100 * hm.RAD - hm.RAD; if (land.isWet(u, v) !== hm.isWet(u, v) || land.owns(u, v) !== hm.owns(u, v) || land.fertAt(u, v) !== hm.fertAt(u, v) || land.wetAt(u, v) !== hm.wetAt(u, v)) off++; }
  check(off === 0 && land.items.length === hm.items.length && land.fields.length === hm.fields.length, `${tag}: the district's map sent between threads answers differently (${off})`);
}
function checkTown(tag, c, hm, hx0, hy0) {
  // A town stands on ground it can be built on, and its people have houses: no more than a
  // quarter of them left to live beyond the plan. (The sojourner found a harbour town of a
  // thousand with fourteen houses, set on a cliff the district's own map had raised along
  // its shore: places/country.js, SHORE_FADE.)
  if (c.housing && c.settlement && c.settlement.pop > 200) check(c.housing.beyond <= c.settlement.pop * 0.25, `${tag}: ${c.housing.beyond} of ${c.settlement.pop} live beyond the plan (${c.housing.houses} houses)`);
  let wetB = 0, fieldB = 0, wetF = 0, stackF = 0;
  const outer = c.outerFields.map(rect), own = c.fields.map(rect);
  for (const b of c.buildings) {
    const r = rect(b);
    const pts = fieldCorners(r).concat([[b.cx, b.cy]]);
    if (!ON_WATER.has(b.type) && pts.some(([x, y]) => {
      const u = hx0 + x / M, v = hy0 + y / M;
      return c.inSea(x, y, 0) || hm.wetAt(u, v) || hm.rivers.some((rv) => toLine(u, v, rv.pts) < rv.w / 2 - 0.3 / M);
    })) wetB++;
    if (outer.some((f) => Math.abs(f.x - r.x) < 400 && fieldsOverlap(r, f, 2.5)) || own.some((f) => fieldsOverlap(r, f, 2.5))) fieldB++;
  }
  own.forEach((f, k) => {
    if (fieldCorners(f).concat([[f.x, f.y]]).some(([x, y]) => { const u = hx0 + x / M, v = hy0 + y / M; return c.inSea(x, y, 0) || hm.wetAt(u, v) || hm.rivers.some((rv) => toLine(u, v, rv.pts) < rv.w / 2); })) wetF++;
    if (own.some((g, j) => j > k && fieldsOverlap(f, g, 1.5)) || outer.some((g) => Math.abs(g.x - f.x) < 400 && fieldsOverlap(f, g, 1.5))) stackF++;
  });
  check(!wetB, `${tag}: ${wetB} buildings stand in water`);
  check(!fieldB, `${tag}: ${fieldB} buildings stand on fields`);
  check(!wetF, `${tag}: ${wetF} fields lie on water`);
  check(!stackF, `${tag}: ${stackF} fields overlap other fields`);
  const riverInView = hm.rivers.some((rv) => rv.pts.some(([u, v]) => Math.hypot((u - hx0) * M, (v - hy0) * M) < c.B * 0.9));
  check(!riverInView || c.river, `${tag}: the river through it is missing from its map`);
}
// The ground a place keeps for its dead (DESIGN.md 10r). A place whose people keep one
// has it on its map: on dry land, with nothing built on it but its own house, everything
// that stands on it inside it, outside the town wall, and (in a capital whose rite has a
// great tomb) with its founder's tomb. A fort and a camp have none.
const DEAD = { byTier: {}, rites: new Set(), open: 0, built: 0, none: 0 };
function checkGraves(tag, c, w) {
  const s = c.settlement, rite = riteOf(s.rite), g = c.graves;
  if (!rite) { check(!g, `${tag}: a burial ground with no rite`); return; }
  DEAD.rites.add(rite.key);
  if (rite.ground === false) { DEAD.none++; check(g && g.none && !g.marks, `${tag}: a ground for a people who keep none`); return; }
  const laid = !!(g && g.marks && g.marks.length > 0);
  check(laid, `${tag}: no burial ground laid out (${rite.label})`);
  if (!laid) return;
  rite.open ? DEAD.open++ : DEAD.built++;
  (DEAD.byTier[s.tier] = DEAD.byTier[s.tier] || []).push(g.marks.length);
  const G = { x: g.cx, y: g.cy, w: g.w, h: g.h, rot: g.rot }, cs = fieldCorners(G).concat([[g.cx, g.cy]]);
  check(!cs.some(([x, y]) => c.inWater(x, y, 0)), `${tag}: the burial ground lies in the water`);
  const on = c.buildings.filter((b) => !(g.house && b.id === g.house.id) && Math.hypot(b.cx - g.cx, b.cy - g.cy) < Math.hypot(g.w, g.h) / 2 + 40 && fieldsOverlap(rect(b), G, 1.5));
  check(!on.length, `${tag}: ${on.length} buildings stand on the burial ground (${on.slice(0, 2).map((b) => b.type).join(', ')})`);
  const gc = Math.cos(g.rot), gs = Math.sin(g.rot), inside = (x, y, pad) => Math.abs((x - g.cx) * gc + (y - g.cy) * gs) <= g.w / 2 + pad && Math.abs(-(x - g.cx) * gs + (y - g.cy) * gc) <= g.h / 2 + pad;
  const stray = g.marks.filter((m) => !inside(m[1], m[2], 0.6)).length;
  check(!stray, `${tag}: ${stray} of the things on the burial ground stand outside it`);
  check(!g.house || (c.buildings[g.house.id] && c.buildings[g.house.id].type === 'deadhouse' && inside(g.house.cx, g.house.cy, 0.5)), `${tag}: the house of the burial ground is not on it`);
  check(!!g.house === !!rite.house, `${tag}: the burial ground ${g.house ? 'has' : 'lacks'} a house its rite ${rite.house ? 'has' : 'lacks'}`);
  const W = c.wall;
  if (W && !W.bars && !W.citadel) check(!cs.some(([x, y]) => inRing(W.pts, x, y)), `${tag}: the burial ground lies inside the wall`);
  const overlapClose = c.fields.filter((f) => fieldsOverlap(rect(f), G, 0.5)).length;
  check(!overlapClose, `${tag}: ${overlapClose} of the town's closes lie on its burial ground`);
  const realm = s.realm >= 0 ? w.realms[s.realm] : null;
  if (rite.great && realm && realm.capital === s.id && realm.founder && !s.synthetic) check(g.great && g.great.who === realm.founder, `${tag}: a capital without its founder's tomb`);
  else check(!g.great, `${tag}: a great tomb where there is no founder to lie in it`);
}

// Barns and stables, and what a place's own closes are used for (DESIGN.md 10s). An
// outbuilding stands beside a building of a kind its own table gives it, within the reach
// that table allows, on ground of its own; a people whose table rules a kind out have none
// of it; nobody is counted as living in one. A close is an orchard, a vineyard or a paddock
// only where the place grows or keeps something that wants one, or where it is a stable's
// own paddock; and no close lies under the wall.
const YARDS = { places: 0, with: 0, kinds: {}, beside: {}, stablePaddocks: 0, uses: {}, closes: 0, labels: new Set() };
const OUT_TYPES = TABLES.buildings.filter((t) => t.beside), OUT_KEYS = new Set(OUT_TYPES.map((t) => t.key));
function checkYards(tag, c) {
  const s = c.settlement, known = (s.style && s.style.traits) || {};
  YARDS.places++;
  const outs = c.buildings.filter((b) => b.beside != null);
  if (outs.length) YARDS.with++;
  check(c.buildings.every((b) => !OUT_KEYS.has(b.type) || b.beside != null), `${tag}: a barn or stable that belongs to no house`);
  let wrong = 0, far = 0, onTop = 0, lived = 0, banned = 0;
  for (const b of outs) {
    const T = OUT_TYPES.find((t) => t.key === b.type), p = c.buildings[b.beside];
    if (!T || !p || p.beside != null || p.id >= b.id) { wrong++; continue; }
    YARDS.kinds[b.type] = (YARDS.kinds[b.type] || 0) + 1;
    YARDS.beside[`${b.type} by ${p.type}`] = (YARDS.beside[`${b.type} by ${p.type}`] || 0) + 1;
    if (b.label) YARDS.labels.add(b.label);
    if (!allowed(T, known)) banned++;
    if (!T.beside.some((r) => r.of.includes(p.type) && allowed(r, known))) wrong++;
    const reach = (Math.hypot(p.w, p.h) + Math.hypot(b.w, b.h)) / 2 + T.yard.gap[1] + Math.max(...T.yard.reach) + 1;
    if (Math.hypot(b.cx - p.cx, b.cy - p.cy) > reach) far++;
    if (c.buildings.some((o) => o !== b && Math.hypot(o.cx - b.cx, o.cy - b.cy) < 60 && fieldsOverlap(rect(b), rect(o), 0.4))) onTop++;
    if (b.households) lived++;
    check(b.name && !BAD_NAME.test(b.name), `${tag}: a ${b.type} is called "${b.name}"`);
  }
  check(!wrong, `${tag}: ${wrong} barns or stables beside a building their table does not give them`);
  check(!far, `${tag}: ${far} barns or stables stand farther from their house than their table allows`);
  check(!onTop, `${tag}: ${onTop} barns or stables stand on another building`);
  check(!lived, `${tag}: ${lived} barns or stables counted as somebody's home`);
  check(!banned, `${tag}: ${banned} outbuildings of a kind this people's table rules out`);
  // The closes.
  const wants = new Set((s.produce || []).map((k) => PRODUCE[k] && PRODUCE[k].plot && PRODUCE[k].plot.use).filter(Boolean));
  let unfit = 0, lost = 0, walled = 0;
  const W = c.wall && !c.wall.bars ? wallBlocks(c.wall, WALLS[c.wall.material]) : null;
  for (const f of c.fields) {
    YARDS.closes++;
    if (W && W.rect(f.cx, f.cy, f.w, f.h, f.rot)) walled++;
    if (!f.u) continue;
    YARDS.uses[f.u] = (YARDS.uses[f.u] || 0) + 1;
    if (!USE_KEYS.includes(f.u)) { unfit++; continue; }
    if (f.yard != null) {
      YARDS.stablePaddocks++;
      const st = c.buildings[f.yard], T = st && OUT_TYPES.find((t) => t.key === st.type);
      if (!T || !T.paddock || f.u !== T.paddock.use) lost++;
    } else if (!wants.has(f.u)) unfit++;
  }
  check(!unfit, `${tag}: ${unfit} closes kept as orchard, vineyard or paddock where nothing grown or kept there wants one`);
  check(!lost, `${tag}: ${lost} paddocks said to be a stable's that no stable has`);
  check(!walled, `${tag}: ${walled} closes lie under the wall`);
}

// The plan of a floor (render/building.js, data/plans.json). Every kind of building there
// is, of every shape, on every floor, is drawn without a fault on a pen that only counts
// what it is asked to draw; a floor of several rooms has the swing of at least one door
// drawn on it; and every material a wall is built of has its own hatching in the table,
// none left to "other".
const PLANS = { drawn: 0, floors: 0, doors: 0, kinds: new Set(), lays: {}, hatches: {} };
function countingPen() {
  const n = { arc: 0, fillText: 0, clip: 0, stroke: 0 };
  const pen = new Proxy({}, {
    get: (t, k) => (k === 'measureText' ? (text) => ({ width: String(text).length * 55 }) : k in t ? t[k] : (...a) => { if (k in n) n[k]++; }),
    set: (t, k, v) => { t[k] = v; return true; },
  });
  return { pen, n };
}
function checkPlans(tag, c, w) {
  const seen = new Set();
  for (const b of c.buildings) {
    const key = `${b.type}|${b.shape || 'rect'}`;
    if (seen.has(key)) continue;
    seen.add(key); PLANS.kinds.add(key);
    const d = generateBuilding(b, c, w), material = String((d.built && d.built.walls) || '').toLowerCase();
    const kind = TABLES.plans.walls.kinds.find((k) => k.of.some((x) => material.includes(x)));
    check(!!kind, `${tag}: no hatching in data/plans.json for a wall of "${material}"`);
    if (kind) PLANS.hatches[kind.hatch] = (PLANS.hatches[kind.hatch] || 0) + 1;
    d.floors.forEach((f, k) => {
      const { pen, n } = countingPen();
      let fault = null;
      try { drawBuilding(pen, b, d, k, { x: 0, y: 0, s: 40 }, { selRoom: f.rooms[0] }); } catch (e) { fault = e; }
      check(!fault, `${tag}: the plan of ${b.name} (${key}), ${f.name}, cannot be drawn: ${fault && fault.message}`);
      PLANS.drawn++; PLANS.floors++;
      const rect = f.rooms.filter((r) => r.kind !== 'sector' && !r.court);
      if (rect.length > 1 && f.shape !== 'round' && f.shape !== 'ring') { PLANS.doors += n.arc > 0 ? 1 : 0; check(n.arc > 0, `${tag}: ${b.name} (${key}), ${f.name}: ${rect.length} rooms and not one door`); }
      check(n.fillText >= 1, `${tag}: ${b.name} (${key}), ${f.name}: nothing is lettered on its plan`);
    });
  }
}

// The waterfront. A pier stands over the water with its foot on the shore; a boat floats,
// or lies drawn up on dry ground; nothing is built on either; and where the world's road
// crosses by ferry or ford the place has no bridge of its own.
const docks = { harbour: 0, wharf: 0, landing: 0, stage: 0, mooring: 0, piers: 0, boats: 0, ferries: 0, yards: 0 };
function checkDocks(tag, c) {
  const h = c.harbour, wet = (x, y, pad = 0) => c.inWater(x, y, pad);
  let badPier = 0, badBoat = 0, built = 0, hit = 0, strayBridge = 0;
  const box = (o) => ({ x: o.x, y: o.y, w: o.len, h: o.w, rot: o.a });
  for (const p of c.piers) {
    const cs = Math.cos(p.a), sn = Math.sin(p.a), L = p.len / 2;
    if (!wet(p.x + cs * (L - 1), p.y + sn * (L - 1)) || !wet(p.x, p.y, 3) || wet(p.x - cs * (L + 4), p.y - sn * (L + 4))) badPier++;
  }
  for (const b of c.boats) if (b.beached ? wet(b.x, b.y) : !wet(b.x, b.y)) badBoat++;
  const works = [...c.piers, ...c.boats].map(box);
  for (const o of c.buildings) { const r = rect(o); if (!ON_WATER.has(o.type) && works.some((q) => Math.abs(q.x - r.x) < 60 && fieldsOverlap(r, q, 0.5))) built++; }
  works.forEach((a, i) => works.forEach((b, j) => { if (j > i && fieldsOverlap(a, b, 0.2)) hit++; }));
  check(!badPier, `${tag}: ${badPier} piers do not run from the shore out over the water`);
  check(!badBoat, `${tag}: ${badBoat} boats are aground, or beached in the water`);
  check(!built, `${tag}: ${built} buildings stand on a pier or a boat`);
  check(!hit, `${tag}: ${hit} boats and piers overlap`);
  const xs = (c.settlement.crossings || []).filter((x) => Math.max(Math.abs(x.x), Math.abs(x.y)) < c.B * 0.9 && c.inRiver(x.x, x.y, 10));
  if (xs.length && !xs.some((x) => x.kind === 'bridge')) {
    for (const st of c.streets) for (let k = 1; k < st.pts.length; k++) {
      const mx = (st.pts[k - 1][0] + st.pts[k][0]) / 2, my = (st.pts[k - 1][1] + st.pts[k][1]) / 2;
      if (st.kind !== 'lane' && !st.road && c.inRiver(mx, my, -2) && !c.inSea(mx, my)) strayBridge++;
    }
    check(!strayBridge, `${tag}: a street bridges a river that the road crosses by ${xs[0].kind}`);
    if (xs.some((x) => x.kind === 'ferry')) check(c.ferries.length > 0, `${tag}: the road's ferry is missing from the map`);
  }
  if (h) {
    docks[h.kind]++; docks.piers += c.piers.length; docks.boats += c.boats.length;
    check(h.kind === 'mooring' ? c.boats.length > 0 : c.quays.length + c.piers.length + c.boats.length > 0, `${tag}: a ${h.kind} with nothing in it`);
  }
  docks.ferries += c.ferries.length; docks.yards += c.buildings.filter((b) => b.type === 'boatyard').length;
}
// A hex's own fields: no overlaps, none on water, none crossed by a road, track or river.
function checkHexFields(tag, hm) {
  let stack = 0, wet = 0, cut = 0;
  const F = hm.fields;
  for (let a = 0; a < F.length; a++) {
    const f = F[a];
    for (let b = a + 1; b < F.length; b++) if (Math.abs(f.x - F[b].x) < 0.5 && Math.abs(f.y - F[b].y) < 0.5 && fieldsOverlap(f, F[b], 0.002)) stack++;
    if (fieldOutline(f).concat([[f.x, f.y]]).some(([x, y]) => hm.wetAt(x, y))) wet++;
    const lines = hm.roads.map((r) => r.pts).concat(hm.tracks, hm.rivers.map((r) => r.pts));
    if (lines.some((pts) => { for (let k = 1; k < pts.length; k++) if (segHitsField(pts[k - 1][0], pts[k - 1][1], pts[k][0], pts[k][1], f, 0)) return true; return false; })) cut++;
  }
  // Fields and farms are only where the ground is fertile (a little slack at the edges).
  const poor = F.filter((f) => hm.fertAt(f.x, f.y) < 0.3).length;
  const lost = hm.items.filter((it) => it.kind === 'farm' && !it.rough && hm.fertAt(it.x, it.y) < 0.3).length;
  check(!poor, `${tag}: ${poor} fields lie on poor ground`);
  check(!lost, `${tag}: ${lost} farms stand on poor ground`);
  check(hm.items.filter((it) => it.kind === 'farm').length <= 152, `${tag}: too many farms (${hm.items.filter((it) => it.kind === 'farm').length})`);
  check(!stack, `${tag}: ${stack} pairs of fields overlap`);
  check(!wet, `${tag}: ${wet} fields lie on water`);
  check(!cut, `${tag}: ${cut} fields are crossed by a road, track or river`);
  // Fields are not all square (DESIGN.md 10q): each belongs to a field system of the
  // table, a shaped one has a true outline (convex, so the tests above hold for it), and
  // the hex says how it is farmed.
  const convex = (P) => { let sg = 0; for (let k = 0; k < P.length; k++) { const a = P[k], b = P[(k + 1) % P.length], c = P[(k + 2) % P.length], cr = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]); if (Math.abs(cr) < 1e-12) continue; if (sg && (cr > 0) !== (sg > 0)) return false; sg = cr > 0 ? 1 : -1; } return sg !== 0; };
  const odd = F.filter((f) => !FIELDS.systems[f.k] || (f.poly && (f.poly.length < 3 || !convex(f.poly)))).length;
  check(!odd, `${tag}: ${odd} fields have no system, or an outline that is not a simple convex shape`);
  if (F.length) check(hm.farming && fieldSystem(hm.farming.main) && hm.farming.used.length > 0 && hm.farming.used.every((u) => fieldSystem(u.key)), `${tag}: the district does not say how it is farmed`);
  SHAPES.fields += F.length; SHAPES.shaped += F.filter((f) => f.poly).length;
  for (const u of (hm.farming && hm.farming.used) || []) SHAPES.systems.add(u.key);
}
const SHAPES = { fields: 0, shaped: 0, systems: new Set() };

// ---- Roads. A road keeps to one bank of a river and crosses where there is a crossing;
// it never runs along in the water; the empire's roads are straight and everyone else's
// wander; and what stands at each crossing is what its traffic would pay for.
const MI = 12 / (HEX * Math.sqrt(3));
function checkRoads(seed, w) {
  const lines = riverLines(w.terrain, seed);
  const hash = new Map(), key = (ix, iy) => iy * 4096 + ix;
  lines.forEach((r, ri) => { for (let k = 1; k < r.pts.length; k++) { const a = r.pts[k - 1], b = r.pts[k]; for (let iy = Math.floor(Math.min(a[1], b[1])); iy <= Math.floor(Math.max(a[1], b[1])); iy++) for (let ix = Math.floor(Math.min(a[0], b[0])); ix <= Math.floor(Math.max(a[0], b[0])); ix++) { const q = key(ix, iy); if (!hash.has(q)) hash.set(q, []); hash.get(q).push([a[0], a[1], b[0], b[1], ri]); } } });
  const X = w.crossings || [];
  let weave = 0, wade = 0, lost = 0, miles = 0;
  const weaves = [], waded = new Map();
  const turn = { imperial: [0, 0], other: [0, 0] };
  for (const r of w.roads) {
    if (!r.pts) continue;
    let len = 0, lastAt = -99, lastLine = -1;
    for (let k = 1; k < r.pts.length; k++) {
      const [ax, ay] = r.pts[k - 1], [bx, by] = r.pts[k], d = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.ceil(d / 0.15)), rx = bx - ax, ry = by - ay;
      // Every place the road's line cuts a river's line.
      const hits = [];
      for (let iy = Math.floor(Math.min(ay, by)); iy <= Math.floor(Math.max(ay, by)); iy++) for (let ix = Math.floor(Math.min(ax, bx)); ix <= Math.floor(Math.max(ax, bx)); ix++) for (const [cx, cy, dx, dy, ri] of hash.get(key(ix, iy)) || []) {
        const sx = dx - cx, sy = dy - cy, den = rx * sy - ry * sx;
        if (Math.abs(den) < 1e-12) continue;
        const t = ((cx - ax) * sy - (cy - ay) * sx) / den, u = ((cx - ax) * ry - (cy - ay) * rx) / den;
        if (t >= 0 && t < 1 && u >= 0 && u < 1 && !hits.some((h) => h.ri === ri && Math.abs(h.t - t) < 1e-9)) hits.push({ t, ri });
      }
      for (const h of hits.sort((p, q) => p.t - q.t)) {
        const x = ax + rx * h.t, y = ay + ry * h.t, at = len + d * h.t;
        if (!X.some((c) => Math.hypot(c.x - x, c.y - y) < 0.3)) lost++;
        // Over the same river again within eight miles (counted once a place, however many roads share the line).
        if (h.ri === lastLine && (at - lastAt) * MI < 8 && !weaves.some((q) => Math.hypot(q[0] - x, q[1] - y) < 2)) { weave++; weaves.push([x, y]); }
        lastAt = at; lastLine = h.ri;
      }
      const halts = (r.stops || []).map((id) => w.settlements[id]).filter((h2) => h2 && h2.x != null);
      for (let q = 0; q < n; q++) {
        const x = ax + (rx * (q + 0.5)) / n, y = ay + (ry * (q + 0.5)) / n, nr = nearestRiver(lines, x, y, 1);
        // In the water away from any crossing (and away from the road's own ends and the places it goes through, where a riverside place stands at the water's edge).
        if (nr.r && nr.d < nr.r.w / 2 / (MI * 1609.34) && !X.some((c) => Math.hypot(c.x - x, c.y - y) < 0.6) && Math.min(Math.hypot(x - r.pts[0][0], y - r.pts[0][1]), Math.hypot(x - r.pts[r.pts.length - 1][0], y - r.pts[r.pts.length - 1][1])) > 0.4 && !halts.some((h2) => Math.hypot(h2.x - x, h2.y - y) < 0.4)) { const spot = `${Math.round(x * 4)},${Math.round(y * 4)}`, whose = waded.get(spot) || r; waded.set(spot, whose); if (whose === r) wade += d / n; } // (a stretch many roads share is counted for one of them)
      }
      if (k > 1) { const a0 = Math.atan2(ay - r.pts[k - 2][1], ax - r.pts[k - 2][0]), a1 = Math.atan2(by - ay, bx - ax); let da = Math.abs(a1 - a0); if (da > Math.PI) da = 2 * Math.PI - da; turn[r.ancient ? 'imperial' : 'other'][0] += da * 57.3; }
      turn[r.ancient ? 'imperial' : 'other'][1] += d * MI;
      len += d;
    }
    miles += len * MI;
  }
  check(weave <= Math.max(8, w.crossings.length * 0.2), `${seed}: roads weave across the same river at ${weave} places`);
  check(wade < 1, `${seed}: ${(wade * MI).toFixed(1)} miles of road run in a river`);
  check(lost === 0, `${seed}: ${lost} river crossings have nothing built at them`);
  if (turn.imperial[1] > 50) check(turn.imperial[0] / turn.imperial[1] < 9, `${seed}: imperial roads are not straight (${(turn.imperial[0] / turn.imperial[1]).toFixed(1)} degrees a mile)`);
  check(turn.other[0] / turn.other[1] > 12, `${seed}: ordinary roads run too straight (${(turn.other[0] / turn.other[1]).toFixed(1)} degrees a mile)`);
  check(X.length > 5, `${seed}: hardly any river crossings (${X.length})`);
  for (const c of X) {
    check(['bridge', 'ford', 'ferry', 'ruin'].includes(c.kind) && c.kind === crossingKind(c), `${seed}: a crossing at ${c.x},${c.y} is a ${c.kind}, which its traffic does not explain`);
    if (c.kind === 'ford') check(c.w <= 45, `${seed}: a ford over a river ${c.w} m wide`);
    if (c.kind === 'bridge' && !c.state && !c.military) check(c.traffic >= 20, `${seed}: a bridge at ${c.x},${c.y} for ${c.traffic} travellers a day`);
  }
  return { weave, crossings: X.length, bridges: X.filter((c) => c.kind === 'bridge').length, miles: Math.round(miles) };
}
// The lanes of a hex: each runs from a place to a way that is already there, bends with
// the ground, keeps out of the water, and wades a river only at a ford of its own.
function checkLanes(tag, hm, world = null) {
  let straight = 0, wet = 0, adrift = 0, wide = 0;
  const seg = (x, y, pts) => toLine(x, y, pts);
  // (A lane may end at the district's bound, where it passes to the next: places/tracks.js, gateway.)
  const gates = world ? districtsOf(world).list[hm.d].nb.map((n) => gateway(world, n, hm.d)).filter(Boolean).map((g) => [(g[0] - hm.x) * 12 / (HEX * Math.sqrt(3)), (g[1] - hm.y) * 12 / (HEX * Math.sqrt(3))]) : [];
  hm.tracks.forEach((t, ti) => {
    let len = 0;
    for (let k = 1; k < t.length; k++) len += Math.hypot(t[k][0] - t[k - 1][0], t[k][1] - t[k - 1][1]);
    if (len > 0.6 && t.length < 4) straight++;
    if (t.slice(1, -1).some(([x, y]) => hm.wetAt(x, y))) wet++;
    const [ex, ey] = t[t.length - 1];
    const onWay = (hm.main && Math.hypot(hm.main.x - ex, hm.main.y - ey) < 0.1) || hm.roads.some((r) => seg(ex, ey, r.pts) < 0.1) || hm.tracks.some((o, oi) => oi !== ti && seg(ex, ey, o) < 0.02)
      || hm.items.some((it) => it.seed && Math.hypot(it.x - ex, it.y - ey) < 0.02) || gates.some((g) => Math.hypot(g[0] - ex, g[1] - ey) < 0.05);
    if (!onWay) adrift++;
  });
  for (const f of hm.fords || []) if (f.w > 45 && f.kind !== 'ferry') wide++;
  check(!straight, `${tag}: ${straight} lanes run dead straight`);
  check(!wet, `${tag}: ${wet} lanes run through water`);
  check(!adrift, `${tag}: ${adrift} lanes lead nowhere`);
  check(!wide, `${tag}: ${wide} lanes wade a river too wide to wade`);
  const places = hm.items.filter((it) => it.seed && it.kind !== 'farm');
  // (Forty to a hex of 125 square miles, and in that measure to a district, which may be twice
  // as large: a rich one of 250 square miles with 46 is less crowded than a hex with 25.)
  let own = 0;
  for (let y = -hm.RAD; y <= hm.RAD; y += 0.8) for (let x = -hm.RAD; x <= hm.RAD; x += 0.8) if (hm.owns(x, y)) own += 0.64;
  check(places.length <= Math.max(40, own * 40 / 125), `${tag}: ${places.length} villages and hamlets in ${Math.round(own)} square miles`);
  // Every village has the land to feed it within a walk.
  for (const it of places) if (it.kind === 'village') check(it.pop >= 120 && it.pop <= 500, `${tag}: a village of ${it.pop}`);
}

// ---- The audit and the sojourner (DESIGN.md 10l, 10m, 10n). Everything the traveller
// found has been mended, so no check may count anything, in any world: what the tables
// rule out stays ruled out, and what the chronicle, the calendar, the claims of realms,
// the ways by sea and the census of houses now settle stays settled. (A check listed in
// OPEN is known to count something still, and is only reported.)
const OPEN = new Set([]);
function checkAudit(tag, audit) {
  for (const c of audit.checks) if (!OPEN.has(c.id)) check(c.count === 0, `${tag}: ${c.what}: ${c.count} (${c.examples.slice(0, 2).join('; ')})`);
}
// The sojourner sets out from home and comes back to it, walks hex to hex without a
// break, stops in every town of the mainland, takes the years he is given, and brings
// back a record that can be told as a journal and saved as JSON.
function checkSojourner(seed, w) {
  const r = sojourn(w), at = (rec) => w.hexes.find((h) => h.col === rec.at[0] && h.row === rec.at[1]);
  check(r.format === FORMAT && r.seed === seed, `${seed}: the sojourner's record is not marked as one`);
  check(r.stops.length >= 3 && r.stops[0].kind === 'home' && r.stops[r.stops.length - 1].kind === 'home' && r.stops[0].name === r.stops[r.stops.length - 1].name, `${seed}: the sojourner does not come home`);
  check(r.legs.length === r.stops.length - 1, `${seed}: ${r.legs.length} legs between ${r.stops.length} stops`);
  let broken = 0;
  r.legs.forEach((leg, k) => {
    let last = at(r.stops[k]);
    for (const rec of leg.hexes) { const h = at(rec); if (!h || h.water || hexDistance(last.i, h.i) !== 1) broken++; last = h || last; }
    if (leg.hexes.length && (last.col !== r.stops[k + 1].at[0] || last.row !== r.stops[k + 1].at[1])) broken++;
    if (leg.miles !== leg.hexes.length * MILES_PER_HEX) broken++;
  });
  check(!broken, `${seed}: the sojourner's path breaks at ${broken} places`);
  // What a place produces is told as what becomes of it (DESIGN.md 10o): a line for each
  // thing, with nothing left blank; a mill named only where there is one; and the rest
  // going to a market town that exists.
  const told = r.stops.filter((x) => x.facts && x.facts.produce);
  check(told.length > 0 && told.every((x) => x.facts.produce.length >= x.facts.produces.length && x.facts.produce.every((line) => line && !/[{}]/.test(line) && !/; ;|: \./.test(line))), `${seed}: a produce line is missing or has a blank in it`);
  check(told.every((x) => !x.facts.produce.some((line) => /ground at the|husked at the/.test(line)) || x.facts.counts.mills > 0), `${seed}: grain is said to be ground at a mill in a place that has none`);
  check(PRODUCE_ROWS.every((p) => p.chain && p.chain.steps.length && p.chain.sent), `${seed}: a kind of produce has no chain`);
  const towns = w.settlements.filter((s) => ['capital', 'city', 'town'].includes(s.tier)), seen = new Set(r.stops.filter((x) => x.facts && x.facts.counts).map((x) => x.name));
  const missed = towns.filter((s) => !seen.has(s.name) && !r.plan.unreached.includes(s.name));
  check(!missed.length, `${seed}: the sojourner passes by ${missed.map((s) => s.name).join(', ')}`);
  const budget = r.plan.rules.years * r.plan.rules.daysInYear;
  check(r.totals.walkingDays > budget || Math.abs(r.totals.days - budget) < 6, `${seed}: the journey takes ${r.totals.days} days, not ${budget}`);
  check(r.stops.every((x) => !x.facts || !x.facts.counts || (x.facts.ruledBy.who && x.facts.patron.name && x.facts.houses.length > 0)), `${seed}: a town's page was copied out without its ruler, its patron or its houses`);
  check(JSON.parse(JSON.stringify(r)).stops.length === r.stops.length && journalText(r).includes('home again'), `${seed}: the record does not save, or does not tell as a journal`);
  checkAudit(`${seed} (sojourner)`, r.audit);
  console.log(`${seed}: the sojourner walked ${r.totals.miles} miles in ${r.totals.walkingDays} days (${r.totals.days} in all), ${r.totals.towns} towns, ${r.totals.ruins} ruins; ${r.audit.flawed} kinds of contradiction left: ${r.audit.checks.filter((c) => c.count).map((c) => c.id).join(', ')}`);
}

let walked = false;
for (const seed of process.argv.slice(2).length ? process.argv.slice(2) : ['test', 'dune', 'amber-oak-3', 'x']) {
  const t0 = Date.now();
  const w = generateWorld(seed);
  const ms = Date.now() - t0;
  const S = w.settlements;
  for (const pr of w.check.problems) check(false, `${seed}: ${pr}`);
  // ---- What fifty walked worlds found (DESIGN.md, 10ae), held here for every world.
  {
    const S = w.settlements;
    // No two places of one name; a second of a name is told apart by a word (data/names.json).
    check(new Set(S.map((x) => x.name)).size === S.length, `${seed}: two places share a name`);
    // A tale is told only of a place it fits, as the place stands when the world is finished.
    for (const x of S) {
      if (!x.legend) continue;
      const tale = ALL_TABLES.fsg.background_flavor.find((r) => r.key === x.legend.key);
      check(!tale || allowed(tale, styleOfPlace(w, x, CULTURES, (ck) => defaultFaithOf(ck, CULTURES)).traits), `${seed}: the tale "${x.legend.key}" is told of ${x.name}, which it does not fit`);
    }
    // A town has its water settled before the world is checked, not handed to it at the last.
    check(!w.check.fixed.some((f) => /cistern/.test(f)), `${seed}: a town was given its water only at the last check`);
    // A boom town's cause is one its ground has.
    for (const x of S) if (x.boom && /river/.test(x.boom.reason)) check(x.river || w.hexes[x.hex].river, `${seed}: ${x.name} booms on "${x.boom.reason}" and has no river`);
    // A fort is fed by a road that keeps to its own realm's land: asked of the land.
    const D = w.domains;
    for (const f of S) {
      if (f.tier !== 'fort' || !(f.parent >= 0)) continue;
      const reached = roadReach(w, f.at, (x, y) => { const r = D.realm[domainCell(D, x, y)]; return !(r >= 0 && r !== f.realm); });
      check(reached(S[f.parent].at), `${seed}: the fort ${f.name} is fed from ${S[f.parent].name} through another realm's land`);
    }
    // A port within a leg's sail of another, by water, has a way by sea.
    const ports = S.filter((x) => x.harbour === 'sea' && ['capital', 'city', 'town'].includes(x.tier)), sailing = new Set((w.seaRoutes || []).flatMap((r) => [r.a, r.b]));
    for (const p of ports) {
      if (sailing.has(p.id) || waterOfPlace(w, p) < 0) continue;
      const near = sailCosts(w, p, ports.filter((o) => o !== p && waterOfPlace(w, o) === waterOfPlace(w, p)), SEA_TABLE.maxLeg).some((c) => c <= SEA_TABLE.maxLeg);
      check(!near, `${seed}: the port ${p.name} has no way by sea, with another port within a leg's sail`);
    }
  }
  checkPeoples(seed, w);
  if (w.check.fixed.length) console.log(`  mended: ${w.check.fixed.join('; ')}`);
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
  // ---- Storylines (gen/stories.js): the realm's news, the threads, and the talk of the
  // taverns all point at real things of this world, and are the same whoever asks.
  {
    const ST = storiesOf(w), again = storiesOf({ ...w });
    const placeOk = (p) => p && (p.kind === 'town' ? !!w.settlements[p.id] && w.settlements[p.id].name === p.name : p.kind === 'ruin' ? !!w.ruins[p.id] && w.ruins[p.id].name === p.name : p.kind === 'hex' && !!w.hexes[p.id] && !w.hexes[p.id].water);
    const whole = (t) => typeof t === 'string' && t.length > 12 && !/[{}]|undefined|null|NaN/.test(t);
    check(JSON.stringify(ST.events) === JSON.stringify(again.events) && JSON.stringify(ST.threads) === JSON.stringify(again.threads), `${seed}: the storylines differ when asked for twice`);
    for (const r of w.realms) check(ST.events.some((e) => e.realm === r.id), `${seed}: nothing is happening now in ${r.name}`);
    for (const e of ST.events) {
      check(whole(e.text) && e.talk.every(whole) && e.garbled.every(whole), `${seed}: the news "${e.title}" has a line not filled in: ${e.text}`);
      check(e.where.length > 0 && e.where.every(placeOk), `${seed}: the news "${e.title}" is of no real place`);
      for (const p of e.where) if (p.kind === 'town') check(e.text.includes(p.name) || e.talk.some((t) => t.includes(p.name)), `${seed}: the news "${e.title}" does not name ${p.name}, where it is`);
    }
    check(ST.threads.length >= Math.min(ALL_TABLES.stories.threads.least, w.settlements.length >> 3), `${seed}: only ${ST.threads.length} threads in the world`);
    for (const t of ST.threads) {
      check(whole(t.hook) && t.steps.every((x) => whole(x.text)), `${seed}: the thread "${t.title}" has a line not filled in`);
      check(t.steps.length >= 3 && t.steps.every((x) => placeOk(x.place)), `${seed}: the thread "${t.title}" has a step in no real place`);
      check(new Set(t.steps.map((x) => `${x.place.kind}:${x.place.id}`)).size >= 3, `${seed}: the thread "${t.title}" does not go through three different places`);
      const reach = Math.max(...t.steps.map((x) => { const a = placeAtStory(w, t.steps[0].place), b = placeAtStory(w, x.place); return Math.hypot(a[0] - b[0], a[1] - b[1]) * 12 / (HEX * Math.sqrt(3)); }));
      check(reach > 3, `${seed}: the thread "${t.title}" never leaves its first place`);
    }
    // (A thread that comes back to a place is one thread there; no two threads open with the
    // same words; and no tale is told twice while another that would fit is untold.)
    for (const M of [ST.byTown, ST.byHex]) for (const [id, e] of M) check(new Set(e.steps.map((x) => x.thread)).size === e.steps.length, `${seed}: a thread is noted twice at ${id}`);
    check(new Set(ST.threads.map((t) => t.hook)).size === ST.threads.length, `${seed}: two threads open with the same words`);
    check(new Set(ST.threads.map((t) => t.key)).size >= Math.min(ST.threads.length, 7), `${seed}: only ${new Set(ST.threads.map((t) => t.key)).size} kinds of thread among ${ST.threads.length}`);
    const starts = ST.threads.map((t) => `${t.steps[0].place.kind}:${t.steps[0].place.id}`);
    check(new Set(starts).size === starts.length, `${seed}: two threads begin in the same place`);
    for (const [id, e] of ST.byTown) check(!!w.settlements[id] && (e.events.length || e.steps.length), `${seed}: the storylines are noted at a town that is not there`);
    // What is said in every town.
    const tally = { true: 0, half: 0, false: 0, gossip: 0 }, kinds = {};
    let none = 0, said = 0;
    for (const s of w.settlements) {
      const l = rumoursFor(w, s), most = ALL_TABLES.stories.rumours.count[s.kind ? 'other' : s.tier] || ALL_TABLES.stories.rumours.count.other;
      if (!l.length) none++;
      check(l.length <= most, `${seed}: ${s.name} hears ${l.length} rumours, more than a place of its size does`);
      check(new Set(l.map((r) => r.text)).size === l.length, `${seed}: ${s.name} hears the same thing twice`);
      for (const r of l) {
        said++; tally[r.truth]++; kinds[r.kind] = (kinds[r.kind] || 0) + 1;
        check(whole(r.text) && (r.truth === 'true' || whole(r.really)), `${seed}: a rumour at ${s.name} is not filled in: ${r.text} / ${r.really}`);
        check(!r.link || placeOk(r.link), `${seed}: a rumour at ${s.name} points at no real place`);
        check(!r.link || r.link.kind !== 'town' || r.link.id !== s.id, `${seed}: a rumour at ${s.name} points to ${s.name} itself`);
        // (An army that "never went home" is not camped in its own country.)
        const camp = r.text.match(/^The (.+) never went home after .* a day past (.+) and waiting/), at = camp && w.settlements.find((x) => x.name === camp[2]);
        if (at && at.realm >= 0) check(!w.realms[at.realm].name.includes(camp[1]), `${seed}: at ${s.name} the ${camp[1]} is said to be camped away from home, in its own country`);
        check(!/ is dear here| ended as | over (heirs|herds|faith|sea|mines|river),/.test(r.text + r.really), `${seed}: a rumour at ${s.name} is badly put: ${r.text} ${r.really}`);
        check(r.kind !== 'feud', `${seed}: ${s.name} hears of its quarters before it has been laid out`);
        // (What is true names the real thing, where it really is.)
        if (r.truth === 'true' && (r.kind === 'ruin' || r.kind === 'short') && r.link) {
          const at = placeAtStory(w, r.link), d = Math.hypot(at[0] - s.x, at[1] - s.y) * 12 / (HEX * Math.sqrt(3)), m = r.text.match(/(\d+) miles/);
          check(r.text.includes(r.link.name), `${seed}: a true rumour at ${s.name} does not name ${r.link.name}`);
          if (m) check(Math.abs(+m[1] - d) <= 3, `${seed}: a true rumour at ${s.name} puts ${r.link.name} ${m[1]} miles off; it is ${d.toFixed(0)}`);
        }
      }
    }
    check(none <= w.settlements.length * 0.1, `${seed}: ${none} places hear nothing at all`);
    check(tally.true > 0 && tally.half + tally.false > 0 && tally.true > tally.false, `${seed}: what is said is not a mix of true and false (${JSON.stringify(tally)})`);
    check(Object.keys(kinds).length >= 5, `${seed}: only ${Object.keys(kinds).length} kinds of thing are said`);
    console.log(`  ${seed}: ${ST.events.length} things happening now, ${ST.threads.length} threads (${[...new Set(ST.threads.map((t) => t.key))].length} kinds), ${said} rumours ${JSON.stringify(tally)} of ${Object.keys(kinds).length} kinds`);
  }
  let buildings = 0, jobs = 0, places = 0;
  const walls = {}, civics = {};
  const DG = districtsOf(w);
  const hexes = new Map(), getHex = (j) => { if (!hexes.has(j)) hexes.set(j, districtMap(w, j)); return hexes.get(j); };
  for (const s of S) {
    // Towns are built the way the app builds them: on the land of their district.
    const hm = getHex(DG.of(s));
    const mine = placeItem(hm, s);
    check(!!mine, `${seed}: ${s.name} is missing from its district's map`);
    if (!mine) continue;
    check(!hm.isWet(mine.x, mine.y), `${seed}: ${s.name} sits in water on its district's map`);
    // A place the world's roads lead to stands on those roads.
    if (s.exits && s.exits.length && hm.roads.length) check(Math.min(...hm.roads.map((r) => toLine(mine.x, mine.y, r.pts))) * M < 40, `${seed}: ${s.name} is off its own road`);
    const c = generateCity(siteTown(s, hm, w, getHex));
    checkTown(`${seed}: ${s.name}`, c, hm, mine.x, mine.y);
    // (A castle is where the map of the world says one is, and in no other town.)
    if (['capital', 'city', 'town'].includes(s.tier)) check(holdsKeep(s) === c.buildings.some((b) => b.type === 'keep'), `${seed}: ${s.name} ${holdsKeep(s) ? 'should have a castle and has none' : 'has a castle nobody knows of'}`);
    checkSent(`${seed}: ${s.name}`, c, hm, w);
    { // No two houses of business, shrines or halls of one town share a name.
      const seen = new Map(); let twice = 0, ex = '';
      for (const b of c.buildings) if (['inn', 'tavern', 'shop', 'shrine', 'temple', 'guildhall'].includes(b.type) && b.name) { if (seen.has(b.name)) { twice++; ex = b.name; } seen.set(b.name, 1); }
      check(!twice, `${seed}: ${s.name} has ${twice} houses of business of a name with another (${ex})`);
    }
    // (Once the town is laid out, its taverns may also tell of a quarrel between two of its real quarters.)
    for (const r of rumoursFor(w, s, c)) if (r.kind === 'feud') check(c.districts.filter((d) => r.text.includes(d.name.replace(/^the /i, ''))).length >= 2, `${seed}: ${s.name}'s quarrel is between quarters it has not got: ${r.text}`);
    checkDocks(`${seed}: ${s.name}`, c);
    // Its trees follow the land (data/trees.json): every tree is of a known species; those
    // that grow of themselves are ones the land allows; what its gardens hold from elsewhere
    // could not grow wild there, and a village or a fort has none; nothing tender in the cold.
    {
      const land = treeLand(c.settlement), byName = Object.fromEntries(TABLES.trees.species.map((e) => [e.name, e]));
      check(c.trees.every((t) => typeof t[4] === 'string' && SPECIES[t[4]] && SPECIES[t[4]].kind === t[3]), `${seed}: ${s.name} has a tree of no known species`);
      const wild = c.treeNames.own.filter((n) => !allowed(byName[n], land) && n !== 'scrub');
      check(wild.length === 0, `${seed}: ${s.name} (${s.biome}) has ${wild.join(', ')} growing where the land does not allow it`);
      check(c.treeNames.exotic.every((n) => !allowed(byName[n], land)), `${seed}: ${s.name} counts a native tree among its exotics`);
      check(!(s.tier === 'village' || s.tier === 'fort') || c.treeNames.exotic.length === 0, `${seed}: ${s.name}, a ${s.tier}, has exotic trees`);
      const frozen = [...c.treeNames.own, ...c.treeNames.exotic, ...c.treeNames.orchard].filter((n) => byName[n].tender && !(land.warm >= 0.25 || land.desert >= 0.25));
      check(frozen.length === 0, `${seed}: ${s.name} has ${frozen.join(', ')}, which would not live through its winters`);
      for (const n of [...c.treeNames.own, ...c.treeNames.exotic, ...c.treeNames.orchard]) treesSeen.add(n);
    }
    // What draws people where (places/pulls.js): every building knows what is felt at its
    // spot and what its ground is worth; and, counted over all the towns, each pull does
    // gather its own (boats' buildings by the water, great houses on the high ground,
    // farms at the edge, workshops at the foul end, soldiers round the barracks), loosely:
    // likelier, never ruled.
    {
      check(c.buildings.every((b) => b.pulls && typeof b.value === 'number' && b.value >= 0 && b.value <= 1), `${seed}: ${s.name} has a building that does not know where it stands`);
      check(c.sorting >= TABLES.pulls.sorting[0] && c.sorting <= TABLES.pulls.sorting[1], `${seed}: ${s.name} sorts itself by ${c.sorting}, outside what the table allows`);
      if (s.tier !== 'village' && s.tier !== 'fort') {
        for (const [key, kinds] of Object.entries(PULL_KINDS)) {
          const st = (pullSeen[key] = pullSeen[key] || { inN: 0, inK: 0, outN: 0, outK: 0, away: 0 });
          for (const b of c.buildings) { const v = b.pulls[key] || 0, is = kinds.includes(b.type) ? 1 : 0; if (v >= 0.5) { st.inN++; st.inK += is; } else if (v < 0.2) { st.outN++; st.outK += is; st.away += is; } }
        }
        const near = c.buildings.filter((b) => b.type === 'house' && (b.pulls.barracks || 0) >= 0.6).slice(0, 12), far = c.buildings.filter((b) => b.type === 'house' && !(b.pulls.barracks > 0)).slice(0, 12);
        for (const [list, k] of [[near, 'near'], [far, 'far']]) for (const b of list) { const role = generateBuilding(b, c, w).people[0].role; soldiers[k][0]++; if (/soldier|guard|sergeant|armourer|fletcher/.test(role)) soldiers[k][1]++; }
      }
    }
    checkGraves(`${seed}: ${s.name}`, c, w);
    checkYards(`${seed}: ${s.name}`, c);
    checkPlans(`${seed}: ${s.name}`, c, w);
    checkNames(`${seed}: ${s.name}`, c);
    checkWall(`${seed}: ${s.name}`, c);
    checkCivics(`${seed}: ${s.name}`, s, c, civics);
    walls[c.wall && !c.wall.bars ? c.wall.material : 'none'] = (walls[c.wall && !c.wall.bars ? c.wall.material : 'none'] || 0) + 1;
    // A place with water for boats has what its size calls for: a town a harbour or a
    // wharf on the water the world says it has, a village of any size its landing.
    if (s.harbour && s.tier !== 'village' && s.tier !== 'fort') check(c.harbour && (c.harbour.kind === 'harbour' || c.harbour.kind === 'wharf') && (c.harbour.water === s.harbour || (s.river && c.harbour.water === 'river')), `${seed}: ${s.name} (${s.tier}) stands on the ${s.harbour} and has no ${s.harbour === 'river' ? 'wharf' : 'harbour'}`);
    if (s.harbour && s.tier === 'village' && s.pop >= 110) check(!!c.harbour, `${seed}: ${s.name} (village of ${s.pop}) stands on the ${s.harbour} and keeps no boats`);
    if (!s.harbour) check(!c.harbour || c.harbour.kind === 'mooring' || s.tier === 'fort', `${seed}: ${s.name} has a ${c.harbour && c.harbour.kind} where the world sees no water for boats`);
    checkHexFields(`${seed}: hex of ${s.name}`, hm);
    checkLanes(`${seed}: hex of ${s.name}`, hm, w);
    // A few of the hex's own villages and farms as well.
    if (s.id % 6 === 0) for (const it of hm.items.filter((x) => x.idx != null && x.seed).slice(0, 3)) {
      const pc = generateCity(hexPlace(w, hm, hm.d, it.idx, getHex));
      check(pc.buildings.length > 0, `${seed}: a ${it.kind} near ${s.name} has no buildings`);
      checkTown(`${seed}: ${it.kind} ${it.idx} near ${s.name}`, pc, hm, it.x, it.y);
      checkDocks(`${seed}: ${it.kind} ${it.idx} near ${s.name}`, pc);
      checkGraves(`${seed}: ${it.kind} ${it.idx} near ${s.name}`, pc, w);
      checkYards(`${seed}: ${it.kind} ${it.idx} near ${s.name}`, pc);
      places++;
    }
    check(c.buildings.length > 0, `${seed}: ${s.name} has no buildings`);
    // A town always has somewhere to drink; a village has by its numbers and its customs
    // (an alehouse to every 150 northerners, a coffeehouse to every 700 in the dry lands).
    if (s.tier !== 'village' && s.tier !== 'fort') check(c.buildings.some((b) => b.type === 'tavern' || b.type === 'inn'), `${seed}: ${s.name} has nowhere to drink`);
    for (const b of c.buildings) { generateBuilding(b, c, w); buildings++; }
    if (s.tier !== 'village') for (const bg of backgroundsFor(w, c)) jobs += jobsFor(w, s, bg).length;
  }
  for (const hx of w.hexes) exploreHex(w, hx);
  check(w.roads.every((r) => !r.path || r.path.length < 2 || r.pts), `${seed}: ${w.roads.filter((r) => r.path && r.path.length > 1 && !r.pts).length} roads have no line on the map`);
  // Unsettled country too: a sample of other districts.
  DG.list.filter((D) => !D.places.length).forEach((D, k) => { if (k % 40 === 0) { const hm = districtMap(w, D.i); checkHexFields(`${seed}: district ${D.i}`, hm); checkLanes(`${seed}: district ${D.i}`, hm, w); } });
  // Peoples are blended on the land (gen/culture.js): a raster of the land with each people's
  // share of every cell. Every cell with land has shares that add up; a hex reads the blend
  // at its middle; a hex of a people's own country has a blend; and next to one another on
  // the land the blend changes by degrees, not in steps.
  {
    const P = w.domains.peoples, n = P ? P.W * P.H : 0;
    check(!!P && P.keys.length > 0, `${seed}: no raster of peoples`);
    let off = 0, cells = 0, jump = 0, pairs = 0;
    for (let q = 0; q < n; q++) {
      if (!P.has[q]) continue;
      cells++;
      let tot = 0; for (let k = 0; k < P.keys.length; k++) tot += P.share[k * n + q];
      if (Math.abs(tot - 255) > P.keys.length) off++;
      if ((q + 1) % P.W && P.has[q + 1]) { pairs++; let d = 0; for (let k = 0; k < P.keys.length; k++) d += Math.abs(P.share[k * n + q] - P.share[k * n + q + 1]); if (d > 255 * 0.5) jump++; }
    }
    check(cells > 500 && off === 0, `${seed}: ${off} of ${cells} cells of the peoples' raster have shares that do not add up`);
    check(jump <= pairs * 0.01, `${seed}: the blend of peoples jumps by half between ${jump} of ${pairs} neighbouring cells`);
    const bare = w.hexes.filter((h) => !h.water && h.culture && !(h.cultureMix && h.cultureMix.length));
    check(!bare.length, `${seed}: ${bare.length} hexes of a people's own country have no blend of peoples`);
    const wrong = w.hexes.filter((h) => !h.water && h.cultureMix && h.cultureMix.length && JSON.stringify(peoplesAt(w, h.x, h.y).mix) !== JSON.stringify(h.cultureMix));
    check(!wrong.length, `${seed}: ${wrong.length} hexes do not read the land's blend of peoples at their middle`);
    console.log(`${seed}: peoples: ${P.keys.length} on a raster of ${P.W} by ${P.H}; ${jump} of ${pairs} neighbouring cells differ by half`);
  }
  // The country people are counted on the land (gen/population.js): a raster of spots with
  // the custom, the market and the people of each. The hexes' people are the land's, shared
  // out; a market's country folk are those of the ground worked from it; a village is of
  // the custom of the ground it stands on; and in the country close up no village or
  // estate stands on ground whose custom is lone farms or that no market reaches.
  {
    const K = w.domains.country, n = K ? K.W * K.H : 0, MI = 12 / (HEX * Math.sqrt(3));
    check(!!K && !!K.people && !!K.served, `${seed}: no raster of the country people`);
    let onLand = 0, byMarket = new Map();
    for (let q = 0; q < n; q++) { onLand += K.people[q]; if (K.served[q] >= 0) byMarket.set(K.served[q], (byMarket.get(K.served[q]) || 0) + K.people[q]); }
    const inHexes = w.hexes.reduce((a, h) => a + (h.ruralPop || 0), 0);
    check(Math.abs(inHexes - onLand) <= onLand * 0.03, `${seed}: the hexes hold ${inHexes} country folk, the land ${onLand}`);
    const inDistricts = DG.list.reduce((a, D) => a + D.ruralPop, 0);
    check(Math.abs(inDistricts - onLand) <= onLand * 0.03, `${seed}: the districts hold ${inDistricts} country folk, the land ${onLand}`);
    const offBy = w.settlements.filter((s2) => Math.abs((s2.catchment || 0) - (byMarket.get(s2.id) || 0)) > 30 + (byMarket.get(s2.id) || 0) * 0.02);
    check(!offBy.length, `${seed}: ${offBy.length} places' country folk are not those of the ground worked from them (${offBy.slice(0, 2).map((s2) => `${s2.name} ${s2.catchment} against ${byMarket.get(s2.id) || 0}`).join('; ')})`);
    check(w.hexes.every((h) => h.water || K.keys.includes(h.pattern)), `${seed}: a hex of land with no custom of settlement`);
    const odd = w.settlements.filter((s2) => s2.tier === 'village' && s2.kind !== 'mining camp' && s2.at && (countryAt(w, s2.at[0], s2.at[1]) || {}).custom !== s2.pattern);
    check(!odd.length, `${seed}: ${odd.length} villages are not of the custom of the ground they stand on`);
    let amiss = 0, looked = 0, mixed = 0;
    DG.list.filter((D) => D.ruralPop > 800).forEach((h, k) => {
      if (k % 30) return;
      const hm = districtMap(w, h.i), seen = new Set();
      for (const it of hm.items) {
        if (!it.seed || it.rough) continue;
        const c = countryAt(w, h.x + it.x / MI, h.y + it.y / MI);
        if (!c) continue;
        looked++; seen.add(c.served < 0 ? 'unserved' : c.custom);
        if ((it.kind === 'village' || it.kind === 'estate') && (c.served < 0 || c.custom === 'homesteads' || c.custom === 'hamlets')) amiss++;
        if (it.kind === 'village' && c.custom === 'estates') amiss++;
      }
      if (seen.size > 1) mixed++;
    });
    check(amiss === 0, `${seed}: ${amiss} of ${looked} places in the country stand on ground of another custom`);
    // (And the hex crawl measures on the land: a place's own hex is its own fields.)
    const far = w.settlements.filter((s2) => nearestPlace(w, w.hexes[s2.hex]).near !== 0);
    check(!far.length, `${seed}: ${far.length} places are not near their own hex (${far.slice(0, 3).map((s2) => s2.name).join(', ')})`);
    console.log(`${seed}: country: ${onLand} folk on the land, ${inHexes} in the hexes; ${looked} places looked at, ${mixed} districts with ground of more than one custom`);
  }
  // A hex may hold several places: every place is among its hex's, the hex's chief place is
  // the greatest of them, each has its own mark in the hex's close-up, and a companion (not
  // the chief place of its hex) is joined to the ways by a lane or stands on one.
  {
    const RANK = { capital: 5, city: 4, town: 3, fort: 2, village: 1 };
    const lost = w.settlements.filter((s) => !(w.hexes[s.hex].places || []).includes(s.id));
    check(!lost.length, `${seed}: ${lost.length} places are not among the places of their hex`);
    const lesser = w.hexes.filter((h) => (h.places || []).length && (h.settlement !== h.places[0] || h.places.some((id) => RANK[w.settlements[id].tier] > RANK[w.settlements[h.settlement].tier])));
    check(!lesser.length, `${seed}: ${lesser.length} hexes are not known by the greatest place in them`);
    const comp = w.settlements.filter((s) => w.hexes[s.hex].settlement !== s.id);
    check(comp.every((s) => s.tier === 'village'), `${seed}: a companion that is not a village (${comp.filter((s) => s.tier !== 'village').map((s) => s.name).slice(0, 3).join(', ')})`);
    // (Close up, a place is of its district: the lesser places of a district are joined to the ways.)
    let adrift = 0;
    w.settlements.filter((s) => DG.list[DG.of(s)].settlement !== s.id).forEach((s, k) => {
      if (k % 6) return;
      const hm = districtMap(w, DG.of(s)), it = placeItem(hm, s);
      if (!it) { adrift++; return; }
      const joinedUp = it.onWay || hm.tracks.some((t) => [t[0], t[t.length - 1]].some(([x, y]) => Math.hypot(x - it.x, y - it.y) < 0.05)) || hm.roads.some((r) => toLine(it.x, it.y, r.pts) < 0.2) || hm.tracks.some((t) => toLine(it.x, it.y, t) < 0.2);
      if (!joinedUp) adrift++;
    });
    check(adrift === 0, `${seed}: ${adrift} companion places are joined to no way`);
    const nn = w.settlements.filter((s) => s.tier === 'village').map((s) => Math.min(...w.settlements.filter((o) => o !== s).map((o) => Math.hypot(o.x - s.x, o.y - s.y))) * 12 / (HEX * Math.sqrt(3))).sort((a, b) => a - b);
    check(nn.length && nn[0] >= 1.2, `${seed}: two places stand ${nn[0].toFixed(2)} miles apart`);
    console.log(`${seed}: places: ${w.settlements.length}, ${comp.length} of them companions in ${w.hexes.filter((h) => (h.places || []).length > 1).length} hexes; a village's nearest place is ${nn[0].toFixed(1)} miles off at the least, ${nn[nn.length >> 1].toFixed(1)} at the median`);
  }
  // The old empires are sited on the land: each has the spot its heart stood on, every lost
  // city has its own spot, in the hex that holds it, and the country close up shows the
  // ruin there (within a mile: it may have to stand off a town or out of the water).
  {
    const MI = 12 / (HEX * Math.sqrt(3));
    check(w.empires.every((e) => e.at && hexAt(e.at[0], e.at[1]) === e.center), `${seed}: an old empire's heart is not a spot of the land in its own hex`);
    check(w.ruins.every((r) => r.x != null && hexAt(r.x, r.y) === r.hex), `${seed}: a ruin does not stand at a spot in its own hex`);
    let astray = 0;
    w.ruins.forEach((r, k) => { if (k % 3) return; const h = districtMap(w, DG.at(r.x, r.y)), it = h.items.find((x) => x.kind === 'ruin' && x.ruin === r.id); if (!it || Math.hypot(it.x - (r.x - h.x) * MI, it.y - (r.y - h.y) * MI) > 1) astray++; });
    check(astray === 0, `${seed}: ${astray} ruins are not shown where they stand in the country close up`);
  }
  // Districts and their neighbours: no two villages, estates or hamlets either side of a
  // bound stand nearer than 0.7 of the room such places keep (each district keeps part of
  // it back from the bound); and where two districts are joined by a lane, each side has a
  // lane to the point of their bound where it passes.
  {
    const GAP = { village: 1.2, estate: 1.1, hamlet: 0.7 }, MI = 12 / (HEX * Math.sqrt(3));
    const maps = new Map(), get = (i) => { if (!maps.has(i)) maps.set(i, districtMap(w, i)); return maps.get(i); };
    let close = 0, joins = 0, loose = 0;
    DG.list.filter((D) => D.ruralPop > 1500).forEach((h, k) => {
      if (k % 60) return;
      const A = get(h.i);
      for (const nb of h.nb) {
        const B = get(nb), o = DG.list[nb], dx = (o.x - h.x) * MI, dy = (o.y - h.y) * MI;
        for (const p of A.items) for (const q of B.items) {
          if (!p.seed || !q.seed || !GAP[p.kind] || !GAP[q.kind] || p.rough || q.rough) continue;
          if (Math.hypot(q.x + dx - p.x, q.y + dy - p.y) < Math.min(GAP[p.kind], GAP[q.kind]) * 0.7) close++;
        }
        if (!joined(w, h.i, nb)) continue;
        const g = gateway(w, nb, h.i);
        if (!g) continue;
        joins++;
        // (Or a road is at that point of the bound already, and the lane needs no carrying on.)
        const at = (hm, hx) => { const u = (g[0] - hx.x) * MI, v = (g[1] - hx.y) * MI; return hm.tracks.some((t) => [t[0], t[t.length - 1]].some(([x, y]) => Math.hypot(x - u, y - v) < 0.05)) || hm.roads.some((r) => toLine(u, v, r.pts) < 0.2); };
        if (!at(A, h) || !at(B, o)) loose++;
      }
    });
    check(close === 0, `${seed}: ${close} pairs of places stand too near one another across a district's bound`);
    check(loose === 0, `${seed}: ${loose} of ${joins} lanes between districts are not carried on from the bound on both sides`);
    console.log(`${seed}: neighbours: ${joins} lanes between districts looked at, ${close} pairs of places too near across a bound`);
  }
  // The country is laid out by districts that come from the land (places/districts.js), and
  // a point of the land is in one district only: so every field and every place of a
  // district's own map is in that district by the world's own reckoning, and the fields of
  // two neighbouring maps cannot lie over one another. Every place of the map is in a
  // district, every district with land has a map that can be made, and no hex is asked.
  {
    const MI = 12 / (HEX * Math.sqrt(3));
    let strays = 0, fields = 0;
    DG.list.filter((D) => D.ruralPop > 1500).forEach((h, k) => {
      if (k % 25) return;
      const hm = districtMap(w, h.i);
      for (const f of hm.fields) { fields++; for (const [x, y] of fieldOutline(f)) if (DG.at(h.x + x / MI, h.y + y / MI) !== h.i) strays++; }
      for (const it of hm.items) if (it.kind !== 'main' && DG.at(h.x + it.x / MI, h.y + it.y / MI) !== h.i) strays++;
    });
    check(strays === 0, `${seed}: ${strays} fields or places lie outside their own district`);
    check(w.settlements.every((s2) => { const d = DG.of(s2); return d >= 0 && DG.list[d].places.includes(s2.id); }), `${seed}: a place is not among the places of the district it stands in`);
    check(DG.list.every((D) => D.R > 0 && D.R < 24 && D.nb.every((n) => DG.list[n].nb.includes(D.i))), `${seed}: a district with no ground, too great a reach, or a neighbour that does not know it`);
    const areas = DG.list.map((D) => D.spots * 16 * MI * MI).sort((a, b) => a - b);
    console.log(`${seed}: districts: ${DG.list.length} (${w.hexes.filter((h) => !h.water).length} hexes of land); a district is ${Math.round(areas[areas.length >> 1])} square miles at the median; ${fields} fields looked at, ${strays} outside their district`);
  }
  const rd = checkRoads(seed, w);
  // Lakes: a world has some, one of them large, and each is named. A salt lake has no
  // river out and is no one's drinking water. Tarns are water at every level but too
  // small for the terrain grid.
  const T = w.terrain, cellAt = (x, y) => Math.floor(y / T.CS) * T.W + Math.floor(x / T.CS);
  const lakes = ((w.features && w.features.lakes) || []).filter((l) => !l.tarn), named = ((w.features && w.features.lakes) || []).filter((l) => l.tarn);
  const tarns = makeTarns(T, seed), wet = makeWater(T, seed);
  check(lakes.length >= 5, `${seed}: only ${lakes.length} lakes`);
  check(lakes.some((l) => l.size >= 100), `${seed}: no lake of a hundred square miles`);
  check(lakes.every((l) => l.name && T.lake[cellAt(l.x, l.y)]), `${seed}: a lake's name is not on its water`);
  check(named.every((l) => tarns.at(l.x, l.y) > 0), `${seed}: a tarn's name is not on its water`);
  check(tarns.list.every((t) => wet(t.x, t.y) > 0.5 && !T.water[cellAt(t.x, t.y)]), `${seed}: a tarn is dry, or lies in a lake`);
  check(tarns.list.length <= 900, `${seed}: ${tarns.list.length} tarns`);
  const saltOut = T.rivers.filter(([x1, y1, x2, y2]) => T.salt[cellAt(x1, y1)] === 1 && T.salt[cellAt(x2, y2)] !== 1).length;
  check(!saltOut, `${seed}: ${saltOut} rivers run out of a salt lake`);
  // The stream every lake lies on (DESIGN.md 10p): a brook is less than a river, none runs
  // out of a salt lake, a fresh lake that has a stream in or a spill onto land has it on
  // the map, and nothing the towns were founded on has moved for it (the rivers are the
  // list they were).
  check(T.brooks.length > 0 && T.brooks.every((b) => b[4] < 1), `${seed}: ${T.brooks.filter((b) => b[4] >= 1).length} brooks carry a river's water (or there are none)`);
  const brookOut = T.brooks.filter(([x1, y1, x2, y2]) => T.salt[cellAt(x1, y1)] === 1 && T.salt[cellAt(x2, y2)] !== 1).length;
  check(!brookOut, `${seed}: ${brookOut} brooks run out of a salt lake`);
  check(T.brooks.every((b) => !b[5] || T.lakes.some((L) => L.salt)), `${seed}: a wash with no salt lake to run to`);
  const briny = lakes.filter((l) => l.salt);
  const desert = w.hexes.filter((h) => h.biome === 'desert').length;
  if (desert > 150) check(briny.length >= 1, `${seed}: ${desert} desert hexes and no salt lake`);
  for (const sl of w.settlements) if (sl.lakeside) { const hx = w.hexes[sl.hex]; check(groundAt(w, sl.at, hx, sl.tier).lakeside || hx.lakeIn || hx.tarnBig || neighbors(hx.i).some((n) => n >= 0 && w.hexes[n].lakeHex && !w.hexes[n].saltHex), `${seed}: ${sl.name} drinks from a salt lake`); }
  // The coast: a hex is coastal, and a place in it a place on the coast, only where the
  // sea's shore is in the hex; and such a place (or one on a lake) stands at its water
  // unless a river drew it away.
  check(w.hexes.every((h) => !h.coastal || h.seaIn), `${seed}: a hex is called coastal with no sea in it`);
  for (const sl of w.settlements) {
    if (!(sl.coastal || sl.lakeside) || sl.tier === 'fort' || sl.river) continue;
    check(sl.harbour === 'sea' || sl.harbour === 'lake', `${seed}: ${sl.name} is ${sl.coastal ? 'on the coast' : 'beside a lake'} but stands out of reach of the water`);
  }
  const land = w.hexes.filter((h) => !h.water);
  const unmapped = land.filter((h) => h.know < 0.15).length / land.length;
  check(unmapped > 0.1, `${seed}: almost nothing is unmapped (${unmapped.toFixed(2)})`);
  // What a realm holds, the ways by water, the chronicle and the calendar (DESIGN.md 10n).
  // (Asked of the land where the place stands: within a realm's country, its own ground is held, and by that realm.)
  check(S.every((x) => { const d = domainAt(w, x.at); return d.sphere < 0 || (d.realm === x.realm && x.realm === d.sphere); }), `${seed}: a place stands on land its own realm does not hold`);
  check(land.every((h) => h.realm < 0 || h.realm === h.sphere), `${seed}: a realm holds land outside its own sphere`);
  // (A way by water is a line over the water from place to place: asked of the water itself, not of the hexes laid over it.)
  check((w.seaRoutes || []).every((r) => r.days >= 1 && r.miles >= 1 && r.pts && r.pts.length >= 3 && wayOverWater(w, r).dry <= 6), `${seed}: a way by water that is not over the water, or has no length`);
  check(w.chronicle.length > 0 && w.chronicle.every((e, k) => k === 0 || e.year >= w.chronicle[k - 1].year) && w.chronicle.every((e) => e.year <= 0 && e.text && !/\{\w+\}/.test(e.text)), `${seed}: the chronicle is out of order, looks ahead, or has a blank left in it`);
  check(YEAR_DAYS === 365 && seasonOf(0) === 'spring' && seasonOf(YEAR_DAYS - 1) === 'winter' && seasonOf(YEAR_DAYS) === 'spring', `${seed}: the year does not turn as the calendar says`);
  for (const ck of w.cultures) { const cal = calendarOf(w, ck); check(cal.months.length === 12 && dateOf(cal, 0).text.includes(cal.months[0].name) && dateOf(cal, YEAR_DAYS - 1).text.includes(cal.over.name), `${seed}: ${ck} has a calendar that cannot date a day`); }
  const audit = auditWorld(w);
  checkAudit(seed, audit);
  // (The audit counts the lakes on the map itself; the terrain's own list must agree.)
  const lakeAudit = audit.checks.find((c) => c.id === 'country.lake-without-a-stream');
  check(lakeAudit && lakeAudit.of === T.lakes.length, `${seed}: the audit counts ${lakeAudit && lakeAudit.of} lakes, the terrain ${T.lakes.length}`);
  if (!walked) { walked = true; checkSojourner(seed, w); }
  console.log(`${seed}: docks ${JSON.stringify(docks)}; ports ${S.filter((x) => x.harbour === 'sea').length} sea, ${S.filter((x) => x.harbour === 'lake').length} lake, ${S.filter((x) => x.harbour === 'river').length} river`);
  for (const k of Object.keys(docks)) docks[k] = 0;
  check(w.realms.every((r) => ['coin', 'goods', 'storehouse'].includes(r.treasury)), `${seed}: a realm without a treasury`);
  console.log(`${seed}: treasuries ${w.realms.map((r) => `${r.name}: ${r.treasury}`).join('; ')}`);
  for (const k of Object.keys(civics).sort()) { const t = Object.values(civics[k]).reduce((a, b) => a + b, 0); console.log(`${seed}:   ${k.padEnd(18)} ${Object.entries(civics[k]).sort((a, b) => b[1] - a[1]).map(([x, v]) => `${x} ${Math.round((v / t) * 100)}%`).join(', ')}`); }
  console.log(`${seed}: peoples ${w.cultures.map((k) => `${CULTURES[k].name} (${w.peoples[k].pack})`).join(', ')}; faiths ${w.faiths.map((f) => `${f.kind}/${f.form}`).join(', ')}; walls ${JSON.stringify(walls)}`);
  console.log(`${seed}: ${ms} ms, ${S.length} places (and ${places} hex villages and farms), ${buildings} buildings, ${jobs} jobs, ${(unmapped * 100).toFixed(0)}% of land unmapped; ${rd.miles} miles of road, ${rd.crossings} river crossings (${rd.bridges} bridges), ${rd.weave} weaving; ${lakes.length} lakes (${briny.length} salt), ${tarns.list.length} tarns`);
}
// The dead: a ground is larger beside a larger place, and across the worlds tried some
// rites are open ground and some are built.
{
  const mean = (a) => (a && a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
  const big = mean([...(DEAD.byTier.capital || []), ...(DEAD.byTier.city || [])]), mid = mean(DEAD.byTier.town), small = mean(DEAD.byTier.village);
  check(big > mid * 1.7 && mid > small * 2, `burial grounds do not grow with the place: cities ${big.toFixed(0)}, towns ${mid.toFixed(0)}, villages ${small.toFixed(0)} marks`);
  check(DEAD.open > 0 && DEAD.built > 0 && DEAD.rites.size >= (process.argv.slice(2).length ? 3 : 6), `burial: ${DEAD.open} open grounds, ${DEAD.built} built, ${DEAD.rites.size} rites`);
  console.log(`the dead: ${DEAD.open} open grounds, ${DEAD.built} built, ${DEAD.none} places that keep none; rites in use: ${[...DEAD.rites].join(', ')}; things on a ground: cities ${big.toFixed(0)}, towns ${mid.toFixed(0)}, villages ${small.toFixed(0)}`);
}
// Barns and stables: across the worlds tried both are built, most farming villages have
// a barn, stables stand by inns and by great houses, and some closes are orchards and
// some paddocks.
{
  const k = YARDS.kinds, u = YARDS.uses;
  check((k.barn || 0) > 200 && (k.stable || 0) > 60, `yards: ${k.barn || 0} barns and ${k.stable || 0} stables in all the worlds tried`);
  check((YARDS.beside['stable by inn'] || 0) > 10 && (YARDS.beside['stable by manor'] || 0) > 10 && (YARDS.beside['barn by farmhouse'] || 0) > 100, `yards: ${JSON.stringify(YARDS.beside)}`);
  check((u.paddock || 0) > 50 && (u.orchard || 0) > 10, `closes: ${JSON.stringify(u)} of ${YARDS.closes}`);
  check(YARDS.stablePaddocks > 10, `yards: ${YARDS.stablePaddocks} stables with a paddock`);
  console.log(`yards: ${k.barn || 0} barns, ${k.stable || 0} stables in ${YARDS.with} of ${YARDS.places} places (${Object.entries(YARDS.beside).sort((a, b) => b[1] - a[1]).map(([x, n]) => `${x} ${n}`).join(', ')}); also called ${[...YARDS.labels].join(', ') || 'nothing else'}; closes: ${YARDS.closes}, of them ${Object.entries(u).map(([x, n]) => `${n} ${x}`).join(', ')}; ${YARDS.stablePaddocks} paddocks are a stable's own`);
}
// Floor plans: many kinds and shapes of building were drawn, and walls of stone, of mud
// and brick, and of timber each have their own hatching.
{
  check(PLANS.kinds.size > 40 && PLANS.floors > 400, `plans: ${PLANS.kinds.size} kinds and shapes of building, ${PLANS.floors} floors drawn`);
  check(PLANS.hatches.cross > 0 && PLANS.hatches.diagonal > 0 && PLANS.hatches.solid > 0, `plans: hatchings used ${JSON.stringify(PLANS.hatches)}`);
  console.log(`plans: ${PLANS.floors} floors of ${PLANS.kinds.size} kinds and shapes of building drawn; walls hatched ${Object.entries(PLANS.hatches).map(([k, n]) => `${k} ${n}`).join(', ')}; ${PLANS.doors} floors of several rooms, each with a door`);
}
// Walls: among the walls of one kind, those of the greater towns are the thicker.
{
  const lines = [];
  for (const [key, list] of Object.entries(WALLSIZE.by)) {
    list.sort((a, b) => a[0] - b[0]);
    const mean = (l, k) => l.reduce((a, x) => a + x[k], 0) / Math.max(1, l.length);
    // (A fort has the same least wall however few hold it, so only towns are set against towns.)
    const towns = list.filter((x) => !x[3]), th = Math.floor(towns.length / 2), small = towns.slice(0, th), great = towns.slice(towns.length - th);
    if (th >= 3) check(mean(great, 1) > mean(small, 1), `walls: ${key} walls of the greater towns are ${mean(great, 1).toFixed(1)} m thick and of the smaller ${mean(small, 1).toFixed(1)} m`);
    lines.push(`${key} ${list.length} (${Math.min(...list.map((x) => x[1]))} to ${Math.max(...list.map((x) => x[1]))} m thick, ${Math.min(...list.map((x) => x[2]))} to ${Math.max(...list.map((x) => x[2]))} m high)`);
  }
  check(WALLSIZE.n > 20 && WALLSIZE.ditched === WALLSIZE.n, `walls: ${WALLSIZE.ditched} of ${WALLSIZE.n} town walls have a ditch`);
  console.log(`walls: ${WALLSIZE.n} town walls, ${WALLSIZE.moats} with a moat: ${lines.join('; ')}`);
}
// Signs: every sign a building or a shop is said to hang out is drawn, every drawing is
// hung by something, no table still carries a pictograph of the system's, and each drawing
// keeps to the round middle of its square (so that it sits on a medallion).
{
  // (The points a path passes through: enough of SVG's path language for these drawings.)
  const pathPoints = (d) => {
    const t = d.match(/[MmLlHhVvCcSsQqTtAaZz]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g) || [], pts = [];
    let i = 0, x = 0, y = 0, sx = 0, sy = 0, cmd = '', lx = null, ly = null;
    const take = (n) => { const v = t.slice(i, i + n).map(Number); if (v.length < n || v.some(Number.isNaN)) throw new Error(`a broken path near "${t.slice(i, i + n).join(' ')}"`); i += n; return v; };
    const arc = (x0, y0, rx, ry, fa, fs, x1, y1) => {
      const dx = (x0 - x1) / 2, dy = (y0 - y1) / 2, lam = dx * dx / (rx * rx) + dy * dy / (ry * ry);
      if (lam > 1) { rx *= Math.sqrt(lam); ry *= Math.sqrt(lam); }
      const num = rx * rx * ry * ry - rx * rx * dy * dy - ry * ry * dx * dx, den = rx * rx * dy * dy + ry * ry * dx * dx;
      const co = (fa === fs ? -1 : 1) * Math.sqrt(Math.max(0, den ? num / den : 0)), cxp = co * rx * dy / ry, cyp = -co * ry * dx / rx;
      const cx = cxp + (x0 + x1) / 2, cy = cyp + (y0 + y1) / 2, ang = (ux, uy, vx, vy) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
      const t1 = ang(1, 0, (dx - cxp) / rx, (dy - cyp) / ry);
      let dt = ang((dx - cxp) / rx, (dy - cyp) / ry, (-dx - cxp) / rx, (-dy - cyp) / ry);
      if (!fs && dt > 0) dt -= 2 * Math.PI; if (fs && dt < 0) dt += 2 * Math.PI;
      for (let k = 1; k <= 24; k++) pts.push([cx + rx * Math.cos(t1 + dt * k / 24), cy + ry * Math.sin(t1 + dt * k / 24)]);
    };
    while (i < t.length) {
      if (/[A-Za-z]/.test(t[i])) cmd = t[i++];
      const rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase(), ox = rel ? x : 0, oy = rel ? y : 0;
      if (C === 'Z') { x = sx; y = sy; pts.push([x, y]); lx = null; continue; }
      if (C === 'M' || C === 'L') { const [a, b] = take(2); x = ox + a; y = oy + b; if (C === 'M') { sx = x; sy = y; cmd = rel ? 'l' : 'L'; } pts.push([x, y]); lx = null; }
      else if (C === 'H') { x = ox + take(1)[0]; pts.push([x, y]); lx = null; }
      else if (C === 'V') { y = oy + take(1)[0]; pts.push([x, y]); lx = null; }
      else if (C === 'C' || C === 'S') {
        let x1, y1, x2, y2, a, b;
        if (C === 'C') [x1, y1, x2, y2, a, b] = take(6).map((v, k) => v + (k % 2 ? oy : ox));
        else { [x2, y2, a, b] = take(4).map((v, k) => v + (k % 2 ? oy : ox)); x1 = lx === null ? x : 2 * x - lx; y1 = lx === null ? y : 2 * y - ly; }
        for (let k = 1; k <= 16; k++) { const u = k / 16, v = 1 - u; pts.push([v ** 3 * x + 3 * v * v * u * x1 + 3 * v * u * u * x2 + u ** 3 * a, v ** 3 * y + 3 * v * v * u * y1 + 3 * v * u * u * y2 + u ** 3 * b]); }
        lx = x2; ly = y2; x = a; y = b;
      } else if (C === 'Q') {
        const [x1, y1, a, b] = take(4).map((v, k) => v + (k % 2 ? oy : ox));
        for (let k = 1; k <= 16; k++) { const u = k / 16, v = 1 - u; pts.push([v * v * x + 2 * v * u * x1 + u * u * a, v * v * y + 2 * v * u * y1 + u * u * b]); }
        x = a; y = b; lx = null;
      } else if (C === 'A') { const [rx, ry, , fa, fs, a, b] = take(7); arc(x, y, Math.abs(rx), Math.abs(ry), !!fa, !!fs, ox + a, oy + b); x = ox + a; y = oy + b; lx = null; }
      else throw new Error(`a path command these checks do not know: ${cmd}`);
    }
    return pts;
  };
  const SG = ALL_TABLES.signs, drawn = new Set(Object.keys(SG.signs)), hung = new Map();
  for (const r of ALL_TABLES.buildings) if (r.icon) hung.set(r.icon, r.key);
  for (const r of ALL_TABLES.shops) if (r.icon) hung.set(r.icon, r.key);
  for (const [name, by] of hung) check(drawn.has(name), `signs: "${name}", hung by ${by}, is not drawn in data/signs.json`);
  for (const name of drawn) check(hung.has(name), `signs: "${name}" is drawn and hung by nothing`);
  check(ALL_TABLES.shops.every((r) => r.icon), 'signs: a shop with no sign');
  let reach = 0, widest = '';
  for (const [name, d] of Object.entries(SG.signs)) {
    let r = 0;
    try { for (const [px, py] of pathPoints(d)) r = Math.max(r, Math.hypot(px - SG.box / 2, py - SG.box / 2)); } catch (e) { check(false, `signs: "${name}": ${e.message}`); continue; }
    check(r > SG.box * 0.25 && r <= SG.box * 0.435, `signs: "${name}" reaches ${r.toFixed(2)} from the middle of a square of ${SG.box}`);
    if (r > reach) { reach = r; widest = name; }
  }
  const pictograph = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}]/u;
  for (const [table, rows] of Object.entries(ALL_TABLES)) check(!pictograph.test(JSON.stringify(rows)), `signs: data/${table}.json still carries a pictograph`);
  console.log(`signs: ${drawn.size} drawn, hung by ${ALL_TABLES.buildings.filter((r) => r.icon).length} kinds of building and ${ALL_TABLES.shops.length} kinds of shop; the widest ("${widest}") reaches ${reach.toFixed(2)} of ${SG.box / 2}`);
}
// Not all fields are square: across the worlds tried, most fields have a shape of their
// own and several field systems are in use.
check(SHAPES.shaped > SHAPES.fields * 0.4, `only ${SHAPES.shaped} of ${SHAPES.fields} fields are anything but a rectangle`);
check(SHAPES.systems.size >= 5, `only ${SHAPES.systems.size} field systems in use (${[...SHAPES.systems].join(', ')})`);
console.log(`fields: ${SHAPES.fields} in the hexes looked at, ${SHAPES.shaped} of them not rectangles; systems in use: ${[...SHAPES.systems].join(', ')}`);
for (const [key, st] of Object.entries(pullSeen)) {
  if (st.inN < 40 || st.outN < 40) continue;
  const inShare = st.inK / st.inN, outShare = st.outK / st.outN;
  console.log(`pulls: ${key}: ${PULL_KINDS[key].join('/')} are ${(inShare * 100).toFixed(1)}% of the buildings under it and ${(outShare * 100).toFixed(1)}% of those away from it (${st.away} of them stand away from it all the same)`);
  check(inShare > outShare * 1.4, `the ${key} pull gathers nothing: ${(inShare * 100).toFixed(1)}% under it, ${(outShare * 100).toFixed(1)}% away`);
}
if (soldiers.near[0] >= 10 && soldiers.far[0] >= 10) {
  const a = soldiers.near[1] / soldiers.near[0], b = soldiers.far[1] / soldiers.far[0];
  console.log(`pulls: householders who are soldiers or serve them: ${(a * 100).toFixed(0)}% by the barracks, ${(b * 100).toFixed(0)}% away from them`);
  check(a > b + 0.1, `soldiers do not live by the barracks: ${(a * 100).toFixed(0)}% there, ${(b * 100).toFixed(0)}% elsewhere`);
}
console.log(`trees: ${treesSeen.size} of ${TABLES.trees.species.length} species seen in these worlds' towns (${[...treesSeen].sort().join(', ')})`);
check(treesSeen.size >= 8, `only ${treesSeen.size} species of tree in all these towns`);
console.log(failures ? `${failures} failures` : 'all checks passed');
process.exit(failures ? 1 : 0);
