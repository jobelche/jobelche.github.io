// Smooth sampling of terrain fields between grid cells, with a cubic B-spline. Its slope
// is continuous across cell edges, so hill shading shows no grid pattern (bilinear and
// smoothstep blends both leave one, a crease or a ripple at every cell).
export function makeSampler(T) {
  const { W, H, CS } = T;
  const wts = (t) => {
    const t2 = t * t, t3 = t2 * t;
    return [(1 - t) * (1 - t) * (1 - t) / 6, (3 * t3 - 6 * t2 + 4) / 6, (-3 * t3 + 3 * t2 + 3 * t + 1) / 6, t3 / 6];
  };
  // Returns a function that reads any field at map position (u, v).
  return function at(u, v) {
    const fx = u / CS - 0.5, fy = v / CS - 0.5;
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    const wx = wts(fx - x0), wy = wts(fy - y0);
    const xs = [0, 1, 2, 3].map((d) => Math.max(0, Math.min(W - 1, x0 - 1 + d)));
    const ys = [0, 1, 2, 3].map((d) => Math.max(0, Math.min(H - 1, y0 - 1 + d)) * W);
    return (a) => {
      let s = 0;
      for (let j = 0; j < 4; j++) { const r = ys[j]; s += wy[j] * (wx[0] * a[r + xs[0]] + wx[1] * a[r + xs[1]] + wx[2] * a[r + xs[2]] + wx[3] * a[r + xs[3]]); }
      return s;
    };
  };
}
