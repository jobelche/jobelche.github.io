// Town map: streets, blocks, walls, water and buildings.
import { TYPES, WARDS } from '../places/types.js';
import { SHOPS } from '../rules/economy.js';
import { label } from './common.js';

const GROUND = { desert: '#dcc896', tundra: '#cfd5c6', swamp: '#8fa06f', forest: '#93b06e', snow: '#e8ecee', mountain: '#b9b39f', hills: '#b9bb88' };
const FIELD_COLORS = ['#c9c27a', '#b4c57a', '#d6c58b', '#a8bf6e', '#8f887c'];
const ICON_TYPES = new Set(['tavern', 'inn', 'shop', 'smithy', 'temple', 'keep', 'guildhall', 'bakery', 'fishmonger', 'barracks', 'shrine', 'mill', 'granary', 'woodcutter', 'fisherhut', 'minehead']);
const TYPE_ICON = { tavern: '🍺', inn: '🛏️', smithy: '⚒️', temple: '⛪', keep: '🏰', guildhall: '🏛️', bakery: '🍞', fishmonger: '🐟', barracks: '⚖️', shrine: '🕯️', mill: '🌾', granary: '🌾', woodcutter: '🪓', fisherhut: '🐟', minehead: '⛏️' };

export function iconFor(b) {
  return b.type === 'shop' ? SHOPS[b.shop].icon : TYPE_ICON[b.type] || '';
}

export function drawCity(ctx, city, cam, view, opts) {
  const s = city.settlement, R = city.R, px = 1 / cam.s;
  ctx.fillStyle = GROUND[s.biome] || '#a9bf7d';
  ctx.fillRect(-R * 6, -R * 6, R * 12, R * 12);
  ctx.save();
  ctx.rotate(city.angle);

  for (const f of city.fields) {
    ctx.fillStyle = FIELD_COLORS[f.c];
    ctx.fillRect(f.x, f.y, f.w, f.h);
    ctx.strokeStyle = 'rgba(90,80,40,.25)'; ctx.lineWidth = 0.6;
    ctx.beginPath();
    if (f.c < 4) for (let k = 3; k < f.h; k += 4) { ctx.moveTo(f.x, f.y + k); ctx.lineTo(f.x + f.w, f.y + k); }
    ctx.stroke();
  }

  // Ruins of an older place beside the town
  if (city.ruins) {
    ctx.strokeStyle = 'rgba(90,82,72,0.9)'; ctx.lineWidth = 1.6;
    for (const w of city.ruins.walls) {
      ctx.fillStyle = 'rgba(150,140,125,0.35)';
      ctx.fillRect(w.x, w.y, w.w, w.h);
      ctx.beginPath();
      // Draw three of four sides, with one broken
      const pts = [[w.x, w.y], [w.x + w.w, w.y], [w.x + w.w, w.y + w.h], [w.x, w.y + w.h], [w.x, w.y]];
      for (let k = 0; k < 4; k++) if (k !== w.broken) { ctx.moveTo(...pts[k]); ctx.lineTo(...pts[k + 1]); }
      ctx.stroke();
    }
  }

  // Roads leaving town: exactly the roads that reach this place on the world map,
  // in the same directions.
  const exits = (s.exits || []).map((e) => {
    const a = e.angle - city.angle;
    const k = ((Math.round((a / (2 * Math.PI)) * city.wall.length) % city.wall.length) + city.wall.length) % city.wall.length;
    return { ...e, a, k, gate: city.wall[k] };
  });
  const ROAD_STYLE = { 'imperial road': ['#a39d90', 11], 'long road': ['#bfa478', 8], 'cart track': ['#c8b48c', 6], 'overgrown imperial road': ['#9aa585', 6] };
  for (const e of exits) {
    const [col, w] = ROAD_STYLE[e.kind];
    const [gx, gy] = e.gate;
    ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineCap = 'round';
    ctx.setLineDash(e.kind === 'overgrown imperial road' ? [6, 5] : []);
    ctx.beginPath();
    ctx.moveTo(gx * 0.85, gy * 0.85);
    const L = R * 3, steps = 12;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps, r = Math.hypot(gx, gy) + (L - Math.hypot(gx, gy)) * t;
      const wob = Math.sin(t * 5 + e.a * 3) * 10 * t;
      ctx.lineTo(Math.cos(e.a) * r - Math.sin(e.a) * wob, Math.sin(e.a) * r + Math.cos(e.a) * wob);
    }
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Streets, clipped to the town outline
  ctx.save();
  ctx.beginPath();
  city.wall.forEach(([x, y], k) => (k ? ctx.lineTo(x * 1.03, y * 1.03) : ctx.moveTo(x * 1.03, y * 1.03)));
  ctx.closePath();
  ctx.clip();
  for (const st of city.streets.vs) { ctx.fillStyle = st.main ? '#c4aa7d' : '#cdb78f'; ctx.fillRect(st.pos - st.w / 2, -R * 2, st.w, R * 4); }
  for (const st of city.streets.hs) { ctx.fillStyle = st.main ? '#c4aa7d' : '#cdb78f'; ctx.fillRect(-R * 2, st.pos - st.w / 2, R * 4, st.w); }
  ctx.restore();

  // Blocks
  for (const b of city.blocks) {
    if (b.kind === 'plaza') ctx.fillStyle = '#dccfae';
    else if (b.kind === 'park' || b.kind === 'green') ctx.fillStyle = '#86ad62';
    else ctx.fillStyle = WARDS[b.ward].tint;
    ctx.fillRect(b.x, b.y, b.w, b.h);
    if (b.kind === 'park' || b.kind === 'green') {
      ctx.fillStyle = '#4f7d3c';
      for (let k = 0; k < 7; k++) {
        const tx = b.x + ((k * 37) % 100) / 100 * b.w, ty = b.y + ((k * 61) % 100) / 100 * b.h;
        ctx.beginPath(); ctx.arc(tx, ty, 2.6, 0, 7); ctx.fill();
      }
    }
  }
  for (const g of city.gardens) {
    ctx.fillStyle = 'rgba(110,150,80,.45)';
    ctx.fillRect(g.x + 0.8, g.y + 0.8, g.w - 1.6, g.h - 1.6);
  }
  // Fountain / well in the square
  ctx.fillStyle = '#7fa6c9'; ctx.strokeStyle = '#6b6257'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(0, 0, s.tier === 'village' ? 2.5 : 5, 0, 7); ctx.fill(); ctx.stroke();

  // Buildings
  const sel = opts.selBuilding;
  for (const b of city.buildings) {
    ctx.fillStyle = TYPES[b.type].color;
    ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.strokeStyle = 'rgba(40,30,20,.85)';
    ctx.lineWidth = Math.max(0.35, 0.8 * px);
    ctx.strokeRect(b.x, b.y, b.w, b.h);
    ctx.strokeStyle = 'rgba(0,0,0,.22)';
    ctx.beginPath();
    if (b.w > b.h) { ctx.moveTo(b.x + b.h / 2, b.y + b.h / 2); ctx.lineTo(b.x + b.w - b.h / 2, b.y + b.h / 2); }
    else { ctx.moveTo(b.x + b.w / 2, b.y + b.w / 2); ctx.lineTo(b.x + b.w / 2, b.y + b.h - b.w / 2); }
    ctx.stroke();
    if (b.type === 'temple' || b.type === 'keep') {
      ctx.fillStyle = b.type === 'temple' ? '#b9ad94' : '#5f5c57';
      ctx.fillRect(b.x + b.w * 0.35, b.y + b.h * 0.35, b.w * 0.3, b.h * 0.3);
    }
  }

  // Water drawn over anything that spilled into it
  if (city.river) {
    ctx.fillStyle = '#5b8fbd';
    ctx.beginPath();
    for (let x = -R * 3; x <= R * 3; x += 4) ctx.lineTo(x, city.riverY(x) - city.river.hw);
    for (let x = R * 3; x >= -R * 3; x -= 4) ctx.lineTo(x, city.riverY(x) + city.river.hw);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#8a6a45';
    for (const st of city.streets.vs) {
      if (!st.main || Math.abs(st.pos) > R * 1.2) continue;
      const y = city.riverY(st.pos);
      ctx.fillRect(st.pos - st.w / 2, y - city.river.hw - 2, st.w, city.river.hw * 2 + 4);
    }
  }
  if (city.walled) {
    ctx.strokeStyle = '#5d554b'; ctx.lineWidth = 4; ctx.lineJoin = 'round';
    ctx.beginPath();
    let pen = false;
    for (const [x, y] of [...city.wall, city.wall[0]]) {
      if (city.inWater(x, y, 2)) { pen = false; continue; }
      pen ? ctx.lineTo(x, y) : ctx.moveTo(x, y); pen = true;
    }
    ctx.stroke();
    ctx.fillStyle = '#5d554b';
    city.wall.forEach(([x, y], k) => { if (k % 8 === 0 && !city.inWater(x, y, 2)) { ctx.beginPath(); ctx.arc(x, y, 4.5, 0, 7); ctx.fill(); } });
    // A gate wherever a road comes in, and nowhere else.
    for (const e of exits) {
      const [x, y] = e.gate;
      ctx.fillStyle = ROAD_STYLE[e.kind][0];
      ctx.beginPath(); ctx.arc(x, y, 6, 0, 7); ctx.fill();
      ctx.fillStyle = '#4a433b';
      const nx = -Math.sin(e.a), ny = Math.cos(e.a);
      ctx.fillRect(x + nx * 8 - 3.5, y + ny * 8 - 3.5, 7, 7);
      ctx.fillRect(x - nx * 8 - 3.5, y - ny * 8 - 3.5, 7, 7);
    }
  }
  if (city.water) {
    const { dx, dy, c } = city.water, L = R * 6, ex = -dy, ey = dx;
    ctx.fillStyle = '#5b8fbd';
    ctx.beginPath();
    ctx.moveTo(dx * c + ex * L, dy * c + ey * L);
    ctx.lineTo(dx * c - ex * L, dy * c - ey * L);
    ctx.lineTo(dx * (c + L) - ex * L, dy * (c + L) - ey * L);
    ctx.lineTo(dx * (c + L) + ex * L, dy * (c + L) + ey * L);
    ctx.fill();
    // Piers
    ctx.fillStyle = '#8a6a45';
    for (const st of (dx ? city.streets.hs : city.streets.vs)) {
      if (Math.abs(st.pos) > R * 0.9 || st.w > 8) continue;
      const along = c - 2;
      if (dx) ctx.fillRect(dx > 0 ? along : -along - 30, st.pos - 2, 30, 4);
      else ctx.fillRect(st.pos - 2, dy > 0 ? along : -along - 30, 4, 30);
    }
  }

  // Selected building outline
  if (sel) {
    ctx.strokeStyle = '#ffd54a'; ctx.lineWidth = 3 * px;
    ctx.strokeRect(sel.x - px * 2, sel.y - px * 2, sel.w + px * 4, sel.h + px * 4);
  }
  ctx.restore();

  // Labels and icons (drawn upright)
  const rot = (x, y) => [x * Math.cos(city.angle) - y * Math.sin(city.angle), x * Math.sin(city.angle) + y * Math.cos(city.angle)];
  const zoom = cam.s / opts.fitS;
  if (zoom > 1.6) {
    const fs = 12 * px;
    for (const b of city.buildings) {
      if (!ICON_TYPES.has(b.type)) continue;
      const [x, y] = rot(b.x + b.w / 2, b.y + b.h / 2);
      ctx.font = `${Math.min(14 * px, Math.max(b.w, b.h) * 0.9)}px sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(iconFor(b), x, y);
      if (zoom > 3.2 && ['tavern', 'inn', 'shop', 'temple', 'keep', 'guildhall', 'barracks', 'mill', 'minehead'].includes(b.type)) {
        label(ctx, b.name, x, y + Math.max(b.w, b.h) / 2 + fs * 0.7, fs * 0.85, {});
      }
    }
  }
  // Where each road goes
  for (const e of exits) {
    if (!e.toNames.length) continue;
    const [gx, gy] = e.gate, r0 = Math.hypot(gx, gy);
    const r = r0 + Math.min(R * 0.9, 60 + R * 0.25);
    const [x, y] = rot(Math.cos(e.a) * r, Math.sin(e.a) * r);
    label(ctx, `to ${e.toNames.join(' & ')}`, x, y, 12 * px, { serif: true, color: 'rgba(60,45,30,.95)' });
  }
  if (city.ruins) {
    const [x, y] = rot(city.ruins.x, city.ruins.y);
    label(ctx, `Ruins of ${city.ruins.name}`, x, y, 13 * px, { serif: true, color: 'rgba(80,65,50,.95)' });
  }
  if (zoom < 3) {
    for (const d of city.districts) {
      const [x, y] = rot(d.x, d.y);
      label(ctx, d.name, x, y, 14 * px, { serif: true, color: 'rgba(110,30,25,.9)', halo: 'rgba(244,236,216,.75)' });
    }
  }
}

export function cityHit(city, wx, wy) {
  const a = city.angle;
  const x = Math.cos(a) * wx + Math.sin(a) * wy, y = -Math.sin(a) * wx + Math.cos(a) * wy;
  let best = null, bd = 6;
  for (const b of city.buildings) {
    const dx = Math.max(b.x - x, 0, x - (b.x + b.w)), dy = Math.max(b.y - y, 0, y - (b.y + b.h));
    const d = Math.hypot(dx, dy);
    if (d < bd) { bd = d; best = b; }
  }
  return best;
}

