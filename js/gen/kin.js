// Kins: how a people is put together from parts, so that hardly any two are ever alike.
//
// A KIN is a group of peoples with one language and one heart. It is made afresh in every
// world out of separate tables, each drawn on its own and none of them a real culture:
//   heart      the one idea everything bends to (data/hearts.json): debts that must never be
//              paid in full, a town that walks, a people awake only at night
//   tongue     an invented language (data/tongues.json, gen/tongue.js)
//   home       how a house and a street are set out (data/homes.json)
//   kitchen    what is eaten and drunk (data/kitchens.json)
//   arts       two things it makes better than anyone (data/arts.json)
//   justice    how a wrong is settled (data/justice.json)
//   labels     what it calls an inn, a keep, a market (data/labels.json)
// Each PEOPLE of a kin then has parts of its own: a way of life (data/ways.json), what it
// pays in and what it will not touch (data/currencies.json), how rank is shown
// (data/ranks.json) and the thing a stranger gets wrong (data/offences.json), beside its way
// of building, its faith and its habit of naming (gen/culture.js).
//
// Two things keep this from being a list of oddities. The land comes first: every table says
// what country it needs or likes (gen/traits.js), and each choice adds to what is known for
// the next, so shell money is found by the sea and people who live by night where the days
// are hot. And where two traits meet they make a third (data/joins.json): a people that
// wakes at night and also rides, rides with lamps on the harness.
//
// 'echo' marks an entry that leans on some real tradition. No people may lean on any one of
// them more than twice (hearts.json, "echoes"), and the names are screened against real ones.
import { TABLES, byKey } from './tables.js';
import { makeRng } from './rng.js';
import { allowed, fit, plus, offers } from './traits.js';
import { PALETTES, makeTongue } from './tongue.js';

const H = TABLES.hearts, HEARTS = byKey(H.hearts), HOMES = byKey(TABLES.homes.homes), KITCHENS = byKey(TABLES.kitchens.kitchens), ARTS = byKey(TABLES.arts.arts);
export const JUSTICE = byKey(TABLES.justice.justice), RANKS = byKey(TABLES.ranks.ranks), OFFENCES = byKey(TABLES.offences.offences);
// The moneys there are: those of the table, and every shape of token in every material that
// takes it (data/currencies.json, "tokens"). Bead money is one thing, and what the bead is
// made of is what the country has: shell where there is water, bone where there are herds.
const TOKENS = TABLES.currencies.tokens;
export const CURRENCIES = [...TABLES.currencies.currencies, ...TOKENS.stuffs.flatMap((s) => s.takes.map((k) => {
  const f = TOKENS.forms.find((x) => x.key === k), say = (t) => t.replace('{adj}', s.adj).replace('{of}', s.of).replace('{good}', s.good).replace('{best}', s.best);
  return {
    key: `${s.key}-${f.key}`, stuff: s.key, form: f.key, weight: TOKENS.weight / s.takes.length, reach: s.reach, needs: s.needs, not: s.not, likes: s.likes, echo: s.echo, pay: TOKENS.pay,
    name: say(f.name), units: f.units.map(([name, plural, cp]) => ({ name: say(name), plural: say(plural), cp })), text: say(f.text), judged: `${f.judged} ${s.judged}`, where: s.where, from: s.from,
    gives: ['money:token', `money:${s.key}`, `money:${f.key}`],
  };
}))];
export const MONEY = byKey(CURRENCIES), AVERSIONS = byKey(TABLES.currencies.aversions), JOINS = byKey(TABLES.joins.joins);
export { HEARTS, HOMES, KITCHENS, ARTS };

// ---- A kin as the rest of the program reads it ------------------------------------------
// What is kept with a world is the recipe (which heart, which home, the words of its
// tongue); this makes the whole of it from the tables, the same every time.
const clampTown = ([wall, citadel, gates], k, up) => { const w = Math.min(0.96, wall * k + up); return { wall: w, citadel: Math.min(citadel, (1 - w) * 0.7), gates: Math.min(gates, (1 - w) * 0.25) }; };
export function composeKin(rec) {
  const h = HEARTS[rec.heart], home = HOMES[rec.home], kit = KITCHENS[rec.kitchen], arts = rec.arts.map((k) => ARTS[k]), T = rec.tongue, k = h.wall ?? 1;
  const first = [...T.women, ...T.men];
  // (A tongue that puts the house before the given name has only houses to put there: no
  // "of the Low Course Shelin".)
  const by = h.bynames.map((b, i) => b.replace('{first}', T.men[(i * 5 + 3) % T.men.length]));
  const family = T.first ? [...T.houses, ...by.filter((b) => !b.includes(' '))] : [...T.houses, ...by, ...T.houses.slice(0, 4), 'of {place}'];
  const town = clampTown(home.town, k, 0);
  return {
    key: rec.key, family: rec.key, kin: rec.name, name: rec.name, adjective: rec.name, epithet: h.folk, heart: h.key, idea: h.idea, desc: h.idea, about: h.idea, lore: h.idea,
    shapes: home.shapes, tech: home.tech, pens: home.pens, bigPens: h.key === 'moving', planned: !!(home.planned || h.planned), tank: !!home.tank, palette: home.palette, packs: home.packs,
    labels: rec.labels, creeds: h.creeds, habits: h.habits, habit: h.habits[0][0], signs: [...h.signs, ...rec.signs], looks: [...h.looks, ...rec.looks],
    eponym: { p: 0.12, ends: T.end.slice(0, 4) },
    names: {
      start: T.start, mid: T.mid, end: T.end, first, women: T.women, family, familyFirst: T.first || undefined, gods: T.gods, domains: h.domains, realm: h.realms.map((r) => r[0]),
      tavern: ['The {a} {b}'], ta: [...kit.ta, ...h.looks, ...rec.looks.slice(0, 2)], tb: [...kit.tb, ...h.signs, ...rec.signs.slice(0, 3)],
    },
    realms: h.realms, provinces: h.provinces, food: kit.food, drinks: kit.drinks, generic: !!kit.generic,
    likes: rec.likes, landEnds: T.landEnds, words: T.words, color: rec.color,
    gives: [`heart:${h.key}`, `home:${home.key}`, `kitchen:${kit.key}`, `justice:${rec.justice}`, ...(h.gives || []), ...(home.gives || []), ...(kit.gives || []), ...arts.flatMap((a) => a.gives || [])],
    defence: { town, city: clampTown(home.town, k, 0.22), capital: clampTown(home.town, k, 0.38), village: { wall: Math.min(0.2, home.town[0] * k * 0.14), citadel: 0.02, gates: 0.02 } },
    marks: h.marks || [], arts: rec.arts, home: home.key, kitchen: kit.key, justice: rec.justice, traits: [],
  };
}

// ---- Making them ------------------------------------------------------------------------
const echoes = (list) => { const n = {}; for (const e of list) for (const x of (e && e.echo) || []) n[x] = (n[x] || 0) + 1; return n; };
export const echoesOf = (parts) => echoes(parts);
// Whether one more entry would make a people lean on a real tradition too often.
const leans = (e, parts) => (e.echo || []).some((x) => (echoes(parts)[x] || 0) >= H.echoes);

function makeKin(rng, ctx, used, taken) {
  // One of a table for this country: what the land allows, by its own weight and how well the
  // land suits it; one another kin of this world has taken already is much less likely.
  const pick = (rows, table, c, parts, again = H.again) => {
    const from = offers(rows, c, { base: 0.5, pull: 1, skip: (e) => leans(e, parts) }).map(([e, w]) => [e, w * again ** (used[`${table}:${e.key}`] || 0)]);
    const e = rng.weighted(from);
    used[`${table}:${e.key}`] = (used[`${table}:${e.key}`] || 0) + 1;
    return e;
  };
  const heart = pick(H.hearts, 'heart', ctx, [], 0.0001);
  let c = plus(ctx, [`heart:${heart.key}`, ...(heart.gives || [])]);
  const home = pick(TABLES.homes.homes, 'home', c, [heart]); c = plus(c, home.gives);
  const kitchen = pick(TABLES.kitchens.kitchens, 'kitchen', c, [heart, home]); c = plus(c, kitchen.gives);
  const arts = [pick(TABLES.arts.arts, 'art', c, [heart, home, kitchen], 0.05)]; arts.push(pick(TABLES.arts.arts.filter((a) => a !== arts[0]), 'art', c, [heart, home, kitchen], 0.05));
  for (const a of arts) c = plus(c, a.gives);
  const justice = pick(TABLES.justice.justice, 'justice', c, [heart, home, kitchen, ...arts], 0.02);
  const palette = pick(PALETTES, 'sounds', {}, [], 0.0001), tongue = makeTongue(rng, palette, taken);
  const labels = {};
  for (const [type, rows] of Object.entries(TABLES.labels.labels)) labels[type] = rng.weighted(rows.filter((r) => allowed(r, c)).map((r) => [r, r.weight ?? 3])).label;
  // (What draws a kin to a country is what draws its heart, its houses and its table there.)
  const likes = {};
  for (const e of [heart, home, kitchen]) for (const [k, v] of Object.entries(e.likes || {})) likes[k] = Math.round(((likes[k] || 0) + v) * 100) / 100;
  const colors = H.colors.filter((x) => !used[x]), color = rng.pick(colors.length ? colors : H.colors); used[color] = 1;
  const some = (rows, own) => rng.shuffle(rows.filter((x) => !own.includes(x))).slice(0, H.more.take);
  return {
    key: tongue.folk.toLowerCase(), name: tongue.folk, heart: heart.key, home: home.key, kitchen: kitchen.key, arts: arts.map((a) => a.key), justice: justice.key,
    labels, signs: some(H.more.signs, heart.signs), looks: some(H.more.looks, heart.looks), color, likes, tongue,
  };
}

// The kins of a world: four or five, each made for the country of one of its provinces, and
// those provinces as far from one another as they come. seats: [{ at, land }].
export function makeKins(seed, seats) {
  const rng = makeRng(`${seed}:kins`), used = {}, taken = new Set(), kins = {}, homes = [];
  const n = rng.int(H.perWorld[0], H.perWorld[1]), left = seats.slice();
  for (let k = 0; k < n; k++) {
    const far = (s) => (homes.length ? Math.min(...homes.map((h) => Math.hypot(h.at[0] - s.at[0], h.at[1] - s.at[1]))) : 0);
    const best = left.map((s) => [s, far(s) * (0.6 + rng.next() * 0.8) + rng.next()]).sort((a, b) => b[1] - a[1])[0];
    const home = best ? best[0] : seats.length ? rng.pick(seats) : { at: [0, 0], land: {} };
    left.splice(left.indexOf(home), best ? 1 : 0); homes.push(home);
    const kin = makeKin(rng, home.land, used, taken);
    kins[kin.key] = kin;
  }
  return kins;
}

// How well a kin suits a land, on one scale for all of them (one whose table lists many
// likings is not thereby at home everywhere).
export const suits = (likes, ctx) => (fit(likes, ctx) / Math.max(1, Object.values(likes || {}).reduce((a, v) => a + Math.abs(v), 0))) * 4;

// ---- What each people of a kin has of its own --------------------------------------------
// A people's money, with where its people get the stuff of it, if that is told apart.
export function moneyOf(rec) {
  const m = MONEY[rec.money], f = m && m.from && (m.from.find((x) => x.key === rec.from) || m.from[0]);
  return f ? { ...m, where: f.where } : m;
}
export const moneyTraits = (rec) => [`money:${rec.money}`, ...((MONEY[rec.money] || {}).gives || []), ...(rec.from ? [`from:${rec.from}`] : [])];
export const partsOf = (rec, kin) => [HEARTS[kin.heart], HOMES[kin.home], KITCHENS[kin.kitchen], ...kin.arts.map((k) => ARTS[k]), JUSTICE[kin.justice], MONEY[rec.money], AVERSIONS[rec.shuns], RANKS[rec.rank], OFFENCES[rec.offence]].filter(Boolean);
// Money, aversion, rank and offence, drawn in that order, each under what is known so far;
// no two peoples of a world share one if there is another to be had.
export function makeCustoms(rng, rec, kin, ctx, used) {
  let c = ctx;
  const pick = (rows, table, field) => {
    const parts = partsOf(rec, kin), free = rows.filter((e) => allowed(e, c) && !leans(e, parts));
    const e = rng.weighted(offers(free.length ? free : rows, c, { base: 0.5, pull: 1 }).map(([x, w]) => [x, w * 0.04 ** ((used[`${table}:${x.key}`] || 0) + (used[`stuff:${x.stuff}`] || 0)) * 0.5 ** (used[`form:${x.form}`] || 0)]));
    used[`${table}:${e.key}`] = (used[`${table}:${e.key}`] || 0) + 1;
    rec[field] = e.key; c = plus(c, [`${table}:${e.key}`, ...(e.gives || [])]);
    return e;
  };
  const C = TABLES.currencies, m = pick(CURRENCIES, 'money', 'money');
  if (m.stuff) for (const k of [`stuff:${m.stuff}`, `form:${m.form}`]) used[k] = (used[k] || 0) + 1;
  // (Shell is got from whatever water this people has: a sea, a river, a ditch.)
  delete rec.from;
  if (m.from) {
    const at = m.from.filter((f) => allowed(f, c));
    rec.from = rng.weighted((at.length ? at : m.from).map((f) => [f.key, 0.2 + Math.max(0, ...f.by.map((k) => c[k] || 0))]));
    c = plus(c, [`from:${rec.from}`]);
  }
  // (Whoever pays in struck metal has got over any dislike of it.)
  if (rng.chance(C.chance)) pick(C.aversions.filter((a) => !(m.coin && a.key === 'gold')), 'shuns', 'shuns'); else delete rec.shuns;
  pick(TABLES.ranks.ranks, 'rank', 'rank');
  pick(TABLES.offences.offences, 'offence', 'offence');
  return c;
}
// Where two of its traits meet: two or three rows of the table of joins, the rarer first,
// and no two of them about the same pair.
export function makeJoins(rng, ctx, life, used) {
  const J = TABLES.joins, c = plus(ctx, life.map((x) => `life:${x}`)), out = [], spent = new Set();
  let list = J.joins.filter((j) => allowed(j, c)).map((j) => [j, (j.weight ?? 3) * 0.01 ** (used[j.key] || 0)]);
  const n = rng.int(J.take[0], J.take[1]);
  while (out.length < n && list.length) {
    const j = rng.weighted(list), met = j.needs.flat().filter((k) => (c[k] || 0) > 0 && !k.startsWith('heart:'));
    out.push(j.key); used[j.key] = (used[j.key] || 0) + 1;
    // (All that is known of its money, shape and stuff and source, is one subject.)
    const about = (k) => k.replace(/^(money|from):.*/, 'money');
    for (const k of met) spent.add(about(k));
    list = list.filter(([x]) => x !== j && !x.needs.flat().some((k) => spent.has(about(k))));
  }
  return out;
}

// ---- What is said of them ---------------------------------------------------------------
// The lines of colour a people may be given, by kind (data/flavor.json): those of every trait
// it has, and of the joins it was given.
export function sayings(traits, kind) {
  const out = [];
  for (const t of new Set(traits)) for (const line of (TABLES.flavor.lines[t] && TABLES.flavor.lines[t][kind]) || []) out.push(line);
  return out;
}
