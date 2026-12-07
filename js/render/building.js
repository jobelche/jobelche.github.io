// Building floor plans on a 5-ft grid.
import { label } from './common.js';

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
  const sectorPath = (r) => {
    ctx.beginPath();
    if (r.a1 - r.a0 >= Math.PI * 2 - 1e-6) { ctx.arc(0, 0, r.r1, 0, Math.PI * 2); if (r.r0 > 0) { ctx.moveTo(r.r0, 0); ctx.arc(0, 0, r.r0, 0, Math.PI * 2, true); } return; }
    ctx.arc(0, 0, r.r1, r.a0, r.a1);
    ctx.arc(0, 0, r.r0, r.a1, r.a0, true);
    ctx.closePath();
  };
  const round = floor.shape === 'round' || floor.shape === 'ring';
  for (const r of floor.rooms) {
    ctx.fillStyle = r.court ? '#d9cba8' : r.label === 'Hearth' ? '#e0b98f' : ROOM_COLORS[r.label] || '#f3ead6';
    if (r.kind === 'sector') { sectorPath(r); ctx.fill(); if (opts.selRoom === r) { ctx.fillStyle = 'rgba(255,213,74,.35)'; ctx.fill(); } continue; }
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
  for (const r of floor.rooms) { if (r.kind === 'sector') { sectorPath(r); ctx.stroke(); } else ctx.strokeRect(r.x, r.y, r.w, r.h); }
  if (!round) {
    // Doors: a gap in the middle of each internal wall shared with a neighbour
    ctx.strokeStyle = ROOM_COLORS.Stairs; ctx.lineWidth = 0.3;
    for (const r of floor.rooms) {
      if (r.court) continue;
      if (r.x + r.w < W / 2 - 0.01) { const y = r.y + r.h / 2; ctx.beginPath(); ctx.moveTo(r.x + r.w, y - 0.45); ctx.lineTo(r.x + r.w, y + 0.45); ctx.stroke(); }
      if (r.y + r.h < H / 2 - 0.01) { const x = r.x + r.w / 2; ctx.beginPath(); ctx.moveTo(x - 0.45, r.y + r.h); ctx.lineTo(x + 0.45, r.y + r.h); ctx.stroke(); }
    }
  }
  ctx.strokeStyle = '#2e2419'; ctx.lineWidth = 0.4;
  if (round) { ctx.beginPath(); ctx.arc(0, 0, Math.min(W, H) / 2, 0, Math.PI * 2); ctx.stroke(); } else ctx.strokeRect(-W / 2, -H / 2, W, H);
  if (floorIdx === 0) { // front door
    ctx.fillStyle = '#8a3b1f';
    const dy = round ? Math.min(W, H) / 2 : H / 2;
    ctx.fillRect(-0.6, dy - 0.25, 1.2, 0.5);
  }
  for (const r of floor.rooms) {
    let x = r.x + r.w / 2, y = r.y + r.h / 2, w = r.w, h = r.h;
    if (r.kind === 'sector') {
      const am = (r.a0 + r.a1) / 2, rm = r.r0 > 0 ? (r.r0 + r.r1) / 2 : 0;
      x = Math.cos(am) * rm; y = Math.sin(am) * rm;
      w = r.r0 > 0 ? Math.min(r.r1 - r.r0, (r.a1 - r.a0) * rm) * 1.2 : r.r1 * 1.4; h = w * 0.7;
    }
    const fs = Math.min(0.9, w / (r.label.length * 0.62), h / 2.2);
    if (fs * cam.s < 7) continue;
    ctx.font = `${fs}px Inter, sans-serif`;
    ctx.fillStyle = '#3b2f25'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(r.label, x, y);
  }
  // Scale bar
  label(ctx, '▭ = 5 ft', -W / 2, -H / 2 - 1.2, 0.8, { align: 'left' });
}

export function roomHit(detail, floorIdx, x, y) {
  const rooms = detail.floors[floorIdx].rooms;
  const d = Math.hypot(x, y);
  let a = Math.atan2(y, x);
  for (const r of rooms) {
    if (r.kind !== 'sector') continue;
    if (d < r.r0 || d > r.r1) continue;
    if (r.a1 - r.a0 >= Math.PI * 2 - 1e-6) return r;
    let aa = a;
    while (aa < r.a0) aa += Math.PI * 2;
    while (aa > r.a0 + Math.PI * 2) aa -= Math.PI * 2;
    if (aa <= r.a1) return r;
  }
  return rooms.find((r) => r.kind !== 'sector' && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) || null;
}

