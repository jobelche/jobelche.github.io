// Close-up detail for the world map: tiles at screen resolution, made on demand and
// cached, drawn over the base relief image once you zoom past what it can show. Rivers
// are drawn as smoothed vector lines on top so they stay sharp.
import { TILE, makeTiler, makeWater } from './detailtile.js';
import { riverColor } from './palette.js';
import { streamLines } from '../gen/riverlines.js';
import { theme, dye, water } from './ink.js';

// Tile cache budget. Phones get far less: Safari on iPhone blanks canvases once the page
// uses more canvas memory than it allows.
const PHONE = typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0 && Math.min(screen.width, screen.height) < 900;
const MAX_PIXELS = PHONE ? 6e6 : 24e6;

export function makeDetail(world, onReady) {
  const T = world.terrain;
  const cache = new Map(); // key -> canvas (insertion order = LRU)
  const pending = new Set();
  let pixels = 0, lastRes = 0;
  const gen = Math.random();
  let worker = null, local = null, queue = [];
  try {
    worker = new Worker(new URL('./detailworker.js', import.meta.url), { type: 'module' });
    const terrain = { W: T.W, H: T.H, CS: T.CS, elev: T.elev, water: T.water, lake: T.lake, salt: T.salt, rain: T.rain, temp: T.temp };
    worker.postMessage({ type: 'init', terrain, seed: world.seed });
    worker.onmessage = (e) => { const m = e.data; if (m.gen === gen) store(m.key, m.n, new Uint8ClampedArray(m.buf)); };
    worker.onerror = () => { worker = null; };
  } catch (err) { worker = null; }

  function store(key, n, data) {
    pending.delete(key);
    trim(MAX_PIXELS - n * n);
    const c = document.createElement('canvas');
    c.width = n; c.height = n;
    const g = c.getContext('2d');
    if (!g) { c.width = c.height = 0; trim(MAX_PIXELS / 2); return; } // out of canvas memory
    g.putImageData(new ImageData(data, n, n), 0, 0);
    cache.set(key, c);
    pixels += n * n;
    onReady();
  }
  // Drop least recently used tiles until the cache fits in max pixels. Shrinking each
  // canvas to nothing hands its memory back at once.
  function trim(max) {
    while (pixels > Math.max(0, max) && cache.size) {
      const k = cache.keys().next().value, old = cache.get(k);
      pixels -= old.width * old.height; cache.delete(k);
      old.width = old.height = 0;
    }
  }
  // Without a worker, make tiles on the page one at a time between frames.
  function pumpLocal() {
    if (!queue.length) return;
    if (!local) local = makeTiler(T, world.seed);
    const job = queue.shift();
    const { n, data } = local(job.ix, job.iy, job.res, job.ink);
    store(job.key, n, data);
    if (queue.length) setTimeout(pumpLocal, 0);
  }
  // (An ink tile's key begins with 'i', so the two styles never share a tile.)
  function request(ix, iy, res, key) {
    if (pending.has(key)) return;
    pending.add(key);
    const inked = key[0] === 'i';
    if (worker) worker.postMessage({ type: 'tile', key, gen, ix, iy, res, ink: inked });
    else { queue.push({ ix, iy, res, key, ink: inked }); if (queue.length === 1) setTimeout(pumpLocal, 0); }
  }

  // Rivers as continuous smoothed lines, built once.
  const rivers = buildRivers(world);
  // For the ink map: the stretches of a river's line that run over dry land, each cut
  // off exactly at the waterline where it reaches the sea or a lake (pts), and the same
  // carried a little way on into the water (wash).
  let wet = null;
  function dryRuns(pts) {
    if (!wet) wet = makeWater(T, world.seed);
    const w = pts.map(([x, y]) => wet(x, y)), runs = [];
    const cut = (a, b) => { const t = (0.5 - w[a]) / (w[b] - w[a] || 1); return [pts[a][0] + (pts[b][0] - pts[a][0]) * t, pts[a][1] + (pts[b][1] - pts[a][1]) * t]; };
    let k = 0;
    while (k < pts.length) {
      if (w[k] > 0.5) { k++; continue; }
      let e = k;
      while (e + 1 < pts.length && w[e + 1] <= 0.5) e++;
      const line = pts.slice(k, e + 1), wash = line.slice();
      if (k > 0) { line.unshift(cut(k, k - 1)); wash.unshift(pts[k - 1]); if (k > 1) wash.unshift(pts[k - 2]); }
      if (e + 1 < pts.length) { line.push(cut(e, e + 1)); wash.push(pts[e + 1]); if (e + 2 < pts.length) wash.push(pts[e + 2]); }
      if (line.length > 1) runs.push({ pts: line, wash });
      k = e + 1;
    }
    return runs;
  }

  return {
    // Pixels per map unit at which the base image stops being enough.
    threshold: 2.6,
    draw(ctx, cam, view, dpr) {
      const ppu = cam.s * dpr;
      if (ppu < this.threshold) {
        // Nearly there: start making the first tiles so they are ready when needed.
        if (ppu > this.threshold * 0.7) this.prefetch(cam, view, 4);
        lastRes = 0;
        return false;
      }
      // Pick a resolution, but don't switch back and forth near a boundary.
      let res = ppu <= 4 ? 4 : ppu <= 8 ? 8 : 16;
      if (lastRes && ppu > lastRes * 0.6 && ppu < lastRes * 1.35) res = lastRes;
      lastRes = res;
      const x0 = cam.x - view.w / 2 / cam.s, x1 = cam.x + view.w / 2 / cam.s;
      const y0 = cam.y - view.h / 2 / cam.s, y1 = cam.y + view.h / 2 / cam.s;
      const ix0 = Math.max(0, Math.floor(x0 / TILE)), ix1 = Math.floor(x1 / TILE);
      const iy0 = Math.max(0, Math.floor(y0 / TILE)), iy1 = Math.floor(y1 / TILE);
      const maxX = Math.ceil(T.W * T.CS / TILE), maxY = Math.ceil(T.H * T.CS / TILE);
      // Drop queued work that has scrolled out of view.
      if (queue.length) queue = queue.filter((j) => j.ix >= ix0 - 1 && j.ix <= ix1 + 1 && j.iy >= iy0 - 1 && j.iy <= iy1 + 1 && j.res === res);
      ctx.imageSmoothingEnabled = true;
      const pre = theme.ink ? 'i' : '';
      for (let iy = iy0; iy <= Math.min(iy1, maxY - 1); iy++) for (let ix = ix0; ix <= Math.min(ix1, maxX - 1); ix++) {
        const key = `${pre}${res}:${ix}:${iy}`;
        let c = cache.get(key);
        if (c) { cache.delete(key); cache.set(key, c); } // most recently used
        else {
          request(ix, iy, res, key);
          // Meanwhile show whatever version of this tile is cached, finer or coarser,
          // rather than dropping back to the blurry base map.
          for (const r of [res * 2, res / 2, res * 4, res / 4]) { c = cache.get(`${pre}${r}:${ix}:${iy}`); if (c) break; }
        }
        if (c) ctx.drawImage(c, ix * TILE, iy * TILE, TILE + 0.02, TILE + 0.02);
      }
      // Sharp rivers over the tiles. (On the ink map they are drawn later, with the
      // shoreline: see rivers().)
      if (!theme.ink) this.rivers(ctx, cam, view);
      return true;
    },
    // The rivers in view. In colour, blue lines. In ink (see drawWorld for the order):
    // pen lines that stop at the shore of the sea or a lake, heavier for a greater river;
    // one wide enough on the page to have two banks is drawn as both, and the wash that
    // goes between them is laid afterwards by riverWash, over the shoreline at its mouth.
    rivers(ctx, cam, view) {
      const x0 = cam.x - view.w / 2 / cam.s, x1 = cam.x + view.w / 2 / cam.s;
      const y0 = cam.y - view.h / 2 / cam.s, y1 = cam.y + view.h / 2 / cam.s, px = 1 / cam.s;
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      const path = (pts) => { ctx.beginPath(); pts.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); };
      const wide = [];
      for (const r of rivers) {
        if (r.x1 < x0 || r.x0 > x1 || r.y1 < y0 || r.y0 > y1) continue;
        // True width (a great river is a few hundred yards across), but never thinner
        // on screen than its importance deserves.
        const w = Math.max(r.real, r.minPx / cam.s);
        // A wash runs only after rain: a broken line (never less than a mark and a gap the
        // eye can tell apart, never more than a quarter mile of each).
        ctx.setLineDash(r.wash ? [Math.max(4 * px, Math.min(0.45, 9 * px)), Math.max(3 * px, Math.min(0.35, 7 * px))] : []);
        if (!theme.ink) { ctx.strokeStyle = riverColor((r.minPx - 0.6) / 3.4 * 1.2); ctx.lineWidth = w; path(r.pts); ctx.stroke(); continue; }
        if (!r.runs) r.runs = dryRuns(r.pts);
        ctx.strokeStyle = dye('river'); // (blue ink: a single line for a stream, both banks of a river)
        const two = w * cam.s >= 4.5;
        ctx.lineWidth = two ? w + 1.5 * px : Math.max(0.55 * px, w * 0.62);
        for (const run of r.runs) { path(run.pts); ctx.stroke(); if (two) wide.push([run, w]); }
      }
      ctx.setLineDash([]);
      return wide;
    },
    riverWash(ctx, cam, wide) {
      ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = water();
      for (const [run, w] of wide) {
        ctx.lineWidth = Math.max(0.3 / cam.s, w - 0.3 / cam.s);
        ctx.beginPath(); run.wash.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
      }
    },
    prefetch(cam, view, res) {
      const x0 = cam.x - view.w / 2 / cam.s, x1 = cam.x + view.w / 2 / cam.s;
      const y0 = cam.y - view.h / 2 / cam.s, y1 = cam.y + view.h / 2 / cam.s;
      const maxX = Math.ceil(T.W * T.CS / TILE), maxY = Math.ceil(T.H * T.CS / TILE);
      for (let iy = Math.max(0, Math.floor(y0 / TILE)); iy <= Math.min(maxY - 1, Math.floor(y1 / TILE)); iy++)
        for (let ix = Math.max(0, Math.floor(x0 / TILE)); ix <= Math.min(maxX - 1, Math.floor(x1 / TILE)); ix++) {
          const key = `${theme.ink ? 'i' : ''}${res}:${ix}:${iy}`;
          if (!cache.has(key)) request(ix, iy, res, key);
        }
    },
    trim,
    dispose() { if (worker) worker.terminate(); trim(0); },
  };
}

// The close-up land for a picture that is to be saved, as sharp as the picture is: every
// tile in view is made once, set down on a sheet of its own and let go, so that a picture
// far larger than the page never needs more memory than itself. `live` is the map's own
// detail (its rivers are drawn the same way). Gives back something to draw with in its place.
export async function printDetail(world, live, cam, view, dpr, onProgress = () => {}) {
  const T = world.terrain, ppu = cam.s * dpr, res = ppu <= 5 ? 4 : ppu <= 11 ? 8 : 16, inked = theme.ink;
  const sheet = document.createElement('canvas');
  sheet.width = Math.round(view.w * dpr); sheet.height = Math.round(view.h * dpr);
  const g = sheet.getContext('2d');
  g.setTransform(ppu, 0, 0, ppu, sheet.width / 2 - cam.x * ppu, sheet.height / 2 - cam.y * ppu);
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  const rx = view.w / 2 / cam.s, ry = view.h / 2 / cam.s, jobs = [];
  const maxX = Math.ceil(T.W * T.CS / TILE) - 1, maxY = Math.ceil(T.H * T.CS / TILE) - 1;
  for (let iy = Math.max(0, Math.floor((cam.y - ry) / TILE)); iy <= Math.min(maxY, Math.floor((cam.y + ry) / TILE)); iy++) for (let ix = Math.max(0, Math.floor((cam.x - rx) / TILE)); ix <= Math.min(maxX, Math.floor((cam.x + rx) / TILE)); ix++) jobs.push([ix, iy]);
  const small = document.createElement('canvas'), q = small.getContext('2d');
  const lay = (ix, iy, n, data) => {
    if (small.width !== n) small.width = small.height = n;
    q.putImageData(new ImageData(data, n, n), 0, 0);
    g.drawImage(small, ix * TILE, iy * TILE, TILE + 0.02, TILE + 0.02);
  };
  let done = 0;
  await new Promise((resolve) => {
    let worker = null;
    // (Without a thread of its own the work is done here, a little at a time.)
    const here = () => {
      if (worker) { worker.terminate(); worker = null; }
      const make = makeTiler(T, world.seed), step = () => {
        const t0 = performance.now();
        while (done < jobs.length && performance.now() - t0 < 40) { const [ix, iy] = jobs[done++], { n, data } = make(ix, iy, res, inked); lay(ix, iy, n, data); }
        onProgress(done / Math.max(1, jobs.length));
        if (done < jobs.length) setTimeout(step, 0); else resolve();
      };
      step();
    };
    if (!jobs.length) { resolve(); return; }
    try { worker = new Worker(new URL('./detailworker.js', import.meta.url), { type: 'module' }); } catch (e) { here(); return; }
    const ask = () => { const [ix, iy] = jobs[done]; worker.postMessage({ type: 'tile', key: done, gen: 0, ix, iy, res, ink: inked }); };
    worker.onmessage = (e) => {
      const [ix, iy] = jobs[done];
      lay(ix, iy, e.data.n, new Uint8ClampedArray(e.data.buf));
      done++; onProgress(done / jobs.length);
      if (done < jobs.length) ask(); else { worker.terminate(); resolve(); }
    };
    worker.onerror = here;
    worker.postMessage({ type: 'init', terrain: { W: T.W, H: T.H, CS: T.CS, elev: T.elev, water: T.water, lake: T.lake, salt: T.salt, rain: T.rain, temp: T.temp }, seed: world.seed });
    ask();
  });
  small.width = small.height = 0;
  return {
    draw(ctx) { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(sheet, 0, 0); ctx.restore(); if (!theme.ink) live.rivers(ctx, cam, view); return true; },
    rivers: (...a) => live.rivers(...a), riverWash: (...a) => live.riverWash(...a),
    dispose() { sheet.width = sheet.height = 0; },
  };
}

// The shared river lines, with how wide each is drawn: true width (a great river is a few
// hundred yards across), but never thinner on screen than its importance deserves.
function buildRivers(world) {
  // Cut into short pieces, so only the pieces in view are drawn.
  const out = [];
  for (const r of streamLines(world.terrain, world.seed)) { // (rivers, and the brooks the lakes lie on)
    // True width in map units (one unit is about 929 m), and never thinner on screen
    // than a brook's hairline or a great river's bold stroke.
    const real = r.w / 929, minPx = 0.6 + Math.min(3.4, Math.sqrt(r.a) * 0.45);
    for (let k = 0; k < r.pts.length - 1; k += 48) {
      const pts = r.pts.slice(k, k + 49), xs = pts.map((v) => v[0]), ys = pts.map((v) => v[1]);
      out.push({ pts, w: r.w, real, minPx, wash: !!r.wash, x0: Math.min(...xs) - 2, x1: Math.max(...xs) + 2, y0: Math.min(...ys) - 2, y1: Math.max(...ys) + 2 });
    }
  }
  return out;
}
