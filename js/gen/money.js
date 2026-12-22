// Whose money is good where.
//
// Any money is a promise that somebody else will take it. A bead of river shell keeps that
// promise as far as people know the river; struck metal keeps it much further, since it
// lasts, can be weighed, and is worth something melted. So each money has a reach
// (data/currencies.json, "reach": the miles from its own people within which it passes at
// face; beyond that it halves with every such distance more), and struck metal never falls
// below what it weighs ("metal"). Where many roads and ships meet, the changers know more
// kinds of money and take them from further off; in a village at the end of a cart track
// hardly anything passes but its own.
//
// hubOf is that: from 0 (nobody comes through) to 1 (a great crossroads), by the travellers
// who pass in a day (gen/roadlines.js) and the ships that call (gen/sea.js). It also bears on
// what the town itself pays in (gen/styles.js, data/economies.json).
import { TABLES } from './tables.js';
import { HEX } from './hexgrid.js';
import { CULTURES } from './culture.js';

const A = TABLES.currencies.abroad, MI = 12 / (HEX * Math.sqrt(3));
const ships = new WeakMap();
export function hubOf(world, s) {
  if (!world || !s) return 0;
  if (!ships.has(world)) { const n = new Map(); for (const r of world.seaRoutes || []) for (const k of [r.a, r.b]) n.set(k, (n.get(k) || 0) + 1); ships.set(world, n); }
  const road = Math.log2(Math.max(1, (s.passes || 0) / A.hub.from)) / Math.log2(A.hub.full / A.hub.from), sea = Math.min(A.hub.seaMost, (ships.get(world).get(s.id) || 0) * A.hub.ship);
  return Math.round(Math.max(0, Math.min(1, road + sea)) * 100) / 100;
}
const bandOf = (v) => A.bands.find((b) => v >= b.from) || A.bands[A.bands.length - 1];

// What a stranger's purse is worth in a town: gold and silver first, then the money of every
// other people of the world that has come near enough to be known. v: the town's civic
// choices (its style); traits: what its people are.
export function purseOf(world, s, v) {
  const E = TABLES.economies.find((e) => e.key === v.economy), C = CULTURES[s.culture] || {}, own = C.coinage && C.coinage.key, shuns = (C.traits || []).includes('shuns:gold');
  const metal = shuns && !(E && E.closed) ? A.shunned : E && E.metal ? E.metal : A.plain, out = { hub: hubOf(world, s), metal: { worth: metal.worth, says: metal.says }, rows: [], unknown: [] };
  if (!world || !E || E.closed) return out;
  const near = new Map();
  for (const t of world.settlements) {
    const P = CULTURES[t.culture], m = P && P.coinage;
    if (!m || !m.reach || m.key === own) continue;
    const d = Math.hypot((t.x ?? t.at[0]) - (s.x ?? s.at[0]), (t.y ?? t.at[1]) - (s.y ?? s.at[1])) * MI, was = near.get(m.key);
    if (!was || d < was.miles) near.set(m.key, { money: m, people: P.name, miles: d });
  }
  const wide = A.known[0] + (A.known[1] - A.known[0]) * out.hub;
  for (const { money: m, people, miles } of near.values()) {
    const R = m.reach * wide;
    let worth = miles <= R ? 1 : 0.5 ** ((miles - R) / R);
    if (m.metal) worth = shuns ? Math.min(worth, A.shunned.worth) : Math.max(worth, m.metal * metal.worth);
    out.rows.push({ key: m.key, name: m.name, people, miles: Math.round(miles), worth: Math.round(worth * 100) / 100, says: bandOf(worth).says, passes: worth >= A.least });
  }
  out.rows.sort((a, b) => b.worth - a.worth || a.miles - b.miles);
  out.unknown = out.rows.filter((r) => !r.passes).sort((a, b) => a.miles - b.miles).map((r) => r.name);
  out.rows = out.rows.filter((r) => r.passes);
  return out;
}
