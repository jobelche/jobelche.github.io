// Details for a single building: floor plan, residents, menu or inventory, and plot hooks.
import { makeRng } from './rng.js';
import { TYPES } from './types.js';
import { personName, firstName } from './names.js';
import { shopInventory, tavernMenu } from './economy.js';
import { tavernDescription, npcFirstName } from './profile.js';

const TRAITS = ['gruff but fair', 'nervous and talkative', 'cheerful', 'suspicious of strangers', 'pious', 'greedy',
  'generous to a fault', 'secretly a spy', 'retired adventurer', 'hard of hearing', 'a terrible gossip', 'proud and vain',
  'kindly', 'drinks too much', 'always humming', 'superstitious', 'sharp-tongued', 'very old', 'ambitious', 'melancholy'];
const MATERIAL = ['wattle-and-daub', 'timber-framed', 'timber-and-brick', 'dressed stone', 'fine stone', 'massive stone'];
const ROOF = [['thatch', 'wooden shingles'], ['thatch', 'wooden shingles'], ['clay tile', 'slate'], ['slate', 'clay tile'], ['slate', 'copper'], ['slate', 'lead']];
const CONDITION = [['ramshackle', 'sagging', 'weathered'], ['weathered', 'sturdy', 'well-kept'], ['well-kept', 'freshly painted', 'sturdy'],
  ['handsome', 'well-kept', 'imposing'], ['elegant', 'grand', 'immaculate'], ['imposing', 'fortified', 'ancient']];
const HOOKS = [
  '{o} is quietly looking for someone to recover a stolen family heirloom.',
  'A locked trapdoor in the cellar has not been opened in years. {o} claims to have lost the key.',
  '{o} owes a large debt to a local thieves\' guild and is running out of time.',
  'Strange noises come from the walls at night. The neighbors blame rats; {o} blames ghosts.',
  'A regular patron vanished last week, leaving behind a sealed letter addressed to "whoever finds this".',
  '{o} is secretly smuggling goods for a merchant in another town.',
  'A rival is spreading rumors to drive {o} out of business.',
  '{o} will pay well for rare ingredients from the wilds outside town.',
  'A child in the household claims to talk to a small creature living in the chimney.',
  'The building was built over an old crypt, and the dead are getting restless.',
  '{o} recently came into money, and nobody knows how.',
  'A hooded stranger has been watching the building from across the street for three nights.',
  '{o} needs an escort for a delivery to a nearby village.',
  'There is a hidden room behind the bookshelf that {o} does not know about.',
  'The local watch suspects {o} of a crime they did not commit.',
];
const FEATURES = ['a mounted owlbear head', 'a cracked but beautiful stained-glass window', 'a notice board covered in job postings',
  'a cat that sleeps on the counter', 'a portrait whose eyes seem to follow you', 'an enormous hearth', 'a secret peephole',
  'a fountain in the courtyard', 'crooked floorboards that creak loudly', 'a collection of old weapons on the wall',
  'a caged songbird', 'an ancient map painted on the ceiling', 'carved wooden pillars shaped like trees'];

const STAFF = {
  tavern: ['barkeep', 'cook', 'serving maid', 'bouncer', 'pot boy'], inn: ['cook', 'stable hand', 'maid', 'barkeep', 'porter'],
  shop: ['apprentice', 'clerk'], smithy: ['apprentice', 'striker'], workshop: ['apprentice', 'journeyman'],
  manor: ['butler', 'cook', 'maid', 'footman', 'groundskeeper', 'guard'], keep: ['steward', 'captain of the guard', 'chamberlain', 'court wizard', 'cook'],
  temple: ['acolyte', 'priest', 'temple guard'], guildhall: ['clerk', 'treasurer', 'guard'], warehouse: ['dockhand', 'guard'],
  barracks: ['guard', 'sergeant'], bakery: ['apprentice'], house: [], hovel: [], fishmonger: ['gutter'], farmhouse: ['farmhand'], shrine: ['acolyte'],
};

function layout(rect, labels, out, rng) {
  if (labels.length === 1) { out.push({ ...rect, label: labels[0] }); return; }
  const k = Math.ceil(labels.length / 2);
  const wt = (l, i) => (l === 'Stairs' ? 0.45 : i === 0 ? 2 : 1);
  const weights = labels.map(wt);
  const total = weights.reduce((a, b) => a + b, 0);
  let t = weights.slice(0, k).reduce((a, b) => a + b, 0) / total;
  t = Math.max(0.25, Math.min(0.75, t + rng.range(-0.06, 0.06)));
  if (rect.w >= rect.h) {
    const w1 = rect.w * t;
    layout({ x: rect.x, y: rect.y, w: w1, h: rect.h }, labels.slice(0, k), out, rng);
    layout({ x: rect.x + w1, y: rect.y, w: rect.w - w1, h: rect.h }, labels.slice(k), out, rng);
  } else {
    const h1 = rect.h * t;
    layout({ x: rect.x, y: rect.y, w: rect.w, h: h1 }, labels.slice(0, k), out, rng);
    layout({ x: rect.x, y: rect.y + h1, w: rect.w, h: rect.h - h1 }, labels.slice(k), out, rng);
  }
}

export function generateBuilding(b, city) {
  const rng = makeRng(b.seed);
  const T = TYPES[b.type];
  const s = city.settlement, profile = city.profile;
  const floorsN = rng.int(T.floors[0], T.floors[1]);
  const W = Math.round(b.w * 2) / 2, H = Math.round(b.h * 2) / 2;
  const maxRooms = Math.max(1, Math.floor((W * H) / 14));
  const floors = [];
  const makeFloor = (name, base) => {
    let labels = base.slice(0, 1).concat(rng.shuffle(base.slice(1)));
    if (floorsN > 1 || name === 'Cellar') labels.splice(1, 0, 'Stairs');
    labels = labels.slice(0, Math.max(1, maxRooms));
    const rooms = [];
    layout({ x: -W / 2, y: -H / 2, w: W, h: H }, labels, rooms, rng);
    floors.push({ name, rooms });
  };
  for (let f = 0; f < floorsN; f++) {
    makeFloor(f === 0 ? 'Ground floor' : `Floor ${f + 1}`, f === 0 || !T.upper.length ? T.ground : T.upper);
  }
  if (T.cellar && rng.chance(0.7)) makeFloor('Cellar', ['Cellar', 'Storage', 'Cistern', 'Wine Racks']);

  // People
  const owner = { name: b.owner, role: b.type === 'shop' ? `owner (${b.shop.toLowerCase()})` : rng.pick(T.occ), age: rng.int(22, 68), trait: rng.pick(TRAITS) };
  const people = [owner];
  const family = { manor: [2, 5], house: [1, 5], hovel: [0, 4], farmhouse: [2, 6], shop: [0, 3], keep: [2, 4] }[b.type] || [0, 2];
  const last = b.owner.split(' ').slice(-1)[0];
  for (let k = rng.int(family[0], family[1]); k > 0; k--) {
    people.push({ name: `${rng.chance(0.4) ? npcFirstName(rng) : firstName(rng)} ${last}`, role: rng.pick(['spouse', 'child', 'child', 'parent', 'sibling', 'cousin']), age: rng.int(4, 75), trait: rng.pick(TRAITS) });
  }
  const staffPool = STAFF[b.type] || [];
  const staffN = staffPool.length ? rng.int(1, Math.min(6, staffPool.length + 2)) : 0;
  for (let k = 0; k < staffN; k++) people.push({ name: personName(rng), role: rng.pick(staffPool), age: rng.int(14, 60), trait: rng.pick(TRAITS) });
  const garrison = b.type === 'keep' ? rng.int(20, 80) : b.type === 'barracks' ? rng.int(6, 20) : 0;

  const w = Math.min(5, Math.max(0, T.wealth + (5 - profile.wealth.level - 2) + (b.ward === 'noble' ? 1 : b.ward === 'slums' ? -1 : 0)));
  const desc = `A ${rng.pick(CONDITION[w])} ${MATERIAL[w]} building with a ${rng.pick(ROOF[w])} roof, ${floorsN} ${floorsN > 1 ? 'storeys' : 'storey'} tall. Inside you notice ${rng.pick(FEATURES)}.`;

  const out = {
    name: b.name, type: b.type, label: T.label, floors, people, garrison, desc,
    size: `${W} × ${H} m (about ${Math.round(W * 3.28)} × ${Math.round(H * 3.28)} ft)`,
    hooks: rng.shuffle(HOOKS.slice()).slice(0, 2).map((h) => h.replaceAll('{o}', b.owner)),
  };
  if (b.type === 'tavern' || b.type === 'inn') {
    out.menu = tavernMenu(rng, profile, b.type === 'inn', b.ward);
    out.atmosphere = tavernDescription(rng);
    out.patrons = rng.int(3, 25);
  }
  if (b.type === 'shop') out.shop = shopInventory(rng, b.shop, profile, s.tier);
  if (b.type === 'smithy') out.shop = shopInventory(rng, 'Blacksmith', profile, s.tier);
  if (b.type === 'bakery') out.shop = shopInventory(rng, 'Baker', profile, s.tier);
  if (b.type === 'fishmonger') out.shop = shopInventory(rng, 'Fishmonger', profile, s.tier);
  if (b.type === 'workshop' && rng.chance(0.6)) out.shop = shopInventory(rng, rng.pick(['Carpenter', 'Potter', 'Leatherworker', 'Glassblower', 'Tinker']), profile, s.tier);
  return out;
}
