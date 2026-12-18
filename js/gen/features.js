// Names for the land itself: the great rivers, mountain ranges, forests, seas, bays and
// lakes. Each takes a name from the people living nearest to it, and a shape (a line or an
// axis) so the map can letter it along its length.
import { TABLES } from './tables.js';
import { makeRng } from './rng.js';
import { placeName } from './names.js';
import { makeTarns } from './tarns.js';
import { HEX } from './hexgrid.js';
import { cellBiome } from './terrain.js';

// The land in squares a hex step across: a coarse picture of it for finding its great
// features (a range of mountains, a forest, a bay), each square knowing whether it is
// mostly water, what kind of country it is and whose people live there. It is made from
// the land's own raster and owes nothing to the hexes laid over the map.
function squares(W) {
  const T = W.terrain, D = W.domains, B = HEX * Math.sqrt(3), cols = Math.ceil((T.W * T.CS) / B), rows = Math.ceil((T.H * T.CS) / B), out = [];
  const per = Math.max(1, Math.round(B / T.CS));
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    let n = 0, wat = 0, lak = 0, e = 0, m = 0, t = 0;
    for (let dy = 0; dy < per; dy++) for (let dx = 0; dx < per; dx++) {
      const x = Math.floor((i * B) / T.CS) + dx, y = Math.floor((j * B) / T.CS) + dy;
      if (x >= T.W || y >= T.H) continue;
      const k = y * T.W + x;
      n++;
      if (T.water[k]) { wat++; if (T.lake[k]) lak++; } else { e += T.elev[k]; m += T.rain[k]; t += T.temp[k]; }
    }
    const land = Math.max(1, n - wat), water = wat > n / 2, x = (i + 0.5) * B, y = (j + 0.5) * B;
    let culture = null;
    if (!water && D) { const k = Math.min(D.H - 1, Math.floor(y / D.CS)) * D.W + Math.min(D.W - 1, Math.floor(x / D.CS)), p = D.sphereProvince[k], r = D.sphere[k]; culture = p >= 0 ? W.provinces[p].culture : r >= 0 ? W.realms[r].culture : null; }
    out.push({ i: j * cols + i, col: i, row: j, x, y, water, lakeHex: water && lak > wat / 2, biome: water ? 'water' : cellBiome(e / land, m / land, t / land), culture });
  }
  const neighbors = (c) => { const i = c % cols, j = (c / cols) | 0, o = []; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { if (!di && !dj) continue; const a = i + di, b = j + dj; o.push(a >= 0 && b >= 0 && a < cols && b < rows ? b * cols + a : -1); } return o; };
  const distance = (a, b) => Math.max(Math.abs((a % cols) - (b % cols)), Math.abs(((a / cols) | 0) - ((b / cols) | 0)));
  return { list: out, neighbors, distance };
}
// Connected groups of squares that pass a test.
function clusters(hexes, test, neighbors) {
  const seen = new Uint8Array(hexes.length), out = [];
  for (const h of hexes) {
    if (seen[h.i] || !test(h)) continue;
    const group = [], stack = [h.i];
    seen[h.i] = 1;
    while (stack.length) {
      const c = stack.pop();
      group.push(hexes[c]);
      for (const n of neighbors(c)) if (n >= 0 && !seen[n] && test(hexes[n])) { seen[n] = 1; stack.push(n); }
    }
    out.push(group);
  }
  return out;
}
// Centre, long axis and length of a group of hexes (principal axis).
function shape(group) {
  const n = group.length;
  let cx = 0, cy = 0;
  for (const h of group) { cx += h.x; cy += h.y; }
  cx /= n; cy /= n;
  let sxx = 0, syy = 0, sxy = 0;
  for (const h of group) { const dx = h.x - cx, dy = h.y - cy; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; }
  const angle = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  let lo = Infinity, hi = -Infinity;
  for (const h of group) { const t = (h.x - cx) * Math.cos(angle) + (h.y - cy) * Math.sin(angle); lo = Math.min(lo, t); hi = Math.max(hi, t); }
  // Nudge the centre onto a member of the group (crescent shapes).
  let best = group[0], bd = Infinity;
  for (const h of group) { const d = Math.hypot(h.x - cx, h.y - cy); if (d < bd) { bd = d; best = h; } }
  // A spread of member points, so a label can sit on whatever part is in view.
  const step = Math.max(1, Math.floor(n / 24));
  const pts = group.filter((_, k) => k % step === 0).map((h) => [Math.round(h.x), Math.round(h.y)]);
  return { x: (cx + best.x) / 2, y: (cy + best.y) / 2, angle, length: hi - lo + 20, pts };
}
// The people of the nearest land.
function cultureNear(hexes, x0) {
  let best = null, bd = Infinity;
  for (const h of hexes) {
    if (h.water || !h.culture) continue;
    const d = Math.hypot(h.x - x0.x, h.y - x0.y);
    if (d < bd) { bd = d; best = h; }
  }
  return best ? best.culture : null;
}

// How rivers, ranges, forests, lakes and seas are named: the patterns are data
// (data/names.json, "features"), with {n} standing for a name in the speech of the
// people who live nearest.
const FN = TABLES.names.features;

export function nameFeatures(W) {
  const { terrain: T, seed } = W;
  // ("hexes" below are the squares of the coarse picture: not the map's hexes.)
  const SQ = squares(W), hexes = SQ.list, neighbors = SQ.neighbors, hexDistance = SQ.distance;
  const rng = makeRng(`${seed}:features`);
  const used = new Set(W.settlements.map((s) => s.name));
  const fresh = (ck) => { for (let k = 0; k < 20; k++) { const n = placeName(rng, ck); if (!used.has(n)) { used.add(n); return n; } } return placeName(rng, ck); };
  const F = { rivers: [], ranges: [], forests: [], seas: [], lakes: [] };

  // Rivers: join the terrain's river segments into whole rivers; name the biggest.
  const segs = T.rivers.map(([x1, y1, x2, y2, a]) => ({ x1, y1, x2, y2, a }));
  const key = (x, y) => `${Math.round(x * 4)},${Math.round(y * 4)}`;
  const byStart = new Map(), into = new Map();
  for (const s of segs) { byStart.set(key(s.x1, s.y1), s); const k = key(s.x2, s.y2); into.set(k, (into.get(k) || 0) + 1); }
  const heads = segs.filter((s) => !into.has(key(s.x1, s.y1)));
  const rivers = [];
  for (const h of heads) {
    const pts = [[h.x1, h.y1]];
    let a = 0;
    for (let s = h, guard = 0; s && guard < 5000; s = byStart.get(key(s.x2, s.y2)), guard++) { pts.push([s.x2, s.y2]); a = Math.max(a, s.a); }
    rivers.push({ pts, a, len: pts.length });
  }
  // Rivers that share a lower course overlap; keep the longest per mouth.
  const byMouth = new Map();
  for (const r of rivers) { const k = key(...r.pts[r.pts.length - 1]); if (!byMouth.has(k) || byMouth.get(k).len < r.len) byMouth.set(k, r); }
  const big = [...byMouth.values()].filter((r) => r.len > 18).sort((p, q) => q.a * q.len - p.a * p.len).slice(0, 18);
  for (const r of big) {
    const mouth = { x: r.pts[r.pts.length - 1][0], y: r.pts[r.pts.length - 1][1] };
    const ck = cultureNear(hexes, mouth);
    const base = fresh(ck);
    F.rivers.push({ name: (rng.chance(0.5) ? FN.river.named : FN.river.bare).replace('{n}', base), pts: r.pts.filter((_, i) => i % 3 === 0), size: r.a });
  }

  // Mountain ranges and forests: big connected groups of mountain or forest hexes.
  for (const g of clusters(hexes, (h) => !h.water && (h.biome === 'mountain' || h.biome === 'snow'), neighbors)) {
    if (g.length < 10) continue;
    const sh = shape(g), ck = cultureNear(hexes, sh);
    F.ranges.push({ name: rng.pick(FN.ranges.map((p) => p.replace('{n}', fresh(ck)))), ...sh, size: g.length });
  }
  for (const g of clusters(hexes, (h) => !h.water && h.biome === 'forest', neighbors)) {
    if (g.length < 12) continue;
    const sh = shape(g), ck = cultureNear(hexes, sh);
    F.forests.push({ name: rng.pick(FN.forests.map((p) => p.replace('{n}', fresh(ck)))), ...sh, size: g.length });
  }
  // Lakes: every one of eight square miles or more, great or small, from the terrain
  // itself (most are smaller than a hex). size is in square miles.
  {
    const { W: TW, H: TH, CS, lake } = T, seen = new Uint8Array(TW * TH), SQMI = (CS * 12 / (HEX * Math.sqrt(3))) ** 2;
    for (let i = 0; i < TW * TH; i++) {
      if (!lake[i] || seen[i]) continue;
      const cells = [i];
      seen[i] = 1;
      for (let q = 0; q < cells.length; q++) {
        const c = cells[q], x = c % TW, y = (c / TW) | 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
          const xx = x + dx, yy = y + dy, j = yy * TW + xx;
          if (xx >= 0 && yy >= 0 && xx < TW && yy < TH && lake[j] && !seen[j]) { seen[j] = 1; cells.push(j); }
        }
      }
      if (cells.length * SQMI < 8) continue;
      // The label goes on the water nearest the middle of the lake.
      let mx = 0, my = 0;
      for (const c of cells) { mx += c % TW; my += (c / TW) | 0; }
      mx /= cells.length; my /= cells.length;
      let best = cells[0], bd = Infinity;
      for (const c of cells) { const d = ((c % TW) - mx) ** 2 + (((c / TW) | 0) - my) ** 2; if (d < bd) { bd = d; best = c; } }
      const at = { x: ((best % TW) + 0.5) * CS, y: (((best / TW) | 0) + 0.5) * CS };
      const base = fresh(cultureNear(hexes, at));
      const briny = T.salt && cells.filter((c) => T.salt[c] === 1).length > cells.length / 2;
      const name = (briny ? rng.pick(FN.saltLakes) : cells.length * SQMI >= 60 ? FN.greatLake : rng.pick(FN.lakes)).replace('{n}', base);
      F.lakes.push({ name, ...at, size: Math.round(cells.length * SQMI), ...(briny ? { salt: true } : {}) });
    }
    // Tarns: the forty biggest have names, lettered only on the close-up map.
    const tarns = makeTarns(T, seed).list.slice().sort((a, b) => b.r - a.r).slice(0, 40);
    for (const t of tarns) { const base = fresh(cultureNear(hexes, t)); F.lakes.push({ name: rng.pick(FN.tarns).replace('{n}', base), x: t.x, y: t.y, size: 0, tarn: true }); }
  }
  // Bays: sea mostly ringed by land. Open seas: the coastal waters on each side.
  const land = hexes.filter((h) => !h.water);
  const lx = land.reduce((a, h) => a + h.x, 0) / land.length, ly = land.reduce((a, h) => a + h.y, 0) / land.length;
  const enclosed = (h) => {
    if (!h.water || h.lakeHex) return false;
    let n = 0, l = 0;
    for (const o of hexes) { if (Math.abs(o.x - h.x) > 60 || Math.abs(o.y - h.y) > 60) continue; const d = hexDistance(h.i, o.i); if (d > 0 && d <= 3) { n++; if (!o.water) l++; } }
    return n && l / n > 0.45;
  };
  for (const g of clusters(hexes, enclosed, neighbors)) {
    if (g.length < 3) continue;
    const sh = shape(g), ck = cultureNear(hexes, sh);
    let town = null, td = Infinity;
    for (const s of W.settlements) { if (s.tier === 'village') continue; const d = Math.hypot(s.x - sh.x, s.y - sh.y); if (d < td) { td = d; town = s; } }
    F.seas.push({ name: town && td < 120 && rng.chance(0.6) ? FN.bayOf.replace('{n}', town.name) : rng.pick(FN.bays.map((p) => p.replace('{n}', fresh(ck)))), ...sh, size: g.length, bay: true });
  }
  const sides = [-Math.PI / 2, Math.PI, Math.PI / 2, 0].map((ang, k) => [FN.sides[k], ang]); // north, west, south, east
  for (const [word, ang] of sides) {
    const g = hexes.filter((h) => h.water && !h.lakeHex && hexDistance(h.i, h.i) === 0 && (() => {
      const a = Math.atan2(h.y - ly, h.x - lx), d = Math.abs(Math.atan2(Math.sin(a - ang), Math.cos(a - ang)));
      return d < Math.PI / 4;
    })());
    // Only water within a few hexes of the coast, so the name sits where the sea is seen.
    const coastal = g.filter((h) => neighbors(h.i).some((n) => n >= 0 && hexes[n].water) && land.some((o) => Math.abs(o.x - h.x) < 70 && Math.abs(o.y - h.y) < 70 && hexDistance(o.i, h.i) <= 4));
    if (coastal.length < 15) continue;
    const sh = shape(coastal), ck = cultureNear(hexes, sh);
    F.seas.push({ name: rng.chance(0.5) ? FN.sea.side.replace('{side}', word) : FN.sea.named.replace('{n}', fresh(ck)), ...sh, size: coastal.length });
  }
  return F;
}
