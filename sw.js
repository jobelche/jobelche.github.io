// Works without the network. The site is plain files with no build step, and its tables
// may be edited by hand at any time, so nothing here may ever show an old file while a
// new one can be had: every file is asked of the network first and the copy kept is only
// what is shown when the network does not answer. All the site's own files are fetched
// and kept when this is first installed (the list below: written by tools/offline.mjs,
// checked by tests/offline.mjs), so that parts not yet opened (the sojourner, say) are
// there too when the network is not. The two hosts the lettering comes from are kept as
// they are first fetched: those files never change.
const CACHE = 'world-files-v1';
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];
/* FILES */
const FILES = [
 "./",
 "manifest.webmanifest",
 "css/style.css",
 "js/gen/burial.js",
 "js/gen/calendar.js",
 "js/gen/chronicle.js",
 "js/gen/culture.js",
 "js/gen/defense.js",
 "js/gen/describe.js",
 "js/gen/domains.js",
 "js/gen/faith.js",
 "js/gen/features.js",
 "js/gen/fertility.js",
 "js/gen/ground.js",
 "js/gen/habitability.js",
 "js/gen/heap.js",
 "js/gen/hexcrawl.js",
 "js/gen/hexes.js",
 "js/gen/hexgrid.js",
 "js/gen/history.js",
 "js/gen/kin.js",
 "js/gen/knowledge.js",
 "js/gen/land.js",
 "js/gen/landread.js",
 "js/gen/landways.js",
 "js/gen/legends.js",
 "js/gen/money.js",
 "js/gen/names.js",
 "js/gen/naming.js",
 "js/gen/noise.js",
 "js/gen/overlay.js",
 "js/gen/population.js",
 "js/gen/realms.js",
 "js/gen/riverlines.js",
 "js/gen/rng.js",
 "js/gen/roadlines.js",
 "js/gen/roads.js",
 "js/gen/sample.js",
 "js/gen/sea.js",
 "js/gen/seed.js",
 "js/gen/settlements.js",
 "js/gen/sitegeo.js",
 "js/gen/stories.js",
 "js/gen/styles.js",
 "js/gen/tables.js",
 "js/gen/tarns.js",
 "js/gen/terrain.js",
 "js/gen/tongue.js",
 "js/gen/traits.js",
 "js/gen/validate.js",
 "js/gen/version.js",
 "js/gen/worker.js",
 "js/gen/world.js",
 "js/places/building.js",
 "js/places/city.js",
 "js/places/country.js",
 "js/places/districts.js",
 "js/places/facts.js",
 "js/places/fields.js",
 "js/places/furnish.js",
 "js/places/graves.js",
 "js/places/profile.js",
 "js/places/pulls.js",
 "js/places/size.js",
 "js/places/townsite.js",
 "js/places/townview.js",
 "js/places/tracks.js",
 "js/places/trees.js",
 "js/places/types.js",
 "js/places/walls.js",
 "js/places/worker.js",
 "js/render/aerial.js",
 "js/render/borders.js",
 "js/render/building.js",
 "js/render/common.js",
 "js/render/country.js",
 "js/render/customs.js",
 "js/render/detail.js",
 "js/render/detailtile.js",
 "js/render/detailworker.js",
 "js/render/ink.js",
 "js/render/inklines.js",
 "js/render/inksymbols.js",
 "js/render/labels.js",
 "js/render/palette.js",
 "js/render/roofs.js",
 "js/render/signs.js",
 "js/render/town.js",
 "js/render/walls.js",
 "js/render/world.js",
 "js/rules/economy.js",
 "js/rules/jobs.js",
 "js/rules/minisix.js",
 "js/sojourn/audit.js",
 "js/sojourn/journal.js",
 "js/sojourn/sojourn.js",
 "js/sojourn/worker.js",
 "js/ui/icons.js",
 "js/ui/main.js",
 "js/ui/maptools.js",
 "js/ui/notes.js",
 "js/ui/places.js",
 "js/ui/sojourner.js",
 "js/ui/store.js",
 "data/aerial.json",
 "data/arts.json",
 "data/backgrounds.json",
 "data/buildings.json",
 "data/burial.json",
 "data/calendar.json",
 "data/chronicle.json",
 "data/currencies.json",
 "data/defences.json",
 "data/economies.json",
 "data/establishments.json",
 "data/faiths.json",
 "data/fields.json",
 "data/flavor.json",
 "data/fsg.json",
 "data/furniture.json",
 "data/hearts.json",
 "data/hexcrawl.json",
 "data/history.json",
 "data/homes.json",
 "data/households.json",
 "data/inks.json",
 "data/jobs.json",
 "data/joins.json",
 "data/justice.json",
 "data/kitchens.json",
 "data/labels.json",
 "data/land.json",
 "data/marks.json",
 "data/minisix.json",
 "data/names.json",
 "data/naming.json",
 "data/naming_kinds.json",
 "data/offences.json",
 "data/paints.json",
 "data/people_names.json",
 "data/plans.json",
 "data/prices.json",
 "data/produce.json",
 "data/pulls.json",
 "data/ranks.json",
 "data/realms.json",
 "data/realnames.json",
 "data/sea.json",
 "data/setting.json",
 "data/shops.json",
 "data/signs.json",
 "data/sites.json",
 "data/stories.json",
 "data/strangers.json",
 "data/styles.json",
 "data/temples.json",
 "data/tiers.json",
 "data/tongues.json",
 "data/town_words.json",
 "data/trees.json",
 "data/trust.json",
 "data/walls.json",
 "data/wards.json",
 "data/water.json",
 "data/ways.json",
 "icons/apple-touch-icon.png",
 "icons/favicon-32.png",
 "icons/icon-192.png",
 "icons/icon-512.png",
 "icons/icon-maskable-512.png"
];
/* /FILES */

self.addEventListener('install', (e) => {
  // (Each on its own: one file that cannot be had must not stop the rest being kept.)
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(FILES.map((f) => fetch(f, { cache: 'no-cache' }).then((r) => (r.ok ? c.put(f, r) : null)).catch(() => null)))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (FONT_HOSTS.includes(url.hostname)) {
    // (With no network and no copy kept, the lettering's style sheet is answered empty: the
    // page falls back to the reader's own serif face and says nothing of it.)
    const none = () => (url.hostname === 'fonts.googleapis.com' ? new Response('', { headers: { 'Content-Type': 'text/css' } }) : Response.error());
    e.respondWith(caches.open(CACHE).then((c) => c.match(req).then((hit) => hit || fetch(req).then((r) => { c.put(req, r.clone()); return r; }).catch(none))));
    return;
  }
  if (url.origin !== self.location.origin) return;
  // (The page itself is one file whatever follows the # or ? in its address.)
  const key = req.mode === 'navigate' ? new Request(new URL('./', self.location.href).href) : req;
  e.respondWith(
    fetch(req).then((r) => {
      if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(key, copy)); }
      return r;
    }).catch(() => caches.open(CACHE).then((c) => c.match(key, { ignoreSearch: true })).then((hit) => hit || Response.error())),
  );
});
