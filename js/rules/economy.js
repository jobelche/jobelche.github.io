// Shops, inventories, tavern menus and prices. Prices are stored in copper pieces (cp).
// Base prices follow the 5e SRD equipment lists; local wealth and industry adjust them.
import { TABLES } from '../gen/tables.js';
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
export const SHOPS = {
  'General Store': { icon: '🧺', min: 'village', items: [
    ['Torch', 1, 'forestry'], ['Rations (1 day)', sp(5), 'farming'], ['Waterskin', sp(2)], ['Hempen rope, 50 ft', gp(1), 'farming'],
    ['Bedroll', gp(1)], ['Backpack', gp(2)], ['Tinderbox', sp(5)], ['Flask of oil', sp(1)], ['Candle', 1],
    ['Blanket', sp(5)], ['Soap', 2], ['Chalk', 1], ['Sack', 1], ['Iron pot', gp(2), 'mining'], ['Fishing tackle', gp(1), 'fishing'],
    ['Shovel', gp(2), 'mining'], ['Common clothes', sp(5)], ['Whetstone', 1]] },
  Outfitter: { icon: '🎒', min: 'town', items: [
    ["Traveler's pack (bedroll, mess kit, tinderbox, rope)", gp(8)], ['Hooded lantern', gp(5), 'mining'], ['Crowbar', gp(2), 'mining'],
    ['Grappling hook', gp(2), 'mining'], ['Oilskin cloak', gp(2)], ['Two-person tent', gp(2)], ['Snowshoes', gp(1), 'forestry'],
    ['Steel mirror', gp(5), 'mining'], ['Hunting trap', gp(5), 'mining'], ['Iron spikes (10)', gp(1), 'mining'], ['Manacles', gp(2), 'mining'],
    ['Waterskin', sp(2)], ['Trail rations (1 week)', gp(3), 'farming'], ['Spyglass', gp(1000)]] },
  Weaponsmith: { icon: '⚔️', min: 'town', items: [
    ['Dagger', gp(2), 'mining'], ['Handaxe', gp(5), 'mining'], ['Shortsword', gp(10), 'mining'], ['Longsword', gp(15), 'mining'],
    ['Battleaxe', gp(10), 'mining'], ['Warhammer', gp(15), 'mining'], ['Mace', gp(5), 'mining'], ['Rapier', gp(25), 'mining'],
    ['Scimitar', gp(25), 'mining'], ['Greatsword', gp(50), 'mining'], ['Greataxe', gp(30), 'mining'], ['Halberd', gp(20), 'mining'],
    ['Spear', gp(1), 'forestry'], ['Javelin', sp(5), 'forestry'], ['Flail', gp(10), 'mining'], ['Morningstar', gp(15), 'mining']] },
  Armorer: { icon: '🛡️', min: 'town', items: [
    ['Padded armor', gp(5)], ['Leather armor', gp(10)], ['Studded leather', gp(45)], ['Hide armor', gp(10)],
    ['Chain shirt', gp(50), 'mining'], ['Scale mail', gp(50), 'mining'], ['Breastplate', gp(400), 'mining'],
    ['Ring mail', gp(30), 'mining'], ['Chain mail', gp(75), 'mining'], ['Half plate (rare, to order)', gp(750), 'mining'],
    ['Splint armor', gp(200), 'mining'], ['Plate armor (rare, to order)', gp(1500), 'mining'], ['Shield', gp(10), 'forestry']] },
  Blacksmith: { icon: '⚒️', min: 'village', items: [
    ['Horseshoes (set)', sp(4), 'mining'], ['Nails (100)', sp(2), 'mining'], ['Iron spikes (10)', gp(1), 'mining'],
    ['Hammer', gp(1), 'mining'], ['Sickle', gp(1), 'mining'], ['Pick, miner\'s', gp(2), 'mining'], ['Chain, 10 ft', gp(5), 'mining'],
    ['Lock', gp(10), 'mining'], ['Dagger', gp(2), 'mining'], ['Handaxe', gp(5), 'mining'], ['Repair a weapon', sp(5)], ['Repair armor', gp(2)]] },
  Fletcher: { icon: '🏹', min: 'town', items: [
    ['Arrows (20)', gp(1), 'forestry'], ['Crossbow bolts (20)', gp(1), 'forestry'], ['Shortbow', gp(25), 'forestry'],
    ['Longbow', gp(50), 'forestry'], ['Light crossbow', gp(25), 'forestry'], ['Heavy crossbow', gp(50), 'forestry'],
    ['Quiver', gp(1)], ['Bowstring', sp(1)], ['Sling', sp(1)], ['Sling bullets (20)', 4, 'mining'], ['Blowgun', gp(10), 'forestry']] },
  Herbalist: { icon: '🌿', min: 'village', items: [
    ['Healing salve', gp(2)], ['Fever tonic', sp(8)], ['Herbal poultice', sp(5)], ['Sleeping draught', gp(5)],
    ['Snakebite remedy', gp(5)], ['Rat poison', sp(5)], ['Smelling salts', sp(5)], ['Bandages (10)', sp(3), 'farming'],
    ["Healer's kit", gp(5)], ['Herbalism kit', gp(5)], ['Pipe weed', sp(2), 'farming'], ['Beeswax candle', 2, 'farming']] },
  Jeweler: { icon: '💍', min: 'town', items: [
    ['Silver ring', gp(10), 'mining'], ['Gold ring', gp(25), 'mining'], ['Silver necklace', gp(25), 'mining'],
    ['Signet ring', gp(5)], ['Pearl earrings', gp(100), 'fishing'], ['Gold brooch', gp(50), 'mining'], ['Small gemstone', gp(50), 'mining'],
    ['Jeweled circlet', gp(250), 'mining'], ['Appraisal', gp(1)]] },
  Tailor: { icon: '🧵', min: 'village', items: [
    ['Common clothes', sp(5), 'farming'], ["Traveler's clothes", gp(2)], ['Fine clothes', gp(15)], ['Costume', gp(5)],
    ['Robes', gp(1)], ['Cloak', sp(5)], ['Fur cloak', gp(8)], ['Hat', sp(2)], ['Belt pouch', sp(5)], ['Alterations', sp(3)]] },
  Cobbler: { icon: '👢', min: 'village', items: [
    ['Common shoes', sp(5)], ['Traveling boots', gp(1)], ['Riding boots', gp(3)], ['Fine slippers', gp(2)],
    ['Resoling', sp(2)], ['Waterproofing', sp(1)]] },
  Leatherworker: { icon: '🐂', min: 'village', items: [
    ['Leather armor', gp(10)], ['Saddle, riding', gp(10)], ['Saddlebags', gp(4)], ['Belt pouch', sp(5)],
    ['Waterskin', sp(2)], ['Leather gloves', sp(4)], ['Scabbard', gp(1)], ["Leatherworker's tools", gp(5)]] },
  Baker: { icon: '🍞', min: 'village', items: [
    ['Loaf of bread', 2, 'farming'], ['Honey cake', 4, 'farming'], ['Meat pie', 6, 'farming'], ['Sweet roll', 3, 'farming'],
    ['Hardtack (1 week)', sp(3), 'farming'], ['Wedding cake (to order)', gp(5)]] },
  Brewery: { icon: '🍺', min: 'village', items: [
    ['Ale, gallon', sp(2), 'farming'], ['Stout, gallon', sp(3), 'farming'], ['Mead, gallon', sp(5)], ['Cider, gallon', sp(2), 'farming'],
    ['Small keg', gp(3), 'forestry'], ['Barrel of ale', gp(8)]] },
  Cartographer: { icon: '🗺️', min: 'town', items: [
    ['Local area map', gp(5)], ['Regional map', gp(15)], ['Sea chart', gp(25), 'fishing'], ['Blank parchment (10)', gp(1)],
    ["Cartographer's tools", gp(15)], ['Map case', gp(1)], ['Survey commission (per day)', gp(5)]] },
  'Scribe & Books': { icon: '📜', min: 'town', items: [
    ['Ink (1 oz)', gp(10)], ['Ink pen', 2], ['Paper (1 sheet)', sp(2)], ['Parchment (1 sheet)', sp(1)],
    ['Book (common)', gp(25)], ['Blank book', gp(25)], ['Letter written', sp(2)], ['Letter sealed and witnessed', sp(5)], ['Sealing wax', sp(5)]] },
  Locksmith: { icon: '🔐', min: 'town', items: [
    ['Lock', gp(10), 'mining'], ['Good lock', gp(40), 'mining'], ["Thieves' tools", gp(25)], ['Padlock', gp(5), 'mining'],
    ['Manacles', gp(2), 'mining'], ['Lockbox', gp(8)], ['Rekey a lock', sp(5)]] },
  Glassblower: { icon: '🫙', min: 'town', items: [
    ['Glass bottle', gp(2)], ['Vial', gp(1)], ['Magnifying glass', gp(100)], ['Hourglass', gp(25)], ['Glass lantern pane', sp(5)], ['Bead necklace', sp(8)]] },
  'Instrument Maker': { icon: '🎻', min: 'town', items: [
    ['Flute', gp(2), 'forestry'], ['Lute', gp(35), 'forestry'], ['Lyre', gp(30), 'forestry'], ['Drum', gp(6)], ['Horn', gp(3)],
    ['Bagpipes', gp(30)], ['Viol', gp(30), 'forestry'], ['Pan flute', gp(12)], ['Restringing', sp(5)]] },
  Stable: { icon: '🐎', min: 'village', items: [
    ['Riding horse', gp(75)], ['Draft horse', gp(50)], ['Pony', gp(30)], ['Mule', gp(8)], ['Warhorse', gp(400)],
    ['Feed (per day)', 5, 'farming'], ['Stabling (per day)', sp(5)], ['Cart', gp(15), 'forestry'], ['Wagon', gp(35), 'forestry'], ['Bit and bridle', gp(2)]] },
  Carpenter: { icon: '🪚', min: 'village', items: [
    ['Wooden chest', gp(5), 'forestry'], ['Barrel', gp(2), 'forestry'], ['Ladder, 10 ft', sp(1), 'forestry'], ['Pole, 10 ft', 5, 'forestry'],
    ['Wooden shield', gp(10), 'forestry'], ['Quarterstaff', sp(2), 'forestry'], ['Club', sp(1), 'forestry'], ["Carpenter's tools", gp(8)]] },
  Potter: { icon: '🏺', min: 'village', items: [
    ['Jug', 2], ['Clay pot', 2], ['Crockery set', sp(5)], ['Amphora', sp(3)], ["Potter's tools", gp(10)]] },
  Chandler: { icon: '🕯️', min: 'village', items: [
    ['Candle', 1, 'farming'], ['Candles (dozen)', sp(1)], ['Lamp', sp(5)], ['Flask of oil', sp(1)], ['Soap', 2], ['Incense', sp(2)]] },
  Tinker: { icon: '⚙️', min: 'village', items: [
    ['Pot mending', 5], ['Knife sharpening', 2], ["Tinker's tools", gp(50)], ['Tin whistle', 3], ['Bell', gp(1)], ['Signal whistle', 5]] },
  'Gambling House': { icon: '🎲', min: 'town', items: [
    ['Dice set', sp(1)], ['Playing cards', sp(5)], ['Knucklebones', 2], ['Table stake (minimum)', sp(1)], ['High-stakes table (buy-in)', gp(50)]] },
  Fishmonger: { icon: '🐟', min: 'village', items: [
    ['Fresh fish', 3, 'fishing'], ['Salted cod', 5, 'fishing'], ['Smoked eel', 8, 'fishing'], ['Oysters (dozen)', sp(1), 'fishing'],
    ['Crab', 4, 'fishing'], ['Barrel of herring', gp(2), 'fishing']] },
  'Farm Gate': { icon: '🥚', min: 'village', items: [
    ['Eggs (dozen)', 3, 'farming'], ['Wheel of cheese', sp(4), 'farming'], ['Butter (1 lb)', 4, 'farming'], ['Milk (jug)', 1, 'farming'],
    ['Fleece', sp(3), 'farming'], ['Apples (sack)', 5, 'farming'], ['Side of bacon', sp(5), 'farming'], ['Laying hen', 2, 'farming'],
    ['Pony (old)', gp(15)], ['Night in the hayloft', 2]] },
  Miller: { icon: '🌾', min: 'village', items: [
    ['Flour (sack)', sp(3), 'farming'], ['Bran (sack)', 5, 'farming'], ['Oats (sack)', sp(2), 'farming'], ['Milling fee (per sack)', 2]] },
  Woodyard: { icon: '🪵', min: 'village', items: [
    ['Firewood (cartload)', sp(5), 'forestry'], ['Charcoal (sack)', sp(2), 'forestry'], ['Planks (10)', sp(8), 'forestry'],
    ['Pole, 10 ft', 5, 'forestry'], ['Axe handle', 3, 'forestry'], ['Pelts', sp(5), 'forestry']] },
  Butcher: { icon: '🥩', min: 'village', items: [
    ['Chunk of meat', 3, 'farming'], ['Sausages (string)', 5, 'farming'], ['Side of bacon', sp(5), 'farming'], ['Whole chicken', 2, 'farming'],
    ['Salted pork (1 week)', sp(4), 'farming']] },
};

// Which shop kinds each ward tends to have. Names match SHOPS keys.
export const WARD_SHOPS = {
  market: ['General Store', 'Weaponsmith', 'Armorer', 'Herbalist', 'Jeweler', 'Tailor', 'Cobbler', 'Outfitter', 'Cartographer', 'Scribe & Books', 'Butcher', 'Gambling House', 'Glassblower', 'Instrument Maker', 'Stable'],
  residential: ['General Store', 'Tailor', 'Cobbler', 'Butcher', 'Chandler', 'Herbalist', 'Potter', 'Baker'],
  craft: ['Blacksmith', 'Leatherworker', 'Carpenter', 'Fletcher', 'Locksmith', 'Glassblower', 'Potter', 'Tinker', 'Instrument Maker'],
  noble: ['Jeweler', 'Tailor', 'Scribe & Books', 'Instrument Maker', 'Herbalist', 'Stable'],
  slums: ['General Store', 'Tinker', 'Gambling House', 'Herbalist', 'Chandler'],
  docks: ['Fishmonger', 'General Store', 'Outfitter', 'Cartographer', 'Chandler', 'Carpenter'],
  fort: ['General Store', 'Blacksmith', 'Herbalist', 'Stable'],
  village: ['General Store', 'Blacksmith', 'Tailor', 'Stable', 'Herbalist', 'Butcher'],
};

const TIER_RANK = { village: 0, fort: 0, town: 1, city: 2, capital: 3 };
export const shopAllowed = (kind, tier) => TIER_RANK[tier] >= TIER_RANK[SHOPS[kind].min];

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
