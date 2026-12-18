// Stage: sample the fine terrain into 12-mile hexes and classify them.
import { COLS, ROWS, HEX, hexCenter, hexAt } from './hexgrid.js';
import { makeTarns } from './tarns.js';
import { cellBiome } from './terrain.js';

// landAt(x, y): points of the land that make the hex they fall in a hex of land whatever
// share of it is water (a place stands there, or a road runs through: one can walk in it).
export function sampleHexes(terrain, seed, landAt = []) {
  const walked = new Set(landAt.map(([x, y]) => hexAt(x, y)));
  const N = COLS * ROWS;
  const { W: TW, H: TH, CS } = terrain;
  const hexes = new Array(N);
  const R = HEX * 0.9;
  for (let i = 0; i < N; i++) {
    const col = i % COLS, row = (i / COLS) | 0;
    const [x, y] = hexCenter(col, row);
    let n = 0, wat = 0, lak = 0, brine = 0, flats = 0, eWat = 0, eLand = 0, rSum = 0, tSum = 0, maxFlow = 0;
    const cx0 = Math.max(0, Math.floor((x - R) / CS)), cx1 = Math.min(TW - 1, Math.floor((x + R) / CS));
    const cy0 = Math.max(0, Math.floor((y - R) / CS)), cy1 = Math.min(TH - 1, Math.floor((y + R) / CS));
    for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
      if (Math.hypot((cx + 0.5) * CS - x, (cy + 0.5) * CS - y) > R) continue;
      const k = cy * TW + cx;
      n++;
      rSum += terrain.rain[k]; tSum += terrain.temp[k];
      if (terrain.water[k]) { wat++; eWat += terrain.elev[k]; if (terrain.lake[k]) { lak++; if (terrain.salt && terrain.salt[k] === 1) brine++; } }
      else { eLand += terrain.elev[k]; maxFlow = Math.max(maxFlow, terrain.flow[k]); if (terrain.salt && terrain.salt[k] === 2) flats++; }
    }
    n = Math.max(1, n);
    const water = wat > n / 2 && !(walked.has(i) && wat < n);
    const h = water ? eWat / Math.max(1, wat) : eLand / Math.max(1, n - wat);
    const river = !water && maxFlow > terrain.riverThr * 2 ? Math.max(1, Math.round(Math.sqrt(maxFlow / terrain.riverThr))) : 0;
    hexes[i] = { i, col, row, x, y, h, m: rSum / n, t: tSum / n, water, lakeHex: water && lak > wat / 2, saltHex: water && lak > wat / 2 && brine > lak / 2, lakeIn: !water && lak - brine >= 3, seaIn: !water && wat - lak >= 3, saltIn: !water && (brine >= 3 || flats >= 6), biome: null, river, realm: -1, province: -1, settlement: -1, road: false };
  }
  // Tarns (too small for the terrain grid): how many each hex has, and whether one is
  // big enough to build beside (250 yards or more from middle to shore).
  if (seed != null) for (const t of makeTarns(terrain, seed).list) { const i = hexAt(t.x, t.y); if (i >= 0 && !hexes[i].water) { hexes[i].tarns = (hexes[i].tarns || 0) + 1; if (t.r >= 0.24) hexes[i].tarnBig = true; } }
  // Brooks (the stream a lake lies on, where it is too small to be a river: gen/terrain.js):
  // which hexes one runs through, and whether it is a wash that runs only after rain.
  for (const [x1, y1, x2, y2, , wash] of terrain.brooks || []) {
    const i = hexAt((x1 + x2) / 2, (y1 + y2) / 2);
    if (i >= 0 && !hexes[i].water && !hexes[i].river && hexes[i].brook !== 'brook') hexes[i].brook = wash ? 'wash' : 'brook';
  }
  for (const hx of hexes) {
    if (hx.water) {
      hx.biome = hx.lakeHex ? 'lake' : hx.h > -0.1 ? 'coast' : hx.h > -0.4 ? 'ocean' : 'deep';
      continue;
    }
    // On the coast: the sea's own shore runs through this hex (four square miles of sea
    // or more lie in it), so a place here can stand at the water. A hex that only has a
    // sea hex next door may be miles from the waterline, and is not coastal.
    const coastal = hx.seaIn;
    hx.coastal = coastal;
    hx.biome = coastal && hx.h < 0.04 && hx.m < 0.6 && hx.t > 0.3 ? 'beach' : cellBiome(hx.h, hx.m, hx.t);
  }
  return hexes;
}
