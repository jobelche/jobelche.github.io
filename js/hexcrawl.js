// What a party finds when exploring a single hex.
import { makeRng } from './rng.js';
import { placeName, personName } from './names.js';
import { BIOMES } from './world.js';

const ENCOUNTERS = {
  forest: ['Wolf pack (2d4)', 'Brown bear', 'Bandit ambush (1d6+2)', 'Lost woodcutter', 'Owlbear', 'Dryad watching from the trees', 'Giant spiders (1d4)', 'Elven patrol', 'Goblin hunting party (2d4)', 'Will-o\'-wisp lights at dusk'],
  grass: ['Merchant caravan', 'Wild horses', 'Bandit riders (1d6)', 'Pilgrims on the road', 'Gnoll raiders (1d6)', 'Hippogriff overhead', 'Shepherd and flock', 'Ankheg burrowing', 'Wandering knight', 'Herd of elk'],
  plains: ['Farmers heading to market', 'Patrol of the local lord', 'Orc warband (2d4)', 'Tax collector and guards', 'Hobgoblin scouts', 'Swarm of locusts', 'Travelling minstrel', 'Lone ogre', 'Herd of aurochs', 'Escaped prisoner'],
  hills: ['Hill giant', 'Dwarven prospectors', 'Goblin warren entrance', 'Rockslide', 'Griffon nest', 'Hermit in a cave', 'Kobold trap line', 'Ogre twins', 'Stone circle at the summit', 'Bandits in a watchtower'],
  mountain: ['Rockslide', 'Wyvern', 'Mountain goats on a ledge', 'Stone giant', 'Dwarven border guard', 'Harpies (1d4)', 'Avalanche risk', 'Frost-bitten climber', 'Manticore', 'Cave troll'],
  snow: ['Blizzard', 'Yeti', 'Frost giant scout', 'White dragon wyrmling', 'Ice mephits', 'Frozen corpse with a map', 'Winter wolves (1d4)', 'Avalanche'],
  tundra: ['Reindeer herd', 'Winter wolves', 'Nomad camp', 'Blizzard', 'Polar bear', 'Frozen shipwreck in the ice', 'Ice troll', 'Lost explorer'],
  desert: ['Sandstorm', 'Giant scorpion', 'Nomad caravan', 'Mirage oasis', 'Blue dragon wyrmling', 'Mummy in a half-buried tomb', 'Dust devils', 'Gnoll slavers', 'Lamia', 'Bleached giant skeleton'],
  swamp: ['Lizardfolk hunters (1d6)', 'Crocodile', 'Hag\'s hut on stilts', 'Will-o\'-wisp', 'Bullywugs (2d4)', 'Sinking mud', 'Black dragon wyrmling', 'Swarm of insects', 'Shambling mound', 'Smugglers\' punt'],
  beach: ['Shipwreck survivors', 'Smugglers unloading', 'Giant crabs (1d4)', 'Merfolk on the rocks', 'Pirate landing party', 'Sea hag', 'Washed-up chest', 'Sahuagin raiders'],
};

const FEATURES = [
  ['Ruined watchtower', 'Three floors, the top collapsed. Something nests in the rafters.'],
  ['Abandoned mine', 'Rails lead into the dark. A sign warns: "Closed by order of the guild."'],
  ['Standing stones', 'Nine stones in a ring. They hum faintly under a full moon.'],
  ['Hidden shrine', 'A moss-covered altar with fresh offerings — someone still worships here.'],
  ['Bandit camp', 'Tents, a cookfire and a lookout. Around a dozen bandits.'],
  ['Monster lair', 'Bones and claw marks litter the entrance. The beast hunts at night.'],
  ['Ancient barrow', 'A grassy burial mound with a sealed stone door.'],
  ['Hermit\'s cottage', 'A reclusive sage who trades knowledge for rare herbs.'],
  ['Battlefield', 'Rusted arms and armor from a war a century ago. Restless spirits linger.'],
  ['Druid grove', 'A circle of ancient trees. The druids are wary of outsiders.'],
  ['Collapsed bridge', 'Travellers must ford or find another way across.'],
  ['Wizard\'s tower', 'A slender tower with no door. Lights flicker in the top window.'],
  ['Goblin warren', 'A network of tunnels in a hillside. Smoke rises from hidden vents.'],
  ['Crashed sky-ship', 'A wrecked flying vessel, half-buried. Its cargo hold is still sealed.'],
  ['Healing spring', 'Drinking here cures minor wounds once per day.'],
  ['Haunted farmstead', 'An empty farmhouse with the table still set for dinner.'],
  ['Dragon bones', 'A huge skeleton picked clean. Scavengers prize the scales.'],
  ['Trading post', 'A fortified waystation selling basic supplies at a markup.'],
  ['Sinkhole', 'A deep pit opens into an underground river and caves below.'],
  ['Fey crossing', 'Time moves strangely here; an hour may last a day.'],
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
    return { water: true, encounters: ['Merchant ship', 'Pirate sloop', 'Sea serpent sighting', 'Storm', 'Floating wreckage', 'Pod of whales'].slice(0, 4) };
  }
  const travelHours = (b.move || 1) * (hx.road ? 3 : 6) / (hx.road ? 1 : 1);
  const feature = rng.chance(0.55) ? rng.pick(FEATURES) : null;
  const pool = ENCOUNTERS[hx.biome] || ENCOUNTERS.plains;
  const encounters = rng.shuffle(pool.slice()).slice(0, 6);
  const resource = rng.pick(RESOURCES[hx.biome] || ['None']);
  const local = rng.chance(0.4) ? `${personName(rng)}, a ${rng.pick(['shepherd', 'trapper', 'pilgrim', 'hedge witch', 'deserter', 'woodcutter', 'prospector', 'outlaw'])}` : null;
  const landmark = rng.chance(0.35) ? `${rng.pick(['Old', 'Grey', 'Hollow', 'Black', 'Weeping', 'Broken', 'Giant\'s'])} ${rng.pick(['Oak', 'Rock', 'Tor', 'Pool', 'Ridge', 'Stair', 'Cairn'])} of ${placeName(rng)}` : null;
  return {
    travelHours,
    dangerDC: 8 + Math.round((1 - (hx.road ? 0.5 : 0)) * rng.int(2, 8)),
    feature, encounters, resource, local, landmark,
    weather: rng.pick(WEATHER),
    forage: { beach: 12, plains: 13, grass: 12, forest: 10, hills: 13, mountain: 15, snow: 18, tundra: 16, desert: 18, swamp: 12 }[hx.biome],
  };
}
