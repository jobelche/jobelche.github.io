// Draws part of a world's roads, rivers and crossings as an SVG over shaded relief, for
// looking at what the road builder did. Not part of the site.
// Run with: node tests/roads-map.mjs seed out.svg x0 y0 x1 y1 [pixels per unit]
import { writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { generateWorld } from '../js/gen/world.js';
import { riverLines } from '../js/gen/riverlines.js';
import { makeGround } from '../js/gen/ground.js';
import { makeWater } from '../js/render/detailtile.js';

const [seed, out, ...rest] = process.argv.slice(2);
const world = generateWorld(seed);
const T = world.terrain, ground = makeGround(T, seed), wet = makeWater(T, seed), lines = riverLines(T, seed);
const views = [];
for (let k = 0; k + 3 < rest.length; k += 5) views.push(rest.slice(k, k + 5).map(Number));
views.forEach(([x0, y0, x1, y1, S = 8], vi) => {
  const W = Math.round((x1 - x0) * S), H = Math.round((y1 - y0) * S);
  // Shaded relief as a PGM, turned into a PNG the SVG can show.
  const px = Buffer.alloc(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = x0 + (x + 0.5) / S, v = y0 + (y + 0.5) / S, o = (y * W + x) * 3;
    if (wet(u, v) > 0.5) { px[o] = 150; px[o + 1] = 190; px[o + 2] = 215; continue; }
    const e = ground.elev(u, v), d = 0.5 / S, sx = (ground.elev(u + d, v) - ground.elev(u - d, v)) / (2 * d), sy = (ground.elev(u, v + d) - ground.elev(u, v - d)) / (2 * d);
    const sh = Math.max(0.45, Math.min(1.35, 1 + (-sx - sy) * 14));
    const flat = T.salt && T.salt[Math.min(T.H - 1, Math.floor(v / T.CS)) * T.W + Math.min(T.W - 1, Math.floor(u / T.CS))] === 2;
    const base = flat ? [240, 236, 226] : e > 0.62 ? [170, 160, 150] : e > 0.38 ? [196, 186, 150] : [190, 205, 150];
    px[o] = Math.min(255, base[0] * sh); px[o + 1] = Math.min(255, base[1] * sh); px[o + 2] = Math.min(255, base[2] * sh);
  }
  const ppm = `${out}.${vi}.ppm`, png = `${out}.${vi}.bg.png`;
  writeFileSync(ppm, Buffer.concat([Buffer.from(`P6\n${W} ${H}\n255\n`), px]));
  execFileSync('convert', [ppm, png]);
  const X = (x) => ((x - x0) * S).toFixed(1), Y = (y) => ((y - y0) * S).toFixed(1);
  const inView = (pts) => pts.some(([x, y]) => x > x0 - 2 && x < x1 + 2 && y > y0 - 2 && y < y1 + 2);
  const path = (pts) => pts.map(([x, y], k) => `${k ? 'L' : 'M'}${X(x)} ${Y(y)}`).join('');
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}"><image href="file://${png}" xlink:href="file://${png}" width="${W}" height="${H}"/>`;
  for (const r of lines) if (inView(r.pts)) svg += `<path d="${path(r.pts)}" fill="none" stroke="#2f6fb0" stroke-width="${Math.max(1, (r.w / 929) * S).toFixed(1)}" stroke-linecap="round"/>`;
  const style = (r) => (r.ancient ? (r.kept ? ['#333', 2.6, ''] : ['#555', 1.6, '2 4']) : r.long ? ['#8a3b12', 2.4, ''] : ['#7a4a22', 1.2, '']);
  for (const r of world.roads) { if (!r.pts || !inView(r.pts)) continue; const [c, w, d] = style(r); svg += `<path d="${path(r.pts)}" fill="none" stroke="${c}" stroke-width="${w}" stroke-dasharray="${d}" stroke-linejoin="round"/>`; }
  for (const c of world.crossings || []) {
    if (c.x < x0 || c.x > x1 || c.y < y0 || c.y > y1) continue;
    const col = { bridge: '#fff', ford: '#ffd24a', ferry: '#ff5ad1', ruin: '#999' }[c.kind];
    svg += `<circle cx="${X(c.x)}" cy="${Y(c.y)}" r="4.5" fill="${col}" stroke="#000"/><text x="${+X(c.x) + 6}" y="${+Y(c.y) - 5}" font-size="10" font-family="sans-serif" fill="#000">${c.kind} ${c.w}m ${c.traffic}/d</text>`;
  }
  for (const s of world.settlements) {
    if (s.x < x0 || s.x > x1 || s.y < y0 || s.y > y1) continue;
    const big = s.tier !== 'village' && s.tier !== 'fort';
    svg += `<circle cx="${X(s.x)}" cy="${Y(s.y)}" r="${big ? 5 : 3}" fill="${s.tier === 'fort' ? '#b00' : big ? '#111' : '#fff'}" stroke="#000"/><text x="${+X(s.x) + 6}" y="${+Y(s.y) + 11}" font-size="${big ? 12 : 10}" font-family="sans-serif" font-weight="${big ? 700 : 400}">${s.name} (${s.kind || s.tier} ${s.pop})</text>`;
  }
  svg += '</svg>';
  writeFileSync(`${out}.${vi}.svg`, svg);
  execFileSync('rsvg-convert', [`${out}.${vi}.svg`, '-o', `${out}.${vi}.png`]);
  console.log('wrote', `${out}.${vi}.png`, W, H);
});
