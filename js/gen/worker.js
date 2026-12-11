// Runs the world pipeline off the main thread and reports progress.
//
// The pipeline's modules read the data tables before they are ready (gen/tables.js), so
// they are loaded here without waiting, and the message handler is set at once: a
// request that arrives while they are still loading waits for them instead of being lost.
const ready = import('./world.js');

self.onmessage = async (e) => {
  const { generateWorld } = await ready;
  const { seed } = e.data;
  let last = -1;
  const world = generateWorld(seed, (p, label) => {
    const pct = Math.floor(p * 100);
    if (pct !== last) { last = pct; self.postMessage({ type: 'progress', p, label }); }
  });
  self.postMessage({ type: 'done', world });
};
