// Details for a single building: floor plan, residents, menu or inventory, and plot hooks.
import { CULTURES } from '../gen/culture.js';
import { makeRng } from '../gen/rng.js';
import { TYPES } from './types.js';
import { personName, firstName } from '../gen/names.js';
import { shopInventory, tavernMenu } from '../rules/economy.js';
import { tavernDescription, npcFirstName } from './profile.js';
import { TABLES } from '../gen/tables.js';
import { allowed } from '../gen/traits.js';
import { hexDistance } from '../gen/hexgrid.js';

// What a household is like is data (data/households.json): people's traits, how they are
// related, what the house is built and roofed with by how well off it is, what a visitor
// notices inside, and its troubles and gossip. (Trouble is rare and ordinary: most
// households have none worth a stranger's time.) What goes with a kind of building (its
// staff, the size of its family, what it sells) is in data/buildings.json.
const HOME = TABLES.households;
const TRAITS = HOME.traits, YOUNG_TRAITS = HOME.youngTraits, MATERIAL = HOME.materials, ROOF = HOME.roofs, CONDITION = HOME.conditions, FEATURES = HOME.inside, TROUBLES = HOME.troubles, GOSSIP = HOME.gossip;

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

// What catches the eye inside: something found in this kind of building, and possible in
// this kind of world (data/households.json, "inside").
const SETTING_GIVES = Object.fromEntries(((TABLES.setting && TABLES.setting.gives) || []).map((g) => [g, 1]));
function noticed(rng, type, known) {
  const ok = FEATURES.filter((e) => typeof e === 'string' || ((!e.in || e.in.includes(type)) && !(e.out && e.out.includes(type)) && allowed(e, known)));
  const e = rng.pick(ok.length ? ok : FEATURES);
  return typeof e === 'string' ? e : e.text;
}

function placeContext(rng, s, world, salt) {
  const all = world.settlements;
  const home = s.parent >= 0 ? all[s.parent] : s;
  const villages = home.villages.map((v) => all[v]).filter((v) => v !== s);
  const village = villages.length ? rng.pick(villages).name : home === s ? s.name : home.name;
  const others = all.filter((o) => o.tier !== 'village' && o !== home);
  const drawn = others.length ? rng.pick(others) : null;
  // A town this place's roads lead to (the nearest other, if they lead to none), and one
  // far enough off that nobody here has been: many days away.
  const linked = [...new Set((home.exits || []).flatMap((e) => e.to || []))].map((id) => all[id]).filter((o) => o && o.tier !== 'village' && o !== home);
  const byWay = (a, b) => hexDistance(a.hex, home.hex) - hexDistance(b.hex, home.hex);
  const side = makeRng(`${salt}:talk`); // (a stream of its own, so nothing else about the house moves)
  const nearTown = linked.length ? linked[Math.floor(side.next() * linked.length)] : others.slice().sort(byWay)[0] || null;
  const distant = others.filter((o) => hexDistance(o.hex, home.hex) >= FAR_HEXES);
  const farTown = distant.length ? (drawn && distant.includes(drawn) ? drawn : distant[Math.floor(side.next() * distant.length)]) : others.slice().sort(byWay).pop() || null;
  const lord = home.tier === 'town' ? 'reeve' : 'lord';
  return { village, near: nearTown ? nearTown.name : 'the coast', far: farTown ? farTown.name : 'the coast', lord };
}
const FAR_HEXES = 12; // twelve hexes is six days on a good road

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
  if (T.cellar && rng.chance(0.7)) makeFloor('Cellar', HOME.cellar);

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
  const traitFor = (age) => (age < 12 ? rng.pick(YOUNG_TRAITS) : rng.pick(TRAITS));
  const owner = { name: b.owner, role: b.type === 'shop' ? `owner (${b.shop.toLowerCase()})` : rng.pick(T.occ), age: ownerAge, trait: rng.pick(TRAITS) };
  const people = [owner];
  const family = T.family || HOME.family;
  const last = b.owner.split(' ').slice(-1)[0];
  for (let k = rng.int(family[0], family[1]); k > 0; k--) {
    const fam = b.culture && CULTURES[b.culture] && !CULTURES[b.culture].generic;
    let role = rng.pick(HOME.relations);
    if (role === 'spouse' && people.some((q) => q.role === 'spouse')) role = 'child';
    if (role === 'parent' && people.filter((q) => q.role === 'parent').length >= 2) role = 'child';
    const age = ageFor(role);
    people.push({ name: fam ? personName(rng, b.culture) : `${rng.chance(0.4) ? npcFirstName(rng) : firstName(rng)} ${last}`, role, age, trait: traitFor(age) });
  }
  const staffPool = T.staff || [];
  const staffN = staffPool.length ? rng.int(1, Math.min(6, staffPool.length + 2)) : 0;
  for (let k = 0; k < staffN; k++) { const role = rng.pick(staffPool), age = ageFor(role); people.push({ name: personName(rng, b.culture), role, age, trait: traitFor(age) }); }
  for (const q of people) q.stage = lifeStage(q.age);
  const garrison = T.garrison ? rng.int(T.garrison[0], T.garrison[1]) : 0;

  const w = Math.min(5, Math.max(0, T.wealth + (5 - profile.wealth.level - 2) + (b.ward === 'noble' ? 1 : b.ward === 'slums' ? -1 : 0)));
  const state = rng.pick(CONDITION[w]); // ("An imposing ...", not "A imposing ...")
  const desc = `${/^[aeiou]/i.test(state) ? 'An' : 'A'} ${state} ${MATERIAL[w]} building with a ${rng.pick(ROOF[w])} roof, ${floorsN} ${floorsN > 1 ? 'storeys' : 'storey'} tall. Inside you notice ${noticed(rng, b.type, (s.style && s.style.traits) || SETTING_GIVES)}.`;

  const out = {
    name: b.name, type: b.type, label: b.label || T.label, shape: b.shape, culture: b.culture, floors, people, garrison, desc,
    size: `${W} × ${H} m (about ${Math.round(W * 3.28)} × ${Math.round(H * 3.28)} ft)`,
    trouble: null,
  };
  // Names of real places nearby, so talk refers to the map.
  const ctxNames = placeContext(rng, s, world, b.seed);
  const fill = (t) => t.replaceAll('{o}', b.owner).replaceAll('{village}', ctxNames.village).replaceAll('{near}', ctxNames.near).replaceAll('{far}', ctxNames.far).replaceAll('{lord}', ctxNames.lord);
  // What is said only where it makes sense (data/households.json).
  const known = (s.style && s.style.traits) || {}, said = (e) => typeof e === 'string' || allowed(e, known), textOf = (e) => (typeof e === 'string' ? e : e.text);
  if (rng.chance(0.1)) out.trouble = fill(rng.pick(TROUBLES));
  if (b.type === 'tavern' || b.type === 'inn') {
    out.menu = tavernMenu(rng, profile, b.type === 'inn', b.ward, s.supply, b.culture, s.style && s.style.traits);
    out.gossip = rng.shuffle(GOSSIP.slice()).filter(said).slice(0, rng.int(1, 2)).map(textOf).map(fill);
    // (The stock descriptions are of western taverns: timber, ale and a dragon's skull
    // over the hearth. They are kept for the peoples they suit and for plain taverns.)
    const stock = tavernDescription(rng), C = b.culture && CULTURES[b.culture];
    if (C && C.generic && (!b.est || b.est === 'tavern' || b.est === 'inn')) out.atmosphere = stock;
    out.patrons = rng.int(3, 25);
  }
  if (b.type === 'shop') out.shop = shopInventory(rng, b.shop, profile, s.tier, s.supply);
  // What a kind of building sells besides (a smithy is a blacksmith's shop, some
  // farmhouses sell at the gate): the kind of shop, and how likely, is in its table.
  const sells = T.sells;
  if (sells && (!sells.chance || rng.chance(sells.chance))) out.shop = shopInventory(rng, sells.kinds ? rng.pick(sells.kinds) : sells.kind, profile, s.tier, s.supply);
  return out;
}

// A stage of life instead of an exact age.
export function lifeStage(age) {
  return age < 1 ? 'infant' : age < 4 ? 'toddler' : age < 12 ? 'child' : age < 18 ? 'youth' : age < 30 ? 'young adult'
    : age < 45 ? 'adult' : age < 60 ? 'middle-aged' : age < 75 ? 'elder' : 'very old';
}
