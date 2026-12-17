// Plain-language reasons for why each place is where it is.
import { within } from './hexgrid.js';
import { BIOMES, landName } from './land.js';
import { TABLES } from './tables.js';

// The reasons are worked out here; the words they are told in are data (data/sites.json):
// what a place drinks from, how its setting is put, what the land round it gives, its
// boats, and the set pieces for a mining camp and a fort.
const S = TABLES.sites;
const say = (text, vars) => text.replace(/\{(\w+)\}/g, (m, k) => vars[k]);

export function describeSite(st, hexes) {
  const hx = hexes[st.hex];
  const around = [...within(st.hex, 2)].map(([i]) => hexes[i]);
  const count = (b) => around.filter((h) => h.biome === b).length;
  const highland = count('mountain') + count('snow');
  // How much of the land round about is good to plough: by measure, not by the land's name.
  const dry = around.filter((h) => !h.water), fertile = dry.length ? dry.reduce((a, h) => a + (h.fertile || 0), 0) / dry.length : 0;
  const rich = fertile >= S.land.richAt, some = fertile >= S.land.someAt;
  const W = S.water, water = st.spring ? W.spring : st.river ? W.river : st.lakeside ? (hexes[st.hex].tarnBig && !hexes[st.hex].lakeIn ? W.tarn : W.lake) : st.coastal ? W.coast : st.cistern ? W.cistern : st.tier === 'fort' ? W.fortWell : W.wells;
  const vars = { water, land: landName(hx).toLowerCase() }, A = S.setting;
  let setting;
  if (highland >= 4 && st.river) setting = A.mountainValley;
  else if (highland >= 4) setting = say(A.mountains, vars);
  else if ((st.biome || hx.biome) === 'desert') setting = say(A.desert, vars);
  else if (st.coastal && st.river) setting = A.riverMouth;
  else if (st.coastal) setting = (st.biome || hx.biome) === 'beach' ? A.beach : say(A.coast, vars);
  else if (st.river && rich) setting = A.farmRiver;
  else if ((st.biome || hx.biome) === 'forest') setting = say(A.forest, vars);
  else if ((st.biome || hx.biome) === 'hills') setting = say(A.hills, vars);
  else if ((st.biome || hx.biome) === 'swamp') setting = say(A.swamp, vars);
  else setting = say(A.other, vars);
  const parts = [], L = S.land;
  if (rich) parts.push(L.farmRich);
  else if (some) parts.push(L.farmSome);
  else parts.push(L.farmPoor);
  if (count('forest') >= 4) parts.push(L.woods);
  if (count('hills') + highland >= 3) parts.push(L.hills);
  if (st.coastal) parts.push(L.sea);
  if (count('swamp') >= 3) parts.push(L.marsh);
  // Its boats, where it has water for them (s.harbour, from sitegeo.js).
  const town = st.tier !== 'village' && st.tier !== 'fort';
  const size = town ? 'town' : 'village';
  if (st.harbour === 'sea') parts.push(S.boats.sea[size]);
  else if (st.harbour === 'lake') parts.push(S.boats.lake[size]);
  else if (st.harbour === 'river' && st.tier !== 'fort' && st.kind !== 'mining camp') parts.push(S.boats.river[size]);
  if (st.kind === 'mining camp') {
    return say(S.mine.text, { water, where: highland >= 3 ? S.mine.high : S.mine.low });
  }
  if (st.tier === 'fort') {
    return `${setting}. ${S.fort.why[st.fortWhy]} ${st.kind === 'guard post' ? S.fort.fed.post : S.fort.fed.garrison} ${S.fort.by}`;
  }
  if (st.cistern && !st.river && !st.coastal && !st.spring && !st.lakeside) parts.push(L.cisterns);
  const feeds = st.cap >= 26 ? S.size.great : st.cap >= 18 ? S.size.good : st.cap >= 10 ? S.size.modest : S.size.poor;
  return `${setting}: ${parts.join(', ')}.${st.tier === 'village' ? '' : ` ${feeds}`}`;
}

