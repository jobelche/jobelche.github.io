// Land classes and what the land produces.
export const BIOMES = {
  deep: { name: 'Deep Ocean', color: '#2a4d74', water: true },
  ocean: { name: 'Ocean', color: '#3a6a98', water: true },
  coast: { name: 'Shallows', color: '#5b8fbd', water: true },
  lake: { name: 'Lake', color: '#4f86b8', water: true },
  beach: { name: 'Beach', color: '#e0d29b', move: 1 },
  plains: { name: 'Plains', color: '#b5c97a', move: 1 },
  grass: { name: 'Grassland', color: '#94bb64', move: 1 },
  forest: { name: 'Forest', color: '#5a8f4a', move: 2 },
  swamp: { name: 'Swamp', color: '#6f8460', move: 3 },
  desert: { name: 'Desert', color: '#e3c584', move: 2 },
  hills: { name: 'Hills', color: '#b6a772', move: 2 },
  mountain: { name: 'Mountains', color: '#9a8f82', move: 3 },
  snow: { name: 'Snowy Peaks', color: '#eef1f4', move: 4 },
  tundra: { name: 'Tundra', color: '#c4ccbd', move: 2 },
};

export const PRODUCE = {
  grain: { cat: 'farming', label: 'Grain' }, cattle: { cat: 'farming', label: 'Cattle & dairy' }, sheep: { cat: 'farming', label: 'Sheep & wool' },
  apples: { cat: 'farming', label: 'Apples & cider' }, honey: { cat: 'farming', label: 'Honey & wax' }, goats: { cat: 'farming', label: 'Goats' },
  pigs: { cat: 'farming', label: 'Pigs' }, timber: { cat: 'forestry', label: 'Timber' }, charcoal: { cat: 'forestry', label: 'Charcoal' },
  game: { cat: 'forestry', label: 'Game & hides' }, furs: { cat: 'forestry', label: 'Furs' }, fish: { cat: 'fishing', label: 'Fish' },
  salt: { cat: 'fishing', label: 'Salt' }, eels: { cat: 'fishing', label: 'Eels & reeds' }, iron: { cat: 'mining', label: 'Iron ore' },
  copper: { cat: 'mining', label: 'Copper' }, stone: { cat: 'mining', label: 'Quarried stone' }, peat: { cat: 'mining', label: 'Peat' },
};
export const PRODUCE_BY_BIOME = {
  plains: ['grain', 'grain', 'cattle', 'pigs', 'apples'], grass: ['cattle', 'sheep', 'grain', 'honey'],
  forest: ['timber', 'charcoal', 'game', 'pigs', 'honey'], hills: ['sheep', 'iron', 'copper', 'stone', 'goats'],
  swamp: ['eels', 'peat'], desert: ['salt', 'goats'], tundra: ['furs', 'peat', 'game'], beach: ['fish', 'salt'],
};
export function produceFor(hx, rng) {
  const pool = (PRODUCE_BY_BIOME[hx.biome] || ['grain']).slice();
  if (hx.coastal) pool.push('fish', 'fish');
  if (hx.river) pool.push('grain', 'eels');
  const a = rng.pick(pool);
  let b = rng.pick(pool);
  for (let k = 0; k < 4 && b === a; k++) b = rng.pick(pool);
  return a === b ? [a] : [a, b];
}


export const TIER_LABEL = { capital: 'Capital', city: 'City', town: 'Town', village: 'Village', fort: 'Fort' };
export const placeKind = (s) => (s.kind ? s.kind.charAt(0).toUpperCase() + s.kind.slice(1) : TIER_LABEL[s.tier]);
