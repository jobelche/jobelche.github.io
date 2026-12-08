// World map: a physical map (shaded relief, vegetation, sea depth, rivers), with the
// hex grid appearing only as you zoom in, and fog over what nobody has mapped.
import { CORNERS, EDGE_CORNERS, HEX, MAP_W, MAP_H, neighbors, hexAt } from '../gen/hexgrid.js';
import { cellBiome } from '../gen/terrain.js';
import { hexPath, label } from './common.js';
import { seaDepthField } from './detailtile.js';
import { landColor, riverColor } from './palette.js';
import { drawLabels } from './labels.js';
import { riverLines } from '../gen/riverlines.js';

// Where roads cross rivers: a bridge on a kept road; on a track or an old overgrown
// road, a ford over a brook, a plank bridge over a middling river, a ferry over a great
// one. Found once.
export function crossings(world) {
  if (world._crossings) return world._crossings;
  const CELL = 8, hash = new Map(), key = (ix, iy) => ix * 8192 + iy;
  for (const r of riverLines(world.terrain, world.seed)) {
    for (let k = 1; k < r.pts.length; k++) {
      const [ax, ay] = r.pts[k - 1], [bx, by] = r.pts[k];
      for (let iy = Math.floor(Math.min(ay, by) / CELL); iy <= Math.floor(Math.max(ay, by) / CELL); iy++)
        for (let ix = Math.floor(Math.min(ax, bx) / CELL); ix <= Math.floor(Math.max(ax, bx) / CELL); ix++) {
          const q = key(ix, iy);
          if (!hash.has(q)) hash.set(q, []);
          hash.get(q).push([ax, ay, bx, by, r]);
        }
    }
  }
  const out = [], seen = new Set();
  const rank = (rd) => (rd.ancient && rd.kept ? 0 : !rd.ancient && rd.long ? 1 : 2);
  for (const rd of world.roads.slice().sort((a, b) => rank(a) - rank(b))) {
    if (!rd.pts) continue;
    for (let k = 1; k < rd.pts.length; k++) {
      const [ax, ay] = rd.pts[k - 1], [bx, by] = rd.pts[k], rx = bx - ax, ry = by - ay;
      for (let iy = Math.floor(Math.min(ay, by) / CELL); iy <= Math.floor(Math.max(ay, by) / CELL); iy++)
        for (let ix = Math.floor(Math.min(ax, bx) / CELL); ix <= Math.floor(Math.max(ax, bx) / CELL); ix++)
          for (const [cx, cy, dx, dy, r] of hash.get(key(ix, iy)) || []) {
            const sx = dx - cx, sy = dy - cy, den = rx * sy - ry * sx;
            if (Math.abs(den) < 1e-9) continue;
            const t = ((cx - ax) * sy - (cy - ay) * sx) / den, u = ((cx - ax) * ry - (cy - ay) * rx) / den;
            if (t < 0 || t >= 1 || u < 0 || u >= 1) continue;
            const x = ax + rx * t, y = ay + ry * t, id = `${Math.round(x * 2)},${Math.round(y * 2)}`;
            if (seen.has(id)) continue; // roads that share a line share the crossing
            seen.add(id);
            const sin = Math.abs(den) / (Math.hypot(rx, ry) * Math.hypot(sx, sy));
            out.push({ x, y, a: Math.atan2(ry, rx), w: r.w, flow: r.a, skew: Math.min(2.5, 1 / Math.max(0.3, sin)), kind: rank(rd) < 2 ? 'bridge' : r.w <= 30 ? 'ford' : r.w <= 120 ? 'bridge' : 'ferry', big: rank(rd) === 0, small: rank(rd) === 2 });
          }
    }
  }
  return (world._crossings = out);
}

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
  const { depth, smooth } = seaDepthField(T);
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
      const sx = e(y * W + xr) - e(y * W + xl), sy = e(yd * W + x) - e(yu * W + x);
      const lc = landColor(el, T.rain[k], T.temp[k], Math.hypot(sx, sy) / (2 * CS));
      c = lc.c;
      const s = 1 + (-sx - sy) * 5.5 * (CS / 4);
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
  ctx.lineCap = 'round';
  for (const [x1, y1, x2, y2, a] of T.rivers) {
    const w = 0.2 + Math.min(2.8, Math.pow(a, 0.6) * 0.25); // brooks a hairline, great rivers bold
    ctx.strokeStyle = riverColor((w - 0.2) / 2.2);
    ctx.lineWidth = w;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  }
  small.width = small.height = 0; // free it now (Safari holds canvas memory until resized)
  return big;
}

// Fog of war: parchment where knowledge is thin, like the blank edge of an old map. Land
// fades to parchment with a little pen hatching near the frontier; sea fades to a pale
// wash. Drawn small and scaled up so it is soft.
export function prerenderFog(world) {
  const FS = 2; // map units per fog pixel
  const T = world.terrain;
  const fw = Math.ceil(MAP_W / FS), fh = Math.ceil(MAP_H / FS);
  const alpha = new Float32Array(fw * fh), sea = new Uint8Array(fw * fh);
  for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) {
    const i = hexAt((x + 0.5) * FS, (y + 0.5) * FS);
    const k = i >= 0 ? world.hexes[i].know : 0;
    const t = Math.max(0, Math.min(1, (k - 0.05) / 0.45));
    alpha[y * fw + x] = 1 - t * t * (3 - 2 * t);
    const cx = Math.min(T.W - 1, Math.floor(((x + 0.5) * FS) / T.CS)), cy = Math.min(T.H - 1, Math.floor(((y + 0.5) * FS) / T.CS));
    sea[y * fw + x] = T.water[cy * T.W + cx] && !T.lake[cy * T.W + cx] ? 1 : 0;
  }
  const tmp = new Float32Array(fw * fh);
  const R = 10;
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
  const WASH = [214, 222, 218];
  for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) {
    const i = y * fw + x, a = Math.min(1, alpha[i] * 1.08);
    // The sea shows as a pale wash only near the known world; deep in the unknown it is
    // plain parchment like the land, so the fog gives no coastline away.
    const far = Math.max(0, Math.min(1, (a - 0.5) / 0.35));
    let col = sea[i] ? WASH.map((v, j) => v + (PARCHMENT[j] - v) * far) : PARCHMENT, aa = a;
    // Faint pen hatching in the band where the known world gives out.
    if (a > 0.35 && a < 0.85 && (x + y) % 9 === 0) { col = col.map((v) => v * 0.86); aa = Math.min(1, a + 0.08); }
    img.data[i * 4] = col[0]; img.data[i * 4 + 1] = col[1]; img.data[i * 4 + 2] = col[2];
    img.data[i * 4 + 3] = Math.round(aa * 255);
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

export function drawWorld(ctx, world, cam, view, opts) {
  const s = cam.s, px = 1 / s;
  const L = { roads: true, borders: true, grid: true, labels: true, political: false, culture: false, ...(opts.layers || {}) };
  ctx.fillStyle = `rgb(${PARCHMENT.join(',')})`;
  ctx.fillRect(-MAP_W, -MAP_H, MAP_W * 3, MAP_H * 3);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(opts.terrain, 0, 0, MAP_W, MAP_H);
  // Close up, redraw what is in view at screen resolution.
  if (opts.detail) opts.detail.draw(ctx, cam, view, opts.dpr || 1);

  // Political layer
  if (L.political) {
    ctx.globalAlpha = 0.14;
    for (const h of world.hexes) {
      if (h.realm < 0 || h.water) continue;
      ctx.fillStyle = world.realms[h.realm].color;
      ctx.beginPath(); hexPath(ctx, h.x, h.y, HEX + 0.5); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  // Peoples: each hex tinted by its blend of cultures
  if (L.culture) {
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
  if (L.borders && (L.political || s > opts.fitS * 1.8)) {
    ctx.strokeStyle = 'rgba(95,70,50,0.35)';
    ctx.lineWidth = Math.max(0.5, 0.8 * px);
    ctx.setLineDash([1 * px + 0.6, 2.5 * px + 1]);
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
  // Realm borders: a ribbon of each realm's colour along the inside of its border, and a
  // thin line on the border itself.
  const rib = Math.min(HEX * 0.42, 7 * px);
  if (L.borders) {
  ctx.lineCap = 'butt';
  ctx.globalAlpha = L.political ? 0.6 : 0.42;
  ctx.lineWidth = rib;
  for (const realm of world.realms) {
    ctx.strokeStyle = realm.color;
    ctx.beginPath();
    for (const h of world.hexes) {
      if (h.water || h.realm !== realm.id) continue;
      neighbors(h.i).forEach((n, d) => {
        const o = n >= 0 ? world.hexes[n] : null;
        if (!o || o.water || o.realm === h.realm) return;
        const [a, b] = EDGE_CORNERS[d];
        const ax = h.x + CORNERS[a][0] * HEX, ay = h.y + CORNERS[a][1] * HEX, bx = h.x + CORNERS[b][0] * HEX, by = h.y + CORNERS[b][1] * HEX;
        const mx = (ax + bx) / 2, my = (ay + by) / 2, L = Math.hypot(h.x - mx, h.y - my) || 1;
        const nx = ((h.x - mx) / L) * rib / 2, ny = ((h.y - my) / L) * rib / 2;
        ctx.moveTo(ax + nx, ay + ny); ctx.lineTo(bx + nx, by + ny);
      });
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(80,40,30,0.75)';
  ctx.lineWidth = Math.max(0.7, 1.1 * px);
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
  }

  // Close enough to see the countryside: each hex's fields under the roads...
  const layer = opts.hexLayer || null;
  if (layer) layer.draw(ctx, 'fields');

  // Roads, along their lines on the land. Main roads are cased (a dark edge with a pale
  // middle), imperial roads grey and paved, overgrown ones dotted, tracks thin and brown.
  const line = (r) => {
    ctx.beginPath();
    if (r.pts) r.pts.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    else r.path.forEach((i, k) => { const h = world.hexes[i]; k ? ctx.lineTo(h.x, h.y) : ctx.moveTo(h.x, h.y); });
  };
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const z = Math.min(1.8, Math.max(1, Math.pow(s / opts.fitS, 0.35)));
  for (const r of L.roads ? world.roads : []) { // tracks and overgrown roads underneath
    if (r.ancient && r.kept) continue;
    if (!r.ancient && r.long) continue;
    if (r.ancient) { ctx.strokeStyle = 'rgba(95,88,78,0.55)'; ctx.lineWidth = 1.1 * px * z; ctx.setLineDash([1.2 * px * z, 2.6 * px * z]); }
    else { ctx.strokeStyle = r.link ? 'rgba(120,82,48,0.75)' : 'rgba(120,82,48,0.6)'; ctx.lineWidth = (r.link ? 1.1 : 0.8) * px * z; ctx.setLineDash(r.link ? [3 * px * z, 2 * px * z] : []); }
    line(r); ctx.stroke();
  }
  ctx.setLineDash([]);
  for (const pass of [0, 1]) { // main roads: casing, then the road itself
    for (const r of L.roads ? world.roads : []) {
      const imperial = r.ancient && r.kept, main = !r.ancient && r.long;
      if (!imperial && !main) continue;
      const w = (imperial ? 2.2 : 1.8) * px * z;
      ctx.strokeStyle = pass === 0 ? (imperial ? 'rgba(60,56,52,0.85)' : 'rgba(92,58,32,0.85)') : imperial ? '#d8d2c4' : '#e6cf9c';
      ctx.lineWidth = pass === 0 ? w + 1.4 * px * z : w * 0.55;
      line(r); ctx.stroke();
    }
  }

  // Bridges, fords and ferries, once there is room to see them.
  if (L.roads && s * (opts.dpr || 1) > 2.2) {
    const vx = view.w / 2 / s + 4, vy = view.h / 2 / s + 4;
    for (const c of crossings(world)) {
      if (Math.abs(c.x - cam.x) > vx || Math.abs(c.y - cam.y) > vy) continue;
      // The river as wide as it is drawn here, and the road likewise.
      const riverW = Math.max(c.w / 929, (0.6 + Math.min(3.4, Math.sqrt(c.flow) * 0.45)) * px);
      const len = riverW * c.skew + 5 * px, wid = Math.max(0.012, (c.big ? 5 : c.small ? 3 : 4) * px * z);
      ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.a);
      if (c.kind === 'bridge') {
        ctx.fillStyle = '#ece4d0'; ctx.fillRect(-len / 2, -wid / 2, len, wid);
        ctx.strokeStyle = 'rgba(48,38,28,.95)'; ctx.lineWidth = 1.1 * px;
        const e = 2.2 * px;
        ctx.beginPath();
        for (const sgn of [-1, 1]) {
          ctx.moveTo(-len / 2 - e, sgn * (wid / 2 + e)); ctx.lineTo(-len / 2, sgn * wid / 2);
          ctx.lineTo(len / 2, sgn * wid / 2); ctx.lineTo(len / 2 + e, sgn * (wid / 2 + e));
        }
        ctx.stroke();
      } else {
        // A ford is a row of stepping stones; a ferry a dashed line from bank to bank.
        ctx.strokeStyle = c.kind === 'ford' ? 'rgba(236,228,208,.95)' : 'rgba(60,45,30,.9)';
        ctx.lineWidth = (c.kind === 'ford' ? 2.4 : 1.2) * px; ctx.lineCap = c.kind === 'ford' ? 'round' : 'butt';
        ctx.setLineDash(c.kind === 'ford' ? [0.01 * px, 4 * px] : [3 * px, 2.5 * px]);
        ctx.beginPath(); ctx.moveTo(-len / 2, 0); ctx.lineTo(len / 2, 0); ctx.stroke();
        ctx.setLineDash([]); ctx.lineCap = 'round';
      }
      ctx.restore();
    }
  }

  // ...and its villages, farms and tracks over them.
  if (layer) layer.draw(ctx, 'places');

  // Ruins: broken walls, drawn under the fog so remote ones fade with everything else.
  for (const r of world.ruins) {
    if (layer && layer.hexes.has(r.hex)) continue; // the hex detail has them where they stand
    const h = world.hexes[r.hex];
    const z = Math.max(px * 4, 2.2);
    ctx.strokeStyle = 'rgba(70,60,50,0.9)'; ctx.lineWidth = Math.max(px * 1.2, 0.5);
    ctx.beginPath();
    ctx.moveTo(h.x - z, h.y + z * 0.2); ctx.lineTo(h.x - z, h.y - z); ctx.lineTo(h.x + z * 0.2, h.y - z);
    ctx.moveTo(h.x + z * 0.5, h.y - z); ctx.lineTo(h.x + z, h.y - z); ctx.lineTo(h.x + z, h.y + z); ctx.lineTo(h.x - z * 0.4, h.y + z);
    ctx.stroke();
  }

  // Fog over the unknown
  ctx.drawImage(opts.fog, 0, 0, MAP_W, MAP_H);
  // Where trustworthy maps end and hearsay begins: a fine dotted line.
  ctx.strokeStyle = 'rgba(110,80,50,0.45)';
  ctx.lineWidth = Math.max(0.5, 0.9 * px);
  ctx.setLineDash([0.6 * px + 0.3, 2.4 * px + 0.8]);
  ctx.beginPath();
  for (const h of world.hexes) {
    if (h.water || h.know < 0.4) continue;
    neighbors(h.i).forEach((n, d) => {
      const o = n >= 0 ? world.hexes[n] : null;
      if (!o || o.water || o.know >= 0.4 || o.know < 0.08) return;
      const [a, b] = EDGE_CORNERS[d];
      ctx.moveTo(h.x + CORNERS[a][0] * HEX, h.y + CORNERS[a][1] * HEX);
      ctx.lineTo(h.x + CORNERS[b][0] * HEX, h.y + CORNERS[b][1] * HEX);
    });
  }
  ctx.stroke();
  ctx.setLineDash([]);

  // Hex grid, only when zoomed in
  const hexPx = HEX * s;
  if (L.grid && hexPx > 13) {
    const vx0 = cam.x - view.w / 2 / s - HEX * 2, vx1 = cam.x + view.w / 2 / s + HEX * 2;
    const vy0 = cam.y - view.h / 2 / s - HEX * 2, vy1 = cam.y + view.h / 2 / s + HEX * 2;
    const vis = (h) => h.x >= vx0 && h.x <= vx1 && h.y >= vy0 && h.y <= vy1;
    ctx.strokeStyle = `rgba(40,30,20,${Math.min(0.16, (hexPx - 13) / 60)})`;
    ctx.lineWidth = 0.8 * px;
    ctx.beginPath();
    for (const h of world.hexes) if (vis(h)) hexPath(ctx, h.x, h.y, HEX);
    ctx.stroke();
    if (hexPx > 90) {
      for (const h of world.hexes) {
        if (!vis(h) || (h.water && h.know < 0.15) || h.i === opts.selHex) continue;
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
    if (hexPx > 30) label(ctx, `${String(h.col).padStart(2, '0')}${String(h.row).padStart(2, '0')}`, h.x, h.y - HEX * 0.62, 10 * px, { color: '#2e2419', halo: 'rgba(255,255,255,.6)' });
  }

  // Settlements: hidden in unmapped country, marked uncertain where only rumored.
  const showVillages = s > opts.fitS * 2;
  const showTowns = s > opts.fitS * 1.1;
  const symbols = [];
  for (const st of world.settlements) {
    const h = world.hexes[st.hex], x = st.x ?? h.x, y = st.y ?? h.y;
    if (h.know < 0.15) continue;
    if (st.tier === 'village' && !showVillages && s < opts.fitS * 1.4) continue;
    // Where its streets are drawn, the town needs no symbol, only its name.
    const r = layer && layer.footprints.has(st.id) ? 6 * px : settlementSymbol(ctx, st, x, y, px * Math.min(1.7, Math.max(1, Math.pow(s / opts.fitS, 0.3))));
    const show = st.tier === 'capital' || st.tier === 'city' || ((st.tier === 'town' || st.tier === 'fort') && showTowns) || showVillages;
    if (show) symbols.push({ st, x, y, r, text: h.know < 0.4 ? `${st.name}?` : st.name, faded: h.know < 0.4 });
  }

  // All lettering, placed so nothing overlaps.
  if (L.labels) drawLabels(ctx, world, cam, view, opts, symbols);
}

// One symbol per kind of place, sized by population.
function settlementSymbol(ctx, st, x, y, px) {
  const unit = px * 1.6;
  const grow = Math.max(0.8, Math.min(1.6, 0.6 + Math.log10(Math.max(50, st.pop)) * 0.22));
  const kind = st.kind || '';
  ctx.lineWidth = Math.max(px, 0.6); ctx.strokeStyle = '#2e2419';
  ctx.beginPath();
  let r;
  if (st.tier === 'capital') {
    r = 5 * unit * grow;
    ctx.fillStyle = '#fff'; ctx.arc(x, y, r * 1.15, 0, 7); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.fillStyle = '#b03a2e';
    for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + (k * Math.PI) / 5, rr = k % 2 ? r * 0.42 : r; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
    ctx.closePath(); ctx.fill();
  } else if (st.tier === 'city') {
    r = 4 * unit * grow;
    ctx.fillStyle = '#2e2419'; ctx.rect(x - r, y - r, r * 2, r * 2); ctx.fill();
    ctx.beginPath(); ctx.fillStyle = '#fff'; ctx.rect(x - r * 0.45, y - r * 0.45, r * 0.9, r * 0.9); ctx.fill();
  } else if (st.tier === 'town') {
    r = 3.2 * unit * grow;
    ctx.fillStyle = '#fff'; ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.fillStyle = '#2e2419'; ctx.arc(x, y, r * 0.38, 0, 7); ctx.fill();
  } else if (st.tier === 'fort') {
    r = (kind === 'guard post' ? 2.2 : 3) * unit;
    ctx.fillStyle = '#7a4a2a';
    if (kind === 'guard post') { ctx.moveTo(x, y - r * 1.2); ctx.lineTo(x + r, y + r * 0.8); ctx.lineTo(x - r, y + r * 0.8); ctx.closePath(); }
    else { // a small tower with battlements
      ctx.moveTo(x - r, y + r); ctx.lineTo(x - r, y - r); ctx.lineTo(x - r * 0.5, y - r); ctx.lineTo(x - r * 0.5, y - r * 0.6); ctx.lineTo(x, y - r * 0.6); ctx.lineTo(x, y - r);
      ctx.lineTo(x + r * 0.5, y - r); ctx.lineTo(x + r * 0.5, y - r * 0.6); ctx.lineTo(x + r, y - r * 0.6); ctx.lineTo(x + r, y + r); ctx.closePath();
    }
    ctx.fill(); ctx.stroke();
  } else if (kind === 'mining camp') {
    r = 2.2 * unit; ctx.fillStyle = '#3d3a36';
    ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y); ctx.closePath(); ctx.fill();
  } else if (kind === 'estate') {
    r = 1.9 * unit; ctx.fillStyle = '#e9dcc0'; ctx.rect(x - r, y - r, r * 2, r * 2); ctx.fill(); ctx.stroke();
  } else {
    r = (kind === 'crossroads hamlet' ? 1.5 : 2) * unit * grow;
    ctx.fillStyle = '#2e2419'; ctx.arc(x, y, r, 0, 7); ctx.fill();
  }
  return r;
}
