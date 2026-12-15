// The ground a place keeps for its dead: where it lies and what stands on it.
//
// What a people do with their dead is drawn for the people (gen/burial.js, from
// data/burial.json); this lays the rite out beside one town. The ground lies outside the
// houses, in the place the rite chooses (the highest ground near, the water's edge, beside
// a road out, by the temple), and it is as large as the town's people and its age have
// filled it: a village has a few graves, a city a field of barrows or a street of tombs
// as wide as a quarter of the town. A realm's capital has the tomb of its founder there.
//
// Some rites are open to the sky (mounds, stones, platforms, pyres, a grove) and some are
// built (house-tombs, towers, a bone house, a chapel over catacombs): a built rite has one
// building that can be gone into, added to the town's own list (places/city.js).
//
// What stands on the ground is a list of marks, each [kind, x, y, size, turn], in the
// town's metres; render/town.js draws them.
import { makeRng } from '../gen/rng.js';
import { BURIAL, riteOf, sideOf } from '../gen/burial.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const r1 = (v) => Math.round(v * 10) / 10;

// How many of each mark a place of this size and age has.
export function graveCount(s, mark) {
  const Z = BURIAL.size, age = clamp((s.founded != null ? -s.founded : 200) / Z.age.per, Z.age.least, Z.age.most);
  const n = Math.round(((s.pop || 0) / 1000) * mark.per * age * (Z.byTier[s.tier] || 1));
  return clamp(n, mark.least ?? Z.least, mark.most ?? Z.most);
}

// H is what the town builder lends: { s, R, B, buildings, exitRoads, free(cx, cy, w, h,
// rot, pad) for ground nobody has, loose(...) for ground with nothing on it but one of
// the place's own closes, barred(cx, cy, w, h, rot) for ground the wall or an old ruin rules out,
// mark(cx, cy, w, h, rot), elevM(x, y), inWater(x, y, pad) }.
export function layGraves(H) {
  const { s, R, B } = H, rite = riteOf(s.rite);
  if (!rite) return null;
  if (rite.ground === false) return { rite: rite.key, label: rite.label, open: rite.open, none: true };
  const rng = makeRng(`${s.seed}:graves`);
  const counts = rite.marks.map((m) => graveCount(s, m));
  const area = Math.max(220, rite.marks.reduce((a, m, k) => a + counts[k] * m.room, 0) * 1.2 + (rite.house ? rite.house.size[0] * rite.house.size[1] * 7 : 0));
  // (No narrower than its biggest thing needs, with room to walk round it.)
  const least = Math.max(10, ...rite.marks.map((m) => (m.size ? m.size[1] * 2 + 8 : 0)), rite.house ? rite.house.size[1] + 8 : 0);
  const aspect = rng.range(1.25, 1.9), H0 = Math.max(least, Math.sqrt(area / aspect)), W0 = Math.max(H0 * 1.15, area / H0);

  // ---- Where it lies: outside the houses, in the place the rite chooses.
  const temple = H.buildings.find((b) => b.type === 'temple') || H.buildings.find((b) => b.type === 'shrine');
  const waterNear = (x, y) => {
    for (let d = 12; d <= 144; d += 12) for (let k = 0; k < 8; k++) if (H.inWater(x + Math.cos(k * 0.785) * d, y + Math.sin(k * 0.785) * d, 0)) return d;
    return 200;
  };
  const roadNear = (x, y) => {
    let best = Infinity;
    for (const e of H.exitRoads) for (const p of (e.street && e.street.pts) || []) best = Math.min(best, Math.hypot(p[0] - x, p[1] - y));
    return Number.isFinite(best) ? best : 0; // (a place no road leaves: every spot is as good)
  };
  // (Every spot round the town is weighed first, which is cheap; then the best are tried
  // for room in turn, which is not, and the trying stops as soon as no spot left could
  // do better than one that has room.)
  let site = null;
  // (If there is no room for the whole of it, a smaller ground is tried, and farther out.)
  for (let shrink = 1, far = 0; shrink > 0.3 && !site; shrink *= 0.8, far += 0.25) {
    const w = Math.max(least * 1.15, W0 * shrink), h = Math.max(least, H0 * shrink), turn = rng.range(0, 6.28), spots = [];
    for (let k = 0; k < 36; k++) for (let ring = 0; ring < 4; ring++) { // (never far from the houses: it is the town's own ground)
      const a = turn + (k / 36) * 6.283, d = R * (1.0 + far + ring * 0.28) + h / 2 + 8;
      const cx = Math.cos(a) * d, cy = Math.sin(a) * d;
      if (Math.abs(cx) > B * 0.94 - w / 2 || Math.abs(cy) > B * 0.94 - w / 2) continue;
      if (H.barred && H.barred(cx, cy, w, h, a + Math.PI / 2)) continue; // in the wall's way, inside it, or on the old ruins
      let sc = -ring * 1.6 + rng.next() * 1.5;
      if (rite.where === 'high') sc += H.elevM(cx, cy) * 0.3;
      else if (rite.where === 'water') sc -= waterNear(cx, cy) * 0.08;
      else if (rite.where === 'road') sc -= Math.abs(roadNear(cx, cy) - (h / 2 + 10)) * 0.08;
      else if (rite.where === 'temple' && temple) sc -= Math.hypot(cx - temple.cx, cy - temple.cy) * 0.03;
      spots.push({ cx, cy, a, sc });
    }
    spots.sort((p, q) => q.sc - p.sc);
    let bs = -Infinity;
    for (const p of spots) {
      if (p.sc <= bs) break; // nothing below can beat what has been found
      const rot = p.a + Math.PI / 2, clear = H.free(p.cx, p.cy, w, h, rot, 3);
      if (!clear && (p.sc - 3 <= bs || !H.loose(p.cx, p.cy, w, h, rot, 3))) continue;
      const sc = p.sc - (clear ? 0 : 3);
      if (sc > bs) { bs = sc; site = { cx: r1(p.cx), cy: r1(p.cy), w: r1(w), h: r1(h), rot: Math.round(rot * 1000) / 1000, a: p.a, over: !clear }; }
    }
  }
  if (!site) return { rite: rite.key, label: rite.label, open: rite.open, crowded: true };
  H.mark(site.cx, site.cy, site.w, site.h, site.rot);

  // ---- What stands on it. Local ground: u along the long side, v from the town outward.
  const c = Math.cos(site.rot), sn = Math.sin(site.rot), hw = site.w / 2, hh = site.h / 2;
  // (rot is the long side; "outward" is the way of the angle the site was found on.)
  const out = Math.cos(site.a) * -sn + Math.sin(site.a) * c > 0 ? 1 : -1;
  const at = (u, v) => [r1(site.cx + u * c - v * out * sn), r1(site.cy + u * sn + v * out * c)];
  const marks = [], taken = [];
  const roomFor = (u, v, r) => Math.abs(u) <= hw - r && Math.abs(v) <= hh - r && !taken.some((t) => Math.hypot(t[0] - u, t[1] - v) < t[2] + r);
  const put = (kind, u, v, size, turn = 0) => { taken.push([u, v, size]); const [x, y] = at(u, v); marks.push([kind, x, y, r1(size), Math.round((site.rot + turn) * 100) / 100]); };

  // The founder's tomb, in a capital: at the head of the ground, farthest from the town.
  let great = null;
  if (rite.great && s.founderTomb) {
    const g = Math.min(rite.great.size, hh * 0.8, hw * 0.5), u = rng.range(-hw * 0.3, hw * 0.3), v = hh - g - 1;
    put(rite.great.kind, u, v, g);
    great = { label: rite.great.label, who: s.founderTomb };
  }
  // The one building of it, by the gate (the side toward the town).
  let house = null;
  if (rite.house) {
    const [bw, bh] = rite.house.size, round = rite.house.shape === 'round';
    const k = Math.min(1, (site.w * 0.5) / bw, (site.h * 0.6) / bh), w = bw * k, h = bh * k;
    const u = round ? 0 : rng.range(-hw * 0.5, hw * 0.5), v = round ? 0 : -hh + h / 2 + 2;
    taken.push([u, v, Math.hypot(w, h) / 2 + 1.5]);
    const [x, y] = at(u, v);
    house = { cx: x, cy: y, w: r1(w), h: r1(h), rot: site.rot, shape: round ? 'round' : 'rect' };
  }
  rite.marks.forEach((m, mi) => {
    const n = counts[mi], size = () => (m.size ? rng.range(m.size[0], m.size[1]) : 1);
    if (m.kind === 'stone' || m.kind === 'bench' || m.kind === 'tomb') {
      // In rows across the ground, with a path between every second pair of rows.
      const step = Math.max(m.kind === 'stone' ? 2.2 : 5, Math.sqrt(Math.max(8, m.room || 20)) * 0.82), lane = m.kind === 'stone' ? step * 0.5 : step * 0.9;
      let left = n, row = 0;
      for (let v = -hh + step * 0.7; v < hh - step * 0.5 && left > 0; v += step + (row % 2 ? lane : 0), row++) {
        for (let u = -hw + step * 0.7 + rng.range(0, step * 0.4); u < hw - step * 0.5 && left > 0; u += step * rng.range(0.85, 1.2)) {
          const sz = size(), uu = u + rng.range(-0.3, 0.3), vv = v + rng.range(-0.3, 0.3);
          if (rng.next() < 0.12 || !roomFor(uu, vv, m.kind === 'stone' ? 0.6 : sz * 0.75)) continue;
          put(m.kind, uu, vv, sz, m.kind === 'stone' ? 0 : rng.chance(0.2) ? Math.PI / 2 : 0); left--;
        }
      }
      // (A small ground may not hold them all in rows: the rest go where there is room.)
      for (let tries = 0; left > n * 0.3 && tries < n * 30; tries++) {
        const sz = size(), u = rng.range(-hw, hw), v = rng.range(-hh, hh);
        if (!roomFor(u, v, m.kind === 'stone' ? 0.8 : sz * 0.8)) continue;
        put(m.kind, u, v, sz, 0); left--;
      }
    } else if (m.kind === 'pyre' || m.kind === 'door') {
      // In a line along one long side: the pyres at the water (the outer side), the doors
      // of rock tombs along the foot of the scarp.
      const v = hh - 3;
      for (let k = 0; k < n; k++) { const u = n === 1 ? 0 : -hw * 0.82 + (2 * hw * 0.82 * k) / (n - 1) + rng.range(-1, 1); if (roomFor(u, v, 1.5)) put(m.kind, u, v, m.kind === 'pyre' ? rng.range(2.4, 3.4) : rng.range(1.6, 2.6)); }
    } else {
      // Scattered, each with room round it: mounds, cairns, platforms, towers, trees.
      for (let k = 0, tries = 0; k < n && tries < n * 40; tries++) {
        const sz = size(), u = rng.range(-hw, hw), v = rng.range(-hh, hh);
        if (!roomFor(u, v, sz + (m.kind === 'tower' ? 2.5 : m.kind === 'tree' ? 0.2 : 1))) continue;
        put(m.kind, u, v, sz); k++;
      }
      // (At least one of them stands, even where the ground is small: the smallest of its kind, in the middle of what room there is.)
      if (!marks.some((q) => q[0] === m.kind) && m.size) {
        for (let tries = 0; tries < 400; tries++) { const u = rng.range(-hw, hw) * 0.6, v = rng.range(-hh, hh) * 0.6; if (roomFor(u, v, m.size[0] + 0.5)) { put(m.kind, u, v, m.size[0]); break; } }
      }
    }
  });
  const gate = at(0, -hh);
  return {
    rite: rite.key, label: rite.label, open: rite.open, name: rite.called.length ? rng.pick(rite.called) : rite.label, side: sideOf(site.cx, site.cy),
    cx: site.cx, cy: site.cy, w: site.w, h: site.h, rot: site.rot, bound: rite.bound, gate, marks, great, house, over: site.over,
  };
}
