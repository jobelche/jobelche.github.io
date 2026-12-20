// History: empires rose and fell before the present kingdoms. They chose the best
// sites, founded cities and laid roads between them. When an empire fell, some of its
// cities lived on under new masters (ancient towns in young kingdoms), others were
// abandoned (ruins, sometimes with a newer town built beside them), and its roads
// survived: kept up where people still use them, overgrown where they do not.
// Meanwhile new money makes boom towns: young, rich, and poorly connected.
import { groundAt } from './landread.js';
import { roadOf } from './landways.js';
import { TABLES } from './tables.js';
import { hexDistance, hexAt, HEX } from './hexgrid.js';
import { placeName } from './names.js';
import { landTraits, allowed } from './traits.js';

// What the old empires were called, and why a town booms, are data (data/history.json).
const HISTORY = TABLES.history, EMPIRE_NAMES = HISTORY.empires.words, BOOM_REASONS = HISTORY.booms;

// How far an old empire reached is measured on the land, from the spot its heart stood on
// (a round as large as the six-sided shape that many hex steps used to give).
const STEP = HEX * Math.sqrt(3), ROUND = 0.93;
export const empireAt = (e, hexes) => e.at || [hexes[e.center].x, hexes[e.center].y];
export const inEmpireAt = (e, at, part = 1) => Math.hypot(at[0] - e.at[0], at[1] - e.at[1]) <= e.radius * part * ROUND * STEP;
export function inEmpire(e, hexes, i, part = 1) { const at = empireAt(e, hexes); return Math.hypot(hexes[i].x - at[0], hexes[i].y - at[1]) <= e.radius * part * ROUND * STEP; }

// The old empires are sited on the land, like the towns of the present: their hearts and
// their cities on the best-fed spots (gen/habitability.js), their reach and the room
// between their cities measured as the crow flies, a lost city standing at its own spot
// (where the map and the country close up both show its ruin), and their roads found
// from spot to spot.
export function buildEmpires(world) {
  const { rng, hexes, settlements, ways, inCoreAt } = world;
  const spotOf = (s) => s.at, steps = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) / STEP;
  // ---- Empires: oldest first. Each held a region for a few centuries.
  const empires = [];
  const nEmp = rng.int(2, 4);
  // Spread the empires from deep antiquity to a fall within living memory or so.
  const first = -rng.int(1800, 3000), last = -rng.int(60, 260);
  const cuts = [first, ...[...Array(nEmp - 1)].map(() => rng.int(first + 200, last - 150)).sort((a, b) => a - b), last];
  // The best-fed spots of the land, best first (each with its hex, for the stages that ask one).
  const good = ((world.landGrid && world.landGrid.spots) || []).filter((p) => p.cap > 0).map((p) => ({ p, at: [p.x, p.y] })).sort((a, b) => b.p.cap - a.p.cap);
  for (let k = 0; k < nEmp; k++) {
    const start = cuts[k] + (k ? rng.int(-60, 60) : 0);
    const end = Math.min(start + rng.int(500, 900), Math.max(start + 120, cuts[k + 1] - rng.int(0, 80)));
    // Centre somewhere fertile; older empires may have reached far beyond today's core.
    // (One of the forty best spots within reach, a hex step or more apart.)
    const pool = [];
    for (const c of good) {
      if (pool.length > 40) break;
      if (!inCoreAt(c.at[0], c.at[1], k === 0 ? 14 : 6) || pool.some((o) => steps(o.at, c.at) < 1)) continue;
      pool.push(c);
    }
    const center = pool[rng.int(0, Math.min(pool.length - 1, 40))] || good[0];
    empires.push({
      id: k, name: `${rng.pick(HISTORY.empires.prefixes)}${placeName(rng)} ${rng.pick(EMPIRE_NAMES)}`,
      start, end, at: center.at, radius: rng.int(10, 18), cities: [],
    });
  }

  // ---- Empire cities: on the best ground within reach. A living town on (or right
  // next to) the site means the town is that old; otherwise the site is a ruin.
  const ruins = [], taken = [];
  for (const e of empires) {
    const want = rng.int(4, 8), reach = e.radius * ROUND;
    for (const c of good) {
      if (e.cities.length >= want) break;
      if (steps(c.at, e.at) > reach) continue;
      if (e.cities.some((o) => steps(o.at, c.at) < 5) || taken.some((o) => steps(o, c.at) < 1)) continue;
      taken.push(c.at);
      const founded = e.start + rng.int(0, Math.floor((e.end - e.start) * 0.5));
      const alive = settlements.find((s) => s.tier !== 'village' && steps(spotOf(s), c.at) <= 1.4)
        || (rng.chance(0.3) && settlements.find((s) => s.tier === 'village' && steps(spotOf(s), c.at) <= 0.5));
      if (alive && rng.chance(0.75)) {
        if (alive.founded == null || founded < alive.founded) { alive.founded = founded; alive.foundedBy = e.id; }
        e.cities.push({ living: alive.id, at: spotOf(alive) });
      } else {
        const ruin = {
          id: ruins.length, x: c.at[0], y: c.at[1], empire: e.id, name: placeName(rng),
          kind: rng.weighted([['city', 5], ['fortress', 2], ['temple', 1], ['palace', 1]]),
          founded, abandoned: rng.int(e.end - 150, Math.min(-20, e.end + 300)),
        };
        // A newer town beside the old stones?
        const near = settlements.filter((s) => steps(spotOf(s), c.at) <= 1.4).sort((a, b) => steps(spotOf(a), c.at) - steps(spotOf(b), c.at))[0];
        if (near) ruin.beside = near.id;
        ruins.push(ruin);
        e.cities.push({ ruin: ruin.id, at: c.at });
      }
    }
  }

  // ---- Ancient roads between each empire's cities (nearest two neighbours each).
  const ancientRoads = [];
  for (const e of empires) {
    const linked = new Set();
    for (const c of e.cities) {
      const others = e.cities.filter((o) => o !== c).sort((a, b) => steps(a.at, c.at) - steps(b.at, c.at)).slice(0, 2);
      for (const o of others) {
        const key = [c.at.join(), o.at.join()].sort().join('-');
        if (linked.has(key) || steps(c.at, o.at) > 20) continue;
        linked.add(key);
        const found = ways.findWay(c.at, o.at);
        if (!found || found.way.length < 2) continue;
        // Kept up if people still live at both ends; otherwise grass grows over the paving.
        const kept = c.living != null && o.living != null;
        ways.lay(found, kept ? 2 : 1);
        ancientRoads.push(roadOf(found, { ancient: true, kept, empire: e.id, a: c.living ?? null, b: o.living ?? null, ra: c.ruin ?? null, rb: o.ruin ?? null, from: c.at, to: o.at }));
      }
    }
  }

  return { empires, ruins, ancientRoads };
}

// Founding dates for everything an empire did not found: towns of the present age,
// boom towns, and the villages, forts and posts that serve them.
export function datesForTheRest(world) {
  const { rng, settlements, realms } = world;
  // ---- Everyone else: founded in the time of the present realms, or just before.
  for (const s of settlements) {
    if (s.founded != null) continue;
    if (s.tier === 'village' || s.tier === 'fort') continue;
    const realm = s.realm >= 0 ? realms[s.realm] : null;
    // New kingdoms often rule older towns; old kingdoms keep founding new ones.
    const youngRealm = realm && realm.founded > -150;
    s.founded = realm && !youngRealm && rng.chance(0.5) ? realm.founded + rng.int(0, Math.max(1, -realm.founded - 10)) : -rng.int(150, 1200);
  }
  // ---- Boom towns: new money, young streets, few roads.
  const boomCands = settlements.some((x) => x.boom) ? [] : settlements.filter((s) => (s.tier === 'town' || s.tier === 'city') && s.foundedBy == null);
  rng.shuffle(boomCands);
  for (const s of boomCands.slice(0, rng.int(1, 3))) {
    const cat = s.supply.find((c) => Array.isArray(BOOM_REASONS[c]) && c === 'mining') || rng.pick(s.supply.filter((c) => Array.isArray(BOOM_REASONS[c]))) || 'mining';
    // (A reason its own ground allows: no gold in the river gravel where there is no river.)
    // (If nothing it lives on gives a reason its ground allows, it booms on another count:
    // a town said to fish, with no water near, was given an eel fishery on a river it had
    // not got. Some reasons need nothing of the ground, so one is always found.)
    const ground = landTraits(groundAt(world, s.at, s.tier)), fitting = (c) => BOOM_REASONS[c].filter((r) => allowed(r, ground));
    let fits = fitting(cat);
    for (const c of ['mining', 'forestry', 'fishing', 'farming']) { if (fits.length) break; if (c !== cat) fits = fitting(c); }
    s.boom = { reason: rng.pick(fits.length ? fits : BOOM_REASONS.farming.filter((r) => !r.needs)).text };
    s.founded = -rng.int(4, 30);
  }
  // Villages and forts follow their market town (never older than an empire city they serve).
  for (const s of settlements) {
    if (s.founded != null) continue;
    const p = settlements[s.parent];
    const base = p && p.founded != null ? p.founded : -200;
    s.founded = p && p.boom ? base + rng.int(0, Math.max(1, -base - 1)) : base + rng.int(-200, Math.max(10, Math.floor(-base * 0.7)));
    s.founded = Math.min(-2, s.founded);
  }
}

// Words for an age, matching the FSG table's labels.
export function ageLabel(years) {
  if (years < 40) return 'very young';
  if (years < 150) return 'relatively young';
  if (years < 400) return 'matured';
  if (years < 900) return 'aging';
  if (years < 1600) return 'ancient';
  return 'quite ancient';
}

const yrs = (n) => `${Math.round(-n).toLocaleString('en-US')} years`;

// One or two sentences on a settlement's past, for panels.
export function historyText(world, s) {
  const age = -s.founded;
  const realm = s.realm >= 0 ? world.realms[s.realm] : null;
  if (s.boom) {
    // (What is said of its road is what the map shows: a main road through its hex, or none.)
    const road = (world.roads || []).some((r) => r.long && !r.ancient && r.path.includes(s.hex));
    return `${BOOM_REASONS.told.replace('{years}', yrs(s.founded)).replace('{reason}', s.boom.reason)} ${road ? BOOM_REASONS.road : BOOM_REASONS.track}`;
  }
  let t;
  if (s.foundedBy != null) {
    const e = world.empires[s.foundedBy];
    t = `Founded about ${yrs(s.founded)} ago as a city of the ${e.name}, which fell ${yrs(e.end)} ago. Its paved roads still run to the old imperial towns.`;
  } else t = `Founded about ${yrs(s.founded)} ago.`;
  if (realm) {
    if (realm.founded > s.founded + 50) t += ` It is far older than the ${realm.name}, which has ruled it for ${yrs(realm.founded)}.`;
    else if (age < 150 && realm.founded < -300) t += ` A young town in an old realm: the ${realm.name} has stood for ${yrs(realm.founded)}.`;
  }
  const ruin = world.ruins.find((r) => r.beside === s.id);
  // (What the chronicle tells of it: gen/chronicle.js.)
  if (s.sacked) t += ` ${TABLES.chronicle.wars.sacked.replace('{war}', s.sacked.war).replace('{years}', yrs(s.sacked.year))}`;
  if (ruin) t += ` Beside it stand the ruins of ${ruin.name}, a ${ruin.kind} of the ${world.empires[ruin.empire].name}, abandoned ${yrs(ruin.abandoned)} ago.`;
  return t;
}

export function ruinText(world, r) {
  const e = world.empires[r.empire];
  const what = { city: 'a city', fortress: 'a fortress', temple: 'a temple complex', palace: 'a palace' }[r.kind];
  return `The ruins of ${r.name}, ${what} of the ${e.name}, built about ${yrs(r.founded)} ago and abandoned ${yrs(r.abandoned)} ago. ${r.beside != null ? `A newer settlement, ${world.settlements[r.beside].name}, has grown up beside it, and half its houses are built of the old stone.` : 'Nobody lives here now. Its old roads are grassed over but still easier going than open country.'}`;
}
