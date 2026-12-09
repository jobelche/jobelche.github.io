// What a party finds when exploring a single hex.
import { makeRng } from './rng.js';
import { placeName, personName } from './names.js';
import { BIOMES } from './land.js';
import { hexDistance } from './hexgrid.js';

// Encounters use a 2d6 reaction roll: 2 is potentially violent, 12 is friendly.
// The roll is modified by where you are: near towns and on travelled roads people are
// mostly honest folk going about their business; far from both, desperate ones.
const BANDS = [
  { min: 2, max: 2, tone: 'Violent' },
  { min: 3, max: 4, tone: 'Hostile' },
  { min: 5, max: 6, tone: 'Wary' },
  { min: 7, max: 8, tone: 'Neutral' },
  { min: 9, max: 11, tone: 'Friendly' },
  { min: 12, max: 12, tone: 'Very friendly' },
];
const POOLS = {
  Violent: ['Outlaws spring an ambush (1d6+2) and want blood as much as coin', 'Desperate deserters (1d6) attack without warning',
    'A starving wolf pack (2d4) attacks at dusk', 'Raiders driving stolen cattle; they want no witnesses'],
  Hostile: ['Outlaws block the way and demand a toll; they fight if refused', 'Wolves (2d4) shadow you, testing for weakness',
    "A lord's riders take you for poachers and try to arrest you", 'Drunk drovers looking for a fight', 'A boar charges from cover'],
  Wary: ['A shepherd who will not speak to strangers', 'Charcoal burners watch you pass, hands near their axes',
    'Toll-takers at a ford: 1 sp a head, no arguments', 'Fresh tracks of a large party crossing the path', 'Deserters who keep their distance'],
  Neutral: ['Nothing but empty road', 'Rain sets in; travel is slowed', 'A dead horse by the track, a day old', 'Smoke from a distant chimney',
    'Merchants going the other way, too hurried to talk', 'A herd of deer'],
  Friendly: ['Farmers who trade bread for news', 'Pilgrims who share their fire', 'A drover who knows a shortcut',
    'Village militia who point the way', 'A pedlar with odds and ends to sell', 'Hunters offering fresh meat for salt'],
  'Very friendly': ['A family offers a night under their roof and a hot meal', 'A traveller going your way joins you; they know the country well',
    'A patrol escorts you to the next settlement', 'A shepherd warns you of outlaws ahead and shows a safer path'],
};
// Biome colour for the less friendly results.
const BIOME_DANGER = {
  forest: ['Brown bear with cubs', 'Poachers who mistake you for the lord\'s men'], hills: ['Rockslide blocks the way', 'Outlaws using an old watchtower'],
  mountain: ['Sudden snowstorm', 'Border wardens who do not like your papers'], snow: ['Blizzard; navigation DC 15', 'Winter wolves (2d4)'],
  tundra: ['White-out', 'Wolves on the trail'], desert: ['Sandstorm', 'Salt traders who guard their water with spears'],
  swamp: ['Sinking mud', 'Smugglers waiting for dark'], beach: ['Wreckers watching for ships', 'Smugglers unloading'],
  plains: ['Hailstorm', 'Burned-out farmstead, raiders not long gone'], grass: ['Grass fire on the wind', 'Riders demanding your business'],
};
const SEA = { Violent: ['Pirates close in to board'], Hostile: ['A warship orders you to heave to'], Wary: ['Smugglers who change course to avoid you'],
  Neutral: ['Fog bank', 'Floating wreckage'], Friendly: ['Fishing boats who share their catch'], 'Very friendly': ['A merchantman offers passage'] };

// A lake has no pirates or warships: fishermen, ferrymen, the weather and the odd toll-boat.
const LAKE = { Violent: ['Lake pirates in two fast boats'], Hostile: ['A lord\'s toll-boat demands payment'], Wary: ['Fishermen who pull in their nets and row off'],
  Neutral: ['A sudden squall off the hills', 'Thick mist on the water'], Friendly: ['Fishing boats who share their catch'], 'Very friendly': ['A ferryman offers passage across'] };

export function rollEntry(table, total) {
  const t = Math.max(2, Math.min(12, total));
  return table.find((e) => t >= e.min && t <= e.max);
}

const FEATURES = [
  ['Ruined watchtower', 'Three floors, the top collapsed. Outlaws or shepherds use it in bad weather.'],
  ['Abandoned mine', 'Rails lead into the dark. Flooded past the first gallery.'],
  ['Standing stones', 'Nine stones in a ring. Locals leave offerings and will not graze sheep inside it.'],
  ['Wayside shrine', 'A moss-covered altar with fresh flowers. Someone still tends it.'],
  ['Outlaw camp', 'Tents, a cookfire and a lookout. Around a dozen men, some of them local.'],
  ['Wolf den', 'Bones and fur around a hollow under the roots. The pack hunts the nearby flocks.'],
  ['Old barrow', 'A grassy burial mound with a sealed stone door. Locals avoid it.'],
  ['Hermit\'s cottage', 'A reclusive former soldier who trades herbs for salt.'],
  ['Old battlefield', 'Rusted arms turn up after rain. The plough still finds bones.'],
  ['Collapsed bridge', 'Travellers must ford or find another way across.'],
  ['Abandoned farmstead', 'The family left after two bad harvests. Roof still sound.'],
  ['Hunting lodge', 'A lord\'s lodge, locked up outside the season. A keeper lives nearby.'],
  ['Toll bridge', 'A local family charges 1 cp a head and 1 sp a cart, and is not polite about it.'],
  ['Ferry crossing', 'A rope ferry run by an old couple. Closed when the river is high.'],
  ['Waystation', 'A fortified barn where drovers shelter. Bring your own food.'],
  ['Cairn', 'A pile of stones marking the realm\'s old boundary.'],
  ['Sinkhole', 'A deep pit into caves below. Sheep fall in from time to time.'],
  ['Charcoal burners\' clearing', 'Smoking mounds and rough huts. They see everyone who passes.'],
];

const RUMORS = [
  'Locals swear the standing stones are never in the same place twice.',
  'A shepherd claims something walks the ridge on moonless nights. Most think he drinks.',
  'Old folk say a cunning-woman lived here once, and that her curse still holds.',
  'They say no dog will cross this hex. Nobody can say why.',
  'Travellers report hearing bells where no church stands.',
];

const RESOURCES = {
  forest: ['Timber', 'Game', 'Herbs', 'Mushrooms'], grass: ['Grazing land', 'Horses', 'Grain'],
  plains: ['Grain', 'Cattle', 'Clay'], hills: ['Copper', 'Sheep', 'Stone', 'Silver'],
  mountain: ['Iron', 'Gold', 'Gems', 'Granite'], snow: ['Ice', 'Furs'], tundra: ['Furs', 'Peat'],
  desert: ['Salt', 'Glass sand', 'Spices'], swamp: ['Peat', 'Rare herbs', 'Reeds'], beach: ['Fish', 'Salt', 'Pearls'],
};

const WEATHER = ['Clear skies', 'Overcast', 'Light rain', 'Heavy rain', 'Fog', 'Strong wind', 'Hot and still', 'Cold snap'];

export function exploreHex(world, hx) {
  const rng = makeRng(`${world.seed}:hex${hx.i}`);
  const b = BIOMES[hx.biome];
  if (b.water) {
    const table = BANDS.map((band) => ({ ...band, text: rng.pick((hx.lakeHex ? LAKE : SEA)[band.tone]) }));
    return { water: true, table, mod: 0, modWhy: [], chance: 1 };
  }
  // 12 miles: about 4 hours on a road, 6 across open country, much longer in rough land.
  const travelHours = hx.road ? 4 : Math.round(6 * (b.move || 1) * (hx.river ? 1.1 : 1));
  const feature = rng.chance(0.3) ? rng.pick(FEATURES) : null;
  // Reaction table for this hex.
  const table = BANDS.map((band) => {
    let pool = POOLS[band.tone];
    if ((band.tone === 'Hostile' || band.tone === 'Wary') && BIOME_DANGER[hx.biome]) pool = pool.concat(BIOME_DANGER[hx.biome]);
    return { ...band, text: rng.pick(pool) };
  });
  // Modifier from people and roads nearby.
  let near = Infinity, nearName = null;
  for (const st of world.settlements) {
    const d = hexDistance(st.hex, hx.i);
    const reach = { capital: 3, city: 2, town: 2, fort: 1, village: 1 }[st.tier];
    if (d <= reach && d < near) { near = d; nearName = st.name; }
  }
  const mod = [], add = (n, why) => mod.push([n, why]);
  if (near === 0) add(2, `in ${nearName}'s fields`);
  else if (near < Infinity) add(1, `near ${nearName}`);
  if (hx.road) add(1, 'on a travelled road');
  else if (hx.oldRoad) add(0, 'on an overgrown old road');
  if (near === Infinity && !hx.road) add(-1, 'far from any settlement');
  if (hx.know < 0.4) add(-1, 'wild country');
  if (hx.know < 0.15) add(-1, 'beyond the maps');
  const total = Math.max(-3, Math.min(3, mod.reduce((a, [n]) => a + n, 0)));
  // How often you meet anyone: busier near people.
  const chance = near < Infinity || hx.road ? 2 : 1;
  const rumor = rng.chance(0.06) ? rng.pick(RUMORS) : null;
  const pickR = rng.pick(RESOURCES[hx.biome] || ['None']), resource = hx.saltIn ? 'Salt' : pickR; // a salt lake's shore is all salt
  const local = rng.chance(0.4) ? `${personName(rng)}, a ${rng.pick(['shepherd', 'trapper', 'pilgrim', 'herb-woman', 'deserter', 'woodcutter', 'prospector', 'outlaw'])}` : null;
  const landmark = rng.chance(0.35) ? `${rng.pick(['Old', 'Grey', 'Hollow', 'Black', 'Weeping', 'Broken', 'Giant\'s'])} ${rng.pick(['Oak', 'Rock', 'Tor', 'Pool', 'Ridge', 'Stair', 'Cairn'])} of ${placeName(rng)}` : null;
  return {
    travelHours,
    dangerDC: 8 + Math.round((1 - (hx.road ? 0.5 : 0)) * rng.int(2, 8)),
    feature, table, mod: total, modWhy: mod.filter(([n]) => n).map(([n, w]) => `${n > 0 ? '+' : ''}${n} ${w}`), chance, resource, local, landmark, rumor,
    weather: rng.pick(WEATHER),
    forage: { beach: 12, plains: 13, grass: 12, forest: 10, hills: 13, mountain: 15, snow: 18, tundra: 16, desert: 18, swamp: 12 }[hx.biome],
  };
}
