// The country close up and the towns are worked out here, off the page's own thread, so
// that the map never stops under the reader's finger while a district is laid out or a
// town's streets are run. The page sends the world once, then asks for a district's map
// ('land') or a town ('city'); each answer is plain numbers (functions cannot cross: see
// places/townview.js and dressMap in places/country.js). Everything is made from the
// world's seed, so what is made here is what the page would have made itself.
const ready = Promise.all([import('./country.js'), import('./townsite.js'), import('./city.js'), import('./townview.js'), import('./districts.js'), import('../gen/culture.js'), import('../gen/names.js')]);
let world = null;
const maps = new Map(), KEEP = 36;

self.onmessage = async (e) => {
  const m = e.data;
  let mods;
  // (If the code itself cannot be had, say so: the page then makes these things itself.)
  try { mods = await ready; } catch (err) { self.postMessage({ n: m.n, fatal: true, error: String((err && err.stack) || err) }); return; }
  const [{ districtMap, bareMap }, { hexPlace, siteTown }, { generateCity }, { bareCity }, { districtsOf }, { registerPeoples }, { registerPlaces }] = mods;
  try {
    if (m.type === 'world') {
      world = m.world; maps.clear();
      registerPeoples(world.peoples); registerPlaces(world); // (a world's peoples and place-names are its own)
      return;
    }
    const land = (d) => {
      let hm = maps.get(d);
      if (!hm) hm = districtMap(world, d);
      maps.delete(d); maps.set(d, hm);
      for (const k of maps.keys()) { if (maps.size <= KEEP) break; if (k !== d) maps.delete(k); }
      return hm;
    };
    if (m.type === 'land') { self.postMessage({ n: m.n, out: bareMap(land(m.id)) }); return; }
    if (m.type === 'city') {
      let site;
      if (typeof m.id === 'string') { const [d, k] = m.id.slice(1).split(':').map(Number); site = hexPlace(world, land(d), d, k, land); }
      else { const s = world.settlements[m.id]; site = siteTown(s, land(districtsOf(world).of(s)), world, land); }
      self.postMessage({ n: m.n, out: bareCity(generateCity(site)) });
    }
  } catch (err) {
    self.postMessage({ n: m.n, error: String((err && err.stack) || err) });
  }
};
