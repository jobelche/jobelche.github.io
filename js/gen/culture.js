// Cultures: how a people names things, builds, worships, eats, pays, judges and lays out
// its towns.
//
// Nothing about any culture is written here, and none is a real one. It all comes from the
// tables in /data (gen/tables.js), drawn under the rules in gen/traits.js:
//   A KIN is a language and a heart, made up afresh in every world with its own houses, food
//   and law: gen/kin.js puts it together, gen/tongue.js makes its language.
//   A PEOPLE is a part of a kin living one way in one kind of country: a name
//   (people_names), a way of life (ways: the "about"), a style of building (styles), a faith
//   and its temple (faiths, temples), a habit of naming things (naming), and its own money,
//   ranks and manners (gen/kin.js). No two worlds have the same kins, let alone peoples.
// Each choice must suit what is already known (a way of life needs its land, a name must
// fit the country, a temple must be buildable in the people's materials), and each adds
// to what is known for the choices after it.
//
// CULTURES is the register the rest of the program reads: one entry per kin of the world now
// open, under its key ('sheloneth'), one per people of it, under 'kin.name'
// ('sheloneth.river-sheloneth'), which is what a settlement's `culture` holds; and first of
// all 'common', the kin of a town that belongs to no world.
import { peoplesAt } from './landread.js';
export { peoplesAt };
import { makeRng } from './rng.js';
import { neighbors, hexDistance, HEX } from './hexgrid.js';
import { groundAt } from './landread.js';
import { spread, landCell } from './domains.js';
import { TABLES, byKey } from './tables.js';
import { landTraits, plus, blend, fit, allowed, best, draw, offers } from './traits.js';
import { PACKS, packForLand } from './styles.js';
import { makeFaiths } from './faith.js';
import { composeKin, sayings, makeKins, makeCustoms, makeJoins, moneyOf, moneyTraits, suits as suitLand, AVERSIONS, JUSTICE, RANKS, OFFENCES, JOINS, ARTS, HOMES, KITCHENS } from './kin.js';

const WAYS = byKey(TABLES.ways), NAMES = byKey(TABLES.peopleNames);
export const CULTURES = {}, KINS = {};
// Make a kin known to the register, from its recipe.
function registerKin(rec) { KINS[rec.key] = composeKin(rec); CULTURES[rec.key] = KINS[rec.key]; return KINS[rec.key]; }
// (The kin of a town that belongs to no world: always the same one, and always there.)
{
  const [rec] = Object.values(makeKins('common', [{ at: [0, 0], land: { grass: 0.6, river: 1 } }]));
  registerKin({ ...rec, key: 'common' });
}
export const familyOf = (ck) => (CULTURES[ck] ? CULTURES[ck].family : 'common');

// A way of life can favour a shape of house (herders their long houses, riders their
// round tents): the family's own mix, leaned that way.
const lean = (list, prefers, k = 1) => {
  const out = list.map(([s, w]) => [s, w * (1 + ((prefers[s] || 1) - 1) * k)]);
  for (const [s, f] of Object.entries(prefers)) if (!out.some(([x]) => x === s)) out.push([s, 12 * f * k]);
  return out;
};
// One people as a culture: its family's ways, with its own name, its own account of
// itself, its own turn of place-name, and what its way of life changes.
function compose(key, rec) {
  const F = CULTURES[rec.family] || CULTURES.common, W = WAYS[rec.way] || {}, coin = moneyOf(rec);
  return {
    ...F,
    ...(W.prefers ? { shapes: { ...F.shapes, rural: lean(F.shapes.rural, W.prefers), urban: lean(F.shapes.urban, W.prefers, 0.5) } } : {}),
    ...(W.pens != null ? { pens: W.pens } : {}),
    ...(W.planned != null ? { planned: W.planned } : {}),
    name: rec.name, adjective: rec.name, about: W.desc || F.about, people: key, way: rec.way,
    // What it pays in passes as money where a town deals in goods; struck coin is coin.
    money: coin && !coin.coin ? coin.units : null, coinage: coin || null, custom: rec,
    marks: [...new Set([...(F.marks || []), ...(rec.joins || []).flatMap((k) => (JOINS[k] && JOINS[k].marks) || [])])],
    packs: rec.pack ? [rec.pack] : F.packs, habit: rec.habit || F.habit, traits: rec.traits || W.gives || [],
    names: { ...F.names, end: rec.ends && rec.ends.length ? [...rec.ends, ...rec.ends, ...F.names.end] : F.names.end },
  };
}
// Make a world's peoples known to the register. (Called as a world is made, and again
// whenever a saved world is opened: its peoples are its own.)
export function registerPeoples({ kins, peoples }) {
  for (const rec of Object.values(kins || {})) registerKin(rec);
  for (const [key, rec] of Object.entries(peoples || {})) CULTURES[key] = compose(key, rec);
}
// What is said of a people's customs, row by row, for the pages and the sojourner: the idea
// at its heart, how it houses and feeds itself, what it is known for, what it pays in, how
// it judges, who stands above whom, what never to do, and what comes of all that together.
export function customsOf(ck) {
  const C = CULTURES[ck], P = C && C.custom;
  if (!P) return null;
  const m = moneyOf(P), a = AVERSIONS[P.shuns], rank = RANKS[P.rank], off = OFFENCES[P.offence];
  return {
    kin: C.kin, epithet: C.epithet, heart: C.idea, home: HOMES[C.home].text, table: KITCHENS[C.kitchen].text, arts: C.arts.map((k) => ARTS[k].text),
    justice: JUSTICE[C.justice].text, justiceShort: JUSTICE[C.justice].short,
    money: m ? { name: m.name, text: m.text, judged: m.judged, where: m.where, coin: !!m.coin, units: m.units } : null, shuns: a ? a.text : null,
    rank: rank ? { text: rank.text, tell: rank.tell } : null, offence: off ? { text: off.text, mend: off.mend } : null,
    joins: (P.joins || []).map((k) => JOINS[k] && JOINS[k].text).filter(Boolean), words: C.words,
  };
}
// Everything a people is made of, as traits: what the lines of colour are chosen by.
export function customTraits(ck) {
  const C = CULTURES[ck], P = C && C.custom;
  if (!P) return [...((C && C.gives) || [])];
  return [...(P.joins || []).map((k) => `join:${k}`), ...moneyTraits(P), ...(P.shuns ? [`shuns:${P.shuns}`] : []), `rank:${P.rank}`, `offence:${P.offence}`, ...C.gives, ...((WAYS[P.way] && WAYS[P.way].gives) || []).map((x) => `life:${x}`)];
}

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// A world's peoples.
//  1. Four or five kins live in a world, each made for the country of one of its
//     provinces (gen/kin.js).
//  2. Each realm is ruled by the kin that best fits its capital, and its ruling
//     people is made for the land there.
//  3. Each province is settled by a people of the ruling kin: the ruling people
//     itself near the capital, another already in the world if one suits the land, or a
//     new one made for it. A far province may instead be home to a subject people of
//     another kin altogether.
//  4. Fallen empires were often other peoples than those who rule the land now; towns
//     an empire founded keep an old quarter in its style.
// What a people's way of life is checked against besides its land (data/ways.json,
// "unless" and "only"): whether a seat of its is a city, whether one stands on the sea,
// and whether another realm has a place within reach (data/setting.json, "peoples").
export function seatState(settlements, seat) {
  const st = {}, near = (TABLES.setting.peoples && TABLES.setting.peoples.preyWithin) || 20;
  if (!seat) return st;
  if (seat.tier === 'capital' || seat.tier === 'city') st.urban = 1;
  if (seat.coastal) st.shore = 1;
  if (settlements.some((o) => o.realm >= 0 && o.realm !== seat.realm && Math.hypot(o.at[0] - seat.at[0], o.at[1] - seat.at[1]) <= near * HEX * Math.sqrt(3))) st.prey = 1; // (within so many hex steps, as the crow flies)
  return st;
}
// The state of a people: of all the seats it holds (and of an empire it once raised).
export function peopleState(world, ck) {
  const st = {}, S = world.settlements, take = (x) => { for (const k of Object.keys(x)) st[k] = 1; };
  for (const r of world.realms) if (r.culture === ck) take(seatState(S, S[r.capital]));
  for (const p of world.provinces) if (p.culture === ck) take(seatState(S, S[p.seat]));
  for (const e of world.empires || []) if (e.culture === ck) take({ urban: 1, prey: 1 });
  return st;
}
// What is heard and seen in a people's streets: how it says hello, a proverb or two, the
// worst polite thing it can say, and things to describe (data/flavor.json). Which of them,
// goes by the place, so that two towns of one people are not described in the same words.
export function voiceOf(ck, seed, town = '') {
  const rng = makeRng(`${seed}:voice`), traits = customTraits(ck), C = CULTURES[ck] || {};
  const some = (kind, n) => rng.shuffle(sayings(traits, kind)).slice(0, n).map((t) => t.replace('{town}', town).replace('{kin}', C.kin || ''));
  return { greet: some('greet', 1)[0] || null, proverbs: some('proverb', 2), insult: some('insult', 1)[0] || null, sights: some('sight', 2) };
}
export const wayFits = (way, st) => !!way && !(way.unless || []).some((k) => st[k]) && (way.only || []).every((k) => st[k]);
export const wayOf = (people) => (people ? WAYS[people.way] : null);

export function assignCultures(world) {
  const { seed, hexes, settlements, realms, empires, provinces } = world;
  const rng = makeRng(`${seed}:culture`);
  // (The land of a place, or of an old empire's heart: the ground it stands on, gen/settlements.js.)
  const land = (x) => landTraits(groundAt(world, x.at, x.tier || 'city'));
  const seats = provinces.map((p) => land(settlements[p.seat]));
  const kins = makeKins(seed, provinces.map((p, k) => ({ at: settlements[p.seat].at, land: seats[k] })));
  const FAM = Object.fromEntries(Object.values(kins).map((rec) => [rec.key, registerKin(rec)])), pool = Object.values(FAM), suit = (f, ctx) => suitLand(f.likes, ctx);
  // Peoples differ: a kin already chosen is less likely to be chosen again.
  const used = {};
  const family = (ctx, spread = 1.6, among = pool) => {
    const scored = among.map((f) => [f.key, suit(f, ctx) + rng.next() * 1.5 - (used[f.key] || 0) * spread]).sort((a, b) => b[1] - a[1]);
    used[scored[0][0]] = (used[scored[0][0]] || 0) + 1;
    return scored[0][0];
  };

  const peoples = {}, lands = {}, namesTaken = new Set(), waysTaken = new Set();
  // A name and a way of life must be about the same country. Each is tied to the kinds
  // of land it needs or strongly likes (a shore, a forest, the hills ...); if both are
  // tied to some and share none, they do not go together: no "Coast" people of upland
  // millet farmers, however near the sea their hills are. (Names that imply a way of
  // life, the Horse clans or the Boat People, ask for it in the table itself.)
  const LANDS = { coast: 1, river: 1, lake: 1, swamp: 1, forest: 1, grass: 1, hills: 1, high: 'hills', mountain: 'hills', desert: 1 };
  const landsOf = (e) => {
    const out = new Set(), add = (k) => { if (LANDS[k]) out.add(LANDS[k] === 1 ? k : LANDS[k]); };
    for (const [k, v] of Object.entries(e.likes || {})) if (v >= 1) add(k);
    for (const k of (e.needs || []).flat()) add(k);
    return out;
  };
  const agree = (a, b) => { const A = landsOf(a), B = landsOf(b); return !A.size || !B.size || [...A].some((k) => B.has(k)); };
  // A new people for this family in this land: a way of life the land allows, then a
  // name that fits both. (Neither is used twice in one world.)
  const invent = (fam, ctx) => {
    const F = FAM[fam], c = plus(ctx, F.gives);
    const way = best(rng, TABLES.ways, c, { skip: (e) => waysTaken.has(e.key), luck: 6, pull: 0.6 });
    const c2 = plus(c, way.gives), called = (e) => e.key.replace('{kin}', F.name);
    const nm = best(rng, TABLES.peopleNames, c2, { skip: (e) => namesTaken.has(called(e)) || !agree(e, way), luck: 8, pull: 0.5 });
    const likes = { ...(way.likes || {}) };
    for (const [k, v] of Object.entries(nm.likes || {})) likes[k] = Math.max(likes[k] || 0, v);
    // Its place-names take the endings the family uses for the land it likes most.
    const top = Object.entries(likes).filter(([k]) => F.landEnds && F.landEnds[k]).sort((a, b) => b[1] - a[1])[0];
    return { key: `${fam}.${slug(called(nm))}`, family: fam, name: called(nm), way: way.key, nameKey: nm.key, likes, ends: top ? F.landEnds[top[0]] : [] };
  };
  const suits = (p, ctx) => { const c = plus(ctx, FAM[p.family].gives); return allowed(WAYS[p.way], c) && allowed(NAMES[p.nameKey], c); };
  const people = (fam, ctx, pull = {}) => {
    const fresh = invent(fam, ctx), kin = Object.values(peoples).filter((p) => p.family === fam);
    // A people already in the world is taken if it suits this land about as well as a
    // new one would: new peoples are not made without need.
    let pick = null, ps = fit(fresh.likes, ctx) - 1 - 0.35 * kin.length;
    for (const p of kin) {
      if (!suits(p, ctx)) continue;
      const sc = fit(p.likes, ctx) + (pull[p.key] || 0) + rng.next() * 0.5;
      if (sc > ps) { ps = sc; pick = p; }
    }
    if (!pick) { pick = fresh; peoples[fresh.key] = fresh; namesTaken.add(fresh.name); waysTaken.add(fresh.way); }
    (lands[pick.key] = lands[pick.key] || []).push(ctx);
    return pick.key;
  };

  const ruling = {};
  for (const r of realms) {
    const cap = settlements[r.capital];
    r.family = family(land(cap));
    r.culture = people(r.family, land(cap), ruling); // (two realms of one family are seldom the same people)
    ruling[r.culture] = -1.5;
    const subjects = rng.shuffle(pool.filter((f) => f.key !== r.family)).slice(0, rng.weighted([[0, 2], [1, 5], [2, 3]]));
    for (const pid of r.provinces) {
      const p = provinces[pid], seat = settlements[p.seat], ctx = land(seat);
      if (seat.id === r.capital) { p.culture = r.culture; continue; }
      const d = Math.hypot(seat.at[0] - cap.at[0], seat.at[1] - cap.at[1]) / (HEX * Math.sqrt(3));
      if (subjects.length && d >= 5 && rng.chance(Math.min(0.6, 0.15 + (d - 5) * 0.05))) {
        const fam = subjects.map((f) => [f.key, suit(f, ctx) + rng.next() * 0.8]).sort((a, b) => b[1] - a[1])[0][0];
        p.culture = people(fam, ctx);
      } else p.culture = people(r.family, ctx, { [r.culture]: d < 6 ? 0.9 : 0.2 });
    }
  }
  for (const e of empires) e.culture = people(family(land(e), 0.8), land(e));
  const at = (hx) => (hx.province >= 0 ? provinces[hx.province].culture : hx.realm >= 0 ? realms[hx.realm].culture : null);
  for (const s of settlements) {
    // (Of the people whose ground it stands on: its province's, or its realm's.)
    s.culture = at(s) || people(family(land(s)), land(s)); // (the wilds belong to whichever people best fit them)
    if (s.foundedBy != null) {
      const ec = empires[s.foundedBy].culture;
      if (ec !== s.culture) s.oldCulture = ec;
    }
  }
  const cultures = [];
  const add = (k) => { if (k && !cultures.includes(k)) cultures.push(k); };
  realms.forEach((r) => add(r.culture)); provinces.forEach((p) => add(p.culture)); settlements.forEach((s) => add(s.culture)); empires.forEach((e) => add(e.culture));
  // A people's way of life against its own state. The ways were drawn for the land; one
  // that the people's state rules out (riders who hold a fixed house to be a kind of
  // grave do not rule from a city; nobody lives by raiding with no one in reach) gives
  // place to another the land allows and the people's name still fits. (Chosen with dice
  // of its own, after everything else, so that nothing else in the world is moved by it.)
  const side = makeRng(`${seed}:ways`);
  for (const k of cultures) {
    const p = peoples[k], st = peopleState({ settlements, realms, provinces, empires }, k);
    if (!p || wayFits(WAYS[p.way], st)) continue;
    const F = FAM[p.family], c = plus(blend(lands[k] || [{}]), F.gives), nm = NAMES[p.nameKey], taken = new Set(Object.values(peoples).map((q) => q.way));
    const ok = (e) => !taken.has(e.key) && wayFits(e, st) && allowed(e, c) && (!nm || (allowed(nm, plus(c, e.gives)) && agree(nm, e)));
    const pool = TABLES.ways.filter(ok);
    if (!pool.length) continue;
    const other = best(side, pool, c, { luck: 6, pull: 0.6 });
    if (other && ok(other)) p.way = other.key;
  }
  // What is kept of each people: the table entries it is made of.
  const kept = {}, homes = {};
  for (const k of cultures) { const p = peoples[k]; kept[k] = { family: p.family, name: p.name, way: p.way, ends: p.ends }; homes[k] = blend(lands[k]); }
  // (A kin nobody belongs to in the end is not kept.)
  const keptKins = Object.fromEntries(Object.values(kins).filter((q) => cultures.some((k) => kept[k].family === q.key)).map((q) => [q.key, q]));
  registerPeoples({ kins: keptKins, peoples: kept });
  return { cultures, kins: keptKins, peoples: kept, homes };
}

// How each people of this world builds, names things and believes, drawn from the seed
// under what is known of it (its homeland, its family, its way of life): a style pack of
// those its family's builders know, a habit of naming, and a faith with the shape of its
// temples. Then each province takes the pack that suits its own land.
export function settleStyles(world) {
  const { seed, hexes, settlements, provinces, cultures, kins, peoples, homes, realms } = world;
  const rng = makeRng(`${seed}:style`), known = {}, built = {}, FAM = KINS;
  for (const k of cultures) {
    const rec = peoples[k], F = FAM[rec.family], W = WAYS[rec.way];
    let ctx = plus(plus(homes[k] || {}, F.gives), W.gives);
    // The pack: land first, then the family's habit (its packs are listed most usual
    // first). A way of building another people of this world has already taken is much
    // less likely, so that the peoples of one map do not all build alike.
    const among = offers(TABLES.styles.filter((p) => F.packs.includes(p.key)), ctx, { base: 0.35, bonus: (p) => [2.4, 1.2, 0.6][F.packs.indexOf(p.key)] || 0.2 });
    const pack = rng.weighted(among.map(([p, w]) => [p, w * 0.3 ** (built[p.key] || 0)]));
    built[pack.key] = (built[pack.key] || 0) + 1;
    rec.pack = pack.key; ctx = plus(ctx, pack.gives);
    // Its habit of naming: one of those its family knows, that suits how it lives.
    const habits = F.habits.filter(([h]) => { const e = TABLES.naming.find((x) => x.key === h); return e && allowed(e, ctx); });
    rec.habit = rng.weighted(habits.length ? habits : F.habits);
    rec.traits = [...(W.gives || []), ...(pack.gives || [])];
    known[k] = ctx;
  }
  // What it pays in, what it will not touch, how rank shows and what gives offence.
  const cr = makeRng(`${seed}:customs`), used = {};
  for (const k of cultures) known[k] = makeCustoms(cr, peoples[k], kins[peoples[k].family], known[k], used);
  // (What a town of theirs is known by, for every choice made in it later.)
  for (const k of cultures) { const p = peoples[k]; p.traits = [...p.traits, ...moneyTraits(p), ...(p.shuns ? [`shuns:${p.shuns}`] : []), `rank:${p.rank}`]; }
  registerPeoples({ kins, peoples });
  // What each realm's treasury holds, by its ruling people's money: coin, goods that
  // pass as money, or full storehouses and a roll of labour owed. (An army has to be
  // paid or fed by somebody; no realm runs on what neighbours remember of each other.)
  const tr = makeRng(`${seed}:treasury`);
  for (const r of realms || []) r.treasury = tr.weighted(Object.entries((CULTURES[r.culture].coinage || {}).pay || { coin: 1 }));
  const F = makeFaiths(seed, cultures, CULTURES, known);
  for (const k of cultures) peoples[k].faith = F.of[k];
  // And, last, what comes of it all together: the joins (data/joins.json).
  const jr = makeRng(`${seed}:joins`), met = {};
  for (const k of cultures) peoples[k].joins = makeJoins(jr, plus(known[k], [`faith:${F.faiths[F.of[k]].kind}`]), WAYS[peoples[k].way].gives || [], met);
  registerPeoples({ kins, peoples });
  for (const p of provinces) p.pack = packForLand(FAM[peoples[p.culture].family].packs, peoples[p.culture].pack, groundAt(world, settlements[p.seat].at, 'town'), `${seed}:${p.id}`);
  return { faiths: F.faiths };
}

// Cultures fade and mix with distance: a people is strongest on its own ground, its
// neighbours leak in near the borders, and the culture of any old empire whose heartland
// a place was survives as an older layer underneath (old stones in new walls).
//
// The blend is worked out on the land, not hex by hex: how far each piece of ground lies
// from each people's own country, going over the land itself (round a bay, not across it),
// and from the middle of each old empire. It is kept as a raster of the land a third of a
// hex across (domains.peoples: for each people, its share of every cell). A hex reads the
// blend at its middle, and a place at the spot it was founded on.
const PEOPLE_CELL = 4; // cells of the land's raster to one cell of the peoples'
const HOME = { scale: 3.5, w: 1 }, OLD = { scale: 0.6, w: 0.35, shows: 0.08 }, LEAST = 0.02;
export function blendCultures(world) {
  const { hexes, settlements, empires, ruins, provinces, realms } = world, G = world.ground, D = world.domains, N = G.N;
  const keys = [], idx = (c) => { let i = keys.indexOf(c); if (i < 0) { i = keys.length; keys.push(c); } return i; };
  // Whose country each cell of the land is: its province's people, or its realm's.
  const own = new Int16Array(N).fill(-1);
  for (let k = 0; k < N; k++) {
    if (!D.land[k]) continue;
    const p = D.sphereProvince[k], r = D.sphere[k], c = p >= 0 ? provinces[p].culture : r >= 0 ? realms[r].culture : null;
    if (c) own[k] = idx(c);
  }
  for (const e of empires) idx(e.culture);
  // The peoples' raster: each of its cells stands for the land at its middle (or, where
  // that is water, for some land in it).
  const pw = Math.ceil(G.W / PEOPLE_CELL), ph = Math.ceil(G.H / PEOPLE_CELL), n = pw * ph, at = new Int32Array(n).fill(-1);
  for (let j = 0; j < ph; j++) for (let i = 0; i < pw; i++) {
    const cx = Math.min(G.W - 1, i * PEOPLE_CELL + (PEOPLE_CELL >> 1)), cy = Math.min(G.H - 1, j * PEOPLE_CELL + (PEOPLE_CELL >> 1));
    if (D.land[cy * G.W + cx]) { at[j * pw + i] = cy * G.W + cx; continue; }
    find: for (let dy = 0; dy < PEOPLE_CELL; dy++) for (let dx = 0; dx < PEOPLE_CELL; dx++) { const x = i * PEOPLE_CELL + dx, y = j * PEOPLE_CELL + dy; if (x < G.W && y < G.H && D.land[y * G.W + x]) { at[j * pw + i] = y * G.W + x; break find; } }
  }
  const acc = keys.map(() => new Float32Array(n)), old = new Int8Array(n).fill(-1), oldW = new Float32Array(n), scratch = new Int16Array(N);
  const layer = (seeds, key, scale, w, empire = -1) => {
    const reach = scale * Math.log(w / LEAST), d = spread(G, seeds, () => reach, scratch, true), a = acc[key];
    for (let q = 0; q < n; q++) {
      if (at[q] < 0 || !(d[at[q]] < Infinity)) continue;
      const wgt = w * Math.exp(-d[at[q]] / scale);
      if (wgt < LEAST) continue;
      a[q] += wgt;
      if (empire >= 0 && wgt > OLD.shows && wgt > oldW[q]) { oldW[q] = wgt; old[q] = empire; }
    }
  };
  keys.forEach((c, key) => {
    const seeds = [];
    for (let k = 0; k < N; k++) if (own[k] === key) seeds.push([k, 0]);
    if (seeds.length) layer(seeds, key, HOME.scale, HOME.w);
  });
  for (const e of empires) layer([[landCell(G, e.at[0], e.at[1]), 0]], keys.indexOf(e.culture), e.radius * OLD.scale, OLD.w, e.id);
  const share = new Uint8Array(keys.length * n), has = new Uint8Array(n), oldB = new Uint8Array(n);
  for (let q = 0; q < n; q++) {
    let tot = 0;
    for (const a of acc) tot += a[q];
    if (at[q] < 0 || !tot) { old[q] = -1; continue; }
    has[q] = 1;
    acc.forEach((a, k) => { share[k * n + q] = a[q] ? Math.max(1, Math.round((a[q] / tot) * 255)) : 0; });
    oldB[q] = Math.min(255, Math.round(oldW[q] * 255));
  }
  D.peoples = { W: pw, H: ph, CS: G.CS * PEOPLE_CELL, keys, share, has, old, oldW: oldB };
  for (const s of settlements) {
    // (At the spot the place was founded on, not its hex's middle.)
    const here = peoplesAt(world, s.at[0], s.at[1]).mix;
    const mix = (here.length ? here : [[s.culture, 1]]).map(([c, w]) => [c, w]);
    // The people of the place dominate in their own towns even near a border.
    const own = mix.find(([c]) => c === s.culture);
    if (own) own[1] = Math.max(own[1], 0.55); else mix.unshift([s.culture, 0.55]);
    const tot = mix.reduce((a, [, w]) => a + w, 0);
    s.cultureMix = mix.map(([c, w]) => [c, w / tot]).filter(([, w]) => w >= 0.04).sort((a, b) => b[1] - a[1]);
    // An older people's style survives in a town's old quarter only where that people
    // built there: in a town their empire founded (set when cultures were assigned), or
    // one that has grown up beside one of their ruins and is built of its stones. A town
    // founded on old imperial ground long after the empire fell has no such quarter.
    const beside = (ruins || []).find((r) => r.beside === s.id);
    if (!s.oldCulture && beside && empires[beside.empire] && empires[beside.empire].culture !== s.culture) s.oldCulture = empires[beside.empire].culture;
  }
}
