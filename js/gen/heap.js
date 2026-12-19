// The heap the searches over the land draw from: the cheapest (cost, cell, who) first.
// It is kept in plain typed arrays that grow as they fill, and what it hands back is left
// in its own fields (c, i, k), so that a search over a million cells makes no litter. It
// sifts exactly as the heaps it replaced did, so things of equal cost come out in the
// same order and the worlds built with it are the same worlds.
export function makeCostHeap(cap = 4096) {
  let hc = new Float64Array(cap), hi = new Int32Array(cap), hk = new Float64Array(cap), n = 0;
  const H = {
    c: 0, i: 0, k: 0,
    get size() { return n; },
    clear() { n = 0; },
    push(c, i, k = 0) {
      if (n === cap) {
        cap *= 2;
        const c2 = new Float64Array(cap), i2 = new Int32Array(cap), k2 = new Float64Array(cap);
        c2.set(hc); i2.set(hi); k2.set(hk); hc = c2; hi = i2; hk = k2;
      }
      let j = n++;
      while (j > 0) { const p = (j - 1) >> 1; if (hc[p] <= c) break; hc[j] = hc[p]; hi[j] = hi[p]; hk[j] = hk[p]; j = p; }
      hc[j] = c; hi[j] = i; hk[j] = k;
    },
    // Takes the cheapest off and leaves it in c, i and k.
    pop() {
      H.c = hc[0]; H.i = hi[0]; H.k = hk[0];
      const lc = hc[--n], li = hi[n], lk = hk[n];
      if (n) {
        let j = 0;
        for (;;) { let m = 2 * j + 1; if (m >= n) break; if (m + 1 < n && hc[m + 1] < hc[m]) m++; if (hc[m] >= lc) break; hc[j] = hc[m]; hi[j] = hi[m]; hk[j] = hk[m]; j = m; }
        hc[j] = lc; hi[j] = li; hk[j] = lk;
      }
    },
  };
  return H;
}
export const STEP_X = Int8Array.of(1, -1, 0, 0, 1, 1, -1, -1), STEP_Y = Int8Array.of(0, 0, 1, -1, 1, -1, 1, -1);
export const STEP_LEN = Float64Array.of(1, 1, 1, 1, Math.SQRT2, Math.SQRT2, Math.SQRT2, Math.SQRT2);
