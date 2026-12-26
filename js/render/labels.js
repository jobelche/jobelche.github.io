// Map lettering. Every name the map could show is a candidate with a priority; they are
// placed in screen space from most to least important, and any that would overlap one
// already placed is left out, so the map never piles words on words. Realm names, ranges
// and seas are spaced out along their long axis; rivers are lettered along their course.
import { theme, ink, paper } from './ink.js';
import { hexAt } from '../gen/hexgrid.js';

const SERIF = "'IM Fell English SC', 'IM Fell English', Georgia, serif";
const ITALIC = "italic 'IM Fell English', Georgia, serif";

export function drawLabels(ctx, world, cam, view, opts, symbols) {
  const s = cam.s, fit = opts.fitS, z = s / fit;
  const W2 = view.w / 2, H2 = view.h / 2;
  const scr = (x, y) => [(x - cam.x) * s + W2, (y - cam.y) * s + H2];
  // (With the map's edge cleared of hearsay every name is known: render/world.js.)
  const known = (x, y, min = 0.15) => { const i = hexAt(x, y); return i >= 0 && (opts.all || world.hexes[i].know >= min); };
  const C = [];
  const F = world.features || { rivers: [], ranges: [], forests: [], seas: [], lakes: [] };

  // Realms, when zoomed out.
  if (z < 2.2) {
    world._realmShape = world._realmShape || world.realms.map((r) => {
      const hs = world.hexes.filter((h) => h.realm === r.id && h.know > 0.3);
      if (!hs.length) return null;
      let cx = 0, cy = 0;
      for (const h of hs) { cx += h.x; cy += h.y; }
      cx /= hs.length; cy /= hs.length;
      let sxx = 0, syy = 0, sxy = 0;
      for (const h of hs) { const dx = h.x - cx, dy = h.y - cy; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; }
      let a = 0.5 * Math.atan2(2 * sxy, sxx - syy);
      if (Math.abs(a) > 0.35) a = Math.sign(a) * 0.35; // never steeper than about 30 degrees
      // (Other places its name could go, where a town's stands in the middle of it: the
      // country nearest its middle.)
      const members = hs.filter((h, k) => k % 5 === 0).map((h) => [h.x, h.y]).sort((p, q) => Math.hypot(p[0] - cx, p[1] - cy) - Math.hypot(q[0] - cx, q[1] - cy)).slice(0, 26);
      return { members, x: cx, y: cy, a, len: Math.sqrt(sxx / hs.length) * 3 };
    });
    world.realms.forEach((r, k) => {
      const sh = world._realmShape[k];
      if (!sh) return;
      const size = Math.max(12, Math.min(24, sh.len * s * 0.07));
      C.push({ p: 95, area: true, text: r.name.toUpperCase(), x: sh.x, y: sh.y, members: sh.members, home: true, a: sh.a, size, font: SERIF, spacing: 0.32, color: 'rgba(110,32,26,0.78)', maxW: sh.len * s * 1.1 });
    });
  }
  // Seas, bays and lakes.
  for (const f of F.seas) {
    if (f.bay ? z < 1.2 : z > 6) continue;
    if (!known(f.x, f.y, 0.02) && !world.hexes.some((h) => !h.water && h.know > 0.2 && Math.hypot(h.x - f.x, h.y - f.y) < 60)) continue;
    const size = f.bay ? 11 : Math.max(12, Math.min(20, 9 + Math.sqrt(f.size) * 0.6));
    C.push({ p: f.bay ? 68 : 85, area: true, text: f.name, x: f.x, y: f.y, members: f.pts, a: clampA(f.angle), size, font: ITALIC, spacing: f.bay ? 0.08 : 0.25, color: 'rgba(36,74,118,0.82)', halo: 'rgba(210,228,240,0.6)' });
  }
  for (const f of F.lakes) if ((f.tarn ? s > 14 : z > (f.size >= 100 ? 1.5 : f.size >= 30 ? 3 : 6)) && known(f.x, f.y)) C.push({ p: f.size >= 100 ? 55 : 40, text: f.name, x: f.x, y: f.y, a: 0, size: f.size >= 100 ? 10 : 9, font: ITALIC, spacing: 0.05, color: 'rgba(36,74,118,0.85)', halo: 'rgba(210,228,240,0.6)' });
  // Mountains and forests.
  for (const f of F.ranges) {
    if (z > 5 || !(f.pts || [[f.x, f.y]]).some(([x, y]) => known(x, y))) continue;
    C.push({ p: 80, area: true, text: f.name.toUpperCase(), x: f.x, y: f.y, members: f.pts, a: clampA(f.angle), size: Math.max(10, Math.min(15, 8 + Math.sqrt(f.size) * 0.5)), font: SERIF, spacing: 0.3, color: 'rgba(92,66,42,0.88)' });
  }
  for (const f of F.forests) {
    if (z < 1.3 || z > 7 || !(f.pts || [[f.x, f.y]]).some(([x, y]) => known(x, y))) continue;
    C.push({ p: 50, area: true, text: f.name, x: f.x, y: f.y, members: f.pts, a: clampA(f.angle) * 0.5, size: 11, font: ITALIC, spacing: 0.12, color: 'rgba(36,74,36,0.85)' });
  }
  // Rivers, lettered along a fairly straight stretch near the middle of what is in view.
  if (z > 1.2) for (const f of F.rivers) {
    const vis = f.pts.filter(([x, y]) => { const [sx, sy] = scr(x, y); return sx > 30 && sy > 30 && sx < view.w - 30 && sy < view.h - 30 && known(x, y); });
    if (vis.length < 6) continue;
    // Several places along the visible stretch, middle first, each angled to the river there.
    const mid = Math.floor(vis.length / 2), alts = [];
    for (const off of [0, 5, -5, 10, -10, 15, -15]) {
      const k = mid + off;
      if (k < 3 || k > vis.length - 4) continue;
      const p0 = vis[k - 3], p1 = vis[k + 3];
      alts.push({ x: vis[k][0], y: vis[k][1], a: clampA(Math.atan2(p1[1] - p0[1], p1[0] - p0[0])) });
    }
    if (alts.length) C.push({ p: 60, text: f.name, x: alts[0].x, y: alts[0].y, a: alts[0].a, alts, size: 11, font: ITALIC, spacing: 0.06, color: 'rgba(40,86,140,0.95)', halo: 'rgba(235,242,246,0.75)' });
  }
  // Places, from the symbols drawn this frame.
  for (const sy of symbols) {
    const fs = { capital: 15, city: 13, town: 12, village: 10.5, fort: 11 }[sy.st.tier];
    const p = { capital: 100, city: 90, town: 72, fort: 45, village: 32 }[sy.st.tier];
    C.push({ p, text: sy.text, x: sy.x, y: sy.y, a: 0, size: fs, font: `${sy.st.tier === 'capital' ? '600 ' : ''}${fs}px ${SERIF}`, raw: true, spacing: 0, color: sy.faded ? 'rgba(46,36,25,.6)' : '#2e2419', place: sy.r * s + 3 });
  }
  for (const r of world.ruins) {
    if (z < 2.6) continue;
    const h = world.hexes[r.hex];
    if (!opts.all && h.know < 0.15) continue;
    C.push({ p: 20, text: `ruins of ${r.name}`, x: r.x ?? h.x, y: r.y ?? h.y, a: 0, size: 10, font: SERIF, spacing: 0, color: 'rgba(80,65,50,.85)', place: 8 });
  }

  // Place them.
  C.sort((a, b) => b.p - a.p);
  const boxes = [];
  // Names of areas (realms, seas, ranges, woods) may run over symbols, but never over other words.
  const free = (b, area) => b.x0 > -40 && b.y0 > -20 && b.x1 < view.w + 40 && b.y1 < view.h + 20 && !boxes.some((o) => (!area || !o.sym) && b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0);
  for (const sy of symbols) { const [x, y] = scr(sy.x, sy.y), r = sy.r * s; boxes.push({ x0: x - r, y0: y - r, x1: x + r, y1: y + r, sym: true }); }
  ctx.save();
  ctx.setTransform(opts.dpr || 1, 0, 0, opts.dpr || 1, 0, 0);
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  for (const c of C) {
    ctx.font = c.raw ? c.font : `${c.size}px ${c.font.replace(/^italic /, '')}`;
    if (!c.raw && c.font.startsWith('italic')) ctx.font = `italic ${c.size}px ${c.font.replace(/^italic /, '')}`;
    const chars = [...c.text], sp = c.spacing * c.size;
    const widths = chars.map((ch) => ctx.measureText(ch).width);
    const tw = widths.reduce((a, b) => a + b, 0) + sp * (chars.length - 1);
    if (c.maxW && tw > c.maxW * 1.8) continue;
    let spots;
    if (c.alts) {
      // Lettered just to one side of the line, so the river still shows.
      spots = c.alts.map((v) => { const [x, y] = scr(v.x, v.y); return [x - Math.sin(v.a) * -8, y + Math.cos(v.a) * -8, v.a]; });
    } else if (c.place != null) {
      // Places try above, right, left, then below their symbol.
      const [cx0, cy0] = scr(c.x, c.y);
      spots = [[0, -c.place - c.size * 0.6], [c.place + tw / 2 + 2, 0], [-c.place - tw / 2 - 2, 0], [0, c.place + c.size * 0.6]].map(([ox, oy]) => [cx0 + ox, cy0 + oy]);
    } else {
      // Areas: their centre, then the known parts of them nearest the middle of the screen.
      const cand = [[c.x, c.y], ...((c.members || []).filter(([x, y]) => known(x, y, 0.1)))];
      const mx = cam.x, my = cam.y;
      spots = cand.map(([x, y]) => scr(x, y)).filter(([x, y]) => x > 0 && y > 0 && x < view.w && y < view.h)
        .sort((p, q) => (c.home ? 0 : Math.hypot(p[0] - W2, p[1] - H2) - Math.hypot(q[0] - W2, q[1] - H2))).slice(0, c.home ? 27 : 6)
        .map(([x, y]) => [x, y + (c.dy || 0)]);
      if (c.x === cand[0][0] && spots.length === 0) spots = [];
    }
    for (const [x, y, aa] of spots) {
      if (aa != null) c.a = aa;
      const ca = Math.abs(Math.cos(c.a)), sa = Math.abs(Math.sin(c.a));
      const hw = (tw * ca + c.size * sa) / 2 + 2, hh = (tw * sa + c.size * ca) / 2 + 1;
      const box = { x0: x - hw, y0: y - hh, x1: x + hw, y1: y + hh };
      if (!free(box, c.area)) continue;
      boxes.push(box);
      ctx.save();
      ctx.translate(x, y); ctx.rotate(c.a);
      let px = -tw / 2;
      ctx.lineWidth = Math.max(2.5, c.size * 0.28);
      // (In ink all lettering is the one ink, as strong as its colour was, on a halo of paper.)
      ctx.strokeStyle = theme.ink ? paper(0.86) : c.halo || 'rgba(244,236,216,0.82)';
      ctx.fillStyle = theme.ink ? ink(Math.min(1, alphaOf(c.color) + 0.08)) : c.color;
      ctx.textAlign = 'left';
      for (let k = 0; k < chars.length; k++) { ctx.strokeText(chars[k], px, 0); px += widths[k] + sp; }
      px = -tw / 2;
      for (let k = 0; k < chars.length; k++) { ctx.fillText(chars[k], px, 0); px += widths[k] + sp; }
      ctx.restore();
      break;
    }
  }
  ctx.restore();
}

// Lettering is never upside down or steeper than about 40 degrees.
function clampA(a) {
  while (a > Math.PI / 2) a -= Math.PI;
  while (a < -Math.PI / 2) a += Math.PI;
  return Math.max(-0.7, Math.min(0.7, a));
}

// How opaque a colour is: the last number of an rgba(), or 1.
function alphaOf(col) {
  const m = /rgba\([^)]*,\s*([\d.]+)\s*\)/.exec(col || '');
  return m ? +m[1] : 1;
}
