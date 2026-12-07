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

