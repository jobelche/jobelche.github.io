// What the page needs of a town beside its plain facts: the lie of its ground, where its
// pulls are felt, and which stretches of street cross water. A town as it is made
// (places/city.js) answers such questions with functions of its own; functions cannot be
// sent from one thread to another, so everything the drawing and the pages ask is read
// off here once, as plain numbers, and the page asks only this. A town made on another
// thread (places/worker.js) arrives with this already filled in and no functions at all.
import { TABLES } from '../gen/tables.js';

const RELIEF = 200, WASH = 150;

export function viewOf(city) {
  if (city.view) return city.view;
  const B = city.B, v = {};
  // The height of the ground, on the grid the hill shading is drawn from.
  {
    const n = RELIEF, step = (2 * B) / n, e = new Float32Array((n + 1) * (n + 1));
    let lo = Infinity, hi = -Infinity;
    for (let y = 0; y <= n; y++) for (let x = 0; x <= n; x++) { const h = city.elevM(-B + x * step, -B + y * step); e[y * (n + 1) + x] = h; if (h < lo) lo = h; if (h > hi) hi = h; }
    v.relief = { n, e, lo, hi };
  }
  // From the lowest street to the highest (places/facts.js).
  {
    let lo = Infinity, hi = -Infinity;
    for (let k = 0; k < 64; k++) { const a = k * 2.4, d = city.R * Math.sqrt((k + 0.5) / 64); const e = city.elevM(Math.cos(a) * d, Math.sin(a) * d); lo = Math.min(lo, e); hi = Math.max(hi, e); }
    v.rise = hi - lo;
  }
  // How built the ground is and which pulls are felt there (places/pulls.js), for the wash.
  if (city.pullAt) {
    const n = WASH, step = (2 * B) / n, keys = Object.keys(TABLES.pulls.pulls);
    const built = new Float32Array(n * n), pulls = {};
    for (const k of keys) pulls[k] = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = -B + (i + 0.5) * step, y = -B + (j + 0.5) * step, o = j * n + i;
      if (city.inWater && city.inWater(x, y, 0)) continue;
      built[o] = city.builtAt(x, y);
      if (built[o] <= 0) continue;
      const P = city.pullAt(x, y);
      for (const k of keys) pulls[k][o] = P[k] || 0;
    }
    v.wash = { n, built, pulls };
  } else v.wash = null;
  // Where a street runs over the river and what carries it: a bridge, a ford, or a ferry.
  v.spans = [];
  city.streets.forEach((st, si) => {
    if (st.kind === 'lane') return;
    for (let i = 1; i < st.pts.length; i++) {
      const [ax, ay] = st.pts[i - 1], [bx, by] = st.pts[i], mx = (ax + bx) / 2, my = (ay + by) / 2;
      if (!city.inRiver(mx, my, 2) || city.inSea(mx, my)) continue;
      v.spans.push([si, i, city.crossKind ? city.crossKind(mx, my) : 'bridge']);
    }
  });
  return (city.view = v);
}

// The town as it can be sent between threads: its view read off, its functions left behind.
export function bareCity(city) {
  viewOf(city);
  const out = {};
  for (const [k, val] of Object.entries(city)) if (typeof val !== 'function' && k[0] !== '_') out[k] = val;
  return out;
}
