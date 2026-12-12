// Map tools: travel times, routes, trust and notes, drawn as overlays on the world map,
// plus the scale bar and compass.
import { theme, ink, paper, inkPen } from '../render/ink.js';
import { drawWall } from '../render/walls.js';
import { WALLS } from '../gen/styles.js';
import { symbolImage } from '../render/inksymbols.js';
import { neighbors, HEX, MILES_PER_HEX, hexAt } from '../gen/hexgrid.js';
import { exploreHex } from '../gen/hexcrawl.js';
import { trustLevel, TRUST } from '../rules/jobs.js';
import { hexPath } from '../render/common.js';
import { SEA } from '../gen/sea.js';

// Hours on foot to cross each hex (the hex crawl's own figure).
function hoursOf(world) {
  if (!world._hours) world._hours = world.hexes.map((h) => (h.water ? Infinity : exploreHex(world, h).travelHours));
  return world._hours;
}

// Days on foot from one hex to every other (8 hours of walking a day).
export function travelDays(world, from) {
  const H = hoursOf(world), N = world.hexes.length, d = new Float32Array(N).fill(Infinity);
  d[from] = 0;
  const heap = [[0, from]];
  const push = (f, n) => { heap.push([f, n]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const t = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let i = 0; for (;;) { const a = i * 2 + 1, b = a + 1; let m = i; if (a < heap.length && heap[a][0] < heap[m][0]) m = a; if (b < heap.length && heap[b][0] < heap[m][0]) m = b; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return t; };
  while (heap.length) {
    const [dc, c] = pop();
    if (dc > d[c]) continue;
    for (const n of neighbors(c)) {
      if (n < 0 || !isFinite(H[n])) continue;
      const nd = dc + (H[c] + H[n]) / 2 / 8;
      if (nd < d[n]) { d[n] = nd; push(nd, n); }
    }
  }
  return d;
}

// The quickest route on foot between two hexes, and what lies along it.
export function route(world, a, b) {
  const H = hoursOf(world), N = world.hexes.length, d = new Float32Array(N).fill(Infinity), from = new Int32Array(N).fill(-1);
  d[a] = 0;
  const open = [[0, a]];
  while (open.length) {
    let bi = 0;
    for (let k = 1; k < open.length; k++) if (open[k][0] < open[bi][0]) bi = k;
    const [dc, c] = open.splice(bi, 1)[0];
    if (c === b) break;
    if (dc > d[c]) continue;
    for (const n of neighbors(c)) {
      if (n < 0 || !isFinite(H[n])) continue;
      const nd = dc + (H[c] + H[n]) / 2;
      if (nd < d[n]) { d[n] = nd; from[n] = c; open.push([nd, n]); }
    }
  }
  if (!isFinite(d[b])) return null;
  const path = [];
  for (let c = b; c !== -1; c = from[c]) path.push(c);
  path.reverse();
  const hx = path.map((i) => world.hexes[i]);
  const realms = [...new Set(hx.map((h) => h.realm).filter((r) => r >= 0))];
  const onRoad = hx.filter((h) => h.road).length;
  const places = hx.filter((h) => h.settlement >= 0).map((h) => world.settlements[h.settlement]);
  const risky = hx.filter((h) => exploreHex(world, h).mod < 0).length;
  const unknown = hx.filter((h) => h.know < 0.15).length;
  return { path, hours: d[b], days: d[b] / 8, miles: (path.length - 1) * MILES_PER_HEX, realms, onRoad, places, risky, unknown };
}

// How well a company from home is known in each hex, from the nearest place.
export function trustMap(world, home) {
  const out = new Int8Array(world.hexes.length).fill(-1);
  const near = world.hexes.map((h) => (h.settlement >= 0 ? h.settlement : h.servedBy >= 0 ? h.servedBy : -1));
  world.hexes.forEach((h, i) => { if (!h.water && near[i] >= 0) out[i] = trustLevel(world, home, near[i]); });
  return out;
}

const TRUST_COL = ['#2e7d32', '#7cb342', '#d4b106', '#ef8a17', '#c0392b'];

export function drawOverlays(ctx, world, cam, opts) {
  const px = 1 / cam.s;
  if (opts.trust) {
    ctx.globalAlpha = 0.28;
    world.hexes.forEach((h, i) => { const t = opts.trust[i]; if (t < 0) return; ctx.fillStyle = TRUST_COL[t]; ctx.beginPath(); hexPath(ctx, h.x, h.y, HEX + 0.4); ctx.fill(); });
    ctx.globalAlpha = 1;
  }
  if (opts.days) {
    // Contour lines at each day's walk, every fifth one stronger.
    const d = opts.days;
    ctx.lineCap = 'round';
    const daily = cam.s > (opts.fitS || 0) * 2;
    for (const strong of daily ? [false, true] : [true]) {
      ctx.strokeStyle = strong ? 'rgba(46,125,50,0.8)' : 'rgba(46,125,50,0.4)';
      ctx.lineWidth = (strong ? 2 : 1.1) * px;
      ctx.beginPath();
      world.hexes.forEach((h, i) => {
        if (!isFinite(d[i]) || h.know < 0.15) return;
        neighbors(i).forEach((n, k) => {
          if (n < 0 || n < i || !isFinite(d[n]) || world.hexes[n].know < 0.15) return;
          const a = Math.floor(d[i]), b = Math.floor(d[n]);
          if (a === b) return;
          const day = Math.max(a, b);
          if ((day % 5 === 0) !== strong) return;
          const o = world.hexes[n], mx = (h.x + o.x) / 2, my = (h.y + o.y) / 2, ex = -(o.y - h.y) / 2, ey = (o.x - h.x) / 2, L = Math.hypot(ex, ey) || 1;
          const half = HEX * 0.5;
          ctx.moveTo(mx - (ex / L) * half, my - (ey / L) * half); ctx.lineTo(mx + (ex / L) * half, my + (ey / L) * half);
        });
      });
      ctx.stroke();
    }
    // Day numbers along the strong lines are left to the panel; mark the home hex.
  }
  if (opts.route) {
    const p = opts.route.path.map((i) => world.hexes[i]);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 6 * px;
    ctx.beginPath(); p.forEach((h, k) => (k ? ctx.lineTo(h.x, h.y) : ctx.moveTo(h.x, h.y))); ctx.stroke();
    ctx.strokeStyle = '#7a3b2a'; ctx.lineWidth = 3 * px; ctx.setLineDash([6 * px, 4 * px]);
    ctx.beginPath(); p.forEach((h, k) => (k ? ctx.lineTo(h.x, h.y) : ctx.moveTo(h.x, h.y))); ctx.stroke();
    ctx.setLineDash([]);
    // Day markers.
    const H = hoursOf(world);
    let acc = 0, next = 8;
    for (let k = 1; k < p.length; k++) {
      acc += (H[opts.route.path[k - 1]] + H[opts.route.path[k]]) / 2;
      if (acc >= next) {
        ctx.fillStyle = '#7a3b2a'; ctx.beginPath(); ctx.arc(p[k].x, p[k].y, 4.5 * px, 0, 7); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.font = `600 ${7 * px}px Inter, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(String(Math.round(next / 8)), p[k].x, p[k].y);
        next += 8;
      }
    }
  }
  if (opts.routeStart >= 0) {
    const h = world.hexes[opts.routeStart];
    ctx.strokeStyle = '#7a3b2a'; ctx.lineWidth = 3 * px;
    ctx.beginPath(); ctx.arc(h.x, h.y, 9 * px, 0, 7); ctx.stroke();
  }
  // Pins for hexes with notes.
  if (opts.notes) for (const i of opts.notes) {
    const h = world.hexes[i];
    const x = h.x + HEX * 0.45, y = h.y - HEX * 0.45, r = 4 * px;
    ctx.fillStyle = '#c0392b'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.2 * px;
    ctx.beginPath(); ctx.arc(x, y - r, r, 0, 7); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - r); ctx.strokeStyle = '#7a1f15'; ctx.stroke();
  }
}

// Scale bar and compass, in screen pixels.
export function drawFurniture(ctx, view, cam, dpr, unitsPerMile) {
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const pxPerMile = cam.s * unitsPerMile;
  // Whole miles from far off; close in, parts of a mile, then yards.
  const nice = [[50 / 1760, '50 yards'], [100 / 1760, '100 yards'], [200 / 1760, '200 yards'], [0.25, '¼ mile'], [0.5, '½ mile'], ...[1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500].map((m) => [m, `${m} mile${m > 1 ? 's' : ''}`])];
  let pick = nice[0];
  for (const m of nice) if (m[0] * pxPerMile <= 140) pick = m;
  const dark = theme.ink ? ink() : '#2e2419', light = theme.ink ? paper(0.88) : 'rgba(244,236,216,0.85)';
  const w = pick[0] * pxPerMile, x = view.w - w - 18, y = view.h - 52; // bottom right, above the hint
  ctx.fillStyle = light; ctx.fillRect(x - 8, y - 18, w + 16, 30);
  ctx.fillStyle = dark;
  ctx.fillRect(x, y, w, 4);
  ctx.fillStyle = theme.ink ? paper() : '#f4ecd8'; ctx.fillRect(x + w / 2, y + 0.8, w / 2 - 0.8, 2.4);
  ctx.font = '11px Inter, sans-serif'; ctx.textBaseline = 'bottom'; ctx.textAlign = 'left';
  ctx.fillStyle = dark; ctx.fillText(pick[1], x, y - 2);
  // Compass rose.
  const cx = view.w - 34, cy = 34, r = 18;
  ctx.fillStyle = light; ctx.beginPath(); ctx.arc(cx, cy, r + 6, 0, 7); ctx.fill();
  ctx.strokeStyle = dark; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.stroke();
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2 - Math.PI / 2, l = k === 0 ? r : r * 0.75;
    ctx.fillStyle = k === 0 && !theme.ink ? '#7a3b2a' : dark;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * l, cy + Math.sin(a) * l);
    ctx.lineTo(cx + Math.cos(a + Math.PI / 2) * 4, cy + Math.sin(a + Math.PI / 2) * 4);
    ctx.lineTo(cx + Math.cos(a - Math.PI / 2) * 4, cy + Math.sin(a - Math.PI / 2) * 4);
    ctx.closePath(); ctx.fill();
  }
  ctx.font = "600 10px 'IM Fell English SC', serif"; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = theme.ink ? ink() : '#7a3b2a';
  ctx.fillText('N', cx, cy - r - 7);
  ctx.restore();
}

export const LEGEND = `
<div class="legend">
  <div><span class="sym cap">★</span> Capital</div>
  <div><span class="sym city">■</span> City</div>
  <div><span class="sym town">◉</span> Town</div>
  <div><span class="sym vil">●</span> Village · <span class="sym est">□</span> estate · <span class="sym mine">◆</span> mine</div>
  <div><span class="sym fort">♜</span> Fort · <span class="sym post">▲</span> guard post</div>
  <div><span class="ln imp"></span> Imperial road, still kept</div>
  <div><span class="ln main"></span> Main road</div>
  <div><span class="ln track"></span> Track · <span class="ln old"></span> overgrown road</div>
  <div><span class="ln river"></span> River</div>
  <div><span class="ln lane"></span> ${SEA.words.key}</div>
  <div><span class="ln border"></span> Realm border · <span class="ln prov"></span> province</div>
  <div><span class="ln hear"></span> Where maps give way to hearsay</div>
  <div><span class="sym ruin">⌐</span> Ruins</div>
  <div><span class="sym">][</span> Bridge · <span class="sym">⋯</span> ford · <span class="sym">- -</span> ferry · <span class="sym">] [</span> fallen bridge</div>
</div>`;

// The land's symbols on the ink map, for the key: the same little drawings the map uses.
const LAND_KEY = [
  [['trees'], 'Forest'], [['firs'], 'Fir forest'], [['palms'], 'Jungle'], [['bush'], 'Scrub'],
  [['tuft'], 'Grass'], [['reed'], 'Marsh'], [['sand', 'dune'], 'Desert'], [['beach'], 'Beach'],
  [['salt'], 'Salt flats'], [['tundra'], 'Tundra'], [['hill'], 'Hills'], [['mount'], 'Mountains'],
  [['peak'], 'Snow peaks'], [['snow'], 'Snow'], [['rock'], 'Bare rock'],
];
// The shore as the map draws it: the waterline, and the fine lines that follow it out.
const SHORE_KEY = '<svg width="40" height="16" viewBox="0 0 40 16" aria-hidden="true"><path d="M1 3.5Q10 1 20 4T39 3.5V16H1Z" style="fill:var(--ink-water,#bed9ea)"/><g fill="none" stroke-linecap="round" style="stroke:var(--ink-shore,#284f75)"><path d="M1 3.5Q10 1 20 4T39 3.5" stroke-width="1.5" style="stroke:var(--ink,#18140f)"/><path d="M1 7.5Q10 5 20 8T39 7.5" stroke-width=".8" opacity=".9"/><path d="M1 11Q10 8.5 20 11.5T39 11" stroke-width=".8" opacity=".63"/><path d="M1 14.5Q10 12 20 15T39 14.5" stroke-width=".8" opacity=".4"/></g></svg>';
// Town walls for the key: a short stretch of each kind with one tower, and the three ways
// a wall crosses water, drawn by the same code as the town maps (render/walls.js), so
// the key cannot fall out of step with them.
export function wallKeyHtml() {
  const S = 2.6, W = 40, H = 24; // (pixels to the metre, and the size of each little picture)
  const pic = (wall) => {
    const cv = document.createElement('canvas'); cv.width = W * 2; cv.height = H * 2;
    const ctx = cv.getContext('2d');
    ctx.scale(2 * S, 2 * S);
    if (theme.ink) inkPen(ctx, true);
    drawWall(ctx, { spurs: [], water: [], towers: [], gates: [], runs: [], cx: W / S / 2, cy: 60, tower: 'round', gate: 'twin', ...wall }, 1 / S, false);
    return `<img src="${cv.toDataURL()}" width="${W}" height="${H}" alt="">`;
  };
  const y = H / S / 2, x1 = W / S;
  const rows = Object.values(WALLS).map((M) => [pic({ material: M.key, T: Math.min(M.thickness, 4.4), tower: M.tower || (M.draw === 'buttressed' ? 'square' : 'round'), runs: [[[-1, y], [x1 + 1, y]]], towers: [{ x: x1 / 2, y, a: -Math.PI / 2, t: 0, kind: 'mid' }] }), `${M.name.charAt(0).toUpperCase()}${M.name.slice(1)}`]);
  const over = (kind, material, text) => [pic({ material, T: WALLS[material].thickness, water: [{ ax: 0.5, ay: y, bx: x1 - 0.5, by: y, w: x1 - 1, kind }] }), text];
  rows.push(over('arches', 'stone', 'Water gate'), over('boom', 'stone', 'Chain or boom'), over('piles', 'timber', 'River piles'));
  return `<div class="legend land walls">${rows.map(([img, text]) => `<div><span class="pics">${img}</span>${text}</div>`).join('')}</div>`;
}

// The key. On the ink map it begins with the symbols of the land, two to a row.
export function legendHtml() {
  if (!theme.ink) return LEGEND;
  const pic = (name) => { const im = symbolImage(name); return `<img src="${im.url}" width="${im.w}" height="${im.h}" alt="">`; };
  return `<div class="legend land">${LAND_KEY.map(([names, text]) => `<div><span class="pics">${names.map(pic).join('')}</span>${text}</div>`).join('')}<div><span class="pics">${SHORE_KEY}</span>Shore</div></div>${LEGEND}`;
}

export { TRUST, TRUST_COL, hexAt };
