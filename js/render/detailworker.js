// Renders close-up world map tiles off the main thread.
//
// (The modules are loaded without waiting and the handler set at once, so that no
// message is lost while they load; messages are still handled in the order they came.)
const ready = import('./detailtile.js');

let render = null;
self.onmessage = async (e) => {
  const { makeTiler } = await ready;
  const m = e.data;
  if (m.type === 'init') { render = makeTiler(m.terrain, m.seed); return; }
  if (m.type === 'tile' && render) {
    const { n, data } = render(m.ix, m.iy, m.res, m.ink);
    self.postMessage({ key: m.key, gen: m.gen, n, buf: data.buffer }, [data.buffer]);
  }
};
