// Traits and conditions: the logic that keeps the tables from being drawn at random.
//
// Everything a world is made of comes out of the JSON tables in /data. An entry in a
// table can say when it makes sense, in terms of what is already known:
//   "needs": ["warm", ["coast", "river"]]   all of these (an inner list means any one)
//   "not":   ["cold", "desert"]             none of these
//   "likes": { "forest": 2, "cold": 1 }     how much likelier each of these makes it
//   "kin":   ["hearth", "borov"]            only for these culture families
//   "gives": ["herding", "nomad"]           what choosing it adds to what is known
// "What is known" is a set of traits, handed down and added to at each step: the land
// gives some (cold, wet, forest, coast ...), then the family, then the people's way of
// life, then the way they build, then their faith, then the town. So a later choice
// inherits every earlier one: no palm wine is poured in a cold mountain village, no
// sea-god is worshipped inland, and no temple of timber is raised where there are no
// trees.
//
// Some traits come in amounts, not just yes or no (how cold, how wet); "likes" is
// weighed by the amount.

// What the land of one hex gives.
export function landTraits(hx) {
  const amt = {}, t = hx.t ?? 0.5, m = hx.m ?? 0.5, b = hx.biome;
  const set = (k, v) => { if (v > 0) amt[k] = Math.max(amt[k] || 0, v); };
  set('cold', Math.max(0, 0.5 - t) * 2); set('warm', Math.max(0, t - 0.5) * 2);
  set('wet', Math.max(0, m - 0.5) * 2); set('dry', Math.max(0, 0.45 - m) * 2);
  if (t > 0.8) set('hot', 1);
  if (b === 'desert') { set('desert', 1); set('dry', 0.8); }
  if (b === 'forest') set('forest', 1);
  if (b === 'grass' || b === 'plains') set('grass', 0.6);
  if (b === 'hills' || b === 'mountain' || b === 'snow') { set('hills', 1); set('high', 1); }
  if (b === 'mountain' || b === 'snow') set('mountain', 1);
  if (b === 'swamp') { set('swamp', 1); set('wet', 0.6); }
  if (b === 'tundra' || b === 'snow') set('cold', 0.8);
  if (hx.river) set('river', 1);
  if (hx.coastal || b === 'beach') set('coast', 1);
  if (hx.lakeside) set('lake', 1);
  return amt;
}
// A trait counts as present once there is a fair amount of it.
const PRESENT = 0.25;
export const has = (ctx, k) => (ctx[k] || 0) >= PRESENT;
// What is known, with more added (the earlier knowledge is not changed).
export function plus(ctx, gives, amount = 1) {
  const out = { ...ctx };
  for (const k of gives || []) out[k] = Math.max(out[k] || 0, amount);
  return out;
}
// The traits of several lands at once (a people's homeland of many provinces).
export function blend(list) {
  const out = {};
  for (const c of list) for (const [k, v] of Object.entries(c)) out[k] = (out[k] || 0) + v / list.length;
  return out;
}
export function allowed(e, ctx) {
  if (e.kin && !e.kin.some((f) => has(ctx, `kin:${f}`))) return false;
  if (e.needs) for (const n of e.needs) if (!(Array.isArray(n) ? n.some((k) => has(ctx, k)) : has(ctx, n))) return false;
  if (e.not) for (const n of e.not) if (has(ctx, n)) return false;
  return true;
}
export function fit(likes, ctx) {
  let s = 0;
  if (likes) for (const [k, w] of Object.entries(likes)) s += w * (ctx[k] || 0);
  return s;
}
// The entries of a table that make sense here, each with its chance: its own weight,
// raised by how well it likes what is known. If nothing is allowed the whole table is
// offered, so a draw never fails.
export function offers(table, ctx, opts = {}) {
  let list = table.filter((e) => allowed(e, ctx) && (!opts.skip || !opts.skip(e)));
  if (!list.length) list = table.filter((e) => !opts.skip || !opts.skip(e));
  if (!list.length) list = table;
  return list.map((e) => [e, (e.weight ?? 3) * (opts.base ?? 0.5) + (e.weight ?? 3) * fit(e.likes, ctx) * (opts.pull ?? 1) + (opts.bonus ? opts.bonus(e) : 0)]).map(([e, w]) => [e, Math.max(0.001, w)]);
}
export const draw = (rng, table, ctx, opts) => rng.weighted(offers(table, ctx, opts));
// The best-fitting entry, with a little luck in it (for choices that should follow the
// land closely).
export function best(rng, table, ctx, opts = {}) {
  let top = null, ts = -Infinity;
  for (const [e, w] of offers(table, ctx, opts)) { const sc = w + rng.next() * (opts.luck ?? 1); if (sc > ts) { ts = sc; top = e; } }
  return top;
}
