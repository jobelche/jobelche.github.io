// Details for a single building: floor plan, residents, menu or inventory, and plot hooks.
import { CULTURES } from '../gen/culture.js';
import { makeRng } from '../gen/rng.js';
import { TYPES } from './types.js';
import { personName, firstName } from '../gen/names.js';
import { shopInventory, tavernMenu } from '../rules/economy.js';
import { tavernDescription, npcFirstName } from './profile.js';

const TRAITS = ['gruff but fair', 'nervous and talkative', 'cheerful', 'suspicious of strangers', 'pious', 'greedy',
  'generous to a fault', 'secretly a spy', 'retired adventurer', 'hard of hearing', 'a terrible gossip', 'proud and vain',
  'kindly', 'drinks too much', 'always humming', 'superstitious', 'sharp-tongued', 'very old', 'ambitious', 'melancholy'];
const MATERIAL = ['wattle-and-daub', 'timber-framed', 'timber-and-brick', 'dressed stone', 'fine stone', 'massive stone'];
const ROOF = [['thatch', 'wooden shingles'], ['thatch', 'wooden shingles'], ['clay tile', 'slate'], ['slate', 'clay tile'], ['slate', 'copper'], ['slate', 'lead']];
const CONDITION = [['ramshackle', 'sagging', 'weathered'], ['weathered', 'sturdy', 'well-kept'], ['well-kept', 'freshly painted', 'sturdy'],
  ['handsome', 'well-kept', 'imposing'], ['elegant', 'grand', 'immaculate'], ['imposing', 'fortified', 'ancient']];
// Trouble is rare and ordinary: most households have none worth a stranger's time.
const TROUBLES = [
  '{o} is behind on rent to the {lord} and is quietly selling family things to cover it.',
  '{o} has been feuding with a neighbour over a boundary stone for two years.',
  'Two of {o}\'s sheep went missing last week. {o} blames the charcoal burners.',
  '{o}\'s eldest son left for {far} last spring and has not written.',
  '{o} was cheated by a travelling tinker and would like to see him again.',
  'A roof beam is rotten; {o} needs timber but cannot afford it this season.',
  '{o} is courting a widow in {village}, much to the family\'s disapproval.',
  '{o} owes the miller for three sacks of flour and avoids him at market.',
  'A dog has been killing hens along the lane. {o} wants it dealt with.',
  '{o} is a witness in a dispute the sheriff has not yet settled.',
];
const GOSSIP = [
  'Salt has doubled in price since the last cart from {far} never arrived.',
  'They say the old road to {far} has outlaws on it again. Nobody has come through in weeks.',
  'The reeve rode out to {village} and came back with a face like thunder.',
  'Harvest in {village} looks thin this year. Bread will cost more by winter.',
  'A stranger came through last month asking odd questions, then left before dawn.',
  'Wolves took a calf near {village}. The shepherds are sleeping out with the flocks.',
  'The {lord} is raising the tithe again, and folk are grumbling.',
  'The ford below {village} is running high; carts are waiting for it to drop.',
  'Someone saw lights in the old watchtower. Probably poachers. Probably.',
  'A tinker swore the people of {far} speak against us. Nobody here has ever been.',
  'The smith in {village} has more work than he can manage, mostly mending ploughs.',
  'Nothing much happens here, and folk like it that way.',
];
const FEATURES = ['a mounted owlbear head', 'a cracked but beautiful stained-glass window', 'a notice board covered in job postings',
  'a cat that sleeps on the counter', 'a faded portrait of a long-dead lord', 'an enormous hearth', 'a secret peephole',
  'a fountain in the courtyard', 'crooked floorboards that creak loudly', 'a collection of old weapons on the wall',
  'a caged songbird', 'a hand-drawn map of the local villages', 'carved wooden pillars shaped like trees'];

const STAFF = {
  tavern: ['barkeep', 'cook', 'serving maid', 'bouncer', 'pot boy'], inn: ['cook', 'stable hand', 'maid', 'barkeep', 'porter'],
  shop: ['apprentice', 'clerk'], smithy: ['apprentice', 'striker'], workshop: ['apprentice', 'journeyman'],
  manor: ['butler', 'cook', 'maid', 'footman', 'groundskeeper', 'guard'], keep: ['steward', 'captain of the guard', 'chamberlain', 'court physician', 'cook'],
  temple: ['acolyte', 'priest', 'temple guard'], guildhall: ['clerk', 'treasurer', 'guard'], warehouse: ['dockhand', 'guard'], boatyard: ['apprentice', 'sawyer', 'caulker'],
  barracks: ['deputy', 'jailer', 'watchman'], bakery: ['apprentice'], house: [], hovel: [], fishmonger: ['gutter'], farmhouse: ['farmhand'], shrine: ['acolyte'],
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

function placeContext(rng, s, world) {
  const all = world.settlements;
  const home = s.parent >= 0 ? all[s.parent] : s;
  const villages = home.villages.map((v) => all[v]).filter((v) => v !== s);
  const village = villages.length ? rng.pick(villages).name : home === s ? s.name : home.name;
  const others = all.filter((o) => o.tier !== 'village' && o !== home);
  const far = others.length ? rng.pick(others).name : 'the coast';
  const lord = home.tier === 'town' ? 'reeve' : 'lord';
  return { village, far, lord };
}

// Round buildings: rooms are wedges around a central hearth.
function roundLayout(r, labels, out) {
  if (labels.length === 1) { out.push({ kind: 'sector', r0: 0, r1: r, a0: 0, a1: Math.PI * 2, label: labels[0], x: -r, y: -r, w: 2 * r, h: 2 * r }); return; }
  const hearth = r * 0.28;
  out.push({ kind: 'sector', r0: 0, r1: hearth, a0: 0, a1: Math.PI * 2, label: 'Hearth', x: -hearth, y: -hearth, w: 2 * hearth, h: 2 * hearth });
  const wts = labels.map((l, i) => (l === 'Stairs' ? 0.5 : i === 0 ? 2 : 1));
  const tot = wts.reduce((a, b) => a + b, 0);
  let a = -Math.PI / 2;
  labels.forEach((l, i) => {
    const da = (wts[i] / tot) * Math.PI * 2;
    out.push({ kind: 'sector', r0: hearth, r1: r, a0: a, a1: a + da, label: l, x: -r, y: -r, w: 2 * r, h: 2 * r });
    a += da;
  });
}

// Courtyard buildings: rooms on four sides of an open court.
function courtyardLayout(W, H, labels, out, rng) {
  const cw = W * 0.45, ch = H * 0.45;
  out.push({ x: -cw / 2, y: -ch / 2, w: cw, h: ch, label: 'Courtyard', court: true });
  const strips = [
    { x: -W / 2, y: -H / 2, w: W, h: (H - ch) / 2 }, { x: -W / 2, y: ch / 2, w: W, h: (H - ch) / 2 },
    { x: -W / 2, y: -ch / 2, w: (W - cw) / 2, h: ch }, { x: cw / 2, y: -ch / 2, w: (W - cw) / 2, h: ch },
  ];
  const groups = [[], [], [], []];
  labels.forEach((l, i) => groups[i % 4].push(l));
  strips.forEach((st, k) => {
    if (!groups[k].length) groups[k] = [k < 2 ? 'Gallery' : 'Store'];
    layout(st, groups[k], out, rng);
  });
}

export function generateBuilding(b, city, world) {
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
    const shape = b.shape || 'rect';
    if (shape === 'round' || shape === 'ring') roundLayout(Math.min(W, H) / 2, shape === 'ring' ? ['Sacred ring'] : labels, rooms);
    else if (shape === 'courtyard' && W >= 9 && H >= 9) courtyardLayout(W, H, labels, rooms, rng);
    else layout({ x: -W / 2, y: -H / 2, w: W, h: H }, labels, rooms, rng);
    floors.push({ name, rooms, shape });
  };
  for (let f = 0; f < floorsN; f++) {
    makeFloor(f === 0 ? 'Ground floor' : `Floor ${f + 1}`, f === 0 || !T.upper.length ? T.ground : T.upper);
  }
  if (T.cellar && rng.chance(0.7)) makeFloor('Cellar', ['Cellar', 'Storage', 'Cistern', 'Wine Racks']);

  // People. Ages follow from how each person is related to the owner, and are shown as a
  // stage of life rather than a number.
  const ownerAge = rng.int(22, 68);
  const ageFor = (role) => {
    const o = ownerAge, r = (a, b2) => rng.int(a, b2);
    switch (role) {
      case 'spouse': return Math.max(18, o + r(-8, 8));
      case 'child': return Math.max(0, o - r(17, 42));
      case 'parent': return Math.min(92, o + r(18, 34));
      case 'sibling': return Math.max(10, o + r(-10, 10));
      case 'cousin': return Math.max(6, o + r(-15, 15));
      default: return /apprentice|stable|pot ?boy|serving|scullery|errand|page/i.test(role) ? r(12, 20) : r(18, 60);
    }
  };
  const YOUNG_TRAITS = ['sleeps through anything', 'cries at strangers', 'into everything', 'shy behind a doorframe', 'loud', 'curious about your boots', 'sticky-fingered with sweets', 'follows the cat everywhere'];
  const traitFor = (age) => (age < 12 ? rng.pick(YOUNG_TRAITS) : rng.pick(TRAITS));
  const owner = { name: b.owner, role: b.type === 'shop' ? `owner (${b.shop.toLowerCase()})` : rng.pick(T.occ), age: ownerAge, trait: rng.pick(TRAITS) };
  const people = [owner];
  const family = { manor: [2, 5], house: [1, 5], hovel: [0, 4], farmhouse: [2, 6], shop: [0, 3], keep: [2, 4] }[b.type] || [0, 2];
  const last = b.owner.split(' ').slice(-1)[0];
  for (let k = rng.int(family[0], family[1]); k > 0; k--) {
    const fam = b.culture && CULTURES[b.culture] && !CULTURES[b.culture].generic;
    let role = rng.pick(['spouse', 'child', 'child', 'parent', 'sibling', 'cousin']);
    if (role === 'spouse' && people.some((q) => q.role === 'spouse')) role = 'child';
    if (role === 'parent' && people.filter((q) => q.role === 'parent').length >= 2) role = 'child';
    const age = ageFor(role);
    people.push({ name: fam ? personName(rng, b.culture) : `${rng.chance(0.4) ? npcFirstName(rng) : firstName(rng)} ${last}`, role, age, trait: traitFor(age) });
  }
  const staffPool = STAFF[b.type] || [];
  const staffN = staffPool.length ? rng.int(1, Math.min(6, staffPool.length + 2)) : 0;
  for (let k = 0; k < staffN; k++) { const role = rng.pick(staffPool), age = ageFor(role); people.push({ name: personName(rng, b.culture), role, age, trait: traitFor(age) }); }
  for (const q of people) q.stage = lifeStage(q.age);
  const garrison = b.type === 'keep' ? rng.int(20, 80) : b.type === 'barracks' ? rng.int(6, 20) : 0;

  const w = Math.min(5, Math.max(0, T.wealth + (5 - profile.wealth.level - 2) + (b.ward === 'noble' ? 1 : b.ward === 'slums' ? -1 : 0)));
  const desc = `A ${rng.pick(CONDITION[w])} ${MATERIAL[w]} building with a ${rng.pick(ROOF[w])} roof, ${floorsN} ${floorsN > 1 ? 'storeys' : 'storey'} tall. Inside you notice ${rng.pick(FEATURES)}.`;

  const out = {
    name: b.name, type: b.type, label: b.label || T.label, shape: b.shape, culture: b.culture, floors, people, garrison, desc,
    size: `${W} × ${H} m (about ${Math.round(W * 3.28)} × ${Math.round(H * 3.28)} ft)`,
    trouble: null,
  };
  // Names of real places nearby, so talk refers to the map.
  const ctxNames = placeContext(rng, s, world);
  const fill = (t) => t.replaceAll('{o}', b.owner).replaceAll('{village}', ctxNames.village).replaceAll('{far}', ctxNames.far).replaceAll('{lord}', ctxNames.lord);
  if (rng.chance(0.1)) out.trouble = fill(rng.pick(TROUBLES));
  if (b.type === 'tavern' || b.type === 'inn') {
    out.menu = tavernMenu(rng, profile, b.type === 'inn', b.ward, s.supply, b.culture, s.style && s.style.traits);
    out.gossip = rng.shuffle(GOSSIP.slice()).slice(0, rng.int(1, 2)).map(fill);
    // (The stock descriptions are of western taverns: timber, ale and a dragon's skull
    // over the hearth. They are kept for the peoples they suit and for plain taverns.)
    const stock = tavernDescription(rng), C = b.culture && CULTURES[b.culture];
    if (C && C.generic && (!b.est || b.est === 'tavern' || b.est === 'inn')) out.atmosphere = stock;
    out.patrons = rng.int(3, 25);
  }
  if (b.type === 'shop') out.shop = shopInventory(rng, b.shop, profile, s.tier, s.supply);
  if (b.type === 'smithy') out.shop = shopInventory(rng, 'Blacksmith', profile, s.tier, s.supply);
  if (b.type === 'bakery') out.shop = shopInventory(rng, 'Baker', profile, s.tier, s.supply);
  if (b.type === 'fishmonger') out.shop = shopInventory(rng, 'Fishmonger', profile, s.tier, s.supply);
  if (b.type === 'workshop' && rng.chance(0.6)) out.shop = shopInventory(rng, rng.pick(['Carpenter', 'Potter', 'Leatherworker', 'Glassblower', 'Tinker']), profile, s.tier, s.supply);
  if (b.type === 'farmhouse' && rng.chance(0.7)) out.shop = shopInventory(rng, 'Farm Gate', profile, s.tier, s.supply);
  if (['mill', 'watermill', 'windmill', 'horsemill', 'tidemill'].includes(b.type)) out.shop = shopInventory(rng, 'Miller', profile, s.tier, s.supply);
  if (b.type === 'woodcutter') out.shop = shopInventory(rng, 'Woodyard', profile, s.tier, s.supply);
  if (b.type === 'fisherhut' && rng.chance(0.7)) out.shop = shopInventory(rng, 'Fishmonger', profile, s.tier, s.supply);
  return out;
}

// A stage of life instead of an exact age.
export function lifeStage(age) {
  return age < 1 ? 'infant' : age < 4 ? 'toddler' : age < 12 ? 'child' : age < 18 ? 'youth' : age < 30 ? 'young adult'
    : age < 45 ? 'adult' : age < 60 ? 'middle-aged' : age < 75 ? 'elder' : 'very old';
}
