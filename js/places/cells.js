// The bounds of a district of country.
//
// The country close up (its villages, farms, fields and lanes) is laid out a district at
// a time, and a district used to be a hex: its fields stopped along a ruled line twelve
// miles from the last, and the six-sided shape showed through the land. A district's
// bounds are now a line of their own, as a parish's are: the hex's edge moved this way
// and that by a slow sway and a finer one (data/setting.json, "districts"), the same line
// whichever side asks, since it is a matter of where a point of the land is and nothing
// else. Near a town or village the sway dies away, so that a place stands well inside its
// own district.
//
// A point of the land is "shifted" by the sway, and belongs to the hex its shifted place
// falls in. So every test that once asked "is this in the hex?" now asks it of the
// shifted point, and the hex itself is only how the map is pointed at.
import { hexAt, neighbors, HEX } from '../gen/hexgrid.js';
import { makeNoise } from '../gen/noise.js';
import { makeRng } from '../gen/rng.js';
import { TABLES } from '../gen/tables.js';

const MI = 12 / (HEX * Math.sqrt(3)); // miles per map unit

// (Kept beside the world and not on it: a world is saved as it stands, and this cannot be.)
const MADE = new WeakMap();
export function makeCells(world) {
  if (MADE.has(world)) return MADE.get(world);
  const C = TABLES.setting.districts, rng = makeRng(`${world.seed}:districts`), nx = makeNoise(rng), ny = makeNoise(rng);
  const hexes = world.hexes, S = world.settlements;
  const sitesRound = (h) => {
    const out = [];
    if (h >= 0) for (const n of [h, ...neighbors(h)]) { if (n < 0) continue; for (const id of hexes[n].places || (hexes[n].settlement >= 0 ? [hexes[n].settlement] : [])) { const s = S[id]; if (s && s.x != null) out.push(s); } }
    return out;
  };
  // How far a point is shifted (all in map units), given the places that may be near it.
  const shiftBy = (X, Y, sites) => {
    const u = X * MI, v = Y * MI;
    let k = 1;
    for (const s of sites) {
      const d = Math.hypot(s.x - X, s.y - Y) * MI;
      if (d < C.calm[1]) { const t = Math.max(0, (d - C.calm[0]) / (C.calm[1] - C.calm[0])); k = Math.min(k, t * t * (3 - 2 * t)); }
    }
    if (k <= 0) return [0, 0];
    const dx = (nx.noise(u / C.wave, v / C.wave) - 0.5) * 2 * C.sway + (nx.noise(u / C.fine.wave + 37.7, v / C.fine.wave + 11.3) - 0.5) * 2 * C.fine.sway;
    const dy = (ny.noise(u / C.wave, v / C.wave) - 0.5) * 2 * C.sway + (ny.noise(u / C.fine.wave + 37.7, v / C.fine.wave + 11.3) - 0.5) * 2 * C.fine.sway;
    return [(dx * k) / MI, (dy * k) / MI];
  };
  const shift = (X, Y) => shiftBy(X, Y, sitesRound(hexAt(X, Y)));
  const cells = {
    // Whose district a point of the land is in (a hex's number, or -1 off the map).
    ownerAt: (X, Y) => { const [dx, dy] = shift(X, Y); return hexAt(X + dx, Y + dy); },
    // The point whose shifted place is (X, Y): where a spot on a hex's ruled edge really lies.
    unshift: (X, Y) => { let px = X, py = Y; for (let k = 0; k < 8; k++) { const [dx, dy] = shift(px, py); px = X - dx; py = Y - dy; } return [px, py]; },
    // For one hex's own map (miles from its middle): a point's shifted place, in the same
    // frame. (The places near enough to matter to any point of that map are the hex's own
    // and its neighbours': they are looked up once.)
    forHex: (i) => {
      const hx = hexes[i], sites = sitesRound(i);
      return { shifted: (u, v) => { const [dx, dy] = shiftBy(hx.x + u / MI, hx.y + v / MI, sites); return [u + dx * MI, v + dy * MI]; } };
    },
  };
  MADE.set(world, cells);
  return cells;
}
