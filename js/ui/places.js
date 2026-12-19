// The page's side of places/worker.js: the country close up and the towns are worked out
// on another thread and handed back as plain numbers. If the browser will not start it, or
// it ever fails, the page goes back to making them itself (the same things, only slower
// under the finger): 'dead' says so.
export function makePlaces(world) {
  let worker;
  try { worker = new Worker(new URL('../places/worker.js', import.meta.url), { type: 'module' }); } catch (e) { return null; }
  const waiting = new Map();
  let n = 0;
  const P = { dead: false };
  const fail = (why) => {
    P.dead = true;
    try { worker.terminate(); } catch (e) { /* gone already */ }
    for (const w of waiting.values()) w.reject(new Error(why));
    waiting.clear();
  };
  // (A worker that has gone quiet is as good as gone: nothing asked of it should wait for ever.)
  const PATIENCE = 45000;
  const watch = setInterval(() => {
    if (P.dead) { clearInterval(watch); return; }
    const now = performance.now();
    for (const w of waiting.values()) if (now - w.at > PATIENCE) { console.warn('places worker: no answer'); fail('the places worker did not answer'); break; }
  }, 5000);
  worker.onmessageerror = () => fail('the places worker failed');
  worker.onmessage = (e) => {
    if (e.data.fatal) { console.warn('places worker:', e.data.error); fail('the places worker could not start'); return; }
    const w = waiting.get(e.data.n);
    if (!w) return;
    waiting.delete(e.data.n);
    if (e.data.error) { console.warn('places worker:', e.data.error); w.reject(new Error(e.data.error)); fail('the places worker failed'); } else w.resolve(e.data.out);
  };
  worker.onerror = () => fail('the places worker failed');
  worker.postMessage({ type: 'world', world });
  const ask = (type, id) => (P.dead ? Promise.reject(new Error('no places worker')) : new Promise((resolve, reject) => { waiting.set(++n, { resolve, reject, at: performance.now() }); worker.postMessage({ type, id, n }); }));
  P.land = (d) => ask('land', d);
  P.city = (id) => ask('city', id);
  P.stop = () => { if (!P.dead) fail('stopped'); };
  return P;
}
