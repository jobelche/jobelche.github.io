// What a world remembers of itself: a chronicle.
//
// Everything in it is drawn from tables (data/chronicle.json) under what is already true
// of the world, and filled in with names that are on the map:
//  - each old empire: how it rose, why it fell (a cause its own country allows), and what
//    the years after it are called;
//  - each people that lives where an empire of another people once ruled: when it came,
//    never later than its own oldest town there;
//  - each realm: who founded it and where (in a town that stood then; if its capital is
//    younger than it is, when the court moved there), who has ruled it since, in reigns
//    that run unbroken from its founding to the ruler who sits now;
//  - the wars of realms whose countries meet, never before both were founded, each with
//    a field on their border named for a place that stood at the time;
//  - the hard years and great works of each realm, of kinds its capital allows;
//  - when each town was founded.
// Stretches of years with nothing in them are named as ages, so no century is blank.
// Years are counted back from the present: -350 is 350 years ago.
import { inEmpireAt } from './history.js';
import { groundAt, borderPoints, stepsBetween, ownGround } from './landread.js';
import { TABLES } from './tables.js';
import { makeRng } from './rng.js';
import { neighbors, hexDistance, HEX } from './hexgrid.js';
import { landTraits, draw, blend, allowed } from './traits.js';
import { CULTURES } from './culture.js';
import { styleOf } from './styles.js';
import { defaultFaith } from './faith.js';
import { personOf } from './names.js';
import { rulerTitle } from './realms.js';

export const CHRONICLE = TABLES.chronicle;
const T = CHRONICLE;
const fill = (text, words) => text.replace(/\{(\w+)\}/g, (m, k) => (words[k] != null ? words[k] : m));
const TOWN = new Set(['capital', 'city', 'town']);
const ORD = ['', 'First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh'];
const nth = (n) => { const t = n % 100, o = n % 10; return `${n}${t > 10 && t < 14 ? 'th' : o === 1 ? 'st' : o === 2 ? 'nd' : o === 3 ? 'rd' : 'th'}`; };
export const yearsAgo = (year) => (year >= 0 ? T.words.now : T.words.ago.replace('{n}', Math.round(-year).toLocaleString('en-US')));

// What is known of a country: what its hexes have, taken together (a trait counts for as
// much as the share of the country that has it).
// (Asked of the land at so many points of it: gen/landread.js.)
function countryTraits(world, points) {
  return blend(points.map((at) => landTraits(groundAt(world, at, 'town'))));
}

export function writeChronicle(world) {
  const { seed, hexes: H, settlements: S, realms, provinces, empires, ruins } = world;
  const rng = makeRng(`${seed}:chronicle`), out = [];
  const add = (year, kind, text, more = {}) => { const e = { year: Math.round(year), kind, text, ...more }; out.push(e); return e; };
  const people = (ck) => (CULTURES[ck] ? CULTURES[ck].name : 'people');
  const family = (ck) => (CULTURES[ck] ? CULTURES[ck].family || CULTURES[ck].key : null);
  const taken = new Set([...realms.map((r) => r.rulerName), ...provinces.map((p) => p.governor)].filter(Boolean));
  // A name for someone of the past. A byname "of {town}" (gen/names.js) cites a town that
  // stood in that person's day: one of the same kin if there was one, any other if not.
  const townNamed = new Map(S.filter((s) => TOWN.has(s.tier)).map((s) => [s.name, s]));
  const inTime = (who, ck, year) => {
    const m = / of ([^ ]+(?: [^ ]+)?)$/.exec(who.name), town = m && !/(son|daughter) of [^ ]+$/.test(who.name) ? townNamed.get(m[1]) : null;
    if (!town || town.founded <= year) return who;
    const stood = [...townNamed.values()].filter((s) => s.founded <= year).sort((a, b) => (family(a.culture) === family(ck) ? 0 : 1) - (family(b.culture) === family(ck) ? 0 : 1) || a.founded - b.founded)[0];
    return { ...who, name: who.name.replace(/ of [^ ]+(?: [^ ]+)?$/, ` of ${stood ? stood.name : TABLES.names.byname.noPlace}`) };
  };
  const fresh = (ck, year = 0) => {
    let who = inTime(personOf(rng, ck), ck, year);
    for (let k = 0; taken.has(who.name) && k < 12; k++) who = inTime(personOf(rng, ck), ck, year);
    taken.add(who.name);
    return who;
  };
  const known = new Map(), knownOf = (s) => { if (!known.has(s.id)) known.set(s.id, styleOf(world, s, CULTURES, (ck) => defaultFaith(ck, CULTURES)).traits); return known.get(s.id); };
  // The named river that runs by any of some points of the land.
  const riverNear = (points) => {
    for (const f of (world.features && world.features.rivers) || []) for (const [x, y] of f.pts) for (const p of points) if (Math.hypot(p[0] - x, p[1] - y) < HEX * 1.3) return f.name.replace(/^the /i, '');
    return null;
  };
  const godOf = (ck) => { const P = world.peoples && world.peoples[ck], f = P && world.faiths ? world.faiths[P.faith] : null; return f ? f.god : null; };
  for (const s of S) delete s.sacked;
  const battles = world.battles = []; // (where each war's battle was fought: a point of the land)

  // ---- The old empires.
  for (const e of empires) {
    const cities = e.cities.map((c) => (c.ruin != null ? { name: ruins[c.ruin].name, founded: ruins[c.ruin].founded, at: c.at } : { name: S[c.living].name, founded: S[c.living].founded, at: c.at, living: true }));
    // (Its first city is the one it is named for, if it is named for one of them.)
    const first = cities.find((c) => e.name.includes(c.name)) || cities.slice().sort((a, b) => a.founded - b.founded)[0];
    const ctx = countryTraits(world, [e.at, ...cities.map((c) => c.at)]);
    if (cities.some((c) => c.living)) ctx.living = 1;
    if ((world.roads || []).some((r) => r.ancient && r.empire === e.id)) ctx.roads = 1;
    const words = { empire: e.name, people: people(e.culture), city: first ? first.name : e.name, n: rng.int(20, 60), cities: cities.filter((c) => c.living).slice(0, 3).map((c) => c.name).join(', ').replace(/, ([^,]*)$/, ' and $1') };
    add(e.start, 'empire', fill(draw(rng, T.rise, ctx).text, words), { empire: e.id });
    const fall = draw(rng, T.falls, ctx);
    e.fall = fall.key;
    add(e.end, 'fall', fill(fall.text, words), { empire: e.id, cause: fall.key });
    e.told = { ctx, words };
  }

  // ---- Peoples: how each came to live where an empire of another people once ruled.
  // (Each people's own country, as points of it spread over the whole: gen/landread.js.)
  for (const ck of world.cultures || []) {
    const list = ownGround(world, ck, 120);
    if (!list.length) continue;
    if (!S.some((s) => s.culture === ck)) continue;
    const over = (e) => list.filter((at) => inEmpireAt(e, at)).length >= list.length * 0.3;
    // (A people was in its country before any empire of its own kin rose there.)
    const own = Math.min(0, ...empires.filter((e) => family(e.culture) === family(ck) && over(e)).map((e) => e.start));
    const under = empires.filter((e) => family(e.culture) !== family(ck) && over(e) && e.end < own - 12).sort((a, b) => b.end - a.end)[0];
    if (!under) continue;
    const oldest = Math.min(own, ...S.filter((s) => s.culture === ck && s.foundedBy == null).map((s) => s.founded));
    const ctx = countryTraits(world, rng.shuffle(list.slice()).slice(0, 12));
    const words = { people: people(ck), empire: under.name };
    if (oldest - 5 > under.end + 5) add(rng.int(under.end + 5, Math.min(oldest - 5, under.end + 400)), 'people', fill(draw(rng, T.migrations, ctx).text, words), { people: ck, empire: under.id });
    else add(under.start - 1, 'people', fill(T.subjects, words), { people: ck, empire: under.id, before: true });
  }

  // ---- Realms: founding, and where the court has sat.
  for (const r of realms) {
    const capital = S[r.capital];
    const older = S.filter((s) => s.realm === r.id && TOWN.has(s.tier) && s.founded <= r.founded).sort((a, b) => b.pop - a.pop);
    const seat = capital.founded <= r.founded ? capital : older[0] || null;
    const young = -r.founded <= 12 || (-r.founded <= T.reigns.years[1] && rng.chance(0.5));
    const founder = r.rule === 'crown' && young ? { name: r.rulerName, woman: !!r.rulerWoman } : fresh(r.culture, r.founded);
    const words = { founder: founder.name, title: r.rule === 'crown' ? rulerTitle(r, founder.woman) : r.ruler, realm: r.name, capital: capital.name, seat: seat ? seat.name : '', people: people(r.culture) };
    const text = seat ? draw(rng, T.foundings[r.rule] || T.foundings.crown, knownOf(seat)).text : T.foundings.noSeat[r.rule] || T.foundings.noSeat.crown;
    add(r.founded, 'realm', fill(text, words), { realm: r.id, founding: true });
    if (seat !== capital) add(capital.founded, 'realm', fill(seat ? T.foundings.moved : T.foundings.settled, words), { realm: r.id, moved: true });
    r.founder = founder.name;
    r.firstSeat = seat ? seat.id : null;
    // Who has ruled since: reigns from the founding to the ruler who sits now.
    r.rulers = [];
    if (r.rule !== 'crown') continue;
    const [lo, hi] = T.reigns.years;
    if (young) { r.rulers.push({ name: r.rulerName, title: r.ruler, from: r.founded, to: 0 }); continue; }
    const since = -rng.int(1, Math.min(hi, Math.max(1, -r.founded - lo)));
    let who = founder;
    for (let y = r.founded; y < since;) {
      let to = y + rng.int(lo, hi);
      if (to > since - 3) to = since;
      r.rulers.push({ name: who.name, title: rulerTitle(r, who.woman), from: y, to });
      y = to; who = fresh(r.culture, to);
    }
    r.rulers.push({ name: r.rulerName, title: r.ruler, from: since, to: 0 });
  }

  // ---- Wars between realms whose countries meet.
  // (Where two realms' countries meet, as points of the land: gen/landread.js.)
  const borders = borderPoints(world);
  const warNames = new Map();
  for (const B of borders.values()) {
    const A = realms[B.a], Z = realms[B.b], t0 = Math.max(A.founded, Z.founded), span = -t0;
    if (span < 8) continue;
    const some = B.points.filter((p, k) => k % 3 === 0);
    const forts = S.filter((s) => s.tier === 'fort' && s.fortWhy === 'border' && (s.realm === B.a || s.realm === B.b) && some.some((p) => stepsBetween(p, s.at) <= 6));
    const x = (span / 100) * T.wars.perCentury;
    let n = Math.min(T.wars.most, Math.floor(x) + (rng.chance(x - Math.floor(x)) ? 1 : 0));
    if (forts.length) n = Math.max(n, 1);
    const ctxB = countryTraits(world, rng.shuffle(B.points.slice()).slice(0, 30));
    const river = ctxB.river ? riverNear(some) : null;
    if (!river) delete ctxB.river;
    if (S.some((s) => s.realm === B.a && s.harbour === 'sea') && S.some((s) => s.realm === B.b && s.harbour === 'sea')) ctxB.coast = 1; else delete ctxB.coast;
    const pa = world.peoples && world.peoples[A.culture], pz = world.peoples && world.peoples[Z.culture];
    if (pa && pz && pa.faith !== pz.faith && godOf(Z.culture)) ctxB.otherfaith = 1;
    const heir = empires.find((e) => inEmpireAt(e, S[A.capital].at) && inEmpireAt(e, S[Z.capital].at));
    if (heir) ctxB['in-empire'] = 1;
    const years = [];
    for (let k = 0; k < n; k++) years.push(t0 + rng.int(3, span - 3));
    years.sort((p, q) => p - q);
    for (const y of years) {
      if (years.some((o) => o !== y && Math.abs(o - y) < 12 && o < y)) continue; // (one war at a time)
      const len = Math.min(rng.int(T.wars.years[0], T.wars.years[1]), Math.max(1, -y - 1));
      // (Fought at a point of the border where no place stands and no battle was fought before.)
      const open = some.filter((p) => !S.some((s) => stepsBetween(p, s.at) < 0.5) && !battles.some((o) => stepsBetween(p, o.at) < 1)), field = (open.length ? open : some)[rng.int(0, (open.length ? open : some).length - 1)];
      const off = (s) => stepsBetween(s.at, field);
      const stood = S.filter((s) => s.kind !== 'guard post' && s.founded <= y && off(s) <= 5).sort((p, q) => Math.round(off(p)) - Math.round(off(q)) || q.pop - p.pop)[0] || null;
      const town = S.filter((s) => (s.tier === 'town' || s.tier === 'city') && (s.realm === B.a || s.realm === B.b) && s.founded <= y && !s.sacked && off(s) <= 8).sort((p, q) => off(p) - off(q))[0] || null;
      const ctx = { ...ctxB };
      if (stood) ctx.place = 1;
      if (len >= 5) ctx.long = 1;
      if (town) ctx.town = 1;
      const cause = draw(rng, T.wars.causes, ctx), outcome = draw(rng, T.wars.outcomes, ctx);
      const words = { a: A.name, b: Z.name, river: river || 'river', god: godOf(Z.culture) || '', empire: heir ? heir.name : '', place: stood ? stood.name : '', n: len, town: town ? town.name : '' };
      let name = fill(draw(rng, T.wars.names, ctx).text, words);
      const again = (warNames.get(name) || 0) + 1;
      warNames.set(name, again);
      if (again > 1 && ORD[again]) name = name.replace(/^the /, `the ${ORD[again]} `);
      words.war = name; words.cause = fill(cause.text, words);
      const bits = [fill(T.wars.told, words), fill(stood ? T.wars.battle : T.wars.battleNear, words), fill(outcome.text, words)];
      const e = add(y, 'war', '', { realms: [B.a, B.b], name, to: y + len, at: field, place: stood ? stood.id : null, cause: cause.key, outcome: outcome.key });
      if (outcome.key === 'sack' && town) { town.sacked = { war: name, year: y + len }; e.sacked = town.id; }
      // A ruler who fell there: his reign ends that year, and the next begins.
      for (const r of [A, Z]) {
        if (!r.rulers || r.rulers.length < 2 || !stood || !rng.chance(0.3)) continue;
        const k = r.rulers.findIndex((q) => q.from < y - 1 && q.to > y);
        if (k < 0 || k === r.rulers.length - 1 || r.rulers[k].end) continue;
        r.rulers[k].to = y; r.rulers[k + 1].from = y;
        r.rulers[k].end = { key: 'battle', text: fill(T.reigns.ends.find((q) => q.key === 'battle').text, words) };
        bits.push(fill(T.reigns.fell, { ruler: r.rulers[k].name, title: r.rulers[k].title, realm: r.name }));
      }
      const fort = forts.find((f) => f.founded > y + len && !f.raisedAfter);
      if (fort) { fort.raisedAfter = name; bits.push(fill(T.wars.fort, { fort: fort.name })); }
      e.text = bits.join(' ');
      battles.push({ at: field, war: name, a: A.name, b: Z.name, year: y, place: stood ? stood.name : null });
    }
  }
  // How each past reign ended, and the present ruler's accession.
  for (const r of realms) {
    if (!r.rulers) continue;
    r.rulers.forEach((q, k) => { if (k < r.rulers.length - 1 && !q.end) { const row = draw(rng, T.reigns.ends, {}); q.end = { key: row.key, text: row.text }; } });
    const now = r.rulers[r.rulers.length - 1];
    if (r.rulers.length > 1) add(now.from, 'reign', fill(T.reigns.accession, { ruler: now.name, title: now.title, realm: r.name }), { realm: r.id });
  }

  // ---- The hard years and great works of each realm.
  for (const r of realms) {
    const capital = S[r.capital], from = Math.max(r.founded, capital.founded) + 1, span = -from;
    if (span < 6) continue;
    const ctx = { ...knownOf(capital) };
    if (TOWN.has(capital.tier)) ctx.temple = 1;
    const river = capital.river ? riverNear([capital.at]) : null;
    if (!river) delete ctx.river;
    const x = (span / 100) * T.events.perCentury;
    const n = Math.max(span >= 40 ? 1 : 0, Math.floor(x) + (rng.chance(x - Math.floor(x)) ? 1 : 0));
    const had = [];
    for (let k = 0; k < n; k++) {
      const y = from + rng.int(1, Math.max(1, span - 2));
      const row = draw(rng, T.events.rows, ctx, { skip: (e) => had.some((q) => q.key === e.key && (['walls', 'harbour'].includes(e.key) || Math.abs(q.y - y) < 60)) });
      if (had.some((q) => q.key === row.key && Math.abs(q.y - y) < 60)) continue;
      had.push({ key: row.key, y });
      add(y, 'event', fill(row.text, { realm: r.name, capital: capital.name, river: river || 'river', god: godOf(r.culture) || 'the god' }), { realm: r.id, what: row.key });
    }
  }

  // ---- When each town was founded.
  for (const s of S) {
    if (!TOWN.has(s.tier)) continue;
    const text = s.boom ? fill(T.towns.boom, { town: s.name, reason: s.boom.reason }) : s.foundedBy != null ? fill(T.towns.imperial, { town: s.name, empire: empires[s.foundedBy].name }) : fill(T.towns.plain, { town: s.name });
    add(s.founded, 'town', text, { town: s.id });
  }

  // ---- The ages between: no stretch of years is left with nothing told of it.
  out.sort((a, b) => a.year - b.year);
  const ages = [];
  for (let k = 0; k < out.length; k++) {
    const e = out[k], next = k + 1 < out.length ? out[k + 1].year : 0, gap = next - e.year;
    if (e.kind === 'fall' && gap > 60) {
      const told = empires[e.empire].told;
      ages.push({ year: e.year + 1, kind: 'age', text: fill(draw(rng, T.after, told.ctx).text, { ...told.words, n: gap }), from: e.year, to: next, empire: e.empire });
    } else if (gap > 250) {
      // Within an empire's own years it is that empire's long peace; otherwise the country's.
      const during = empires.find((x) => x.start <= e.year && x.end >= next);
      const here = during ? during.told.ctx : realms.length ? knownOf(S[realms[0].capital]) : {};
      ages.push({ year: e.year + 1, kind: 'age', text: fill(draw(rng, during ? T.heyday : T.quiet, here).text, { n: gap, empire: during ? during.name : '' }), from: e.year, to: next, ...(during ? { empire: during.id } : {}) });
    }
  }
  for (const e of empires) delete e.told;
  const all = [...out, ...ages].sort((a, b) => a.year - b.year || (a.kind === 'age' ? 1 : 0) - (b.kind === 'age' ? 1 : 0));
  all.forEach((e, k) => { e.id = k; });
  for (const r of realms) r.chronicle = all.filter((e) => e.realm === r.id || (e.realms && e.realms.includes(r.id))).map((e) => e.id);
  return all;
}

// For the audit: whether the cause an empire is said to have fallen by is one its own
// country allows (asked of the same table the cause was drawn from).
export function fallFits(world, e) {
  const row = T.falls.find((f) => f.key === e.fall);
  if (!row) return false;
  const ctx = countryTraits(world, [e.at, ...e.cities.map((c) => c.at)]);
  return allowed(row, ctx) || !T.falls.some((f) => allowed(f, ctx));
}

// A realm's present ruler in the line of its rulers ("the 9th of the line of ...").
export function lineText(r) {
  if (!r.rulers || r.rulers.length < 2) return '';
  return fill(T.reigns.line, { nth: nth(r.rulers.length), founder: r.founder });
}
