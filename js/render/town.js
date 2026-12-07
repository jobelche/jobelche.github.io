// Town map: organic streets, lots, water, walls and fields. Local coordinates are in
// metres with the same orientation as the world map (x east, y south).
import { TYPES } from '../places/types.js';
import { SHOPS } from '../rules/economy.js';
import { label } from './common.js';

const GROUND = { desert: '#dcc896', tundra: '#cfd5c6', swamp: '#8fa06f', forest: '#93b06e', snow: '#e8ecee', mountain: '#b9b39f', hills: '#b9bb88' };
const FIELD_COLORS = ['#c9c27a', '#b4c57a', '#d6c58b', '#a8bf6e', '#8f887c'];
const STREET = { main: '#c2a77a', street: '#cdb68f', lane: '#d3bf9a' };
const ROAD = { 'imperial road': '#a39d90', 'long road': '#bfa478', 'cart track': '#c8b48c', 'overgrown imperial road': '#a9b08e' };
const PLAZA = { market: '#dccfae', green: '#8db466', temple: '#d9d0bb', keep: '#c9c2b0', quay: '#cfc4a8' };
const ICON_TYPES = new Set(['tavern', 'inn', 'shop', 'smithy', 'temple', 'keep', 'guildhall', 'bakery', 'fishmonger', 'barracks', 'shrine', 'mill', 'granary', 'woodcutter', 'fisherhut', 'minehead', 'manor']);
const TYPE_ICON = { tavern: '🍺', inn: '🛏️', smithy: '⚒️', temple: '⛪', keep: '🏰', guildhall: '🏛️', bakery: '🍞', fishmonger: '🐟', barracks: '⚖️', shrine: '🕯️', mill: '🌾', granary: '🌾', woodcutter: '🪓', fisherhut: '🐟', minehead: '⛏️', manor: '🏡' };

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
  ctx.fillStyle = GROUND[s.biome] || '#a9bf7d';
  ctx.fillRect(-B * 2, -B * 2, B * 4, B * 4);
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
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill();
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

  // Water: sea or lake, then river, then bridges where streets cross it.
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

  // Buildings
  const sel = opts.selBuilding;
  ctx.lineWidth = Math.max(0.3, 0.7 * px);
  for (const b of city.buildings) {
    ctx.fillStyle = TYPES[b.type].color;
    ctx.strokeStyle = 'rgba(40,30,20,.85)';
    ctx.beginPath(); rotRect(ctx, b.cx, b.cy, b.w, b.h, b.rot); ctx.fill(); ctx.stroke();
    // Roof ridge along the long side
    const c = Math.cos(b.rot), s2 = Math.sin(b.rot);
    ctx.strokeStyle = 'rgba(0,0,0,.2)';
    ctx.beginPath();
    if (b.w > b.h) { const l = (b.w - b.h) / 2; ctx.moveTo(b.cx - c * l, b.cy - s2 * l); ctx.lineTo(b.cx + c * l, b.cy + s2 * l); }
    else { const l = (b.h - b.w) / 2; ctx.moveTo(b.cx + s2 * l, b.cy - c * l); ctx.lineTo(b.cx - s2 * l, b.cy + c * l); }
    ctx.stroke();
    if (b.type === 'temple' || b.type === 'keep') {
      ctx.fillStyle = b.type === 'temple' ? '#b9ad94' : '#5f5c57';
      ctx.beginPath(); rotRect(ctx, b.cx, b.cy, b.w * 0.35, b.h * 0.35, b.rot); ctx.fill();
    }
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
    ctx.beginPath(); rotRect(ctx, sel.cx, sel.cy, sel.w + px * 4, sel.h + px * 4, sel.rot); ctx.stroke();
  }

  // Labels and icons
  const zoom = cam.s / opts.fitS;
  if (zoom > 1.6) {
    const fs = 12 * px;
    for (const b of city.buildings) {
      if (!ICON_TYPES.has(b.type)) continue;
      ctx.font = `${Math.min(14 * px, Math.max(b.w, b.h) * 0.9)}px sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(iconFor(b), b.cx, b.cy);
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
