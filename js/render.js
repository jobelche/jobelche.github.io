// Drawing the three map levels: world, town, and building floor plan.
import { BIOMES, CORNERS, EDGE_CORNERS, HEX, MAP_W, MAP_H, COLS, ROWS, neighbors } from './world.js';
import { TYPES, WARDS } from './types.js';
import { SHOPS } from './economy.js';

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  const f = (c) => Math.max(0, Math.min(255, Math.round(amt < 0 ? c * (1 + amt) : c + (255 - c) * amt)));
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}

function hexPath(ctx, x, y, size) {
  ctx.moveTo(x + CORNERS[0][0] * size, y + CORNERS[0][1] * size);
  for (let k = 1; k < 6; k++) ctx.lineTo(x + CORNERS[k][0] * size, y + CORNERS[k][1] * size);
  ctx.closePath();
}

function label(ctx, text, x, y, size, opts = {}) {
  ctx.font = `${opts.bold ? '600 ' : ''}${size}px ${opts.serif ? "'IM Fell English SC', serif" : 'Inter, sans-serif'}`;
  ctx.textAlign = opts.align || 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = size * 0.28;
  ctx.strokeStyle = opts.halo || 'rgba(244,236,216,0.9)';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = opts.color || '#2e2419';
  ctx.fillText(text, x, y);
}

// ---------- WORLD ----------
const TERRAIN_SCALE = 2;

export function prerenderWorld(world) {
  const c = document.createElement('canvas');
  c.width = Math.ceil(MAP_W * TERRAIN_SCALE);
  c.height = Math.ceil(MAP_H * TERRAIN_SCALE);
  const ctx = c.getContext('2d');
  ctx.scale(TERRAIN_SCALE, TERRAIN_SCALE);
  for (const h of world.hexes) {
    const b = BIOMES[h.biome];
    const amt = b.water ? h.h * 0.35 : (h.h - 0.3) * -0.35;
    ctx.fillStyle = shade(b.color, amt);
    ctx.beginPath();
    hexPath(ctx, h.x, h.y, HEX + 0.6);
    ctx.fill();
  }
  // Coastline
  ctx.strokeStyle = 'rgba(40,40,30,0.55)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  for (const h of world.hexes) {
    if (h.water) continue;
    neighbors(h.i).forEach((n, d) => {
      if (n >= 0 && world.hexes[n].water) {
        const [a, b] = EDGE_CORNERS[d];
        ctx.moveTo(h.x + CORNERS[a][0] * HEX, h.y + CORNERS[a][1] * HEX);
        ctx.lineTo(h.x + CORNERS[b][0] * HEX, h.y + CORNERS[b][1] * HEX);
      }
    });
  }
  ctx.stroke();
  // Terrain glyphs
  for (const h of world.hexes) {
    if (h.biome === 'mountain' || h.biome === 'snow') {
      ctx.fillStyle = h.biome === 'snow' ? '#ffffff' : '#7a6f62';
      ctx.strokeStyle = '#4b4238';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(h.x - 6, h.y + 4); ctx.lineTo(h.x, h.y - 6); ctx.lineTo(h.x + 6, h.y + 4);
      ctx.fill(); ctx.stroke();
    } else if (h.biome === 'hills') {
      ctx.strokeStyle = '#7d6e48'; ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.arc(h.x - 3, h.y + 2, 4, Math.PI, 0); ctx.arc(h.x + 4, h.y + 3, 3, Math.PI, 0); ctx.stroke();
    } else if (h.biome === 'forest' || h.biome === 'swamp') {
      ctx.fillStyle = h.biome === 'forest' ? '#3d6b33' : '#556b48';
      for (const [dx, dy] of [[-4, 1], [3, -2], [2, 4]]) { ctx.beginPath(); ctx.arc(h.x + dx, h.y + dy, 2.6, 0, 7); ctx.fill(); }
    } else if (h.biome === 'desert') {
      ctx.strokeStyle = '#c4a35f'; ctx.lineWidth = 0.7;
      ctx.beginPath(); ctx.moveTo(h.x - 5, h.y + 1); ctx.quadraticCurveTo(h.x, h.y - 3, h.x + 5, h.y + 1); ctx.stroke();
    }
  }
  return c;
}

export function drawWorld(ctx, world, cam, view, opts) {
  ctx.fillStyle = BIOMES.deep.color;
  ctx.fillRect(-MAP_W, -MAP_H, MAP_W * 3, MAP_H * 3);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(opts.terrain, 0, 0, MAP_W, MAP_H);
  const s = cam.s;
  const px = 1 / s; // one screen pixel in map units

  // Political layer
  if (opts.layer === 'political') {
    ctx.globalAlpha = 0.38;
    for (const h of world.hexes) {
      if (h.realm < 0) continue;
      ctx.fillStyle = world.realms[h.realm].color;
      ctx.beginPath(); hexPath(ctx, h.x, h.y, HEX + 0.5); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  // Realm borders
  ctx.strokeStyle = 'rgba(120,30,30,0.75)';
  ctx.lineWidth = Math.max(1.2, 2 * px);
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  for (const h of world.hexes) {
    if (h.water) continue;
    neighbors(h.i).forEach((n, d) => {
      if (n < 0 || n < h.i) return;
      const o = world.hexes[n];
      if (o.water || o.realm === h.realm) return;
      const [a, b] = EDGE_CORNERS[d];
      ctx.moveTo(h.x + CORNERS[a][0] * HEX, h.y + CORNERS[a][1] * HEX);
      ctx.lineTo(h.x + CORNERS[b][0] * HEX, h.y + CORNERS[b][1] * HEX);
    });
  }
  ctx.stroke();
  ctx.setLineDash([]);

  // Rivers
  ctx.strokeStyle = '#4f86b8';
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const r of world.rivers) {
    for (let k = 1; k < r.length; k++) {
      const a = world.hexes[r[k - 1]], b = world.hexes[r[k]];
      ctx.lineWidth = Math.min(4, 0.8 + k * 0.25);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
  }
  // Roads: local cart tracks solid, long roads between towns faint and dashed.
  for (const r of world.roads) {
    ctx.strokeStyle = r.long ? 'rgba(110,70,40,0.55)' : 'rgba(110,70,40,0.85)';
    ctx.lineWidth = Math.max(0.7, (r.long ? 1.1 : 1.4) * px);
    ctx.setLineDash(r.long ? [5 * px, 4 * px] : []);
    ctx.beginPath();
    r.path.forEach((i, k) => { const h = world.hexes[i]; k ? ctx.lineTo(h.x, h.y) : ctx.moveTo(h.x, h.y); });
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // Home and job target markers
  if (opts.home >= 0) {
    const h = world.hexes[world.settlements[opts.home].hex];
    ctx.strokeStyle = '#2e7d32'; ctx.lineWidth = 3 * px;
    ctx.beginPath(); hexPath(ctx, h.x, h.y, HEX - px); ctx.stroke();
  }

  // Hex grid when zoomed in (the hex crawl layer)
  const hexPx = HEX * s;
  if (hexPx > 9) {
    const vx0 = cam.x - view.w / 2 / s - HEX * 2, vx1 = cam.x + view.w / 2 / s + HEX * 2;
    const vy0 = cam.y - view.h / 2 / s - HEX * 2, vy1 = cam.y + view.h / 2 / s + HEX * 2;
    ctx.strokeStyle = `rgba(40,30,20,${Math.min(0.45, (hexPx - 9) / 30)})`;
    ctx.lineWidth = px;
    ctx.beginPath();
    for (const h of world.hexes) {
      if (h.x < vx0 || h.x > vx1 || h.y < vy0 || h.y > vy1) continue;
      hexPath(ctx, h.x, h.y, HEX);
    }
    ctx.stroke();
    if (hexPx > 28) {
      for (const h of world.hexes) {
        if (h.x < vx0 || h.x > vx1 || h.y < vy0 || h.y > vy1 || h.water) continue;
        label(ctx, `${String(h.col).padStart(2, '0')}${String(h.row).padStart(2, '0')}`, h.x, h.y - HEX * 0.62, 9 * px, { color: 'rgba(46,36,25,.7)', halo: 'rgba(255,255,255,.4)' });
      }
    }
  }

  // Selected hex
  if (opts.selHex >= 0) {
    const h = world.hexes[opts.selHex];
    ctx.strokeStyle = '#ffd54a'; ctx.lineWidth = 3 * px;
    ctx.beginPath(); hexPath(ctx, h.x, h.y, HEX - px); ctx.stroke();
  }

  // Settlements
  const showVillages = s > opts.fitS * 2;
  const showTowns = s > opts.fitS * 1.1;
  for (const st of world.settlements) {
    const h = world.hexes[st.hex];
    const r = { capital: 5, city: 4, town: 3, village: 2, fort: 3 }[st.tier] * Math.max(px * 1.6, 0.9);
    if (st.tier === 'village' && !showVillages && s < opts.fitS * 1.4) continue;
    ctx.fillStyle = st.tier === 'capital' ? '#c0392b' : st.tier === 'city' ? '#2e2419' : '#fff';
    ctx.strokeStyle = '#2e2419'; ctx.lineWidth = Math.max(px, 0.6);
    ctx.beginPath();
    if (st.tier === 'capital') {
      for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + (k * Math.PI) / 5, rr = k % 2 ? r * 0.5 : r * 1.2; ctx.lineTo(h.x + Math.cos(a) * rr, h.y + Math.sin(a) * rr); }
      ctx.closePath();
    } else if (st.tier === 'city') ctx.rect(h.x - r, h.y - r, r * 2, r * 2);
    else if (st.tier === 'fort') { ctx.moveTo(h.x, h.y - r * 1.2); ctx.lineTo(h.x + r, h.y + r * 0.8); ctx.lineTo(h.x - r, h.y + r * 0.8); ctx.closePath(); ctx.fillStyle = '#8a3b1f'; }
    else ctx.arc(h.x, h.y, r, 0, 7);
    ctx.fill(); ctx.stroke();
    const show = st.tier === 'capital' || st.tier === 'city' || ((st.tier === 'town' || st.tier === 'fort') && showTowns) || showVillages;
    if (show) {
      const fs = { capital: 15, city: 13, town: 12, village: 11, fort: 11 }[st.tier] * px;
      label(ctx, st.name, h.x, h.y - r - fs * 0.8, fs, { serif: true, bold: st.tier === 'capital' });
    }
  }

  // Realm names when zoomed out
  if (s < opts.fitS * 2.2) {
    for (const realm of world.realms) {
      let sx = 0, sy = 0, n = 0;
      for (const h of world.hexes) if (h.realm === realm.id) { sx += h.x; sy += h.y; n++; }
      if (!n) continue;
      label(ctx, realm.name.toUpperCase(), sx / n, sy / n + 18 * px, 16 * px, { serif: true, color: 'rgba(110,30,25,0.85)', halo: 'rgba(244,236,216,0.55)' });
    }
  }
}

// ---------- CITY ----------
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

  // Roads leaving town
  ctx.fillStyle = '#bfa478';
  ctx.fillRect(-R * 3, -5, R * 6, 10);
  ctx.fillRect(-5, -R * 3, 10, R * 6);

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
    // Gates where the main streets meet the wall
    for (const a of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      const k = Math.round(((a + 2 * Math.PI) % (2 * Math.PI)) / (2 * Math.PI) * city.wall.length) % city.wall.length;
      const [x, y] = city.wall[k];
      if (city.inWater(x, y, 2)) continue;
      ctx.fillStyle = '#c4aa7d';
      ctx.beginPath(); ctx.arc(x, y, 5.5, 0, 7); ctx.fill();
      ctx.fillStyle = '#4a433b';
      const nx = Math.cos(a) === 0 ? 1 : 0, ny = 1 - nx;
      ctx.fillRect(x + nx * 7 - 3, y + ny * 7 - 3, 6, 6);
      ctx.fillRect(x - nx * 7 - 3, y - ny * 7 - 3, 6, 6);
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

// ---------- BUILDING ----------
const ROOM_COLORS = { Stairs: '#d4c3a0', Kitchen: '#efd8b8', Cellar: '#d6cdbb', Bar: '#e9cfa8', Forge: '#e3c0a6' };

export function drawBuilding(ctx, b, detail, floorIdx, cam, opts) {
  const px = 1 / cam.s;
  ctx.fillStyle = '#d9cfb8';
  ctx.fillRect(-500, -500, 1000, 1000);
  const floor = detail.floors[floorIdx];
  const W = Math.round(b.w * 2) / 2, H = Math.round(b.h * 2) / 2;
  // 5-ft (1.5 m) grid
  ctx.strokeStyle = 'rgba(80,60,40,.12)'; ctx.lineWidth = px;
  ctx.beginPath();
  for (let x = -W / 2 - 6; x <= W / 2 + 6; x += 1.524) { ctx.moveTo(x, -H / 2 - 6); ctx.lineTo(x, H / 2 + 6); }
  for (let y = -H / 2 - 6; y <= H / 2 + 6; y += 1.524) { ctx.moveTo(-W / 2 - 6, y); ctx.lineTo(W / 2 + 6, y); }
  ctx.stroke();
  for (const r of floor.rooms) {
    ctx.fillStyle = ROOM_COLORS[r.label] || '#f3ead6';
    ctx.fillRect(r.x, r.y, r.w, r.h);
    if (opts.selRoom === r) { ctx.fillStyle = 'rgba(255,213,74,.35)'; ctx.fillRect(r.x, r.y, r.w, r.h); }
    if (r.label === 'Stairs') {
      ctx.strokeStyle = 'rgba(60,45,30,.6)'; ctx.lineWidth = 0.08;
      ctx.beginPath();
      const horiz = r.w > r.h;
      for (let k = 0.4; k < (horiz ? r.w : r.h); k += 0.4) {
        if (horiz) { ctx.moveTo(r.x + k, r.y); ctx.lineTo(r.x + k, r.y + r.h); } else { ctx.moveTo(r.x, r.y + k); ctx.lineTo(r.x + r.w, r.y + k); }
      }
      ctx.stroke();
    }
  }
  ctx.strokeStyle = '#3b2f25';
  ctx.lineWidth = 0.18;
  for (const r of floor.rooms) ctx.strokeRect(r.x, r.y, r.w, r.h);
  // Doors: a gap in the middle of each internal wall shared with a neighbour
  ctx.strokeStyle = ROOM_COLORS.Stairs; ctx.lineWidth = 0.3;
  for (const r of floor.rooms) {
    if (r.x + r.w < W / 2 - 0.01) { const y = r.y + r.h / 2; ctx.beginPath(); ctx.moveTo(r.x + r.w, y - 0.45); ctx.lineTo(r.x + r.w, y + 0.45); ctx.stroke(); }
    if (r.y + r.h < H / 2 - 0.01) { const x = r.x + r.w / 2; ctx.beginPath(); ctx.moveTo(x - 0.45, r.y + r.h); ctx.lineTo(x + 0.45, r.y + r.h); ctx.stroke(); }
  }
  ctx.strokeStyle = '#2e2419'; ctx.lineWidth = 0.4;
  ctx.strokeRect(-W / 2, -H / 2, W, H);
  if (floorIdx === 0) { // front door
    ctx.fillStyle = '#8a3b1f';
    ctx.fillRect(-0.6, H / 2 - 0.25, 1.2, 0.5);
  }
  for (const r of floor.rooms) {
    const fs = Math.min(0.9, r.w / (r.label.length * 0.62), r.h / 2.2);
    if (fs * cam.s < 7) continue;
    ctx.font = `${fs}px Inter, sans-serif`;
    ctx.fillStyle = '#3b2f25'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(r.label, r.x + r.w / 2, r.y + r.h / 2);
  }
  // Scale bar
  label(ctx, '▭ = 5 ft', -W / 2, -H / 2 - 1.2, 0.8, { align: 'left' });
}

export function roomHit(detail, floorIdx, x, y) {
  return detail.floors[floorIdx].rooms.find((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) || null;
}
