// A single hex in detail: land, rivers, roads, tracks, fields and every place in it.
// Units are miles.
import { HEX_R, inHex } from '../places/hexmap.js';
import { CULTURES } from '../gen/culture.js';
import { label } from './common.js';
import { drawFootprint } from './town.js';
import { landColor, riverColor } from './palette.js';

const M = 1609.34; // metres per mile

const VEG = {
  plains: [176, 188, 128], grass: [150, 180, 110], forest: [96, 136, 84], swamp: [112, 132, 98],
  desert: [222, 202, 150], tundra: [188, 192, 176], hills: [176, 166, 128], mountain: [150, 138, 122],
  snow: [244, 244, 242], beach: [226, 212, 168],
};

export function prerenderHex(hm) {
  const { N, elev, water, biome } = hm;
  const c = document.createElement('canvas');
  c.width = N; c.height = N;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const k = y * N + x;
    let col;
    if (water[k]) {
      const d = Math.min(1, -elev[k] * 2);
      col = [150 - d * 90, 190 - d * 80, 215 - d * 60];
    } else {
      const e = (kk) => (water[kk] ? 0 : elev[kk]);
      const xl = Math.max(0, x - 1), xr = Math.min(N - 1, x + 1), yu = Math.max(0, y - 1), yd = Math.min(N - 1, y + 1);
      const gx = e(y * N + xr) - e(y * N + xl), gy = e(yd * N + x) - e(yu * N + x);
      const lc = landColor(elev[k], hm.rain[k], hm.temp[k], Math.hypot(gx, gy) / (2 * hm.RES) / 12 * 20.8);
      col = lc.c;
      const sh = 1 + (-gx - gy) * 9;
      col = col.map((v) => v * Math.max(0.6, Math.min(1.3, sh)));
      if (lc.forest > 0.35) { const n = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; if (n - Math.floor(n) < 0.22) col = col.map((v) => v * (1 - 0.2 * lc.forest)); }
    }
    img.data[k * 4] = col[0]; img.data[k * 4 + 1] = col[1]; img.data[k * 4 + 2] = col[2]; img.data[k * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function hexOutline(ctx) {
  ctx.beginPath();
  for (let k = 0; k < 6; k++) {
    const a = ((60 * k - 30) * Math.PI) / 180;
    const x = Math.cos(a) * HEX_R, y = Math.sin(a) * HEX_R;
    k ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  }
  ctx.closePath();
}

// Colour, true width (miles) and narrowest width on screen (pixels).
const ROAD = { 'imperial road': ['#8a8478', 0.005, 3], 'long road': ['#9c7a52', 0.004, 2.5], 'cart track': ['#a8875c', 0.003, 2], 'overgrown imperial road': ['#8f957c', 0.003, 1.8] };

export function drawHex(ctx, world, hm, img, cam, opts) {
  const px = 1 / cam.s;
  const { RAD } = hm;
  const back = !!opts.backdrop, skip = opts.skip;
  // On the continent map (phase 'fields' or 'places') the land, rivers and roads are the
  // continent's own; this draws only what the hex adds, in two layers around the roads.
  const phase = opts.phase || null;
  ctx.save();
  if (!phase) {
    ctx.fillStyle = '#e8dcc0';
    ctx.fillRect(-RAD * 3, -RAD * 3, RAD * 6, RAD * 6);
    // Neighbouring land, faded; then this hex at full strength. Behind a town, all of it.
    ctx.imageSmoothingEnabled = true;
    ctx.globalAlpha = back ? 1 : 0.35;
    ctx.drawImage(img, -RAD, -RAD, RAD * 2, RAD * 2);
    ctx.globalAlpha = 1;
    if (back) { ctx.beginPath(); ctx.rect(-RAD, -RAD, RAD * 2, RAD * 2); ctx.clip(); } else { hexOutline(ctx); ctx.clip(); }
    ctx.drawImage(img, -RAD, -RAD, RAD * 2, RAD * 2);
  }
  // What is in view, in miles, so only nearby places are drawn in detail.
  const vw = opts.view ? opts.view.w / 2 / cam.s : RAD, vh = opts.view ? opts.view.h / 2 / cam.s : RAD;
  const inView = (it, pad) => Math.abs(it.x - cam.x) < vw + pad && Math.abs(it.y - cam.y) < vh + pad;
  const pxPerMetre = cam.s / M;

  // Fields: long strips laid out along the roads and tracks leading out of each place,
  // where the land is good; blocks where no road runs. Worked out once per hex, then kept
  // as one shape per colour, since they don't change.
  if (phase !== 'places') {
    const key = (opts.place && pxPerMetre > 0.06 ? 'near' : 'far') + (skip ? ':skip' : '');
    hm._fields = hm._fields || {};
    if (!hm._fields[key]) hm._fields[key] = fieldShapes(hm, skip, key.startsWith('near'));
    for (const [fill, path] of hm._fields[key]) { ctx.fillStyle = fill; ctx.fill(path); }
  }
  if (phase === 'fields') { ctx.restore(); return; }
  // Rivers
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const r of phase ? [] : hm.rivers) {
    ctx.strokeStyle = riverColor(r.w / 0.06);
    ctx.lineWidth = Math.max(r.w, (1.2 + r.w * 40) * px);
    ctx.beginPath(); r.pts.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
  }
  // Tracks and roads
  ctx.strokeStyle = 'rgba(140,105,70,.8)'; ctx.lineWidth = Math.max(0.0015, 1.2 * px);
  ctx.setLineDash([Math.max(0.01, 6 * px), Math.max(0.007, 4 * px)]);
  for (const [a, b] of hm.tracks) { ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); }
  ctx.setLineDash([]);
  for (const r of phase ? [] : hm.roads) {
    const [col, w, minPx] = ROAD[r.kind];
    ctx.strokeStyle = col; ctx.lineWidth = Math.max(w, minPx * px);
    ctx.setLineDash(r.kind === 'overgrown imperial road' ? [Math.max(0.01, 7 * px), Math.max(0.008, 5 * px)] : []);
    ctx.beginPath(); r.pts.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
  }
  ctx.setLineDash([]);

  // Places
  const K = CULTURES[hm.culture] || CULTURES.hearth;
  const roundFolk = K.shapes.rural[0][0] === 'round';
  const sel = opts.sel;
  const house = (x, y, s, round, fill) => {
    ctx.fillStyle = fill; ctx.strokeStyle = 'rgba(40,30,20,.8)'; ctx.lineWidth = Math.max(0.006, 0.6 * px);
    ctx.beginPath();
    if (round) ctx.arc(x, y, s / 2, 0, 7); else ctx.rect(x - s / 2, y - s / 2, s, s * 0.7);
    ctx.fill(); ctx.stroke();
  };
  const drawn = new Set();
  // Close enough to see them: the real town and villages, and each farmstead.
  if (opts.place && pxPerMetre > 0.06) {
    for (const it of hm.items) {
      if (it === skip || !(it.kind === 'main' || it.kind === 'village' || it.kind === 'hamlet' || it.kind === 'estate') || !inView(it, 1)) continue;
      const city = opts.place(it);
      if (!city) continue;
      ctx.save(); ctx.translate(it.x, it.y); ctx.scale(1 / M, 1 / M);
      drawFootprint(ctx, city, pxPerMetre);
      ctx.restore();
      drawn.add(it);
      if (it.kind === 'main' && opts.onFootprint) opts.onFootprint(it.sid);
    }
  }
  if (pxPerMetre > 0.12) {
    for (const it of hm.items) {
      if (it.kind !== 'farm' || !inView(it, 0.3)) continue;
      farmstead(ctx, it, hm.culture);
      drawn.add(it);
    }
  }
  for (const it of hm.items) {
    if (drawn.has(it) || it === skip || (phase && it.kind === 'main')) continue; // the continent map marks the town
    const scale = Math.max(1, 6 * px / 0.06);
    if (it.kind === 'farm') house(it.x, it.y, 0.05 * scale, roundFolk, K.palette.roof);
    else if (it.kind === 'hamlet') for (let k = 0; k < 3; k++) house(it.x + (k - 1) * 0.07 * scale, it.y + ((k % 2) * 0.06) * scale, 0.05 * scale, roundFolk, K.palette.roof);
    else if (it.kind === 'village') {
      for (let k = 0; k < 7; k++) { const a = k * 0.9, r = (k ? 0.06 : 0) * scale; house(it.x + Math.cos(a) * r, it.y + Math.sin(a) * r, 0.045 * scale, roundFolk, K.palette.roof); }
    } else if (it.kind === 'estate') {
      ctx.fillStyle = K.palette.wall; ctx.strokeStyle = '#3b2f25'; ctx.lineWidth = Math.max(0.006, 0.7 * px);
      const s = 0.09 * scale;
      ctx.fillRect(it.x - s / 2, it.y - s / 2, s, s); ctx.strokeRect(it.x - s / 2, it.y - s / 2, s, s);
      ctx.fillStyle = '#d9cba8'; ctx.fillRect(it.x - s / 5, it.y - s / 5, s / 2.5, s / 2.5);
    } else if (it.kind === 'main') {
      const s = world.settlements[it.sid];
      const r = ({ capital: 0.55, city: 0.45, town: 0.32, village: 0.16, fort: 0.12 }[s.tier]) * Math.max(1, scale * 0.4);
      ctx.fillStyle = s.tier === 'fort' ? '#8a6f5a' : '#b0694a';
      ctx.strokeStyle = '#3b2f25'; ctx.lineWidth = Math.max(0.02, 1.2 * px);
      ctx.beginPath(); ctx.arc(it.x, it.y, r, 0, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(60,40,30,.35)';
      for (let k = 0; k < 14; k++) { const a = k * 2.4, rr = r * Math.sqrt((k + 0.5) / 14) * 0.85; ctx.fillRect(it.x + Math.cos(a) * rr - r * 0.07, it.y + Math.sin(a) * rr - r * 0.07, r * 0.14, r * 0.14); }
    } else if (it.kind === 'ruin') {
      const z = 0.09 * scale;
      ctx.strokeStyle = 'rgba(70,60,50,.95)'; ctx.lineWidth = Math.max(0.01, 1.2 * px);
      ctx.beginPath();
      ctx.moveTo(it.x - z, it.y + z * 0.2); ctx.lineTo(it.x - z, it.y - z); ctx.lineTo(it.x + z * 0.2, it.y - z);
      ctx.moveTo(it.x + z * 0.5, it.y - z); ctx.lineTo(it.x + z, it.y - z); ctx.lineTo(it.x + z, it.y + z); ctx.lineTo(it.x - z * 0.4, it.y + z);
      ctx.stroke();
    } else if (it.kind === 'feature' || it.kind === 'landmark') {
      const z = 0.07 * scale;
      ctx.fillStyle = '#7a3b2a';
      ctx.beginPath();
      for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + (k * Math.PI) / 5, rr = k % 2 ? z * 0.45 : z; ctx.lineTo(it.x + Math.cos(a) * rr, it.y + Math.sin(a) * rr); }
      ctx.closePath(); ctx.fill();
    }
    if (sel === it) {
      ctx.strokeStyle = '#ffd54a'; ctx.lineWidth = 3 * px;
      ctx.beginPath(); ctx.arc(it.x, it.y, Math.max(0.15, 10 * px), 0, 7); ctx.stroke();
    }
  }
  ctx.restore();
  // Hex edge
  if (!back && !phase) { ctx.strokeStyle = 'rgba(60,40,25,.85)'; ctx.lineWidth = 2.5 * px; hexOutline(ctx); ctx.stroke(); }

  // Labels: the hex's town, and anything already named by a click.
  for (const it of hm.items) {
    if (it === skip || (phase && it.kind === 'main')) continue;
    let name = null;
    if (it.kind === 'main') name = world.settlements[it.sid].name;
    else if (it.kind === 'ruin') name = `ruins of ${world.ruins[it.ruin].name}`;
    else if (it.kind === 'feature') name = it.data[0];
    else if (it.kind === 'landmark') name = it.data;
    else if (it.name) name = it.name;
    if (!name) continue;
    label(ctx, name, it.x, it.y - Math.max(0.22, 16 * px), (it.kind === 'main' ? 14 : 11) * px, { serif: true, bold: it.kind === 'main' });
  }
  if (back || phase) return;
  // Scale bar: one mile
  const sx = -HEX_R * 0.9, sy = HEX_R * 0.98;
  ctx.fillStyle = '#3b2f25'; ctx.fillRect(sx, sy, 1, 0.05);
  label(ctx, '1 mile', sx + 0.5, sy - 0.18, 10 * px, {});
}

const FIELD = ['rgba(214,198,120,.55)', 'rgba(180,200,110,.5)', 'rgba(200,180,110,.5)', 'rgba(170,186,104,.5)'];
function fieldShapes(hm, skip, near) {
  const paths = FIELD.map(() => new Path2D());
  const quad = (k, cx, cy, a, w, h) => {
    const c = Math.cos(a), s = Math.sin(a), P = paths[k];
    const pts = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([x, y]) => [cx + x * c - y * s, cy + x * s + y * c]);
    P.moveTo(pts[0][0], pts[0][1]); for (let n = 1; n < 4; n++) P.lineTo(pts[n][0], pts[n][1]); P.closePath();
  };
  const ways = hm.roads.map((r) => r.pts).concat(hm.tracks.map(([a, b]) => [a, b]));
  const strips = new Set();
  for (const it of hm.items) {
    if (!['village', 'hamlet', 'estate', 'main'].includes(it.kind) || it === skip) continue;
    const reach = it.kind === 'main' ? 1.6 : it.kind === 'hamlet' ? 0.5 : 0.9;
    let h = 0;
    for (const ch of String(it.seed || it.sid)) h = (h * 31 + ch.charCodeAt(0)) | 0;
    let drew = 0;
    for (const w of ways) {
      for (let k = 1; k < w.length; k++) {
        const [ax, ay] = w[k - 1], [bx, by] = w[k];
        if (Math.min(Math.hypot(ax - it.x, ay - it.y), Math.hypot(bx - it.x, by - it.y)) > reach + Math.hypot(bx - ax, by - ay)) continue;
        const L = Math.hypot(bx - ax, by - ay);
        if (L < 1e-6) continue;
        const ux = (bx - ax) / L, uy = (by - ay) / L;
        for (let t = 0; t < L; t += 0.09) {
          const x = ax + ux * t, y = ay + uy * t, d = Math.hypot(x - it.x, y - it.y);
          if (d > reach || d < (it.kind === 'main' ? 0.35 : 0.08)) continue;
          for (const side of [-1, 1]) {
            const len = 0.12 + (((h + Math.round(t * 50) + side) & 7) / 7) * 0.2;
            const cx = x - uy * side * (len / 2 + 0.02), cy = y + ux * side * (len / 2 + 0.02);
            if (hm.isWet(cx, cy)) continue;
            quad((h + Math.round(t * 11) + (side > 0 ? 1 : 0)) & 3, cx, cy, Math.atan2(uy, ux), 0.08, len);
            drew++;
          }
        }
      }
    }
    if (drew > 4) strips.add(it);
  }
  for (const it of hm.items) {
    if (strips.has(it)) continue;
    if (!['village', 'hamlet', 'estate', 'main'].includes(it.kind) || it === skip) continue;
    if (near && it.kind !== 'main') continue; // the real village has its own fields
    const R = it.kind === 'main' ? 1.3 : it.kind === 'hamlet' ? 0.35 : 0.75;
    const n = it.kind === 'hamlet' ? 6 : 18;
    for (let k = 0; k < n; k++) {
      const a = (k * 2.399) % (Math.PI * 2), r = R * (0.35 + ((k * 37) % 10) / 15);
      const x = it.x + Math.cos(a) * r, y = it.y + Math.sin(a) * r;
      if (hm.isWet(x, y)) continue;
      quad(k % 3, x, y, a, 0.24, 0.16);
    }
  }
  return FIELD.map((f, k) => [f, paths[k]]);
}

// A single farmstead: house, barn and yard, laid out by the farm's own seed.
function farmstead(ctx, it, culture) {
  let h = 0;
  for (const ch of it.seed) h = (h * 31 + ch.charCodeAt(0)) | 0;
  const r = (k) => (((h >>> (k * 3)) & 63) / 63);
  const rot = r(1) * Math.PI;
  const K = CULTURES[culture] || CULTURES.hearth, round = K.shapes.rural[0][0] === 'round';
  ctx.save(); ctx.translate(it.x, it.y); ctx.rotate(rot); ctx.scale(1 / M, 1 / M);
  ctx.fillStyle = 'rgba(190,170,120,.6)'; ctx.fillRect(-18, -14, 36, 28); // yard
  ctx.strokeStyle = 'rgba(40,30,20,.8)'; ctx.lineWidth = 0.8;
  ctx.fillStyle = K.palette.roof;
  ctx.beginPath();
  if (round) ctx.arc(-6, -3, 6, 0, 7); else ctx.rect(-14, -9, 14, 9);
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#8a6f5a'; ctx.beginPath(); ctx.rect(3 + r(2) * 4, -8, 12, 16); ctx.fill(); ctx.stroke(); // barn
  ctx.restore();
}

export function hexHit(hm, x, y, px) {
  let best = null, bd = Math.max(0.2, 14 * px);
  for (const it of hm.items) {
    const d = Math.hypot(it.x - x, it.y - y) - (it.kind === 'main' ? 0.3 : 0);
    if (d < bd) { bd = d; best = it; }
  }
  return best;
}
