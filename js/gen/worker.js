// Runs the world pipeline off the main thread and reports progress.
//
// The pipeline's modules read the data tables before they are ready (gen/tables.js), so
// they are loaded here without waiting, and the message handler is set at once: a
// request that arrives while they are still loading waits for them instead of being lost.
const ready = import('./world.js');

self.onmessage = async (e) => {
  const { generateWorld } = await ready;
  const { seed } = e.data;
  // (Every half a percent, and whenever the work in hand changes: often enough that the
  // bar is seen to move, not so often that the messages slow the build.)
  let last = -1, said = '';
  const world = generateWorld(seed, (p, label) => {
    const step = Math.floor(p * 200);
    if (step !== last || label !== said) { last = step; said = label; self.postMessage({ type: 'progress', p, label }); }
  });
  self.postMessage({ type: 'done', world });
};
