// Draws districts of the country in detail (land, rivers, roads, lanes, places, fertile ground) as PNGs, for
// looking at what the countryside builder did. Not part of the site.
// Run with: node tests/country-map.mjs seed out [district number ...]   (no number: the busiest few)
import { writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { generateWorld } from '../js/gen/world.js';
import { districtMap, MI } from '../js/places/country.js';
import { districtsOf } from '../js/places/districts.js';
import { makeGround } from '../js/gen/ground.js';
import { hexPlacePop } from '../js/places/size.js';

const [seed, out, ...ids] = process.argv.slice(2);
const world = await generateWorld(seed, () => {}), ground = makeGround(world.terrain, seed), DL = districtsOf(world).list;
let list = ids.map(Number);
if (!list.length) list = DL.filter((h) => (h.ruralPop || 0) > 2500).sort((a, b) => b.ruralPop - a.ruralPop).filter((h, k) => k % 9 === 0).slice(0, 4).map((h) => h.i);
for (const i of list) {
  const t = Date.now(), hm = districtMap(world, i), ms = Date.now() - t, hx = DL[i];
  const S = 60, R = hm.RAD, W = Math.round(2 * R * S);
  const px = Buffer.alloc(W * W * 3);
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    const u = -R + (x + 0.5) / S, v = -R + (y + 0.5) / S, o = (y * W + x) * 3, wx = hx.x + u / MI, wy = hx.y + v / MI;
    if (hm.wetAt(u, v)) { px[o] = 150; px[o + 1] = 190; px[o + 2] = 215; continue; }
    const d = 0.05, sx = (ground.elev(wx + d, wy) - ground.elev(wx - d, wy)) / (2 * d), sy = (ground.elev(wx, wy + d) - ground.elev(wx, wy - d)) / (2 * d);
    const sh = Math.max(0.5, Math.min(1.3, 1 + (-sx - sy) * 14)), f = hm.fertAt(u, v) >= 0.5;
    const base = f ? [214, 200, 120] : [188, 204, 150];
    px[o] = Math.min(255, base[0] * sh); px[o + 1] = Math.min(255, base[1] * sh); px[o + 2] = Math.min(255, base[2] * sh);
  }
  const ppm = `${out}.${i}.ppm`, bg = `${out}.${i}.bg.png`;
  writeFileSync(ppm, Buffer.concat([Buffer.from(`P6\n${W} ${W}\n255\n`), px]));
  execFileSync('convert', [ppm, bg]);
  const X = (u) => ((u + R) * S).toFixed(1), path = (pts) => pts.map(([u, v], k) => `${k ? 'L' : 'M'}${X(u)} ${X(v)}`).join('');
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${W}"><image href="file://${bg}" xlink:href="file://${bg}" width="${W}" height="${W}"/>`;
  // (The district's own ground: a dot at every half mile of it.)
  for (let v = -R; v <= R; v += 0.5) for (let u = -R; u <= R; u += 0.5) if (!hm.owns(u, v)) svg += `<circle cx="${X(u)}" cy="${X(v)}" r="1.2" fill="#0005"/>`;
  for (const r of hm.rivers) svg += `<path d="${path(r.pts)}" fill="none" stroke="#2f6fb0" stroke-width="${Math.max(1.5, r.w * S).toFixed(1)}" stroke-linecap="round"/>`;
  for (const r of hm.roads) svg += `<path d="${path(r.pts)}" fill="none" stroke="${r.kind.includes('imperial') ? '#333' : '#8a3b12'}" stroke-width="${r.kind === 'cart track' ? 2 : 3.2}"/>`;
  for (const t of hm.tracks) svg += `<path d="${path(t)}" fill="none" stroke="#6b3f1c" stroke-width="1.3"/>`;
  for (const f of hm.fords || []) svg += `<circle cx="${X(f.x)}" cy="${X(f.y)}" r="4" fill="${f.kind === 'ford' ? '#ffd24a' : '#ff5ad1'}" stroke="#000"/><text x="${+X(f.x) + 6}" y="${+X(f.y) - 4}" font-size="10" font-family="sans-serif">${f.kind} ${f.w}m</text>`;
  const count = {};
  for (const it of hm.items) {
    count[it.kind] = (count[it.kind] || 0) + 1;
    if (it.kind === 'main') { const s = world.settlements[it.sid]; svg += `<circle cx="${X(it.x)}" cy="${X(it.y)}" r="8" fill="#111"/><text x="${+X(it.x) + 10}" y="${+X(it.y) + 4}" font-size="13" font-weight="700" font-family="sans-serif">${s.name} (${s.kind || s.tier} ${s.pop})</text>`; continue; }
    if (!it.seed) continue;
    const pop = hexPlacePop(it), r = it.kind === 'village' ? 5 : it.kind === 'estate' ? 4.5 : it.kind === 'hamlet' ? 3.2 : 1.8;
    svg += `<circle cx="${X(it.x)}" cy="${X(it.y)}" r="${r}" fill="${it.kind === 'farm' ? (it.rough ? '#888' : '#a33') : it.kind === 'estate' ? '#70c' : '#fff'}" stroke="#000"/>`;
    if (it.kind !== 'farm') svg += `<text x="${+X(it.x) + 6}" y="${+X(it.y) + 4}" font-size="10" font-family="sans-serif">${pop}</text>`;
  }
  svg += `<text x="8" y="16" font-size="13" font-family="sans-serif">district ${i}: ${hx.biome}, ${hx.pattern}, ${hx.ruralPop} country folk, ${hm.fertileSqMi.toFixed(1)} sq mi fertile; ${JSON.stringify(count)}; ${ms} ms</text></svg>`;
  writeFileSync(`${out}.${i}.svg`, svg);
  execFileSync('rsvg-convert', [`${out}.${i}.svg`, '-o', `${out}.${i}.png`]);
  console.log('wrote', `${out}.${i}.png`, JSON.stringify(count), ms, 'ms');
}
