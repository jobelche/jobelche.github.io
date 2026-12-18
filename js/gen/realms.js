// Stages: present-day realms and the provinces they are governed in.
//
// A realm grows outward from its capital until terrain and distance stop it. Within a
// realm, the land is divided into provinces, each governed from a seat: the capital's
// own crown lands, and the realm's other cities and largest towns. Every hex belongs to
// the province whose seat is cheapest to reach.
import { roadOf } from './landways.js';
import { makeGround, landCell, cellAt, spread, readInto } from './domains.js';
import { TABLES } from './tables.js';
import { neighbors, HEX } from './hexgrid.js';
import { BIOMES } from './land.js';
import { realmName, placeName, personName, personOf } from './names.js';
import { makeRng } from './rng.js';

// The colours realms are told apart by, what provinces are called and who governs them
// are data (data/realms.json).
const REALMS = TABLES.realms;
export const REALM_COLORS = REALMS.colors;

const stepCost = (hx) => (BIOMES[hx.biome].move || 1) + (hx.river ? 1 : 0);

function growFrom(hexes, seeds, limit, assign) {
  const N = hexes.length;
  const cost = new Float32Array(N).fill(Infinity);
  const heap = [];
  const push = (c, i, k) => {
    heap.push([c, i, k]);
    for (let j = heap.length - 1; j > 0;) { const p = (j - 1) >> 1; if (heap[p][0] <= heap[j][0]) break; [heap[p], heap[j]] = [heap[j], heap[p]]; j = p; }
  };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      for (let j = 0; ;) {
        let m = j; const l = 2 * j + 1, r = l + 1;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === j) break;
        [heap[j], heap[m]] = [heap[m], heap[j]]; j = m;
      }
    }
    return top;
  };
  seeds.forEach(([i, k]) => { cost[i] = 0; assign(i, k); push(0, i, k); });
  while (heap.length) {
    const [c, i, k] = pop();
    if (c > cost[i]) continue;
    for (const n of neighbors(i)) {
      if (n < 0 || hexes[n].water) continue;
      const nc = c + stepCost(hexes[n]);
      if (nc < cost[n] && nc < limit(n, k)) { cost[n] = nc; assign(n, k); push(nc, n, k); }
    }
  }
}

// Where a place stands on the ground: the spot it was founded on.
const spot = (G, hexes, s) => landCell(G, s.at[0], s.at[1]);
const STEP_U = HEX * Math.sqrt(3), HEX_AREA = 1.5 * Math.sqrt(3) * HEX * HEX;
// How much land each of a raster's holders has, in hexes' worth (a realm's size is told so).
function sizes(D, raster, n) { const out = new Float64Array(n), a = (D.CS * D.CS) / HEX_AREA; for (let k = 0; k < raster.length; k++) if (raster[k] >= 0 && raster[k] < n) out[raster[k]] += a; return Array.from(out, (v) => Math.round(v)); }
// What the hexes are told (a reading of the land, for the hexes laid over it: nothing is decided by it).
function tellHexes() { /* (the hexes are told at the end: gen/overlay.js) */ }
const here = (D, s) => cellAt(D, s.at[0], s.at[1]);

export function growRealms(world) {
  const { rng, hexes, settlements } = world;
  // (Borders are drawn on the land itself: gen/domains.js. The hexes read them off after.)
  const G = world.ground || (world.ground = makeGround(world.terrain));
  const D = world.domains = { W: G.W, H: G.H, CS: G.CS, land: Uint8Array.from(G.cost, (c) => (Number.isFinite(c) ? 1 : 0)), sphere: new Int8Array(G.N).fill(-1), sphereProvince: new Int16Array(G.N).fill(-1), realm: new Int8Array(G.N).fill(-1), province: new Int16Array(G.N).fill(-1) };
  const capitals = settlements.filter((s) => s.tier === 'capital');
  const realms = capitals.map((s, k) => ({
    id: k, name: realmName(rng), capital: s.id, color: REALM_COLORS[k % REALM_COLORS.length], hexes: 0,
    founded: -(rng.chance(0.4) ? rng.int(25, 120) : rng.int(150, 600)), provinces: [],
  }));
  spread(G, capitals.map((s, k) => [spot(G, hexes, s), k]), () => 60, D.sphere);
  D.realm.set(D.sphere);
  sizes(D, D.realm, realms.length).forEach((v, k) => { realms[k].hexes = v; });
  // (A place is of the realm whose ground it stands on.)
  for (const s of settlements) s.realm = D.realm[here(D, s)];
  capitals.forEach((s, k) => { s.realm = k; });
  tellHexes(world);
  return realms;
}


export function formProvinces(world) {
  const { rng, hexes, settlements, realms } = world, G = world.ground, D = world.domains;
  const provinces = [];
  for (const realm of realms) {
    // Seats: the capital, every city, and the bigger towns until the realm is covered.
    const towns = settlements.filter((s) => s.realm === realm.id && (s.tier === 'capital' || s.tier === 'city' || s.tier === 'town'));
    const order = { capital: 0, city: 1, town: 2 };
    towns.sort((a, b) => order[a.tier] - order[b.tier] || b.cap - a.cap);
    const want = Math.max(1, Math.min(towns.length, Math.round(realm.hexes / 70) + 1));
    for (const seat of towns.slice(0, want)) {
      const id = provinces.length;
      const capitalLands = seat.tier === 'capital';
      provinces.push({
        id, realm: realm.id, seat: seat.id, hexes: 0, crown: capitalLands,
        title: capitalLands ? REALMS.crownRule : rng.pick(REALMS.governors),
      });
      realm.provinces.push(id);
    }
  }
  // (Every piece of a realm's ground is of one of its provinces: the nearest seat's, over the land.)
  spread(G, provinces.map((p) => [spot(G, hexes, settlements[p.seat]), p.id]), (n, k) => (D.sphere[n] === provinces[k].realm ? 1e9 : 0), D.sphereProvince);
  D.province.set(D.sphereProvince);
  sizes(D, D.province, provinces.length).forEach((v, k) => { provinces[k].hexes = v; });
  for (const s of settlements) {
    s.province = D.province[here(D, s)];
    if (s.province >= 0 && provinces[s.province].seat === s.id) s.seat = true;
  }
  for (const p of provinces) { const seat = settlements[p.seat]; seat.province = p.id; seat.seat = true; }
  tellHexes(world);
  return provinces;
}

// What a realm holds. The land a realm grew over (above) is its sphere: the country that
// looks to its capital, and whose people villages are founded from. What it holds is
// less: only the land within reach of a place of its own, so many hexes from each by the
// place's rank (data/realms.json, "claims"), over land, and never beyond its sphere. The
// rest of the sphere is nobody's, and any people there answer to no one. Run once every
// place has been founded.
export function holdClaims(world) {
  const { seed, hexes, settlements, realms, provinces } = world, G = world.ground, D = world.domains;
  const C = REALMS.claims, rng = makeRng(`${seed}:claims`);
  // On the land: each place holds the ground within its reach (so many hex steps, over
  // land, inside its own realm's sphere). What no place reaches is nobody's.
  const reaches = [];
  let top = 0;
  for (const s of settlements) {
    const sphere = D.sphere[here(D, s)];
    if (sphere < 0) continue;
    let reach = C.reach[s.kind === 'guard post' ? 'post' : s.tier] ?? C.reach.village;
    if (rng.chance(C.less)) reach -= 1;
    top = Math.max(top, reach);
    reaches.push([s, reach, sphere]);
  }
  const held = new Int8Array(G.N).fill(-1);
  {
    // (A head start of what the greatest reach has over this one, so that one spreading serves all.)
    spread(G, reaches.map(([s, reach, sphere]) => [spot(G, hexes, s), sphere, top - reach]), (n, k) => (D.sphere[n] === k ? top - 0.5 : 0), held, true);
    // (A place holds the ground it stands on, however short its reach.)
    for (const [s, , sphere] of reaches) { const k = spot(G, null, s); if (held[k] < 0) held[k] = sphere; }
    for (let k = 0; k < G.N; k++) { D.realm[k] = held[k]; D.province[k] = held[k] >= 0 ? D.sphereProvince[k] : -1; }
  }
  sizes(D, D.realm, realms.length).forEach((v, k) => { realms[k].hexes = v; });
  sizes(D, D.province, provinces.length).forEach((v, k) => { provinces[k].hexes = v; });
  // (A place is of the realm and province whose ground it stands on: its own ground is always held.)
  for (const s of settlements) { const k = spot(G, null, s); s.realm = D.realm[k]; s.province = D.province[k]; }
  tellHexes(world);
}

// A fort is fed from its market town, and the way between them cannot lie through
// another realm's land. Where the track that was cut does, the fort looks to another
// town of its own realm that it can reach, or a new track is cut round. And a fort set to
// watch a border watches the wilds instead, if no other realm holds land near it.
export function supplyForts(world) {
  const { settlements, roads, ways } = world, D = world.domains, C = REALMS.claims;
  const realmAt = (x, y) => D.realm[cellAt(D, x, y)];
  for (const f of settlements) {
    if (f.tier !== 'fort') continue;
    const foreign = (x, y) => { const r = realmAt(x, y); return r >= 0 && r !== f.realm; };
    // (Whether another realm holds land within reach of the fort: looked for on the land round it.)
    if (f.fortWhy === 'border') {
      let rival = false;
      const R = C.rivalWithin * STEP_U;
      for (let dy = -R; dy <= R && !rival; dy += D.CS * 2) for (let dx = -R; dx <= R; dx += D.CS * 2) { if (dx * dx + dy * dy > R * R) continue; const x = f.at[0] + dx, y = f.at[1] + dy; if (x < 0 || y < 0 || x >= D.W * D.CS || y >= D.H * D.CS) continue; if (D.land[cellAt(D, x, y)] && foreign(x, y)) { rival = true; break; } }
      if (!rival) f.fortWhy = 'wilds';
    }
    if (f.parent < 0) continue;
    // The towns a fort can reach along roads without leaving its own or unclaimed land.
    const reached = ways.alongRoads(f.at, (x, y) => !foreign(x, y));
    const towns = settlements.filter((o) => o.realm === f.realm && o.tier !== 'village' && o.tier !== 'fort' && reached(o.at));
    if (towns.includes(settlements[f.parent])) continue;
    if (towns.length) {
      // Another town of its own realm is at the end of a road already: the nearest of them.
      const old = settlements[f.parent], now = towns.sort((a, b) => Math.hypot(a.at[0] - f.at[0], a.at[1] - f.at[1]) - Math.hypot(b.at[0] - f.at[0], b.at[1] - f.at[1]) || a.id - b.id)[0];
      old.villages = (old.villages || []).filter((v) => v !== f.id);
      (now.villages = now.villages || []).push(f.id);
      f.parent = now.id;
      f.supply = now.supply ? now.supply.slice() : f.supply;
      continue;
    }
    // No road will do: cut a track that keeps out of the other realm's land.
    const found = ways.findWay(f.at, settlements[f.parent].at, { block: foreign });
    if (found && found.way.length > 1) { ways.lay(found); roads.push(roadOf(found, { long: true, a: f.id, b: f.parent })); }
  }
}

// Who rules a realm. A realm is called after its capital, by one of its people's patterns
// ("Kingdom of {n}", "Free Town of {n}"), and its name says how it is ruled: by one
// person with a title, or by a council (data/realms.json, "rulers"). A ruler has a name,
// and no two office-holders of one world share one.
// What a family of peoples calls its provinces, each with the title of who governs one
// (data/realms.json, "kin"); the plain words for a family that has none of its own.
export function provinceTitles(family) {
  const P = REALMS.provinces, own = P.kin && P.kin[family];
  return own || Object.fromEntries(P.words.map((w) => [w, (P.titles || {})[w] || REALMS.governors[0]]));
}

// The title a ruler of this realm bears (a queen where the table has a word for one).
export function rulerTitle(realm, woman) {
  const R = REALMS.rulers.find((x) => realm.name.includes(x.match)) || REALMS.rulers[REALMS.rulers.length - 1];
  return woman && R.her ? R.her : R.title;
}

export function crownRealms({ seed, realms, settlements }) {
  const taken = new Set();
  for (const r of realms) {
    const capital = settlements[r.capital];
    if (r.pattern && capital && capital.name) r.name = r.pattern.replace('{n}', capital.name);
    const R = REALMS.rulers.find((x) => r.name.includes(x.match)) || REALMS.rulers[REALMS.rulers.length - 1];
    r.rule = R.rule || 'crown';
    r.ruler = R.title; r.rulerName = null;
    if (r.rule !== 'crown') continue;
    const rng = makeRng(`${seed}:ruler:${r.id}`);
    let who = personOf(rng, r.culture);
    for (let k = 0; taken.has(who.name) && k < 12; k++) who = personOf(rng, r.culture);
    taken.add(who.name);
    r.rulerName = who.name; r.rulerWoman = !!who.woman;
    if (who.woman && R.her) r.ruler = R.her;
  }
  return taken;
}

// Provinces are named once their peoples are settled and their seats have names. The
// governor is sent out from the capital, so he bears a name of the ruling people; his
// title goes with what his province is called (a county has a count), and the capital's
// own lands are ruled directly by whoever rules the realm.
export function nameProvinces({ seed, rng, provinces, realms, settlements }) {
  const holders = new Set(realms.map((r) => r.rulerName).filter(Boolean)), again = makeRng(`${seed}:governors`);
  const upper = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  for (const p of provinces) {
    const realm = realms[p.realm], seat = settlements[p.seat], rule = REALMS.rules[realm.rule] || REALMS.rules.crown;
    if (p.crown) {
      p.name = rule.lands.replace('{n}', seat.name);
      p.title = realm.ruler ? rule.direct.replace('{ruler}', realm.ruler).replace('{Ruler}', upper(realm.ruler)) : REALMS.crownRule;
      p.governor = null;
      continue;
    }
    // (The word for a province, and the title that goes with it, are its realm's people's own.)
    const titles = provinceTitles(realm.family), word = rng.pick(Object.keys(titles)), own = rng.chance(0.6);
    p.place = own ? seat.name : placeName(rng, p.culture || realm.culture);
    p.word = word;
    p.name = REALMS.provinces.named.replace('{word}', word).replace('{n}', p.place);
    p.title = titles[word] || p.title;
    let who = personName(rng, realm.culture);
    for (let k = 0; holders.has(who) && k < 12; k++) who = personName(again, realm.culture);
    holders.add(who);
    p.governor = who;
  }
}

// When every place has its name: a province called after a country of its own (not its
// seat) must not bear the name of some town elsewhere, and each seat learns who sits in
// its keep, the realm's ruler in the capital and the governor in a province's seat.
export function seatRulers({ provinces, realms, settlements }) {
  const names = new Map(settlements.map((s) => [s.name, s]));
  for (const p of provinces) {
    const seat = settlements[p.seat], realm = realms[p.realm];
    if (!p.crown && p.place && p.place !== seat.name && names.has(p.place)) {
      p.place = seat.name;
      p.name = REALMS.provinces.named.replace('{word}', p.word).replace('{n}', p.place);
    }
    if (p.crown) {
      const rule = REALMS.rules[realm.rule] || REALMS.rules.crown, upper = realm.ruler.charAt(0).toUpperCase() + realm.ruler.slice(1);
      seat.court = { ruler: realm.ruler, name: realm.rulerName, rule: realm.rule, says: rule.court.replace('{Ruler}', upper).replace('{ruler}', realm.ruler) };
      if (realm.rulerName) seat.lord = { title: realm.ruler, name: realm.rulerName };
    } else if (p.governor) seat.lord = { title: p.title, name: p.governor };
  }
}
