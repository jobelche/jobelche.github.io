// What is to be said of a place, in plain words and plain data: the same sentences the
// town's page shows (ui/main.js) and the same record the sojourner writes down
// (js/sojourn). Nothing here draws or lays out a page.
import { purseOf } from '../gen/money.js';
import { WALLS, ECONOMIES, STRANGERS, PACKS } from '../gen/styles.js';
import { TYPES } from './types.js';
import { PRODUCE, BIOMES, placeKind, landName } from '../gen/land.js';
import { CULTURES, customsOf, voiceOf } from '../gen/culture.js';
import { NAMING } from '../gen/naming.js';
import { historyText } from '../gen/history.js';
import { effectiveTrust } from '../rules/jobs.js';
import { priceText } from '../rules/economy.js';
import { generateBuilding } from './building.js';
import { TABLES } from '../gen/tables.js';
import { viewOf } from './townview.js';
import { allowed } from '../gen/traits.js';
import { SEA, legText } from '../gen/sea.js';
import { fieldSystem, farmingText, FIELDS, USE_KEYS } from './fields.js';
import { burialFor, burialText } from '../gen/burial.js';

const nf = (n) => Math.round(n).toLocaleString('en-US');
const cap = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);

// What defends a town, in words.
export function defenceText(c) {
  const W = c.wall, gates = (w) => `${w.gates.length} gate${w.gates.length === 1 ? '' : 's'}${w.gates.some((g) => g.name) ? ` (${w.gates.map((g) => g.name).filter(Boolean).join(', ')})` : ''}`;
  const stuff = (w) => (WALLS[w.material] || {}).name || 'stone';
  if (!W) return 'No walls';
  if (W.bars) return `No wall: a ditch, and bars across the roads at ${gates(W)}`;
  if (W.citadel) return `A citadel alone, walled in ${stuff(W)}${sizeText(W)}, with ${gates(W)}; the town lies open`;
  const cap = (x) => x.replace(/^./, (y) => y.toUpperCase());
  return `${cap(stuff(W))} walls${sizeText(W)}, ${gates(W)}${c.innerWall ? `; inside them the old ${stuff(c.innerWall)} wall still stands round the old town${sizeText(c.innerWall)}, with ${gates(c.innerWall)}` : ''}`;
}
// A wall's measures, in a traveller's words: how high, how far through at the foot, and
// what lies before it. (Metres to the nearest one; a thin wall to the nearest half.)
const metres = (v) => (v < 3 ? Math.round(v * 2) / 2 : Math.round(v));
export function sizeText(W) {
  if (!W || !W.high) return '';
  const draw = (WALLS[W.material] || {}).draw;
  const body = draw === 'palisade' ? ` on a bank ${metres(W.T)} m through, ${metres(W.high)} m to the top of its logs`
    : draw === 'curtain' ? ` ${metres(W.high)} m high and ${metres(W.T)} m thick` : ` ${metres(W.high)} m high and ${metres(W.T)} m through at the foot`;
  return `${body}${W.ditch ? `, behind a ${W.wet ? 'moat' : 'ditch'} ${metres(W.ditch)} m wide` : ''}`;
}
// The same as numbers, for whoever counts (the sojourner's record).
export function wallFacts(W, c) {
  if (!W || W.bars || !W.T) return null;
  return { riverBy: !!(c && c.river), material: W.material, grade: W.grade ?? null, thick: W.T, top: W.top ?? null, high: W.high ?? null, ditch: W.ditch || 0, deep: W.deep || 0, berm: W.berm || 0, wet: !!W.wet, towers: W.towers.length, towerRadius: W.towerR ?? null, gates: W.gates.length, old: !!W.old, citadel: !!W.citadel };
}


export function peopleText(W, s) {
  if (s.tier === 'fort') return `A garrison of about ${nf(s.pop)}, fed entirely by carts from ${W.settlements[s.parent].name}.`;
  if (s.tier === 'village') {
    const area = `about ${nf(s.farmHexes * 125)} square miles`;
    let top = s; while (top.parent >= 0 && top.tier === 'village') top = W.settlements[top.parent];
    const lead = {
      homesteads: `${s.name} is not a village at all: just a crossroads with a smithy, a store and an alehouse, about ${nf(s.pop)} people. Around it, across ${area}, some ${nf(s.hamlets)} big households farm their own land, their farms gathered on the patches of good ground, and carry their goods to ${top.name} on market day themselves.`,
      estates: `${s.name} is a great estate: the landowner's house, barns and labourers' cottages, about ${nf(s.pop)} people. Across ${area}, ${s.hamlets} more estates like it divide the land between them.`,
      hamlets: `${s.name} is the largest of the hamlets in this rough country, about ${nf(s.pop)} people. Some ${s.hamlets} more hamlets of a few households each are scattered across ${area}.`,
    }[s.pattern] || `${s.name} is the principal village of its district, with about ${nf(s.pop)} people, clustered around its lord's manor. Across its district (${area}), ${s.hamlets} more villages stand two to four miles apart, each ringed by fields no more than an hour's walk from its doors.`;
    return `${lead} In all, about ${nf(s.catchment)} country folk work the land here${s.villages.length ? `, and ${s.villages.length} daughter settlement${s.villages.length > 1 ? 's' : ''} further out along the roads send their surplus through ${s.name}` : ''}.`;
  }
  const below = s.villages.map((v) => W.settlements[v]);
  const deep = below.reduce((a, v) => a + v.villages.length, 0);
  return `About ${nf(s.hinterland)} people farm the country that feeds ${s.name}: its own fields, ${below.length} village district${below.length === 1 ? '' : 's'}${deep ? ` and ${deep} daughter settlement${deep === 1 ? '' : 's'} beyond them` : ''}. Roughly one person in ten can live off the work of others, which is what keeps a town of ${nf(s.pop)} fed.${s.fieldWorkers >= 0.3 ? ` Even so, many townsfolk still walk out to the fields each morning.` : ''}${s.boom ? ' As a boom town, it also buys food from far away at painful prices.' : ''}`;
}


export function lieOfLand(c) {
  const r = viewOf(c).rise;
  return r < 6 ? 'flat' : r < 18 ? `gently rolling, about ${Math.round(r)} m from lowest to highest street` : r < 45 ? `on a slope, about ${Math.round(r)} m from bottom to top` : `steep, built up a hillside about ${Math.round(r / 5) * 5} m high`;
}
// What a place produces, told as what becomes of each thing: how it is worked here, what
// is done with it, and where the rest goes (data/produce.json, "chain"; the words are in
// data/town_words.json, "produce"). A step that names buildings is said only where the
// place has one of them: grain is "ground at the watermill" where there is a watermill,
// and "ground by hand at home" where there is none. `c` is the place's own map, if it has
// been drawn (without it, only what needs no building is said).
export const NO_PRODUCE = TABLES.townWords.produce.none; // what is said of a place that produces nothing
const TOWNISH = new Set(['capital', 'city', 'town']);
export function produceLines(world, s, c) {
  const W = TABLES.townWords.produce, has = new Set(c ? c.buildings.map((b) => b.type) : []), known = (s.style && s.style.traits) || {};
  // Where its goods go: its market town (a daughter village's is its mother's).
  let market = s.parent >= 0 ? world.settlements[s.parent] : null;
  while (market && market.tier === 'village' && market.parent >= 0) market = world.settlements[market.parent];
  // The buildings of these kinds that the place has, by name: "the watermills and windmill".
  const named = (types) => {
    const names = types.filter((t) => has.has(t)).map((t) => (count(c, [t]) > 1 ? TYPES[t].plural || `${TYPES[t].label}s` : TYPES[t].label).toLowerCase());
    return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0] || '';
  };
  const can = (row) => (!row.at || row.at.some((t) => has.has(t))) && allowed(row, known);
  const say = (row) => row.text.replace('{at}', row.at ? named(row.at) : '');
  const hub = (ECONOMIES[(s.style || {}).economy] || {}).hub;
  const lines = (s.produce || []).filter((k) => PRODUCE[k]).map((k) => {
    const P = PRODUCE[k], chain = P.chain || { steps: [] };
    const bits = chain.steps.map((step) => step.find(can)).filter(Boolean).map(say);
    // Where the rest goes: to its market town, or (a town with none above it) to its own market.
    const sent = Array.isArray(chain.sent) ? chain.sent.find(can) : chain.sent ? { text: chain.sent } : null;
    if (sent && market) bits.push(say(sent).replace('{market}', market.name));
    else if (sent && hub && TOWNISH.has(s.tier)) bits.push(W.kept.replace('{hub}', hub));
    return { what: P.label, text: W.line.replace('{what}', P.label).replace('{steps}', bits.join('; ')) };
  });
  // Mills that grind grain the place does not grow: its villages' grain.
  const mills = MILLS.filter((t) => has.has(t));
  if (mills.length && (s.villages || []).length && !(s.produce || []).some((k) => PRODUCE[k] && PRODUCE[k].milled)) {
    lines.push({ what: null, text: W.mills.replace('{at}', named(MILLS)).replace('{grind}', W.grind[count(c, MILLS) > 1 ? 1 : 0]) });
  }
  return lines;
}
// What a place has for boats, in a sentence: its harbour, wharf or landing, the ferry or
// ford where its road crosses the river. Empty where it has no water to put a boat on.
export function docksText(c) {
  const h = c.harbour, bits = [];
  const count = (k, one, many) => (k === 1 ? `one ${one}` : `${k} ${many}`);
  if (h) {
    const boats = h.boats ? `; ${count(h.boats, 'boat', 'boats')} tied up` : '';
    const yard = c.buildings.some((b) => b.type === 'boatyard') ? (h.water === 'sea' ? ', and a shipyard' : ', and a boatyard') : '';
    if (h.kind === 'harbour') bits.push(`A harbour on the ${h.water}: a ${h.stone ? 'stone' : 'timber'} quay ${h.quay} m long${h.piers ? ` with ${h.water === 'sea' ? count(h.piers, 'pier', 'piers') : count(h.piers, 'jetty', 'jetties')}` : ''}${yard}${boats}`);
    else if (h.kind === 'wharf') bits.push(`A ${h.stone ? 'stone' : 'timber'} wharf ${h.quay} m long on the river, which is ${h.riverW} m wide here${h.piers ? `, with ${count(h.piers, 'jetty', 'jetties')}` : ''}${yard}${boats}`);
    else if (h.kind === 'landing') bits.push(`${h.boats === 1 ? 'A boat' : `${h.boats} boats`} on the ${h.water === 'sea' ? 'beach' : 'lake shore'}${h.piers ? ', and a jetty' : ''}`);
    else if (h.kind === 'stage') bits.push(`A landing stage on the river${h.boats ? ` and ${count(h.boats, 'boat', 'boats')}` : ''}`);
    else bits.push('A skiff tied to the river bank');
  } else if (c.river && !c.ferries.length) {
    const w = Math.max(...c.river.lines.map((l) => l.hw * 2));
    if (w < 15) bits.push('None: the river here is too small for boats');
  }
  // Two rivers in one town: the page says so, so that the wharf's river is not taken for
  // the great one that the map shows beside it.
  const widest = widestRiver(c);
  if (h && h.riverW && widest > h.riverW * 1.5) bits.push(TABLES.townWords.rivers.greater.replace('{w}', widest));
  if (c.ferries.length) bits.push(`${h ? 'a' : 'A'} ferry carries the road across the river`);
  return bits.join('; ');
}
// Where a place's boats go: the legs by sea or lake that end here (gen/sea.js), or a word
// that none do. Null for a place with no boats on open water.
export function byWater(world, s) {
  if (s.harbour !== 'sea' && s.harbour !== 'lake') return null;
  const label = SEA.words[s.harbour];
  if (!s.byWater || !s.byWater.length) return { label, legs: [], text: SEA.words.none };
  const legs = s.byWater.map((l) => { const r = world.seaRoutes[l.route]; return { to: world.settlements[l.to].name, miles: r.miles, days: r.days, kind: r.kind, ice: r.ice, text: legText(world, s, l) }; });
  return { label, legs, text: legs.map((l) => l.text).join('; ') };
}
// How a town's people are housed, in words: so many houses for so many households, how
// many to a house, and how many live beyond the plan (places/city.js, the census).
export function housingText(c) {
  const H = c.housing, W = TABLES.households.census.words;
  if (!H || !H.houses) return '';
  const homes = H.households - H.kept, mean = Math.round(homes / H.houses);
  const bits = [W.homes.replace('{houses}', H.houses.toLocaleString('en-US')).replace('{households}', homes.toLocaleString('en-US'))];
  bits.push(H.most <= 1 ? W.one : mean >= 2 ? W.shared.replace('{n}', mean) : W.sharedSome);
  if (H.beyond) bits.push(W.beyond.replace('{n}', H.beyond.toLocaleString('en-US')));
  return bits.join('; ');
}
// The widest river in a town's own map, in metres (0 where it has none).
export const widestRiver = (c) => (c.river && c.river.lines.length ? Math.round(Math.max(...c.river.lines.map((l) => l.hw * 2))) : 0);

// What a town's own money is, how it is judged, and what its people will not touch
// (data/currencies.json), as it bears on the way the town pays.
function moneyText(C, v) {
  const m = C && C.coinage, cu = C && C.people ? customsOf(C.people) : null, W = TABLES.currencies.words;
  if (!m || !cu) return '';
  const [a, b, d] = m.units, out = [];
  if (m.coin && v.pay === 'coin') out.push(m.text, W.pieces.replace('{cp}', a.name).replace('{sp}', b.name).replace('{gp}', d.name), m.judged);
  else if (!m.coin && (v.pay === 'goods' || v.pay === 'both')) out.push(m.text, m.judged, m.where);
  else if (v.pay !== 'issue') out.push((m.coin ? W.scarce : W.among).replace('{name}', m.name), m.text);
  if (cu.shuns) out.push(cu.shuns);
  return out.join(' ');
}
// What a stranger's purse is worth there (gen/money.js), in words: gold and silver, then the
// money of each people near enough to be known, the best first, and the nearest that is not.
export function purseText(world, s, v) {
  const P = purseOf(world, s, v), A = TABLES.currencies.abroad, cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  const names = P.unknown.slice(0, 2);
  return {
    hub: P.hub, metal: P.metal.says, busy: P.metal.worth ? A.hubs.find((h) => P.hub >= h.from).says : '',
    // (Those worth the same are named together: At face: punched silver (Shore Ghonous, 40 miles off), ...)
    rows: A.bands.map((b) => [b.says, P.rows.slice(0, 6).filter((r) => r.says === b.says)]).filter(([, L]) => L.length)
      .map(([says, L]) => `${cap(says)}: ${L.map((r) => A.row.replace('{name}', r.name).replace('{people}', r.people).replace('{miles}', Math.max(1, r.miles)).replace(/\b1 miles/, '1 mile')).join('; ')}.`),
    unknown: names.length ? A.unknown.replace('{names}', names.join(' or ')) : '',
  };
}
// How people pay in a place and where a stranger sleeps, in words (its civic choices are
// its style's: gen/styles.js).
export function civicsText(c, world = null) {
  const v = (c.settlement && c.settlement.style) || {}, E = ECONOMIES[v.economy], L = STRANGERS[v.lodging];
  if (!E || !L) return null;
  const m = v.money || [], small = m.length ? m.slice().sort((a, b) => a.cp - b.cp)[0].plural : 'small things', large = m.length ? m.slice().sort((a, b) => b.cp - a.cp)[0].plural : 'great ones';
  const inns = c.buildings.filter((b) => b.type === 'inn').length;
  const none = v.lodging === 'inns' && !inns ? ' There is no inn here, though: ask where drink is sold, or at the biggest house.' : '';
  return {
    pay: { key: v.economy, name: E.name, says: [E.desc.replace('{small}', small).replace('{large}', large), moneyText(CULTURES[c.settlement.culture], v), E.strangers].filter(Boolean).join(' ') },
    purse: world ? purseText(world, c.settlement, v) : null,
    lodging: { key: v.lodging, name: `Lodge ${L.name}`, says: `${L.desc}${none}` },
  };
}

const count = (c, types) => c.buildings.filter((b) => types.includes(b.type)).length;
const MILLS = ['watermill', 'windmill', 'horsemill', 'tidemill', 'mill'];

// One house of a town, looked into: who keeps it, what it is like, who is in it, what it
// sells and what is said at its bar.
export function houseFacts(world, c, b) {
  const d = b._detail || (b._detail = generateBuilding(b, c, world)), v = (c.settlement && c.settlement.style) || {};
  const price = (cp) => priceText(cp, v.pay, v.money), list = (rows) => (rows || []).map((r) => `${r.name} (${price(r.price)})`);
  const out = {
    name: d.name, type: b.type, kind: b.type === 'shop' ? b.shop : d.label || TYPES[b.type].label, district: c.districts[b.district] ? c.districts[b.district].name : null,
    keptBy: b.owner || (d.people[0] && d.people[0].name) || null, looks: d.desc, size: d.size,
    people: d.people.map((q) => ({ name: q.name, role: q.role, stage: q.stage, age: q.age, trait: q.trait })),
    storeys: d.floors.filter((f) => f.name !== 'Cellar').length, built: d.built || null, culture: b.culture || null,
  };
  if (d.entered === false) out.entered = false;
  if (d.sharing) out.households = d.sharing.households;
  if (d.garrison) out.garrison = d.garrison;
  if (d.atmosphere) out.air = d.atmosphere;
  if (d.trouble) out.trouble = d.trouble;
  if (b.secret) out.secret = b.secret;
  if (d.menu) { out.menu = { special: d.menu.special, food: list(d.menu.food), drink: list(d.menu.drinks), rooms: list(d.menu.rooms) }; out.patrons = d.patrons; out.talk = d.gossip; }
  if (d.shop) out.goods = { quality: d.shop.quality, stock: (d.shop.items || d.shop.stock || []).slice(0, 8).map((r) => `${r.name} (${price(r.price)})`) };
  return out;
}

// Everything the page of a town or village says of it, as a plain record. `home` is the
// place the reader is known in (for how the town takes strangers), or -1.
// What a place's own closes are used for (places/city.js): how many are orchards, vineyards
// and paddocks, how many of the paddocks are a stable's own, and how many are ploughed.
export function closesOf(c) {
  const out = { all: c.fields.length, crop: 0, stable: 0 };
  for (const f of c.fields) {
    if (f.u) out[f.u] = (out[f.u] || 0) + 1; else out.crop++;
    if (f.yard != null) out.stable++;
  }
  return out;
}
// ... and in words: "its own closes: 3 paddocks, 12 under the plough" (data/fields.json, "words").
export function closesText(c) {
  const n = closesOf(c), W = FIELDS.words, U = FIELDS.uses;
  if (!n.all) return '';
  const bits = USE_KEYS.filter((u) => n[u]).map((u) => `${n[u]} ${n[u] > 1 ? U[u].name : U[u].one}`);
  if (!bits.length) return n.all === 1 ? W.allOne : W.all.replace('{n}', n.all);
  if (n.crop) bits.push(W.ploughed.replace('{n}', n.crop));
  return W.closes.replace('{list}', bits.join(', '));
}
// The outbuildings of a place (data/buildings.json, "beside"): for each kind, how many, and
// how many stand beside each kind of house.
export const OUTBUILDINGS = TABLES.buildings.filter((t) => t.beside).map((t) => t.key);
export function yardsOf(c) {
  const out = {};
  for (const b of c.buildings) {
    if (b.beside == null) continue;
    const o = out[b.type] || (out[b.type] = { n: 0, beside: {} }), of = c.buildings[b.beside].type;
    o.n++; o.beside[of] = (o.beside[of] || 0) + 1;
  }
  return out;
}
// ... and in words, for the count of a place's buildings: "7 barns, 1 stable".
export function yardsText(c) {
  const Y = yardsOf(c);
  return OUTBUILDINGS.filter((k) => Y[k]).map((k) => `${Y[k].n} ${(Y[k].n > 1 ? TYPES[k].plural || `${TYPES[k].label}s` : TYPES[k].label).toLowerCase()}`).join(', ');
}

// The kinds of thing on a burial ground that are built, not just ground (data/burial.json).
export const BUILT_MARKS = new Set(['tomb', 'bench', 'tower', 'tombtower', 'door', 'pyramid']);
function deadFacts(world, s, c) {
  const rite = burialFor(world, s), g = c.graves && c.graves.marks ? c.graves : null;
  if (!rite) return { rite: null, text: burialText(world, s, null) };
  const kinds = {};
  for (const m of (g && g.marks) || []) kinds[m[0]] = (kinds[m[0]] || 0) + 1;
  return {
    rite: rite.key, label: rite.label, open: !!rite.open, ground: rite.ground !== false, placed: !!g, name: g ? g.name : null, side: g ? g.side : null,
    size: g ? [Math.round(g.w), Math.round(g.h)] : null, marks: kinds, house: g && g.house ? rite.house.label : null,
    great: g && g.great ? `${g.great.label} of ${g.great.who}` : null, text: burialText(world, s, g),
  };
}

export function townFacts(world, c, home = -1) {
  const s = c.settlement, p = c.profile, v = s.style || {};
  const realm = s.realm >= 0 ? world.realms[s.realm] : null, pv = s.province >= 0 ? world.provinces[s.province] : null;
  const C = CULTURES[s.culture], P = (world.peoples || {})[s.culture];
  const faith = v.faith || (P && world.faiths ? world.faiths[P.faith] : null);
  const pack = PACKS[v.pack || (pv && pv.culture === s.culture && pv.pack) || (P && P.pack)];
  const civics = civicsText(c, world), u = c.underworld;
  const out = {
    id: s.id, name: s.name, tier: s.tier, kind: s.kind || null, pop: s.pop, size: s.kind ? placeKind(s) : cap(p.sizeLabel), age: p.age,
    founded: s.founded != null ? -s.founded : null, boom: !!s.boom, foundedBy: s.foundedBy != null && world.empires[s.foundedBy] ? world.empires[s.foundedBy].name : null, ruinBeside: s.ruinBeside || null,
    realm: realm ? realm.name : null,
    province: pv ? { name: pv.name, seat: world.settlements[pv.seat].name, isSeat: pv.seat === s.id, title: pv.title, governor: pv.governor || null } : null,
    land: landName(world.hexes[s.hex]), coastal: !!s.coastal, river: !!s.river, lakeside: !!s.lakeside,
    why: s.site, history: historyText(world, s), feeding: peopleText(world, s),
    tale: p.flavor || null,
    ruledBy: { who: p.government.key, name: p.government.name || null, says: p.government.desc || '' },
    wealth: p.wealth.label, alignment: p.alignment, knownFor: p.trait, plenty: p.density,
    dwellers: { kind: p.dwellers.label, list: p.dwellers.list },
    lieOfLand: lieOfLand(c), produce: produceLines(world, s, c).map((l) => l.text), waterfront: docksText(c) || null,
    // Its wall's measures (places/walls.js): how thick and high, its ditch, its towers.
    oldWall: wallFacts(c.innerWall, c),
    // What it does with its dead (gen/burial.js, places/graves.js): the rite, whether it is
    // open ground or built, what the ground is called and where it lies, what stands on it.
    dead: deadFacts(world, s, c),
    // How the country round it is farmed (places/fields.js): the people's own way of cutting up their land.
    farming: s.farming && fieldSystem(s.farming) ? { key: s.farming, name: fieldSystem(s.farming).name, pattern: (s.farmed && s.farmed.pattern) || null, fields: farmingText(s.farmed) } : null,
    // What its own closes are used for, and its barns and stables (places/city.js).
    closes: closesOf(c), closesSaid: closesText(c) || null, yards: yardsOf(c), yardsSaid: yardsText(c) || null,
    byWater: byWater(world, s),
    housing: c.housing ? { text: housingText(c), beyond: c.housing.beyond, most: c.housing.most, household: TABLES.households.census.household } : null,
    produces: (s.produce || []).map((k) => PRODUCE[k].label), supplied: s.supply || [],
    market: s.parent >= 0 ? world.settlements[s.parent].name : null,
    villages: (s.villages || []).map((id) => world.settlements[id]).map((x) => ({ name: x.name, kind: x.kind || null, produces: (x.produce || []).map((k) => PRODUCE[k].label) })),
    patron: { name: c.god.name, office: c.god.office || '' },
    faith: faith ? { name: faith.name, kind: faith.kind, oneGod: !!faith.oneGod, says: faith.says, gathers: faith.where || '', temple: faith.label, shrine: faith.shrineLabel, gods: (faith.pantheon || []).map((g) => ({ name: g.name, office: g.office })) } : null,
    defences: defenceText(c),
    wall: c.wall && !c.wall.bars ? { ...wallFacts(c.wall, c), of: (WALLS[c.wall.material] || {}).name || null, towers: c.wall.towers.length, gates: c.wall.gates.map((g) => g.name).filter(Boolean), citadel: !!c.wall.citadel, older: !!c.innerWall } : null,
    pays: civics ? civics.pay : null, strangers: civics ? civics.lodging : null,
    roads: (s.exits || []).map((e) => ({ kind: e.kind, to: e.to.length ? e.to.map((id) => world.settlements[id].name) : (e.toNames || []).slice(0, 1), ruin: e.ruin || null })),
    counts: {
      buildings: c.buildings.length, homes: count(c, ['house', 'hovel', 'farmhouse']), households: c.housing ? c.housing.households : null, soldiers: c.housing ? c.housing.soldiers : 0, taverns: count(c, ['tavern']), inns: count(c, ['inn']),
      shops: count(c, ['shop']), trades: count(c, ['shop', 'workshop', 'smithy']), temples: count(c, ['temple']), shrines: count(c, ['shrine']),
      markets: c.plazas.filter((x) => ['market', 'bazaar', 'green'].includes(x.kind)).length, keeps: count(c, ['keep']), barracks: count(c, ['barracks']), mills: count(c, MILLS),
    },
    underworld: u ? { kind: u.kind, hands: u.strength, reach: u.reach, front: u.front >= 0 && c.buildings[u.front] ? c.buildings[u.front].name : null } : null,
    people: C ? { name: C.name, kin: C.people ? C.kin : null, about: C.about, lore: C.people ? C.lore : null, customs: C.people ? customsOf(C.people) : null, voice: C.people ? voiceOf(C.people, s.seed || s.id, s.name) : null, builds: pack ? `${cap(pack.name)}. ${pack.desc}` : null, names: NAMING[C.habit] ? NAMING[C.habit].desc : null } : null,
    mix: (s.cultureMix || []).filter(([ck]) => CULTURES[ck]).map(([ck, w]) => ({ people: CULTURES[ck].name, share: Math.round(w * 100) })),
    oldQuarter: s.oldCulture && CULTURES[s.oldCulture] ? { style: CULTURES[s.oldCulture].adjective, founded: s.foundedBy != null } : null,
    districts: c.districts.map((d) => ({ name: d.name, kind: d.trait.key })),
    river: s.river && c.harbour && c.harbour.riverW ? { width: c.harbour.riverW, widest: widestRiver(c) } : null,
  };
  if (home >= 0 && world.settlements[home]) {
    const t = effectiveTrust(world, home, c, new Set());
    if (t) out.trust = { level: t.level, label: t.label, says: t.note };
  }
  return out;
}

// A place passed on the road and not gone into: what its hex and the world say of it.
export function passingFacts(world, s) {
  return {
    id: s.id, name: s.name, tier: s.tier, kind: s.kind || null, pop: s.pop,
    produces: (s.produce || []).map((k) => PRODUCE[k].label), why: s.site, history: historyText(world, s),
    market: s.parent >= 0 ? world.settlements[s.parent].name : null, tale: s.legend ? s.legend.text : null,
  };
}
