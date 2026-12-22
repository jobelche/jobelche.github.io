// Shops, inventories, tavern menus and prices. Prices are stored in copper pieces (cp).
// Base prices follow the 5e SRD equipment lists; local wealth and industry adjust them.
import { TABLES, byKey } from '../gen/tables.js';
import { CULTURES } from '../gen/culture.js';
import { allowed, has } from '../gen/traits.js';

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

// (How a size of place ranks for what its shops can stock: data/tiers.json.)
const TIERS = byKey(TABLES.tiers), TIER_RANK = Object.fromEntries(TABLES.tiers.map((t) => [t.key, t.rank]));
export const shopAllowed = (kind, tier) => TIER_RANK[tier] >= TIER_RANK[SHOPS[kind].min];
// How many people keep one in business: the table's number, or that of the first trait in
// its 'perBy' that the people have ('*': whoever has none of them; null: no such place).
export function perFor(e, gives) {
  for (const [k, n] of Object.entries(e.perBy || {})) if (k === '*' || (gives || []).includes(k)) return n;
  return e.per;
}
// The kinds of shop a ward of this town may have, each with its chance: commoner where
// fewer people are needed to keep one (a cobbler to every 150 people, a locksmith to
// every 1,900), and not at all where the people, the land or the way of paying rules
// it out. `gives` is what the people of the house are (gen/kin.js), `ctx` what is known of
// the town.
export function shopChoices(ward, tier, ctx, gives, local = null) {
  // (With what draws people to the spot given, a ward's own list of trades is kept only
  // loosely: any trade may open anywhere, a trade from outside the list being that much
  // rarer, and each made likelier or rarer by the pulls there: places/pulls.js.)
  const own = WARD_SHOPS[ward] || WARD_SHOPS.residential;
  const list = (local ? Object.keys(SHOPS).filter((k) => (SHOPS[k].wards || []).length) : own).filter((k) => shopAllowed(k, tier));
  const base = [];
  for (const k of list) {
    const e = SHOPS[k], per = perFor(e, gives);
    if (!per || (ctx && !allowed(e, ctx))) continue;
    base.push([k, 1000 / per]);
  }
  const sum = base.reduce((a, [, w]) => a + w, 0);
  const out = local ? base.map(([k, w]) => [k, w * (own.includes(k) ? 1 : local.loose) * local.factor(k, w / sum)]) : base;
  return out.length ? out : [['General Store', 1]];
}

// A price as it is asked where the town stands. pay: how people pay here (an economy's
// "pay" in data/economies.json); money: the family's goods that pass as money.
//   coin   3 sp
//   tally  3 sp on the tally
//   goods  3 dark squares (36 sp): the largest unit that fits, then the next, and what it
//          comes to in the game's own coin, for whoever runs the table
//   both   as goods for what is small and as coin for what is dear (currencies.json, "great")
//   issue  issued from the stores (reckoned at 3 sp)
//   gift   a gift in return, worth about 3 sp
export function priceText(cp, pay, money) {
  const coin = formatPrice(cp);
  if (pay === 'tally') return `${coin} on the tally`;
  if (pay === 'issue') return `issued (reckoned at ${coin})`;
  if (pay === 'gift') return `a return gift (about ${coin})`;
  if ((pay === 'goods' || (pay === 'both' && cp < TABLES.currencies.great)) && money && money.length) {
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
    return `${parts.join(' and ')} (${coin})`;
  }
  return coin;
}

// Settlement wealth (from the FSG wealth table: 1 Extravagant .. 5 Slum) → price multiplier
// The numbers and the standing lists are data (data/prices.json): the multiplier for each
// level of wealth, the names of the grades of goods, what local and imported goods cost
// against the base price, and the drinks and beds any western tavern has.
const PRICES = TABLES.prices;
export const WEALTH_MULT = PRICES.wealth;
const QUALITY = PRICES.quality;

export const IMPORT_MULT = PRICES.imported;

// What the ground a shop stands on does to its prices (data/pulls.json, "prices"): dearer
// on dear ground, cheaper on cheap; and goods of a kind cheaper at the pull they come in
// by (fish by the water, the farms' own at the edge). local: { value, pulls } of the building.
const LOCAL = TABLES.pulls.prices;
const rentOn = (local) => (local && local.value != null ? 1 + LOCAL.rent * 2 * (local.value - 0.5) : 1);
const nearTo = (local, tag) => { let f = 1; if (local && local.pulls && tag) for (const [k, n] of Object.entries(LOCAL.near)) if (n.tag === tag && local.pulls[k]) f *= 1 - n.off * local.pulls[k]; return f; };
export function shopInventory(rng, kind, profile, tier, supply, here = null) {
  const def = SHOPS[kind];
  const markup = rng.range(0.9, 1.2);
  const mult = WEALTH_MULT[profile.wealth.level] * markup * rentOn(here);
  const qualityIdx = Math.max(0, Math.min(4, 5 - profile.wealth.level + rng.int(-1, 1)));
  const share = TIERS[tier].stock;
  const items = rng.shuffle(def.items.slice()).slice(0, Math.max(4, Math.round(def.items.length * share)));
  const inv = items.map(([name, base, tag]) => {
    const local = !!tag && supply.includes(tag);
    const imported = !!tag && !local;
    let price = base * mult * (local ? PRICES.local : imported ? IMPORT_MULT : 1) * nearTo(here, tag);
    if (base >= gp(400) && tier === 'village') price *= 1.4;
    let stock = base >= gp(500) ? (rng.chance(0.25) ? 1 : 0) : base >= gp(50) ? rng.int(0, 3) : rng.int(2, 20);
    if (imported) stock = rng.chance(0.4) ? 0 : Math.max(1, Math.floor(stock / 4));
    if (local) stock = Math.round(stock * 1.5) + 1;
    return { name, price: Math.round(price), stock, local, imported, arms: kind === 'Weaponsmith' || kind === 'Armorer' || kind === 'Fletcher' };
  }).sort((a, b) => a.price - b.price);
  return { kind, icon: def.icon, quality: QUALITY[qualityIdx], markup, items: inv };
}

const DRINKS = PRICES.drinks.map((d) => (d.from ? [d.name, d.cp, d.from] : [d.name, d.cp]));
const FARE = PRICES.fare; // what any country puts on the table (data/prices.json)

const LODGING = PRICES.lodging.map((d) => [d.name, d.cp]);

export function tavernMenu(rng, profile, isInn, ward, supply = [], culture = null, traits = null, here = null) {
  const wealthIdx = profile.wealth.level; // 1 best .. 5 worst
  const mult = WEALTH_MULT[wealthIdx] * rng.range(0.9, 1.15) * (ward === 'noble' ? 1.3 : ward === 'slums' ? 0.75 : 1) * rentOn(here);
  const all = FSG.tavern_menu.map((r) => ({ name: r.key.replace(/\s*\([^)]*\)\.?\s*$/, ''), price: parsePrice(r.key) })).filter((r) => r.price);
  // Cheaper taverns lean on cheap dishes, fancier ones on expensive dishes.
  const sorted = all.slice().sort((a, b) => a.price - b.price);
  const third = Math.floor(sorted.length / 3);
  const pool = wealthIdx >= 4 ? sorted.slice(0, third * 2) : wealthIdx <= 2 ? sorted.slice(third) : sorted;
  // Each people eats its own food; the western menus from the FSG tables suit only some.
  // Only what the country can put on the table, though: a dish that says what it needs
  // (the sea, a warm land) is served only where that is to be had (gen/traits.js).
  const C = culture && CULTURES[culture];
  // (What the country cannot grow is still served where it is brought in, at a price: a
  // dish's "or" names where: a trading town, a port with a way by sea, a city.)
  const grown = (item) => !item[2] || !traits || allowed(item[2], traits);
  const brought = (item) => !!(item[2] && item[2].or && traits && item[2].or.some((k) => has(traits, k)));
  const served = (item) => grown(item) || brought(item);
  const cost = (item) => (grown(item) ? item[1] : Math.round(item[1] * PRICES.imported));
  const own = C ? C.food.filter(served).map((item) => ({ name: item[0], price: cost(item) })) : [];
  // Where too little of a people's own cooking can be had, the land's plain fare fills the board.
  if (C && own.length < 3) for (const item of FARE.food) if (grown(item) && !own.some((o) => o.name === item[0])) own.push({ name: item[0], price: item[1] });
  const western = !C || !!C.generic;
  const base = western ? rng.shuffle(pool.slice()).slice(0, own.length ? 3 : rng.int(5, 8)) : [];
  const food = rng.shuffle(own.slice()).slice(0, rng.int(4, 6)).concat(base).map((f) => ({ ...f, price: Math.round(f.price * mult) }));
  const ownDrinks = C ? C.drinks.filter(served).map((item) => [item[0], cost(item)]) : [];
  if (C && !western && ownDrinks.length < 2) for (const item of FARE.drinks) if (grown(item)) ownDrinks.push([item[0], item[1]]);
  const drinkPool = C ? ownDrinks.concat(western ? rng.shuffle(DRINKS.slice()).slice(0, 3) : []) : DRINKS;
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
