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
import { TABLES } from '../gen/tables.js';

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
        ctx.fillStyle = '#fff'; ctx.font = `bold ${7 * px}px Georgia, serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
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

// ---- The map's furniture, in screen pixels ------------------------------------------------
// What a map-maker draws round a map and on it: the neatline (two rules round the sheet,
// squared off at the corners), a compass rose of eight points, a scale of miles, and the
// title in its cartouche. Nothing stands in a box of its own: each is drawn on the
// parchment, with only a breath of the paper under it where the land would hide it.
const SC = "'IM Fell English SC', Georgia, 'Book Antiqua', serif", BOOK = "Georgia, 'Book Antiqua', Palatino, serif";
const pens = () => (theme.aerial ? { dark: 'rgba(250,244,228,.82)', light: 'rgba(20,16,12,.35)', red: 'rgba(250,244,228,.9)' } : { dark: theme.ink ? ink() : '#2e2419', light: theme.ink ? paper() : '#f4ecd8', red: theme.ink ? ink() : '#7a3b2a' });

// The neatline: round any map, at the very edge of the page it is drawn on.
export function drawNeatline(ctx, view, dpr) {
  const { dark } = pens(), a = 5.5, b = 9.5, c = 15;
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.strokeStyle = dark; ctx.lineJoin = 'miter';
  ctx.globalAlpha = 0.85;
  ctx.lineWidth = 1.6; ctx.strokeRect(a, a, view.w - 2 * a, view.h - 2 * a);
  ctx.lineWidth = 0.7; ctx.strokeRect(b, b, view.w - 2 * b, view.h - 2 * b);
  // (A small square where the rules meet at each corner.)
  ctx.beginPath();
  for (const [x, y, dx, dy] of [[b, b, 1, 1], [view.w - b, b, -1, 1], [b, view.h - b, 1, -1], [view.w - b, view.h - b, -1, -1]]) {
    ctx.moveTo(x + dx * (c - b), y); ctx.lineTo(x + dx * (c - b), y + dy * (c - b)); ctx.lineTo(x, y + dy * (c - b));
  }
  ctx.stroke();
  ctx.restore();
}

// The rose, the scale and the title of the map of the world. `opts.title` is the world's
// name and `opts.note` the line under it; `opts.narrow` says the page is a phone's.
export function drawFurniture(ctx, view, cam, dpr, unitsPerMile, opts = {}) {
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const { dark, light, red } = pens(), halo = theme.ink ? paper(0.62) : 'rgba(244,236,216,0.62)';
  const narrow = !!opts.narrow;

  // ---- The scale of miles: a ruled bar in four parts, lettered at its ends and middle.
  const pxPerMile = cam.s * unitsPerMile;
  // Whole miles from far off; close in, parts of a mile, then yards.
  const nice = [[50 / 1760, '50', 'yards'], [100 / 1760, '100', 'yards'], [200 / 1760, '200', 'yards'], [0.25, '¼', 'mile'], [0.5, '½', 'mile'], ...[1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500].map((m) => [m, String(m), m > 1 ? 'miles' : 'mile'])];
  let pick = nice[0];
  for (const m of nice) if (m[0] * pxPerMile <= (narrow ? 110 : 150)) pick = m;
  const w = pick[0] * pxPerMile, x = view.w - w - (narrow ? 22 : 30), y = view.h - (narrow ? 24 : 30), hgt = 5;
  ctx.lineJoin = 'round';
  ctx.fillStyle = light; ctx.fillRect(x, y, w, hgt);
  ctx.fillStyle = dark;
  for (let k = 0; k < 4; k++) ctx.fillRect(x + (w * k) / 4, y + (k % 2 ? hgt / 2 : 0), w / 4, hgt / 2);
  ctx.strokeStyle = dark; ctx.lineWidth = 0.9; ctx.strokeRect(x, y, w, hgt);
  ctx.beginPath(); for (const u of [0, 0.5, 1]) { ctx.moveTo(x + w * u, y - 3); ctx.lineTo(x + w * u, y); } ctx.stroke();
  const letter = (text, tx, ty, font, align = 'center', colour = dark) => {
    ctx.font = font; ctx.textAlign = align; ctx.textBaseline = 'alphabetic';
    ctx.strokeStyle = halo; ctx.lineWidth = 3.2; ctx.strokeText(text, tx, ty);
    ctx.fillStyle = colour; ctx.fillText(text, tx, ty);
  };
  letter('0', x, y - 5, `11px ${SC}`);
  letter(`${pick[1]} ${pick[2]}`, x + w, y - 5, `11px ${SC}`, 'right');

  // ---- The compass rose: eight points on two rings, north lettered.
  const r = narrow ? 21 : 27, cx = view.w - r - (narrow ? 20 : 28), cy = r + (narrow ? 26 : 34);
  ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(cx, cy, r + 5, 0, 7); ctx.fill();
  ctx.strokeStyle = dark; ctx.lineWidth = 0.9;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.stroke();
  ctx.lineWidth = 0.6; ctx.beginPath(); ctx.arc(cx, cy, r - 3.2, 0, 7); ctx.stroke();
  ctx.beginPath();
  for (let k = 0; k < 32; k++) { const a = (k * Math.PI) / 16, r0 = k % 4 ? r - 3.2 : r - 5.6; ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); }
  ctx.stroke();
  // Each point is a blade in two halves, one inked and one left as paper.
  const blade = (a, len, wid) => {
    const tx = cx + Math.cos(a) * len, ty = cy + Math.sin(a) * len;
    for (const side of [-1, 1]) {
      const b = a + side * Math.PI / 4, bx = cx + Math.cos(b) * wid, by = cy + Math.sin(b) * wid;
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(tx, ty); ctx.lineTo(bx, by); ctx.closePath();
      ctx.fillStyle = side < 0 ? dark : light; ctx.fill();
      ctx.lineWidth = 0.7; ctx.strokeStyle = dark; ctx.stroke();
    }
  };
  for (let k = 0; k < 4; k++) blade(Math.PI / 4 + (k * Math.PI) / 2, r * 0.62, r * 0.17);
  for (let k = 0; k < 4; k++) blade((k * Math.PI) / 2 - Math.PI / 2, k === 0 ? r * 1.18 : r * 0.96, r * 0.2);
  ctx.fillStyle = light; ctx.strokeStyle = dark; ctx.lineWidth = 0.8;
  ctx.beginPath(); ctx.arc(cx, cy, 2.1, 0, 7); ctx.fill(); ctx.stroke();
  letter('N', cx, cy - r * 1.18 - 3, `${narrow ? 11 : 12.5}px ${SC}`, 'center', red);

  // ---- The title, in its cartouche: the name of the world between two rules, and a
  // line under it. In a lower corner of a wide page; at the head of a narrow one.
  if (opts.title) {
    const size = narrow ? 15 : 19, small = narrow ? 9.5 : 10.5, title = opts.title.toUpperCase();
    ctx.font = `${size}px ${SC}`;
    const spaced = title.split('').join(' '), tw = ctx.measureText(spaced).width;
    ctx.font = `italic ${small}px ${BOOK}`;
    const nw = opts.note ? ctx.measureText(opts.note).width : 0;
    const bw = Math.max(tw, nw) + (narrow ? 26 : 36), bh = size + (opts.note ? small + 8 : 0) + (narrow ? 13 : 17);
    const bx = narrow ? Math.round((view.w - bw) / 2) : 24, by = narrow ? 18 : view.h - bh - 24;
    // The panel: paper, a rule round it, a finer rule inside, and its corners cut in.
    const cut = 5, panel = (g) => { ctx.beginPath(); ctx.moveTo(bx + g + cut, by + g); ctx.lineTo(bx + bw - g - cut, by + g); ctx.lineTo(bx + bw - g, by + g + cut); ctx.lineTo(bx + bw - g, by + bh - g - cut); ctx.lineTo(bx + bw - g - cut, by + bh - g); ctx.lineTo(bx + g + cut, by + bh - g); ctx.lineTo(bx + g, by + bh - g - cut); ctx.lineTo(bx + g, by + g + cut); ctx.closePath(); };
    panel(0); ctx.fillStyle = theme.ink ? paper(0.9) : 'rgba(244,236,216,0.9)'; ctx.fill();
    ctx.strokeStyle = dark; ctx.lineWidth = 1.1; ctx.stroke();
    panel(3); ctx.lineWidth = 0.55; ctx.stroke();
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.font = `${size}px ${SC}`; ctx.fillStyle = red;
    ctx.fillText(spaced, bx + bw / 2, by + (narrow ? 8 : 10) + size * 0.82);
    if (opts.note) {
      const ny = by + (narrow ? 8 : 10) + size + 4;
      ctx.strokeStyle = dark; ctx.lineWidth = 0.6;
      ctx.beginPath(); ctx.moveTo(bx + bw / 2 - Math.min(tw, bw - 20) / 2, ny); ctx.lineTo(bx + bw / 2 + Math.min(tw, bw - 20) / 2, ny); ctx.stroke();
      ctx.font = `italic ${small}px ${BOOK}`; ctx.fillStyle = dark;
      ctx.fillText(opts.note, bx + bw / 2, ny + small + 1.5);
    }
  }
  ctx.restore();
}

// The marks of places, for the key: as data/marks.json has them, a line to each tier with
// the sizes it comes in, the lesser kinds beside the tier they belong with. Each is drawn
// (the same shapes the map draws: render/world.js), not typed.
const lower = (t) => t.charAt(0).toLowerCase() + t.slice(1);
function markSvg(r) {
  const P = 'var(--paint-place, #b03a2e)', pen = 'stroke="currentColor" stroke-width="1.1"', light = 'fill="var(--ink-paper, #f6f1e5)"';
  let d = '';
  if (r.shape === 'star') {
    const q = r.ring ? 5 : 6.2, pts = [];
    for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + (k * Math.PI) / 5, rr = k % 2 ? q * 0.42 : q; pts.push(`${(9 + Math.cos(a) * rr).toFixed(1)},${(9 + Math.sin(a) * rr).toFixed(1)}`); }
    d = `${r.ring ? `<circle cx="9" cy="9" r="8.2" ${light} ${pen}/>` : ''}<circle cx="9" cy="9" r="${r.ring ? 6.2 : 7.4}" ${light} ${pen}/><polygon points="${pts.join(' ')}" fill="${P}" stroke="currentColor" stroke-width=".6"/>`;
  } else if (r.shape === 'block') {
    d = `<rect x="3.8" y="3.8" width="10.4" height="10.4" fill="${P}" ${pen}/><rect x="6.7" y="6.7" width="4.6" height="4.6" ${light} stroke="currentColor" stroke-width=".7"/>`;
    if (r.towers) for (const [x, y] of [[3.8, 3.8], [14.2, 3.8], [14.2, 14.2], [3.8, 14.2]]) d += `<rect x="${x - 1.9}" y="${y - 1.9}" width="3.8" height="3.8" fill="${P}" ${pen}/>`;
  } else if (r.shape === 'roundel') d = `<circle cx="9" cy="9" r="${r.double ? 7.4 : 6}" ${light} ${pen}/>${r.double ? '<circle cx="9" cy="9" r="5.2" fill="none" stroke="currentColor" stroke-width=".7"/>' : ''}<circle cx="9" cy="9" r="2.7" fill="${P}" stroke="currentColor" stroke-width=".7"/>`;
  else if (r.shape === 'tower') d = `${r.bailey ? `<rect x="1.4" y="9.6" width="15.2" height="6" ${light} ${pen}/>` : ''}<path d="M4.5 14.5V3.5h2.2v1.8h2.3V3.5h2.3v1.8h2.2V3.5h0v11z" fill="${P}" ${pen}/>`;
  else if (r.shape === 'peak') d = `<path d="M9 3.2L14.4 14H3.6z" fill="${P}" ${pen}/>`;
  else if (r.shape === 'lozenge') d = `${r.ring ? `<path d="M9 1.2L16.8 9 9 16.8 1.2 9z" ${light} stroke="currentColor" stroke-width=".7"/>` : ''}<path d="M9 4.2L13.8 9 9 13.8 4.2 9z" fill="var(--ink-mine, #3d3a36)"/>`;
  else if (r.shape === 'court') d = `<rect x="4.6" y="4.6" width="8.8" height="8.8" fill="${P}" fill-opacity=".3" ${pen}/>`;
  else d = `${r.ring ? `<circle cx="9" cy="9" r="6.6" ${light} stroke="currentColor" stroke-width=".7"/>` : ''}<circle cx="9" cy="9" r="${r.size < 1.7 ? 2.6 : 3.6}" fill="${P}" stroke="currentColor" stroke-width=".8"/>`;
  return `<svg class="sym mark" viewBox="0 0 18 18" width="18" height="18" aria-hidden="true">${d}</svg>`;
}
const BOAT_SVG = '<svg class="sym mark" viewBox="0 0 18 18" width="18" height="18" aria-hidden="true"><path d="M3.5 10.5Q9 16 14.5 10.5z" fill="var(--ink-paper, #f6f1e5)" stroke="currentColor" stroke-width="1"/><path d="M9 10.5V3.6l4 5.2H9" fill="none" stroke="currentColor" stroke-width="1"/></svg>';
const markKey = (names) => names.flatMap((n) => TABLES.marks.named[n] || []).map((r, k) => `${markSvg(r)} ${k ? lower(r.key) : r.key}`).join(' · ');
const MARK_LINES = [['capital'], ['city'], ['town'], ['village', 'crossroads hamlet'], ['estate', 'mining camp'], ['fort', 'guard post']];
export const LEGEND = `
<div class="legend">
${MARK_LINES.map((names) => `  <div>${markKey(names)}</div>`).join('\n')}
  <div>${BOAT_SVG} Beside a mark: the place ${TABLES.marks.harbour.key}</div>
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
  [['trees'], 'Forest'], [['firs'], 'Fir forest'], [['birches'], 'Birch and fir'], [['groves'], 'Warm woods: pine and cypress'], [['palms', 'jungle'], 'Jungle'], [['acacia'], 'Thorn trees'], [['bush'], 'Scrub'],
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
  // (Each kind as a small town builds it, with what it measures from a small town's to a great city's.)
  const least = (v) => (Array.isArray(v) ? Math.min(...v) : v), most = (v) => (Array.isArray(v) ? Math.max(...v) : v), m = (v) => (v < 3 ? Math.round(v * 2) / 2 : Math.round(v));
  const rows = Object.values(WALLS).map((M) => [pic({ material: M.key, T: Math.min(least(M.thickness) * 1.4, 4.6), top: Math.min(least(M.thickness) * 1.4, 4.6) * (M.top ?? 0.9), towerR: Math.min(least(M.towerSize), 3.4), tower: M.tower || (M.draw === 'buttressed' ? 'square' : 'round'), runs: [[[-1, y], [x1 + 1, y]]], towers: [{ x: x1 / 2, y, a: -Math.PI / 2, t: 0, kind: 'mid' }] }),
    `${M.name.charAt(0).toUpperCase()}${M.name.slice(1)} <small>${m(least(M.thickness))} to ${m(most(M.thickness))} m through, ${m(least(M.height))} to ${m(most(M.height))} m high</small>`]);
  const over = (kind, material, text) => [pic({ material, T: Math.min(least(WALLS[material].thickness) * 1.4, 3.4), towerR: 3, water: [{ ax: 0.5, ay: y, bx: x1 - 0.5, by: y, w: x1 - 1, kind }] }), text];
  rows.push(over('arches', 'stone', 'Water gate'), over('boom', 'stone', 'Chain or boom'), over('piles', 'timber', 'River piles'));
  return `<div class="legend land walls">${rows.map(([img, text]) => `<div><span class="pics">${img}</span>${text}</div>`).join('')}</div>`;
}

// A town's own wall in section, as a mason would draw it: the ditch (or the moat), the
// berm, the wall from its foot to its walk with what the defenders stand behind, and a
// man beside it. Measured off the wall itself (places/walls.js).
export function wallSectionHtml(wall, what) {
  if (!wall || wall.bars || !wall.high) return '';
  const M = WALLS[wall.material] || Object.values(WALLS)[0], bank = M.draw === 'palisade' || M.draw === 'rampart', timber = M.draw === 'palisade';
  const T = wall.T, top = Math.min(T, wall.top || T), ditch = wall.ditch || 0, berm = ditch ? wall.berm || 0 : 0, deep = ditch ? wall.deep || 2 : 0;
  // (What stands on the walk: a palisade's logs, a breastwork, or the battlements.)
  const guard = timber ? 2.4 : bank ? 1.4 : 1.8, body = Math.max(1, wall.high - (timber ? guard : 0));
  const out = 2.5, inn = 6, wide = out + ditch + berm + T + inn, tall = body + guard + 1.2, low = deep + 1.4;
  const k = Math.min(300 / wide, 120 / (tall + low)), W = Math.round(wide * k) + 2, H = Math.round((tall + low) * k) + 16, gy = tall * k + 2;
  const X = (m) => (1 + m * k).toFixed(1), Y = (m) => (gy - m * k).toFixed(1), m1 = (v) => (v < 3 ? Math.round(v * 2) / 2 : Math.round(v));
  const d0 = out, d1 = out + ditch, w0 = d1 + berm, w1 = w0 + T, t0 = w0 + (T - top) / 2, t1 = t0 + top, slope = Math.min(ditch * 0.3, deep * 1.1);
  const ink = '#38261a', fill = (M.colors && M.colors.top) || '#cdbf9f', parts = [];
  // The ground, with the ditch cut into it.
  parts.push(`<path d="M${X(0)} ${Y(0)}L${X(d0)} ${Y(0)}${ditch ? `L${X(d0 + slope)} ${Y(-deep)}L${X(d1 - slope)} ${Y(-deep)}L${X(d1)} ${Y(0)}` : ''}L${X(wide)} ${Y(0)}" fill="none" stroke="${ink}" stroke-width="1.2"/>`);
  if (ditch && wall.wet) { const lv = Math.min(deep * 0.7, deep - 0.4), sx = slope * (1 - lv / deep); parts.push(`<path d="M${X(d0 + sx)} ${Y(-(deep - lv))}L${X(d1 - sx)} ${Y(-(deep - lv))}L${X(d1 - slope)} ${Y(-deep)}L${X(d0 + slope)} ${Y(-deep)}z" fill="#a9c6dc" stroke="#5f86a6" stroke-width=".7"/>`); }
  // The wall, and what stands along the front of its walk.
  parts.push(`<path d="M${X(w0)} ${Y(0)}L${X(t0)} ${Y(body)}L${X(t1)} ${Y(body)}L${X(w1)} ${Y(0)}z" fill="${fill}" stroke="${ink}" stroke-width="1.2" stroke-linejoin="round"/>`);
  const gw = timber ? 0.45 : bank ? 0.25 : Math.min(0.7, top * 0.3);
  parts.push(`<path d="M${X(t0)} ${Y(body)}L${X(t0)} ${Y(body + guard)}L${X(t0 + gw)} ${Y(body + guard)}L${X(t0 + gw)} ${Y(body)}" fill="${timber || bank ? '#8a6a45' : fill}" stroke="${ink}" stroke-width="1"/>`);
  // A man on the ground inside, for scale.
  const px = w1 + inn * 0.5;
  parts.push(`<circle cx="${X(px)}" cy="${Y(1.56)}" r="${Math.max(1, 0.14 * k).toFixed(1)}" fill="${ink}"/><path d="M${X(px)} ${Y(1.4)}L${X(px)} ${Y(0.7)}M${X(px - 0.28)} ${Y(1.15)}L${X(px + 0.28)} ${Y(1.15)}M${X(px - 0.22)} ${Y(0)}L${X(px)} ${Y(0.7)}L${X(px + 0.22)} ${Y(0)}" fill="none" stroke="${ink}" stroke-width="1"/>`);
  // Its measures, written where they are measured.
  const txt = (x, y, t, anchor = 'middle') => `<text x="${x}" y="${y}" text-anchor="${anchor}" font-size="10" font-style="italic" fill="${ink}">${t}</text>`;
  parts.push(txt(X((w0 + w1) / 2), (gy + 11).toFixed(1), `${m1(T)} m`));
  parts.push(txt(X(w1 + 0.5), Y(body * 0.55), `${m1(wall.high)} m`, 'start'));
  if (ditch) parts.push(txt(X((d0 + d1) / 2), Y(0.5), `${m1(ditch)} m`));
  const says = `${what} in section: ${timber ? 'a bank' : 'the wall'} ${m1(T)} m through at the foot and ${m1(top)} m at the ${timber ? 'crest' : 'walk'}, ${m1(wall.high)} m high${timber ? ' to the top of its logs' : ''}${ditch ? `; before it a berm of ${m1(berm)} m and a ${wall.wet ? 'moat' : 'ditch'} ${m1(ditch)} m wide and ${m1(deep)} m deep` : ''}. The man is 1.7 m.`;
  return `<div class="wallsection"><svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${says}" font-family="Georgia, serif">${parts.join('')}</svg><p class="sub">${says}</p></div>`;
}

// The key. On the ink map it begins with the symbols of the land, two to a row.
export function legendHtml() {
  if (!theme.ink) return LEGEND;
  const pic = (name) => { const im = symbolImage(name); return `<img src="${im.url}" width="${im.w}" height="${im.h}" alt="">`; };
  return `<div class="legend land">${LAND_KEY.map(([names, text]) => `<div><span class="pics">${names.map(pic).join('')}</span>${text}</div>`).join('')}<div><span class="pics">${SHORE_KEY}</span>Shore</div></div>${LEGEND}`;
}

export { TRUST, TRUST_COL, hexAt };
