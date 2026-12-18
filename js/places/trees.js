// The trees of a town: what species each one is.
//
// Where a town's trees stand is the town's own business (places/city.js: gardens behind
// houses, the river bank, the orchards, the burying ground). What they are follows the
// land, by the table of species (data/trees.json) and the same rules as everything else
// that follows the land (gen/traits.js): a species grows where its 'needs' are met and
// nothing in its 'not' is there, and is commoner the better it 'likes' the place.
//
//   - A town's own trees are of the few species that suit its land best, the commonest
//     first; along its water, of those that grow by water.
//   - An orchard is planted: it is of the tree its crop names, or of any orchard tree the
//     climate would not kill, native or not (a native one likelier).
//   - A town of any size has a few exotics in its gardens: species brought from elsewhere
//     that could not grow wild here but live if tended. A village has none.
//   - A burying ground has one kind of tree.
//
// Nothing here throws the town's own dice: each choice is settled by where the tree
// stands, so a town's houses and streets are what they were before its trees had names.
import { TABLES, byKey } from '../gen/tables.js';
import { landTraits, allowed, fit, has } from '../gen/traits.js';
import { makeRng } from '../gen/rng.js';

const T = TABLES.trees;
export const SPECIES = byKey(T.species);
const hash01 = (x, y, k = 0) => { const v = Math.sin(x * 12.9898 + y * 78.233 + k * 37.719) * 43758.5453; return v - Math.floor(v); };
// (As gen/traits.js weighs any table: its own weight, raised by how well it likes the place.)
const weigh = (e, ctx) => Math.max(0.001, e.weight * 0.5 + e.weight * fit(e.likes, ctx));
// Would the climate kill it outright? ('not' holds for a planted tree; 'needs' does not.
// And a tender one lives only where it is warm, however it is tended.)
const survives = (e, ctx) => allowed({ not: e.not }, ctx) && (!e.tender || has(ctx, 'warm') || has(ctx, 'desert'));
const pickBy = (list, u) => { let r = u * list.reduce((a, [, w]) => a + w, 0); for (const [e, w] of list) if ((r -= w) <= 0) return e; return list[list.length - 1][0]; };

/** What is known of the land a town's trees grow in. */
export function treeLand(s) {
  const c = s.climate || {};
  return landTraits({ t: c.t, m: c.m, biome: s.biome, river: !!(s.river || s.rivers && s.rivers.length), coastal: !!s.coastal, lakeside: !!s.lakeside });
}

/** The species a town's trees may be: its own few, its waterside ones, its exotics, its
 *  grave tree. (The same for a town every time it is asked.) */
export function treesOf(s) {
  const ctx = treeLand(s), rng = makeRng(`${s.seed || s.id}:trees`), all = T.species;
  const wild = all.filter((e) => allowed(e, ctx));
  const ranked = (list, by) => list.map((e) => [e, by(e) * (0.7 + rng.next() * 0.6)]).filter(([, w]) => w > 0).sort((a, b) => b[1] - a[1]);
  let own = ranked(wild.filter((e) => e.only !== 'waterside'), (e) => weigh(e, ctx)).slice(0, T.town.palette);
  if (!own.length) own = [[SPECIES.scrub, 1]];
  const waterside = ranked(wild.filter((e) => e.waterside), (e) => weigh(e, ctx)).slice(0, T.town.waterside);
  const share = T.exotic.share[s.tier] || 0;
  const exotic = share > 0 ? ranked(all.filter((e) => e.exotic && !allowed(e, ctx) && survives(e, ctx)), (e) => e.exotic).slice(0, T.exotic.kinds) : [];
  const grave = ranked(wild.filter((e) => e.grave), (e) => e.grave * weigh(e, ctx))[0] || own[0];
  const orchard = all.filter((e) => e.orchard && survives(e, ctx)).map((e) => [e, e.orchard * (allowed(e, ctx) ? T.orchards.native : 1)]);
  return { ctx, own, waterside, exotic, share, grave: grave[0], orchard };
}

/** Give every tree of a town its species. Each tree is [x, y, crown, kind, where]: 'where'
 *  says how it came to stand there ('water' on a bank, 'grave', 'orchard' with the field it
 *  is in and the trees its crop names, or nothing for a garden tree) and is replaced by the
 *  species' key; 'kind' becomes the species' own (leaf, pine or palm). Returns the names of
 *  what grows here, for the town's page. */
export function nameTrees(s, trees, R, nearWater) {
  const K = treesOf(s), seen = { own: new Map(), exotic: new Map(), orchard: new Map() };
  const count = (m, e) => m.set(e.name, (m.get(e.name) || 0) + 1);
  const fieldTree = new Map();
  for (const tr of trees) {
    const [x, y, , , where] = tr;
    let e = null;
    if (where && where.orchard != null) {
      // (One kind of tree to an orchard: settled by the orchard, not tree by tree.)
      if (!fieldTree.has(where.orchard)) {
        const named = (where.species || []).map((k) => SPECIES[k]).filter(Boolean), u = hash01(where.at[0], where.at[1], 5);
        fieldTree.set(where.orchard, named.length ? named[Math.min(named.length - 1, Math.floor(u * named.length))] : K.orchard.length ? pickBy(K.orchard, u) : K.own[0][0]);
      }
      e = fieldTree.get(where.orchard); count(seen.orchard, e);
    } else if (where === 'grave') { e = K.grave; count(seen.own, e); }
    else if (K.waterside.length && (where === 'water' || (nearWater && nearWater(x, y))) && hash01(x, y, 1) < T.town.watersideShare) { e = pickBy(K.waterside, hash01(x, y, 2)); count(seen.own, e); }
    else if (K.exotic.length && Math.hypot(x, y) < R * T.exotic.within && hash01(x, y, 3) < K.share) { e = pickBy(K.exotic, hash01(x, y, 4)); count(seen.exotic, e); }
    else { e = pickBy(K.own, hash01(x, y, 2)); count(seen.own, e); }
    tr[3] = e.kind; tr[4] = e.key;
  }
  const names = (m) => [...m].sort((a, b) => b[1] - a[1]).map(([n]) => n);
  return { own: names(seen.own), exotic: names(seen.exotic), orchard: names(seen.orchard) };
}
