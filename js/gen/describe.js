// Plain-language reasons for why each place is where it is.
import { HEX } from './hexgrid.js';
import { landGrid } from './habitability.js';
import { groundAt } from './landread.js';
import { BIOMES, landName } from './land.js';
import { TABLES } from './tables.js';

// The reasons are worked out here; the words they are told in are data (data/sites.json):
// what a place drinks from, how its setting is put, what the land round it gives, its
// boats, and the set pieces for a mining camp and a fort.
const S = TABLES.sites;
const say = (text, vars) => text.replace(/\{(\w+)\}/g, (m, k) => vars[k]);

// (Told of the land round where the place stands, within two hex steps as the crow flies:
// what share of it is mountain, forest, hill and marsh, and how much of it is good to
// plough. The counts are told as so many of the nineteen hexes that much land would be.)
export function describeSite(st, world) {
  const G = landGrid(world), g = groundAt(world, st.at, st.tier), hx = { biome: st.biome || g.biome, h: g.h, m: g.m, t: g.t };
  const R = Math.ceil((2.3 * HEX * Math.sqrt(3)) / G.SPOT), i0 = Math.floor(st.at[0] / G.SPOT), j0 = Math.floor(st.at[1] / G.SPOT), seen = {};
  let all = 0, land = 0, good = 0;
  for (let dj = -R; dj <= R; dj++) for (let di = -R; di <= R; di++) {
    const i = i0 + di, j = j0 + dj;
    if (i < 0 || j < 0 || i >= G.w || j >= G.h || di * di + dj * dj > R * R) continue;
    const q = j * G.w + i;
    all++;
    if (!G.kind[q]) continue;
    land++; good += G.fert[q] / 4;
    const b = G.biomes[G.bio[q] - 1];
    seen[b] = (seen[b] || 0) + 1;
  }
  const count = (b) => ((seen[b] || 0) / Math.max(1, all)) * 19;
  const highland = count('mountain') + count('snow');
  // How much of the land round about is good to plough: by measure, not by the land's name.
  const fertile = land ? good / land : 0;
  const rich = fertile >= S.land.richAt, some = fertile >= S.land.someAt;
  const W = S.water, water = st.spring ? W.spring : st.river ? W.river : st.lakeside ? (g.tarn ? W.tarn : W.lake) : st.coastal ? W.coast : st.cistern ? W.cistern : st.tier === 'fort' ? W.fortWell : W.wells;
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

