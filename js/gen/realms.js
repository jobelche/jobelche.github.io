// Stages: present-day realms and the provinces they are governed in.
//
// A realm grows outward from its capital until terrain and distance stop it. Within a
// realm, the land is divided into provinces, each governed from a seat: the capital's
// own crown lands, and the realm's other cities and largest towns. Every hex belongs to
// the province whose seat is cheapest to reach.
import { neighbors } from './hexgrid.js';
import { BIOMES } from './land.js';
import { realmName, placeName, personName } from './names.js';

export const REALM_COLORS = ['#c0504d', '#4f81bd', '#9bbb59', '#8064a2', '#f79646', '#4bacc6',
  '#d4a017', '#b5527d', '#5f9e6e', '#a0522d', '#6a7fdb', '#c76e3a'];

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

const PROVINCE_WORDS = ['County', 'March', 'Shire', 'Duchy', 'Barony', 'Province', 'Riding', 'Vale'];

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
        title: capitalLands ? 'ruled directly by the crown' : rng.pick(['governor', 'count', 'baron', 'lord warden', 'reeve-general']),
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

// Provinces are named once their peoples are settled and their seats have names. The
// governor is sent out from the capital, so he bears a name of the ruling people.
export function nameProvinces({ rng, provinces, realms, settlements }) {
  for (const p of provinces) {
    const realm = realms[p.realm], seat = settlements[p.seat];
    p.name = p.crown ? `Crown lands of ${seat.name}` : `${rng.pick(PROVINCE_WORDS)} of ${rng.chance(0.6) ? seat.name : placeName(rng, p.culture || realm.culture)}`;
    p.governor = p.crown ? null : personName(rng, realm.culture);
  }
}
