// Stages: forts and guard posts. Each is placed for a reason that a reader can see on
// the map:
//  - a desert spring that controls a crossing,
//  - a pass through the mountains,
//  - the edge of a province where it meets the unclaimed wilds,
//  - the border between two realms,
//  - and, once roads exist, a guard post wherever a road crosses a realm's border.
import { neighbors, hexDistance } from './hexgrid.js';

export function placeForts({ rng, hexes, settlements, addSettlement, inCore }) {
  const fortOK = (hx) => !hx.water && hx.settlement < 0 && hx.biome !== 'snow' && inCore(hx.i, 4) && !settlements.some((o) => hexDistance(o.hex, hx.i) < 3);
  const sites = [];
  for (const hx of hexes) {
    if (!fortOK(hx)) continue;
    const ns = neighbors(hx.i).filter((n) => n >= 0).map((n) => hexes[n]);
    if (hx.spring && hx.biome === 'desert') sites.push({ hx, why: 'spring', s: 3 + rng.next() });
    const mtn = ns.filter((n) => n.biome === 'mountain' || n.biome === 'snow').length;
    if ((hx.biome === 'hills' || hx.biome === 'mountain') && mtn >= 3 && ns.some((n) => !['mountain', 'snow'].includes(n.biome) && !n.water)) sites.push({ hx, why: 'pass', s: 2 + rng.next() });
    if (hx.realm >= 0 && ns.some((n) => !n.water && n.realm >= 0 && n.realm !== hx.realm)) sites.push({ hx, why: 'border', s: 1.5 + rng.next() });
    if (hx.realm >= 0 && ns.some((n) => !n.water && n.realm < 0) && hx.cap > 0) sites.push({ hx, why: 'wilds', s: 1.8 + rng.next() });
  }
  sites.sort((x, y) => y.s - x.s);
  const perWhy = { spring: 0, pass: 0, border: 0, wilds: 0 };
  const maxPer = { spring: 2, pass: 2, border: 2, wilds: 3 };
  for (const f of sites) {
    if (perWhy[f.why] >= maxPer[f.why]) continue;
    if (!fortOK(f.hx) || f.hx.realm < 0) continue;
    const parent = settlements.filter((o) => o.tier !== 'village' && o.tier !== 'fort' && o.realm === f.hx.realm)
      .sort((x, y) => hexDistance(x.hex, f.hx.i) - hexDistance(y.hex, f.hx.i))[0];
    if (!parent || hexDistance(parent.hex, f.hx.i) > 12) continue;
    const fort = addSettlement(f.hx, 'fort', parent.id);
    fort.fortWhy = f.why;
    if (!fort.spring && !fort.river && f.hx.m >= 0.35) fort.cistern = true;
    perWhy[f.why]++;
    fort.pop = rng.int(4, 25) * 10;
    fort.produce = f.why === 'spring' ? ['goats'] : ['game'];
    fort.supply = parent.supply ? parent.supply.slice() : [];
  }
}

// A guard post on each side of every road that crosses between realms.
export function placeGuardPosts({ rng, hexes, settlements, addSettlement, roads }) {
  const posts = [];
  for (const r of roads) {
    const p = r.path;
    for (let k = 1; k < p.length; k++) {
      const a = hexes[p[k - 1]], b = hexes[p[k]];
      if (a.realm < 0 || b.realm < 0 || a.realm === b.realm) continue;
      for (const hx of [a, b]) {
        if (hx.settlement >= 0 || settlements.some((o) => hexDistance(o.hex, hx.i) < 2)) continue;
        const parent = settlements.filter((o) => o.tier !== 'village' && o.tier !== 'fort' && o.realm === hx.realm)
          .sort((x, y) => hexDistance(x.hex, hx.i) - hexDistance(y.hex, hx.i))[0];
        if (!parent) continue;
        const post = addSettlement(hx, 'fort', parent.id);
        post.kind = 'guard post';
        post.fortWhy = hx.river ? 'ford' : 'crossing';
        post.pop = rng.int(1, 4) * 10;
        post.produce = ['game'];
        post.supply = parent.supply ? parent.supply.slice() : [];
        posts.push(post);
      }
    }
  }
  return posts;
}
