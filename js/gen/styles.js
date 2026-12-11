// Style packs and town walls: the logic. The packs themselves, and what a wall can be
// made of, are tables (data/styles.json, data/walls.json).
//
// A pack is a way of building that grows out of what a land offers: straw and timber,
// turf and field stone, mud brick under a flat roof, grey tile over a courtyard. Each
// culture family knows a few. In each world a people takes, of those its family knows,
// the one that suits its homeland; then every province picks again for its own land
// (staying with its people's pack unless the land argues hard against it) and shifts
// the colours a shade. So the look of the houses changes a little from province to
// province and a great deal from people to people, and is never the same in two worlds.
//
// A town's wall is a separate choice, made from the pack's habits, what the country
// round the town can supply, and how rich the town is: a forest town of stone-builders
// may still have only a palisade, and the capital of the same country a wall of stone.
import { neighbors } from './hexgrid.js';
import { TABLES, byKey } from './tables.js';
import { landTraits, plus, fit, allowed } from './traits.js';
import { PRODUCE } from './land.js';

export const PACKS = byKey(TABLES.styles);
export const WALLS = byKey(TABLES.walls);

function hashStr(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
const unit = (str) => hashStr(str) / 4294967296;

// The pack a province builds in: of those its people's family knows, the one that suits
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
  const hx = world && world.hexes ? world.hexes[s.hex] : null;
  let ctx = hx ? landTraits(hx) : {};
  if (hx) {
    const near = [hx, ...neighbors(hx.i).filter((n) => n >= 0).map((n) => world.hexes[n])].filter((h) => h && !h.water);
    const share = (f) => (near.length ? near.filter(f).length / near.length : 0);
    ctx['wood-near'] = share((h) => h.biome === 'forest');
    ctx['stone-near'] = share((h) => h.biome === 'hills' || h.biome === 'mountain' || h.biome === 'snow');
    ctx['clay-near'] = (hx.river ? 0.5 : 0) + share((h) => h.biome === 'plains' || h.biome === 'grass') * 0.5;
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
  const traits = plus(townTraits(world, s, CULTURES[s.culture]), PACKS[own.pack].gives);
  return {
    pack: own.pack, faith: own.faith, of, traits,
    // The province's own shade: a few degrees of hue, a little lighter or darker, and one
    // shape of roof it favours.
    tint: { h: ((h & 255) / 255 - 0.5) * 14, l: (((h >>> 8) & 255) / 255 - 0.5) * 0.09 }, bias: (h >>> 16) % 3,
    wall: wallMaterial(traits, own.pack, String(s.seed || s.id)), tower: PACKS[own.pack].tower, gate: PACKS[own.pack].gate,
  };
}
