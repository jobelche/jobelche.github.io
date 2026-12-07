// What a party finds when exploring a single hex.
import { makeRng } from './rng.js';
import { placeName, personName } from './names.js';
import { BIOMES } from './land.js';

// Low magic: almost everything out here is people, animals and weather.
const COMMON = ['Nothing but empty road', 'Nothing but empty road', 'Rain sets in; travel is slowed', 'Shepherd or farmer, wary of strangers',
  'Outlaws (1d6), will try a toll before a fight', 'Deserters (1d4), hungry and desperate', 'A dead traveller, robbed, a day old'];
const ENCOUNTERS = {
  forest: ['Wolf pack (2d4), shadowing you', 'Wild boar', 'Charcoal burners (they want news)', 'Poachers who mistake you for the lord\'s men', 'Brown bear with cubs', 'Woodcutters felling timber', 'Fallen tree across the track'],
  grass: ['Herd of wild horses', 'Drovers moving cattle to market', 'Riders of the local lord demanding your business', 'Grass fire on the wind', 'Pilgrims walking to a shrine', 'A lame horse left by the road'],
  plains: ['Farmers who will trade bread for news', 'Tithe collector and two guards', 'Village militia watching for raiders', 'Burned-out farmstead', 'Hailstorm', 'Wandering tinker'],
  hills: ['Goatherd who knows the passes', 'Rockslide blocks the way', 'Miners heading home', 'Outlaws using an old watchtower', 'Mist rolls in; risk of getting lost', 'Hermit who wants to be left alone'],
  mountain: ['Rockslide', 'Sudden snowstorm', 'Mountain goats on a ledge', 'Border wardens checking papers', 'A frozen pass; turn back or risk it', 'Smugglers\' cache'],
  snow: ['Blizzard', 'White-out; navigation DC 15', 'Frostbite risk without furs', 'Wolf pack (2d4)', 'Avalanche', 'Trappers\' hut, empty'],
  tundra: ['Reindeer herders', 'Blizzard', 'Wolves', 'Frozen bog', 'Trapper with furs to trade', 'Abandoned sled'],
  desert: ['Sandstorm', 'Dry well', 'Salt traders with guards', 'Scorpions in the night camp', 'Bleached bones of a lost caravan', 'Mirage leads you off course'],
  swamp: ['Leeches and fever risk', 'Eel-catchers in a punt', 'Sinking mud', 'Smugglers waiting for dark', 'Lost child from a nearby village', 'Swarms of biting flies'],
  beach: ['Wreckers watching for ships', 'Fishermen hauling nets', 'Smugglers unloading', 'Storm surge', 'Salt boilers at work', 'Washed-up cargo, already being looted'],
};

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
    return { water: true, encounters: ['Fishing boats', 'Pirate sloop', 'Storm', 'Floating wreckage', 'Fog bank', 'Pod of whales'] };
  }
  // 12 miles: about 4 hours on a road, 6 across open country, much longer in rough land.
  const travelHours = hx.road ? 4 : Math.round(6 * (b.move || 1) * (hx.river ? 1.1 : 1));
  const feature = rng.chance(0.3) ? rng.pick(FEATURES) : null;
  const pool = (ENCOUNTERS[hx.biome] || ENCOUNTERS.plains).concat(COMMON);
  const encounters = rng.shuffle(pool.slice()).slice(0, 6);
  const rumor = rng.chance(0.06) ? rng.pick(RUMORS) : null;
  const resource = rng.pick(RESOURCES[hx.biome] || ['None']);
  const local = rng.chance(0.4) ? `${personName(rng)}, a ${rng.pick(['shepherd', 'trapper', 'pilgrim', 'herb-woman', 'deserter', 'woodcutter', 'prospector', 'outlaw'])}` : null;
  const landmark = rng.chance(0.35) ? `${rng.pick(['Old', 'Grey', 'Hollow', 'Black', 'Weeping', 'Broken', 'Giant\'s'])} ${rng.pick(['Oak', 'Rock', 'Tor', 'Pool', 'Ridge', 'Stair', 'Cairn'])} of ${placeName(rng)}` : null;
  return {
    travelHours,
    dangerDC: 8 + Math.round((1 - (hx.road ? 0.5 : 0)) * rng.int(2, 8)),
    feature, encounters, resource, local, landmark, rumor,
    weather: rng.pick(WEATHER),
    forage: { beach: 12, plains: 13, grass: 12, forest: 10, hills: 13, mountain: 15, snow: 18, tundra: 16, desert: 18, swamp: 12 }[hx.biome],
  };
}
