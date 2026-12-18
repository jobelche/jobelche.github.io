// Stages: forts and guard posts. Each is placed for a reason that a reader can see on
// the map:
//  - a desert spring that controls a crossing,
//  - a pass through the mountains,
//  - the edge of a province where it meets the unclaimed wilds,
//  - the border between two realms,
//  - and, once roads exist, a guard post wherever a road crosses a realm's border.
import { hexAt, HEX } from './hexgrid.js';
import { cellAt } from './domains.js';
import { TABLES } from './tables.js';
import { foundedAt, stepsApart, groundAt } from './settlements.js';

const STEP = HEX * Math.sqrt(3), PLACES = TABLES.setting.founding.places;

// (On spots of the land: each reason is read off the land round the spot, a hex step off
// on its eight sides, and not off the six hexes next to its hex.)
export function placeForts(world) {
  const { rng, hexes, settlements, addSettlement, inCoreAt, landGrid: G, domains: D } = world;
  const F = PLACES.fort, AROUND = [...Array(8)].map((_, k) => [Math.cos(k * Math.PI / 4) * STEP, Math.sin(k * Math.PI / 4) * STEP]);
  const realmAt = (x, y) => (x < 0 || y < 0 || x >= D.W * D.CS || y >= D.H * D.CS ? -2 : D.land[cellAt(D, x, y)] ? D.realm[cellAt(D, x, y)] : -2); // (-2: no land there)
  const kindAt = (x, y) => { const i = Math.floor(x / G.SPOT), j = Math.floor(y / G.SPOT); return i < 0 || j < 0 || i >= G.w || j >= G.h ? 0 : G.kind[j * G.w + i]; };
  const clear = (at) => !settlements.some((o) => stepsApart(foundedAt(o, hexes), at) < F.apart);
  const fortOK = (at) => inCoreAt(at[0], at[1], 4) && clear(at);
  // (The ground a spring waters: the spots within half a hex step of one.)
  const watered = new Uint8Array(G.n), near = Math.round((0.5 * STEP) / G.SPOT);
  for (const [x, y] of world.springs || []) { const i0 = Math.floor(x / G.SPOT), j0 = Math.floor(y / G.SPOT); for (let dj = -near; dj <= near; dj++) for (let di = -near; di <= near; di++) { const i = i0 + di, j = j0 + dj; if (i >= 0 && j >= 0 && i < G.w && j < G.h && di * di + dj * dj <= near * near) watered[j * G.w + i] = 1; } }
  const sites = [];
  for (const p of G.spots) {
    const at = [p.x, p.y];
    if (!inCoreAt(p.x, p.y, 4)) continue;
    const here = realmAt(p.x, p.y), round = AROUND.map(([dx, dy]) => ({ k: kindAt(p.x + dx, p.y + dy), r: realmAt(p.x + dx, p.y + dy) }));
    const why = [];
    if (watered[p.q] && G.biomes[G.bio[p.q] - 1] === 'desert') why.push(['spring', 3]);
    if (p.hill && round.filter((n) => n.k === 3).length >= F.pass && round.some((n) => n.k === 1 || n.k === 2)) why.push(['pass', 2]);
    if (here >= 0 && round.some((n) => n.r >= 0 && n.r !== here)) why.push(['border', 1.5]);
    if (here >= 0 && round.some((n) => n.r === -1) && p.cap > 0 && (p.water || groundAt(world, at, 'fort').cistern)) why.push(['wilds', 1.8]);
    if (!why.length || !clear(at)) continue;
    for (const [w, s] of why) sites.push({ at, why: w, s: s + rng.next(), realm: here });
  }
  sites.sort((x, y) => y.s - x.s);
  const perWhy = { spring: 0, pass: 0, border: 0, wilds: 0 };
  for (const f of sites) {
    if (perWhy[f.why] >= F.most[f.why]) continue;
    if (!fortOK(f.at) || f.realm < 0) continue;
    const parent = settlements.filter((o) => o.tier !== 'village' && o.tier !== 'fort' && o.realm === f.realm)
      .sort((x, y) => stepsApart(foundedAt(x, hexes), f.at) - stepsApart(foundedAt(y, hexes), f.at))[0];
    if (!parent || stepsApart(foundedAt(parent, hexes), f.at) > F.parent) continue;
    const fort = addSettlement(f.at, 'fort', parent.id);
    fort.fortWhy = f.why;
    if (!fort.spring && !fort.river && groundAt(world, f.at, 'fort').m >= 0.35) fort.cistern = true;
    perWhy[f.why]++;
    fort.pop = rng.int(4, 25) * 10;
    fort.produce = f.why === 'spring' ? ['goats'] : ['game'];
    fort.supply = parent.supply ? parent.supply.slice() : [];
  }
}

// A guard post on each side of every road that crosses between realms.
export function placeGuardPosts(world) {
  const { rng, hexes, settlements, addSettlement, roads, domains: D } = world;
  const P = PLACES.post, posts = [];
  const realmAt = (x, y) => D.realm[cellAt(D, x, y)];
  const post = (at, realm) => {
    if (realm < 0 || settlements.some((o) => stepsApart(foundedAt(o, hexes), at) < P.apart)) return;
    const parent = settlements.filter((o) => o.tier !== 'village' && o.tier !== 'fort' && o.realm === realm)
      .sort((x, y) => stepsApart(foundedAt(x, hexes), at) - stepsApart(foundedAt(y, hexes), at))[0];
    if (!parent) return;
    const made = addSettlement(at, 'fort', parent.id);
    made.kind = 'guard post';
    made.fortWhy = made.river ? 'ford' : 'crossing';
    made.pop = rng.int(1, 4) * 10;
    made.produce = ['game'];
    made.supply = parent.supply ? parent.supply.slice() : [];
    posts.push(made);
  };
  for (const r of roads) {
    // Along the road's own way over the land: where it passes from one realm's ground to
    // another's, a post a little way back from the line on each side.
    const way = r.way || (r.path && r.path.way);
    if (!way || way.length < 2) continue;
    const back = Math.max(1, Math.round((P.back * STEP) / (Math.hypot(way[1][0] - way[0][0], way[1][1] - way[0][1]) || 1)));
    for (let k = 1; k < way.length; k++) {
      const ra = realmAt(way[k - 1][0], way[k - 1][1]), rb = realmAt(way[k][0], way[k][1]);
      if (ra < 0 || rb < 0 || ra === rb) continue;
      for (const [from, dir, realm] of [[k - 1, -1, ra], [k, 1, rb]]) {
        let at = way[from];
        for (let m = 1; m <= back; m++) { const q = way[from + dir * m]; if (!q || realmAt(q[0], q[1]) !== realm) break; at = q; }
        post([at[0], at[1]], realm);
      }
    }
  }
  return posts;
}
