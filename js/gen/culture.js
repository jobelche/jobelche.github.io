// Cultures: how a people names things, builds, worships, eats and lays out its towns.
//
// Each is drawn loosely from real traditions, mixed and renamed so that none is a copy:
//   Hearthfolk  - northern Europe: Celtic roundhouses, Norse longhouses and mead halls
//   Qasrani     - the Near East: Persian and Mesopotamian courtyard houses, domes,
//                 bazaars, caravanserais, fire temples, qanats
//   Liang       - East Asia: Chinese and Korean walled grid cities, courtyard compounds,
//                 tiled halls, pagodas, teahouses
//   Tengri      - the steppe: Turkic and Mongol felt tents, great livestock pens,
//                 sky-worship, horse culture
//   Thalassan   - the Mediterranean: Greek and Roman atrium houses, colonnaded temples,
//                 agoras, villas
//   Varuni      - South Asia: Indian brick towns, temple tanks and stepwells,
//                 walled compounds, spice markets
//
// Building shapes are part of a culture. Rectangles are common where land is scarce and
// boundaries matter (dense towns); round houses with round animal pens are common in the
// countryside of the north and the steppe; courtyards turn houses inward in hot, crowded
// places.
import { makeRng } from './rng.js';
import { neighbors } from './hexgrid.js';

export const CULTURES = {
  hearth: {
    name: 'Hearthfolk', adjective: 'Hearthfolk',
    about: 'A northern people of timber, thatch and turf. Country folk live in round houses with conical thatched roofs, each with its round stock pen; lords and chieftains feast in long timber halls. They honour their gods at stone circles and holy groves.',
    climate: { cold: 2, wet: 1.5, forest: 1.5 },
    shapes: {
      rural: [['round', 70], ['long', 20], ['rect', 10]],
      urban: [['rect', 65], ['long', 25], ['round', 10]],
      hall: [['long', 100]],
      temple: [['ring', 60], ['round', 40]],
    },
    // Chances of each kind of works (raised in bigger places; only where the site allows).
    tech: { watermill: 0.6, windmill: 0.12, horsemill: 0.2, tidemill: 0.3 },
    pens: 0.65, planned: false,
    palette: { roof: '#a88f57', wall: '#8b6b4a', accent: '#6e5a40' },
    labels: { tavern: 'Alehouse', inn: 'Mead Hall', temple: 'Stone Circle', shrine: 'Holy Grove', market: 'Market Green', keep: 'Hillfort Hall' },
    faith: 'the old gods of hearth, harvest and storm',
    names: {
      start: ['Ash', 'Bryn', 'Carn', 'Dun', 'Elm', 'Fen', 'Garth', 'Holm', 'Ing', 'Kel', 'Lind', 'Mor', 'Nor', 'Os', 'Ravn', 'Skar', 'Thor', 'Ulf', 'Wyn', 'Ygg'],
      mid: ['a', 'e', 'i', 'o', '', '', 'en', 'ar'],
      end: ['by', 'dale', 'holm', 'thorp', 'wick', 'stead', 'garth', 'fell', 'ness', 'mere', 'tun', 'dun', 'lyn'],
      first: ['Bryn', 'Eira', 'Gunnar', 'Hild', 'Ivar', 'Kari', 'Leif', 'Morwen', 'Rhys', 'Sigrun', 'Tove', 'Ulla', 'Wenna', 'Ysolde', 'Aled', 'Brann', 'Freya', 'Osric'],
      family: ['ap Rhun', 'Haldorsson', 'Ingrid\'s-kin', 'of the Ford', 'Ravnsdottir', 'Ashborn', 'Ulfsson', 'Mac Bryn', 'Tegid', 'of Holm'],
      realm: ['High Kingdom of {n}', '{n} Jarldom', 'Clans of {n}', 'Kingdom of {n}'],
      tavern: ['The {a} {b}'], ta: ['Smoking', 'Golden', 'Drowned', 'Laughing', 'Grey', 'Antlered', 'Salted'], tb: ['Boar', 'Raven', 'Horn', 'Hearth', 'Stag', 'Longship', 'Wolf', 'Anvil'],
      gods: ['Tarran', 'Brigha', 'Odric', 'Morrow', 'Lugh', 'Freyne', 'Cernos'], domains: ['the Hearth', 'the Harvest', 'Storms', 'the Hunt', 'the Dead', 'the Sea'],
    },
    food: [['Barley bread and dripping', 3], ['Mutton stew', 6], ['Smoked herring', 4], ['Oatcakes and honey', 3], ['Roast pork and apples', 12], ['Blood sausage', 5], ['Venison pie', 15], ['Cheese and pickled onions', 4]],
    drinks: [['Mead (horn)', 6], ['Dark ale (mug)', 4], ['Cider (mug)', 3], ['Heather ale (mug)', 5], ['Birch wine (cup)', 8]],
  },
  qasr: {
    name: 'Qasrani', adjective: 'Qasrani',
    about: 'A people of the dry lands and great rivers. Houses of sun-dried brick turn blank walls to the street and open onto shaded courtyards; flat roofs are for sleeping on hot nights. Domes cap their bathhouses and temples, covered bazaars run between the gates, and caravanserais shelter travellers and their beasts around great square yards. Water is brought from the hills in tunnels.',
    climate: { warm: 2, dry: 2, desert: 2 },
    shapes: {
      rural: [['courtyard', 45], ['square', 40], ['dome', 15]],
      urban: [['courtyard', 55], ['square', 40], ['dome', 5]],
      hall: [['courtyard', 100]],
      temple: [['dome', 100]],
    },
    // Chances of each kind of works (raised in bigger places; only where the site allows).
    tech: { watermill: 0.25, windmill: 0.45, horsemill: 0.4, noria: 0.55, qanat: 0.6, cistern: 0.55 },
    pens: 0.2, planned: false,
    palette: { roof: '#d9be8f', wall: '#c9a574', accent: '#b5895a' },
    labels: { tavern: 'Coffeehouse', inn: 'Caravanserai', temple: 'Fire Temple', shrine: 'Saint\'s Tomb', market: 'Bazaar', keep: 'Citadel', guildhall: 'Merchants\' Khan' },
    faith: 'the eternal fire and the struggle of light against darkness',
    names: {
      start: ['Qal', 'Zar', 'Bah', 'Nis', 'Kerm', 'Tab', 'Isfa', 'Mar', 'Sam', 'Herat', 'Kash', 'Yaz', 'Shir', 'Dam', 'Ard', 'Fars'],
      mid: ['a', 'i', 'u', 'an', 'ar', '', ''],
      end: ['abad', 'qand', 'shahr', 'stan', 'gird', 'van', 'dar', 'kent', 'jan', 'is'],
      first: ['Darius', 'Leyla', 'Farid', 'Shirin', 'Kaveh', 'Yasmin', 'Rostam', 'Parisa', 'Bahram', 'Nasrin', 'Tariq', 'Zahra', 'Omid', 'Soraya', 'Arash', 'Mina'],
      family: ['ibn Farid', 'of Isfa', 'al-Zarani', 'son of Kaveh', 'bint Omid', 'the Weaver', 'of the Seven Wells', 'Tabari', 'al-Kashi', 'Yazdi'],
      realm: ['Sultanate of {n}', 'Satrapy of {n}', 'Shahdom of {n}', 'Emirate of {n}'],
      tavern: ['Caravanserai of the {a} {b}', 'The {a} {b} Coffeehouse'], ta: ['Seven', 'Blue', 'Golden', 'Silent', 'Dancing', 'Copper'], tb: ['Wells', 'Camel', 'Lamp', 'Pomegranate', 'Star', 'Peacock', 'Date Palm'],
      gods: ['Ahurvan', 'Mithra', 'Anahid', 'Atar', 'Verethra'], domains: ['the Sacred Fire', 'Waters', 'Oaths', 'Victory', 'the Sun'],
    },
    food: [['Flatbread and yoghurt', 2], ['Lamb kebab', 8], ['Rice with saffron and barberries', 10], ['Lentil soup', 3], ['Dates and almonds', 4], ['Stuffed vine leaves', 6], ['Pomegranate stew with chicken', 14], ['Honey pastries', 5]],
    drinks: [['Coffee (cup)', 4], ['Mint tea (pot)', 3], ['Sherbet (cup)', 5], ['Date wine (cup)', 8], ['Ayran (cup)', 2]],
  },
  liang: {
    name: 'Liang', adjective: 'Liang',
    about: 'An old and orderly people. Great towns are laid out by plan: square walls facing the four directions, a grid of streets, the governor\'s yamen at the centre. Families live in walled courtyard compounds of tiled halls; temples rise in stacked pagodas; travellers rest in teahouses. Ancestors are honoured in every household.',
    climate: { wet: 1.5, warm: 1, river: 1.5 },
    shapes: {
      rural: [['rect', 50], ['courtyard', 35], ['long', 15]],
      urban: [['courtyard', 55], ['rect', 45]],
      hall: [['courtyard', 100]],
      temple: [['pagoda', 100]],
    },
    // Chances of each kind of works (raised in bigger places; only where the site allows).
    tech: { watermill: 0.75, windmill: 0.05, horsemill: 0.3, noria: 0.45 },
    pens: 0.15, planned: true,
    palette: { roof: '#6c7277', wall: '#9b3b2e', accent: '#4e5357', roofs: ['#6c7277', '#5f676d', '#7b6a5c', '#8c5a43', '#727a70'] },
    labels: { tavern: 'Teahouse', inn: 'Post House', temple: 'Pagoda', shrine: 'Ancestral Hall', market: 'Market Square', keep: 'Yamen', barracks: 'Magistrate\'s Yamen', guildhall: 'Guild Hall' },
    faith: 'Heaven, the ancestors and the thousand spirits of place',
    names: {
      start: ['Lin', 'Shan', 'Hai', 'Jing', 'Wu', 'Yan', 'Qing', 'Huai', 'Song', 'Lu', 'Han', 'Ning', 'Bai', 'Feng'],
      mid: ['', '', ''],
      end: ['zhou', 'an', 'yang', 'cheng', 'ling', 'kou', 'tan', 'du', 'shan', 'he'],
      first: ['Wei', 'Mei', 'Jun', 'Lian', 'Hao', 'Xiu', 'Bo', 'Yue', 'Tao', 'Lan', 'Kang', 'Ying', 'Ren', 'Zhi'],
      family: ['Zhao', 'Lin', 'Wang', 'Chen', 'Song', 'Han', 'Lu', 'Qiao', 'Bai', 'Xu'],
      familyFirst: true,
      realm: ['Empire of {n}', '{n} Kingdom', 'Middle Realm of {n}', 'Dynasty of {n}'],
      tavern: ['{a} {b} Teahouse', 'House of the {a} {b}'], ta: ['Jade', 'Plum', 'Silver', 'Lotus', 'Red', 'Willow'], tb: ['Crane', 'Moon', 'Bridge', 'Pavilion', 'Dragon', 'Carp'],
      gods: ['the Jade Sovereign', 'Guanyu', 'the Kitchen God', 'the River Lord', 'Mazu'], domains: ['Heaven', 'Mercy', 'the Household', 'Rivers', 'Seafarers'],
    },
    food: [['Rice and pickles', 2], ['Noodle soup', 4], ['Steamed buns', 3], ['Braised pork belly', 12], ['River fish with ginger', 10], ['Dumplings (dozen)', 5], ['Roast duck', 25], ['Tofu and greens', 4]],
    drinks: [['Green tea (pot)', 2], ['Rice wine (cup)', 6], ['Millet beer (bowl)', 3], ['Plum wine (cup)', 10], ['Fine aged tea (pot)', 20]],
  },
  tengri: {
    name: 'Tengri', adjective: 'Tengri',
    about: 'Horse people of the open grasslands. Most live in round felt tents that can be taken down in an hour, beside great round pens for their herds; even in towns, many families keep a tent in the yard. They worship the Eternal Blue Sky and the Earth Mother at cairns of piled stones on high places.',
    climate: { grass: 2.5, dry: 1, cold: 0.8 },
    shapes: {
      rural: [['round', 85], ['rect', 15]],
      urban: [['round', 40], ['rect', 45], ['square', 15]],
      hall: [['round', 100]],
      temple: [['round', 100]],
    },
    // Chances of each kind of works (raised in bigger places; only where the site allows).
    tech: { watermill: 0.06, windmill: 0.04, horsemill: 0.15 },
    pens: 0.9, planned: false, bigPens: true,
    palette: { roof: '#e6dccb', wall: '#c9b89c', accent: '#8a6f4f' },
    labels: { tavern: 'Kumis Tent', inn: 'Great Tent', temple: 'Sky Cairn', shrine: 'Ovoo', market: 'Horse Fair', keep: 'Khan\'s Camp' },
    faith: 'the Eternal Blue Sky and the Earth Mother',
    names: {
      start: ['Kara', 'Ak', 'Temur', 'Bat', 'Sar', 'Ordu', 'Kyz', 'Altan', 'Bor', 'Ulan', 'Tal', 'Erd'],
      mid: ['a', 'u', 'i', '', ''],
      end: ['tai', 'kol', 'tag', 'su', 'bulak', 'kent', 'tur', 'gol', 'orda'],
      first: ['Temur', 'Aisulu', 'Batu', 'Khulan', 'Arslan', 'Saran', 'Bolad', 'Tuya', 'Erden', 'Altani', 'Kutlu', 'Odval'],
      family: ['of the Kara clan', 'son of Batu', 'of the White Horse', 'daughter of Arslan', 'of the Blue Wolf clan', 'Bolad-kin'],
      realm: ['Horde of {n}', 'Khaganate of {n}', '{n} Confederacy', 'Ulus of {n}'],
      tavern: ['The {a} {b} Tent'], ta: ['Grey', 'White', 'Swift', 'Blue', 'Old'], tb: ['Mare', 'Falcon', 'Wolf', 'Saddle', 'Sky'],
      gods: ['Tengri', 'Umay', 'Erlik', 'Kayra'], domains: ['the Sky', 'Mothers', 'the Underworld', 'Winds'],
    },
    food: [['Boiled mutton', 5], ['Dried curd', 2], ['Meat dumplings', 4], ['Horse sausage', 6], ['Millet porridge with butter', 2], ['Roast lamb', 14]],
    drinks: [['Kumis (bowl)', 3], ['Salt milk tea (bowl)', 1], ['Milk spirit (cup)', 5], ['Airag (skin)', 15]],
  },
  thalassa: {
    name: 'Thalassan', adjective: 'Thalassan',
    about: 'A seafaring people of the warm coasts. Townsfolk live in whitewashed houses built around an open atrium, with tiled roofs sloping inward to catch the rain; the rich keep villas in the country. Temples stand on colonnades of stone, and every town has its agora where citizens argue and trade.',
    climate: { warm: 1.5, coast: 2 },
    shapes: {
      rural: [['rect', 60], ['courtyard', 30], ['round', 10]],
      urban: [['courtyard', 45], ['rect', 55]],
      hall: [['courtyard', 100]],
      temple: [['colonnade', 100]],
    },
    // Chances of each kind of works (raised in bigger places; only where the site allows).
    tech: { watermill: 0.45, windmill: 0.25, horsemill: 0.55, tidemill: 0.1, aqueduct: 0.5, cistern: 0.4 },
    pens: 0.25, planned: false,
    palette: { roof: '#c0643c', wall: '#ece6da', accent: '#a9542f' },
    labels: { tavern: 'Taverna', inn: 'Pandocheion', temple: 'Temple', shrine: 'Herm Shrine', market: 'Agora', keep: 'Acropolis' },
    faith: 'the twelve gods of sea and sky',
    names: {
      start: ['Nea', 'Thal', 'Kor', 'Myr', 'Agr', 'Pel', 'Lys', 'Ther', 'Kal', 'Ast', 'Hel', 'Phos'],
      mid: ['a', 'o', 'i', 'e', ''],
      end: ['polis', 'os', 'ion', 'ia', 'nos', 'sa', 'kos', 'eum', 'ene'],
      first: ['Andros', 'Thalia', 'Kleon', 'Ione', 'Lysander', 'Phaedra', 'Nikos', 'Kassia', 'Demos', 'Melia', 'Aurelius', 'Livia'],
      family: ['of Neapolis', 'son of Kleon', 'Thalassios', 'daughter of Nikos', 'Corvinus', 'of the Agora'],
      realm: ['League of {n}', 'Republic of {n}', 'Tyranny of {n}', 'Dominate of {n}'],
      tavern: ['The {a} {b}'], ta: ['Wine-Dark', 'Laughing', 'Golden', 'Salted', 'Olive'], tb: ['Dolphin', 'Amphora', 'Trireme', 'Owl', 'Satyr'],
      gods: ['Thalassa', 'Phoros', 'Hestiane', 'Aresthes', 'Kore'], domains: ['the Sea', 'Travellers', 'the Hearth', 'War', 'Spring'],
    },
    food: [['Bread, olives and cheese', 3], ['Grilled octopus', 10], ['Lentil and onion stew', 3], ['Figs and honey', 4], ['Roast kid with herbs', 16], ['Fish sauce and barley', 2], ['Stuffed squid', 12]],
    drinks: [['Watered wine (cup)', 2], ['Retsina (jug)', 6], ['Fine island wine (bottle)', 300], ['Posca (cup)', 1]],
  },
  varuni: {
    name: 'Varuni', adjective: 'Varuni',
    about: 'A people of monsoon rivers and spice. Brick houses cluster in walled family compounds around a shared well; every town has its temple tank, where stone steps lead down to the water, and deep stepwells keep water through the dry season. Temples rise in carved towers, and the market smells of pepper and cardamom.',
    climate: { warm: 2, wet: 1.5, river: 1 },
    shapes: {
      rural: [['rect', 50], ['courtyard', 30], ['round', 20]],
      urban: [['courtyard', 50], ['rect', 50]],
      hall: [['courtyard', 100]],
      temple: [['tower', 100]],
    },
    // Chances of each kind of works (raised in bigger places; only where the site allows).
    tech: { watermill: 0.2, windmill: 0.06, horsemill: 0.4, noria: 0.35, stepwell: 0.6 },
    pens: 0.35, planned: false, tank: true,
    palette: { roof: '#b7704a', wall: '#d79a63', accent: '#8f4d2e' },
    labels: { tavern: 'Toddy Shop', inn: 'Dharamshala', temple: 'Temple Tower', shrine: 'Wayside Shrine', market: 'Spice Market', keep: 'Fort Palace' },
    faith: 'the many-armed gods of rain, river and rebirth',
    names: {
      start: ['Ved', 'Raj', 'Sur', 'Mal', 'Kan', 'Har', 'Dev', 'Ind', 'Pra', 'Chan', 'Vis', 'Nag'],
      mid: ['a', 'i', 'u', ''],
      end: ['pur', 'abad', 'garh', 'nagar', 'kot', 'wal', 'vati', 'pura', 'ghat'],
      first: ['Arjun', 'Priya', 'Vikram', 'Lakshmi', 'Rohan', 'Ananya', 'Dev', 'Kavya', 'Sanjay', 'Meera', 'Ravi', 'Asha'],
      family: ['of Vedapur', 'Malhotra', 'son of Ravi', 'Chandra', 'Devgarh', 'daughter of Vikram'],
      realm: ['Raj of {n}', 'Kingdom of {n}', 'Maharajya of {n}', 'Princely State of {n}'],
      tavern: ['The {a} {b}'], ta: ['Peacock', 'Lotus', 'Monsoon', 'Saffron', 'Elephant'], tb: ['Garden', 'Well', 'Gate', 'Ghat', 'Pavilion'],
      gods: ['Varun', 'Indrani', 'Suryadev', 'Gangaur', 'Nagaraja'], domains: ['Rain', 'Thunder', 'the Sun', 'Rivers', 'Serpents'],
    },
    food: [['Rice and dal', 2], ['Flatbread and pickle', 2], ['Spiced vegetable curry', 4], ['Lamb curry with rice', 10], ['Fried pastries', 3], ['Mango and sweet rice', 5], ['Fish in coconut', 9]],
    drinks: [['Spiced milk tea (cup)', 1], ['Toddy (pot)', 3], ['Lassi (cup)', 2], ['Arrack (cup)', 6]],
  },
};
export const CULTURE_KEYS = Object.keys(CULTURES);

// How well a culture's homeland fits a place.
function fit(c, hx, coastal) {
  const k = CULTURES[c].climate;
  let s = 0;
  if (k.cold) s += k.cold * Math.max(0, 0.5 - hx.t) * 2;
  if (k.warm) s += k.warm * Math.max(0, hx.t - 0.5) * 2;
  if (k.wet) s += k.wet * Math.max(0, hx.m - 0.5) * 2;
  if (k.dry) s += k.dry * Math.max(0, 0.45 - hx.m) * 2;
  if (k.desert && hx.biome === 'desert') s += k.desert;
  if (k.forest && hx.biome === 'forest') s += k.forest;
  if (k.grass && (hx.biome === 'grass' || hx.biome === 'plains')) s += k.grass * 0.6;
  if (k.river && hx.river) s += k.river;
  if (k.coast && coastal) s += k.coast;
  return s;
}

// Each world uses three or four cultures. Every realm and empire takes the culture that
// best fits its homeland (with some chance), and its towns and villages take its culture;
// towns an empire founded keep an old quarter in the empire's style.
export function assignCultures({ seed, hexes, settlements, realms, empires }) {
  const rng = makeRng(`${seed}:culture`);
  const pool = rng.shuffle(CULTURE_KEYS.slice()).slice(0, rng.int(3, 4));
  // Peoples differ: a culture already chosen is less likely to be chosen again.
  const used = {};
  const choose = (hex, spread = 1.6) => {
    const hx = hexes[hex];
    const scored = pool.map((c) => [c, fit(c, hx, hx.coastal) + rng.next() * 1.2 - (used[c] || 0) * spread]);
    scored.sort((a, b) => b[1] - a[1]);
    used[scored[0][0]] = (used[scored[0][0]] || 0) + 1;
    return scored[0][0];
  };
  for (const r of realms) r.culture = choose(settlements[r.capital].hex);
  // Old empires were often other peoples than those who rule the land now.
  for (const e of empires) e.culture = choose(e.center, 0.8);
  // The wilds belong to whichever people best fit them.
  for (const s of settlements) {
    const r = s.realm >= 0 ? realms[s.realm] : null;
    s.culture = r ? r.culture : choose(s.hex);
    if (s.foundedBy != null) {
      const ec = empires[s.foundedBy].culture;
      if (ec !== s.culture) s.oldCulture = ec;
    }
  }
  for (const hx of hexes) hx.culture = hx.realm >= 0 ? realms[hx.realm].culture : null;
  return pool;
}

// Cultures fade and mix with distance. Each hex gets a blend: its own realm's culture
// strongest, neighbouring realms' cultures leaking in near the borders, and the culture of
// any old empire whose heartland it was surviving as an older layer underneath (like
// Roman stones in a Turkish town).
export function blendCultures({ hexes, settlements, realms, empires }) {
  const N = hexes.length;
  const dist = (sources) => {
    const d = new Float32Array(N).fill(1e9);
    const q = [];
    for (const i of sources) { d[i] = 0; q.push(i); }
    for (let k = 0; k < q.length; k++) {
      const c = q[k];
      for (const n of neighbors(c)) if (n >= 0 && !hexes[n].water && d[n] > d[c] + 1) { d[n] = d[c] + 1; q.push(n); }
    }
    return d;
  };
  const layers = [];
  for (const r of realms) {
    const src = [];
    hexes.forEach((h, i) => { if (h.realm === r.id) src.push(i); });
    layers.push({ culture: r.culture, d: dist(src), scale: 3.5, w: 1 });
  }
  for (const e of empires) {
    layers.push({ culture: e.culture, d: dist([e.center]), scale: e.radius * 0.6, w: 0.35, old: true, empire: e.id });
  }
  for (const hx of hexes) {
    if (hx.water) continue;
    const mix = {};
    let old = null;
    for (const L of layers) {
      const wgt = L.w * Math.exp(-L.d[hx.i] / L.scale);
      if (wgt < 0.02) continue;
      mix[L.culture] = (mix[L.culture] || 0) + wgt;
      if (L.old && wgt > 0.08 && (!old || wgt > old.w)) old = { culture: L.culture, w: wgt, empire: L.empire };
    }
    const tot = Object.values(mix).reduce((a, b) => a + b, 0) || 1;
    hx.cultureMix = Object.entries(mix).map(([c, w]) => [c, w / tot]).sort((a, b) => b[1] - a[1]);
    hx.oldLayer = old;
  }
  for (const s of settlements) {
    const hx = hexes[s.hex];
    const mix = (hx.cultureMix || [[s.culture, 1]]).slice();
    // The ruling culture dominates in its own towns even near a border.
    const own = mix.find(([c]) => c === s.culture);
    if (own) own[1] = Math.max(own[1], 0.55); else mix.unshift([s.culture, 0.55]);
    const tot = mix.reduce((a, [, w]) => a + w, 0);
    s.cultureMix = mix.map(([c, w]) => [c, w / tot]).filter(([, w]) => w >= 0.04).sort((a, b) => b[1] - a[1]);
    if (!s.oldCulture && hx.oldLayer && hx.oldLayer.culture !== s.culture && hx.oldLayer.w > 0.12) s.oldCulture = hx.oldLayer.culture;
  }
}
