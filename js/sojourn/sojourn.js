// The sojourner: one traveller who walks a world from end to end and writes down what is
// there.
//
// He sets out from the easternmost town of the mainland, walks east until the land ends,
// then west through every town he can reach on foot until it ends again, and comes home
// by another way. He walks by the same rules a company does on the map (four hours a hex
// on a road, six in open country times what the land costs, so many hours a day), turns
// aside for a ruin or a fort that is not far out of his way, and stops in each town for
// a while, long enough that the whole journey takes the years it is given
// (data/setting.json, "sojourner"). In every hex he notes what the site would show there;
// in every town he copies out its page and looks into a few of its houses.
//
// What he brings back is plain data, with nothing in it but what the world's own tables
// and rules produced: the journey can be read as a journal (journal.js), and counted for
// contradictions (audit.js). The same code runs in the browser, in a worker, and under
// Node.
import { exploreHex, rollEntry, seasonOf } from '../gen/hexcrawl.js';
import { YEAR_DAYS, calendarOf, dateOf } from '../gen/calendar.js';
import { hexDistance, neighbors, MILES_PER_HEX, COLS, ROWS } from '../gen/hexgrid.js';
import { PRODUCE, isHigh } from '../gen/land.js';
import { districtMap } from '../places/country.js';
import { districtsOf } from '../places/districts.js';
import { siteTown } from '../places/townsite.js';
import { generateCity } from '../places/city.js';
import { townFacts, houseFacts, passingFacts } from '../places/facts.js';
import { ruinText } from '../gen/history.js';
import { KNOW_LEVELS, knowLevel } from '../gen/knowledge.js';
import { countryLabel } from '../gen/population.js';
import { makeRng } from '../gen/rng.js';
import { personOf, registerPlaces } from '../gen/names.js';
import { TABLES } from '../gen/tables.js';
import { CULTURES, registerPeoples } from '../gen/culture.js';
import { PACKS } from '../gen/styles.js';
import { auditWorld } from './audit.js';

export const FORMAT = 'sojourner/1';
const TOWN = new Set(['capital', 'city', 'town']);
const round1 = (n) => Math.round(n * 10) / 10;

// ---- Walking: the cheapest way between hexes, by hours on foot.
function reach(hexes, hours, from, weight) {
  const N = hexes.length, d = new Float64Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), heap = [[0, from]];
  d[from] = 0;
  const up = (j) => { for (; j > 0;) { const p = (j - 1) >> 1; if (heap[p][0] <= heap[j][0]) break; [heap[p], heap[j]] = [heap[j], heap[p]]; j = p; } };
  const down = () => {
    for (let j = 0; ;) {
      let m = j; const l = 2 * j + 1, r = l + 1;
      if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
      if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
      if (m === j) break;
      [heap[j], heap[m]] = [heap[m], heap[j]]; j = m;
    }
  };
  while (heap.length) {
    const [dc, c] = heap[0], last = heap.pop();
    if (heap.length) { heap[0] = last; down(); }
    if (dc > d[c]) continue;
    for (const n of neighbors(c)) {
      if (n < 0 || !isFinite(hours[n])) continue;
      const nd = dc + ((hours[c] + hours[n]) / 2) * (weight ? weight(n) : 1);
      if (nd < d[n]) { d[n] = nd; prev[n] = c; heap.push([nd, n]); up(heap.length - 1); }
    }
  }
  return { d, prev };
}
const pathTo = (R, to) => { const p = []; for (let c = to; c !== -1; c = R.prev[c]) p.push(c); return p.reverse(); };

// ---- The order of the journey.
// The towns between the two ends, in the order that makes the shortest walk from the
// first place to the last (nearest next, then untangled).
function orderStops(first, middle, last, cost) {
  const left = new Set(middle), order = [first];
  while (left.size) {
    const from = order[order.length - 1];
    let best = null, bd = Infinity;
    for (const x of left) { const c = cost(from, x); if (c < bd) { bd = c; best = x; } }
    order.push(best); left.delete(best);
  }
  if (last != null) order.push(last);
  const total = (o) => o.slice(1).reduce((a, x, k) => a + cost(o[k], x), 0);
  let improved = true, guard = 0;
  while (improved && guard++ < 60) {
    improved = false;
    const end = last != null ? order.length - 1 : order.length;
    for (let i = 1; i < end - 1; i++) for (let j = i + 1; j < end; j++) {
      const next = [...order.slice(0, i), ...order.slice(i, j + 1).reverse(), ...order.slice(j + 1)];
      if (total(next) + 1e-6 < total(order)) { order.splice(0, order.length, ...next); improved = true; }
    }
  }
  return order;
}

// The named river, range, forest or lake a hex lies on, if any.
function namesAt(world, hx) {
  const F = world.features || {}, out = [];
  const near = (list, r) => {
    let best = null, bd = r * r;
    for (const f of list || []) for (const [x, y] of f.pts || [[f.x, f.y]]) { const dd = (x - hx.x) ** 2 + (y - hx.y) ** 2; if (dd < bd) { bd = dd; best = f; } }
    return best ? best.name : null;
  };
  if (hx.river) out.push(near(F.rivers, 16));
  out.push(near(F.ranges, 22), near(F.forests, 22), near(F.lakes, 30));
  return out.filter(Boolean);
}

// What kind of road runs through each hex: the best of those that do.
function roadKinds(world) {
  const rank = { 'imperial road': 3, 'long road': 2, 'cart track': 1, 'overgrown imperial road': 0 }, kind = new Map();
  for (const r of world.roads || []) {
    const k = r.ancient ? (r.kept ? 'imperial road' : 'overgrown imperial road') : r.long ? 'long road' : 'cart track';
    for (const i of r.path) if (!kind.has(i) || rank[k] > rank[kind.get(i)]) kind.set(i, k);
  }
  return (hx) => (hx.road ? (kind.get(hx.i) && kind.get(hx.i) !== 'overgrown imperial road' ? kind.get(hx.i) : 'cart track') : hx.oldRoad ? 'overgrown imperial road' : null);
}

// The world in brief: its realms, peoples, faiths and old empires, as its pages tell them.
function worldFacts(world) {
  const yrs = (n) => (n == null ? null : Math.round(-n));
  const tiers = {};
  for (const s of world.settlements) tiers[s.kind || s.tier] = (tiers[s.kind || s.tier] || 0) + 1;
  return {
    name: world.name, hexes: [COLS, ROWS], milesPerHex: MILES_PER_HEX, land: world.hexes.filter((h) => !h.water).length, places: tiers,
    realms: world.realms.map((r) => ({
      name: r.name, ruledBy: r.ruler || null, ruler: r.rulerName || null, rule: r.rule || null, age: yrs(r.founded), hexes: r.hexes, order: r.order || null, treasury: r.treasury || null, founder: r.founder || null, rulers: (r.rulers || []).length, firstSeat: r.firstSeat != null ? world.settlements[r.firstSeat].name : null,
      capital: world.settlements[r.capital].name, people: CULTURES[r.culture] ? CULTURES[r.culture].name : r.culture,
      provinces: world.provinces.filter((p) => p.realm === r.id).map((p) => ({ name: p.name, seat: world.settlements[p.seat].name, title: p.title, governor: p.governor || null, hexes: p.hexes })),
    })),
    peoples: world.cultures.map((ck) => {
      const C = CULTURES[ck] || {}, P = (world.peoples || {})[ck] || {}, f = world.faiths && P.faith != null ? world.faiths[P.faith] : null;
      return { name: C.name, kin: C.kin || null, about: C.about || null, lore: C.lore || null, builds: PACKS[P.pack] ? PACKS[P.pack].name : null, faith: f ? f.name : null };
    }),
    faiths: (world.faiths || []).map((f) => ({ name: f.name, kind: f.kind, oneGod: !!f.oneGod, says: f.says, gathers: f.where || '', temple: f.label, shrine: f.shrineLabel, gods: (f.pantheon || []).map((g) => ({ name: g.name, office: g.office })) })),
    empires: (world.empires || []).map((e) => ({
      name: e.name, people: CULTURES[e.culture] ? CULTURES[e.culture].name : e.culture, rose: yrs(e.start), fell: yrs(e.end),
      cities: e.cities.map((c) => (c.ruin != null ? { name: world.ruins[c.ruin].name, ruin: true, kind: world.ruins[c.ruin].kind, built: yrs(world.ruins[c.ruin].founded), abandoned: yrs(world.ruins[c.ruin].abandoned) }
        : { name: world.settlements[c.living].name, ruin: false, built: yrs(world.settlements[c.living].founded) })),
    })),
    named: Object.fromEntries(Object.entries(world.features || {}).map(([k, v]) => [k, v.map((f) => f.name)])),
    chronicle: (world.chronicle || []).map((e) => ({ year: e.year, kind: e.kind, text: e.text })),
    waterways: (world.seaRoutes || []).map((r) => ({ from: world.settlements[r.a].name, to: world.settlements[r.b].name, water: r.water, kind: r.kind, miles: r.miles, days: r.days, ice: r.ice, foreign: r.foreign })),
  };
}

export function sojourn(world, opts = {}, onProgress = () => {}) {
  registerPeoples(world);
  registerPlaces(world);
  const S = { ...((TABLES.setting && TABLES.setting.sojourner) || {}), ...opts };
  const H = world.hexes, rng = makeRng(`${world.seed}:sojourner`);
  const hoursADay = S.hoursADay || 8, budget = (S.years || 2) * YEAR_DAYS;
  onProgress(0.01, 'Reckoning the roads');
  const hours = H.map((h) => (h.water ? Infinity : exploreHex(world, h).travelHours));
  const roadOf = roadKinds(world);

  // ---- Home: the easternmost town of the land with the most towns on it.
  const towns = world.settlements.filter((s) => TOWN.has(s.tier));
  const seats = towns.length ? towns : world.settlements.slice();
  const from = new Map(), reachOf = (i) => { if (!from.has(i)) from.set(i, reach(H, hours, i)); return from.get(i); };
  let mainland = [], left = seats.slice();
  while (left.length) {
    const R = reachOf(left[0].hex), here = left.filter((s) => isFinite(R.d[s.hex]));
    if (here.length > mainland.length) mainland = here;
    left = left.filter((s) => !isFinite(R.d[s.hex]));
  }
  const home = mainland.slice().sort((a, b) => H[b.hex].x - H[a.hex].x || b.pop - a.pop)[0];
  const R0 = reachOf(home.hex);
  const unreached = seats.filter((s) => !isFinite(R0.d[s.hex])).map((s) => s.name);
  // ---- The two ends of the land, as far east and as far west as feet can go.
  let east = home.hex, west = home.hex;
  for (const h of H) {
    if (h.water || !isFinite(R0.d[h.i])) continue;
    if (h.x > H[east].x || (h.x === H[east].x && R0.d[h.i] < R0.d[east])) east = h.i;
    if (h.x < H[west].x || (h.x === H[west].x && R0.d[h.i] < R0.d[west])) west = h.i;
  }
  if (hexDistance(east, home.hex) < 3) east = home.hex;
  // ---- The order of the towns between them.
  const others = mainland.filter((s) => s !== home);
  const cost = (a, b) => reachOf(a).d[b];
  let lastTown = null;
  if (others.length) lastTown = others.slice().sort((a, b) => cost(west, a.hex) - cost(west, b.hex))[0];
  const order = orderStops(east, others.filter((s) => s !== lastTown).map((s) => s.hex), lastTown ? lastTown.hex : null, cost);
  const stopHexes = [home.hex, ...(east !== home.hex ? [east] : []), ...order.slice(1)];
  if (lastTown && hexDistance(west, lastTown.hex) >= 3) stopHexes.push(west);
  else if (!lastTown && hexDistance(west, home.hex) >= 3) stopHexes.push(west);
  // ---- Sights a little out of the way: ruins and forts, each where it costs least to turn aside.
  const sights = [...(world.ruins || []).map((r) => r.hex), ...world.settlements.filter((s) => s.tier === 'fort').map((s) => s.hex)]
    .filter((i) => isFinite(R0.d[i]) && !stopHexes.includes(i));
  const aside = S.asideHours != null ? S.asideHours : 12;
  for (let guard = 0; guard < 60 && sights.length; guard++) {
    let best = null;
    for (const i of sights) for (let k = 0; k < stopHexes.length - 1; k++) {
      const extra = cost(stopHexes[k], i) + cost(i, stopHexes[k + 1]) - cost(stopHexes[k], stopHexes[k + 1]);
      if (extra <= aside && (!best || extra < best.extra)) best = { i, k, extra };
    }
    if (!best) break;
    stopHexes.splice(best.k + 1, 0, best.i);
    sights.splice(sights.indexOf(best.i), 1);
  }
  stopHexes.push(home.hex);

  // ---- The paths, each preferring ground not yet walked (the way home most of all).
  const walked = new Set([home.hex]), paths = [];
  for (let k = 1; k < stopHexes.length; k++) {
    const a = stopHexes[k - 1], b = stopHexes[k], homeward = k === stopHexes.length - 1;
    const R = reach(H, hours, a, (n) => (walked.has(n) ? (homeward ? 2 : 1.25) : 1));
    const p = pathTo(R, b);
    p.forEach((i) => walked.add(i));
    paths.push(p);
  }
  const walkHours = paths.reduce((a, p) => a + p.slice(1).reduce((x, i, k) => x + (hours[p[k]] + hours[i]) / 2, 0), 0);

  // ---- The stops, and how long each stay is, so that the journey takes its years.
  const ruinAt = new Map((world.ruins || []).map((r) => [r.hex, r]));
  const stopKind = (i, k) => {
    const s = H[i].settlement >= 0 ? world.settlements[H[i].settlement] : null;
    if (k === 0 || k === stopHexes.length - 1) return { kind: 'home', s };
    if (s && TOWN.has(s.tier)) return { kind: 'town', s };
    if (s && s.tier === 'fort') return { kind: 'fort', s };
    if (ruinAt.has(i)) return { kind: 'ruin', ruin: ruinAt.get(i) };
    if (s) return { kind: 'village', s };
    return { kind: i === east ? 'east end' : i === west ? 'west end' : 'camp' };
  };
  const STAY = S.stay || {}, baseStay = (x) => (x.s ? STAY[x.s.tier] ?? 1 : 1);
  const kinds = stopHexes.map(stopKind);
  const baseStays = kinds.slice(1, -1).reduce((a, x) => a + baseStay(x), 0);
  const stretch = baseStays > 0 ? Math.max(0.1, (budget - walkHours / hoursADay) / baseStays) : 0;

  // ---- A town's page, copied out, with a few of its houses looked into.
  // (The country round it: its district's, places/districts.js.)
  const maps = new Map(), getHex = (i) => {
    if (!maps.has(i)) { maps.set(i, districtMap(world, i)); if (maps.size > 14) maps.delete(maps.keys().next().value); }
    return maps.get(i);
  };
  const look = S.look || {};
  const visit = (s) => {
    const c = generateCity(siteTown(s, getHex(districtsOf(world).of(s)), world, getHex));
    const facts = townFacts(world, c, home.id), seen = [];
    for (const [type, n] of Object.entries(look)) {
      const all = c.buildings.filter((b) => b.type === type && b.name);
      const pick = all.length > n ? rng.shuffle(all.slice()).slice(0, n).sort((a, b) => a.id - b.id) : all;
      for (const b of pick) seen.push(houseFacts(world, c, b));
    }
    facts.houses = seen;
    facts.signs = c.buildings.filter((b) => b.type === 'inn' || b.type === 'tavern').slice(0, 12).map((b) => b.name);
    facts.landmarks = c.buildings.filter((b) => ['temple', 'keep', 'guildhall', 'barracks', 'boatyard'].includes(b.type)).slice(0, 12).map((b) => `${b.name} (${b.label || b.type})`);
    return facts;
  };

  // ---- The walk.
  const cal = calendarOf(world, home.culture); // days are written in the reckoning of the traveller's own people
  const stops = [], legs = [], seenNames = new Set(), passed = new Set();
  let day = 0, miles = 0, onRoad = 0, hexCount = 0;
  const totalTowns = kinds.filter((x) => x.kind === 'town' || x.kind === 'home').length;
  let townsDone = 0;
  const arrive = (k) => {
    const x = kinds[k], i = stopHexes[k], hx = H[i];
    const stop = { kind: x.kind, at: [hx.col, hx.row], day: round1(day), season: seasonOf(day), date: dateOf(cal, day).text };
    if (x.s) { stop.name = x.s.name; stop.id = x.s.id; stop.tier = x.s.tier; }
    if (x.ruin) { stop.name = x.ruin.name; stop.says = ruinText(world, x.ruin); }
    if (x.kind === 'town' || (x.kind === 'home' && k === 0)) {
      onProgress(0.1 + 0.8 * (townsDone / Math.max(1, totalTowns)), `Stopping in ${x.s.name}`);
      stop.facts = visit(x.s);
      townsDone++;
    } else if (x.s && x.kind !== 'home') stop.facts = passingFacts(world, x.s);
    if (k > 0 && k < stopHexes.length - 1) { stop.stay = round1(baseStay(x) * stretch); day += stop.stay; }
    stops.push(stop);
  };
  arrive(0);
  for (let k = 1; k < stopHexes.length; k++) {
    const p = paths[k - 1], leg = { from: k - 1, to: k, miles: (p.length - 1) * MILES_PER_HEX, hours: 0, road: 0, hexes: [] };
    for (let j = 1; j < p.length; j++) {
      const hx = H[p[j]], cross = (hours[p[j - 1]] + hours[p[j]]) / 2;
      day += cross / hoursADay; leg.hours += cross; hexCount++;
      const e = exploreHex(world, hx, day), rec = { at: [hx.col, hx.row], land: hx.biome, hours: round1(cross), day: round1(day), sky: e.weather };
      if (isHigh(hx)) rec.high = true;
      const way = roadOf(hx);
      if (way) { rec.way = way; leg.road++; onRoad++; }
      if (hx.river) rec.river = true;
      if (hx.realm >= 0) rec.realm = world.realms[hx.realm].name;
      rec.known = KNOW_LEVELS[knowLevel(hx.know)].label;
      if (hx.ruralPop) { rec.folk = Math.round(hx.ruralPop); if (hx.pattern) rec.country = countryLabel(hx); }
      const fresh = namesAt(world, hx).filter((n) => !seenNames.has(n));
      if (fresh.length) { rec.names = fresh; fresh.forEach((n) => seenNames.add(n)); }
      if (hx.settlement >= 0 && j < p.length - 1) {
        const s = world.settlements[hx.settlement];
        rec.place = passed.has(s.id) ? { name: s.name, again: true } : { name: s.name, what: s.kind || s.tier, pop: s.pop, produces: (s.produce || []).map((q) => PRODUCE[q].label), tale: s.legend ? s.legend.text : undefined };
        passed.add(s.id);
      }
      if (ruinAt.has(hx.i) && j < p.length - 1) rec.ruin = { name: ruinAt.get(hx.i).name, says: ruinText(world, ruinAt.get(hx.i)) };
      if (e.feature) rec.stands = e.feature;
      if (e.landmark) rec.mark = e.landmark;
      if (e.local) rec.local = e.local;
      if (e.rumor) rec.rumor = e.rumor;
      if (rng.int(1, 6) <= e.chance) { const met = rollEntry(e.table, rng.int(1, 6) + rng.int(1, 6) + e.mod); if (met) rec.met = `${met.tone}: ${met.text}`; }
      leg.hexes.push(rec);
    }
    leg.hours = round1(leg.hours); leg.days = round1(leg.hours / hoursADay);
    miles += leg.miles;
    legs.push(leg);
    arrive(k);
  }
  onProgress(0.92, 'Counting what does not agree');
  const visited = stops.filter((x) => x.facts && x.facts.counts).map((x) => x.facts);
  const audit = auditWorld(world, visited);
  const who = personOf(makeRng(`${world.seed}:sojourner:name`), home.culture);
  onProgress(1, 'Home again');
  return {
    format: FORMAT, seed: world.key || world.seed,
    world: worldFacts(world),
    traveller: { name: who.name, home: home.name, people: CULTURES[home.culture] ? CULTURES[home.culture].name : null, calendar: { months: cal.months, over: cal.over, era: cal.era, days: cal.days } },
    plan: {
      eastEnd: [H[east].col, H[east].row], westEnd: [H[west].col, H[west].row], unreached,
      rules: { hoursADay, years: S.years || 2, daysInYear: YEAR_DAYS, stay: STAY, stretch: round1(stretch) },
    },
    totals: {
      miles, hexes: hexCount, hexesOnRoad: onRoad, walkingDays: round1(walkHours / hoursADay), days: round1(day),
      towns: stops.filter((x) => x.kind === 'town').length + 1, forts: stops.filter((x) => x.kind === 'fort').length, ruins: stops.filter((x) => x.kind === 'ruin').length,
      placesPassed: passed.size,
    },
    stops, legs, audit,
  };
}
