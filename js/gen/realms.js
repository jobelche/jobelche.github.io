// Stages: present-day realms and the provinces they are governed in.
//
// A realm grows outward from its capital until terrain and distance stop it. Within a
// realm, the land is divided into provinces, each governed from a seat: the capital's
// own crown lands, and the realm's other cities and largest towns. Every hex belongs to
// the province whose seat is cheapest to reach.
import { makeGround, landCell, cellAt, spread, readInto } from './domains.js';
import { TABLES } from './tables.js';
import { neighbors } from './hexgrid.js';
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

// Where a place stands on the ground: its own spot, or its hex's middle.
const spot = (G, hexes, s) => landCell(G, s.x ?? hexes[s.hex].x, s.y ?? hexes[s.hex].y);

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
  readInto(G, hexes, D.realm, 'realm');
  // (A capital's own hex is its realm's, wherever in the hex it stands.)
  capitals.forEach((s, k) => { hexes[s.hex].realm = k; });
  for (const hx of hexes) if (hx.realm >= 0) realms[hx.realm].hexes++;
  for (const s of settlements) s.realm = hexes[s.hex].realm;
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
  spread(G, provinces.map((p) => [spot(G, hexes, settlements[p.seat]), p.id]), (n, k) => (D.sphere[n] === provinces[k].realm ? 60 : 0), D.sphereProvince);
  D.province.set(D.sphereProvince);
  readInto(G, hexes, D.province, 'province');
  // (A hex is of a province of its own realm: where its middle reads otherwise, it has none
  // until a neighbour's is given it below; and a seat's hex is its own province's.)
  for (const hx of hexes) if (hx.province >= 0 && provinces[hx.province].realm !== hx.realm) hx.province = -1;
  for (const p of provinces) { const hx = hexes[settlements[p.seat].hex]; if (hx.realm === p.realm) hx.province = p.id; }
  for (let pass = 0; pass < 4; pass++) for (const hx of hexes) {
    if (hx.water || hx.realm < 0 || hx.province >= 0) continue;
    for (const n of neighbors(hx.i)) if (n >= 0 && hexes[n].realm === hx.realm && hexes[n].province >= 0) { hx.province = hexes[n].province; break; }
  }
  for (const hx of hexes) if (hx.province >= 0) provinces[hx.province].hexes++;
  for (const s of settlements) {
    s.province = hexes[s.hex].province;
    if (s.province >= 0 && provinces[s.province].seat === s.id) s.seat = true;
  }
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
  const left = new Int8Array(hexes.length).fill(-1);
  let top = 0;
  for (const hx of hexes) { hx.sphere = hx.realm ?? -1; hx.sphereProvince = hx.province ?? -1; }
  for (const s of settlements) {
    if (hexes[s.hex].sphere < 0) continue;
    let reach = C.reach[s.kind === 'guard post' ? 'post' : s.tier] ?? C.reach.village;
    if (rng.chance(C.less)) reach -= 1;
    if (reach > left[s.hex]) left[s.hex] = reach;
    top = Math.max(top, reach);
    reaches.push([s, reach]);
  }
  // Each hex keeps the longest reach still left when it is come to.
  for (let r = top; r > 0; r--) {
    for (const hx of hexes) {
      if (left[hx.i] !== r) continue;
      for (const n of neighbors(hx.i)) {
        if (n < 0 || hexes[n].water || hexes[n].sphere !== hx.sphere) continue;
        if (left[n] < r - 1) left[n] = r - 1;
      }
    }
  }
  const held = new Int8Array(G.N).fill(-1);
  {
    // (A head start of what the greatest reach has over this one, so that one spreading serves all.)
    spread(G, reaches.map(([s, reach]) => [spot(G, hexes, s), hexes[s.hex].sphere, top - reach]), (n, k) => (D.sphere[n] === k ? top - 0.5 : 0), held, true); // (half a step short: a place may stand half a hex from its hex's middle)
    for (let k = 0; k < G.N; k++) { D.realm[k] = held[k]; D.province[k] = held[k] >= 0 ? D.sphereProvince[k] : -1; }
  }
  for (const r of realms) r.hexes = 0;
  for (const p of provinces) p.hexes = 0;
  for (const hx of hexes) {
    if (hx.water || hx.sphere < 0) continue;
    // (A hex is held if the land at its middle is, or a place stands in it.)
    const mid = cellAt(G, hx.x, hx.y), onLand = Number.isFinite(G.cost[mid]);
    if (hx.settlement < 0 && (onLand ? held[mid] < 0 : left[hx.i] < 0)) { hx.realm = -1; hx.province = -1; continue; }
    realms[hx.realm].hexes++;
    if (hx.province >= 0) provinces[hx.province].hexes++;
  }
}

// A fort is fed from its market town, and the way between them cannot lie through
// another realm's land. Where the track that was cut does, the fort looks to another
// town of its own realm that it can reach, or a new track is cut round. And a fort set to
// watch a border watches the wilds instead, if no other realm holds land near it.
export function supplyForts({ hexes, settlements, roads, findPath }) {
  const C = REALMS.claims;
  const foreign = (f) => (hx) => hx.realm >= 0 && hx.realm !== f.realm;
  // The towns a fort can reach along roads without leaving its own or unclaimed land.
  const reachable = (f) => {
    const bad = foreign(f), seen = new Set([f.hex]), q = [f.hex], found = [];
    for (let k = 0; k < q.length; k++) {
      for (const n of neighbors(q[k])) {
        if (n < 0 || seen.has(n) || hexes[n].water || !hexes[n].road || bad(hexes[n])) continue;
        seen.add(n); q.push(n);
        const o = hexes[n].settlement >= 0 ? settlements[hexes[n].settlement] : null;
        if (o && o.realm === f.realm && o.tier !== 'village' && o.tier !== 'fort') found.push(o);
      }
    }
    return found;
  };
  const near = (i, d) => {
    const seen = new Set([i]);
    let ring = [i];
    for (let k = 0; k < d; k++) {
      const next = [];
      for (const c of ring) for (const n of neighbors(c)) if (n >= 0 && !seen.has(n)) { seen.add(n); next.push(n); }
      ring = next;
    }
    return [...seen];
  };
  for (const f of settlements) {
    if (f.tier !== 'fort') continue;
    if (f.fortWhy === 'border' && !near(f.hex, C.rivalWithin).some((i) => !hexes[i].water && hexes[i].realm >= 0 && hexes[i].realm !== f.realm)) f.fortWhy = 'wilds';
    if (f.parent < 0) continue;
    const towns = reachable(f);
    if (towns.includes(settlements[f.parent])) continue;
    if (towns.length) {
      // Another town of its own realm is at the end of a road already.
      const old = settlements[f.parent], now = towns[0];
      old.villages = (old.villages || []).filter((v) => v !== f.id);
      (now.villages = now.villages || []).push(f.id);
      f.parent = now.id;
      f.supply = now.supply ? now.supply.slice() : f.supply;
      continue;
    }
    // No road will do: cut a track that keeps out of the other realm's land.
    const path = findPath(f.hex, settlements[f.parent].hex, 6000, (hx) => (foreign(f)(hx) ? Infinity : 0));
    if (path) { path.forEach((i) => (hexes[i].road = true)); roads.push({ path, long: true }); }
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
