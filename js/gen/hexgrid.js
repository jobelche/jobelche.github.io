// Hex grid geometry: pointy-top hexes in "odd-r" offset layout.
// One hex is 12 miles across, the usual scale for a regional hex crawl.
export const COLS = 84;
export const ROWS = 56;
export const HEX = 12; // hex radius in map units
export const MILES_PER_HEX = 12;
const SQ3 = Math.sqrt(3);

const DIRS_EVEN = [[1, 0], [0, -1], [-1, -1], [-1, 0], [-1, 1], [0, 1]];
const DIRS_ODD = [[1, 0], [1, -1], [0, -1], [-1, 0], [0, 1], [1, 1]];
// For each neighbor direction, which two corners make the shared edge.
export const EDGE_CORNERS = [[0, 1], [5, 0], [4, 5], [3, 4], [2, 3], [1, 2]];

export const CORNERS = [...Array(6)].map((_, i) => {
  const a = ((60 * i - 30) * Math.PI) / 180;
  return [Math.cos(a), Math.sin(a)];
});

export function hexCenter(col, row) {
  return [HEX * SQ3 * (col + 0.5 * (row & 1)) + HEX * SQ3 / 2, HEX * 1.5 * row + HEX];
}

export const MAP_W = HEX * SQ3 * (COLS + 0.5);
export const MAP_H = HEX * 1.5 * (ROWS - 1) + HEX * 2;

export function neighbors(idx) {
  const col = idx % COLS, row = (idx / COLS) | 0;
  const dirs = row & 1 ? DIRS_ODD : DIRS_EVEN;
  const out = [];
  for (let d = 0; d < 6; d++) {
    const c = col + dirs[d][0], r = row + dirs[d][1];
    out.push(c >= 0 && c < COLS && r >= 0 && r < ROWS ? r * COLS + c : -1);
  }
  return out;
}

export function hexDistance(a, b) {
  const cube = (i) => {
    const col = i % COLS, row = (i / COLS) | 0;
    const x = col - (row - (row & 1)) / 2;
    return [x, row, -x - row];
  };
  const [ax, ay, az] = cube(a), [bx, by, bz] = cube(b);
  return Math.max(Math.abs(ax - bx), Math.abs(ay - by), Math.abs(az - bz));
}

export function hexAt(x, y) {
  const row = Math.round((y - HEX) / (HEX * 1.5));
  let best = -1, bd = Infinity;
  for (let r = row - 1; r <= row + 1; r++) {
    if (r < 0 || r >= ROWS) continue;
    const col = Math.round((x - HEX * SQ3 / 2) / (HEX * SQ3) - 0.5 * (r & 1));
    for (let c = col - 1; c <= col + 1; c++) {
      if (c < 0 || c >= COLS) continue;
      const [cx, cy] = hexCenter(c, r);
      const d = (cx - x) ** 2 + (cy - y) ** 2;
      if (d < bd) { bd = d; best = r * COLS + c; }
    }
  }
  return bd <= HEX * HEX * 1.1 ? best : -1;
}

// All hexes within r steps of hex i, with their step distance.
export function within(i, r) {
  const seen = new Map([[i, 0]]);
  let frontier = [i];
  for (let d = 1; d <= r; d++) {
    const next = [];
    for (const f of frontier) for (const n of neighbors(f)) if (n >= 0 && !seen.has(n)) { seen.set(n, d); next.push(n); }
    frontier = next;
  }
  return seen;
}
