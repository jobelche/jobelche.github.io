// Runs the world pipeline off the main thread and reports progress.
import { generateWorld } from './world.js';

self.onmessage = (e) => {
  const { seed } = e.data;
  let last = -1;
  const world = generateWorld(seed, (p, label) => {
    const pct = Math.floor(p * 100);
    if (pct !== last) { last = pct; self.postMessage({ type: 'progress', p, label }); }
  });
  self.postMessage({ type: 'done', world });
};
