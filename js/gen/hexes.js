// Stage: sample the fine terrain into 12-mile hexes and classify them.
import { COLS, ROWS, HEX, hexCenter, neighbors } from './hexgrid.js';
import { cellBiome } from './terrain.js';

export function sampleHexes(terrain) {
  const N = COLS * ROWS;
  const { W: TW, H: TH, CS } = terrain;
  const hexes = new Array(N);
  const R = HEX * 0.9;
  for (let i = 0; i < N; i++) {
    const col = i % COLS, row = (i / COLS) | 0;
    const [x, y] = hexCenter(col, row);
    let n = 0, wat = 0, lak = 0, eWat = 0, eLand = 0, rSum = 0, tSum = 0, maxFlow = 0;
    const cx0 = Math.max(0, Math.floor((x - R) / CS)), cx1 = Math.min(TW - 1, Math.floor((x + R) / CS));
    const cy0 = Math.max(0, Math.floor((y - R) / CS)), cy1 = Math.min(TH - 1, Math.floor((y + R) / CS));
    for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
      if (Math.hypot((cx + 0.5) * CS - x, (cy + 0.5) * CS - y) > R) continue;
      const k = cy * TW + cx;
      n++;
      rSum += terrain.rain[k]; tSum += terrain.temp[k];
      if (terrain.water[k]) { wat++; eWat += terrain.elev[k]; if (terrain.lake[k]) lak++; }
      else { eLand += terrain.elev[k]; maxFlow = Math.max(maxFlow, terrain.flow[k]); }
    }
    n = Math.max(1, n);
    const water = wat > n / 2;
    const h = water ? eWat / Math.max(1, wat) : eLand / Math.max(1, n - wat);
    const river = !water && maxFlow > terrain.riverThr * 2 ? Math.max(1, Math.round(Math.sqrt(maxFlow / terrain.riverThr))) : 0;
    hexes[i] = { i, col, row, x, y, h, m: rSum / n, t: tSum / n, water, lakeHex: water && lak > wat / 2, lakeIn: !water && lak >= 3, biome: null, river, realm: -1, province: -1, settlement: -1, road: false };
  }
  for (const hx of hexes) {
    if (hx.water) {
      hx.biome = hx.lakeHex ? 'lake' : hx.h > -0.1 ? 'coast' : hx.h > -0.4 ? 'ocean' : 'deep';
      continue;
    }
    const coastal = neighbors(hx.i).some((n) => n >= 0 && hexes[n].water && hexes[n].biome !== 'lake' && !hexes[n].lakeHex);
    hx.coastal = coastal;
    hx.biome = coastal && hx.h < 0.04 && hx.m < 0.6 && hx.t > 0.3 ? 'beach' : cellBiome(hx.h, hx.m, hx.t);
  }
  return hexes;
}
