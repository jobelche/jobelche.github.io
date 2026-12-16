// Borders as lines on the land. The world keeps, for every cell of its land, whose it is
// (gen/domains.js); here the edges between cells of different owners are joined up into
// lines and rounded, once for a world, so that a border is drawn where it runs on the
// ground and not along the sides of hexes.
const KEPT = new WeakMap();

// Chains of cell edges where owner(a) is on the left and the other side is another's.
// kind(v, o): what the edge between owner v and neighbour o is ('', to leave it out).
function trace(raster, land, W, H, CS, kind) {
  const next = new Map(); // from a corner: [to corner, kind, owner]
  const key = (x, y) => y * (W + 1) + x;
  const add = (ax, ay, bx, by, k, v) => { const a = key(ax, ay); if (!next.has(a)) next.set(a, []); next.get(a).push([key(bx, by), k, v, false]); };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, v = raster[i];
    if (v < 0 || !land[i]) continue;
    const side = (dx, dy, ax, ay, bx, by) => {
      const x1 = x + dx, y1 = y + dy, n = y1 * W + x1, off = x1 < 0 || y1 < 0 || x1 >= W || y1 >= H;
      if (!off && raster[n] === v) return;
      const k = off || !land[n] ? '' : kind(v, raster[n]);
      if (k) add(ax, ay, bx, by, k, v);
    };
    // (Going round the cell with the cell on the left.)
    side(0, -1, x + 1, y, x, y); side(-1, 0, x, y, x, y + 1); side(0, 1, x, y + 1, x + 1, y + 1); side(1, 0, x + 1, y + 1, x + 1, y);
  }
  const lines = [];
  for (const [start, outs] of next) for (const e of outs) {
    if (e[3]) continue;
    // Walk back is not needed for a picture: begin anywhere and follow on while the kind and owner hold.
    const pts = [start];
    let cur = e;
    while (cur && !cur[3]) {
      cur[3] = true; pts.push(cur[0]);
      const cand = (next.get(cur[0]) || []).find((n) => !n[3] && n[1] === e[1] && n[2] === e[2]);
      cur = cand || null;
    }
    if (pts.length < 3) continue;
    // Corners to points: the middles of the edges (a stair becomes a slope), rounded twice.
    let P = [];
    for (let k = 1; k < pts.length; k++) { const a = pts[k - 1], b = pts[k]; P.push([((a % (W + 1)) + (b % (W + 1))) / 2 * CS, (((a / (W + 1)) | 0) + ((b / (W + 1)) | 0)) / 2 * CS]); }
    const closed = pts[0] === pts[pts.length - 1];
    for (let pass = 0; pass < 2; pass++) {
      const Q = closed ? [] : [P[0]];
      for (let k = 0; k < P.length - (closed ? 0 : 1); k++) { const a = P[k], b = P[(k + 1) % P.length]; Q.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); }
      if (!closed) Q.push(P[P.length - 1]); else Q.push(Q[0]);
      P = Q;
    }
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of P) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    lines.push({ pts: P, kind: e[1], owner: e[2], box: [x0, y0, x1, y1] });
  }
  return lines;
}

// A world's borders: of realms ('between' two realms, or 'edge' where a realm's land gives
// way to nobody's) and of provinces within a realm.
export function bordersOf(world) {
  const D = world.domains;
  if (!D || !D.land) return null;
  let B = KEPT.get(D);
  if (!B) {
    const provinces = world.provinces || [];
    B = {
      realms: trace(D.realm, D.land, D.W, D.H, D.CS, (v, o) => (o < 0 ? 'edge' : v < o ? 'between' : 'other')),
      provinces: trace(D.province, D.land, D.W, D.H, D.CS, (v, o) => (o > v && provinces[o] && provinces[v] && provinces[o].realm === provinces[v].realm ? 'between' : '')),
      fill: null,
      // Where trustworthy maps end and hearsay begins (gen/knowledge.js: the land's own raster).
      known: D.know ? trace(Int8Array.from(D.know, (v) => (v >= 0.4 * 255 ? 1 : v >= 0.08 * 255 ? 0 : -2)), D.land, D.W, D.H, D.CS, (v, o) => (v === 1 && o === 0 ? 'edge' : '')) : [],
    };
    KEPT.set(D, B);
  }
  return B;
}

// The realms' colours over their land, as a picture one pixel to a cell (stretched and
// softened when it is drawn).
export function realmWash(world) {
  const B = bordersOf(world), D = world.domains;
  if (!B || typeof document === 'undefined') return null;
  if (!B.fill) {
    const c = document.createElement('canvas'); c.width = D.W; c.height = D.H;
    const g = c.getContext('2d'), img = g.createImageData(D.W, D.H), d = img.data;
    const rgb = world.realms.map((r) => { const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(r.color) || [0, '80', '80', '80']; return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)]; });
    for (let k = 0; k < D.realm.length; k++) { const v = D.realm[k]; if (v < 0 || !D.land[k] || !rgb[v]) continue; d[k * 4] = rgb[v][0]; d[k * 4 + 1] = rgb[v][1]; d[k * 4 + 2] = rgb[v][2]; d[k * 4 + 3] = 255; }
    g.putImageData(img, 0, 0);
    B.fill = c;
  }
  return B.fill;
}
