// World map: a physical map (shaded relief, vegetation, sea depth, rivers), with the
// hex grid appearing only as you zoom in, and fog over what nobody has mapped.
import { CORNERS, EDGE_CORNERS, HEX, MAP_W, MAP_H, neighbors, hexAt } from '../gen/hexgrid.js';
import { cellBiome } from '../gen/terrain.js';
import { hexPath, label } from './common.js';

const RES = 2; // offscreen pixels per map unit for the relief image

// Physical-map palette (lowland → highland) and vegetation tints.
const VEG = {
  plains: [176, 188, 128], grass: [150, 180, 110], forest: [96, 136, 84], swamp: [112, 132, 98],
  desert: [222, 202, 150], tundra: [188, 192, 176], hills: [176, 166, 128], mountain: [150, 138, 122],
  snow: [244, 244, 242], beach: [226, 212, 168],
};
const PARCHMENT = [232, 220, 192];

export function prerenderWorld(world) {
  const T = world.terrain;
  const { W, H, CS } = T;
  // 1. Relief image at raster resolution.
  const small = document.createElement('canvas');
  small.width = W; small.height = H;
  const sctx = small.getContext('2d');
  const img = sctx.createImageData(W, H);
  const e = (k) => (T.water[k] && !T.lake[k] ? 0 : T.elev[k]);
  // The sea is painted from a smoothed depth, so the eroded ridges left below sea level
  // don't show through the water. Only carved canyons (deeper than their surroundings)
  // are kept, as faint darker lines.
  const N = W * H, depth = new Float32Array(N), smooth = new Float32Array(N), tmpd = new Float32Array(N);
  for (let k = 0; k < N; k++) depth[k] = T.water[k] && !T.lake[k] ? Math.max(0, -T.elev[k]) : 0;
  smooth.set(depth);
  const BR = Math.max(2, Math.round(8 / CS));
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < H; y++) {
      let acc = 0;
      for (let x = -BR; x <= BR; x++) acc += smooth[y * W + Math.max(0, Math.min(W - 1, x))];
      for (let x = 0; x < W; x++) {
        tmpd[y * W + x] = acc / (2 * BR + 1);
        acc += smooth[y * W + Math.min(W - 1, x + BR + 1)] - smooth[y * W + Math.max(0, x - BR)];
      }
    }
    for (let x = 0; x < W; x++) {
      let acc = 0;
      for (let y = -BR; y <= BR; y++) acc += tmpd[Math.max(0, Math.min(H - 1, y)) * W + x];
      for (let y = 0; y < H; y++) {
        smooth[y * W + x] = acc / (2 * BR + 1);
        acc += tmpd[Math.min(H - 1, y + BR + 1) * W + x] - tmpd[Math.max(0, y - BR) * W + x];
      }
    }
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const k = y * W + x;
    let c;
    // Hillshade from the northwest, used on land and (faintly) on the sea floor.
    const xl = Math.max(0, x - 1), xr = Math.min(W - 1, x + 1), yu = Math.max(0, y - 1), yd = Math.min(H - 1, y + 1);
    if (T.lake[k]) c = [110, 160, 196];
    else if (T.water[k]) {
      const d = Math.min(1, smooth[k] * 1.6);
      c = [Math.round(168 - d * 118), Math.round(205 - d * 118), Math.round(222 - d * 92)];
      const canyon = Math.max(0, depth[k] - smooth[k]); // only what is deeper than around it
      c = c.map((v) => v * (1 - Math.min(0.18, canyon * 0.9)));
    } else {
      const el = T.elev[k];
      const b = cellBiome(el, T.rain[k], T.temp[k]);
      c = VEG[b].slice();
      // Lighten and brown with height, like a physical atlas.
      if (b !== 'snow') {
        const hh = Math.min(1, el * 1.3);
        c = c.map((v, j) => v + ([200, 185, 150][j] - v) * hh * 0.45);
      }
      const sx = e(y * W + xr) - e(y * W + xl), sy = e(yd * W + x) - e(yu * W + x);
      const s = 1 + (-sx - sy) * 5.5;
      c = c.map((v) => v * Math.max(0.55, Math.min(1.3, s)));
    }
    img.data[k * 4] = c[0]; img.data[k * 4 + 1] = c[1]; img.data[k * 4 + 2] = c[2]; img.data[k * 4 + 3] = 255;
  }
  sctx.putImageData(img, 0, 0);

  // 2. Scale up smoothly onto the big map canvas.
  const big = document.createElement('canvas');
  big.width = Math.ceil(MAP_W * RES); big.height = Math.ceil(MAP_H * RES);
  const ctx = big.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(small, 0, 0, W * CS * RES, H * CS * RES);
  ctx.scale(RES, RES);

  // 3. Coastline by marching squares on the water mask.
  const wet = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? 1 : T.water[y * W + x] ? 1 : 0);
  ctx.strokeStyle = 'rgba(52,62,58,0.75)';
  ctx.lineWidth = 0.9;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let y = -1; y < H; y++) for (let x = -1; x < W; x++) {
    const a = wet(x, y), b = wet(x + 1, y), c = wet(x + 1, y + 1), d = wet(x, y + 1);
    const code = a * 8 + b * 4 + c * 2 + d;
    if (code === 0 || code === 15) continue;
    const px = (x + 0.5) * CS, py = (y + 0.5) * CS, hs = CS / 2;
    const T_ = [px + hs, py], R_ = [px + CS, py + hs], B_ = [px + hs, py + CS], L_ = [px, py + hs];
    const segs = {
      1: [[L_, B_]], 2: [[B_, R_]], 3: [[L_, R_]], 4: [[T_, R_]], 5: [[L_, T_], [B_, R_]], 6: [[T_, B_]], 7: [[L_, T_]],
      8: [[L_, T_]], 9: [[T_, B_]], 10: [[T_, R_], [L_, B_]], 11: [[T_, R_]], 12: [[L_, R_]], 13: [[B_, R_]], 14: [[L_, B_]],
    }[code];
    for (const [p, q] of segs) { ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); }
  }
  ctx.stroke();

  // 4. Rivers, widening downstream.
  ctx.strokeStyle = '#4c80b0';
  ctx.lineCap = 'round';
  for (const [x1, y1, x2, y2, a] of T.rivers) {
    ctx.lineWidth = Math.min(3.2, 0.5 + Math.sqrt(a) * 0.35);
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  }
  return big;
}

// Fog of war: parchment where knowledge is thin. Drawn small and scaled up so it is soft.
export function prerenderFog(world) {
  const FS = 4; // map units per fog pixel
  const fw = Math.ceil(MAP_W / FS), fh = Math.ceil(MAP_H / FS);
  const alpha = new Float32Array(fw * fh);
  for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) {
    const i = hexAt((x + 0.5) * FS, (y + 0.5) * FS);
    const k = i >= 0 ? world.hexes[i].know : 0;
    // Smoothstep: clear above ~0.5 knowledge, solid parchment below ~0.05.
    const t = Math.max(0, Math.min(1, (k - 0.05) / 0.45));
    alpha[y * fw + x] = 1 - t * t * (3 - 2 * t);
  }
  // Two box-blur passes so the edge of the known world feathers out.
  const tmp = new Float32Array(fw * fh);
  const R = 5;
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < fh; y++) {
      let acc = 0;
      for (let x = -R; x <= R; x++) acc += alpha[y * fw + Math.max(0, Math.min(fw - 1, x))];
      for (let x = 0; x < fw; x++) {
        tmp[y * fw + x] = acc / (2 * R + 1);
        acc += alpha[y * fw + Math.min(fw - 1, x + R + 1)] - alpha[y * fw + Math.max(0, x - R)];
      }
    }
    for (let x = 0; x < fw; x++) {
      let acc = 0;
      for (let y = -R; y <= R; y++) acc += tmp[Math.max(0, Math.min(fh - 1, y)) * fw + x];
      for (let y = 0; y < fh; y++) {
        alpha[y * fw + x] = acc / (2 * R + 1);
        acc += tmp[Math.min(fh - 1, y + R + 1) * fw + x] - tmp[Math.max(0, y - R) * fw + x];
      }
    }
  }
  const c = document.createElement('canvas');
  c.width = fw; c.height = fh;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(fw, fh);
  for (let i = 0; i < fw * fh; i++) {
    img.data[i * 4] = PARCHMENT[0]; img.data[i * 4 + 1] = PARCHMENT[1]; img.data[i * 4 + 2] = PARCHMENT[2];
    img.data[i * 4 + 3] = Math.round(Math.min(1, alpha[i] * 1.08) * 255);
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

export function drawWorld(ctx, world, cam, view, opts) {
  const s = cam.s, px = 1 / s;
  ctx.fillStyle = `rgb(${PARCHMENT.join(',')})`;
  ctx.fillRect(-MAP_W, -MAP_H, MAP_W * 3, MAP_H * 3);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(opts.terrain, 0, 0, MAP_W, MAP_H);

  // Political layer
  if (opts.layer === 'political') {
    ctx.globalAlpha = 0.32;
    for (const h of world.hexes) {
      if (h.realm < 0 || h.water) continue;
      ctx.fillStyle = world.realms[h.realm].color;
      ctx.beginPath(); hexPath(ctx, h.x, h.y, HEX + 0.5); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  // Peoples: each hex tinted by its blend of cultures
  if (opts.layer === 'culture') {
    const hexRGB = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
    ctx.globalAlpha = 0.5;
    for (const h of world.hexes) {
      if (h.water || !h.cultureMix || !h.cultureMix.length) continue;
      const rgb = [0, 0, 0];
      for (const [c, w] of h.cultureMix) { const v = hexRGB(opts.cultureColors[c] || '#888888'); rgb[0] += v[0] * w; rgb[1] += v[1] * w; rgb[2] += v[2] * w; }
      ctx.fillStyle = `rgb(${rgb.map(Math.round).join(',')})`;
      ctx.beginPath(); hexPath(ctx, h.x, h.y, HEX + 0.5); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  // Province borders, faint and dotted, when the political layer is on or when zoomed in
  if (opts.layer === 'political' || s > opts.fitS * 1.8) {
    ctx.strokeStyle = 'rgba(120,30,30,0.4)';
    ctx.lineWidth = Math.max(0.6, px);
    ctx.setLineDash([1.5 * px + 1, 3 * px + 1.5]);
    ctx.beginPath();
    for (const h of world.hexes) {
      if (h.water || h.province < 0) continue;
      neighbors(h.i).forEach((n, d) => {
        if (n < 0 || n < h.i) return;
        const o = world.hexes[n];
        if (o.water || o.province < 0 || o.province === h.province || o.realm !== h.realm) return;
        const [a, b] = EDGE_CORNERS[d];
        ctx.moveTo(h.x + CORNERS[a][0] * HEX, h.y + CORNERS[a][1] * HEX);
        ctx.lineTo(h.x + CORNERS[b][0] * HEX, h.y + CORNERS[b][1] * HEX);
      });
    }
    ctx.stroke();
    ctx.setLineDash([]);
  }
  // Realm borders
  ctx.strokeStyle = 'rgba(120,30,30,0.7)';
  ctx.lineWidth = Math.max(1, 1.8 * px);
  ctx.setLineDash([4 * px + 2, 3 * px + 1.5]);
  ctx.beginPath();
  for (const h of world.hexes) {
    if (h.water || h.realm < 0) continue;
    neighbors(h.i).forEach((n, d) => {
      if (n < 0 || n < h.i) return;
      const o = world.hexes[n];
      if (o.water || o.realm === h.realm || o.realm < 0) return;
      const [a, b] = EDGE_CORNERS[d];
      ctx.moveTo(h.x + CORNERS[a][0] * HEX, h.y + CORNERS[a][1] * HEX);
      ctx.lineTo(h.x + CORNERS[b][0] * HEX, h.y + CORNERS[b][1] * HEX);
    });
  }
  ctx.stroke();
  ctx.setLineDash([]);

  // Roads: ancient paved roads (grey, dotted where overgrown), cart tracks solid brown,
  // long roads between towns faint and dashed.
  for (const r of world.roads) {
    if (r.ancient) {
      ctx.strokeStyle = r.kept ? 'rgba(70,64,58,0.85)' : 'rgba(90,80,70,0.5)';
      ctx.lineWidth = Math.max(0.9, (r.kept ? 2 : 1.4) * px);
      ctx.setLineDash(r.kept ? [] : [1.5 * px, 3 * px]);
    } else {
      ctx.strokeStyle = r.long ? 'rgba(110,70,40,0.55)' : 'rgba(110,70,40,0.85)';
      ctx.lineWidth = Math.max(0.7, (r.long ? 1.1 : 1.4) * px);
      ctx.setLineDash(r.long ? [5 * px, 4 * px] : []);
    }
    ctx.beginPath();
    r.path.forEach((i, k) => { const h = world.hexes[i]; k ? ctx.lineTo(h.x, h.y) : ctx.moveTo(h.x, h.y); });
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // Ruins: broken walls, drawn under the fog so remote ones fade with everything else.
  for (const r of world.ruins) {
    const h = world.hexes[r.hex];
    const z = Math.max(px * 4, 2.2);
    ctx.strokeStyle = 'rgba(70,60,50,0.9)'; ctx.lineWidth = Math.max(px * 1.2, 0.5);
    ctx.beginPath();
    ctx.moveTo(h.x - z, h.y + z * 0.2); ctx.lineTo(h.x - z, h.y - z); ctx.lineTo(h.x + z * 0.2, h.y - z);
    ctx.moveTo(h.x + z * 0.5, h.y - z); ctx.lineTo(h.x + z, h.y - z); ctx.lineTo(h.x + z, h.y + z); ctx.lineTo(h.x - z * 0.4, h.y + z);
    ctx.stroke();
    if (s > opts.fitS * 2.6 && h.know >= 0.15) label(ctx, `ruins of ${r.name}`, h.x, h.y + z + 9 * px, 10 * px, { serif: true, color: 'rgba(80,65,50,.85)' });
  }

  // Fog over the unknown
  ctx.drawImage(opts.fog, 0, 0, MAP_W, MAP_H);

  // Hex grid, only when zoomed in
  const hexPx = HEX * s;
  if (hexPx > 13) {
    const vx0 = cam.x - view.w / 2 / s - HEX * 2, vx1 = cam.x + view.w / 2 / s + HEX * 2;
    const vy0 = cam.y - view.h / 2 / s - HEX * 2, vy1 = cam.y + view.h / 2 / s + HEX * 2;
    const vis = (h) => h.x >= vx0 && h.x <= vx1 && h.y >= vy0 && h.y <= vy1;
    ctx.strokeStyle = `rgba(40,30,20,${Math.min(0.4, (hexPx - 13) / 30)})`;
    ctx.lineWidth = px;
    ctx.beginPath();
    for (const h of world.hexes) if (vis(h)) hexPath(ctx, h.x, h.y, HEX);
    ctx.stroke();
    if (hexPx > 30) {
      for (const h of world.hexes) {
        if (!vis(h) || (h.water && h.know < 0.15)) continue;
        label(ctx, `${String(h.col).padStart(2, '0')}${String(h.row).padStart(2, '0')}`, h.x, h.y - HEX * 0.62, 9 * px, { color: 'rgba(46,36,25,.7)', halo: 'rgba(255,255,255,.35)' });
      }
    }
  }

  if (opts.home >= 0) {
    const h = world.hexes[world.settlements[opts.home].hex];
    ctx.strokeStyle = '#2e7d32'; ctx.lineWidth = 3 * px;
    ctx.beginPath(); hexPath(ctx, h.x, h.y, HEX - px); ctx.stroke();
  }
  if (opts.selHex >= 0) {
    const h = world.hexes[opts.selHex];
    ctx.strokeStyle = '#ffd54a'; ctx.lineWidth = 3 * px;
    ctx.beginPath(); hexPath(ctx, h.x, h.y, HEX - px); ctx.stroke();
  }

  // Settlements: hidden in unmapped country, marked uncertain where only rumored.
  const showVillages = s > opts.fitS * 2;
  const showTowns = s > opts.fitS * 1.1;
  for (const st of world.settlements) {
    const h = world.hexes[st.hex];
    if (h.know < 0.15) continue;
    if (st.tier === 'village' && !showVillages && s < opts.fitS * 1.4) continue;
    const r = { capital: 5, city: 4, town: 3, village: 2, fort: 3 }[st.tier] * Math.max(px * 1.6, 0.9);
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
      label(ctx, h.know < 0.4 ? `${st.name}?` : st.name, h.x, h.y - r - fs * 0.8, fs, { serif: true, bold: st.tier === 'capital', color: h.know < 0.4 ? 'rgba(46,36,25,.6)' : '#2e2419' });
    }
  }

  // Realm names when zoomed out
  if (s < opts.fitS * 2.2) {
    for (const realm of world.realms) {
      let sx = 0, sy = 0, n = 0;
      for (const h of world.hexes) if (h.realm === realm.id && h.know > 0.3) { sx += h.x; sy += h.y; n++; }
      if (!n) continue;
      label(ctx, realm.name.toUpperCase(), sx / n, sy / n + 18 * px, 15 * px, { serif: true, color: 'rgba(110,30,25,0.8)', halo: 'rgba(244,236,216,0.55)' });
    }
  }
}
