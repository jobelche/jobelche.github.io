// Town map: organic streets, lots, water, walls and fields. Local coordinates are in
// metres with the same orientation as the world map (x east, y south).
import { TYPES } from '../places/types.js';
import { SHOPS } from '../rules/economy.js';
import { label } from './common.js';
import { CULTURES } from '../gen/culture.js';

const GROUND = { desert: '#dcc896', tundra: '#cfd5c6', swamp: '#8fa06f', forest: '#93b06e', snow: '#e8ecee', mountain: '#b9b39f', hills: '#b9bb88' };
const FIELD_COLORS = ['#c9c27a', '#b4c57a', '#d6c58b', '#a8bf6e', '#8f887c'];
const STREET = { main: '#c2a77a', street: '#cdb68f', lane: '#d3bf9a' };
const ROAD = { 'imperial road': '#a39d90', 'long road': '#bfa478', 'cart track': '#c8b48c', 'overgrown imperial road': '#a9b08e' };
const PLAZA = { market: '#dccfae', green: '#8db466', temple: '#d9d0bb', keep: '#c9c2b0', quay: '#cfc4a8', bazaar: '#d8c39a', tank: '#5f93bf' };
const HOMES = new Set(['house', 'hovel', 'farmhouse', 'fisherhut', 'woodcutter', 'granary', 'workshop', 'warehouse']);
const ICON_TYPES = new Set(['tavern', 'inn', 'shop', 'smithy', 'temple', 'keep', 'guildhall', 'bakery', 'fishmonger', 'barracks', 'shrine', 'mill', 'granary', 'woodcutter', 'fisherhut', 'minehead', 'manor']);
const TYPE_ICON = { tavern: '🍺', inn: '🛏️', smithy: '⚒️', temple: '⛪', keep: '🏰', guildhall: '🏛️', bakery: '🍞', fishmonger: '🐟', barracks: '⚖️', shrine: '🕯️', mill: '🌾', granary: '🌾', woodcutter: '🪓', fisherhut: '🐟', minehead: '⛏️', manor: '🏡' };

// Roofs vary a little from house to house; some peoples use several roof materials.
function roofOf(K, b) {
  let h = 0;
  for (const ch of String(b.seed || b.id)) h = (h * 31 + ch.charCodeAt(0)) | 0;
  const list = K.palette.roofs || [K.palette.roof];
  const base = list[Math.abs(h) % list.length];
  const amt = (((h >>> 8) & 15) - 7.5) / 90; // about ±8%
  return shadeHex(base, amt);
}
function shadeHex(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const f = (c) => Math.max(0, Math.min(255, Math.round(amt < 0 ? c * (1 + amt) : c + (255 - c) * amt)));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

export function iconFor(b) {
  return b.type === 'shop' ? SHOPS[b.shop].icon : TYPE_ICON[b.type] || '';
}

function rotRect(ctx, cx, cy, w, h, rot) {
  const c = Math.cos(rot), s = Math.sin(rot);
  const p = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([u, v]) => [cx + u * c - v * s, cy + u * s + v * c]);
  ctx.moveTo(p[0][0], p[0][1]);
  for (let i = 1; i < 4; i++) ctx.lineTo(p[i][0], p[i][1]);
  ctx.closePath();
}

function polyline(ctx, pts) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
}

export function drawCity(ctx, city, cam, view, opts) {
  const s = city.settlement, B = city.B, px = 1 / cam.s;
  if (opts.backdrop) {
    // The land around the town comes from its hex; the town's own ground fades into it.
    opts.backdrop(ctx);
    const g = ctx.createRadialGradient(0, 0, B * 0.55, 0, 0, B * 0.95);
    const base = GROUND[s.biome] || '#a9bf7d';
    g.addColorStop(0, base); g.addColorStop(1, base + '00');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0, B, 0, 7); ctx.fill();
  } else {
    ctx.fillStyle = GROUND[s.biome] || '#a9bf7d';
    ctx.fillRect(-B * 2, -B * 2, B * 4, B * 4);
  }
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';

  // Fields
  for (const f of city.fields) {
    ctx.fillStyle = FIELD_COLORS[f.c];
    ctx.beginPath(); rotRect(ctx, f.cx, f.cy, f.w, f.h, f.rot); ctx.fill();
    if (f.c < 4) {
      ctx.save(); ctx.translate(f.cx, f.cy); ctx.rotate(f.rot);
      ctx.strokeStyle = 'rgba(90,80,40,.22)'; ctx.lineWidth = 0.6;
      ctx.beginPath();
      for (let k = -f.h / 2 + 3; k < f.h / 2; k += 4) { ctx.moveTo(-f.w / 2, k); ctx.lineTo(f.w / 2, k); }
      ctx.stroke(); ctx.restore();
    }
  }

  // Ruins of an older place beside the town
  if (city.ruins) {
    ctx.strokeStyle = 'rgba(90,82,72,0.9)'; ctx.lineWidth = 1.6;
    for (const w of city.ruins.walls) {
      ctx.fillStyle = 'rgba(150,140,125,0.35)';
      ctx.fillRect(w.x, w.y, w.w, w.h);
      const pts = [[w.x, w.y], [w.x + w.w, w.y], [w.x + w.w, w.y + w.h], [w.x, w.y + w.h], [w.x, w.y]];
      ctx.beginPath();
      for (let k = 0; k < 4; k++) if (k !== w.broken) { ctx.moveTo(...pts[k]); ctx.lineTo(...pts[k + 1]); }
      ctx.stroke();
    }
  }

  // Plazas
  for (const p of city.plazas) {
    ctx.fillStyle = PLAZA[p.kind] || PLAZA.market;
    if (p.kind === 'tank') {
      // Temple tank: square pool with stepped stone sides.
      ctx.fillStyle = '#cbb89a'; ctx.fillRect(p.x - p.r, p.y - p.r, p.r * 2, p.r * 2);
      ctx.strokeStyle = 'rgba(120,100,70,.6)'; ctx.lineWidth = 0.5;
      for (let k = 1; k < 4; k++) { const d = p.r * (1 - k * 0.12); ctx.strokeRect(p.x - d, p.y - d, d * 2, d * 2); }
      ctx.fillStyle = PLAZA.tank; const d = p.r * 0.55; ctx.fillRect(p.x - d, p.y - d, d * 2, d * 2);
      continue;
    }
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill();
    if (p.kind === 'bazaar') {
      // Rows of covered stalls.
      ctx.fillStyle = 'rgba(150,90,50,.45)';
      for (let k = -2; k <= 2; k++) ctx.fillRect(p.x - p.r * 0.7, p.y + k * p.r * 0.3 - 1.2, p.r * 1.4, 2.4);
    }
  }

  // Streets: roads in from outside, then streets and lanes.
  for (const kind of ['main', 'street', 'lane']) {
    for (const st of city.streets) {
      if (st.kind !== kind) continue;
      ctx.strokeStyle = st.road ? ROAD[st.road] : STREET[kind];
      ctx.lineWidth = st.w;
      ctx.setLineDash(st.road === 'overgrown imperial road' ? [6, 5] : []);
      polyline(ctx, st.pts); ctx.stroke();
    }
  }
  ctx.setLineDash([]);

  // Water: sea or lake, then river, then bridges where streets cross it. With land drawn
  // around the town, its water stops at the town's edge and the hex's carries on.
  ctx.save();
  if (opts.backdrop) { ctx.beginPath(); ctx.arc(0, 0, B * 0.98, 0, 7); ctx.clip(); }
  if (city.water) {
    const { nx, ny } = city.water, ex = -ny, ey = nx;
    ctx.fillStyle = city.water.lake ? '#6c9fc8' : '#5b8fbd';
    ctx.beginPath();
    const N = 80;
    for (let i = 0; i <= N; i++) {
      const t = -B * 1.5 + (3 * B * i) / N, c = city.shoreAt(t);
      ctx.lineTo(nx * c + ex * t, ny * c + ey * t);
    }
    ctx.lineTo(nx * B * 3 + ex * B * 1.5, ny * B * 3 + ey * B * 1.5);
    ctx.lineTo(nx * B * 3 - ex * B * 1.5, ny * B * 3 - ey * B * 1.5);
    ctx.closePath(); ctx.fill();
  }
  if (city.river) {
    const r = city.river, vx = -r.uy, vy = r.ux;
    ctx.fillStyle = '#5b8fbd';
    ctx.beginPath();
    const N = 120, pts = [];
    for (let i = 0; i <= N; i++) { const t = -B * 1.5 + (3 * B * i) / N; pts.push([t, city.riverLat(t)]); }
    pts.forEach(([t, l]) => ctx.lineTo(r.ux * t + vx * (l - r.hw), r.uy * t + vy * (l - r.hw)));
    for (let i = pts.length - 1; i >= 0; i--) { const [t, l] = pts[i]; ctx.lineTo(r.ux * t + vx * (l + r.hw), r.uy * t + vy * (l + r.hw)); }
    ctx.closePath(); ctx.fill();
    // Bridges
    ctx.strokeStyle = '#8a6a45';
    ctx.lineCap = 'butt';
    for (const st of city.streets) {
      if (st.kind === 'lane') continue;
      for (let i = 1; i < st.pts.length; i++) {
        const [ax, ay] = st.pts[i - 1], [bx, by] = st.pts[i];
        if (city.inRiver((ax + bx) / 2, (ay + by) / 2, 2) && !city.inSea((ax + bx) / 2, (ay + by) / 2)) {
          ctx.lineWidth = st.w + 2; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
        }
      }
    }
  }
  ctx.restore();
  ctx.lineCap = 'round';
  // Piers at the harbour
  for (const a of city.anchors) {
    if (a.type !== 'port' || !city.water) continue;
    const { nx, ny } = city.water, ex = -ny, ey = nx;
    ctx.fillStyle = '#8a6a45';
    for (let k = -3; k <= 3; k++) {
      const t = (a.x * ex + a.y * ey) + k * 22, c = city.shoreAt(t);
      const x = nx * (c - 2) + ex * t, y = ny * (c - 2) + ey * t;
      ctx.beginPath(); rotRect(ctx, x + nx * 16, y + ny * 16, 34, 4, Math.atan2(ny, nx)); ctx.fill();
    }
  }

  // Buildings: shape and colour follow each building's culture.
  const sel = opts.selBuilding;
  const lw = Math.max(0.3, 0.7 * px);
  for (const b of city.buildings) {
    if (!b.pen) continue;
    ctx.fillStyle = 'rgba(170,150,105,.55)'; ctx.strokeStyle = 'rgba(110,80,50,.8)'; ctx.lineWidth = Math.max(0.4, 0.8 * px);
    ctx.setLineDash([1.5, 1.2]);
    ctx.beginPath(); ctx.arc(b.pen.x, b.pen.y, b.pen.r, 0, 7); ctx.fill(); ctx.stroke();
    ctx.setLineDash([]);
  }
  for (const b of city.buildings) {
    const K = CULTURES[b.culture] || CULTURES.hearth;
    const fill = HOMES.has(b.type) ? roofOf(K, b) : TYPES[b.type].color;
    drawShape(ctx, b, fill, K, lw);
  }

  // Walls and gates
  if (city.wall) {
    const pts = city.wall.pts, n = pts.length;
    ctx.strokeStyle = '#5d554b'; ctx.lineWidth = 4;
    ctx.beginPath();
    let pen = false;
    for (let k = 0; k <= n; k++) {
      const [x, y] = pts[k % n];
      if (city.inWater(x, y, 1)) { pen = false; continue; }
      pen ? ctx.lineTo(x, y) : ctx.moveTo(x, y); pen = true;
    }
    ctx.stroke();
    ctx.fillStyle = '#5d554b';
    pts.forEach(([x, y], k) => { if (k % 6 === 0 && !city.inWater(x, y, 1)) { ctx.beginPath(); ctx.arc(x, y, 4.5, 0, 7); ctx.fill(); } });
    for (const g of city.wall.gates) {
      ctx.fillStyle = '#c2a77a';
      ctx.beginPath(); ctx.arc(g.x, g.y, Math.max(5, g.w * 0.7), 0, 7); ctx.fill();
      ctx.fillStyle = '#4a433b';
      const nx = -Math.sin(g.a), ny = Math.cos(g.a), off = Math.max(7, g.w * 0.9);
      ctx.fillRect(g.x + nx * off - 3.5, g.y + ny * off - 3.5, 7, 7);
      ctx.fillRect(g.x - nx * off - 3.5, g.y - ny * off - 3.5, 7, 7);
    }
  }

  if (sel) {
    ctx.strokeStyle = '#ffd54a'; ctx.lineWidth = 3 * px;
    ctx.beginPath();
    if (['round', 'ring'].includes(sel.shape)) ctx.arc(sel.cx, sel.cy, sel.w / 2 + px * 2, 0, 7); else rotRect(ctx, sel.cx, sel.cy, sel.w + px * 4, sel.h + px * 4, sel.rot);
    ctx.stroke();
  }

  // Labels and icons
  const zoom = cam.s / opts.fitS;
  if (zoom > 1.6) {
    const fs = 12 * px;
    for (const b of city.buildings) {
      if (!ICON_TYPES.has(b.type)) continue;
      // A steady-sized icon on a pale badge, so it reads at any zoom.
      const r = 9 * px;
      ctx.fillStyle = 'rgba(250,244,228,0.92)'; ctx.strokeStyle = 'rgba(60,45,30,0.7)'; ctx.lineWidth = px;
      ctx.beginPath(); ctx.arc(b.cx, b.cy, r, 0, 7); ctx.fill(); ctx.stroke();
      ctx.font = `${12 * px}px sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#000';
      ctx.fillText(iconFor(b), b.cx, b.cy + px * 0.5);
      if (zoom > 3.2 && ['tavern', 'inn', 'shop', 'temple', 'keep', 'guildhall', 'barracks', 'mill', 'minehead', 'manor'].includes(b.type)) {
        label(ctx, b.name, b.cx, b.cy + Math.max(b.w, b.h) / 2 + fs * 0.7, fs * 0.85, {});
      }
    }
  }
  for (const e of city.exitRoads) {
    if (!e.names.length) continue;
    const P = e.street.pts, n = P.length;
    const [x, y] = P[Math.max(0, n - 8)];
    const [x2, y2] = P[Math.max(0, n - 12)];
    label(ctx, `to ${e.names.join(' & ')}`, x + (x2 - x) * 0.5, y + (y2 - y) * 0.5 - 10 * px, 12 * px, { serif: true, color: 'rgba(60,45,30,.95)' });
  }
  if (city.ruins) label(ctx, `Ruins of ${city.ruins.name}`, city.ruins.x, city.ruins.y, 13 * px, { serif: true, color: 'rgba(80,65,50,.95)' });
  if (zoom < 3) for (const d of city.districts) label(ctx, d.name, d.x, d.y, 14 * px, { serif: true, color: 'rgba(110,30,25,.9)', halo: 'rgba(244,236,216,.75)' });
}

function drawShape(ctx, b, fill, K, lw) {
  const c = Math.cos(b.rot), s = Math.sin(b.rot), r = Math.min(b.w, b.h) / 2;
  ctx.lineWidth = lw;
  ctx.strokeStyle = 'rgba(40,30,20,.85)';
  ctx.fillStyle = fill;
  switch (b.shape) {
    case 'round': {
      ctx.beginPath(); ctx.arc(b.cx, b.cy, r, 0, 7); ctx.fill(); ctx.stroke();
      // Conical roof: lines to the peak.
      ctx.strokeStyle = 'rgba(0,0,0,.22)';
      ctx.beginPath();
      for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2 + b.rot; ctx.moveTo(b.cx, b.cy); ctx.lineTo(b.cx + Math.cos(a) * r, b.cy + Math.sin(a) * r); }
      ctx.stroke();
      return;
    }
    case 'ring': {
      // Stone circle: standing stones around a grassy ring.
      ctx.fillStyle = '#9fb77a'; ctx.beginPath(); ctx.arc(b.cx, b.cy, r, 0, 7); ctx.fill();
      ctx.fillStyle = '#8b857a';
      for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; ctx.beginPath(); ctx.arc(b.cx + Math.cos(a) * r * 0.85, b.cy + Math.sin(a) * r * 0.85, Math.max(0.8, r * 0.09), 0, 7); ctx.fill(); }
      return;
    }
    case 'dome': {
      ctx.beginPath(); rotRect(ctx, b.cx, b.cy, b.w, b.h, b.rot); ctx.fill(); ctx.stroke();
      const g = ctx.createRadialGradient(b.cx - r * 0.25, b.cy - r * 0.25, r * 0.1, b.cx, b.cy, r * 0.75);
      g.addColorStop(0, '#f3ead8'); g.addColorStop(1, K === undefined ? '#bba' : '#9fb3b8');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(b.cx, b.cy, r * 0.7, 0, 7); ctx.fill(); ctx.stroke();
      return;
    }
    case 'pagoda': case 'tower': {
      ctx.beginPath(); rotRect(ctx, b.cx, b.cy, b.w, b.h, b.rot); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = 'rgba(0,0,0,.3)';
      for (const f of [0.72, 0.46, 0.22]) {
        ctx.beginPath();
        if (b.shape === 'pagoda') rotRect(ctx, b.cx, b.cy, b.w * f, b.h * f, b.rot);
        else rotRect(ctx, b.cx, b.cy, b.w * f, b.h * f, b.rot + Math.PI / 4);
        ctx.stroke();
      }
      return;
    }
    case 'courtyard': {
      ctx.beginPath(); rotRect(ctx, b.cx, b.cy, b.w, b.h, b.rot); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#d9cba8';
      ctx.beginPath(); rotRect(ctx, b.cx, b.cy, b.w * 0.45, b.h * 0.45, b.rot); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.stroke();
      return;
    }
    case 'colonnade': {
      ctx.beginPath(); rotRect(ctx, b.cx, b.cy, b.w, b.h, b.rot); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(90,80,70,.7)';
      const nx = 6, ny = 4;
      for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) {
        if (i > 0 && i < nx && j > 0 && j < ny) continue;
        const u = -b.w / 2 + (b.w * i) / nx, v = -b.h / 2 + (b.h * j) / ny;
        ctx.beginPath(); ctx.arc(b.cx + u * c - v * s, b.cy + u * s + v * c, Math.max(0.5, b.w * 0.025), 0, 7); ctx.fill();
      }
      return;
    }
    default: {
      ctx.beginPath(); rotRect(ctx, b.cx, b.cy, b.w, b.h, b.rot); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = 'rgba(0,0,0,.2)';
      ctx.beginPath();
      if (b.w > b.h) { const l = (b.w - b.h) / 2; ctx.moveTo(b.cx - c * l, b.cy - s * l); ctx.lineTo(b.cx + c * l, b.cy + s * l); }
      else { const l = (b.h - b.w) / 2; ctx.moveTo(b.cx + s * l, b.cy - c * l); ctx.lineTo(b.cx - s * l, b.cy + c * l); }
      ctx.stroke();
      if (b.type === 'temple' || b.type === 'keep') {
        ctx.fillStyle = b.type === 'temple' ? '#b9ad94' : '#5f5c57';
        ctx.beginPath(); rotRect(ctx, b.cx, b.cy, b.w * 0.35, b.h * 0.35, b.rot); ctx.fill();
      }
    }
  }
}

export function cityHit(city, x, y) {
  let best = null, bd = 6;
  for (const b of city.buildings) {
    const c = Math.cos(-b.rot), s = Math.sin(-b.rot);
    const u = (x - b.cx) * c - (y - b.cy) * s, v = (x - b.cx) * s + (y - b.cy) * c;
    const dx = Math.max(Math.abs(u) - b.w / 2, 0), dy = Math.max(Math.abs(v) - b.h / 2, 0);
    const d = Math.hypot(dx, dy);
    if (d < bd) { bd = d; best = b; }
  }
  return best;
}

// A town or village seen from its hex: streets, plazas, walls and building footprints,
// without water, ground or labels (the hex map draws those). Units are metres.
export function drawFootprint(ctx, city, pxPerMetre) {
  const lw = Math.max(0.3, 0.6 / pxPerMetre);
  for (const f of city.fields) {
    ctx.fillStyle = FIELD_COLORS[f.c];
    ctx.globalAlpha = 0.6;
    ctx.beginPath(); rotRect(ctx, f.cx, f.cy, f.w, f.h, f.rot); ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const p of city.plazas) { ctx.fillStyle = PLAZA[p.kind] || PLAZA.market; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill(); }
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  for (const kind of ['main', 'street', 'lane']) {
    if (kind === 'lane' && pxPerMetre < 0.25) continue;
    for (const st of city.streets) {
      if (st.kind !== kind) continue;
      ctx.strokeStyle = st.road ? ROAD[st.road] : STREET[kind];
      ctx.lineWidth = Math.max(st.w, 1.2 / pxPerMetre);
      polyline(ctx, st.pts); ctx.stroke();
    }
  }
  for (const b of city.buildings) {
    if (!b.pen) continue;
    ctx.fillStyle = 'rgba(170,150,105,.55)';
    ctx.beginPath(); ctx.arc(b.pen.x, b.pen.y, b.pen.r, 0, 7); ctx.fill();
  }
  for (const b of city.buildings) {
    const K = CULTURES[b.culture] || CULTURES.hearth;
    drawShape(ctx, b, HOMES.has(b.type) ? roofOf(K, b) : TYPES[b.type].color, K, lw);
  }
  if (city.wall) {
    const pts = city.wall.pts, n = pts.length;
    ctx.strokeStyle = '#5d554b'; ctx.lineWidth = Math.max(3, 1.5 / pxPerMetre);
    ctx.beginPath();
    let pen = false;
    for (let k = 0; k <= n; k++) {
      const [x, y] = pts[k % n];
      if (city.inWater(x, y, 1)) { pen = false; continue; }
      pen ? ctx.lineTo(x, y) : ctx.moveTo(x, y); pen = true;
    }
    ctx.stroke();
  }
}
