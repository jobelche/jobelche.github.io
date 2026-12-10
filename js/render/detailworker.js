// Renders close-up world map tiles off the main thread.
import { makeTiler } from './detailtile.js';

let render = null;
self.onmessage = (e) => {
  const m = e.data;
  if (m.type === 'init') { render = makeTiler(m.terrain, m.seed); return; }
  if (m.type === 'tile' && render) {
    const { n, data } = render(m.ix, m.iy, m.res, m.ink);
    self.postMessage({ key: m.key, gen: m.gen, n, buf: data.buffer }, [data.buffer]);
  }
};
