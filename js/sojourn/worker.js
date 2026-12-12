// One world, built and walked off the main thread: the sojourner's worker. The panel
// (ui/sojourner.js) keeps several of these busy at once, one world each, so a machine
// with many cores walks many worlds together.
//
// The modules read the data tables before they are ready (gen/tables.js), so they are
// loaded here without waiting, and the handler is set at once: a seed that arrives while
// they are still loading waits for them instead of being lost.
const ready = Promise.all([import('../gen/world.js'), import('./sojourn.js'), import('../gen/version.js')]);

self.onmessage = async (e) => {
  const { seed, opts } = e.data, t0 = Date.now();
  let last = -1, said = '';
  const tell = (p, label) => {
    const step = Math.floor(p * 100);
    if (step !== last || label !== said) { last = step; said = label; self.postMessage({ type: 'progress', seed, p, label }); }
  };
  try {
    const [{ generateWorld }, { sojourn }, { GEN_VERSION }] = await ready;
    const world = generateWorld(seed, (p, label) => tell(p * 0.55, label));
    const record = sojourn(world, opts || {}, (p, label) => tell(0.55 + p * 0.45, label));
    record.generator = GEN_VERSION;
    record.seconds = Math.round((Date.now() - t0) / 100) / 10;
    self.postMessage({ type: 'done', seed, record });
  } catch (err) {
    self.postMessage({ type: 'error', seed, message: String((err && err.stack) || err) });
  }
};
