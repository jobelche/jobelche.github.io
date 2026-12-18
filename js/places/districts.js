// The districts of the country.
//
// The country close up (its villages, farms, fields and lanes) is laid out a district at
// a time. A district used to be a hex with wandering edges: the grid the map is read by
// decided where one stretch of country ended and the next began. Districts now come from
// the land and the places on it, and the hexes know nothing of them:
//
//   - every town, village, fort and other named place is the middle of some ground of its
//     own; a small place near a greater one (within 'size.join' miles) shares the greater
//     one's district, and otherwise is the middle of its own;
//   - the country between is filled in with middles of its own, dropped on the land by
//     the world's own dice so that none is within 'size.apart' miles of another;
//   - a point of the land belongs to the middle nearest it (so a district's bound lies
//     half way between neighbours, as a parish's does), after the point has been moved a
//     little by a slow sway and a finer one, so that no bound is a ruled line. Near a
//     place the sway dies away.
//
// So a district is a matter of where a point of the land is and nothing else: the same
// whoever asks, and the same wherever the hexes are laid (tests/overlay.mjs). All of it
// is from data/setting.json, "districts". Nothing here is saved with the world; it is
// worked out again from the land when it is wanted.
import { HEX } from '../gen/hexgrid.js';
import { landGrid } from '../gen/habitability.js';
import { makeNoise } from '../gen/noise.js';
import { makeRng } from '../gen/rng.js';
import { TABLES } from '../gen/tables.js';
import { domainAt, peoplesAt, groundAt } from '../gen/landread.js';

const STEP = HEX * Math.sqrt(3); // the map's scale: this many units to twelve miles
export const MI = 12 / STEP; // miles per map unit
const RANK = { capital: 0, city: 1, town: 2, fort: 3, village: 4 };

// (Kept beside the world and not on it: a world is saved as it stands, and this cannot be.)
const MADE = new WeakMap();
export function districtsOf(world) {
  if (MADE.has(world)) return MADE.get(world);
  const C = TABLES.setting.districts, G = landGrid(world), T = world.terrain, S = world.settlements || [];
  const rng = makeRng(`${world.seed}:districts`), nx = makeNoise(rng), ny = makeNoise(rng);
  const APART = C.size.apart / MI, JOIN = C.size.join / MI;

  // ---- The middles: places first, the greater before the lesser, then the open country.
  const seeds = [], list = [], BK = APART, bw = Math.ceil((G.w * G.SPOT) / BK) + 1, buckets = new Map();
  const bkey = (x, y) => Math.floor(y / BK) * bw + Math.floor(x / BK);
  const addSeed = (x, y, d, sid) => { const k = seeds.length; seeds.push({ x, y, d, sid }); const q = bkey(x, y); if (!buckets.has(q)) buckets.set(q, []); buckets.get(q).push(k); return k; };
  const near = (x, y, r, fn) => {
    const n = Math.ceil(r / BK), i0 = Math.floor(x / BK), j0 = Math.floor(y / BK);
    for (let j = j0 - n; j <= j0 + n; j++) for (let i = i0 - n; i <= i0 + n; i++) for (const k of buckets.get(j * bw + i) || []) fn(seeds[k], k);
  };
  const open = (x, y, sid) => { const d = list.length; list.push({ i: d, sx: x, sy: y, seeds: [addSeed(x, y, d, sid)], places: [] }); return d; };
  const placed = S.filter((s) => s.x != null).slice().sort((a, b) => (RANK[a.tier] ?? 5) - (RANK[b.tier] ?? 5) || a.id - b.id);
  for (const s of placed) {
    // (The middle it would share: the nearest district's own, if that is near enough.)
    let best = -1, bd = JOIN;
    for (const D of list) { const d = Math.hypot(D.sx - s.x, D.sy - s.y); if (d < bd) { bd = d; best = D.i; } }
    if (best < 0) best = open(s.x, s.y, s.id); else list[best].seeds.push(addSeed(s.x, s.y, best, s.id));
    list[best].places.push(s.id);
  }
  const land = [];
  for (let q = 0; q < G.n; q++) if (G.kind[q]) land.push(q);
  for (const q of rng.shuffle(land)) {
    const x = ((q % G.w) + 0.5 + rng.range(-0.35, 0.35)) * G.SPOT, y = (((q / G.w) | 0) + 0.5 + rng.range(-0.35, 0.35)) * G.SPOT;
    let free = true;
    near(x, y, APART, (s) => { if (free && Math.hypot(s.x - x, s.y - y) < APART) free = false; });
    if (free) open(x, y, null);
  }

  // ---- The sway of the bounds.
  const sites = seeds.filter((s) => s.sid != null);
  const sbw = bw, sbuckets = new Map();
  for (const s of sites) { const q = bkey(s.x, s.y); if (!sbuckets.has(q)) sbuckets.set(q, []); sbuckets.get(q).push(s); }
  const sitesNear = (x, y) => { const out = [], i0 = Math.floor(x / BK), j0 = Math.floor(y / BK); for (let j = j0 - 1; j <= j0 + 1; j++) for (let i = i0 - 1; i <= i0 + 1; i++) for (const s of sbuckets.get(j * sbw + i) || []) out.push(s); return out; };
  // How far a point is shifted (all in map units), given the places that may be near it.
  const shiftBy = (X, Y, round) => {
    const u = X * MI, v = Y * MI;
    let k = 1;
    for (const s of round) {
      const d = Math.hypot(s.x - X, s.y - Y) * MI;
      if (d < C.calm[1]) { const t = Math.max(0, (d - C.calm[0]) / (C.calm[1] - C.calm[0])); k = Math.min(k, t * t * (3 - 2 * t)); }
    }
    if (k <= 0) return [0, 0];
    const dx = (nx.noise(u / C.wave, v / C.wave) - 0.5) * 2 * C.sway + (nx.noise(u / C.fine.wave + 37.7, v / C.fine.wave + 11.3) - 0.5) * 2 * C.fine.sway;
    const dy = (ny.noise(u / C.wave, v / C.wave) - 0.5) * 2 * C.sway + (ny.noise(u / C.fine.wave + 37.7, v / C.fine.wave + 11.3) - 0.5) * 2 * C.fine.sway;
    return [(dx * k) / MI, (dy * k) / MI];
  };
  const shift = (X, Y) => shiftBy(X, Y, sitesNear(X, Y));
  // The middle nearest a point (as it lies, not shifted), or null far out to sea.
  const nearest = (x, y) => {
    let best = null, bd = Infinity;
    for (let n = 1; n <= 3 && !best; n++) near(x, y, n * BK, (s) => { const d = (s.x - x) ** 2 + (s.y - y) ** 2; if (d < bd || (d === bd && best && s.d < best.d)) { bd = d; best = s; } });
    // (One ring more, once one is found: a nearer middle may lie just over the bucket's edge.)
    if (best) near(x, y, Math.sqrt(bd), (s) => { const d = (s.x - x) ** 2 + (s.y - y) ** 2; if (d < bd) { bd = d; best = s; } });
    return best;
  };
  const at = (X, Y) => { const [dx, dy] = shift(X, Y), s = nearest(X + dx, Y + dy); return s ? s.d : -1; };

  // ---- What each district is: read off the land it holds, spot by spot.
  const own = new Int32Array(G.n).fill(-1), K = world.domains && world.domains.country;
  const tally = list.map(() => ({ n: 0, x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, bio: new Map(), served: new Map(), custom: new Map(), pop: 0 }));
  const bump = (m, k, by = 1) => m.set(k, (m.get(k) || 0) + by);
  for (const q of land) {
    const i = q % G.w, j = (q / G.w) | 0, x = (i + 0.5) * G.SPOT, y = (j + 0.5) * G.SPOT, d = at(x, y);
    own[q] = d;
    if (d < 0) continue;
    const t = tally[d], D = list[d];
    t.n++; t.x0 = Math.min(t.x0, x); t.x1 = Math.max(t.x1, x); t.y0 = Math.min(t.y0, y); t.y1 = Math.max(t.y1, y);
    bump(t.bio, G.biomes[G.bio[q]]);
    if (G.kind[q] === 2) D.river = true;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const a = i + di, b = j + dj;
      if (a < 0 || b < 0 || a >= G.w || b >= G.h || G.kind[b * G.w + a]) continue;
      const k = Math.min(T.H - 1, Math.floor(((b + 0.5) * G.SPOT) / T.CS)) * T.W + Math.min(T.W - 1, Math.floor(((a + 0.5) * G.SPOT) / T.CS));
      if (T.lake[k]) D.lakeside = true; else D.coastal = true;
    }
  }
  // (Its people are those of the ground in it: each spot's by quarters, to the district
  // each quarter lies in; its custom and its market those of most of its ground.)
  if (K && K.people) for (let q = 0; q < K.W * K.H; q++) {
    if (!K.custom[q]) continue;
    const i = q % K.W, j = (q / K.W) | 0;
    for (const [ox, oy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const d = at((i + 0.5 + ox / 4) * K.CS, (j + 0.5 + oy / 4) * K.CS);
      if (d < 0) continue;
      tally[d].pop += K.people[q] / 4; bump(tally[d].served, K.served[q]); bump(tally[d].custom, K.custom[q]);
    }
  }
  const top = (m, none) => { let best = none, most = 0; for (const [k, c] of m) if (c > most || (c === most && k < best)) { most = c; best = k; } return best; };
  for (const D of list) {
    const t = tally[D.i];
    // (Its map is drawn about the middle of the ground it holds, out to the farthest of it.)
    if (t.n) { D.x = Math.round(((t.x0 + t.x1) / 2) * 100) / 100; D.y = Math.round(((t.y0 + t.y1) / 2) * 100) / 100; } else { D.x = D.sx; D.y = D.sy; }
    D.spots = t.n; D.R = 0;
    D.water = false;
    D.biome = top(t.bio, null) || 'plains';
    D.ruralPop = Math.round(t.pop); D.servedBy = top(t.served, -1);
    const c = top(t.custom, 0);
    D.pattern = c ? K.keys[c - 1] : 'nucleated';
    D.coastal = !!D.coastal; D.lakeside = !!D.lakeside; D.river = !!D.river;
    const dom = domainAt(world, [D.sx, D.sy]);
    D.realm = dom.realm; D.province = dom.province;
    D.culture = dom.sphereProvince >= 0 ? world.provinces[dom.sphereProvince].culture : dom.sphere >= 0 ? world.realms[dom.sphere].culture : null;
    D.cultureMix = peoplesAt(world, D.sx, D.sy).mix;
    // (Its height, warmth and wet, and how well it is known: at its middle.)
    const g = groundAt(world, [D.sx, D.sy], 'village');
    D.h = g.h; D.m = g.m; D.t = g.t;
    const KN = world.domains;
    D.know = KN && KN.know ? KN.know[Math.min(KN.H - 1, Math.floor(D.sy / KN.CS)) * KN.W + Math.min(KN.W - 1, Math.floor(D.sx / KN.CS))] / 255 : 1;
    // (Its chief place: the greatest of those in it.)
    D.settlement = D.places.length ? D.places[0] : -1;
    D.ruins = []; D.nb = [];
  }
  const far = 1.7 / MI; // (the ground of a spot reaches this far beyond its middle, and the bound sways)
  for (const q of land) { const d = own[q]; if (d < 0) continue; const D = list[d], x = ((q % G.w) + 0.5) * G.SPOT, y = (((q / G.w) | 0) + 0.5) * G.SPOT; D.R = Math.max(D.R, Math.hypot(x - D.x, y - D.y) + far); }
  for (const D of list) { for (const k of D.seeds) D.R = Math.max(D.R, Math.hypot(seeds[k].x - D.x, seeds[k].y - D.y) + 1 / MI); D.R = Math.round(D.R * MI * 100) / 100; } // in miles
  for (const r of world.ruins || []) { const d = r.x != null ? at(r.x, r.y) : -1; if (d >= 0) list[d].ruins.push(r.id); }
  // Neighbours: districts whose ground touches.
  const nbs = list.map(() => new Set());
  for (const q of land) {
    const d = own[q], i = q % G.w, j = (q / G.w) | 0;
    if (d < 0) continue;
    for (const [di, dj] of [[1, 0], [0, 1]]) { const a = i + di, b = j + dj; if (a >= G.w || b >= G.h) continue; const o = own[b * G.w + a]; if (o >= 0 && o !== d) { nbs[d].add(o); nbs[o].add(d); } }
  }
  for (const D of list) D.nb = [...nbs[D.i]].sort((a, b) => a - b);
  // Ways: a district with a place in it, or a road through it.
  for (const D of list) D.way = D.places.length > 0;
  for (const r of world.roads || []) {
    const line = r.pts || r.way || [];
    for (let k = 0; k < line.length; k++) {
      const d = at(line[k][0], line[k][1]);
      if (d >= 0) list[d].way = true;
      if (k) { const d2 = at((line[k][0] + line[k - 1][0]) / 2, (line[k][1] + line[k - 1][1]) / 2); if (d2 >= 0) list[d2].way = true; }
    }
  }

  // ---- One district's own map (miles from its middle): which points of it are its own.
  const frame = (d) => {
    const D = list[d], reach = (D.R + 2.2) / MI + APART + 3, mine = [], others = [], round = [];
    near(D.x, D.y, reach, (s) => { if (Math.hypot(s.x - D.x, s.y - D.y) > reach) return; const p = { u: (s.x - D.x) * MI, v: (s.y - D.y) * MI, d: s.d }; (s.d === d ? mine : others).push(p); if (s.sid != null) round.push(s); });
    const shifted = (u, v) => { const [dx, dy] = shiftBy(D.x + u / MI, D.y + v / MI, round); return [u + dx * MI, v + dy * MI]; };
    // How far inside the district's bound a point is, in miles (less than nothing: outside
    // it): its distance from the line half way between the nearest middle of this district
    // and each middle of another.
    const fromBound = (u, v) => {
      const [pu, pv] = shifted(u, v);
      let a = Infinity, m = null;
      for (const s of mine) { const q = (s.u - pu) ** 2 + (s.v - pv) ** 2; if (q < a) { a = q; m = s; } }
      let best = Infinity;
      for (const s of others) { const q = (s.u - pu) ** 2 + (s.v - pv) ** 2, far2 = Math.hypot(s.u - m.u, s.v - m.v) || 1, f = (q - a) / (2 * far2); if (f < best) best = f; }
      return best;
    };
    const owns = (u, v) => {
      const [pu, pv] = shifted(u, v);
      let a = Infinity;
      for (const s of mine) { const q = (s.u - pu) ** 2 + (s.v - pv) ** 2; if (q < a) a = q; }
      for (const s of others) if ((s.u - pu) ** 2 + (s.v - pv) ** 2 < a) return false;
      return true;
    };
    return { shifted, owns, fromBound, inside: (u, v, pad) => fromBound(u, v) >= -pad };
  };

  // ---- Where the bound between two neighbours lies: points along it, in map units.
  const bounds = new Map();
  const boundOf = (a, b) => {
    const lo = Math.min(a, b), hi = Math.max(a, b), key = lo * 100000 + hi;
    if (bounds.has(key)) return bounds.get(key);
    const A = list[lo], B = list[hi], step = 0.5 / MI, pts = [];
    const x0 = Math.max(A.x - A.R / MI, B.x - B.R / MI), x1 = Math.min(A.x + A.R / MI, B.x + B.R / MI), y0 = Math.max(A.y - A.R / MI, B.y - B.R / MI), y1 = Math.min(A.y + A.R / MI, B.y + B.R / MI);
    const cross = (ax, ay, bx, by) => { // (from a point of the one to a point of the other: where the bound is passed)
      for (let k = 0; k < 7; k++) { const mx = (ax + bx) / 2, my = (ay + by) / 2, o = at(mx, my); if (o === lo) { ax = mx; ay = my; } else if (o === hi) { bx = mx; by = my; } else return null; }
      return [(ax + bx) / 2, (ay + by) / 2];
    };
    for (let y = y0; y <= y1; y += step) {
      let prev = at(x0, y);
      for (let x = x0 + step; x <= x1; x += step) { const o = at(x, y); if ((prev === lo && o === hi) || (prev === hi && o === lo)) { const p = prev === lo ? cross(x - step, y, x, y) : cross(x, y, x - step, y); if (p) pts.push(p); } prev = o; }
    }
    for (let x = x0; x <= x1; x += step) {
      let prev = at(x, y0);
      for (let y = y0 + step; y <= y1; y += step) { const o = at(x, y); if ((prev === lo && o === hi) || (prev === hi && o === lo)) { const p = prev === lo ? cross(x, y - step, x, y) : cross(x, y, x, y - step); if (p) pts.push(p); } prev = o; }
    }
    bounds.set(key, pts);
    return pts;
  };

  const DG = {
    list, seeds, at, shift, frame, boundOf,
    neighbours: (d) => list[d].nb,
    // How far apart two districts' middles are, in steps of twelve miles.
    steps: (a, b) => Math.hypot(list[a].sx - list[b].sx, list[a].sy - list[b].sy) / STEP,
    // The district a place stands in.
    of: (s) => at(s.x ?? s.at[0], s.y ?? s.at[1]),
    memo: new Map(),
  };
  MADE.set(world, DG);
  return DG;
}

/** The district at a point of the land (its number, or -1 far out to sea). */
export const districtAt = (world, x, y) => districtsOf(world).at(x, y);
