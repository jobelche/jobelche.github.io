// What a party finds when exploring a single hex.
import { makeRng } from './rng.js';
import { personOf, firstName } from './names.js';
import { BIOMES } from './land.js';
import { neighbors, hexAt, HEX } from './hexgrid.js';
import { cellAt } from './domains.js';
import { TABLES } from './tables.js';
import { landTraits, allowed, fit } from './traits.js';
import { CULTURES } from './culture.js';
import { seasonOfDay } from './calendar.js';

// Everything a party can meet or find is data (data/hexcrawl.json).
// Encounters use a 2d6 reaction roll: 2 is potentially violent, 12 is friendly ("bands").
// The roll is modified by where you are: near towns and on travelled roads people are
// mostly honest folk going about their business; far from both, desperate ones. What is
// met at each band is drawn from "land", with the less friendly bands coloured by the
// kind of country ("biomeDanger"); on water from "sea", or from "lake" (a lake has no
// pirates or warships: fishermen, ferrymen, the weather and the odd toll-boat).
// The table also holds what may stand in a hex ("features"), its rumours, what the land
// yields, the weather, who lives out there, the words landmarks are named from, how hard
// foraging is, and how far each size of place makes the country round it safer ("reach").
//
// None of it is drawn blind. Each entry says what it needs of the hex (gen/traits.js),
// and the hex is asked what is known of it: its land, whether a road runs through it,
// whether anyone lives there or near, whose it is, and what the world's roads have built
// at its river. So a toll bridge stands only where a road has a bridge, charcoal is burnt
// only in a wood with people to burn it, nobody tends a shrine or keeps a lodge in empty
// country, and it does not rain most days in the desert or lie hot and still on the
// snow. A local bears a name of the people whose country it is.
const X = TABLES.hexcrawl;
const BANDS = X.bands, POOLS = X.land, BIOME_DANGER = X.biomeDanger, SEA = X.sea, LAKE = X.lake;
const RESOURCES = X.resources, SEASONS = X.seasons || { names: ['spring'], shift: {}, heat: 2, frost: -1 };
const FEATURE_CHANCE = 0.3, RUMOR_CHANCE = 0.06, LOCAL_CHANCE = 0.4, LANDMARK_CHANCE = 0.35;

export function rollEntry(table, total) {
  const t = Math.max(2, Math.min(12, total));
  return table.find((e) => t >= e.min && t <= e.max);
}

// An entry's words, whether it is plain words or words with conditions.
const words = (e) => (typeof e === 'string' ? e : e.text);
// The entries of a list that make sense where this much is known (plain words always do).
const fitting = (list, ctx) => list.filter((e) => typeof e === 'string' || allowed(e, ctx));
// One of them, each as likely as its weight and how well it likes the place; none if none fits.
function pickFitting(rng, list, ctx) {
  const ok = fitting(list, ctx), u = rng.next();
  if (!ok.length) return null;
  const w = ok.map((e) => (typeof e === 'string' ? 1 : Math.max(0.001, (e.weight ?? 1) * (1 + fit(e.likes, ctx)))));
  let r = u * w.reduce((a, b) => a + b, 0);
  for (let k = 0; k < ok.length; k++) if ((r -= w[k]) <= 0) return ok[k];
  return ok[ok.length - 1];
}
const article = (word) => (/^[aeiou]/i.test(word) ? 'an' : 'a');

// The field of a battle the chronicle tells of, as its hex shows it (data/chronicle.json).
function battleWords(b) {
  const W = TABLES.chronicle.wars, F = b.place ? W.field : W.fieldNear;
  const fill = (t) => t.replace('{place}', b.place || '').replace('{a}', b.a).replace('{b}', b.b).replace('{war}', b.war).replace('{years}', `${Math.round(-b.year).toLocaleString('en-US')} years`);
  return [fill(F.name), fill(F.note)];
}

// The season of a day of the journey (day 0 is the first day of spring).
export function seasonOf(day = 0) { return seasonOfDay(day); }

// What the world's roads have at the river in each hex (a bridge, a ford, a ferry, or a
// bridge fallen in), found once for a world.
const CROSSINGS = new WeakMap();
function crossingsOf(world) {
  let at = CROSSINGS.get(world);
  if (!at) {
    at = new Map();
    for (const c of world.crossings || []) {
      const i = hexAt(c.x, c.y);
      if (i < 0) continue;
      if (!at.has(i)) at.set(i, new Set());
      at.get(i).add(c.kind);
    }
    CROSSINGS.set(world, at);
  }
  return at;
}

// The place whose country a hex is in: the nearest within reach (a capital's reach is
// longer than a village's), and how far off it is. Measured on the land, from the middle
// of the hex to where the place stands, in hex steps as the crow flies; a place no more
// than HERE off is taken to be in the hex itself (near 0: the hex is its own fields).
const STEP = HEX * Math.sqrt(3), HERE = 0.6;
export function nearestPlace(world, hx) {
  let near = Infinity, nearest = null;
  for (const st of world.settlements) {
    const o = world.hexes[st.hex], sx = st.x ?? (st.at ? st.at[0] : o.x), sy = st.y ?? (st.at ? st.at[1] : o.y);
    const d = Math.hypot(sx - hx.x, sy - hx.y) / STEP;
    if (d <= X.reach[st.tier] + 0.5 && d < near) { near = d; nearest = st; }
  }
  if (near <= HERE) near = 0;
  return { near, nearest };
}
// Whose ground lies round a hex: the realm of the land a hex step from its middle on eight
// sides (read off the land's own raster; -1 where nobody holds it).
function realmsRound(world, hx) {
  const D = world.domains, out = [];
  if (!D) return neighbors(hx.i).filter((n) => n >= 0).map((n) => world.hexes[n]).filter((h) => h && !h.water).map((h) => h.realm);
  for (let k = 0; k < 8; k++) {
    const x = hx.x + Math.cos(k * Math.PI / 4) * STEP, y = hx.y + Math.sin(k * Math.PI / 4) * STEP;
    if (x < 0 || y < 0 || x >= D.W * D.CS || y >= D.H * D.CS) continue;
    const c = cellAt(D, x, y);
    if (D.land[c]) out.push(D.realm[c]);
  }
  return out;
}

// What is known of a hex: its land, its roads and people, whose it is, and the season.
export function hexTraits(world, hx, near = Infinity, day = 0) {
  const ctx = landTraits(hx);
  ctx[`biome:${hx.biome}`] = 1;
  if (hx.road) ctx.road = 1;
  if (hx.oldRoad) ctx.oldroad = 1;
  if (hx.ruralPop > 0) ctx.peopled = 1;
  if (hx.ruralPop >= 1000) ctx.settled = 1;
  if (near < Infinity) ctx['near-town'] = 1;
  if (ctx.road || ctx.peopled || ctx['near-town']) ctx.folk = 1;
  if (hx.settlement >= 0) ctx.town = 1;
  if (hx.ruin != null) ctx.ruin = 1;
  if (hx.know < 0.4) ctx.wild = 1;
  if (hx.realm >= 0) {
    ctx.claimed = 1;
    const round = realmsRound(world, hx);
    if (round.some((r) => r >= 0 && r !== hx.realm)) ctx.border = 1;
    if (round.some((r) => r < 0)) ctx.frontier = 1;
  }
  for (const kind of crossingsOf(world).get(hx.i) || []) ctx[`crossing:${kind}`] = 1;
  // The season, and whether the day is one of heat or of frost here.
  const season = seasonOf(day), t = (hx.t ?? 0.5) + (SEASONS.shift[season] || 0);
  ctx[`season:${season}`] = 1;
  if (t >= SEASONS.heat) ctx.heat = 1;
  if (t <= SEASONS.frost || hx.biome === 'snow') ctx.frost = 1;
  return ctx;
}

// `day` is the day of the journey: the weather is the day's, everything else is the hex's.
export function exploreHex(world, hx, day = 0) {
  const rng = makeRng(`${world.seed}:hex${hx.i}`);
  const b = BIOMES[hx.biome];
  if (b.water) {
    const table = BANDS.map((band) => ({ ...band, text: rng.pick((hx.lakeHex ? LAKE : SEA)[band.tone]) }));
    return { water: true, table, mod: 0, modWhy: [], chance: 1 };
  }
  // 12 miles: about 4 hours on a road, 6 across open country, much longer in rough land.
  const travelHours = hx.road ? 4 : Math.round(6 * (b.move || 1) * (hx.river ? 1.1 : 1));
  // People and roads nearby.
  const { near, nearest } = nearestPlace(world, hx), nearName = nearest ? nearest.name : null;
  const ctx = hexTraits(world, hx, near, day);
  // What stands here: something that makes sense on this ground, told as it would be
  // where nobody lives if nobody does.
  // (What the world's roads built at the river here is what stands here, with no dice.)
  const drawn = rng.chance(FEATURE_CHANCE) ? pickFitting(rng, X.features, ctx) : null;
  const feat = X.features.find((f) => f.sure && allowed(f, ctx)) || drawn;
  // (Where the chronicle sets a battle, that is what stands here: gen/chronicle.js.)
  const fought = hx.battle ? battleWords(hx.battle) : null;
  const feature = fought || (feat ? [feat.name, !ctx.folk && feat.lone ? feat.lone : feat.note] : null);
  if (feat && feat.gives) for (const g of feat.gives) ctx[g] = 1;
  // Reaction table for this hex.
  const table = BANDS.map((band) => {
    let pool = POOLS[band.tone];
    if ((band.tone === 'Hostile' || band.tone === 'Wary') && BIOME_DANGER[hx.biome]) pool = pool.concat(BIOME_DANGER[hx.biome]);
    const met = pickFitting(rng, pool, ctx) || pool.find((e) => typeof e === 'string') || pool[0];
    return { ...band, text: words(met) };
  });
  const mod = [], add = (n, why) => mod.push([n, why]);
  if (near === 0) add(2, `in ${nearName}'s fields`);
  else if (near < Infinity) add(1, `near ${nearName}`);
  if (hx.road) add(1, 'on a travelled road');
  else if (hx.oldRoad) add(0, 'on an overgrown old road');
  if (near === Infinity && !hx.road) add(-1, 'far from any settlement');
  if (hx.know < 0.4) add(-1, 'wild country');
  if (hx.know < 0.15) add(-1, 'beyond the maps');
  const total = Math.max(-3, Math.min(3, mod.reduce((a, [n]) => a + n, 0)));
  // How often you meet anyone: busier near people.
  const chance = near < Infinity || hx.road ? 2 : 1;
  const told = rng.chance(RUMOR_CHANCE) ? pickFitting(rng, X.rumors, ctx) : null, rumor = told ? words(told) : null;
  const pickR = rng.pick(RESOURCES[hx.biome] || ['None']), resource = hx.saltIn ? 'Salt' : pickR; // a salt lake's shore is all salt
  // Who lives out here, by a name of the people whose country it is (or, in land that is
  // nobody's, of the nearest place's people; failing that, by no name at all).
  const ck = hx.culture && CULTURES[hx.culture] ? hx.culture : nearest && CULTURES[nearest.culture] ? nearest.culture : null;
  const who = rng.chance(LOCAL_CHANCE) ? pickFitting(rng, X.locals, ctx) : null;
  let local = null;
  if (who) {
    const role = typeof who === 'string' ? who : who.role, person = ck ? personOf(rng, ck, typeof who === 'string' ? null : who.sex) : null;
    local = person ? `${person.name}, ${article(role)} ${role}` : `${article(role).replace(/^a/, 'A')} ${role}, who gives no name`;
  }
  // A landmark, called for what it is, and now and then for somebody of the country.
  let landmark = null;
  if (rng.chance(LANDMARK_CHANCE)) {
    const L = X.landmarks, first = rng.pick(L.first), second = pickFitting(rng, L.second, ctx), named = rng.chance(L.share ?? 0.5) && ck;
    if (second) landmark = (named ? L.named : L.plain).replace('{first}', first).replace('{second}', typeof second === 'string' ? second : second.word).replace('{who}', named ? firstName(rng, ck) : '');
  }
  const dangerDC = 8 + Math.round((1 - (hx.road ? 0.5 : 0)) * rng.int(2, 8));
  // The day's weather, from the hex's climate and the season.
  const sky = pickFitting(makeRng(`${world.seed}:weather:${hx.i}:${Math.floor(day)}`), X.weather, ctx);
  return {
    travelHours, dangerDC,
    feature, table, mod: total, modWhy: mod.filter(([n]) => n).map(([n, w]) => `${n > 0 ? '+' : ''}${n} ${w}`), chance, resource, local, landmark, rumor,
    weather: sky ? words(sky) : words(X.weather[0]),
    season: seasonOf(day),
    forage: X.forage[hx.biome],
  };
}
