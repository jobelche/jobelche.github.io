// Plain-language reasons for why each place is where it is.
import { within } from './hexgrid.js';
import { BIOMES } from './land.js';

export function describeSite(st, hexes) {
  const hx = hexes[st.hex];
  const around = [...within(st.hex, 2)].map(([i]) => hexes[i]);
  const count = (b) => around.filter((h) => h.biome === b).length;
  const highland = count('mountain') + count('snow');
  const water = st.spring ? 'a spring' : st.river ? 'a river' : st.lakeside ? (hexes[st.hex].tarnBig && !hexes[st.hex].lakeIn ? 'a tarn' : 'the lake') : st.coastal ? 'the coast' : st.cistern ? 'cisterns that catch the rain' : st.tier === 'fort' ? 'a deep well' : 'wells';
  let setting;
  if (highland >= 4 && st.river) setting = `On a river in a mountain valley`;
  else if (highland >= 4) setting = `High in the mountains, beside ${water}`;
  else if (hx.biome === 'desert') setting = `Built around ${water} in the desert`;
  else if (st.coastal && st.river) setting = 'Where a river meets the sea';
  else if (st.coastal) setting = hx.biome === 'beach' ? 'On the coast, behind the beach' : `On the coast, in ${BIOMES[hx.biome].name.toLowerCase()}`;
  else if (st.river && (count('plains') + count('grass')) >= 8) setting = 'On a river in open farmland';
  else if (hx.biome === 'forest') setting = `In a forest clearing beside ${water}`;
  else if (hx.biome === 'hills') setting = `In the hills beside ${water}`;
  else if (hx.biome === 'swamp') setting = `On dry ground in the marshes, by ${water}`;
  else setting = `In the ${BIOMES[hx.biome].name.toLowerCase()} beside ${water}`;
  const parts = [];
  const farm = count('plains') + count('grass');
  if (farm >= 8) parts.push('rich farmland all around');
  else if (farm >= 3) parts.push('some farmland nearby');
  else parts.push('little good farmland');
  if (count('forest') >= 4) parts.push('timber and game from the woods');
  if (count('hills') + highland >= 3) parts.push('ore and stone in the hills');
  if (st.coastal) parts.push('fish from the sea');
  if (count('swamp') >= 3) parts.push('peat and eels from the marsh');
  // Its boats, where it has water for them (s.harbour, from sitegeo.js).
  const town = st.tier !== 'village' && st.tier !== 'fort';
  if (st.harbour === 'sea') parts.push(town ? 'a harbour for ships' : 'boats on the beach');
  else if (st.harbour === 'lake') parts.push(town ? 'a quay on the lake' : 'boats on the lake');
  else if (st.harbour === 'river' && st.tier !== 'fort' && st.kind !== 'mining camp') parts.push(town ? 'a wharf for the river barges' : 'boats on the river');
  if (st.kind === 'mining camp') {
    return `A mining camp ${highland >= 3 ? 'high in the mountains' : 'in the hills'}, drinking from ${water}. Rough huts, a minehead and spoil heaps. Food comes up by mule from the town below; ore goes down.`;
  }
  if (st.tier === 'fort') {
    const why = { spring: 'It holds the only spring for days in any direction; whoever holds it controls the desert crossing.',
      pass: 'It guards a pass through the mountains.', border: 'It watches the border with a rival realm.',
      wilds: 'It holds the edge of the province against the unclaimed wilds beyond.',
      crossing: 'A guard post where the road crosses into another realm: papers are checked and tolls taken.',
      ford: 'A guard post at the river crossing on the border: papers are checked and tolls taken.' }[st.fortWhy];
    return `${setting}. ${why} ${st.kind === 'guard post' ? 'A handful of soldiers are supplied' : 'The garrison is fed'} by carts from its market town.`;
  }
  if (st.cistern && !st.river && !st.coastal && !st.spring && !st.lakeside) parts.push('no river or spring, so every roof drains into cisterns');
  const size = st.cap >= 26 ? 'The land here can feed a great many people.' : st.cap >= 18 ? 'The land feeds a good-sized town.' : st.cap >= 10 ? 'The land supports a modest town, no more.' : 'The land is poor; folk here get by.';
  return `${setting}: ${parts.join(', ')}.${st.tier === 'village' ? '' : ` ${size}`}`;
}

