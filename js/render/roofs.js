// Drawing buildings: roofs by style pack, and the shapes of temples.
//
// A style pack (data/styles.json) gives a house its roof: the colours it may be, what
// it is covered with ("tex": the marks drawn on it once you are close enough to see
// them) and the shapes of roof and how common each is ("forms": gable, hip, flat, or
// the sweeping tiled roof with turned-up corners). A province shifts the colours a
// shade and favours one form, so two provinces of one people are alike but not the
// same. A temple is drawn in the shape its faith builds (data/temples.json).
import { PACKS } from '../gen/styles.js';
import { theme } from './ink.js';
import { TABLES } from '../gen/tables.js';

const LIGHT = [-0.62, -0.62, 0.48]; // sun from the north-west, fairly high
const INK = 'rgba(40,30,20,.85)', FAINT = 'rgba(40,28,18,.32)';
function hashOf(str) { let h = 0; for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0; return h >>> 0; }
const rgbOf = (hex) => { const n = parseInt(hex.slice(1, 7), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const css = (c) => `rgb(${c.map((v) => Math.max(0, Math.min(255, Math.round(v)))).join(',')})`;
const shadeRgb = (c, amt) => c.map((v) => (amt < 0 ? v * (1 + amt) : v + (255 - v) * amt));
// A colour turned a few degrees round the colour wheel and made lighter or darker.
function tinted([r, g, b], dh, dl) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 510, d = (mx - mn) / 255;
  if (d < 1e-4) return shadeRgb([r, g, b], dl * 2);
  const s = d / (1 - Math.abs(2 * l - 1));
  let h = mx === r ? ((g - b) / (mx - mn)) % 6 : mx === g ? (b - r) / (mx - mn) + 2 : (r - g) / (mx - mn) + 4;
  h = (((h * 60 + dh) % 360) + 360) % 360;
  const L = Math.max(0, Math.min(1, l + dl)), c = (1 - Math.abs(2 * L - 1)) * Math.min(1, s), x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = L - c / 2;
  const [R, G, B] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [(R + m) * 255, (G + m) * 255, (B + m) * 255];
}
const rect = (ctx, cx, cy, w, h, rot) => {
  const c = Math.cos(rot), s = Math.sin(rot);
  ctx.beginPath();
  [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].forEach(([u, v], k) => { const x = cx + u * c - v * s, y = cy + u * s + v * c; k ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
  ctx.closePath();
};

// How one building looks: its pack, its roof colour and the form of its roof. Worked
// out once and kept on the building. `kind` is the colour that marks a special kind of
// building (a tavern, a smithy); its roof is its people's, leaning toward that colour.
// (lean: a colour its roof leans to, and how far: what draws people to its spot, where the
// town's map shows that: render/town.js.)
export function roofLook(b, style, kind, lean = null) {
  const key = b.pack || style.pack;
  if (b._look && b._look.key === key && b._look.tint === style.tint && b._look.lean === (lean ? lean.k : 0)) return b._look;
  const P = PACKS[key] || Object.values(PACKS)[0], h = hashOf(String(b.seed || b.id)), t = style.tint || { h: 0, l: 0 };
  let c = tinted(rgbOf(P.roofs[h % P.roofs.length]), t.h, t.l + (((h >>> 8) & 15) - 7.5) / 110);
  if (kind) { const k = rgbOf(kind); c = c.map((v, i) => v * 0.6 + k[i] * 0.4); }
  if (lean) c = c.map((v, i) => v * (1 - lean.k) + lean.rgb[i] * lean.k);
  const forms = P.forms.map(([f, w], i) => [f, w * (i === (style.bias || 0) % P.forms.length ? 1.6 : 1)]);
  let r = (((h >>> 12) & 1023) / 1024) * forms.reduce((a, [, w]) => a + w, 0), form = forms[0][0];
  for (const [f, w] of forms) { if ((r -= w) <= 0) { form = f; break; } }
  return (b._look = { key, tint: style.tint, lean: lean ? lean.k : 0, P, rgb: c, fill: css(c), form, yard: P.yard });
}

// A pitched roof seen from above: a ridge along the long side (gable), or hips all round;
// each slope shaded by how it faces the sun. Then the marks of what covers it.
function pitched(ctx, b, L, hip, lw, detail, eaves) {
  const c = Math.cos(b.rot), sn = Math.sin(b.rot);
  const long = b.w >= b.h, Lh = (long ? b.w : b.h) / 2, S = (long ? b.h : b.w) / 2, ridge = hip ? Math.max(0, Lh - S) : Lh;
  const ax = long ? c : -sn, ay = long ? sn : c, nx = -ay, ny = ax; // a along the ridge, n across it
  const P = (u, v) => [b.cx + ax * u + nx * v, b.cy + ay * u + ny * v];
  const faces = [{ pts: [P(-Lh, -S), P(Lh, -S), P(ridge, 0), P(-ridge, 0)], n: [-nx, -ny] }, { pts: [P(-Lh, S), P(Lh, S), P(ridge, 0), P(-ridge, 0)], n: [nx, ny] }];
  if (hip) faces.push({ pts: [P(Lh, -S), P(Lh, S), P(ridge, 0)], n: [ax, ay] }, { pts: [P(-Lh, -S), P(-Lh, S), P(-ridge, 0)], n: [-ax, -ay] });
  for (const f of faces) {
    const lit = (f.n[0] * LIGHT[0] + f.n[1] * LIGHT[1]) * 0.7 + LIGHT[2] * 0.5 - 0.24;
    ctx.fillStyle = css(shadeRgb(L.rgb, lit > 0 ? lit * 0.5 : lit * 0.7));
    ctx.beginPath(); f.pts.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.fill();
  }
  const seg = (p, q) => { ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); };
  ctx.strokeStyle = eaves ? 'rgba(40,28,18,.6)' : 'rgba(40,28,18,.35)'; ctx.lineWidth = lw * (eaves ? 1.1 : 0.7);
  ctx.beginPath();
  seg(P(-ridge, 0), P(ridge, 0));
  if (hip) for (const sx of [1, -1]) for (const sy of [1, -1]) seg(P(sx * Lh, sy * S), P(sx * ridge, 0));
  // Turned-up corners: a short tick standing out past each corner of the eaves.
  if (eaves) for (const sx of [1, -1]) for (const sy of [1, -1]) seg(P(sx * Lh, sy * S), P(sx * (Lh + 0.9), sy * (S + 0.9)));
  ctx.stroke();
  if (!detail) return;
  const tex = L.P.tex, h = hashOf(String(b.seed || b.id));
  ctx.strokeStyle = FAINT; ctx.lineWidth = lw * 0.55; ctx.beginPath();
  if (tex === 'course' || tex === 'shingle') {
    // Courses of slate, tile or shingle: lines along the slope, eave to ridge.
    for (const f of tex === 'shingle' ? [0.3, 0.55, 0.8] : [0.36, 0.7]) for (const sy of [1, -1]) { const e = hip ? Lh - S * (1 - f) : Lh; seg(P(-e, sy * S * f), P(e, sy * S * f)); }
    if (tex === 'shingle') for (let u = -Lh + 1.2; u < Lh - 0.6; u += 2.2) for (const sy of [1, -1]) if (!hip || Math.abs(u) < Lh - S * 0.75) seg(P(u, sy * S * 0.55), P(u, sy * S * 0.8));
  } else if (tex === 'roll') {
    // Rolls of pantile: lines running down the slope from the ridge.
    for (let u = -ridge + 0.6; u <= ridge; u += 1.5) for (const sy of [1, -1]) seg(P(u, sy * S * 0.12), P(u, sy * S * 0.94));
  } else if (tex === 'thatch') {
    // Thatch: short strokes down from the ridge and up from the eaves, uneven.
    for (let u = -Lh + 0.8, k = 0; u < Lh - 0.4; u += 1.3, k++) {
      if (hip && Math.abs(u) > Lh - S * 0.6) continue;
      const r = ((h >>> (k % 24)) & 3) / 3, sy = k % 2 ? 1 : -1;
      seg(P(u, sy * S * (0.25 + r * 0.2)), P(u, sy * S * (0.6 + r * 0.3)));
    }
  } else if (tex === 'turf') {
    // Turf: tufts.
    ctx.stroke(); ctx.fillStyle = FAINT; ctx.beginPath();
    for (let u = -Lh + 1, k = 0; u < Lh - 0.5; u += 1.7, k++) { const [x, y] = P(u, (k % 2 ? 1 : -1) * S * (0.3 + (((h >>> (k % 20)) & 7) / 7) * 0.45)); ctx.moveTo(x + 0.3, y); ctx.arc(x, y, 0.3, 0, 7); }
    ctx.fill(); ctx.beginPath();
  }
  ctx.stroke();
}
// A flat roof: a parapet round it, and the hatch or stair-head by which it is reached.
function flat(ctx, b, L, lw, detail) {
  ctx.fillStyle = L.fill; rect(ctx, b.cx, b.cy, b.w, b.h, b.rot); ctx.fill();
  ctx.fillStyle = css(shadeRgb(L.rgb, 0.16)); rect(ctx, b.cx, b.cy, Math.max(0.5, b.w - 1.5), Math.max(0.5, b.h - 1.5), b.rot); ctx.fill();
  ctx.strokeStyle = FAINT; ctx.lineWidth = lw * 0.6; ctx.stroke();
  if (detail) {
    const h = hashOf(String(b.seed || b.id)), c = Math.cos(b.rot), s = Math.sin(b.rot), u = (((h >>> 4) & 7) / 7 - 0.5) * (b.w - 4), v = (((h >>> 9) & 7) / 7 - 0.5) * (b.h - 4);
    ctx.fillStyle = 'rgba(40,28,18,.4)'; rect(ctx, b.cx + u * c - v * s, b.cy + u * s + v * c, 1.4, 1.4, b.rot); ctx.fill();
  }
}
// ---- Where the smoke goes ---------------------------------------------------------------
// A chimney stack, a louvre on the ridge, a hole in the roof, or nothing: by the kind of
// building and its people's way of building (data/setting.json "smoke", with each style
// pack's and each kind of building's own 'smoke'). Settled once for a building by its own
// dice, so it never changes.
const SMOKE = TABLES.setting.smoke, FIRE_OF = Object.fromEntries(TABLES.buildings.map((t) => [t.key, t.smoke || null]));
function smokeOf(b, L) {
  if (b._smoke && b._smoke.key === L.key) return b._smoke.how;
  const fire = FIRE_OF[b.type], S = L.P.smoke || {}, h = hashOf(`${b.seed || b.id}:smoke`), area = b.w * b.h;
  let how = null;
  if (fire) {
    const share = fire === 'fire' ? 1 : fire === 'poor' ? 0 : (S.stack || 0) + (b.households > 1 || area > SMOKE.greater.area ? SMOKE.greater.more : 0);
    if (((h >>> 3) % 1000) / 1000 < share) how = { kind: 'stack', n: area > SMOKE.two && ((h >>> 14) & 1) ? 2 : 1, end: h & 1 ? 1 : -1, side: (h >>> 1) & 1 ? 1 : -1 };
    else if (S.vent) how = { kind: S.vent, end: h & 1 ? 1 : -1, at: (((h >>> 5) & 15) / 15 - 0.5) * 0.5 };
  }
  b._smoke = { key: L.key, how };
  return how;
}
function drawSmoke(ctx, b, L, lw, flatRoof, hip) {
  const how = smokeOf(b, L);
  if (!how) return;
  const c = Math.cos(b.rot), sn = Math.sin(b.rot), long = b.w >= b.h, Lh = (long ? b.w : b.h) / 2, S = (long ? b.h : b.w) / 2;
  const ax = long ? c : -sn, ay = long ? sn : c, nx = -ay, ny = ax, P = (u, v) => [b.cx + ax * u + nx * v, b.cy + ay * u + ny * v];
  const q = Math.min(SMOKE.size, S * 0.55), rot = Math.atan2(ay, ax);
  if (how.kind === 'stack') {
    // (On a gable, at the end of the ridge; on a hipped roof, where the ridge ends; on a
    // flat one, against the parapet at a corner.)
    const ends = how.n > 1 ? [1, -1] : [how.end];
    for (const e of ends) {
      const [x, y] = flatRoof ? P(e * (Lh - q * 0.9), how.side * (S - q * 0.9)) : hip ? P(e * Math.max(0, Lh - S), how.side * q * 0.2) : P(e * (Lh - q * 0.75), 0);
      ctx.fillStyle = css(shadeRgb(L.rgb, 0.34)); ctx.strokeStyle = INK; ctx.lineWidth = lw * 0.8;
      rect(ctx, x, y, q, q, rot); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(30,22,16,.8)'; rect(ctx, x, y, q * 0.42, q * 0.42, rot); ctx.fill();
    }
  } else if (how.kind === 'louvre' && !flatRoof) {
    // A louvre: a little roof of its own astride the ridge.
    const [x, y] = P(how.at * 2 * Math.max(0.5, Lh - S), 0);
    ctx.fillStyle = css(shadeRgb(L.rgb, 0.2)); ctx.strokeStyle = INK; ctx.lineWidth = lw * 0.7;
    rect(ctx, x, y, q * 1.25, q * 0.6, rot); ctx.fill(); ctx.stroke();
    ctx.beginPath(); const p0 = P(how.at * 2 * Math.max(0.5, Lh - S) - q * 0.62, 0), p1 = P(how.at * 2 * Math.max(0.5, Lh - S) + q * 0.62, 0); ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); ctx.stroke();
  } else if (how.kind === 'hole' && !flatRoof) {
    // A smoke hole: a dark spot at the ridge, blackened round its edge.
    const [x, y] = P(how.at * 2 * Math.max(0.5, Lh - S), 0);
    ctx.fillStyle = 'rgba(30,22,16,.28)'; disc(ctx, x, y, q * 0.5); ctx.fill();
    ctx.fillStyle = 'rgba(30,22,16,.8)'; disc(ctx, x, y, q * 0.24); ctx.fill();
  }
}
const outline = (ctx, b, lw) => { ctx.lineWidth = lw; ctx.strokeStyle = INK; rect(ctx, b.cx, b.cy, b.w, b.h, b.rot); ctx.stroke(); };
const disc = (ctx, x, y, r) => { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); };

// One building. L: its look (roofLook). detail: near enough to see what the roof is
// covered with.
export function drawShape(ctx, b, L, lw, detail) {
  const c = Math.cos(b.rot), s = Math.sin(b.rot), r = Math.min(b.w, b.h) / 2, fill = L.fill;
  const at = (u, v) => [b.cx + u * c - v * s, b.cy + u * s + v * c];
  ctx.lineWidth = lw; ctx.strokeStyle = INK; ctx.fillStyle = fill; ctx.setLineDash([]);
  switch (b.shape) {
    case 'round': {
      const how = L.P.round;
      if (how === 'flat') { disc(ctx, b.cx, b.cy, r); ctx.fill(); ctx.stroke(); ctx.fillStyle = css(shadeRgb(L.rgb, 0.16)); disc(ctx, b.cx, b.cy, Math.max(0.4, r - 0.8)); ctx.fill(); return; }
      // (A shaded cone in colour; in ink a plain wash, since a blend of colours cannot be
      // turned to ink by the pen.)
      if (!theme.ink) {
        const g = ctx.createLinearGradient(b.cx - r * 0.7, b.cy - r * 0.7, b.cx + r * 0.7, b.cy + r * 0.7);
        g.addColorStop(0, css(shadeRgb(L.rgb, 0.22))); g.addColorStop(1, css(shadeRgb(L.rgb, -0.28)));
        ctx.fillStyle = g;
      }
      disc(ctx, b.cx, b.cy, r); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = 'rgba(0,0,0,.22)'; ctx.beginPath();
      if (how === 'tent') {
        // A felt tent: the smoke-ring at the crown, and the ropes that bind the felts.
        ctx.moveTo(b.cx + r * 0.26, b.cy); ctx.arc(b.cx, b.cy, r * 0.26, 0, 7); ctx.moveTo(b.cx + r * 0.7, b.cy); ctx.arc(b.cx, b.cy, r * 0.7, 0, 7);
        for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2 + b.rot; ctx.moveTo(b.cx + Math.cos(a) * r * 0.26, b.cy + Math.sin(a) * r * 0.26); ctx.lineTo(b.cx + Math.cos(a) * r, b.cy + Math.sin(a) * r); }
      } else for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2 + b.rot; ctx.moveTo(b.cx, b.cy); ctx.lineTo(b.cx + Math.cos(a) * r, b.cy + Math.sin(a) * r); } // a cone of thatch
      ctx.stroke();
      return;
    }
    case 'ring': case 'grove': {
      // A stone circle, or a holy grove: a ring of stones or of trees round an open green.
      ctx.fillStyle = '#9fb77a'; disc(ctx, b.cx, b.cy, r); ctx.fill();
      const grove = b.shape === 'grove', n = grove ? 9 : 12;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2 + (grove ? 0.3 : 0), x = b.cx + Math.cos(a) * r * 0.8, y = b.cy + Math.sin(a) * r * 0.8;
        ctx.fillStyle = grove ? '#5f8a46' : '#8b857a'; disc(ctx, x, y, grove ? r * 0.24 : Math.max(0.8, r * 0.09)); ctx.fill();
        if (grove) { ctx.lineWidth = lw * 0.7; ctx.stroke(); }
      }
      if (grove) { ctx.fillStyle = '#8b857a'; rect(ctx, b.cx, b.cy, r * 0.34, r * 0.22, 0.4); ctx.fill(); ctx.stroke(); }
      return;
    }
    case 'cairn': {
      // A cairn or a standing stone: a small heap, ringed with offerings.
      ctx.fillStyle = '#9a9488'; disc(ctx, b.cx, b.cy, r * 0.7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#6f6a60'; disc(ctx, b.cx - r * 0.1, b.cy - r * 0.1, r * 0.3); ctx.fill();
      return;
    }
    case 'dome': case 'mound': case 'rotunda': {
      if (b.shape === 'dome') { rect(ctx, b.cx, b.cy, b.w, b.h, b.rot); ctx.fill(); ctx.stroke(); } else if (b.shape === 'mound') {
        // The mound stands on a square terrace with a stair on each side.
        ctx.fillStyle = '#d9d0bb'; rect(ctx, b.cx, b.cy, b.w, b.h, b.rot); ctx.fill(); ctx.stroke();
        ctx.beginPath(); for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const p = at(u * r, v * r), q = at(u * r * 0.74, v * r * 0.74); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); } ctx.stroke();
      } else { ctx.fillStyle = '#d9d0bb'; disc(ctx, b.cx, b.cy, r); ctx.fill(); ctx.stroke(); ctx.fillStyle = 'rgba(90,80,70,.75)'; for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; disc(ctx, b.cx + Math.cos(a) * r * 0.86, b.cy + Math.sin(a) * r * 0.86, Math.max(0.5, r * 0.07)); ctx.fill(); } }
      const R = r * (b.shape === 'mound' ? 0.72 : b.shape === 'rotunda' ? 0.68 : 0.7);
      if (theme.ink) ctx.fillStyle = '#efe8d8'; else {
        const g = ctx.createRadialGradient(b.cx - R * 0.35, b.cy - R * 0.35, R * 0.1, b.cx, b.cy, R);
        g.addColorStop(0, '#f3ead8'); g.addColorStop(1, b.shape === 'mound' ? '#c9bfa6' : '#9fb3b8');
        ctx.fillStyle = g;
      }
      ctx.strokeStyle = INK; disc(ctx, b.cx, b.cy, R); ctx.fill(); ctx.stroke();
      if (theme.ink) { ctx.beginPath(); ctx.arc(b.cx, b.cy, R * 0.62, 0.4, 2.0); ctx.stroke(); } // (the shaded side of the dome)
      if (b.shape === 'rotunda') { ctx.fillStyle = 'rgba(30,25,20,.7)'; disc(ctx, b.cx, b.cy, R * 0.2); ctx.fill(); } // the eye of the dome
      if (b.shape === 'mound') { ctx.fillStyle = '#b9ad94'; disc(ctx, b.cx, b.cy, R * 0.18); ctx.fill(); ctx.stroke(); }
      return;
    }
    case 'pagoda': case 'tower': case 'stepped': {
      // Roofs or terraces one above another, each smaller than the one below.
      const step = b.shape === 'stepped';
      if (step) ctx.fillStyle = '#d2c6a8';
      rect(ctx, b.cx, b.cy, b.w, b.h, b.rot); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = 'rgba(0,0,0,.34)';
      for (const f of step ? [0.78, 0.58, 0.4] : [0.72, 0.46, 0.22]) { rect(ctx, b.cx, b.cy, b.w * f, b.h * f, b.rot + (b.shape === 'tower' ? Math.PI / 4 : 0)); ctx.stroke(); }
      if (step) {
        // The stair up the front, and the little temple on the top.
        ctx.fillStyle = '#b9ad94'; ctx.strokeStyle = INK;
        const [sx, sy] = at(0, b.h * 0.36); rect(ctx, sx, sy, b.w * 0.16, b.h * 0.3, b.rot); ctx.fill(); ctx.stroke();
        ctx.fillStyle = fill; rect(ctx, b.cx, b.cy, b.w * 0.24, b.h * 0.24, b.rot); ctx.fill(); ctx.stroke();
      }
      return;
    }
    case 'courtyard': case 'court': {
      const temple = b.shape === 'court';
      if (L.P.tex === 'flat' || temple) flat(ctx, b, L, lw, false); else pitched(ctx, b, L, true, lw, detail, L.form === 'eaves');
      outline(ctx, b, lw);
      const k = temple ? 0.62 : 0.45;
      ctx.fillStyle = L.yard || '#d9cba8'; rect(ctx, b.cx, b.cy, b.w * k, b.h * k, b.rot); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.stroke();
      if (temple) {
        // The covered hall along one side, and the tower at a corner.
        ctx.fillStyle = css(shadeRgb(L.rgb, -0.12)); ctx.strokeStyle = INK;
        const [hx, hy] = at(0, -b.h * 0.36); rect(ctx, hx, hy, b.w * 0.86, b.h * 0.2, b.rot); ctx.fill(); ctx.stroke();
        const [tx, ty] = at(b.w * 0.42, b.h * 0.42); disc(ctx, tx, ty, Math.max(1.2, r * 0.16)); ctx.fill(); ctx.stroke();
      }
      return;
    }
    case 'colonnade': case 'basilica': case 'pylon': case 'hall': case 'cross': {
      if (b.shape === 'cross') {
        // Four arms and a cupola over the crossing.
        ctx.fillStyle = fill;
        rect(ctx, b.cx, b.cy, b.w, b.h * 0.42, b.rot); ctx.fill(); ctx.stroke();
        rect(ctx, b.cx, b.cy, b.w * 0.42, b.h, b.rot); ctx.fill(); ctx.stroke();
        rect(ctx, b.cx, b.cy, b.w * 0.4, b.h * 0.4, b.rot); ctx.fill();
        ctx.fillStyle = css(shadeRgb(L.rgb, 0.3)); disc(ctx, b.cx, b.cy, r * 0.3); ctx.fill(); ctx.stroke();
        return;
      }
      if (b.shape === 'hall') {
        // A long hall with a second, higher roof over its middle.
        pitched(ctx, b, L, false, lw, detail, false); outline(ctx, b, lw);
        const in2 = { ...b, w: b.w * 0.62, h: b.h * 0.56 };
        pitched(ctx, in2, { ...L, rgb: shadeRgb(L.rgb, 0.1) }, false, lw, false, false); outline(ctx, in2, lw * 0.8);
        return;
      }
      ctx.fillStyle = b.shape === 'colonnade' ? '#d8d0be' : fill;
      rect(ctx, b.cx, b.cy, b.w, b.h, b.rot); ctx.fill(); ctx.stroke();
      if (b.shape === 'colonnade') {
        ctx.fillStyle = 'rgba(90,80,70,.7)';
        const nx = 6, ny = 4;
        for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) {
          if (i > 0 && i < nx && j > 0 && j < ny) continue;
          const [x, y] = at(-b.w / 2 + (b.w * i) / nx, -b.h / 2 + (b.h * j) / ny);
          disc(ctx, x, y, Math.max(0.5, b.w * 0.025)); ctx.fill();
        }
      } else if (b.shape === 'basilica') {
        // The rounded end, the nave's high roof, and the aisles either side.
        const [ax, ay] = at(b.w / 2, 0); ctx.fillStyle = fill; ctx.beginPath(); ctx.arc(ax, ay, b.h * 0.3, b.rot - Math.PI / 2, b.rot + Math.PI / 2); ctx.fill(); ctx.stroke();
        const nave = { ...b, h: b.h * 0.46 }; pitched(ctx, nave, { ...L, rgb: shadeRgb(L.rgb, 0.08) }, false, lw, detail, false); outline(ctx, nave, lw * 0.8);
      } else {
        // Two great towers at the front, then an open court, then the roofed halls.
        ctx.fillStyle = '#e6dcc0'; const [cx2, cy2] = at(-b.w * 0.18, 0); rect(ctx, cx2, cy2, b.w * 0.3, b.h * 0.7, b.rot); ctx.fill(); ctx.strokeStyle = 'rgba(0,0,0,.3)'; ctx.stroke();
        ctx.fillStyle = css(shadeRgb(L.rgb, -0.14)); ctx.strokeStyle = INK;
        for (const v of [-0.27, 0.27]) { const [px, py] = at(-b.w * 0.44, b.h * v); rect(ctx, px, py, b.w * 0.12, b.h * 0.42, b.rot); ctx.fill(); ctx.stroke(); }
        ctx.strokeStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); for (const u of [0.02, 0.2, 0.34]) { const p = at(b.w * u, -b.h / 2), q = at(b.w * u, b.h / 2); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); } ctx.stroke();
      }
      return;
    }
    default: {
      const asp = Math.max(b.w, b.h) / Math.min(b.w, b.h), form = L.form;
      if (form === 'flat') flat(ctx, b, L, lw, detail);
      else pitched(ctx, b, L, form === 'hip' || form === 'eaves' || (form === 'gable' && asp < 1.2), lw, detail, form === 'eaves');
      outline(ctx, b, lw);
      if (detail) drawSmoke(ctx, b, L, lw, form === 'flat', form === 'hip' || form === 'eaves' || (form === 'gable' && asp < 1.2));
      if (b.type === 'keep') { ctx.fillStyle = '#5f5c57'; rect(ctx, b.cx, b.cy, b.w * 0.35, b.h * 0.35, b.rot); ctx.fill(); }
    }
  }
}
// Shapes with no walls to cast a shadow, and those that cast a round one.
export const NO_SHADOW = new Set(['ring', 'grove', 'cairn']);
export const ROUND = new Set(['round', 'ring', 'grove', 'cairn', 'rotunda']);
