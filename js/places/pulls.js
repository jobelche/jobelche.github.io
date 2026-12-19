// What draws people where inside a town.
//
// A town is not cut into quarters with a rule for each. There are places in it that make
// some things likelier near them, each fading with distance (data/pulls.json): the
// waterfront, the old middle and its market, the barracks, the gates, the edge of the
// town, the temple, the high ground, the foul end (downstream, or downwind where there is
// no river) and the side its works lie on. A spot may feel several at once, and nothing
// is forbidden anywhere: a fishmonger uptown is only rare.
//
// From the pulls on a spot come: what is likely to be built there, what trade a shop
// there is likely to keep (trades also gather beside their own kind, or keep apart where
// every street needs one), who is likely to live there, and what the ground is worth.
// Each town draws how strongly it sorts itself, so some keep every trade to its own
// street and some are a jumble.
//
// The dice here are the pulls' own (seeded from the town's), so the town's streets and
// lots are what they would have been without them.
import { TABLES } from '../gen/tables.js';
import { makeRng } from '../gen/rng.js';
import { PRODUCE } from '../gen/land.js';

const T = TABLES.pulls;
export const PULLS = T.pulls;
export const PULL_KEYS = Object.keys(PULLS);
const clamp = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const bell = (d, reach) => Math.exp(-(d * d) / (2 * reach * reach));

/** The pulls of one town. env gives what the town knows of itself:
 *   s, R            the place and the radius of its built middle
 *   anchors         its old middle, market, temple, keep, harbour (read as they stand)
 *   density(x, y)   how built up a spot is (0 .. 1)
 *   height(x, y)    how high it stands
 *   harbour()       its harbour, if it has one (read when asked)
 *   shore(x, y)     0 .. 1: how near a spot is to water that boats use
 *   exits()         its roads out: each a line of points from outside in
 *   river           the stretches of its river, in order, if it has one
 *   dry(x, y)       whether a spot is dry ground
 *   plain           true for a village, fort or camp: nothing is added to what it builds */
// Who else is likely to live at a spot, beside what any house may hold: read off the
// pulls felt at the building and how strongly this town sorts itself ('lean': kept with
// the town, so that the page can ask without the town's own workings).
export function folkFor(b, lean) {
  const out = [], { sort, cats } = lean;
  for (const [k, v] of Object.entries(b.pulls || {})) {
    for (const [who, w] of PULLS[k].folk || []) out.push([who, w * v * sort]);
    if (k === 'works') for (const c of cats) for (const [who, w] of (PULLS.works.by && PULLS.works.by[c]) || []) out.push([who, w * v * sort]);
  }
  return out;
}
export function makePulls(env) {
  const { s, R, anchors, density, height } = env;
  const rng = makeRng(`${s.seed}:pulls`);
  const sort = rng.range(T.sorting[0], T.sorting[1]);
  const wind = rng.range(0, Math.PI * 2), turn = rng.range(0.5, 1.5) * Math.PI;
  const src = { barracks: [], gate: null, foul: null, works: null };
  const first = anchors[0];
  const dryNear = (x, y) => { if (!env.dry || env.dry(x, y)) return [x, y]; for (let r = 10; r < R; r += 10) for (let k = 0; k < 12; k++) { const a = (k / 12) * 6.283, px = x + Math.cos(a) * r, py = y + Math.sin(a) * r; if (env.dry(px, py)) return [px, py]; } return [x, y]; };

  // How high the built ground of the town runs, to tell its high part from the rest: the
  // high ground is the top share of it ('top' in the table), not whatever stands above
  // some height, so a town all on one hillside still has a top and a bottom.
  const hs = [];
  for (let k = 0; k < 400; k++) { const a = k * 2.399963, r = R * 1.4 * Math.sqrt((k + 0.5) / 400), x = first.x + Math.cos(a) * r, y = first.y + Math.sin(a) * r; if (density(x, y) >= 0.2) hs.push(height(x, y)); }
  hs.sort((p, q) => p - q);
  const qt = (f) => (hs.length ? hs[Math.min(hs.length - 1, Math.floor(f * hs.length))] : 0);
  const top = PULLS.high.top, hFrom = qt(1 - top * 1.5), hFull = qt(1 - top * 0.5), span = hs.length ? hs[hs.length - 1] - hs[0] : 0;

  // Where its roads come in: on each road out, the first built-up spot met from outside.
  const gates = () => {
    if (src.gate) return src.gate;
    src.gate = [];
    for (const line of env.exits ? env.exits() : []) {
      const far0 = Math.hypot(line[0][0] - first.x, line[0][1] - first.y), far1 = Math.hypot(line[line.length - 1][0] - first.x, line[line.length - 1][1] - first.y);
      const pts = far0 >= far1 ? line : line.slice().reverse();
      const p = pts.find(([x, y]) => density(x, y) >= 0.3);
      if (p && !src.gate.some((g) => Math.hypot(g[0] - p[0], g[1] - p[1]) < R * 0.2)) src.gate.push([p[0], p[1]]);
    }
    return src.gate;
  };
  // The foul end: where the river leaves the town (its line runs head to mouth), or the
  // side the wind blows to.
  const foul = () => {
    if (src.foul) return src.foul;
    let p = null;
    const segs = env.river || [];
    if (segs.length) {
      const li = segs[0].li, own = segs.filter((g) => g.li === li);
      let near = 0, nd = Infinity;
      own.forEach((g, k) => { const d = Math.hypot(g.ax - first.x, g.ay - first.y); if (d < nd) { nd = d; near = k; } });
      let best = null, bd = Infinity;
      for (let k = near; k < own.length; k++) { const d = Math.abs(Math.hypot(own[k].bx - first.x, own[k].by - first.y) - R * 0.9); if (d < bd) { bd = d; best = own[k]; } }
      if (best && bd < R * 0.5) p = [best.bx - best.uy * (best.hw + 25), best.by + best.ux * (best.hw + 25)];
    }
    if (!p) p = [first.x + Math.cos(wind) * R * 0.9, first.y + Math.sin(wind) * R * 0.9];
    return (src.foul = dryNear(p[0], p[1]));
  };
  // The works side: only a place that makes something has one.
  const cats = [...new Set((s.produce || []).map((k) => PRODUCE[k] && PRODUCE[k].cat).filter(Boolean))];
  const works = () => {
    if (src.works !== null) return src.works;
    if (!cats.some((c) => c === 'mining' || c === 'forestry') && (env.plain || !cats.length)) return (src.works = false);
    return (src.works = dryNear(first.x + Math.cos(wind + turn) * R * 0.85, first.y + Math.sin(wind + turn) * R * 0.85));
  };

  // ---- How strongly each pull is felt at a spot (0 .. 1 each).
  const REACH = Object.fromEntries(PULL_KEYS.map((k) => [k, (PULLS[k].reach || 0) * R]));
  const nearest = (pts, x, y) => { let d = Infinity; for (const p of pts) { const q = Math.hypot(p[0] - x, p[1] - y); if (q < d) d = q; } return d; };
  // (What does not change while the town is built, the lie of the land and the water's
  // edge, is worked out once for each few yards of ground and kept.)
  const kept = new Map();
  const ground = (x, y) => {
    const key = Math.round(x / 5) * 8192 + Math.round(y / 5);
    let g = kept.get(key);
    if (!g) kept.set(key, (g = [span > 0.15 && hFull > hFrom ? clamp((height(x, y) - hFrom) / (hFull - hFrom)) : 0, env.shore ? env.shore(x, y) : 0]));
    return g;
  };
  const at = (x, y) => {
    const P = {}, D = density(x, y), G0 = ground(x, y);
    // (Its anchors, read as they stand: a landmark may yet be moved to where there is room.)
    let dw = Infinity, dc = Math.hypot(first.x - x, first.y - y), db = nearest(src.barracks, x, y), dt = Infinity;
    for (const a of anchors) {
      const d = Math.hypot(a.x - x, a.y - y);
      if (a.type === 'port' || a.type === 'quay' || a.type === 'wharf') { if (d < dw) dw = d; }
      else if (a.type === 'market') { if (d < dc) dc = d; }
      else if (a.type === 'keep') { if (d < db) db = d; }
      else if (a.type === 'temple') { if (d < dt) dt = d; }
    }
    if (env.harbour && env.harbour()) P.water = Math.max(bell(dw, REACH.water), G0[1]);
    P.centre = bell(dc, REACH.centre);
    P.barracks = bell(db, REACH.barracks);
    P.gate = bell(nearest(gates(), x, y), REACH.gate);
    P.temple = bell(dt, REACH.temple);
    P.edge = clamp((PULLS.edge.thin - D) / PULLS.edge.thin) * clamp(D / 0.04);
    P.high = G0[0] * clamp(D / 0.25);
    const f = foul(), w = works();
    P.foul = bell(Math.hypot(f[0] - x, f[1] - y), REACH.foul);
    P.works = w ? bell(Math.hypot(w[0] - x, w[1] - y), REACH.works) : 0;
    return P;
  };
  // What the ground is worth there (0 cheap .. 1 dear).
  const valueOf = (P) => { let v = T.value.base; for (const k of PULL_KEYS) if (P[k]) v += PULLS[k].value * P[k]; return clamp(v); };
  // How much likelier (above 1) or rarer (below) the pulls on a spot make a kind of thing.
  const lean = (table, key, P) => {
    let f = 1;
    for (const k of PULL_KEYS) { const w = P[k] && PULLS[k][table] && PULLS[k][table][key]; if (w) f *= w > 0 ? 1 + w * P[k] * sort : 1 / (1 - w * P[k] * sort); }
    return f;
  };
  const typeFit = (type, P, V) => lean('types', type, P) * Math.exp((T.value.types[type] || 0) * (V - 0.5) * sort);

  /** A ward's mix of buildings as it stands at one spot: each kind made likelier or rarer
   *  by the pulls there and by what the ground is worth, with the kinds the pulls bring. */
  const mix = (list, x, y, can = () => true) => {
    const P = at(x, y), V = valueOf(P), out = new Map();
    for (const [type, w] of list) out.set(type, w * typeFit(type, P, V));
    // (What a pull brings, it brings chiefly where it is felt; but a little of it anywhere in
    // the town, 'stray': the odd warehouse uptown, the one great house down by the tanneries.)
    if (!env.plain) for (const k of PULL_KEYS) { const here = P[k] > T.show ? P[k] : 0; if (P[k] == null) continue; for (const [type, w] of PULLS[k].adds || []) if (can(type)) out.set(type, (out.get(type) || 0) + w * (here + T.stray) * sort * Math.exp((T.value.types[type] || 0) * (V - 0.5) * sort)); }
    return [...out].filter(([, w]) => w > 0);
  };
  // (Of a building already placed: by what was written on it when it was built.)
  const fit = (type, b) => typeFit(type, b.pulls || {}, b.value ?? 0.5);

  // ---- Shops: a trade leans to its pulls, gathers beside its own kind (or keeps apart,
  // where every street needs one), and is likeliest of all in the quarter named for it.
  const shops = [], counts = new Map();
  const shopLocal = (x, y, quarterShop) => {
    const P = at(x, y), S = T.shops;
    return {
      loose: S.loose,
      // (share: the trade's share of all shops by the table. A trade that has had more than
      // its share so far is that much less likely to get the next shop, and one that has
      // had less, likelier: where a trade goes is the pulls' business, how many there are
      // of it is the table's.)
      factor: (kind, share) => {
        let n = 0;
        for (const o of shops) if (o.kind === kind && Math.hypot(o.x - x, o.y - y) < S.reach) n++;
        const beside = S.spread.includes(kind) ? 1 / (1 + 1.5 * n) : 1 + S.cluster * sort * Math.min(3, n);
        const due = share ? Math.max(0.15, Math.min(4, (share * (shops.length + 12)) / ((counts.get(kind) || 0) + share * 12))) : 1;
        return lean('shops', kind, P) * beside * due * (quarterShop === kind ? S.named : 1);
      },
    };
  };
  const noteShop = (b) => { if (b.shop) { shops.push({ kind: b.shop, x: b.cx, y: b.cy }); counts.set(b.shop, (counts.get(b.shop) || 0) + 1); } };
  const dropShop = (b) => { const k = shops.findIndex((o) => o.x === b.cx && o.y === b.cy); if (k >= 0) { counts.set(shops[k].kind, counts.get(shops[k].kind) - 1); shops.splice(k, 1); } };

  /** What is written on a building of what draws on it: the pulls felt there (those
   *  strong enough to say), and what its ground is worth. */
  const mark = (b) => {
    const P = at(b.cx, b.cy), felt = {};
    for (const k of PULL_KEYS) if (P[k] >= T.show) felt[k] = Math.round(P[k] * 20) / 20;
    b.pulls = felt; b.value = Math.round(valueOf(P) * 100) / 100;
    // (The keep and the first few barracks are what the soldiers' quarter gathers round.)
    if ((b.type === 'barracks' || b.type === 'keep') && src.barracks.length < 3) src.barracks.push([b.cx, b.cy]);
  };
  // Who else is likely to live at a spot, beside what any house may hold.
  const folk = (b) => folkFor(b, { sort, cats });

  /** What has gathered where, once the town is built: for each pull that is felt in it,
   *  how many buildings stand under it and the kinds commoner there than in the town at
   *  large (for the town's page and the key to its map). */
  const gathered = (buildings, labelOf) => {
    const all = new Map();
    for (const b of buildings) { const k = b.type === 'shop' && b.shop ? b.shop : b.type; all.set(k, (all.get(k) || 0) + 1); }
    const out = [];
    for (const key of PULL_KEYS) {
      const here = buildings.filter((b) => b.pulls && (b.pulls[key] || 0) >= 0.5);
      if (here.length < 3) continue;
      const got = new Map();
      for (const b of here) { const k = b.type === 'shop' && b.shop ? b.shop : b.type; got.set(k, (got.get(k) || 0) + 1); }
      const top = [...got].map(([k, n]) => [k, n, (n / here.length) / (all.get(k) / buildings.length)]).filter(([k, n, lift]) => n >= 2 && lift > 1.25 && k !== 'house').sort((a, b) => b[2] * Math.sqrt(b[1]) - a[2] * Math.sqrt(a[1])).slice(0, 4);
      out.push({ key, label: PULLS[key].label, n: here.length, top: top.sort((a, b) => b[1] - a[1]).map(([k, n]) => [labelOf(k), n]) });
    }
    return out;
  };

  return { sort, at, valueOf, mix, fit, shopLocal, noteShop, dropShop, mark, folk, gathered, cats,
    // Where a named quarter of a given kind belongs: the spot of the built town where the
    // pull that suits it is strongest, clear of the quarters already placed.
    seat: (trait, taken) => {
      const key = PULL_KEYS.find((k) => (PULLS[k].traits || []).includes(trait));
      if (!key) return null;
      let best = null, bs = 0.35;
      for (let k = 0; k < 90; k++) {
        const a = rng.range(0, Math.PI * 2), r = R * rng.range(0, 1.25), x = first.x + Math.cos(a) * r, y = first.y + Math.sin(a) * r;
        if (density(x, y) < 0.15 || taken.some((q) => Math.hypot(q.x - x, q.y - y) < R * 0.3)) continue;
        const v = at(x, y)[key] || 0;
        if (v > bs) { bs = v; best = { x, y, pull: key }; }
      }
      return best;
    },
  };
}
