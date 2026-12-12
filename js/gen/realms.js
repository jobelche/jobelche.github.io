// Stages: present-day realms and the provinces they are governed in.
//
// A realm grows outward from its capital until terrain and distance stop it. Within a
// realm, the land is divided into provinces, each governed from a seat: the capital's
// own crown lands, and the realm's other cities and largest towns. Every hex belongs to
// the province whose seat is cheapest to reach.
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

export function growRealms({ rng, hexes, settlements }) {
  const capitals = settlements.filter((s) => s.tier === 'capital');
  const realms = capitals.map((s, k) => ({
    id: k, name: realmName(rng), capital: s.id, color: REALM_COLORS[k % REALM_COLORS.length], hexes: 0,
    founded: -(rng.chance(0.4) ? rng.int(25, 120) : rng.int(150, 600)), provinces: [],
  }));
  growFrom(hexes, capitals.map((s, k) => [s.hex, k]), () => 60, (i, k) => { hexes[i].realm = k; });
  for (const hx of hexes) if (hx.realm >= 0) realms[hx.realm].hexes++;
  for (const s of settlements) s.realm = hexes[s.hex].realm;
  return realms;
}


export function formProvinces({ rng, hexes, settlements, realms }) {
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
  growFrom(hexes, provinces.map((p) => [settlements[p.seat].hex, p.id]),
    (n, k) => (hexes[n].realm === provinces[k].realm ? 60 : 0), (i, k) => { hexes[i].province = k; });
  for (const hx of hexes) if (hx.province >= 0) provinces[hx.province].hexes++;
  for (const s of settlements) {
    s.province = hexes[s.hex].province;
    if (s.province >= 0 && provinces[s.province].seat === s.id) s.seat = true;
  }
  return provinces;
}

// Who rules a realm. A realm is called after its capital, by one of its people's patterns
// ("Kingdom of {n}", "Free Town of {n}"), and its name says how it is ruled: by one
// person with a title, or by a council (data/realms.json, "rulers"). A ruler has a name,
// and no two office-holders of one world share one.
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
    r.rulerName = who.name;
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
    const word = rng.pick(REALMS.provinces.words), own = rng.chance(0.6);
    p.place = own ? seat.name : placeName(rng, p.culture || realm.culture);
    p.word = word;
    p.name = REALMS.provinces.named.replace('{word}', word).replace('{n}', p.place);
    p.title = (REALMS.provinces.titles || {})[word] || p.title;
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
