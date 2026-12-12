// Close-up detail for the world map. When you zoom in past what the base relief image
// can show, the visible area is redrawn in tiles at screen resolution: the same land,
// sampled smoothly from the terrain, with fine relief, crisp coastlines and biome edges
// added by noise. Pure computation (no DOM), so it runs in a worker or on the page.
import { cellBiome } from '../gen/terrain.js';
import { makeNoise } from '../gen/noise.js';
import { makeRng } from '../gen/rng.js';
import { makeSampler } from '../gen/sample.js';
import { landColor } from './palette.js';
import { makeGround, makeSpline } from '../gen/ground.js';
import { makeTarns } from '../gen/tarns.js';
import { WATER, DEEP, washOf, paperAt, grain } from './ink.js';

export const TILE = 32; // map units per tile side

export const VEG = {
  plains: [176, 188, 128], grass: [150, 180, 110], forest: [96, 136, 84], swamp: [112, 132, 98],
  desert: [222, 202, 150], tundra: [188, 192, 176], hills: [176, 166, 128], mountain: [150, 138, 122],
  snow: [244, 244, 242], beach: [226, 212, 168],
};

// Sea depth smoothed, so ridges drowned below sea level don't show through the water.
export function seaDepthField(T) {
  const { W, H } = T, N = W * H;
  const depth = new Float32Array(N), smooth = new Float32Array(N), tmp = new Float32Array(N);
  for (let k = 0; k < N; k++) depth[k] = T.water[k] && !T.lake[k] ? Math.max(0, -T.elev[k]) : 0;
  smooth.set(depth);
  const BR = Math.max(2, Math.round(8 / T.CS));
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < H; y++) {
      let acc = 0;
      for (let x = -BR; x <= BR; x++) acc += smooth[y * W + Math.max(0, Math.min(W - 1, x))];
      for (let x = 0; x < W; x++) {
        tmp[y * W + x] = acc / (2 * BR + 1);
        acc += smooth[y * W + Math.min(W - 1, x + BR + 1)] - smooth[y * W + Math.max(0, x - BR)];
      }
    }
    for (let x = 0; x < W; x++) {
      let acc = 0;
      for (let y = -BR; y <= BR; y++) acc += tmp[Math.max(0, Math.min(H - 1, y)) * W + x];
      for (let y = 0; y < H; y++) {
        smooth[y * W + x] = acc / (2 * BR + 1);
        acc += tmp[Math.min(H - 1, y + BR + 1) * W + x] - tmp[Math.max(0, y - BR) * W + x];
      }
    }
  }
  return { depth, smooth };
}

// The fine coastline: the terrain's water, wandering a little. Shared by the map tiles,
// the siting of towns and the hex detail, so all of them agree on where water is.
// Returns (u, v) => how wet, over 0.5 meaning water; u, v in map units.
export function makeWater(T, seed) {
  const nz = makeNoise(makeRng(`${seed}:detail`)), nz2 = makeNoise(makeRng(`${seed}:detail2`));
  const water = makeSpline(T, T.water), tarns = makeTarns(T, seed);
  // Tarns (gen/tarns.js) are water too, wherever anyone asks; dry leaves them out, for a
  // map drawn too small to show them.
  return (u, v, S, dry) => {
    const w = (S ? S(T.water) : water(u, v)) + 0.08 + (nz.fbm(u / 3.2 + 40, v / 3.2 + 40, 3) - 0.5) * 0.3 + (nz2.noise(u / 0.9, v / 0.9) - 0.5) * 0.05;
    if (dry || !tarns.near(u, v)) return w;
    // Wetness rises through a tarn's shore as it does through any other, so that the
    // waterline is where the tarn's edge is at whatever grain it is sampled.
    const t = tarns.edge(u, v);
    return t === null ? w : Math.max(w, Math.min(0.95, 0.5 + 0.9 * t));
  };
}

// What the land is at a spot, by the same numbers the close-up tiles colour it from, for
// anything else that has to agree with them (the ink map's symbols). Returns
// (u, v) => { wet, w } on water, or { wet: false, w, e, rain, temp, flats } on land.
export function makeLand(T, seed) {
  const nz2 = makeNoise(makeRng(`${seed}:detail2`));
  const sampler = makeSampler(T), wetness = makeWater(T, seed), ground = makeGround(T, seed);
  const flats = T.salt ? Uint8Array.from(T.salt, (v) => (v === 2 ? 1 : 0)) : null;
  return (u, v) => {
    const S = sampler(u, v), w = wetness(u, v, S);
    if (w > 0.5) return { wet: true, w };
    const e0 = S(T.elev), e = Math.max(0.001, e0 + ground.relief(u, v, e0));
    return { wet: false, w, e, rain: S(T.rain) + (nz2.fbm(u / 4, v / 4, 3) - 0.5) * 0.1, temp: S(T.temp) + (nz2.noise(u / 5 + 9, v / 5) - 0.5) * 0.04, flats: flats ? S(flats) : 0 };
  };
}

export function makeTiler(T, seed) {
  const { W, H, CS } = T;
  const sea = seaDepthField(T);
  const nz = makeNoise(makeRng(`${seed}:detail`)), nz2 = makeNoise(makeRng(`${seed}:detail2`));
  const sampler = makeSampler(T);
  const wetness = makeWater(T, seed);
  const ground = makeGround(T, seed), tarns = makeTarns(T, seed);
  // Salt lakes and the white flats round them, as masks that blend at their edges.
  const brine = T.salt ? Uint8Array.from(T.salt, (v) => (v === 1 ? 1 : 0)) : null, flats = T.salt ? Uint8Array.from(T.salt, (v) => (v === 2 ? 1 : 0)) : null;

  // The same tile for the ink map: the sheet with a thin wash of the land's own colour
  // (the colour map's, without its shading), and the blue wash on water, deeper out to
  // sea, fading in across a pixel at the shore. (The shoreline itself, and everything on
  // the land, is drawn over the tiles as lines and symbols.)
  // The washes change slowly, so they are worked out at every fourth pixel and spread
  // between; the corners are shared with the next tile, so the two meet without a seam.
  const SHALLOWS = washOf(landColor(0.001, 0.5, 0.5).c);
  function inkTile(ix, iy, res) {
    const n = TILE * res, u0 = ix * TILE, v0 = iy * TILE, out = new Uint8ClampedArray(n * n * 4), soft = 2 * res;
    const Q = 4, m = Math.ceil(n / Q) + 1, land = new Float32Array(m * m * 3), deep = new Float32Array(m * m);
    for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) {
      const u = u0 + (i * Q) / res, v = v0 + (j * Q) / res, S = sampler(u, v), k = j * m + i;
      const w = wetness(u, v, S, res < 5);
      let c = SHALLOWS;
      if (w > 0.4) deep[k] = Math.max(0, Math.min(1, S(sea.smooth) * 1.6));
      if (w < 0.9) {
        const e0 = S(T.elev), el = Math.max(0.001, e0 + ground.relief(u, v, e0));
        c = landColor(el, S(T.rain) + (nz2.fbm(u / 4, v / 4, 3) - 0.5) * 0.1, S(T.temp) + (nz2.noise(u / 5 + 9, v / 5) - 0.5) * 0.04).c;
        const fl = flats ? S(flats) : 0;
        if (fl > 0.06) { const a = Math.min(0.88, fl * 1.5); c = [c[0] * (1 - a) + 236 * a, c[1] * (1 - a) + 232 * a, c[2] * (1 - a) + 222 * a]; } // salt flats
        c = washOf(c);
      }
      land[k * 3] = c[0]; land[k * 3 + 1] = c[1]; land[k * 3 + 2] = c[2];
    }
    for (let y = 0; y < n; y++) {
      const fy = (y + 0.5) / Q, j = Math.min(m - 2, Math.floor(fy)), ty = fy - j;
      for (let x = 0; x < n; x++) {
        const u = u0 + (x + 0.5) / res, v = v0 + (y + 0.5) / res, o = (y * n + x) * 4;
        const a = Math.max(0, Math.min(1, (wetness(u, v, null, res < 5) - 0.5) * soft + 0.5)), p = paperAt(u, v), gr = grain(ix * n + x, iy * n + y);
        const fx = (x + 0.5) / Q, i = Math.min(m - 2, Math.floor(fx)), tx = fx - i;
        const k0 = j * m + i, k1 = k0 + 1, k2 = k0 + m, k3 = k2 + 1, w0 = (1 - tx) * (1 - ty), w1 = tx * (1 - ty), w2 = (1 - tx) * ty, w3 = tx * ty;
        const d = a > 0 ? deep[k0] * w0 + deep[k1] * w1 + deep[k2] * w2 + deep[k3] * w3 : 0;
        for (let ch = 0; ch < 3; ch++) {
          const l = a < 1 ? land[k0 * 3 + ch] * w0 + land[k1 * 3 + ch] * w1 + land[k2 * 3 + ch] * w2 + land[k3 * 3 + ch] * w3 : 0;
          out[o + ch] = (l + (WATER[ch] + (DEEP[ch] - WATER[ch]) * d - l) * a) * p + gr;
        }
        out[o + 3] = 255;
      }
    }
    return { n, data: out };
  }

  // Render one tile: ix, iy are tile indices; res is pixels per map unit.
  return function renderTile(ix, iy, res, inked) {
    if (inked) return inkTile(ix, iy, res);
    const n = TILE * res, n2 = n + 2;
    const u0 = ix * TILE, v0 = iy * TILE;
    // First pass on a grid one pixel wider all round, for shading and coast edges.
    const elev = new Float32Array(n2 * n2), wet = new Uint8Array(n2 * n2), info = new Array(n2 * n2);
    for (let y = 0; y < n2; y++) for (let x = 0; x < n2; x++) {
      const u = u0 + (x - 0.5) / res, v = v0 + (y - 0.5) / res;
      const S = sampler(u, v);
      const e = S(T.elev);
      // The coastline wanders a little around the terrain grid's own coast.
      const wf = wetness(u, v, S, res < 5);
      const k = y * n2 + x;
      if (wf > 0.5) {
        wet[k] = 1;
        const lake = S(T.lake) > 0.3 || (res >= 5 && tarns.at(u, v) > 0);
        info[k] = lake ? (brine && S(brine) > 0.4 ? -2 : -1) : S(sea.smooth) * 1.6;
        elev[k] = 0;
      } else {
        // Fine relief (gen/ground.js): the same hills the roads are routed over.
        const el = Math.max(0.001, e + ground.relief(u, v, e));
        elev[k] = el;
        const rain = S(T.rain) + (nz2.fbm(u / 4, v / 4, 3) - 0.5) * 0.1;
        const temp = S(T.temp) + (nz2.noise(u / 5 + 9, v / 5) - 0.5) * 0.04;
        info[k] = [rain, temp, flats ? S(flats) : 0];
      }
    }
    const out = new Uint8ClampedArray(n * n * 4);
    const shadeK = 5.5 * CS * res * 0.5;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const k = (y + 1) * n2 + (x + 1), o = (y * n + x) * 4;
      let c;
      if (wet[k]) {
        if (info[k] === -1) c = [110, 160, 196];
        else if (info[k] === -2) c = [150, 204, 198]; // a salt lake: shallow, milky water
        else {
          const d = Math.min(1, info[k]);
          c = [168 - d * 118, 205 - d * 118, 222 - d * 92];
        }
      } else {
        const sx = elev[k + 1] - elev[k - 1], sy = elev[k + n2] - elev[k - n2];
        const lc = landColor(elev[k], info[k][0], info[k][1], Math.hypot(sx, sy) * res / 2);
        c = lc.c;
        // Salt flats: white, crusted ground round a salt lake.
        if (info[k][2] > 0.06) { const a = Math.min(0.88, info[k][2] * 1.5), g = 232 + (nz2.noise((u0 + x / res) * 2.3, (v0 + y / res) * 2.3) - 0.5) * 14; c = [c[0] * (1 - a) + (g + 4) * a, c[1] * (1 - a) + g * a, c[2] * (1 - a) + (g - 10) * a]; }
        const s = Math.max(0.55, Math.min(1.3, 1 + (-sx - sy) * shadeK));
        let m = s;
        // Woods get a speckle of tree crowns once there is room to see them.
        if (lc.forest > 0.3 && res >= 6) { const t = nz2.noise((u0 + x / res) * 3.1, (v0 + y / res) * 3.1); if (t > 0.62) m *= 1 - 0.18 * lc.forest; else if (t < 0.25) m *= 1 + 0.06 * lc.forest; }
        c = [c[0] * m, c[1] * m, c[2] * m];
      }
      // Coastline: a thin dark line where land meets water.
      if (wet[k] !== wet[k + 1] || wet[k] !== wet[k - 1] || wet[k] !== wet[k + n2] || wet[k] !== wet[k - n2]) {
        c = [c[0] * 0.35 + 52 * 0.65, c[1] * 0.35 + 62 * 0.65, c[2] * 0.35 + 58 * 0.65];
      }
      out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2]; out[o + 3] = 255;
    }
    return { n, data: out };
  };
}
