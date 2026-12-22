// Style packs and town walls: the logic. The packs themselves, and what a wall can be
// made of, are tables (data/styles.json, data/walls.json).
//
// A pack is a way of building that grows out of what a land offers: straw and timber,
// turf and field stone, mud brick under a flat roof, grey tile over a courtyard. Each
// kin knows a few (data/homes.json). In each world a people takes, of those its kin knows,
// the one that suits its homeland; then every province picks again for its own land
// (staying with its people's pack unless the land argues hard against it) and shifts
// the colours a shade. So the look of the houses changes a little from province to
// province and a great deal from people to people, and is never the same in two worlds.
//
// A town's wall is a separate choice, made from the pack's habits, what the country
// round the town can supply, and how rich the town is: a forest town of stone-builders
// may still have only a palisade, and the capital of the same country a wall of stone.
import { hubOf } from './money.js';
import { groundAt, landRound, realmsRound, stepsBetween, peoplesAt } from './landread.js';
import { TABLES, byKey } from './tables.js';
import { landTraits, plus, fit, allowed } from './traits.js';
import { PRODUCE } from './land.js';
import { makeRng } from './rng.js';
import { draw } from './traits.js';

export const PACKS = byKey(TABLES.styles);
export const WALLS = byKey(TABLES.walls);

function hashStr(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
const unit = (str) => hashStr(str) / 4294967296;

// The pack a province builds in: of those its people's kin knows, the one that suits
// its land best, with a strong pull toward the pack the people as a whole took.
export function packForLand(packKeys, base, hx, salt) {
  const ctx = landTraits(hx);
  let list = packKeys.map((k) => PACKS[k]).filter((p) => p && allowed(p, ctx));
  if (!list.length) list = [PACKS[base] || TABLES.styles[0]];
  let top = list[0], ts = -Infinity;
  for (const p of list) {
    const sc = fit(p.likes, ctx) + (p.key === base ? 1.6 : 0) + unit(`${salt}:${p.key}`) * 0.7;
    if (sc > ts) { ts = sc; top = p; }
  }
  return top.key;
}

// What is known at one town: its land, what the country within a day's carting offers a
// builder, how rich it is, and whatever its people's way of life and building give.
const RICH = { capital: 1, city: 0.75, town: 0.3, fort: 0.35, village: 0.1 };
export function townTraits(world, s, culture) {
  // (Read off the land where the place stands: its own ground, and the country within a
  // day's carting, a hex step and a half round it.)
  const here = world && world.terrain && s.at ? groundAt(world, s.at, s.tier === 'village' || s.tier === 'fort' ? s.tier : 'town') : null;
  let ctx = here ? landTraits({ ...here, biome: s.biome || here.biome, river: s.river, coastal: s.coastal, lakeside: s.lakeside }) : {};
  if (here) {
    const near = landRound(world, s.at, 1.5);
    ctx['wood-near'] = near.share('forest');
    ctx['stone-near'] = near.share('hills', 'mountain', 'snow');
    ctx['clay-near'] = (s.river ? 0.5 : 0) + near.share('plains', 'grass') * 0.5;
  } else { ctx['wood-near'] = 0.3; ctx['stone-near'] = 0.3; ctx['clay-near'] = 0.3; }
  // What the place itself yields puts building stuff to hand (a quarry, a timber camp,
  // a clay pit): each kind of produce says what it brings near (data/produce.json).
  for (const p of s.produce || []) for (const [k, v] of Object.entries((PRODUCE[p] && PRODUCE[p].near) || {})) ctx[k] = (ctx[k] || 0) + v;
  if (s.coastal) ctx.coast = 1;
  if (s.river) ctx.river = 1;
  if (s.lakeside) ctx.lake = 1;
  ctx.rich = RICH[s.tier] ?? 0.3;
  ctx = plus(ctx, [`tier:${s.tier}`, ...(culture && culture.gives ? culture.gives : []), ...(culture && culture.traits ? culture.traits : [])]);
  for (const p of s.produce || []) ctx[`makes:${p}`] = 1;
  return ctx;
}
// The wall: each material's chance is the builders' habit for it (the pack's "walls",
// or the material's own small habit) times each of its factors (base + what it likes).
export function wallMaterial(ctx, pack, salt) {
  const P = PACKS[pack] || TABLES.styles[0];
  let list = TABLES.walls.filter((w) => allowed(w, ctx));
  if (!list.length) list = TABLES.walls;
  let top = list[0], ts = -Infinity;
  for (const w of list) {
    let sc = (P.walls && P.walls[w.key]) || w.habit || 0.2;
    for (const f of w.factors || []) sc *= Math.max(0.05, (f.base || 0) + fit(f.likes, ctx));
    sc *= 0.85 + unit(`${salt}:wall:${w.key}`) * 0.3;
    if (sc > ts) { ts = sc; top = w; }
  }
  return top.key;
}

// Everything about how one place builds, worked out from the world's tables when a town
// is about to be drawn: the pack (its province's), the province's own shade of it, the
// wall, what is known there (for later choices: names, menus), and for each people who
// have left their mark on the town, their pack and faith.
export function styleOf(world, s, CULTURES, defaultFaith) {
  const tables = (world && world.peoples) || {};
  const entry = (ck) => {
    const C = CULTURES[ck] || CULTURES[Object.keys(CULTURES)[0]], T = tables[ck];
    return {
      pack: (T && T.pack) || (C.packs && C.packs[0]) || TABLES.styles[0].key,
      faith: (T && world.faiths && world.faiths[T.faith]) || defaultFaith(ck),
    };
  };
  const prov = world && world.provinces && s.province >= 0 ? world.provinces[s.province] : null;
  const own = entry(s.culture);
  if (prov && prov.pack && prov.culture === s.culture) own.pack = prov.pack;
  const of = { [s.culture]: own };
  for (const [ck] of s.cultureMix || []) if (!of[ck]) of[ck] = entry(ck);
  if (s.oldCulture && !of[s.oldCulture]) of[s.oldCulture] = entry(s.oldCulture);
  const salt = `${world ? world.seed : ''}:shade:${prov ? prov.id : s.culture}`, h = hashStr(salt);
  const civics = civicsOf(world, s, plus(townTraits(world, s, CULTURES[s.culture]), PACKS[own.pack].gives), CULTURES[s.culture]);
  const traits = standing(world, s, civics.traits, own.faith, civics);
  return {
    pack: own.pack, faith: own.faith, of, traits,
    // The province's own shade: a few degrees of hue, a little lighter or darker, and one
    // shape of roof it favours.
    tint: { h: ((h & 255) / 255 - 0.5) * 14, l: (((h >>> 8) & 255) / 255 - 0.5) * 0.09 }, bias: (h >>> 16) % 3,
    wall: wallMaterial(traits, own.pack, String(s.seed || s.id)), tower: PACKS[own.pack].tower, gate: PACKS[own.pack].gate,
    // (An older wall was built when the town was poorer.)
    wallOld: wallMaterial({ ...traits, rich: (traits.rich || 0) * 0.4 }, own.pack, `${s.seed || s.id}:old`),
    ...civics, traits,
  };
}

// What else is known of a place by the time its profile is drawn (who rules it, how rich
// it is, what it is known for, what tale is told of it): the kind of world it is in
// (data/setting.json), its age and how it was founded, what stands beside it, how far it
// lies from its capital, how well its land feeds it, who lives in it and what they
// believe. Later tables ask for these by name (data/fsg.json).
const SETTING = TABLES.setting || {};
export function standing(world, s, traits, faith, civics) {
  const ctx = plus(traits, SETTING.gives || []);
  const set = (k, v = 1) => { if (v > 0) ctx[k] = Math.max(ctx[k] || 0, v); };
  set(`dwellers:${(SETTING.dwellers && SETTING.dwellers.mode) || 'peoples'}`);
  const age = s.founded != null ? -s.founded : 200;
  if (age < 150) set('young');
  if (age < 40) set('new');
  if (age > 1000) set('ancient');
  if (s.boom) set('boom');
  if (s.foundedBy != null) set('imperial');
  if (s.ruinBeside) set('ruin');
  if (s.kind) set(`kind:${{ estate: 'estate', 'mining camp': 'camp', 'crossroads hamlet': 'crossroads' }[s.kind] || s.kind}`);
  if (s.harbour) set('harbour');
  if (s.byWater && s.byWater.length) set('searoute');
  // (A war its realm fought within three generations is still talked of: gen/chronicle.js.)
  if (world && world.chronicle && s.realm >= 0 && world.chronicle.some((e) => e.kind === 'war' && e.realms.includes(s.realm) && e.to >= -90)) set('warred');
  if (s.spring) set('spring');
  if (s.cistern && !s.river && !s.spring && !s.lakeside && !s.coastal) set('cistern');
  if ((s.cultureMix || []).filter(([c]) => c !== s.culture).reduce((a, [, w]) => a + w, 0) >= 0.3) set('mixed');
  const onLand = world && world.terrain && s.at;
  // How well the land feeds the place: its own ground, or for a town the country it draws on.
  ctx.plenty = Math.max(0, Math.min(1, Math.max((onLand ? landRound(world, s.at, 0.55).food : 0) / 8, (s.cap || 0) / 65)));
  if (ctx.plenty >= 0.7) set('abundant');
  if (onLand && peoplesAt(world, s.at[0], s.at[1]).old) set('in-empire');
  const realm = world && world.realms && s.realm >= 0 ? world.realms[s.realm] : null;
  if (realm) {
    set(`rule:${realm.rule || 'crown'}`);
    const capital = world.settlements[realm.capital];
    if (capital && capital.at && s.at && stepsBetween(capital.at, s.at) >= 10) set('far');
  }
  if (world && world.settlements) {
    let top = s;
    for (let k = 0; k < 6 && top.parent >= 0; k++) top = world.settlements[top.parent];
    if (top !== s && (top.tier === 'city' || top.tier === 'capital')) set('market:city');
  }
  if (faith) { set(`faith:${faith.kind}`); if (faith.oneGod) set('onegod'); }
  if (civics && civics.defence === 'citadel') set('citadel');
  return ctx;
}

// ---- Civic choices: defences, how people pay, and where a stranger may sleep.
//
// Each is drawn for the place from a table, by what is known of it, and always with
// chance in it: a town that has every reason for a wall may still have none.
//  - Defences (data/defences.json). Each kin's homes and heart say what share of its capitals,
//    cities, towns and villages had a wall, a citadel alone, or only bars across the
//    roads (the shares come from what is known of real towns: DESIGN.md 10f). The place's
//    own situation then shifts the odds: a border, the wild at its back, a weak realm,
//    wealth, age and rank make a wall likelier; a strong realm's peaceful interior makes
//    it less likely. A walled town that is old and rich may have outgrown one wall and
//    built a second.
//  - Economy (data/economies.json). Coin in towns and wherever the state pays its
//    soldiers; the tally among neighbours in most villages; goods that pass as money
//    where a people has them; the state's storehouse where the realm runs on labour-service; and
//    in a few small places far from any road, gift and obligation with no prices at all.
//  - Strangers (data/strangers.json). Any inn, a foreign quarter, a lodging outside the
//    gate, a place by somebody's fire, or the state's way-station.
const DEFENCES = byKey(TABLES.defences);
export const ECONOMIES = byKey(TABLES.economies);
export const STRANGERS = byKey(TABLES.strangers);
export const ESTABLISHMENTS = byKey(TABLES.establishments);
// What is known of where a place stands, beyond its land and people.
export function situation(world, s, traits) {
  const ctx = { ...traits };
  const realm = world && world.realms && s.realm >= 0 ? world.realms[s.realm] : null;
  if (world && world.domains && s.at) {
    // (Whose ground lies a hex step from the place, on eight sides.)
    const near = realmsRound(world, s.at);
    if (near.some((r) => r >= 0 && r !== s.realm)) ctx.border = 1;
    if (s.realm < 0 || near.some((r) => r < 0)) ctx.frontier = 1;
  }
  const age = s.founded != null ? -s.founded : 0;
  if (age > 250) ctx.old = Math.min(1, age / 900);
  const prov = world && world.provinces && s.province >= 0 ? world.provinces[s.province] : null;
  if (s.tier === 'capital' || (prov && prov.seat === s.id)) ctx.seat = 1;
  if (realm && realm.order === 'weak') ctx.weak = 1;
  if (realm && realm.order === 'strong' && !ctx.border && !ctx.frontier) ctx.peace = 1;
  ctx[`realm:${(realm && realm.treasury) || 'coin'}`] = 1;
  const hub = hubOf(world, s);
  if (hub > 0) ctx.hub = hub; // (how much of the world passes through: gen/money.js)
  // On a road that goes somewhere, or at the end of a cart track a day or more from the
  // market town (which is as remote as a settled country gets).
  const exits = s.exits || [], through = (e) => /road/.test(e.kind || '') && !/overgrown/.test(e.kind || '');
  if (exits.some(through)) ctx.road = 1;
  if ((s.pop || 0) <= 300) ctx.small = 1;
  const parent = world && world.settlements && s.parent >= 0 ? world.settlements[s.parent] : null;
  if (s.tier === 'village' && exits.length <= 1 && !ctx.road && (!parent || !parent.at || !s.at || stepsBetween(s.at, parent.at) >= 1.5)) ctx.remote = 1;
  return ctx;
}
export function civicsOf(world, s, traits, C) {
  const rng = makeRng(`${world ? world.seed : ''}:civics:${s.seed || s.id}`);
  let ctx = situation(world, s, traits);
  if (C && C.money && C.money.length) ctx['money:goods'] = 1;
  // Defences.
  const tier = s.tier === 'fort' ? 'fort' : s.tier;
  let defence = 'open';
  if (tier === 'fort') defence = 'wall';
  else if (!s.boom && !s.kind) {
    const share = (C && C.defence && C.defence[tier]) || { wall: 0, citadel: 0, gates: 0 };
    const odds = (k, base) => [k, Math.max(0, base) * Math.exp(fit(DEFENCES[k].likes, ctx))];
    defence = rng.weighted([odds('wall', share.wall), odds('citadel', share.citadel), odds('gates', share.gates),
      odds('open', Math.max(0.02, 1 - share.wall - share.citadel - share.gates))]);
    const T = DEFENCES['two-walls'];
    if (defence === 'wall' && rng.chance(Math.min(0.85, ((T.share && T.share[tier]) || 0) * Math.exp(fit(T.likes, ctx))))) defence = 'two-walls';
  }
  if (defence !== 'open' && defence !== 'citadel') ctx.gated = 1;
  if (defence === 'wall' || defence === 'two-walls') ctx.walled = 1;
  // How people pay, then where strangers sleep (which depends on it).
  const econ = draw(rng, TABLES.economies, ctx);
  ctx = plus(ctx, econ.gives);
  const lodging = draw(rng, TABLES.strangers, ctx);
  ctx = plus(ctx, lodging.gives);
  return { defence, economy: econ.key, pay: econ.pay, lodging: lodging.key, money: (C && C.money) || null, traits: ctx };
}
