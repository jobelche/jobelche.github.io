// Close-up detail for the world map: tiles at screen resolution, made on demand and
// cached, drawn over the base relief image once you zoom past what it can show. Rivers
// are drawn as smoothed vector lines on top so they stay sharp.
import { TILE, makeTiler } from './detailtile.js';
import { riverColor } from './palette.js';
import { riverLines } from '../gen/riverlines.js';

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
    const { n, data } = local(job.ix, job.iy, job.res);
    store(job.key, n, data);
    if (queue.length) setTimeout(pumpLocal, 0);
  }
  function request(ix, iy, res, key) {
    if (pending.has(key)) return;
    pending.add(key);
    if (worker) worker.postMessage({ type: 'tile', key, gen, ix, iy, res });
    else { queue.push({ ix, iy, res, key }); if (queue.length === 1) setTimeout(pumpLocal, 0); }
  }

  // Rivers as continuous smoothed lines, built once.
  const rivers = buildRivers(world);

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
      for (let iy = iy0; iy <= Math.min(iy1, maxY - 1); iy++) for (let ix = ix0; ix <= Math.min(ix1, maxX - 1); ix++) {
        const key = `${res}:${ix}:${iy}`;
        let c = cache.get(key);
        if (c) { cache.delete(key); cache.set(key, c); } // most recently used
        else {
          request(ix, iy, res, key);
          // Meanwhile show whatever version of this tile is cached, finer or coarser,
          // rather than dropping back to the blurry base map.
          for (const r of [res * 2, res / 2, res * 4, res / 4]) { c = cache.get(`${r}:${ix}:${iy}`); if (c) break; }
        }
        if (c) ctx.drawImage(c, ix * TILE, iy * TILE, TILE + 0.02, TILE + 0.02);
      }
      // Sharp rivers over the tiles.
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      for (const r of rivers) {
        if (r.x1 < x0 || r.x0 > x1 || r.y1 < y0 || r.y0 > y1) continue;
        // True width (a great river is a few hundred yards across), but never thinner
        // on screen than its importance deserves.
        ctx.strokeStyle = riverColor((r.minPx - 0.6) / 3.4 * 1.2);
        ctx.lineWidth = Math.max(r.real, r.minPx / cam.s);
        ctx.beginPath(); r.pts.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
      }
      return true;
    },
    prefetch(cam, view, res) {
      const x0 = cam.x - view.w / 2 / cam.s, x1 = cam.x + view.w / 2 / cam.s;
      const y0 = cam.y - view.h / 2 / cam.s, y1 = cam.y + view.h / 2 / cam.s;
      const maxX = Math.ceil(T.W * T.CS / TILE), maxY = Math.ceil(T.H * T.CS / TILE);
      for (let iy = Math.max(0, Math.floor(y0 / TILE)); iy <= Math.min(maxY - 1, Math.floor(y1 / TILE)); iy++)
        for (let ix = Math.max(0, Math.floor(x0 / TILE)); ix <= Math.min(maxX - 1, Math.floor(x1 / TILE)); ix++) {
          const key = `${res}:${ix}:${iy}`;
          if (!cache.has(key)) request(ix, iy, res, key);
        }
    },
    trim,
    dispose() { if (worker) worker.terminate(); trim(0); },
  };
}

// The shared river lines, with how wide each is drawn: true width (a great river is a few
// hundred yards across), but never thinner on screen than its importance deserves.
function buildRivers(world) {
  // Cut into short pieces, so only the pieces in view are drawn.
  const out = [];
  for (const r of riverLines(world.terrain, world.seed)) {
    // True width in map units (one unit is about 929 m), and never thinner on screen
    // than a brook's hairline or a great river's bold stroke.
    const real = r.w / 929, minPx = 0.6 + Math.min(3.4, Math.sqrt(r.a) * 0.45);
    for (let k = 0; k < r.pts.length - 1; k += 48) {
      const pts = r.pts.slice(k, k + 49), xs = pts.map((v) => v[0]), ys = pts.map((v) => v[1]);
      out.push({ pts, w: r.w, real, minPx, x0: Math.min(...xs) - 2, x1: Math.max(...xs) + 2, y0: Math.min(...ys) - 2, y1: Math.max(...ys) + 2 });
    }
  }
  return out;
}
