// The hexes, laid over the finished land.
//
// Everything in the world is made on the land itself: its places are points, its roads
// are lines, its realms, its peoples, what is known of it and who lives on it are rasters
// of the land. Only when all of that is done is the hex grid laid over it, here, and each
// hex told what lies under it: a reading, and nothing more. No stage before this one has
// a hex to ask (the world has none until now), and tests/overlay.mjs proves that moving
// the grid changes nothing but these readings.
//
// The hexes are for finding one's way about the map and for travelling it: the hex
// crawl, the route tool and the sojourner go hex by hex.
import { sampleHexes } from './hexes.js';
import { hexAt } from './hexgrid.js';
import { measureFertility } from './fertility.js';
import { assessLand, landGrid } from './habitability.js';
import { cellAt, readInto, makeGround } from './domains.js';
import { peoplesAt } from './landread.js';
import { seatPlaces } from './settlements.js';
import { hexesOf } from './landways.js';

export function overlayHexes(W) {
  const S = W.settlements, D = W.domains;
  // (A hex is land if most of it is, or if a place stands in it or a road runs through it:
  // one can walk there. So the map's roads can be travelled hex by hex.)
  const walked = [...S.map((s) => [s.x ?? s.at[0], s.y ?? s.at[1]]), ...(W.ruins || []).map((r) => [r.x, r.y]), ...(W.roads || []).flatMap((r) => r.pts || r.way || [])];
  const hexes = W.hexes = sampleHexes(W.terrain, W.seed, walked);
  const G = W.ground || (W.ground = makeGround(W.terrain));
  // The land itself: good ground, water, food.
  measureFertility(W);
  assessLand(W);
  // Whose it is, and how well it is known.
  for (const k of ['realm', 'province', 'sphere', 'sphereProvince']) if (D && D[k]) readInto(G, hexes, D[k], k);
  for (const hx of hexes) {
    hx.know = D && D.know ? D.know[cellAt(G, hx.x, hx.y)] / 255 : 0;
    if (hx.water) continue;
    // Its people: those of the province (or realm) its ground was first of, and the blend there.
    hx.culture = hx.sphereProvince >= 0 ? W.provinces[hx.sphereProvince].culture : hx.sphere >= 0 ? W.realms[hx.sphere].culture : null;
    const here = peoplesAt(W, hx.x, hx.y);
    hx.cultureMix = here.mix; hx.oldLayer = here.old;
  }
  // Who lives on it: the country people of its ground, their custom and their market.
  readCountry(W);
  // The places that stand in it (each where it stands), and its chief one.
  for (const s of S) s.hex = hexAt(s.x ?? s.at[0], s.y ?? s.at[1]);
  for (const s of S) if (s.hex < 0 || hexes[s.hex].water) s.hex = nearestLand(hexes, s.x ?? s.at[0], s.y ?? s.at[1]);
  seatPlaces(hexes, S);
  // Ruins, old empires and battlefields.
  for (const r of W.ruins || []) { r.hex = hexAt(r.x, r.y); if (r.hex < 0 || hexes[r.hex].water) r.hex = nearestLand(hexes, r.x, r.y); const hx = hexes[r.hex]; if (hx.ruin == null) { hx.ruin = r.id; hx.ruinAt = [r.x, r.y]; } }
  for (const e of W.empires || []) { e.center = nearestLand(hexes, e.at[0], e.at[1]); for (const c of e.cities) c.hex = c.living != null ? S[c.living].hex : c.ruin != null ? W.ruins[c.ruin].hex : nearestLand(hexes, c.at[0], c.at[1]); }
  for (const b of W.battles || []) { const i = nearestLand(hexes, b.at[0], b.at[1]); if (i >= 0 && hexes[i].battle == null) hexes[i].battle = { war: b.war, a: b.a, b: b.b, year: b.year, place: b.place }; }
  // The roads through it (each road's own line), and the ways by water over it.
  for (const r of W.roads || []) {
    const line = r.pts || r.way;
    if (!line || line.length < 2) continue;
    r.path = hexesOf(line).filter((i) => i >= 0);
    delete r.path.way;
    const old = r.ancient && !r.kept;
    for (const i of r.path) { if (old) hexes[i].oldRoad = true; else hexes[i].road = true; hexes[i].way = true; }
  }
  for (const r of W.seaRoutes || []) {
    r.path = hexesOf(r.pts).filter((i) => i >= 0);
    delete r.path.way;
    for (const i of r.path) if (hexes[i].water) (hexes[i].lane = hexes[i].lane || []).push(r.id);
  }
  W.coreHex = W.coreAt ? nearestLand(hexes, W.coreAt[0], W.coreAt[1]) : -1;
  return hexes;
}
// The hex of land at a point, or the nearest one to it.
function nearestLand(hexes, x, y) {
  const i = hexAt(x, y);
  if (i >= 0 && !hexes[i].water) return i;
  let best = i, bd = Infinity;
  for (const hx of hexes) { if (hx.water) continue; const d = (hx.x - x) ** 2 + (hx.y - y) ** 2; if (d < bd) { bd = d; best = hx.i; } }
  return best;
}
// What each hex reads of the country people (gen/population.js makes the raster): its
// people are those of the spots in it (each spot's ground by quarters, to the hex each
// quarter lies in), its custom and its market those of most of its ground.
export function readCountry(W) {
  const hexes = W.hexes, K = W.domains && W.domains.country;
  if (!K || !K.people) return;
  const n = K.W * K.H, sum = new Float64Array(hexes.length), served = hexes.map(() => null), custom = hexes.map(() => null);
  for (let q = 0; q < n; q++) {
    if (!K.custom[q]) continue;
    const i = q % K.W, j = (q / K.W) | 0;
    for (const [ox, oy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const h = hexAt((i + 0.5 + ox / 4) * K.CS, (j + 0.5 + oy / 4) * K.CS);
      if (h < 0 || hexes[h].water) continue;
      sum[h] += K.people[q] / 4;
      const v = served[h] || (served[h] = new Map()); v.set(K.served[q], (v.get(K.served[q]) || 0) + 1);
      const c = custom[h] || (custom[h] = new Map()); c.set(K.custom[q], (c.get(K.custom[q]) || 0) + 1);
    }
  }
  const top = (m, none) => { let best = none, most = 0; for (const [k, c] of m || []) if (c > most || (c === most && k < best)) { most = c; best = k; } return best; };
  for (const hx of hexes) {
    if (hx.water) { hx.ruralPop = 0; hx.servedBy = -1; continue; }
    hx.ruralPop = Math.round(sum[hx.i]);
    hx.servedBy = top(served[hx.i], -1);
    const c = top(custom[hx.i], 0);
    hx.pattern = c ? K.keys[c - 1] : 'nucleated';
  }
}
