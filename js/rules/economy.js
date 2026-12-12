// Shops, inventories, tavern menus and prices. Prices are stored in copper pieces (cp).
// Base prices follow the 5e SRD equipment lists; local wealth and industry adjust them.
import { TABLES, byKey } from '../gen/tables.js';
import { CULTURES } from '../gen/culture.js';
import { allowed } from '../gen/traits.js';

const FSG = TABLES.fsg; // the settlement tables (data/fsg.json)

export function formatPrice(cp) {
  cp = Math.max(1, Math.round(cp));
  if (cp >= 100 && cp % 100 === 0) return `${cp / 100} gp`;
  if (cp >= 1000) return `${Math.round(cp / 100)} gp`;
  if (cp >= 100) { const g = Math.floor(cp / 100), s = Math.round((cp % 100) / 10); return s ? `${g} gp ${s} sp` : `${g} gp`; }
  if (cp >= 10 && cp % 10 === 0) return `${cp / 10} sp`;
  if (cp >= 10) { const s = Math.floor(cp / 10), c = cp % 10; return c ? `${s} sp ${c} cp` : `${s} sp`; }
  return `${cp} cp`;
}

export function parsePrice(text) {
  const m = /\(([\d.]+)\s*(cp|sp|gp)\)/i.exec(text);
  if (!m) return null;
  const v = parseFloat(m[1]);
  return Math.round(v * { cp: 1, sp: 10, gp: 100 }[m[2].toLowerCase()]);
}

const gp = (n) => n * 100, sp = (n) => n * 10;

// tag: the raw material behind the item (mining, forestry, farming, fishing).
// If the town's own villages supply it, it's cheap and plentiful; if not, it has to be
// brought in over dangerous roads, so it's dear and scarce.
// Kinds of shop (data/shops.json): what each sells and for how much, the smallest place
// that has one, the wards it is found in, how many people it takes to keep one in
// business ("per", after the Paris tax roll of 1292 as worked up by S. John Ross), and
// the conditions under which a people has such a shop at all.
export const SHOPS = byKey(TABLES.shops);
// Which shop kinds each ward tends to have.
export const WARD_SHOPS = {};
for (const e of TABLES.shops) for (const w of e.wards || []) (WARD_SHOPS[w] = WARD_SHOPS[w] || []).push(e.key);

const TIER_RANK = { village: 0, fort: 0, town: 1, city: 2, capital: 3 };
export const shopAllowed = (kind, tier) => TIER_RANK[tier] >= TIER_RANK[SHOPS[kind].min];
// The kinds of shop a ward of this town may have, each with its chance: commoner where
// fewer people are needed to keep one (a cobbler to every 150 people, a locksmith to
// every 1,900), and not at all where the people, the land or the way of paying rules
// it out. `fam` is the culture family, `ctx` what is known of the town.
export function shopChoices(ward, tier, ctx, fam) {
  const list = (WARD_SHOPS[ward] || WARD_SHOPS.residential).filter((k) => shopAllowed(k, tier));
  const out = [];
  for (const k of list) {
    const e = SHOPS[k], per = e.kinPer && fam in e.kinPer ? e.kinPer[fam] : e.per;
    if (!per || (ctx && !allowed(e, ctx))) continue;
    out.push([k, 1000 / per]);
  }
  return out.length ? out : [['General Store', 1]];
}

// A price as it is asked where the town stands. pay: how people pay here (an economy's
// "pay" in data/economies.json); money: the family's goods that pass as money.
//   coin   3 sp
//   tally  3 sp on the tally
//   goods  3 cotton cloaks (the largest unit that fits, then the next)
//   issue  issued from the stores (reckoned at 3 sp)
//   gift   a gift in return, worth about 3 sp
export function priceText(cp, pay, money) {
  const coin = formatPrice(cp);
  if (pay === 'tally') return `${coin} on the tally`;
  if (pay === 'issue') return `issued (reckoned at ${coin})`;
  if (pay === 'gift') return `a return gift (about ${coin})`;
  if (pay === 'goods' && money && money.length) {
    const units = money.slice().sort((a, b) => b.cp - a.cp), parts = [];
    let left = Math.max(cp, units[units.length - 1].cp);
    for (const u of units) {
      if (parts.length === 2) break;
      const last = u === units[units.length - 1] || parts.length === 1;
      const n = last ? Math.round(left / u.cp) : Math.floor(left / u.cp + 0.05);
      if (n < 1) continue;
      parts.push(`${n.toLocaleString('en-US')} ${n === 1 ? u.name : u.plural}`);
      left -= n * u.cp;
      if (left < units[units.length - 1].cp * 0.5 || left < cp * 0.08) break;
    }
    return parts.join(' and ');
  }
  return coin;
}

// Settlement wealth (from the FSG wealth table: 1 Extravagant .. 5 Slum) → price multiplier
export const WEALTH_MULT = { 1: 1.5, 2: 1.2, 3: 1.0, 4: 0.85, 5: 0.7 };
const QUALITY = ['Shoddy', 'Plain', 'Good', 'Fine', 'Exquisite'];

export const IMPORT_MULT = 1.7;

export function shopInventory(rng, kind, profile, tier, supply) {
  const def = SHOPS[kind];
  const markup = rng.range(0.9, 1.2);
  const mult = WEALTH_MULT[profile.wealth.level] * markup;
  const qualityIdx = Math.max(0, Math.min(4, 5 - profile.wealth.level + rng.int(-1, 1)));
  const share = [0.55, 0.7, 0.85, 1][TIER_RANK[tier]];
  const items = rng.shuffle(def.items.slice()).slice(0, Math.max(4, Math.round(def.items.length * share)));
  const inv = items.map(([name, base, tag]) => {
    const local = !!tag && supply.includes(tag);
    const imported = !!tag && !local;
    let price = base * mult * (local ? 0.8 : imported ? IMPORT_MULT : 1);
    if (base >= gp(400) && tier === 'village') price *= 1.4;
    let stock = base >= gp(500) ? (rng.chance(0.25) ? 1 : 0) : base >= gp(50) ? rng.int(0, 3) : rng.int(2, 20);
    if (imported) stock = rng.chance(0.4) ? 0 : Math.max(1, Math.floor(stock / 4));
    if (local) stock = Math.round(stock * 1.5) + 1;
    return { name, price: Math.round(price), stock, local, imported, arms: kind === 'Weaponsmith' || kind === 'Armorer' || kind === 'Fletcher' };
  }).sort((a, b) => a.price - b.price);
  return { kind, icon: def.icon, quality: QUALITY[qualityIdx], markup, items: inv };
}

const DRINKS = [
  ['Ale (mug)', 4, 'farming'], ['Ale (pitcher)', sp(1), 'farming'], ['Stout (tankard)', 5, 'farming'], ['Cider (mug)', 3, 'farming'],
  ['Mead (cup)', 6], ['Perry (mug)', 4, 'farming'], ['Common wine (pitcher)', sp(2)], ['Fine wine (bottle)', gp(10)],
  ['Plum brandy (shot)', sp(3), 'farming'], ['Southern wine (glass), imported', gp(1)], ['Spiced rum (glass)', sp(2), 'fishing'],
  ['Hot mulled wine', 8], ['Goat milk', 1], ['Small beer', 1],
];

const LODGING = [
  ['Common room floor (night)', 7], ['Shared room (night)', sp(1)], ['Private room (night)', sp(5)],
  ['Comfortable room (night)', sp(8)], ['Fine suite (night)', gp(2)], ['Stabling (night)', sp(5)], ['Bath', 3],
];

export function tavernMenu(rng, profile, isInn, ward, supply = [], culture = null, traits = null) {
  const wealthIdx = profile.wealth.level; // 1 best .. 5 worst
  const mult = WEALTH_MULT[wealthIdx] * rng.range(0.9, 1.15) * (ward === 'noble' ? 1.3 : ward === 'slums' ? 0.75 : 1);
  const all = FSG.tavern_menu.map((r) => ({ name: r.key.replace(/\s*\([^)]*\)\.?\s*$/, ''), price: parsePrice(r.key) })).filter((r) => r.price);
  // Cheaper taverns lean on cheap dishes, fancier ones on expensive dishes.
  const sorted = all.slice().sort((a, b) => a.price - b.price);
  const third = Math.floor(sorted.length / 3);
  const pool = wealthIdx >= 4 ? sorted.slice(0, third * 2) : wealthIdx <= 2 ? sorted.slice(third) : sorted;
  // Each people eats its own food; the western menus from the FSG tables suit only some.
  // Only what the country can put on the table, though: a dish that says what it needs
  // (the sea, a warm land) is served only where that is to be had (gen/traits.js).
  const C = culture && CULTURES[culture];
  const served = (item) => !item[2] || !traits || allowed(item[2], traits);
  const own = C ? C.food.filter(served).map(([name, price]) => ({ name, price })) : [];
  const western = !C || !!C.generic;
  const base = western ? rng.shuffle(pool.slice()).slice(0, own.length ? 3 : rng.int(5, 8)) : [];
  const food = rng.shuffle(own.slice()).slice(0, rng.int(4, 6)).concat(base).map((f) => ({ ...f, price: Math.round(f.price * mult) }));
  const drinkPool = C ? C.drinks.filter(served).map(([n, p]) => [n, p]).concat(western ? rng.shuffle(DRINKS.slice()).slice(0, 3) : []) : DRINKS;
  const drinks = rng.shuffle(drinkPool.slice()).slice(0, rng.int(4, 7)).map(([name, base, tag]) => ({
    name, price: Math.round(base * mult * (tag && supply.includes(tag) ? 0.8 : tag ? 1.3 : 1)),
  }));
  const special = rng.pick(food);
  const rooms = isInn ? LODGING.map(([name, base]) => ({ name, price: Math.round(base * mult) }))
    : LODGING.slice(0, 3).map(([name, base]) => ({ name, price: Math.round(base * mult) }));
  return {
    food: food.sort((a, b) => a.price - b.price),
    drinks: drinks.sort((a, b) => a.price - b.price),
    special: special.name, rooms,
  };
}
