// App state, navigation between map levels, input handling and the info panel.
import { generateWorld, BIOMES, landName, MAP_W, MAP_H, hexAt, TIER_LABEL, PRODUCE, placeKind } from '../gen/world.js';
import { HEX, MILES_PER_HEX } from '../gen/hexgrid.js';
import { jobsFor, trustLevel, effectiveTrust, backgroundsFor, TRUST, KINDS } from '../rules/jobs.js';
import { generateCity, holdsKeep } from '../places/city.js';
import { generateBuilding } from '../places/building.js';
import { exploreHex, rollEntry } from '../gen/hexcrawl.js';
import { PATTERNS, countryNote, countryLabel } from '../gen/population.js';
import { CULTURES, registerPeoples, customsOf, voiceOf } from '../gen/culture.js';
import { registerPlaces } from '../gen/names.js';
import { PACKS, WALLS, ECONOMIES, ESTABLISHMENTS } from '../gen/styles.js';
import { NAMING } from '../gen/naming.js';
import { randomSeed } from '../gen/rng.js';
import { loadSavedWorld, saveWorld, rememberSeed, keptWorlds, forgetWorld } from './store.js';
import { TYPES, WARDS } from '../places/types.js';
import { formatPrice, priceText } from '../rules/economy.js';
import { prerenderWorld, prerenderFog, drawWorld } from '../render/world.js';
import { drawCity, drawPicked, cityHit, iconFor } from '../render/town.js';
import { drawBuilding, roomHit, planReach, squaresOf } from '../render/building.js';
import { thingsIn } from '../places/furnish.js';
import { districtMap, dressMap, HEX_R, MI } from '../places/country.js';
import { makePlaces } from './places.js';
import { districtsOf } from '../places/districts.js';
import { farmingText, fieldSystem } from '../places/fields.js';
import { hexPlace as makeHexPlace, hexPlaceName as placeNameInHex, siteTown, placeItem } from '../places/townsite.js';
import { prerenderCountry, drawCountry, countryHit } from '../render/country.js';
import { makeDetail, printDetail } from '../render/detail.js';
import { theme, inkPen, cssVars } from '../render/ink.js';
import { grainAir, vignetteAir, blankAir } from '../render/aerial.js';
import { travelDays, route as findRoute, trustMap, drawOverlays, drawFurniture, drawNeatline, legendHtml, wallKeyHtml, wallSectionHtml, TRUST_COL } from './maptools.js';
import { KNOW_LEVELS, knowLevel } from '../gen/knowledge.js';
import { makeRng } from '../gen/rng.js';
import { historyText, ruinText } from '../gen/history.js';
import { civicsText, defenceText, peopleText, lieOfLand, produceLines, NO_PRODUCE, docksText, byWater, housingText, closesText, yardsText } from '../places/facts.js';
import { SEA } from '../gen/sea.js';
import { WATER } from '../gen/riverlines.js';
import { BURIAL, burialFor, burialText } from '../gen/burial.js';
import { yearsAgo, lineText } from '../gen/chronicle.js';
import { gatherNotes, restoreNotes, placeKey, hexOf } from './notes.js';
import { splitSeed, joinSeed, seedWords, REALMS_LEAST, REALMS_MOST } from '../gen/seed.js';
import { STORIES, storiesOf, rumoursFor, barTalk } from '../gen/stories.js';
import { CALENDAR, calendarOf, calendarText } from '../gen/calendar.js';
import { icon, drawIcons } from './icons.js';
import { TABLES } from '../gen/tables.js';
import { crossingNext, roadNext, roadName } from '../gen/roadlines.js';
import { signSvg } from '../render/signs.js';

const canvas = document.getElementById('map');
const ctx = canvas.getContext('2d');
const panel = document.getElementById('panel');
const crumbs = document.getElementById('crumbs');
const hint = document.getElementById('hint');
const seedInput = document.getElementById('seed');

const st = {
  seed: null, world: null, terrain: null, fog: null, layers: loadLayers(), route: null, routeMode: false, routeStart: -1, notes: new Set(), player: loadPlayer(),
  view: 'world', city: null, cityId: -1, cityCache: new Map(),
  building: null, detail: null, floor: 0, selHex: -1, selBuilding: null, selRoom: null,
  cam: { x: 0, y: 0, s: 1 }, fitS: 1, savedCams: {}, home: -1, company: [],
  landCache: new Map(), hexSel: null,
  // The gazetteer beside the map of the world: 'auto' until the reader opens or shuts it
  // (then 'open' or 'closed'). What each view's word of advice has been seen and moved past.
  drawer: 'auto', hinted: {}, navAt: 0,
};
let W = 0, H = 0, DPR = 1;

// ---------- helpers ----------
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const fmtPop = (n) => n.toLocaleString('en-US');

// How well a piece of country is known, as this map has it: with the edge of the known
// world cleared away (Map layers), all of it is.
const knownOf = (h) => (st.layers.fog ? h.know : 1);
function bounds() {
  if (st.view === 'world') {
    // Frame the known world rather than the whole sheet of parchment.
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const h of st.world.hexes) if (knownOf(h) > 0.2) { x0 = Math.min(x0, h.x); y0 = Math.min(y0, h.y); x1 = Math.max(x1, h.x); y1 = Math.max(y1, h.y); }
    const m = 40;
    return x0 < x1 ? { x0: Math.max(0, x0 - m), y0: Math.max(0, y0 - m), x1: Math.min(MAP_W, x1 + m), y1: Math.min(MAP_H, y1 + m) } : { x0: 0, y0: 0, x1: MAP_W, y1: MAP_H };
  }
  if (st.view === 'city') return st.city.bounds;
  const b = st.building; return { x0: -b.w / 2 - 2, y0: -b.h / 2 - 2.5, x1: b.w / 2 + 2, y1: b.h / 2 + 2 };
}
// The scale at which a map fills its page (st.fitS) is what "far off" and "close in" are
// measured by: which names are written, how far the map may be zoomed. For the map of
// the world the page is the whole of it, gazetteer and all, so that opening the gazetteer
// changes neither; what the map is then fitted into is the part of the page it has.
const mainEl = document.querySelector('main');
// On a tall page (a phone held upright) a land that is broader than it is high fills no
// more than a third of the page when the whole of it is shown. There the map opens closer,
// over the middle of where people live; the whole land is one press of the minus away.
const OPEN_CLOSE = 1.39; // (short of 1.4, where the villages' marks come in: render/world.js)
function openClose() {
  const b = bounds(), bw = b.x1 - b.x0, bh = b.y1 - b.y0, k = Math.min(OPEN_CLOSE, (H / bh) / (W / bw) * 0.92);
  if (k < 1.1 || !st.world) return;
  const s = st.cam.s * k, half = W / 2 / s, S = st.world.settlements.filter((x) => x.tier !== 'village' && x.x != null);
  if (!S.length) return;
  const x = S.reduce((a, q) => a + q.x, 0) / S.length;
  st.cam = { s, x: Math.max(b.x0 + half, Math.min(b.x1 - half, x)), y: st.cam.y };
}
function fit() {
  const b = bounds(), bw = b.x1 - b.x0, bh = b.y1 - b.y0;
  let pw = W, ph = H;
  if (st.view === 'world') { const m = mainEl.getBoundingClientRect(); pw = Math.max(W, m.width); ph = Math.max(H, m.height); }
  st.fitS = Math.min(pw / bw, ph / bh);
  st.cam = { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, s: Math.min(W / bw, H / bh) };
  // A building's plan is small enough to lie under the tools at the map's edge. Where it
  // would (a narrow map: a phone), it is fitted into what is left beside them instead.
  if (st.view === 'building') {
    // (Above it is the scale, which needs its room however small the plan is.)
    const over = 46, under = 22, tall = st.building.h + 2 * (planReach(st.building) - st.building.w / 2), sy = Math.min(st.cam.s, Math.max(1, (H - over - under) / tall));
    st.fitS = st.cam.s = sy; st.cam.y = -(over - under) / 2 / sy;
    const half = planReach(st.building), keep = toolsReach(), from = keep + FIT_GAP, to = W - 2 * FIT_GAP;
    if (keep && to > from && W / 2 - half * st.cam.s < from) {
      const s = Math.min(st.cam.s, (to - from) / (2 * half));
      st.fitS = s; st.cam.s = s; st.cam.x = (W / 2 - (from + to) / 2) / s;
    }
  }
  // (A town is fitted to its buildings, but never shown from farther off than its drawn ground allows.)
  if (st.view === 'city') { st.fitS = Math.max(st.fitS, townLo()); clampCam(); }
  st.fitCam = { ...st.cam };
  // (Where a plan's wall begins on the page, for whoever checks that nothing lies over it.)
  if (st.view === 'building') canvas.dataset.plan = Math.round(W / 2 - (planReach(st.building) + st.cam.x) * st.cam.s); else delete canvas.dataset.plan;
}
// How far in from the map's left edge its tools reach (nothing, where none are shown),
// and the room left between a plan fitted beside them and what it is fitted between.
const FIT_GAP = 8;
// Where the page's own things lie over the map (its tools, the chip at its corner), in
// the map's pixels: a town's names are written clear of them.
function overMap() {
  const c = canvas.getBoundingClientRect(), out = [];
  for (const id of ['tools', 'bigMap']) {
    const r = document.getElementById(id).getBoundingClientRect();
    if (r.width && r.height) out.push([r.left - c.left - 4, r.top - c.top - 4, r.right - c.left + 4, r.bottom - c.top + 4]);
  }
  return out;
}
function toolsReach() {
  const t = document.getElementById('tools').getBoundingClientRect();
  return t.width ? Math.max(0, t.right - canvas.getBoundingClientRect().left) : 0;
}
// As close as the map of the world goes (data/marks.json, 'deepest', in pixels to the
// mile): close enough to tell one farm from the next, and no closer. It stays a map: a
// place is a mark on it at every zoom, and its streets are seen by going in.
const WORLD_MAX = TABLES.marks.deepest * MI;
// Pixels per mile from which each hex's villages, farms and fields are drawn.
const HEX_DETAIL = 22;
const deep = () => st.view === 'world' && st.cam.s / MI >= HEX_DETAIL;
// A town's map is drawn out to so far from its middle and no farther (city.B: its streets,
// its fields, the roads leaving it and the water beside it all end there). So the view of
// it is kept inside that: it zooms out only until the drawn ground fills the page, and
// moves only until the page's corner meets the drawn ground's edge. Beyond that is the
// map of the country, which zooming out further goes back to.
const TOWN_EDGE = 0.97;
const townLo = () => (st.city ? Math.hypot(W, H) / (2 * st.city.B * TOWN_EDGE) : 0);
const limits = () => (st.view === 'world' ? [st.fitS * 0.45, Math.max(st.fitS * 2, WORLD_MAX)] : st.view === 'city' ? [townLo(), Math.max(st.fitS * 12, townLo() * 4)] : [st.fitS * 0.6, st.fitS * 5]);
function clampCam() {
  if (st.view !== 'city' || !st.city || !W || !H) return;
  const B = st.city.B * TOWN_EDGE, lo = townLo();
  if (st.cam.s < lo) st.cam.s = lo;
  const hw = W / 2 / st.cam.s, hh = H / 2 / st.cam.s;
  const within = (t) => (Math.abs(st.cam.x * t) + hw) ** 2 + (Math.abs(st.cam.y * t) + hh) ** 2 <= B * B * 1.0002;
  if (within(1)) return;
  let a = 0, b = 1;
  for (let k = 0; k < 16; k++) { const m = (a + b) / 2; if (within(m)) a = m; else b = m; }
  st.cam.x *= a; st.cam.y *= a;
}
const toWorld = (sx, sy) => ({ x: (sx - W / 2) / st.cam.s + st.cam.x, y: (sy - H / 2) / st.cam.s + st.cam.y });
function zoomAt(sx, sy, f) {
  mapMoved(); movedAt = performance.now();
  const before = toWorld(sx, sy);
  const [lo, hi] = limits();
  st.cam.s = Math.max(lo, Math.min(hi, st.cam.s * f));
  const after = toWorld(sx, sy);
  st.cam.x += before.x - after.x; st.cam.y += before.y - after.y;
  clampCam();
  requestDraw();
}

// ---------- drawing ----------
// The map of the world as it is looked at (st.cam, on a page W by H), for the page itself
// or for a picture that is to be saved; and the rose, scale and title that go over it.
const paintWorld = (g, more = {}) => drawWorld(g, st.world, st.cam, { w: W, h: H }, { terrain: st.terrain, fog: st.fog, all: !st.layers.fog, detail: st.tiles, dpr: DPR, layers: st.layers, cultureColors: CULTURE_COLORS, selHex: st.selHex, fitS: st.fitS, home: st.home, hexLayer: deep() ? hexLayer : null, redraw: requestDraw, ...more });
const frameWorld = (g) => drawFurniture(g, { w: W, h: H }, st.cam, DPR, 1 / MI, { title: st.world.name, note: `${MILES_PER_HEX} miles to the hex`, narrow: W < 560 });
// What the reader has asked a floor plan to show (the layers of a building).
const planShows = () => ({ squares: st.layers.squares, things: st.layers.things, names: st.layers.names });
let pending = false;
function requestDraw() { if (!pending) { pending = true; requestAnimationFrame(draw); } }
function draw() {
  pending = false;
  if (!st.world) return;
  placesInView.clear(); landInView.clear(); // (filled again by whatever this drawing shows)
  clampCam(); // (a town is never shown beyond what is drawn of it)
  // (For whoever checks the page: how close the map is, in pixels to the mile; and in a
  // town, how far the corner of the view is from the town's middle, as a share of how far
  // the town is drawn.)
  if (st.view === 'world') { canvas.dataset.zoom = (st.cam.s / MI).toFixed(1); delete canvas.dataset.edge; }
  else if (st.view === 'city' && st.city) { canvas.dataset.edge = (Math.hypot(Math.abs(st.cam.x) + W / 2 / st.cam.s, Math.abs(st.cam.y) + H / 2 / st.cam.s) / st.city.B).toFixed(3); delete canvas.dataset.zoom; }
  else { delete canvas.dataset.zoom; delete canvas.dataset.edge; }
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.scale(st.cam.s, st.cam.s);
  ctx.translate(-st.cam.x, -st.cam.y);
  if (st.view === 'world' && (st.terrain._lost || st.fog._lost)) checkWorldImages();
  if (cardAt) placeCard();
  try {
  if (st.view === 'world') paintWorld(ctx);
  if (st.view === 'world') drawOverlays(ctx, st.world, st.cam, overlayOpts());
  else if (st.view === 'city') {
    // A town's own page is the map of the country drawn closer: the same ink, every house
    // and tree where it stands (unless the view from the air has been asked for).
    if (st.layers.air) drawCityAir();
    else drawCity(ctx, st.city, st.cam, { w: W, h: H }, { selBuilding: st.selBuilding, fitS: st.fitS, backdrop: cityBackdrop, avoid: overMap() });
  } else {
    // (A floor plan in ink: the same drawing with the pen turned to ink.)
    if (theme.ink) inkPen(ctx, true);
    try { drawBuilding(ctx, st.building, st.detail, st.floor, st.cam, { selRoom: st.selRoom, ...planShows() }); } finally { if (theme.ink) inkPen(ctx, false); }
  }
  } catch (err) { console.error('draw failed', err); }
  ctx.restore();
  if (st.view === 'city' && st.layers.air) vignetteAir(ctx, W, H); // (the darkened corners of a view from the air)
  // The map's furniture: its rose, its scale and its title on the map of the world; and
  // round every map the two rules of its neatline.
  if (st.view === 'world') frameWorld(ctx);
  if (st.view === 'city' && st.layers.air) { theme.aerial = true; try { drawNeatline(ctx, { w: W, h: H }, DPR); } finally { theme.aerial = false; } } else drawNeatline(ctx, { w: W, h: H }, DPR);
  updateHint();
  lookAhead(); // (the country the reader is coming to is laid out while the map lies still)
  // Crossing into or out of the close-up range changes what the panel says about a hex.
  const d = deep();
  if (d !== st._deep) { st._deep = d; if (st.selHex >= 0 && !st.route) renderPanel(); else renderCrumbs(); }
}
// ---- A town from the air is a picture, taken once and kept ------------------------------
// Drawing it takes far longer than a frame (every roof and its shadow, every coat of the
// ground's paint), so it is drawn once, a little wider than the page, and kept. While the
// map is dragged or zoomed the kept picture is moved and stretched; when the map comes to
// rest a fresh one is taken, as a photograph sharpens when the lens stops turning. Only
// the ring round the building the reader has picked is drawn afresh every time.
const shot = { canvas: null, cam: null, key: '', w: 0, h: 0, last: null, timer: 0, places: null, hexes: null };
const SHOT_MARGIN = 0.3; // how much wider than the page, each side
// (Everything but where the map is looked at from that changes what the picture shows.)
const shotKey = () => [st.cityId, W, H, DPR, JSON.stringify(st.layers), st.placesGen | 0].join('|');
function takeShot(key) {
  const w = W + 2 * Math.round(W * SHOT_MARGIN), h = H + 2 * Math.round(H * SHOT_MARGIN), cw = Math.round(w * DPR), ch = Math.round(h * DPR);
  if (!shot.canvas) shot.canvas = document.createElement('canvas');
  if (shot.canvas.width !== cw || shot.canvas.height !== ch) { shot.canvas.width = cw; shot.canvas.height = ch; }
  const g = shot.canvas.getContext('2d'), cam = st.cam, was = theme.ink;
  g.setTransform(DPR, 0, 0, DPR, 0, 0);
  g.clearRect(0, 0, w, h);
  g.save();
  g.translate(w / 2, h / 2); g.scale(cam.s, cam.s); g.translate(-cam.x, -cam.y);
  // (The map's own style is put aside while the town is drawn.)
  theme.ink = false; theme.aerial = true;
  try { drawCity(g, st.city, cam, { w, h }, { selBuilding: null, fitS: st.fitS, backdrop: (c) => cityBackdrop(c, w, h), page: { w: W, h: H }, avoid: overMap() }); } finally { theme.ink = was; theme.aerial = false; g.restore(); }
  grainAir(g, w, h);
  Object.assign(shot, { cam: { x: cam.x, y: cam.y, s: cam.s }, w, h, key, places: new Set(placesInView), hexes: new Set(landInView) });
}
function drawCityAir() {
  const cam = st.cam, key = shotKey();
  const moved = !shot.last || shot.last.x !== cam.x || shot.last.y !== cam.y || shot.last.s !== cam.s;
  shot.last = { x: cam.x, y: cam.y, s: cam.s };
  // Where the kept picture lies on the page now: how much bigger, its middle, and how
  // much of the page it covers.
  let k = 1, cx = 0, cy = 0, cover = 0, exact = false;
  const place = () => {
    k = cam.s / shot.cam.s; exact = Math.abs(k - 1) < 1e-6;
    cx = W / 2 + (shot.cam.x - cam.x) * cam.s; cy = H / 2 + (shot.cam.y - cam.y) * cam.s;
    const hw = (shot.w * k) / 2, hh = (shot.h * k) / 2;
    cover = (Math.max(0, Math.min(W, cx + hw) - Math.max(0, cx - hw)) * Math.max(0, Math.min(H, cy + hh) - Math.max(0, cy - hh))) / (W * H);
  };
  const kept = !!shot.canvas && shot.key === key && shot.canvas.width > 0;
  if (kept) place();
  const good = kept && exact && cover > 0.999;
  // A fresh picture: when there is none, or what it would show has changed; when the map
  // has come to rest and the kept one is not exactly this; or when the kept one has been
  // stretched or left behind too far to pass for it.
  if (!kept || (!moved && !good) || cover < 0.55 || k > 2.6) { clearTimeout(shot.timer); takeShot(key); place(); }
  else {
    for (const id of shot.places) placesInView.add(id);
    for (const id of shot.hexes) landInView.add(id);
    if (!good) { clearTimeout(shot.timer); shot.timer = setTimeout(requestDraw, 150); } // (still moving: sharpen it once it stops)
  }
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (cover < 0.999) { ctx.fillStyle = blankAir(); ctx.fillRect(0, 0, canvas.width, canvas.height); }
  ctx.imageSmoothingEnabled = true;
  if (exact) ctx.drawImage(shot.canvas, Math.round(cx * DPR - shot.canvas.width / 2), Math.round(cy * DPR - shot.canvas.height / 2)); // (pixel for pixel: nothing is blurred)
  else ctx.drawImage(shot.canvas, (cx - (shot.w * k) / 2) * DPR, (cy - (shot.h * k) / 2) * DPR, shot.w * k * DPR, shot.h * k * DPR);
  ctx.restore();
  if (st.selBuilding) drawPicked(ctx, st.selBuilding, 1 / cam.s);
}
// (A phone may drop a kept picture while the page is in the background; lettering drawn
// before its typeface arrived is drawn again when it has.)
const dropShot = () => { shot.key = ''; if (st.view === 'city') requestDraw(); };
document.addEventListener('visibilitychange', () => { if (!document.hidden) dropShot(); });
if (document.fonts && document.fonts.ready) document.fonts.ready.then(dropShot);

// A word of advice at the foot of the map. It is there when a kind of map is first shown,
// and goes (slowly) the first time that map is moved or zoomed: after that the reader
// knows, and the map is left clear. What has to be said at once (flash) is still said.
function updateHint() {
  if (hint.classList.contains('flash')) return;
  const z = st.cam.s / st.fitS;
  let text;
  if (st.view === 'world') text = st.routeMode ? (st.routeStart < 0 ? 'Tap where the journey starts · Esc to give it up' : 'Now tap where you are going') : deep() ? 'Tap a town, village or farm, then Enter to go in' : z < 2.5 ? 'Zoom in for the hex grid · tap a town to visit' : 'Tap a hex · keep zooming for its villages and farms';
  else if (st.view === 'city') text = z < 1.6 ? 'Zoom in to see shops and inns · tap any building' : 'Tap a building for details';
  else text = 'Tap a room · the floors are beside the plan';
  if (hint.textContent !== text) hint.textContent = text;
  hint.classList.toggle('gone', !!st.hinted[st.view] && !st.routeMode);
}
// (The map has been moved: its advice has been taken.)
function mapMoved() { if (!st.hinted[st.view]) { st.hinted[st.view] = true; hint.classList.add('gone'); } }

function resize() {
  const r = canvas.getBoundingClientRect();
  DPR = window.devicePixelRatio || 1;
  const first = !W;
  const oldFit = st.fitS;
  W = r.width; H = r.height;
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
  if (st.world) {
    // (A plan that was fitted to its page is fitted again: where it lies depends on the page's width.)
    const f = st.fitCam, fitted = st.view === 'building' && f && f.x === st.cam.x && f.y === st.cam.y && f.s === st.cam.s;
    if (first || !oldFit || fitted) fit();
    else { const z = st.cam.s / oldFit; const c = { x: st.cam.x, y: st.cam.y }; fit(); st.cam = { ...c, s: st.fitS * z }; }
  }
  requestDraw();
}
new ResizeObserver(resize).observe(canvas);

// ---------- navigation ----------
function writeHash(push) {
  const p = new URLSearchParams({ seed: st.seed });
  if (st.home >= 0) p.set('home', st.home);
  if (st.company.length) p.set('co', st.company.map((m) => `${m.name}~${m.bg}`).join('|'));
  if (st.view === 'world' && st.selHex >= 0) p.set('hex', st.selHex);
  if (st.view === 'city' || st.view === 'building') {
    if (typeof st.cityId === 'string') { const [h, k] = st.cityId.slice(1).split(':'); p.set('land', h); p.set('place', k); } else p.set('town', st.cityId);
  }
  if (st.view === 'building') p.set('b', st.building.id);
  const url = `#${p}`;
  if (location.hash === url) return;
  try { push ? history.pushState(null, '', url) : history.replaceState(null, '', url); } catch (e) { /* sandboxed preview */ }
}

// World generation runs in a background worker, with a progress bar; if workers are not
// available it runs here instead.
const loading = document.getElementById('loading');
const loadBar = document.getElementById('loadBar');
const loadLabel = document.getElementById('loadLabel');
let activeWorker = null;
function showProgress(p, label) {
  loading.hidden = false;
  loadBar.style.width = `${(p * 100).toFixed(1)}%`;
  loadLabel.textContent = `${label}… ${Math.round(p * 100)}%`;
}
// The start screen: a bare address builds nothing. It asks for a seed, offers a random
// world, and lists the worlds lately opened in this browser.
const start = document.getElementById('start'), startSeed = document.getElementById('startSeed');
// (While it is shown the page is its cover and nothing else: no top bar, no tools, no book
// beside the map. They come with the first world.)
function setCover(on) {
  if (on) setMapped(false);
  if (document.body.classList.contains('cover') === on) return;
  document.body.classList.toggle('cover', on);
  closeAll();
  resize();
}
// (Whether a map is on the page: the tools, the advice and the book are there only with one.)
function setMapped(on) { document.body.classList.toggle('mapped', on); }
// The map's box is measured again whenever the page round it may have changed. (Once,
// when all the changes of a step have been made: measured between two of them, the map
// was drawn for a box it no longer had, and nothing came to say so, since the box it
// ended in was the one it began in.)
function fitBox() { const r = canvas.getBoundingClientRect(); if (Math.abs(r.width - W) > 0.5 || Math.abs(r.height - H) > 0.5) resize(); }
// The worlds kept here, on the start screen: each opens at a tap, and beside each is a
// small cross that forgets it (asked twice, so a slip of the thumb forgets nothing).
function listKept() {
  const kept = keptWorlds();
  document.getElementById('startKept').innerHTML = kept.length
    ? `<h3>Or go back to a world you have opened here</h3>${kept.map((w) => `<div class="row"><button type="button" data-seed="${esc(w.seed)}">${w.name ? `<span>${esc(w.name)}</span> <small>seed: ${esc(seedWords(w.seed))}</small>` : `<span>Seed: ${esc(seedWords(w.seed))}</span>`}</button><button type="button" class="forget" data-forget="${esc(w.seed)}" title="Forget this world" aria-label="Forget ${esc(w.name || w.seed)}">\u00d7</button></div>`).join('')}${kept.length > 1 ? '<button type="button" class="forget all" data-forget="">Forget all of them</button>' : ''}<p class="note">Forgetting a world only clears it from this list and from this device. Its seed builds it again.</p>`
    : '';
}
function showStart() {
  loading.hidden = true;
  listKept();
  start.hidden = false;
  setCover(true);
}
const openSeed = (seed) => { st.savedCams = {}; loadWorld(seed).then((ok) => ok && goWorld(true)); };
// (How many realms a world is to have may be asked for with its seed: gen/seed.js.)
const startRealms = document.getElementById('startRealms'), menuRealms = document.getElementById('menuRealms');
for (const el of [startRealms, menuRealms]) el.innerHTML = `<option value="">as many as chance gives</option>${Array.from({ length: REALMS_MOST - REALMS_LEAST + 1 }, (_, k) => `<option value="${k + REALMS_LEAST}">${k + REALMS_LEAST}</option>`).join('')}`;
document.getElementById('startForm').onsubmit = (e) => { e.preventDefault(); openSeed(joinSeed(startSeed.value.trim() || randomSeed(), startRealms.value)); };
document.getElementById('startRandom').onclick = () => openSeed(joinSeed(randomSeed(), startRealms.value));
document.getElementById('startKept').onclick = (e) => {
  const f = e.target.closest('button[data-forget]');
  if (f) {
    // (The first tap asks; the second, on the same button, forgets.)
    if (!f.classList.contains('armed')) { for (const o of document.querySelectorAll('#startKept .armed')) { o.classList.remove('armed'); o.textContent = o.dataset.was; } f.dataset.was = f.textContent; f.classList.add('armed'); f.textContent = f.dataset.forget ? 'Forget?' : 'Forget them all?'; return; }
    forgetWorld(f.dataset.forget || null).then(listKept);
    return;
  }
  const b = e.target.closest('button[data-seed]');
  if (b) openSeed(b.dataset.seed);
};
// The sojourner's panel (ui/sojourner.js) is fetched when it is first asked for. An
// address of "#sojourner" opens it, and "#sojourner=dune,x" walks those worlds at once.
const sojournerBox = document.getElementById('sojourner');
function closeSojournerPanel() { sojournerBox.hidden = true; document.body.classList.remove('sojourning'); }
function openSojournerPanel(seeds) {
  start.hidden = true; loading.hidden = true;
  setCover(false); setMapped(false);
  document.body.classList.add('sojourning'); // (the panel has the whole page below the header)
  fitBox();
  import('./sojourner.js').then((m) => m.openSojourner(sojournerBox, () => { closeSojournerPanel(); try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* sandboxed preview */ } showStart(); }, seeds));
}
document.getElementById('startSojourner').onclick = () => { try { history.pushState(null, '', '#sojourner'); } catch (e) { /* sandboxed preview */ } openSojournerPanel(); };
function buildWorld(seed) {
  if (activeWorker) { activeWorker.terminate(); activeWorker = null; }
  showProgress(0, 'Starting');
  return new Promise((resolve) => {
    let worker;
    try { worker = new Worker(new URL('../gen/worker.js', import.meta.url), { type: 'module' }); } catch (e) { worker = null; }
    if (!worker) {
      setTimeout(() => resolve(generateWorld(seed, showProgress)), 30);
      return;
    }
    activeWorker = worker;
    worker.onmessage = (e) => {
      if (e.data.type === 'progress') showProgress(e.data.p, e.data.label);
      else { worker.terminate(); activeWorker = null; resolve(e.data.world); }
    };
    worker.onerror = () => { worker.terminate(); activeWorker = null; resolve(generateWorld(seed, showProgress)); };
    worker.postMessage({ seed });
  });
}

// A world is built once and kept in the browser; after that it opens from there.
async function loadWorld(seed) {
  st.seed = seed;
  seedInput.value = splitSeed(seed).base; menuRealms.value = splitSeed(seed).realms || '';
  start.hidden = true;
  setCover(false);
  // Put the new seed in the address at once, so a reload or a shared link while the
  // world is still being made opens the new world, not the old one.
  if (new URLSearchParams(location.hash.slice(1)).get('seed') !== seed) {
    try { history.pushState(null, '', `#seed=${encodeURIComponent(seed)}`); } catch (e) { /* sandboxed preview */ }
  }
  showProgress(0, 'Opening the saved world');
  let world = await loadSavedWorld(seed);
  if (st.seed !== seed) return false;
  if (!world) {
    world = await buildWorld(seed);
    if (st.seed !== seed) return false; // a newer request replaced this one
    showProgress(1, 'Saving the world in this browser');
    saveWorld(seed, world); // in the background
  }
  rememberSeed(seed, world.name);
  showProgress(1, 'Drawing the map');
  await new Promise((r) => setTimeout(r, 20));
  registerPeoples(world); // (a world's peoples are its own: gen/culture.js)
  registerPlaces(world); // (and so are the towns its people are called after: gen/names.js)
  st.world = world;
  makeWorldImages();
  // (The map's close-up tiles are kept apart from st.detail, which is the inside of the
  // building being looked at: sharing one name for both broke zooming out of a building.)
  if (st.tiles) st.tiles.dispose();
  st.tiles = makeDetail(st.world, requestDraw);
  st.cityCache.clear();
  st.landCache.clear();
  // (The country close up and the towns are made on a thread of their own: ui/places.js.)
  if (st.places) st.places.stop();
  landAsked.clear(); cityAsked.clear(); st.cityWait = null;
  st.places = makePlaces(world);
  st.route = null; st.routeStart = -1; st.routeMode = false; st._trustFor = st._daysFor = null;
  st.notes = loadNotes(seed);
  st.selHex = -1;
  st.home = -1;
  st.company = [];
  st.mapSeen = false;
  loading.hidden = true;
  return true;
}

// The world's relief and fog images. A phone browser can throw away a canvas's pixels
// when it runs short of memory, which left the map blank after visiting a town; so each
// image remembers one solid pixel, and is drawn again if that pixel has gone.
function solidPixel(c) {
  try {
    const g = c.getContext('2d');
    for (const [x, y] of [[c.width >> 1, c.height >> 1], [1, 1], [c.width - 2, 1], [1, c.height - 2], [c.width - 2, c.height - 2]]) {
      if (g.getImageData(x, y, 1, 1).data[3] > 200) return [x, y];
    }
  } catch (e) { /* ignore */ }
  return null;
}
function imageLost(c) {
  if (!c || !c.width || c._lost) return true;
  if (!c._px) return false;
  try { return c.getContext('2d').getImageData(c._px[0], c._px[1], 1, 1).data[3] < 200; } catch (e) { return true; }
}
function watch(c) {
  c._px = solidPixel(c);
  c.addEventListener?.('contextlost', () => { c._lost = true; requestDraw(); });
  return c;
}
// Ink or colour: every picture kept of the land is in one style, so all are made again.
function setInk(on) {
  theme.ink = on;
  document.body.classList.toggle('ink', on);
  if (!st.world) return;
  for (const c of [st.terrain, st.fog]) if (c) c.width = c.height = 0;
  makeWorldImages();
  for (const e of st.landCache.values()) for (const key of ['img', 'air']) if (e[key]) { e[key].width = e[key].height = 0; e[key] = null; }
  for (const c of st.cityCache.values()) if (c._relief) { c._relief.width = c._relief.height = 0; c._relief = null; }
  if (st.view === 'world' && st.selHex < 0 && !st.route) renderPanel(); // (the world's panel says how the map is drawn)
  requestDraw();
}
function makeWorldImages() {
  st.terrain = watch(prerenderWorld(st.world));
  st.fog = watch(prerenderFog(st.world));
}
function checkWorldImages() {
  if (!st.world) return;
  if (imageLost(st.terrain)) st.terrain = watch(prerenderWorld(st.world));
  if (imageLost(st.fog)) st.fog = watch(prerenderFog(st.world));
}
// A phone may also drop canvas pixels while the app is in the background.
document.addEventListener('visibilitychange', () => { if (!document.hidden && st.view === 'world') { checkWorldImages(); requestDraw(); } });

// The country close up is laid out a district at a time (places/districts.js: districts
// come from the land, not from the hexes). A district's detail is built the first time it
// is looked at, then kept for a while. Its picture is only made when a town needs the land
// around it as a backdrop.
const DG = () => districtsOf(st.world);
// The district a place stands in (one of the map's, or a village of the close-up).
const districtOf = (s) => (s.synthetic ? s.district : DG().of(s));
// Where a thing of the close-up stands on the map.
const itemAt = (it) => { const D = DG().list[it.d]; return { x: D.x + it.x / MI, y: D.y + it.y / MI }; };
// (Asked of the other thread, when there is one: the map goes on moving while a district
// is laid out, and the district shows when it comes. What must be had at once, a tap on
// a place not yet laid out, is still made here.)
const offThread = () => (st.places && !st.places.dead ? st.places : null);
const landAsked = new Map(), cityAsked = new Map();
function askLand(d) {
  if (st.landCache.has(d)) return Promise.resolve();
  if (landAsked.has(d)) return landAsked.get(d);
  const world = st.world, P = offThread();
  const p = P.land(d).then((hm) => {
    if (st.world === world && !st.landCache.has(d)) { st.landCache.set(d, { hm: dressMap(world, hm), img: null }); trimHexes(); }
  }, () => {}).then(() => { if (landAsked.get(d) === p) landAsked.delete(d); });
  landAsked.set(d, p);
  return p;
}
function landData(d) {
  let e = st.landCache.get(d);
  if (!e) e = { hm: districtMap(st.world, d), img: null };
  st.landCache.delete(d); st.landCache.set(d, e);
  trimHexes();
  return e;
}
// What the close-up shows inside one hex: read off the districts that lie under it (a hex
// is laid over the country and may take in parts of several). With 'build', districts not
// yet looked at are built; without, only those already built are read (null if none).
function hexCountry(i, build) {
  const h = st.world.hexes[i], G = DG(), ds = new Set();
  for (let k = -1; k < 18; k++) {
    const r = k < 0 ? 0 : k < 6 ? HEX * 0.5 : HEX * 0.93, a = (k * Math.PI) / (k < 6 ? 3 : 6);
    const d = G.at(h.x + Math.cos(a) * r, h.y + Math.sin(a) * r);
    if (d >= 0) ds.add(d);
  }
  // (With the other thread at work the districts not yet laid out are asked of it, and the
  // page is written again when they come: the hex's page never holds the map still.)
  if (build && offThread()) {
    const lack = [...ds].filter((d) => !st.landCache.has(d));
    if (lack.length) { const world = st.world; Promise.all(lack.map(askLand)).then(() => { if (st.world === world && st.selHex === i && st.view === 'world') renderPanel(); }); }
    build = false;
  }
  const built = [...ds].filter((d) => build || st.landCache.has(d));
  if (!built.length) return null;
  const items = [], home = G.at(h.x, h.y);
  let spots = 0, farming = null, step = 0;
  for (const d of built) {
    const hm = landData(d).hm;
    step = hm.fertileStep;
    for (const it of hm.items) if (hexAt(hm.x + it.x / MI, hm.y + it.y / MI) === i) items.push(it);
    for (const [u, v] of hm.fertileSpots) if (hexAt(hm.x + u / MI, hm.y + v / MI) === i) spots++;
    if (d === home || !farming) farming = hm.farming || farming;
  }
  // (Its good ground can only be measured once all the country under it has been looked at.)
  return { items, fertileSqMi: built.length === ds.size ? spots * step * step : undefined, farming };
}
// Kept: every district the close-up map is showing now, and the ten others most lately used.
// (The same rule as for places, below: with a fixed number kept, a screen wide enough to
// show more hexes than that would have each new one push out another still on the page.)
const landInView = new Set();
function trimHexes() {
  let spare = 0;
  const kept = (i) => landInView.has(i) || landAhead.has(i);
  for (const i of st.landCache.keys()) if (!kept(i)) spare++;
  for (const [i, e] of st.landCache) {
    if (spare <= 10) break;
    if (kept(i)) continue;
    for (const key of ['img', 'air']) if (e[key]) e[key].width = e[key].height = 0;
    st.landCache.delete(i); spare--;
  }
}
// ---- Looking ahead ---------------------------------------------------------------------
// The country close up takes a moment to lay out, so it is laid out before it is asked
// for (data/marks.json, "ahead"). Once the map is brought near enough that the close-up
// is likely next, the districts round the middle of the view are made while the map lies
// still, nearest first; and in the close-up itself, those just beyond the edge of the
// view, so that moving the map finds them ready. Nothing is made while a finger is on the
// map or it is being moved: each drawing puts the work off again.
const landAhead = new Set();
let aheadTimer = 0, movedAt = 0; // (movedAt: when the reader last moved the map)
function lookAhead() {
  if (aheadTimer || st.view !== 'world' || !st.world) return;
  const A = TABLES.marks.ahead;
  if (st.cam.s / MI < HEX_DETAIL * A.from) { landAhead.clear(); return; }
  aheadTimer = setTimeout(pumpAhead, A.rest);
}
function pumpAhead() {
  aheadTimer = 0;
  if (st.view !== 'world' || !st.world) return;
  const A = TABLES.marks.ahead, cam = st.cam, still = performance.now() - movedAt;
  if (cam.s / MI < HEX_DETAIL * A.from) { landAhead.clear(); return; }
  // (Not while the map is being moved, and not before what is in view has been made.)
  if (ptrs.size || still < A.rest || hexQueue.length) { aheadTimer = setTimeout(pumpAhead, Math.max(80, A.rest - still)); return; }
  // (The view as it will be when the close-up first shows; or, in it already, a little wider than it is.)
  const L = DG().list, s = Math.min(cam.s, HEX_DETAIL * MI), k = deep() ? A.beyond : 1, rx = (W / 2 / s) * k, ry = (H / 2 / s) * k;
  const want = L.filter((D) => knownOf(D) >= 0.08 && Math.abs(D.x - cam.x) <= rx + D.R / MI && Math.abs(D.y - cam.y) <= ry + D.R / MI)
    .sort((a, b) => Math.hypot(a.x - cam.x, a.y - cam.y) - Math.hypot(b.x - cam.x, b.y - cam.y)).slice(0, A.most);
  landAhead.clear();
  for (const D of want) landAhead.add(D.i);
  const next = want.find((D) => !st.landCache.has(D.i));
  canvas.dataset.ahead = String(want.filter((D) => st.landCache.has(D.i)).length); // (for whoever checks the page: how many are ready)
  if (next && offThread()) { aheadTimer = -1; askLand(next.i).then(() => { aheadTimer = 0; if (st.world) { aheadTimer = setTimeout(pumpAhead, 0); } }); return; }
  if (next) landData(next.i);
  canvas.dataset.ahead = String(want.filter((D) => st.landCache.has(D.i)).length);
  if (next) aheadTimer = setTimeout(pumpAhead, 40); // (room for a drawing between one district and the next)
}
// The continent map's close-up layer: each district in view adds its villages, farms,
// tracks and fields, made one district at a time between frames so zooming never stalls.
const hexQueue = [];
let hexPumping = false;
function pumpHexes() {
  const d = hexQueue.shift();
  if (d != null && st.world && !st.landCache.has(d)) {
    if (offThread()) { askLand(d).then(() => { requestDraw(); pumpHexes(); }); return; }
    landData(d); requestDraw();
  }
  if (hexQueue.length) setTimeout(pumpHexes, 0); else hexPumping = false;
}
const hexLayer = {
  ruins: new Set(), list: [],
  draw(ctx, phase) {
    const cam = st.cam, w = st.world;
    if (phase === 'fields') {
      this.ruins.clear(); this.list = [];
      const rx = W / 2 / cam.s, ry = H / 2 / cam.s, L = DG().list;
      for (const D of L) {
        const reach = D.R / MI;
        if (knownOf(D) < 0.08 || Math.abs(D.x - cam.x) > rx + reach || Math.abs(D.y - cam.y) > ry + reach) continue;
        landInView.add(D.i);
        const e = st.landCache.get(D.i);
        if (e) { this.list.push([D, e.hm]); for (const it of e.hm.items) if (it.kind === 'ruin') this.ruins.add(it.ruin); }
        else if (!hexQueue.includes(D.i)) hexQueue.push(D.i);
      }
      // Nearest first.
      hexQueue.sort((a, b) => Math.hypot(L[a].x - cam.x, L[a].y - cam.y) - Math.hypot(L[b].x - cam.x, L[b].y - cam.y));
      if (hexQueue.length > 40) hexQueue.length = 40;
      if (hexQueue.length && !hexPumping) { hexPumping = true; setTimeout(pumpHexes, 0); }
    }
    // Fade in over the first stretch of zoom.
    ctx.save();
    ctx.globalAlpha = Math.min(1, (cam.s / MI - HEX_DETAIL) / (HEX_DETAIL * 0.4));
    for (const [D, hm] of this.list) {
      ctx.save(); ctx.translate(D.x, D.y); ctx.scale(1 / MI, 1 / MI);
      const c = { x: (cam.x - D.x) * MI, y: (cam.y - D.y) * MI, s: cam.s / MI };
      drawCountry(ctx, w, hm, null, c, { phase, players: st.player, view: { w: W, h: H }, sel: st.hexSel && st.hexSel.d === D.i ? st.hexSel : null });
      ctx.restore();
    }
    ctx.restore();
  },
};
// Places of the close-up get their names only when someone looks at them.
function nameHexPlace(it) { return (it.name = placeNameInHex(st.world, it.d, it)); }
// A village, hamlet, estate or farm of a district, as a settlement a town map can be built for.
const hexPlace = (d, idx) => makeHexPlace(st.world, landData(d).hm, d, idx, (j) => landData(j).hm);
// Town maps take their rivers, shore, fields, slopes and roads from their district (townsite.js).
// A town made on the other thread is a copy: it is joined to the page's own world again,
// its settlement the world's own (with what its site added), its mark the district's own.
function adoptCity(id, c) {
  if (typeof id === 'string') {
    const [d, k] = id.slice(1).split(':').map(Number), e = st.landCache.get(d);
    if (e && e.hm.items[k]) c.settlement.hexItem = e.hm.items[k];
  } else {
    const s = st.world.settlements[id];
    Object.assign(s, c.settlement); c.settlement = s;
  }
  return c;
}
function askCity(id) {
  if (st.cityCache.has(id)) return Promise.resolve();
  if (cityAsked.has(id)) return cityAsked.get(id);
  const world = st.world;
  const p = offThread().city(id).then((c) => {
    if (st.world === world && !st.cityCache.has(id)) { st.cityCache.set(id, adoptCity(id, c)); trimPlaces(); }
  }, () => {}).then(() => { if (cityAsked.get(id) === p) cityAsked.delete(id); });
  cityAsked.set(id, p);
  return p;
}
function getCity(id) {
  if (!st.cityCache.has(id)) {
    if (typeof id === 'string') {
      const [h, k] = id.slice(1).split(':').map(Number);
      st.cityCache.set(id, generateCity(hexPlace(h, k)));
    } else {
      const s = st.world.settlements[id];
      st.cityCache.set(id, generateCity(siteTown(s, landData(districtOf(s)).hm, st.world, (j) => landData(j).hm)));
    }
  }
  const c = st.cityCache.get(id);
  st.cityCache.delete(id); st.cityCache.set(id, c);
  trimPlaces();
  return c;
}
// Kept: every place the map is showing now, the town being walked, and the five others
// most lately used. (Country seen close up can show a dozen villages at once. When only
// five places were kept whatever was in view, each new one pushed out another that was
// still on the page, and the map went on building them, over and over, for as long as
// it was open there.)
const placesInView = new Set();
function trimPlaces() {
  let spare = 0;
  for (const [id, c] of st.cityCache) if (!placesInView.has(id) && c !== st.city) spare++;
  for (const [id, c] of st.cityCache) {
    if (spare <= 5) break;
    if (placesInView.has(id) || c === st.city) continue;
    if (c._relief) c._relief.width = c._relief.height = 0;
    st.cityCache.delete(id); spare--;
  }
}
// Towns and villages drawn on the close-up map are built when first seen, one at a time.
const M_PER_MI = 1609.34;
const placeQueue = [];
let pumping = false;
function placeFor(hexId) {
  return (it) => {
    const id = it.kind === 'main' ? it.sid : `d${hexId}:${it.idx}`;
    placesInView.add(id);
    if (st.cityCache.has(id)) return st.cityCache.get(id);
    if (!placeQueue.includes(id)) placeQueue.push(id);
    if (!pumping) { pumping = true; setTimeout(pumpPlaces, 0); }
    return null;
  };
}
function pumpPlaces() {
  let id = placeQueue.shift();
  while (id != null && !placesInView.has(id)) id = placeQueue.shift(); // (gone from view: not worth building)
  if (id != null && st.world && !st.cityCache.has(id) && offThread()) { askCity(id).then(() => { requestDraw(); pumpPlaces(); }); return; }
  if (id != null && st.world) { getCity(id); requestDraw(); }
  if (placeQueue.length) setTimeout(pumpPlaces, 0); else { pumping = false; st.placesGen = (st.placesGen | 0) + 1; } // (all built: a town's kept picture is taken again with them in it)
}
// The land around a town is its district's map, drawn in the town's metres.
function cityBackdrop(ctx, vw = W, vh = H) {
  // (The district's picture is kept once for each way it is drawn: as the map draws it, and
  // painted, for the view from the air.)
  const s = st.city.settlement, d = districtOf(s), e = landData(d), hm = e.hm, key = theme.aerial ? 'air' : 'img';
  if (!e[key] || imageLost(e[key])) e[key] = watch(prerenderCountry(hm));
  const img = e[key];
  const it = s.synthetic ? s.hexItem : placeItem(hm, s);
  if (!it) return;
  ctx.save(); ctx.scale(M_PER_MI, M_PER_MI); ctx.translate(-it.x, -it.y);
  const cam = { x: it.x + st.cam.x / M_PER_MI, y: it.y + st.cam.y / M_PER_MI, s: st.cam.s * M_PER_MI };
  drawCountry(ctx, st.world, hm, img, cam, { backdrop: true, players: st.player, skip: it, view: { w: vw, h: vh }, place: placeFor(d) });
  ctx.restore();
}

// A hex is just the continent map, zoomed until the hex fills the screen.
function goHex(i, push = true) {
  st.cityWait = null; waitNote(false);
  checkWorldImages();
  placeQueue.length = 0;
  st.navAt = performance.now(); closeAll();
  st.view = 'world'; st.city = null; st.building = null; st.selBuilding = null;
  setLayout();
  fit();
  st.mapSeen = true;
  const h = st.world.hexes[i];
  st.cam = { x: h.x, y: h.y, s: Math.min(W, H) / (2 * (HEX_R + 0.6)) * MI };
  st.selHex = i; st.hexSel = null;
  writeHash(push); renderPanel(); requestDraw();
}

// A town and a building are each a page of a book: the map to the left, a block of its
// particulars to the right, and everything else about it in two columns underneath (the
// same for both, so that going from a town to one of its buildings changes what the page
// says and not where anything is). The map of the world keeps the whole screen.
const statsEl = document.getElementById('stats'), bigMapBtn = document.getElementById('bigMap');
function setLayout() {
  const sheet = st.view !== 'world';
  setMapped(true);
  document.body.classList.toggle('world', !sheet);
  syncTools();
  if (document.body.classList.contains('sheet') !== sheet) {
    document.body.classList.toggle('sheet', sheet);
    if (sheet) document.body.classList.remove('drawer');
    statsEl.hidden = !sheet; bigMapBtn.hidden = !sheet;
    if (!sheet) { statsEl.textContent = ''; setBigMap(false); }
  }
  fitBox(); // (the map's box may have changed: it is measured before anything is fitted to it)
}
// The map can be given the whole page for a while, and the page brought back.
function setBigMap(big) {
  document.body.classList.toggle('mapbig', big);
  bigMapBtn.innerHTML = icon(big ? 'book' : 'map');
  bigMapBtn.classList.toggle('on', big);
  bigMapBtn.title = big ? 'Back to the page' : 'Give the map the whole page';
}

// ---- The gazetteer: the book beside the map of the world ---------------------------------
// The map of the world has the whole page. Its book (the realms, the peoples, and whatever
// has been picked on the map) is a drawer at the map's edge: to the right on a wide page,
// rising from the foot of a narrow one. Until the reader opens or shuts it for themselves
// it opens when something is picked, on a page wide enough to spare the room; on a narrow
// page what is picked has its card on the map instead, with the way into the book.
const narrow = () => window.innerWidth <= 760;
function drawerWanted() {
  if (st.view !== 'world' || !st.world) return false;
  // (A route that has just been found is told in the book, on any page: that is what it
  // was asked for.)
  if (st.route && st.routeTold) return true;
  if (st.drawer !== 'auto') return st.drawer === 'open';
  return !narrow() && (st.selHex >= 0 || !!st.route);
}
function syncDrawer() {
  const open = drawerWanted();
  if (document.body.classList.contains('drawer') === open) return;
  // (The map keeps its scale and its top left corner: nothing jumps under the reader's hand.)
  const s = st.cam.s, left = st.cam.x - W / 2 / s, top = st.cam.y - H / 2 / s, had = W > 0;
  document.body.classList.toggle('drawer', open);
  resize();
  if (had && st.world) { st.cam.x = left + W / 2 / st.cam.s; st.cam.y = top + H / 2 / st.cam.s; }
}
function setDrawer(want) { st.drawer = want; renderPanel(); requestDraw(); }
document.getElementById('gazTab').addEventListener('click', () => setDrawer('open'));
bigMapBtn.addEventListener('click', () => { setBigMap(!document.body.classList.contains('mapbig')); resize(); if (!document.body.classList.contains('mapbig')) renderPanel(); });
function goWorld(push = true) {
  st.cityWait = null; waitNote(false);
  checkWorldImages();
  st.navAt = performance.now(); closeAll();
  st.view = 'world'; st.city = null; st.building = null; st.selBuilding = null;
  setLayout();
  fit();
  st.mapSeen = true;
  if (st.savedCams.world) st.cam = { ...st.savedCams.world }; else openClose();
  writeHash(push); renderPanel(); requestDraw();
}
// Entering a town. One not yet made is made on the other thread while the map waits with
// a word of what is being done; 'then' is what follows once the reader is in it.
function goCity(id, push = true, write = true, then = null) {
  if (!st.cityCache.has(id) && offThread()) {
    st.cityWait = id;
    waitNote(true);
    // (Its district's map with it: the country round the town is drawn from that.)
    const d = typeof id === 'string' ? +id.slice(1).split(':')[0] : districtOf(st.world.settlements[id]);
    Promise.all([askCity(id), d >= 0 ? askLand(d) : null]).then(() => {
      if (st.cityWait !== id) return; // (the reader has gone elsewhere meanwhile)
      st.cityWait = null; waitNote(false);
      enterCity(id, push, write);
      if (then) then();
    });
    return;
  }
  st.cityWait = null; waitNote(false);
  enterCity(id, push, write);
  if (then) then();
}
function waitNote(on) {
  let el = document.getElementById('waitNote');
  if (!el && on) { el = document.createElement('div'); el.id = 'waitNote'; el.setAttribute('role', 'status'); el.innerHTML = '<span class="spin"></span> Laying out the streets…'; document.body.appendChild(el); }
  if (el) el.hidden = !on;
  canvas.dataset.wait = on ? '1' : '';
}
function enterCity(id, push = true, write = true) {
  // (Where the map was being looked at from, to come back to: but only if it has been
  // looked at. A link straight to a town opens it before the map has been shown at all.)
  if (st.view === 'world' && st.mapSeen) st.savedCams.world = { ...st.cam };
  if (st.tiles) st.tiles.trim(2e6);
  st.navAt = performance.now(); closeAll();
  st.view = 'city'; st.cityId = id; st.city = getCity(id); st.building = null; st.selBuilding = null; st.selRoom = null;
  st.selHex = st.city.settlement.hex;
  setLayout();
  fit();
  if (st.savedCams.cityId === id && st.savedCams.city) st.cam = { ...st.savedCams.city };
  if (write) writeHash(push);
  renderPanel(); requestDraw();
}
function goBuilding(bid, push = true) {
  if (st.view === 'city') { st.savedCams.city = { ...st.cam }; st.savedCams.cityId = st.cityId; }
  st.navAt = performance.now(); closeAll();
  st.view = 'building';
  st.building = st.city.buildings[bid];
  st.selBuilding = st.building;
  st.detail = generateBuilding(st.building, st.city, st.world);
  st.floor = 0; st.selRoom = null;
  setLayout();
  fit();
  writeHash(push); renderPanel(); requestDraw();
}

async function applyHash() {
  const p = new URLSearchParams(location.hash.slice(1));
  // An address with no seed in it opens nothing: the start screen asks which world is
  // wanted, so nobody waits for a world they did not ask for. (A link or a reload names
  // its seed, and opens that world as before.)
  const seed = p.get('seed');
  if (p.has('sojourner') && !seed) { openSojournerPanel((p.get('sojourner') || '').split(',').map((x) => x.trim()).filter(Boolean)); return; }
  closeSojournerPanel();
  if (!seed) { showStart(); return; }
  if (seed !== st.seed || !st.world) { if (!(await loadWorld(seed))) return; }
  start.hidden = true;
  setCover(false);
  let home = p.get('home');
  if (home === null) { try { home = localStorage.getItem(`home:${seed}`); } catch (e) { home = null; } }
  st.home = home !== null && st.world.settlements[+home] ? +home : -1;
  let co = p.get('co');
  if (co === null) { try { co = localStorage.getItem(`company:${seed}`); } catch (e) { co = null; } }
  st.company = readCompany(co);
  const town = p.get('town'), b = p.get('b'), hex = p.get('hex'), land = p.get('land'), place = p.get('place');
  if (land !== null && place !== null && DG().list[+land]) {
    // (The address is written once, by the last step: a link to a building must never
    // pass through its town's address on the way, or a reload at that moment loses it.)
    const id = `d${+land}:${+place}`;
    const inside = () => { if (b !== null && st.city.buildings[+b]) goBuilding(+b, false); else writeHash(false); };
    if (st.view !== 'city' || st.cityId !== id || b === null) goCity(id, false, false, inside); else inside();
  } else if (town !== null && st.world.settlements[+town]) {
    const inside = () => { if (b !== null && st.city.buildings[+b]) goBuilding(+b, false); else writeHash(false); };
    if (st.view !== 'city' || st.cityId !== +town || b === null) goCity(+town, false, false, inside); else inside();
  } else if (hex !== null && st.world.hexes[+hex]) goHex(+hex, false);
  else goWorld(false);
}
window.addEventListener('popstate', applyHash);

// ---------- crumbs ----------
function renderCrumbs() {
  const parts = [`<a data-nav="world">${esc(st.world.name)}</a>`];
  const hi = st.city ? st.city.settlement.hex : deep() ? st.selHex : -1;
  if (hi >= 0) { const h = st.world.hexes[hi]; parts.push(`<a data-nav="hex" data-hex="${hi}">Hex ${String(h.col).padStart(2, '0')}${String(h.row).padStart(2, '0')}</a>`); }
  if (st.view === 'city' || st.view === 'building') parts.push(`<a data-nav="city">${esc(st.city.settlement.name)}</a>`);
  if (st.view === 'building') parts.push(`<span>${esc(st.building.name)}</span>`);
  crumbs.innerHTML = parts.join('<span class="sep">›</span>');
}
crumbs.addEventListener('click', (e) => {
  const n = e.target.dataset.nav;
  if (n === 'world' && st.view !== 'world') goWorld();
  if (n === 'city' && st.view === 'building') goCity(st.cityId);
  if (n === 'hex') goHex(+e.target.dataset.hex);
});

// ---------- panel ----------
// A price as it is asked in the town now open: in coin, on the tally, in the goods that
// pass for money there, issued from the stores, or as a gift owed (rules/economy.js).
const civics = () => (st.city && st.city.settlement && st.city.settlement.style) || {};
const money = (cp) => priceText(cp, civics().pay, civics().money);
// How people pay here and where a stranger sleeps, for the town panel.
function civicsHtml(c) {
  const t = civicsText(c, st.world), P = t && t.purse;
  return t ? `<dt>How people pay</dt><dd><strong>${esc(t.pay.name)}.</strong> ${esc(t.pay.says)}</dd>
    ${P ? `<dt>${esc(TABLES.currencies.abroad.heading)}</dt><dd>${[P.metal, P.busy, ...P.rows, P.unknown].filter(Boolean).map((x) => esc(x)).join('<br>')}</dd>` : ''}
    <dt>Strangers</dt><dd>${esc(t.lodging.name)}. ${esc(t.lodging.says)}</dd>` : '';
}
const priceTable = (rows, showStock, trust = null) => `<table class="price">${rows.map((r) => {
  const refused = trust && !trust.arms && r.arms;
  const price = r.price * (trust ? trust.mult : 1);
  return `<tr><td>${esc(r.name)}${r.local ? '<span class="tag">local</span>' : ''}${r.imported ? '<span class="tag imp">imported</span>' : ''}</td>${showStock ? `<td class="q">${refused ? 'not to you' : r.stock ? `×${r.stock}` : 'sold out'}</td>` : ''}<td class="p">${refused ? '—' : money(price)}</td></tr>`;
}).join('')}</table>`;
const nf = (n) => Math.round(n).toLocaleString('en-US');

// The colour a people is tinted on the map: its kin's (gen/kin.js).
const CULTURE_COLORS = new Proxy({}, { get: (_, k) => (CULTURES[k] && CULTURES[k].color) || '#888888' });
const SHAPE_WORDS = { round: 'round house', long: 'long hall', rect: 'rectangular house', square: 'square house', courtyard: 'courtyard house' };
// A people's customs, row by row (gen/culture.js, customsOf). What a stranger is meant to get
// wrong is for whoever runs the table, and so is how to tell who is who.
function customRows(cu) {
  if (!cu) return '';
  const row = (label, text, sub) => (text ? `<dt>${label}</dt><dd>${esc(text)}${sub ? ` <span class="sub">${esc(sub)}</span>` : ''}</dd>` : '');
  return row('Law', cu.justice) + (cu.rank ? row('Rank', cu.rank.text, st.player ? '' : cu.rank.tell) : '')
    + (cu.offence && !st.player ? row('Strangers get wrong', cu.offence.text, `To mend it: ${cu.offence.mend.charAt(0).toLowerCase()}${cu.offence.mend.slice(1)}`) : '')
    + row('House and table', `${cu.home} ${cu.table}`) + row('Known for', `${cu.arts.join('; and ')}.`.replace(/^./, (c) => c.toUpperCase()));
}
// Some words of their tongue: what the endings of their towns' names mean.
const wordsText = (cu) => { const w = Object.entries(cu.words || {}).filter(([k]) => ['river', 'hills', 'coast', 'forest'].includes(k)); return w.length ? `In their speech ${w.map(([k, x]) => `${k === 'hills' ? 'a hill' : `a ${k}`} is \u201c${x}\u201d`).join(', ')}.` : ''; };
const voiceHtml = (v) => {
  const said = [v.greet && `They say hello with ${v.greet}`, v.proverbs.length && `They say: ${v.proverbs.map((t) => `\u201c${t}\u201d`).join(' ')}`, v.insult && `The worst thing one can politely say is ${v.insult}`].filter(Boolean);
  return said.length || v.sights.length ? `<h4>In the streets</h4><p>${esc(v.sights.join(' '))}</p>${said.map((t) => `<p>${esc(t)}</p>`).join('')}` : '';
};
// Who lives here: the people and their kin, how they live, how they build, what they
// believe and how they name things. All of it is this world's own (gen/culture.js).
function cultureHtml(s) {
  const C = CULTURES[s.culture];
  if (!C) return '';
  const W = st.world, P = (W.peoples || {})[s.culture];
  const city = st.city && st.city.settlement === s ? st.city : null;
  const faith = (s.style && s.style.faith) || (P && W.faiths ? W.faiths[P.faith] : null);
  const prov = s.province >= 0 ? W.provinces[s.province] : null;
  const pack = PACKS[(s.style && s.style.pack) || (prov && prov.culture === s.culture && prov.pack) || (P && P.pack)];
  const wall = city && city.wall && !city.wall.bars ? WALLS[city.wall.material] : null, habit = NAMING[C.habit];
  const mix = (s.cultureMix || []).filter(([c]) => c !== s.culture && CULTURES[c]);
  let shapes = '';
  if (city) {
    const n = {};
    for (const b of city.buildings) if (SHAPE_WORDS[b.shape]) n[b.shape] = (n[b.shape] || 0) + 1;
    shapes = Object.entries(n).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${v} ${SHAPE_WORDS[k]}${v === 1 ? '' : 's'}`).join(', ');
  }
  const cu = C.people ? customsOf(C.people) : null;
  return `<h3>People and customs</h3>
  <p><strong>${esc(C.name)}</strong>${C.people ? `, a people of the ${esc(C.kin)}, whom others call the ${esc(C.epithet)}` : ''}. ${esc(C.about)}</p>
  ${cu ? `<p>${esc(cu.heart)}</p>${cu.joins.map((t) => `<p>${esc(t)}</p>`).join('')}` : ''}
  <dl class="stats">
    ${customRows(cu)}
    ${pack ? `<dt>Building</dt><dd>${esc(pack.name.charAt(0).toUpperCase() + pack.name.slice(1))}. ${esc(pack.desc)}${shapes ? ` <span class="sub">(${shapes})</span>` : ''}</dd>` : ''}
    ${wall ? `<dt>Town wall</dt><dd>${esc(wall.desc.charAt(0).toUpperCase() + wall.desc.slice(1))}, with ${city.wall.towers.length} towers and ${city.wall.gates.length} gate${city.wall.gates.length === 1 ? '' : 's'}${city.wall.water.length ? `. ${city.wall.water.some((w) => w.kind === 'arches') ? 'Where it meets the river it is carried over on arches, with a grating in each' : city.wall.water.some((w) => w.kind === 'piles') ? 'Across the river it is carried on piles, with a floating log to close the gap' : 'The river is closed by a chain slung between a tower on each bank'}` : ''}.</dd>` : ''}
    ${faith ? `<dt>Faith</dt><dd>${esc(faith.name.charAt(0).toUpperCase() + faith.name.slice(1))}. They worship ${esc(faith.says)}${faith.where ? `; they gather ${esc(faith.where)}` : ''}.</dd>` : ''}
    ${habit ? `<dt>Names</dt><dd>${esc(habit.desc)}${cu ? ` <span class="sub">${esc(wordsText(cu))}</span>` : ''}</dd>` : ''}
    <dt>${esc(CALENDAR.words.label)}</dt><dd>${esc(calendarText(calendarOf(W, s.culture)))}</dd>
    ${deadRow(s, city)}
  </dl>
  ${C.people ? voiceHtml(voiceOf(C.people, s.seed || s.id, s.name)) : ''}
  ${mix.length || (s.oldCulture && CULTURES[s.oldCulture]) ? `<p>${mix.length ? `Being near other peoples, the town also shows ${mix.map(([c, w]) => `${esc(CULTURES[c].adjective)} ways (${Math.round(w * 100)}%)`).join(' and ')}: in its buildings, its names and its food.` : ''}${s.oldCulture && CULTURES[s.oldCulture] ? (s.foundedBy != null ? ` Its oldest quarter still stands in the ${esc(CULTURES[s.oldCulture].adjective)} style of the empire that founded it.` : ` Its oldest quarter is built in the ${esc(CULTURES[s.oldCulture].adjective)} style, of stone from the ruins beside it.`) : ''}</p>` : ''}`;
}

// What a place does with its dead (gen/burial.js): where its ground lies and what it is
// called, as this town has it (places/graves.js), and the custom of its people.
function deadRow(s, city) {
  const rite = burialFor(st.world, s), g = city && city.graves && city.graves.marks ? city.graves : null;
  const told = burialText(st.world, s, g);
  return `<dt>${esc(BURIAL.words.row)}</dt><dd>${esc(told)}${rite && told !== rite.about && rite.ground !== false ? ` <span class="sub">${esc(rite.about)}</span>` : ''}</dd>`;
}

function companyBgs() {
  if (st.home < 0) return [];
  const home = st.world.settlements[st.home];
  if (home.tier === 'village') return [];
  const list = backgroundsFor(st.world, getCity(st.home));
  return st.company.map((m) => ({ member: m, bg: list.find((b) => b.id === m.bg) })).filter((x) => x.bg);
}
const perks = () => new Set(companyBgs().map((x) => x.bg.perk));
const currentTrust = () => {
  const c = st.city;
  if (c.settlement.synthetic) {
    if (c.settlement.parent < 0) return null;
    return effectiveTrust(st.world, st.home, { settlement: st.world.settlements[c.settlement.parent], buildings: c.buildings }, perks());
  }
  return effectiveTrust(st.world, st.home, c, perks());
};
function trustBanner() {
  const t = currentTrust();
  // (A village cannot be a home: it is too small to have patrons who send people out. It
  // says so, and where the nearest place that can be is.)
  const s = st.city.settlement, small = s.tier === 'village' || s.synthetic;
  if (t == null) {
    if (!small) return `<p class="trust none">No home set. A company is known in one town and works for people there. <button class="btn secondary" data-act="home">Make this our home</button></p>`;
    let m = s.parent >= 0 ? st.world.settlements[s.parent] : null;
    while (m && m.tier === 'village' && m.parent >= 0) m = st.world.settlements[m.parent];
    return `<p class="trust none">No home set. A company makes its home in a market town or a city: a place this small has nobody to give it work.${m && m.tier !== 'village' ? ` The nearest market is <a class="link" data-city="${m.id}">${esc(m.name)}</a>.` : ''}</p>`;
  }
  const why = t.why.length ? ` <em>(${t.why.join('; ')})</em>` : '';
  return `<p class="trust t${t.level}"><strong>${t.label}.</strong> ${t.note}${why}${t.level === 0 || small ? '' : ` <a class="link" data-act="home">Make this our home instead</a>`}</p>`;
}
const produceList = (s) => s.produce.map((p) => PRODUCE[p].label).join(', ');
// What a place produces, told as what becomes of each thing: one line for each, with how
// it is worked here and where the rest goes (places/facts.js; data/produce.json, "chain").
const producesHtml = (s, c) => { const L = produceLines(st.world, s, c); return L.length ? L.map((l) => esc(l.text)).join('<br>') : esc(NO_PRODUCE); };
const jobHtml = (j, via) => `<p class="job"><strong>${esc(j.title)}</strong><br>${esc(j.detail)}<br><span class="sub">From ${esc(j.from)}${via ? ` (through ${esc(via)})` : ''} · about ${j.days} days there and back · ${money(j.pay)} each · <a class="link" data-city="${j.target}">${esc(st.world.settlements[j.target].name)}</a></span></p>`;
const KIND_LABEL = { sheriff: 'Law', lord: 'Nobility', merchant: 'Merchants', guild: 'Guilds', faith: 'Faith', innkeeper: 'Inns', smith: 'Smiths', village: 'Villages' };

function companyHtml(s) {
  if (st.home < 0) return '';
  if (st.home !== s.id) {
    return st.company.length ? `<p class="sub">Your company's patrons hand out work in <a class="link" data-city="${st.home}">${esc(st.world.settlements[st.home].name)}</a>. Here, nobody owes you anything.</p>` : '';
  }
  if (s.tier === 'village') return `<p class="sub">A village is too small to send people out. Make a market town your home to build a company.</p>`;
  const bgs = backgroundsFor(st.world, st.city);
  const mine = companyBgs();
  let html = `<h3>Your company</h3>`;
  if (!mine.length) html += `<p>Work here goes only to people the town knows. Each character's background ties them to someone in ${esc(s.name)}, and that person is who gives them work.</p>`;
  html += mine.map(({ member, bg }, k) => `<p class="member"><strong>${esc(member.name)}</strong> <a class="link" data-act="remove" data-k="${k}" title="Remove">${icon('close', 12)}</a><br>${esc(bg.title)}${bg.bid != null ? ` · <a class="link" data-b="${bg.bid}">visit</a>` : ''}<br><span class="sub">${esc(bg.perkText)}</span></p>`).join('');
  const groups = {};
  for (const b of bgs) (groups[b.kind] ||= []).push(b);
  html += `<form class="addmember"><input name="n" placeholder="Character name" required maxlength="40"><select name="bg">${Object.entries(groups).map(([k, list]) => `<optgroup label="${KIND_LABEL[k]}">${list.map((b) => `<option value="${esc(b.id)}">${esc(b.title)}</option>`).join('')}</optgroup>`).join('')}</select><button class="btn">Add character</button></form>`;
  const seen = new Set();
  const work = [];
  for (const { member, bg } of mine) {
    const key = `${bg.kind}:${bg.bid ?? bg.vid}`;
    if (seen.has(key)) continue;
    seen.add(key);
    for (const j of jobsFor(st.world, s, bg)) work.push(jobHtml(j, member.name));
  }
  html += `<h3>Work for the company</h3>${work.length ? work.join('') : '<p class="sub">No work yet. Add a character to open up their patron\'s jobs.</p>'}`;
  const kinds = [...new Set(bgs.map((b) => b.kind))].filter((k) => !mine.some((m) => m.bg.kind === k));
  if (mine.length && kinds.length) html += `<p class="sub">Others with work to give, if someone in the company had ties to them: ${kinds.map((k) => KIND_LABEL[k].toLowerCase()).join(', ')}.</p>`;
  return html;
}

function patronHtml(b) {
  if (st.home !== st.city.settlement.id || st.city.settlement.tier === 'village') return '';
  const bgs = backgroundsFor(st.world, st.city).filter((x) => x.bid === b.id);
  if (!bgs.length) return '';
  const mine = companyBgs().filter((x) => x.bg.bid === b.id);
  if (mine.length) {
    return `<h3>Patron of your company</h3><p>${mine.map((m) => `<strong>${esc(m.member.name)}</strong> — ${esc(m.bg.title)}`).join('<br>')}</p>${jobsFor(st.world, st.city.settlement, mine[0].bg).map((j) => jobHtml(j)).join('')}`;
  }
  return `<h3>Backgrounds tied to this place</h3><ul>${bgs.map((x) => `<li>${esc(x.title)}<br><span class="sub">${esc(x.perkText)}</span></li>`).join('')}</ul><p class="sub">Add a character with one of these in the town panel to take work from ${esc(b.owner)}.</p>`;
}
// (The cross that shuts the gazetteer, at the head of each of its pages.)
const collapseBtn = `<button type="button" class="chip drawerx" data-act="closedrawer" title="Shut the gazetteer">${icon('close', 16)}</button>`;
// A building's sign beside its name in the text: the picture of the map's medallion, in sepia.
const signOf = (b) => signSvg(iconFor(b));

// What the world remembers (gen/chronicle.js), oldest first, folded away until asked for.
// ---------- storylines (gen/stories.js) ----------
// What is happening now, the threads that run from place to place, and what is said in the
// taverns: written for whoever runs the table, so each thing said has beside it whether it
// is so, and each place named can be gone to.
const placeLink = (p) => (p.kind === 'town' ? `<a class="link" data-city="${p.id}">${esc(p.name)}</a>` : `<a class="link" data-gohex="${p.kind === 'ruin' ? p.hex : p.id}">${esc(p.kind === 'ruin' ? `the ruins of ${p.name}` : p.name)}</a>`);
// (The players see what is said and nothing of whether it is so, or where it points.)
const rumourHtml = (r) => st.player ? `<li>\u201c${esc(r.text)}\u201d</li>` : `<li>\u201c${esc(r.text)}\u201d <span class="truth t-${r.truth}">${esc(r.label)}</span>${r.really ? ` <span class="sub">${esc(r.really)}</span>` : ''}${r.link ? ` <span class="sub">\u2192 ${placeLink(r.link)}</span>` : ''}</li>`;
function threadHtml(t, here = null) {
  return `<details class="thread"><summary><strong>${esc(t.title)}</strong> <span class="sub">${esc(t.hook)}</span></summary><ol>${t.steps.map((x, n) => `<li${here && here.includes(n) ? ' class="here"' : ''}><span class="where">${placeLink(x.place)}</span> ${esc(x.text)}</li>`).join('')}</ol></details>`;
}
// The world's page: each realm's news, and every thread.
function storiesHtml(w) {
  if (st.player) return '';
  const ST = storiesOf(w), W = STORIES.words;
  const now = w.realms.map((r) => { const l = ST.events.filter((e) => e.realm === r.id); return l.length ? `<p><strong>${esc(r.name)}</strong></p><ul class="now">${l.map((e) => `<li><em>${esc(e.title)}.</em> ${esc(e.text)}${e.where.length ? ` <span class="sub">\u2192 ${e.where.map(placeLink).join(', ')}</span>` : ''}</li>`).join('')}</ul>` : ''; }).join('');
  return `${now ? `<h3>${esc(W.now)}</h3>${now}` : ''}${ST.threads.length ? `<h3>${esc(W.threads)}</h3><p class="sub">Each runs through several real places. Open one to follow it, step by step.</p>${ST.threads.map((t) => threadHtml(t)).join('')}` : ''}`;
}
// A town's or a hex's page: what touches this place.
function storiesHere(kind, id) {
  if (st.player) return '';
  const ST = storiesOf(st.world), e = (kind === 'town' ? ST.byTown : ST.byHex).get(id), W = STORIES.words;
  if (!e) return '';
  return `${e.events.length ? `<h3>${esc(W.here)}</h3>${e.events.map((x) => `<p><em>${esc(x.title)}.</em> ${esc(x.text)}</p>`).join('')}` : ''}${e.steps.length ? `<h3>${esc(W.pass)}</h3>${e.steps.map((x) => threadHtml(x.thread, x.ns)).join('')}` : ''}`;
}
function talkHtml(c) {
  const l = rumoursFor(st.world, c.settlement, c);
  return l.length ? `<h3>${esc(STORIES.words.talk)}</h3>${st.player ? '' : '<p class="sub">What is said here, and beside each whether it is so.</p>'}<ul class="talk">${l.map(rumourHtml).join('')}</ul>` : '';
}
function chronicleHtml(w) {
  const C = w.chronicle || [];
  if (!C.length) return '';
  const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  return `<h3>Chronicle</h3><details class="chron"><summary>What is remembered: ${C.length} entries, from ${esc(yearsAgo(C[0].year))}</summary><ul class="list">${C.map((e) => `<li class="k-${e.kind}"><strong>${esc(cap(yearsAgo(e.year)))}.</strong> ${esc(e.text)}</li>`).join('')}</ul></details>`;
}

// The kins of the world, each with its heart, its law and its peoples, folded shut.
function peoplesHtml(w) {
  return Object.values(w.kins || {}).map((q) => {
    const K = CULTURES[q.key], own = (w.cultures || []).filter((c) => w.peoples[c] && w.peoples[c].family === q.key && CULTURES[c]), n = w.settlements.filter((s) => own.includes(s.culture)).length;
    if (!K || !own.length) return '';
    const cu = customsOf(own[0]);
    return `<details class="kins"><summary><span class="swatch" style="background:${K.color}"></span><strong>The ${esc(K.name)}, or ${esc(K.epithet)}</strong> <span class="sub">${n ? `${nf(n)} place${n === 1 ? '' : 's'}` : 'none left living; known by their ruins'}</span></summary>
      <p>${esc(K.idea)}</p><p><strong>Their law.</strong> ${esc(cu.justice)}</p>
      <ul>${own.map((c) => { const C = CULTURES[c], x = customsOf(c); return `<li><strong>${esc(C.name)}</strong> <span class="sub">— ${esc(C.about)} They build in ${esc((PACKS[w.peoples[c].pack] || {}).name || 'their own way')} and pay in ${esc(x.money ? x.money.name : 'coin')}.</span></li>`; }).join('')}</ul></details>`;
  }).join('');
}

function worldPanel() {
  const w = st.world;
  const big = w.settlements.filter((s) => s.tier !== 'village').sort((a, b) => b.pop - a.pop);
  return `${collapseBtn}<h2>${esc(w.name)}</h2><div class="sub">A gazetteer of its ${w.realms.length} realm${w.realms.length === 1 ? '' : 's'} and ${w.settlements.length} settlements</div>
  <p>A hard, low-magic world. Towns feed themselves from the villages around them, the long roads between towns are dangerous and seldom travelled, and people who wander for a living are rare and mistrusted.</p>
  ${st.home >= 0 ? `<p><strong>Your home:</strong> <a data-city="${st.home}">${esc(w.settlements[st.home].name)}</a></p>` : ''}
  <h3>Realms</h3><ul class="list">${w.realms.map((r) => `<li><span class="swatch" style="background:${r.color}"></span>${esc(r.name)} <span class="sub">— ${r.provinces.length} province${r.provinces.length === 1 ? '' : 's'}, founded ${(-r.founded).toLocaleString()} years ago, ${r.order === 'strong' ? 'a strong, settled realm whose safe interior is homesteaded' : 'a weak realm whose people still huddle in villages under their lords'}, capital <a data-city="${r.capital}">${esc(w.settlements[r.capital].name)}</a>; ruled by ${esc(r.ruler)}${r.rulerName ? `, ${esc(r.rulerName)}${lineText(r) ? ` (${esc(lineText(r))})` : ''}` : ''}</span></li>`).join('')}</ul>
  <h3>Peoples</h3>${peoplesHtml(w)}
  <h3>Faiths</h3><ul>${(w.faiths || []).map((f) => `<li><strong>${esc(f.name.charAt(0).toUpperCase() + f.name.slice(1))}</strong> <span class="sub">— ${esc(f.label)}s; held by ${esc((w.cultures || []).filter((c) => (w.peoples[c] || {}).faith === f.id && CULTURES[c]).map((c) => CULTURES[c].name).join(', ') || 'few now')}.</span></li>`).join('')}</ul>
  <h3>Fallen empires</h3><ul>${w.empires.map((e) => `<li><strong>${esc(e.name)}</strong> <span class="sub">${CULTURES[e.culture] ? `${CULTURES[e.culture].adjective} · ` : ''}${(-e.start).toLocaleString()} to ${(-e.end).toLocaleString()} years ago · ${e.cities.filter((c) => c.living != null).length} of its cities still lived in, ${e.cities.filter((c) => c.ruin != null).length} in ruins</span></li>`).join('')}</ul>
  ${storiesHtml(w)}
  ${chronicleHtml(w)}
  <h3>Roads and waters</h3><p>The old empires laid their roads out straight, and where they are still kept up they are the best there are; the newer roads follow the lie of the land. Where a road meets a river there is a bridge only if enough people cross to pay for one (or the realm or a garrison keeps it); otherwise a ford where the river is narrow, a ferry where it is wide. Places that stand on the sea, on a lake, or on a river wide enough for boats keep boats there: a harbour with piers at a town, a wharf along the bank of a river town, a landing or a jetty at a village.</p>
  <p>The farther from the great towns, the less anyone really knows: surveyed land, then travellers' accounts, then rumour, then blank parchment.</p>
  <h3>Cities &amp; towns</h3><ul class="list">${big.map((s) => `<li><a data-city="${s.id}">${esc(s.name)}</a> <span class="sub">${TIER_LABEL[s.tier]}, pop. ${fmtPop(s.pop)}</span></li>`).join('')}</ul>`;
}
// How the map is drawn, for its key: which line is what.
const mapReading = () => (theme.ink
  ? 'The map is drawn in ink on bleached parchment and coloured by hand: a thin wash on the land, blue on water, red-brown for roads and red for towns and villages, with a symbol for each kind of land. Every unbroken line is water: a blue one a river, a black one a shore. A red-brown double line is an imperial road, and a dotted line one that has grassed over. A heavy broken line is a newer road, and a light broken line a track. (The fully painted map is still there, under the map layers.)'
  : 'Grey roads are imperial roads: solid where still kept up, dotted where grassed over. Brown roads are newer and follow the lie of the land.');

let lastRoll = null;
// Where in its town a building stands: the kind of street it is on, what draws people to the spot
// (places/pulls.js) and what the ground there is worth.
const PULL_TABLE = TABLES.pulls;
function standsText(b) {
  const felt = Object.entries(b.pulls || {}).sort((x, y) => y[1] - x[1]).slice(0, 2).map(([k]) => PULL_TABLE.pulls[k].said);
  const worth = b.value == null ? '' : b.value > 0.72 ? 'the ground here is dear' : b.value < 0.3 ? 'the ground here is cheap' : '';
  const said = [WARDS[b.ward].label, felt.length ? felt.join(' and ') : '', worth].filter(Boolean);
  return said.join('; ');
}
// How a town sorts itself, as a row of its page: what has gathered where.
function quartersRow(c) {
  const g = (c && c.gathered) || [];
  if (!g.length) return '';
  const how = c.sorting > 1.25 ? 'Each trade keeps much to its own part of town' : c.sorting < 0.8 ? 'Trades and people are well mixed through the town' : 'Trades lean to their own parts of town';
  const parts = g.filter((x) => x.top.length).slice(0, 5).map((x) => `${x.label.toLowerCase()}: ${x.top.slice(0, 3).map(([k]) => k.toLowerCase()).join(', ')}`);
  return `<dt>Quarters</dt><dd>${esc(how)}${parts.length ? `. ${esc(parts.join('; ').replace(/^./, (ch) => ch.toUpperCase()))}` : ''}</dd>`;
}
// The key to the faint colours of a town's map: what draws people where, and what has
// gathered there in this town.
function quarterKeyHtml(c) {
  const g = (c && c.gathered) || [];
  if (!g.length) return '';
  const row = (x) => { const col = PULL_TABLE.pulls[x.key].wash; return `<div class="qkey"><span class="swatch" style="background:rgb(${col.join(',')})"></span><span><b>${esc(x.label)}</b>${x.top.length ? `: ${esc(x.top.slice(0, 4).map(([k, n]) => `${k.toLowerCase()} (${n})`).join(', '))}` : ''}</span></div>`; };
  return `<h4>Quarters</h4><p class="keynote">The faint colours on the ground and roofs show what draws people to each part of the town. Nothing is ruled by them: each only makes some trades and some neighbours likelier.</p>${g.map(row).join('')}`;
}
// The trees of a place, as a row of its page: what grows there of itself, what its
// orchards are planted with, and what its gardens hold from elsewhere (places/trees.js).
const listed = (a) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}` : a[0] || '');
function treesRow(c) {
  const t = c && c.treeNames;
  if (!t || !(t.own.length || t.orchard.length || t.exotic.length)) return '';
  const said = [];
  if (t.own.length) said.push(listed(t.own.slice(0, 5)));
  if (t.orchard.length) said.push(`orchards of ${listed(t.orchard)}`);
  if (t.exotic.length) said.push(`in its gardens, ${listed(t.exotic)} brought from elsewhere`);
  const text = said.join('; ');
  return `<dt>Trees</dt><dd>${esc(text.charAt(0).toUpperCase() + text.slice(1))}</dd>`;
}
// How the country round a place is farmed, as a row of its page.
function farmedRow(s, c) {
  const sys = s.farming && fieldSystem(s.farming), own = c ? closesText(c) : '';
  return sys ? `<dt>Fields</dt><dd>${esc(sys.name.charAt(0).toUpperCase() + sys.name.slice(1))}${own ? `; ${esc(own)}` : ''}</dd>` : '';
}
// How a hex is farmed (places/fields.js, data/fields.json): the ways its fields are cut
// up, and what the commonest of them is, in a sentence. Known once the hex has been drawn.
function fieldsRow(farming) {
  const said = farmingText(farming);
  if (!said) return '';
  return `<dt>Fields</dt><dd>${esc(said.charAt(0).toUpperCase() + said.slice(1))}. <span class="sub">${esc(fieldSystem(farming.used[0].key).about)}</span></dd>`;
}

// The ways by water that pass through a hex of sea or lake (gen/sea.js).
function lanesHtml(w, h) {
  if (!h.lane || !w.seaRoutes) return '';
  const said = [...new Set(h.lane)].map((id) => w.seaRoutes[id]).map((r) => (h.lakeHex ? SEA.words.laneLake : SEA.words.lane).replace('{a}', esc(w.settlements[r.a].name)).replace('{b}', esc(w.settlements[r.b].name)));
  return `<p>${said.join('. ')}.</p>`;
}

function encounterHtml(ex) {
  if (st.player) return '';
  const modTxt = ex.mod ? ` ${ex.mod > 0 ? '+' : '−'} ${Math.abs(ex.mod)}` : '';
  let html = `<p class="sub">Check once a day: someone is met on a d6 roll of ${ex.chance === 2 ? '1–2' : '1'}. Then roll 2d6${modTxt} for how it goes.${ex.modWhy.length ? ` (${ex.modWhy.map(esc).join(', ')})` : ''}</p>
  <table class="price enc">${ex.table.map((e) => `<tr class="tone-${e.tone.replace(' ', '-').toLowerCase()}"><td class="q">${e.min === e.max ? e.min : `${e.min}–${e.max}`}</td><td><strong>${e.tone}.</strong> ${esc(e.text)}</td></tr>`).join('')}</table>
  <button class="btn secondary" data-act="roll">Roll 2d6${modTxt}</button>`;
  if (lastRoll && lastRoll.hex === st.selHex) html += `<p class="roll">Rolled ${lastRoll.dice[0]} + ${lastRoll.dice[1]}${modTxt} = <strong>${lastRoll.total}</strong>: ${esc(rollEntry(ex.table, lastRoll.total).tone)} — ${esc(rollEntry(ex.table, lastRoll.total).text)}</p>`;
  return html;
}

// Where roads cross rivers in a hex: what stands there, the traffic that pays for it, and
// what more traffic would pay for (gen/roadlines.js: a ford, then a ferry, then a bridge).
// The roads through a hex: what each is, the traffic that keeps it so, and what more
// traffic would pay for (gen/roadlines.js: a footpath, a cart track, a made road, a highway).
function roadsHtml(w, i) {
  const here = (w.roads || []).filter((r) => r.path && r.path.includes(i));
  if (!here.length) return '';
  const seen = new Set(), rows = [];
  for (const r of here.sort((a, b) => (b.traffic || 0) - (a.traffic || 0))) {
    const name = roadName(r), key = `${name}:${Math.round(r.traffic || 0)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const next = roadNext(r);
    rows.push(`<li>${name.replace(/^./, (x) => x.toUpperCase())}, with about ${Math.round(r.traffic || 0)} travellers a day${next ? `. ${next.more} more a day would make it a ${next.to}` : ''}.</li>`);
  }
  return `<h3>Road${rows.length > 1 ? 's' : ''}</h3><ul class="list">${rows.slice(0, 4).join('')}</ul>`;
}
function crossingsHtml(w, i) {
  const here = (w.crossings || []).filter((c) => hexAt(c.x, c.y) === i);
  if (!here.length) return '';
  const what = (c) => (c.kind === 'bridge' ? (c.stone ? 'a stone bridge' : 'a timber bridge') : c.kind === 'ruin' ? 'a fallen bridge' : `a ${c.kind}`);
  const rows = here.map((c) => {
    const next = crossingNext(c);
    return `<li>${what(c).replace(/^./, (x) => x.toUpperCase())} over ${c.w} m of water, with about ${c.traffic} travellers a day${next ? `. ${next.more} more a day would pay for ${next.to === 'ferry' ? 'a ferryman' : next.to === 'bridge' ? 'a bridge' : 'building it in stone'}` : ''}.</li>`;
  });
  return `<h3>River crossing${here.length > 1 ? 's' : ''}</h3><ul class="list">${rows.join('')}</ul>`;
}
function hexPanel(i, country = null) {
  const w = st.world, h = w.hexes[i];
  // (What the close-up has found in this hex, if the country under it has been looked at.)
  const seen = h.water ? null : hexCountry(i, false);
  const lvl = knowLevel(knownOf(h)), K = KNOW_LEVELS[lvl];
  const code = `${String(h.col).padStart(2, '0')}${String(h.row).padStart(2, '0')}`;
  // Hearsay can be wrong: in rumored country the reported terrain may not be the real one.
  const rr = makeRng(`${w.seed}:hearsay:${i}`);
  const wrong = lvl === 2 && rr.chance(0.4);
  const reported = wrong ? BIOMES[rr.pick(['forest', 'hills', 'plains', 'swamp', 'grass', 'mountain', 'desert'])] : BIOMES[h.biome];
  const realm = h.realm >= 0 ? w.realms[h.realm] : null;
  let html = `${collapseBtn}<h2>Hex ${code}</h2><div class="sub">${lvl >= 3 ? 'Unknown' : wrong ? reported.name : landName(h)}${realm && lvl < 2 ? ` · ${esc(realm.name)}` : ''}</div>
  <p class="know k${lvl}"><strong>${K.label}.</strong> ${K.note}</p>`;
  if (st.view === 'world' && !h.water && !deep()) html += `<button class="btn" data-act="openhex">Zoom into this hex →</button>`;
  if (lvl === 3) return `${html}<p>Beyond the edge of any map you could buy. Whatever is here, you will be the first from your country to see it and come back.</p>`;
  const b = BIOMES[h.biome];
  if (h.settlement >= 0) {
    const s = w.settlements[h.settlement];
    if (lvl <= 1) {
      html += `<p><strong>${esc(s.name)}</strong> — ${placeKind(s)}, population ${fmtPop(s.pop)}${s.coastal ? ', coastal' : ''}${s.river ? ', on a river' : ''}. Produces ${produceList(s).toLowerCase()}.${s.parent >= 0 ? ` ${s.tier === 'fort' ? 'Supplied from' : 'Sends its goods to'} ${esc(w.settlements[s.parent].name)}.` : ''}</p>
      <p class="sub">${esc(s.site)}</p><p class="sub">${esc(historyText(w, s))}</p>`;
    } else html += `<p>Travellers speak of a ${s.tier === 'village' ? 'village' : 'town'} called <strong>${esc(s.name)}</strong> somewhere about here.</p>`;
    html += `<button class="btn" data-city="${s.id}">Enter ${esc(s.name)} →</button>`;
    // (The other places that stand in this hex.)
    if (lvl <= 1) for (const id of (h.places || []).filter((x) => x !== s.id)) { const o = w.settlements[id]; html += `<p><strong>${esc(o.name)}</strong> — ${placeKind(o)}, population ${fmtPop(o.pop)}, also stands here. <button class="btn small" data-city="${o.id}">Enter →</button></p>`; }
  }
  if (h.ruin != null) {
    const r = w.ruins[h.ruin];
    html += lvl <= 1 ? `<h3>Ruins of ${esc(r.name)}</h3><p>${esc(ruinText(w, r))}</p>` : `<h3>Old stones</h3><p>Travellers say the ruins of some great place stand here, from before any kingdom now living.</p>`;
  }
  const ex = exploreHex(w, h);
  if (ex.water) return `${html}${h.saltHex ? '<p>A salt lake with no way out to the sea: nothing lives in it and it is not fit to drink, but its shores are white with salt for the taking.</p>' : ''}${lanesHtml(w, h)}${st.player ? '' : `<h3>${h.lakeHex ? 'On the lake' : 'At sea'}</h3>${encounterHtml(ex)}`}`;
  if (lvl === 2) {
    html += `<dl class="stats"><dt>Said to be</dt><dd>${wrong ? reported.name : landName(h)}${h.river && !wrong ? ', with a river' : ''}</dd><dt>Crossing</dt><dd>Nobody agrees</dd><dt>Elevation</dt><dd>Unknown</dd></dl>
    ${st.player ? '' : `<h3>Tales told of this country</h3>${encounterHtml(ex)}`}`;
    if (ex.rumor) html += `<p class="flavor">${esc(ex.rumor)}</p>`;
    return html;
  }
  html += `<dl class="stats">
    <dt>Terrain</dt><dd>${landName(h)}${h.river ? ', river' : h.brook ? `, ${WATER.words[h.brook]}` : ''}${h.lakeIn ? ', lake' : ''}${h.saltIn ? ', salt lake and salt flats' : ''}${h.tarns ? `, ${h.tarns === 1 ? 'a tarn' : `${h.tarns} tarns`}` : ''}${h.road ? ', road' : ''}</dd>
    <dt>Elevation</dt><dd>${Math.round(Math.max(0, h.h) * 12000).toLocaleString()} ft</dd>
    <dt>Country</dt><dd>${h.pattern ? `${esc(countryLabel(h))}. <span class="sub">${esc(country || countryNote(h))}</span>` : '—'}</dd>
    <dt>Good farmland</dt><dd>${farmlandText(h, seen ? seen.fertileSqMi : undefined)}</dd>
    ${fieldsRow(seen ? seen.farming : null)}
    <dt>Country folk</dt><dd>${h.ruralPop ? `about ${nf(h.ruralPop)}${h.servedBy >= 0 ? `, farming for ${esc(w.settlements[h.servedBy].name)}` : ', in scattered farmsteads'}` : 'none'}</dd>
    <dt>Crossing</dt><dd>about ${ex.travelHours} hours on foot</dd>
    <dt>Forage DC</dt><dd>${ex.forage}</dd>
    <dt>Resource</dt><dd>${esc(ex.resource)}</dd>
    <dt>Weather</dt><dd>${esc(ex.weather)}</dd></dl>`;
  html += roadsHtml(w, i) + crossingsHtml(w, i);
  if (ex.feature && !st.player) html += `<h3>${esc(ex.feature[0])}</h3><p>${esc(ex.feature[1])}</p>`;
  if (ex.landmark) html += `<p><strong>Landmark:</strong> ${esc(ex.landmark)}</p>`;
  if (ex.local && !st.player) html += `<p><strong>Who you might meet:</strong> ${esc(ex.local)}</p>`;
  if (ex.rumor) html += `<p class="flavor">${esc(ex.rumor)}</p>`;
  html += storiesHere('hex', i); // (a thread or the realm's news may touch this very hex: gen/stories.js)
  if (!st.player) html += `<h3>Encounters</h3>${encounterHtml(ex)}`;
  return html;
}

// The hex in detail: what is in it, and whatever has been tapped.
const PLACE_WORDS = { village: 'village', hamlet: 'hamlet', estate: 'estate', farm: 'farmstead' };
// How much of a hex's 125 square miles is fertile ground (from the world's estimate, or
// measured on the hex's own detail when that is known).
function farmlandText(h, sqmi = (h.fertile || 0) * 125) {
  const n = Math.round(sqmi);
  if (n < 1) return 'almost none; the land is grazed, hunted or left alone';
  const share = sqmi / 125;
  return `about ${n} of its 125 square miles (${share < 0.06 ? 'scarce' : share < 0.15 ? 'in patches' : share < 0.3 ? 'a good share' : 'rich country'})`;
}
function hexDetailPanel() {
  const w = st.world, i = st.selHex, h = w.hexes[i], hc = hexCountry(i, true);
  const counts = {};
  for (const it of hc ? hc.items : []) if (PLACE_WORDS[it.kind]) counts[it.kind] = (counts[it.kind] || 0) + 1;
  const list = Object.entries(counts).map(([k, n]) => `${n} ${PLACE_WORDS[k]}${n === 1 ? '' : 's'}`).join(', ');
  let html = `${collapseBtn}<h2>Hex ${String(h.col).padStart(2, '0')}${String(h.row).padStart(2, '0')}</h2><div class="sub">12 miles across · ${landName(h)}${h.realm >= 0 ? ` · ${esc(w.realms[h.realm].name)}` : ''}</div>`;
  const it = st.hexSel;
  if (it) {
    html += '<div class="selbox">';
    if (it.kind === 'main') {
      const s = w.settlements[it.sid];
      html += `<h3>${esc(s.name)}</h3><p>${placeKind(s)}, population ${fmtPop(s.pop)}.</p><p class="sub">${esc(s.site)}</p><button class="btn" data-city="${s.id}">Enter ${esc(s.name)} →</button>`;
    } else if (PLACE_WORDS[it.kind]) {
      const name = nameHexPlace(it);
      const pl = hexPlace(it.d, it.idx);
      html += `<h3>${esc(name)}</h3><p>A ${PLACE_WORDS[it.kind]} of about ${pl.pop} people${pl.parent >= 0 ? `, farming for ${esc(w.settlements[pl.parent].name)}` : ''}.${it.riverDir != null ? ' It stands by the river.' : ''}${it.coastDir != null ? ' It looks out over the water.' : ''}</p>
      <button class="btn" data-act="enterplace" data-d="${it.d}" data-idx="${it.idx}">Walk into ${esc(name)} →</button>`;
    } else if (it.kind === 'ruin') html += `<h3>Ruins of ${esc(w.ruins[it.ruin].name)}</h3><p>${esc(ruinText(w, w.ruins[it.ruin]))}</p>`;
    else if (it.kind === 'feature' && !st.player) html += `<h3>${esc(it.data[0])}</h3><p>${esc(it.data[1])}</p>`;
    else if (it.kind === 'landmark') html += `<h3>${esc(it.data)}</h3><p>A landmark the locals give directions by.</p>`;
    html += '</div>';
  }
  html += `<p>${list ? `Within these 12 miles: ${list}.` : 'Nobody lives here.'}</p>`;
  // The rest of the hex report (terrain, encounters) as on the world map. (What kind of
  // country it is is said there, once, by what has in fact been found in it.)
  return html + hexPanel(i, list && h.pattern ? countryNote(h, !!(counts.village || counts.estate) || h.settlement >= 0) : null).replace(/^[\s\S]*?<\/p>/, '');
}

// Mills and waterworks a people may or may not build, by their own ways (see culture tech).
const WORKS = ['watermill', 'windmill', 'horsemill', 'tidemill', 'noria', 'cistern', 'stepwell'];
function placePanel() {
  const c = st.city, s = c.settlement, w = st.world;
  const parent = s.parent >= 0 ? w.settlements[s.parent] : null;
  const notable = c.buildings.filter((b) => ['inn', 'tavern', 'shop', 'temple', 'shrine', 'manor', 'smithy', 'mill', 'barracks', 'boatyard', ...WORKS].includes(b.type));
  return `${collapseBtn}<h2>${esc(s.name)}</h2><div class="sub">${cap(PLACE_WORDS[s.hexItem.kind])} · about ${s.pop} people${parent ? ` · near ${esc(parent.name)}` : ''}</div>
  ${trustBanner()}
  <p>One of the many places in its hex that the world map does not name. ${parent ? `Its people take their goods to <a class="link" data-city="${parent.id}">${esc(parent.name)}</a>.` : ''}</p>
  <dl class="stats"><dt>Produces</dt><dd>${producesHtml(s, c)}</dd><dt>Buildings</dt><dd>${c.buildings.length}${yardsText(c) ? ` (${esc(yardsText(c))})` : ''}</dd><dt>The land</dt><dd>${esc(lieOfLand(c))}</dd>${farmedRow(s, c)}${treesRow(c)}${docksText(c) ? `<dt>Waterfront</dt><dd>${esc(docksText(c))}</dd>` : ''}</dl>
  ${notesHtml(placeKey(st.cityId), s.name)}
  ${cultureHtml(s)}
  ${notable.length ? `<h3>Places to visit</h3><ul class="list">${notable.map((b) => `<li>${signOf(b)} <a data-b="${b.id}">${esc(b.name)}</a></li>`).join('')}</ul>` : ''}
  <button class="btn secondary" data-act="tohex">← Back to the hex</button>`;
}

// The town at a glance, by the G.U.A.R.D.S. checklist: Government, Underworld, Altars,
// Why a town stands where it does (gen/settlements.js, placeTowns): what its spot was worth
// when it was founded, in a traveller's words.
function whyHere(s) {
  // (A place that grew into what it is: a village where roads met, a town that trade made great.)
  if (s.grewFrom === 'village') return `It was a village, and grew into a market town ${s.crossroads ? 'where the roads meet' : 'on the travel that passes through it'}.`;
  if (s.worth === undefined) return '';
  const F = TABLES.setting.founding, said = [];
  said.push(s.worth >= F.city * 1.6 ? 'rich land all round' : s.worth >= F.city ? 'good land round it' : 'land enough to feed a town');
  if (s.crossing) said.push(`${s.crossing === 'ford' ? 'a ford' : s.crossing === 'ferry' ? 'a ferry' : 'a crossing busy enough to bridge'} where a way of travel crosses the river`);
  else if (s.routes >= 0.6) said.push('a much-travelled way through it');
  else if (s.routes >= 0.3) said.push('a way of travel passing by');
  if (s.ore >= F.oreFull) said.push('mining country at its door'); else if (s.ore >= F.oreFull / 2) said.push('hills to mine within a day');
  if (s.trade) said.push(`trade along its roads, which has added ${s.trade >= 0.25 ? 'a quarter and more' : s.trade >= 0.15 ? 'a fifth or so' : 'a little'} to its people`);
  if (s.grewFrom === 'town') said.push('so that what was a town is a city');
  if (s.tier === 'capital') said.push('and a government that chose to sit here');
  return `${said.join(', ').replace(/^./, (c) => c.toUpperCase())}.`;
}
// Resources, Defenses and Social hubs.
function guardsHtml(c) {
  const s = c.settlement, p = c.profile, n = (t) => c.buildings.filter((b) => t.includes(b.type)).length;
  const link = (id, text) => (id >= 0 ? `<a data-b="${id}">${esc(text)}</a>` : esc(text));
  const u = c.underworld, front = u && u.front >= 0 ? c.buildings[u.front] : null;
  const temples = n(['temple']), shrines = n(['shrine']);
  const markets = c.plazas.filter((x) => ['market', 'bazaar', 'green'].includes(x.kind)).length;
  // (What its open place and its makers are called goes with how the town pays: data/economies.json.)
  const E = ECONOMIES[(s.style || {}).economy] || {};
  const rows = [
    ['Government', `${esc(cap(p.government.key))}${p.government.name ? `, ${esc(p.government.name)}` : ''}`],
    ...(st.player ? [] : [['Underworld', u ? `A ${esc(u.kind)} (about ${u.strength} hands) that ${esc(u.reach)}${front ? `; its front is ${link(front.id, front.name)}` : ''}` : 'Nothing to speak of; everyone knows everyone']]),
    ['Altars', `${temples ? `${temples} temple${temples > 1 ? 's' : ''}` : 'no temple'}${shrines ? `, ${shrines} shrine${shrines > 1 ? 's' : ''}` : ''}; chiefly ${esc(c.god.name)}`],
    ['Resources', producesHtml(s, c)],
    ['Defenses', `${c.walled ? `${(WALLS[c.wall.material] || {}).name || 'stone'} walls with ${c.wall.gates.length} gate${c.wall.gates.length === 1 ? '' : 's'}${c.innerWall ? ' and an older wall inside them' : ''}` : c.wall && c.wall.citadel ? 'a walled citadel over an open town' : c.wall && c.wall.bars ? 'no walls, only bars across the roads' : 'no walls'}${n(['keep']) ? ', a keep' : ''}${n(['barracks']) ? `, ${n(['barracks'])} watch house${n(['barracks']) > 1 ? 's' : ''}` : ''}`],
    ['Social hubs', `${n(['tavern'])} tavern${n(['tavern']) === 1 ? '' : 's'}, ${n(['inn'])} inn${n(['inn']) === 1 ? '' : 's'}${markets ? `, ${markets} ${esc(E.hub || 'market square')}${markets > 1 ? 's' : ''}` : ''}; ${n(['shop', 'workshop', 'smithy'])} ${esc(E.trades || 'shops and trades')}`],
  ];
  return `<h3>At a glance</h3><dl class="stats">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`;
}
// A town's houses of business. A few are simply listed; a great city has hundreds, and
// those are gathered by kind, each kind folded away under its name and number until it is
// asked for (a capital's page once ran to six hundred lines).
const FOLD = 12;
function foldedList(list) {
  const kindOf = (b) => (b.type === 'shop' ? b.shop : b.label || TYPES[b.type].label);
  const row = (b, plain) => { const k = kindOf(b); return `<li>${signOf(b)} <a data-b="${b.id}">${esc(b.name)}</a>${plain || b.type === 'shop' || b.name.includes(k) ? '' : ` <span class="sub">${esc(k)}</span>`}</li>`; };
  if (list.length <= FOLD) return `<ul class="list">${list.map((b) => row(b)).join('')}</ul>`;
  const kinds = new Map();
  for (const b of list) { const k = kindOf(b); if (!kinds.has(k)) kinds.set(k, []); kinds.get(k).push(b); }
  return [...kinds].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([k, l]) => (l.length === 1 ? `<ul class="list one">${row(l[0])}</ul>`
    : `<details class="fold"><summary>${signOf(l[0])} ${esc(k)} <span class="n">${l.length}</span></summary><ul class="list">${l.sort((a, b) => (a.name < b.name ? -1 : 1)).map((b) => row(b, true)).join('')}</ul></details>`)).join('');
}

// The places a road leads to, nearest first: the first few named, the rest a touch away.
function leadsTo(ids) {
  const link = (id) => `<a class="link" data-city="${id}">${esc(st.world.settlements[id].name)}</a>`, n = ids.length <= TABLES.marks.exits.page + 1 ? ids.length : TABLES.marks.exits.page, rest = ids.slice(n);
  return rest.length ? `${ids.slice(0, n).map(link).join(', ')} <details class="rest"><summary>and ${rest.length} more</summary>${rest.map(link).join(', ')}</details>` : ids.map(link).join(', ');
}

function cityPanel() {
  const c = st.city, s = c.settlement, p = c.profile;
  const count = (t) => c.buildings.filter((b) => b.type === t);
  const notable = c.buildings.filter((b) => ['inn', 'tavern', 'shop', 'temple', 'keep', 'guildhall', 'barracks', 'mill', 'minehead', 'shrine', 'boatyard'].includes(b.type));
  const groups = [['Inns & taverns', notable.filter((b) => b.type === 'inn' || b.type === 'tavern')],
    ['Shops', notable.filter((b) => b.type === 'shop').sort((a, b) => a.shop.localeCompare(b.shop))],
    ['Landmarks', notable.filter((b) => ['temple', 'keep', 'guildhall', 'barracks', 'mill', 'minehead', 'shrine', 'boatyard'].includes(b.type))],
    ['Mills & waterworks', c.buildings.filter((b) => WORKS.includes(b.type))]];
  const realm = s.realm >= 0 ? st.world.realms[s.realm] : null;
  return `${collapseBtn}<h2>${esc(s.name)}</h2><div class="sub">${s.kind ? placeKind(s) : cap(p.sizeLabel)} · pop. ${fmtPop(s.pop)}${realm ? ` · ${esc(realm.name)}` : ''}</div>
  <p class="site"><strong>Why it's here:</strong> ${esc(s.site)}</p>
  <p class="site"><strong>History:</strong> ${esc(historyText(st.world, s))}</p>
  <p class="site"><strong>Land and people:</strong> ${esc(peopleText(st.world, s))}</p>
  ${storiesHere('town', s.id)}
  ${trustBanner()}
  ${p.flavor ? `<p class="flavor">${esc(p.flavor)}</p>` : ''}
  <p>${esc(s.name)} is ${/^[aeiou]/i.test(p.age) ? 'an' : 'a'} ${esc(p.age)} ${esc(p.sizeLabel)} in the ${landName(st.world.hexes[s.hex]).toLowerCase()}${s.coastal ? ' on the coast' : ''}${s.river ? ' beside a river' : ''}, under the control of ${esc(p.government.key)}. ${esc(p.government.desc)}</p>
  <dl class="stats">
    ${p.government.name ? `<dt>Ruled by</dt><dd>${esc(cap(p.government.key))}, ${esc(p.government.name)}</dd>` : `<dt>Government</dt><dd>${esc(cap(p.government.key))}</dd>`}
    ${s.province >= 0 ? (() => { const pv = st.world.provinces[s.province]; const seat = st.world.settlements[pv.seat]; return `<dt>Province</dt><dd>${esc(pv.name)}${pv.seat === s.id ? ' (seat of government)' : `, governed from <a class="link" data-city="${seat.id}">${esc(seat.name)}</a>`}${pv.governor ? `; ${esc(pv.title)} ${esc(pv.governor)}` : ` (${esc(pv.title)})`}</dd>`; })() : ''}
    <dt>Wealth</dt><dd>${esc(p.wealth.label)}</dd>
    <dt>Alignment</dt><dd>${esc(p.alignment)}</dd>
    <dt>Trait</dt><dd>${esc(p.trait)}</dd>
    <dt>Countryside</dt><dd>${esc(p.density)}</dd>
    <dt>The land</dt><dd>${esc(lieOfLand(c))}</dd>
    ${farmedRow(s, c)}${treesRow(c)}${quartersRow(c)}
    ${docksText(c) ? `<dt>Waterfront</dt><dd>${esc(docksText(c))}</dd>` : ''}
    ${(() => { const bw = byWater(st.world, s); return bw ? `<dt>${esc(bw.label)}</dt><dd>${esc(bw.text)}</dd>` : ''; })()}
    <dt>Produces</dt><dd>${producesHtml(s, c)}</dd>
    ${s.parent >= 0 ? (() => { const p = st.world.settlements[s.parent]; let top = p; while (top.parent >= 0 && top.tier === 'village') top = st.world.settlements[top.parent]; return p.tier === 'village' ? `<dt>Daughter of</dt><dd><a class="link" data-city="${p.id}">${esc(p.name)}</a>, whose market town is <a class="link" data-city="${top.id}">${esc(top.name)}</a></dd>` : `<dt>Market town</dt><dd><a class="link" data-city="${s.parent}">${esc(p.name)}</a></dd>`; })() : `<dt>Supplied with</dt><dd>${s.supply.map(cap).join(', ')} goods <span class="sub">(cheap here; everything else is imported and dear)</span></dd>`}
    <dt>Faith</dt><dd>${esc(c.god.name)}${c.god.office ? `, ${esc(c.god.office)}` : ''}</dd>
    ${whyHere(s) ? `<dt>Why here</dt><dd>${esc(whyHere(s))}</dd>` : ''}
    <dt>Defenses</dt><dd>${esc(defenceText(c))}</dd>
    ${civicsHtml(c)}
    <dt>Roads</dt><dd>${s.exits.length ? s.exits.map((e) => `${cap(e.kind)}${e.to.length ? ` to ${leadsTo(e.to)}` : e.toNames.length ? ` to ${esc(e.toNames[0])}` : ''}`).join('<br>') : 'None. Only footpaths lead here.'}</dd>
    <dt>Buildings</dt><dd>${c.buildings.length} (${count('house').length + count('hovel').length + count('farmhouse').length} homes${yardsText(c) ? `, ${esc(yardsText(c))}` : ''})</dd>
    ${housingText(c) ? `<dt>Homes</dt><dd>${esc(housingText(c))}</dd>` : ''}
    <dt>${esc(p.dwellers.label)}</dt><dd>${p.dwellers.list.map((r) => `${esc(cap(r.name))} ${r.pct}%`).join(', ')}</dd></dl>
  ${notesHtml(placeKey(st.cityId), s.name)}
  ${guardsHtml(c)}
  ${cultureHtml(s)}
  ${s.villages.length ? `<h3>Villages that feed ${esc(s.name)}</h3><ul class="list">${s.villages.map((v) => st.world.settlements[v]).map((v) => `<li><a data-city="${v.id}">${esc(v.name)}</a> <span class="sub">${v.kind ? `${esc(v.kind)}: ` : ''}${produceList(v)}</span></li>`).join('')}</ul>` : ''}
  ${talkHtml(c)}
  ${companyHtml(s)}
  <h3>Districts</h3>${c.districts.map((d) => `<p><strong>${esc(d.name)}</strong>${st.player && d.trait.key === 'Underworld' ? '' : ` — ${esc(d.trait.key)}: ${esc(d.trait.desc.replace(/[,;\s]+$/, '.'))}`}</p>`).join('')}
  ${notable.length > FOLD ? `<p><button type="button" class="btn secondary" data-act="findb">${icon('lens', 16)} Find a building</button></p>` : ''}
  ${groups.map(([title, list]) => (list.length ? `<h3>${title}${list.length > FOLD ? ` <small>(${list.length})</small>` : ''}</h3>${foldedList(list)}` : '')).join('')}`;
}

// A building's page is the same whether it is picked out on the town's map or gone into:
// from the street it offers the way in, inside it has its floors.
function buildingPreview(b) {
  return buildingPanel(b, b._detail || (b._detail = generateBuilding(b, st.city, st.world)), false);
}

// A length of the plan in the game's feet, and what stands in the room picked out.
const feet = (m) => Math.round(m / 0.3048);
function roomHolds() {
  const T = thingsIn(st.building, st.detail, st.floor, st.selRoom);
  return T.length ? `: ${esc(T.map((t) => (t.n > 1 ? `${t.name} (${t.n})` : t.name)).join(', '))}` : '';
}

function buildingPanel(b = st.building, d = st.detail, inside = true) {
  const c = st.city;
  const trust = currentTrust();
  const est = b.est && ESTABLISHMENTS[b.est] && (ESTABLISHMENTS[b.est].label || ESTABLISHMENTS[b.est].labelKey) ? ESTABLISHMENTS[b.est] : null;
  // (Its barn or stable, if it has one: places/city.js.)
  const yard = c.buildings.filter((o) => o.beside === b.id);
  let html = `<h2>${signOf(b)} ${esc(d.name)}</h2><div class="sub">${b.type === 'shop' ? esc(b.shop) : esc(d.label || b.label || TYPES[b.type].label)} · ${esc(c.districts[b.district].name)}, ${esc(c.settlement.name)}</div>
  <dl class="stats">
    <dt>Kept by</dt><dd>${esc(b.owner || d.people[0]?.name || 'nobody')}</dd>
    ${b.beside != null && c.buildings[b.beside] ? `<dt>Belongs to</dt><dd><a class="link" data-b="${b.beside}">${esc(c.buildings[b.beside].name)}</a></dd>` : ''}
    ${yard.length ? `<dt>In its yard</dt><dd>${yard.map((o) => `<a class="link" data-b="${o.id}">${esc(o.name)}</a>`).join(', ')}</dd>` : ''}
    <dt>Quarter</dt><dd>${esc(standsText(b))}</dd>
    <dt>Size</dt><dd>${esc(d.size)}</dd>
    <dt>Storeys</dt><dd>${d.floors.filter((f) => f.name !== 'Cellar').length}${d.floors.some((f) => f.name === 'Cellar') ? ', and a cellar' : ''}</dd>
    <dt>People</dt><dd>${d.people.length}${d.garrison ? `, and ${d.garrison} soldiers` : ''}</dd>
    ${d.menu ? `<dt>Inside now</dt><dd>about ${d.patrons} patrons</dd>` : ''}
    ${d.shop ? `<dt>Goods</dt><dd>${esc(d.shop.quality)} quality</dd>` : ''}
  </dl>
  ${inside ? `<div class="tabs">${d.floors.map((f, k) => `<button data-floor="${k}" class="${k === st.floor ? 'on' : ''}">${esc(f.name)}</button>`).join('')}</div>` : ''}
  ${inside ? `<button class="btn secondary" data-act="back">← Back to ${esc(c.settlement.name)}</button>` : `<button class="btn" data-b="${b.id}">Go inside →</button><button class="btn secondary" data-act="deselect" title="Back to ${esc(c.settlement.name)}">← <span class="full">${esc(c.settlement.name)}</span><span class="brief">Back</span></button>`}
  ${est ? `<p class="sub">${esc(est.desc)}</p>` : ''}
  ${inside && st.selRoom ? `<p><strong>Selected:</strong> ${esc(st.selRoom.label)} ${st.selRoom.kind === 'sector' ? '' : `(${feet(st.selRoom.w)} × ${feet(st.selRoom.h)} feet)`}${roomHolds()}</p>` : ''}
  ${d.atmosphere ? `<p class="flavor">${esc(d.atmosphere)}</p>` : ''}
  <p>${esc(d.desc)}</p>
  ${b.secret && !st.player ? `<p class="sub"><strong>For the GM:</strong> ${esc(b.secret)}</p>` : ''}
  ${notesHtml(placeKey(st.cityId, b.id), b.name)}`;
  if (d.menu) {
    html += `<h3>Menu</h3><p><strong>Today's special:</strong> ${esc(d.menu.special)}</p>
    ${trust && trust.level >= 3 ? `<p class="sub">Strangers' prices (×${trust.mult}).</p>` : ''}
    <p><strong>Food</strong></p>${priceTable(d.menu.food, false, trust)}<p><strong>Drink</strong></p>${priceTable(d.menu.drinks, false, trust)}
    <p><strong>${b.type === 'inn' ? 'Lodging' : 'Rooms'}</strong></p>${priceTable(trust && !trust.rooms ? d.menu.rooms.map((r) => ({ ...r, price: r.price * 2 })) : d.menu.rooms, false, trust)}
    <p class="sub">About ${d.patrons} patrons inside right now.${trust && trust.level >= 3 ? ' Conversation drops when you walk in.' : ''}</p>
    <h3>${esc(STORIES.words.bar)}</h3><ul class="talk">${barTalk(st.world, st.city, b).map(rumourHtml).join('')}</ul>
    <h3>Talk at the bar</h3><ul>${d.gossip.map((g) => `<li>${esc(g)}</li>`).join('')}</ul>`;
  }
  if (d.shop) {
    html += `<h3>${signSvg(d.shop.icon)} ${esc(d.shop.kind)} — for sale</h3><p class="sub">${esc(d.shop.quality)} quality · prices ${d.shop.markup > 1.05 ? 'a little above' : d.shop.markup < 0.97 ? 'a little below' : 'around'} the going rate</p>${trust && trust.level >= 3 ? `<p class="sub">Strangers' prices (×${trust.mult})${trust.arms ? '' : '. Arms are not sold to foreigners'}.</p>` : ''}${(() => {
      const credit = st.home === c.settlement.id && companyBgs().some((x) => x.bg.kind === 'merchant' && x.bg.bid === b.id);
      return (credit ? '<p class="sub">Your patron\'s shop: credit given, 15% off.</p>' : '') + priceTable(d.shop.items, true, trust && credit ? { ...trust, mult: trust.mult * 0.85 } : trust);
    })()}`;
  }
  html += `<h3>People</h3><ul>${d.people.map((p) => `<li><strong>${esc(p.name)}</strong>, ${esc(p.role)}, ${esc(p.stage || '')}${st.player ? '' : ` — ${esc(p.trait)}`}</li>`).join('')}</ul>`;
  if (d.sharing) html += `<p>${esc(d.sharing.text)}</p>`;
  if (d.garrison) html += `<p>Garrison: ${d.garrison} soldiers.</p>`;
  html += patronHtml(b);
  if (d.trouble && !st.player) html += `<h3>Trouble in the house</h3><p>${esc(d.trouble)}</p>`;
  return html;
}

// A page of the book, from a panel's text. Its title, the short particulars and the
// buttons go into the block beside the map. The long particulars and every section go
// underneath, set as pages: each page is two columns about as tall as the panel shows,
// so that reading runs down one column and then the next, and never from the foot of a
// long column back up to the head of the other. A list too long for a page is carried
// over to the next under the same heading.
function layoutSheet(html) {
  const t = document.createElement('template');
  t.innerHTML = html;
  const root = t.content, take = (sel) => { const el = root.querySelector(sel); if (el) el.remove(); return el; };
  take('.drawerx');
  const h2 = take('h2'), sub = take('.sub'), dl = take('dl.stats'), tabs = take('.tabs');
  const buttons = [...root.children].filter((el) => el.matches('button.btn'));
  buttons.forEach((el) => el.remove());
  const short = [], long = [];
  if (dl) for (const dt of dl.querySelectorAll(':scope > dt')) {
    const dd = dt.nextElementSibling;
    if (!dd || dd.tagName !== 'DD') continue;
    (dd.textContent.trim().length <= 46 ? short : long).push([dt.innerHTML, dd.innerHTML]);
  }
  statsEl.innerHTML = `<div class="statblock">${h2 ? `<h2>${h2.innerHTML}</h2>` : ''}${sub ? `<div class="sub">${sub.innerHTML}</div>` : ''}
    ${tabs ? tabs.outerHTML : ''}<hr>
    ${short.map(([k, v]) => `<p><b>${k}</b> ${v}</p>`).join('')}
    ${buttons.length ? `<hr><div class="acts">${buttons.map((el) => el.outerHTML).join('')}</div>` : ''}</div>`;
  statsEl.scrollTop = 0;
  // The sections: what comes before the first heading, then one for each heading.
  const groups = [];
  let cur = [];
  for (const node of [...root.childNodes]) {
    if (node.nodeType === 3 && !node.textContent.trim()) continue;
    if (node.nodeType === 1 && node.tagName === 'H3') { if (cur.length) groups.push(cur); cur = [node]; } else cur.push(node);
  }
  if (cur.length) groups.push(cur);
  const sections = [];
  groups.forEach((nodes, k) => {
    const sec = document.createElement('section');
    sec.append(...nodes);
    if (k === 0 && nodes[0].tagName !== 'H3') {
      // (The page opens with a great first letter, on its first paragraph that is not a notice in a box.)
      sec.className = 'intro';
      const lead = sec.querySelector(':scope > p:not(.trust):not(.flavor):not(.job)');
      if (lead) lead.classList.add('lead');
    }
    sections.push(sec);
    if (k === 0 && long.length) {
      const more = document.createElement('section');
      more.innerHTML = `<h3>In particular</h3><dl class="stats">${long.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl>`;
      sections.push(more);
    }
  });
  // Each is measured at the width of one column, block by block (a paragraph, a table's
  // row, an entry of a list)...
  const rule = document.createElement('div');
  rule.className = 'page measure';
  panel.textContent = '';
  panel.append(rule);
  rule.append(...sections);
  // (On a phone there are no pages to turn: everything runs down one column.)
  if (matchMedia('(max-width: 760px)').matches) {
    rule.className = 'page one';
    mainEl.scrollTop = 0;
    return;
  }
  const style = getComputedStyle(panel), tall = Math.max(220, panel.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)), room = tall * 2 * 0.92;
  const label = (el) => el.tagName === 'H3' || (el.tagName === 'P' && el.children.length === 1 && el.firstElementChild.tagName === 'STRONG' && el.textContent.trim() === el.firstElementChild.textContent.trim());
  const flows = sections.map((sec) => {
    const blocks = [];
    for (const el of [...sec.children]) {
      // (A long list, table or run of particulars can be cut between its entries: each
      // entry is a block of its own, and a particular's name stays with what it says.)
      let rows = el.tagName === 'UL' || el.tagName === 'OL' ? [...el.children].map((li) => [li]) : el.tagName === 'TABLE' ? [...el.rows].map((tr) => [tr]) : [];
      if (el.tagName === 'DL') { rows = []; for (const c of el.children) { if (c.tagName === 'DT' || !rows.length) rows.push([c]); else rows[rows.length - 1].push(c); } }
      if (rows.length >= (el.tagName === 'DL' ? 3 : 6)) for (const els of rows) blocks.push({ els, of: el }); else blocks.push({ els: [el], of: null, label: label(el) });
    }
    const tops = blocks.map((b) => b.els[0].getBoundingClientRect().top), end = sec.getBoundingClientRect().bottom + 14;
    blocks.forEach((b, k) => { b.h = (k + 1 < blocks.length ? tops[k + 1] : end) - tops[k]; });
    return { sec, blocks, h: blocks.reduce((a, b) => a + b.h, 0) };
  });
  // ...and they are dealt out on to pages. A section that will not fit in what is left of
  // a page is cut there, between two blocks, and carried over under the same heading.
  const pages = [];
  let page = null, used = 0;
  const turn = () => { page = document.createElement('div'); page.className = 'page'; pages.push(page); used = 0; };
  const set = (sec, h) => { if (h > tall) sec.classList.add('long'); page.append(sec); used += h; }; // (a long one may run from one column into the next)
  turn();
  for (const { sec, blocks, h } of flows) {
    if (used + h <= room) { set(sec, h); continue; }
    if (h <= room && used > room * 0.5) { turn(); set(sec, h); continue; }
    const head = sec.querySelector(':scope > h3');
    let rest = blocks, first = true;
    while (rest.length) {
      if (used > 0 && room - used < room * 0.25) turn();
      let n = 0, sum = first ? 0 : 30;
      while (n < rest.length && (sum + rest[n].h <= room - used || (n === 0 && used === 0))) sum += rest[n++].h;
      while (n > 1 && n < rest.length && rest[n - 1].label) sum -= rest[--n].h; // (a heading is not left at the foot)
      if (n === 0 || (n < rest.length && rest.slice(0, n).every((b) => b.label))) {
        // (Nothing but headings would fit: on to a fresh page; and on a fresh page a
        // heading takes what it heads with it, however long that is.)
        if (used > 0) { turn(); continue; }
        n = Math.max(1, n);
        while (n < rest.length && rest[n - 1].label) n++;
        sum = (first ? 0 : 30) + rest.slice(0, n).reduce((a, b) => a + b.h, 0);
      }
      if (first && n >= rest.length) { set(sec, sum); break; }
      const part = first ? sec : document.createElement('section'), taken = rest.slice(0, n);
      if (first) {
        // (What is carried over is taken out of it, and comes back in the parts that follow.)
        for (const b of rest.slice(n)) for (const e of b.els) e.remove();
        for (const el of [...sec.children]) if (!el.children.length && !el.textContent.trim() && el.tagName !== 'HR') el.remove(); // (a list left empty)
      } else {
        if (head) { const again = head.cloneNode(true); again.insertAdjacentHTML('beforeend', ' <small>(continued)</small>'); part.append(again); }
        let shell = null, of = null;
        for (const b of taken) {
          if (!b.of) { part.append(...b.els); of = null; continue; }
          if (b.of !== of) {
            of = b.of; shell = of.cloneNode(false);
            if (of.tagName === 'TABLE') { part.append(shell); const body = document.createElement('tbody'); shell.append(body); shell = body; } else part.append(shell);
          }
          shell.append(...b.els);
        }
      }
      set(part, sum);
      rest = rest.slice(n); first = false;
      if (rest.length) turn();
    }
  }
  panel.textContent = '';
  panel.append(...pages.filter((pg) => pg.children.length));
}

function renderPanel() {
  renderCrumbs();
  setLayout();
  syncDrawer();
  let html;
  if (st.view === 'world') html = st.route ? routePanel() : st.selHex >= 0 ? (deep() ? hexDetailPanel() : hexPanel(st.selHex)) + notesHtml(st.selHex) : worldPanel();
  else if (st.view === 'city') html = st.selBuilding ? buildingPreview(st.selBuilding) : st.city.settlement.synthetic ? placePanel() : cityPanel();
  else html = buildingPanel();
  // (The gazetteer is written only while it is open: shut, the map has the page.)
  if (st.view !== 'world') layoutSheet(html); else if (document.body.classList.contains('drawer')) panel.innerHTML = html; else panel.textContent = '';
  panel.scrollTop = 0;
  renderCard();
  syncTools();
}

// ---- The card of what has been picked on the map of the world ---------------------------
// A small sheet beside the town (or the village, the farm, the ruin, the hex) that has been
// picked: its name, what it is, and the way in. The way into a town is there at once, on
// the map, and not to be looked for in the book.
const card = document.getElementById('card');
let cardAt = null, cardBox = null; // where on the map it belongs, and how big it is
function cardHtml() {
  if (st.view !== 'world' || st.routeMode || st.route || st.selHex < 0) return null;
  const w = st.world, i = st.selHex, h = w.hexes[i], lvl = knowLevel(knownOf(h)), open = document.body.classList.contains('drawer');
  const shut = `<button type="button" class="cardx" data-act="unpick" title="Let it go">${icon('close', 14)}</button>`;
  const more = open ? '' : `<button type="button" class="btn small secondary" data-act="more">More</button>`;
  const code = `${String(h.col).padStart(2, '0')}${String(h.row).padStart(2, '0')}`;
  if (deep() && st.hexSel) {
    const it = st.hexSel, at = itemAt(it);
    if (it.kind === 'main') { const s = w.settlements[it.sid]; return { at, html: `${shut}<b>${esc(s.name)}</b><div class="sub">${esc(placeKind(s))} · pop. ${fmtPop(s.pop)}</div><div class="acts"><button type="button" class="btn small" data-city="${s.id}">Enter ${icon('enter', 14)}</button>${more}</div>` }; }
    if (PLACE_WORDS[it.kind]) { const name = nameHexPlace(it); return { at, html: `${shut}<b>${esc(name)}</b><div class="sub">${cap(PLACE_WORDS[it.kind])}</div><div class="acts"><button type="button" class="btn small" data-act="enterplace" data-d="${it.d}" data-idx="${it.idx}">Walk in ${icon('enter', 14)}</button>${more}</div>` }; }
    const name = it.kind === 'ruin' ? `Ruins of ${w.ruins[it.ruin].name}` : it.kind === 'feature' && !st.player ? it.data[0] : it.kind === 'landmark' ? it.data : null;
    return name && !open ? { at, html: `${shut}<b>${esc(name)}</b><div class="acts">${more}</div>` } : null;
  }
  if (h.settlement >= 0 && lvl < 3) {
    const s = w.settlements[h.settlement];
    return { at: { x: s.x ?? h.x, y: s.y ?? h.y }, html: `${shut}<b>${esc(s.name)}${lvl >= 2 ? '?' : ''}</b><div class="sub">${lvl >= 2 ? 'Spoken of by travellers' : `${esc(placeKind(s))} · pop. ${fmtPop(s.pop)}`}</div><div class="acts"><button type="button" class="btn small" data-city="${s.id}">Enter ${icon('enter', 14)}</button>${more}</div>` };
  }
  // (A hex with no place in it has a card only while the book is shut.)
  if (open) return null;
  const realm = h.realm >= 0 && lvl < 2 ? w.realms[h.realm] : null;
  return { at: { x: h.x, y: h.y }, html: `${shut}<b>Hex ${code}</b><div class="sub">${lvl >= 3 ? 'Unknown' : esc(landName(h))}${realm ? ` · ${esc(realm.name)}` : ''}</div><div class="acts">${!h.water && !deep() && lvl < 3 ? `<button type="button" class="btn small" data-act="openhex">Zoom in ${icon('enter', 14)}</button>` : ''}${more}</div>` };
}
function renderCard() {
  const c = st.world ? cardHtml() : null;
  if (!c) { card.hidden = true; cardAt = null; return; }
  card.innerHTML = c.html; card.hidden = false; cardAt = c.at;
  cardBox = { w: card.offsetWidth, h: card.offsetHeight };
  placeCard();
}
// (It keeps beside its place as the map is moved, and steps aside at the page's edge.)
function placeCard() {
  if (!cardAt || card.hidden && !cardBox) return;
  const sx = (cardAt.x - st.cam.x) * st.cam.s + W / 2, sy = (cardAt.y - st.cam.y) * st.cam.s + H / 2;
  const off = sx < -10 || sy < -10 || sx > W + 10 || sy > H + 10;
  card.hidden = off;
  if (off) return;
  const gap = 26, right = sx + gap + cardBox.w <= W - 12, left = sx - gap - cardBox.w >= 12;
  const x = right ? sx + gap : left ? sx - gap - cardBox.w : Math.max(12, Math.min(W - cardBox.w - 12, sx - cardBox.w / 2));
  const y = right || left ? Math.max(12, Math.min(H - cardBox.h - 12, sy - cardBox.h / 2)) : (sy + gap + cardBox.h <= H - 12 ? sy + gap : sy - gap - cardBox.h);
  card.style.left = `${Math.round(x)}px`; card.style.top = `${Math.round(y)}px`;
  card.dataset.ax = Math.round(sx); card.dataset.ay = Math.round(sy); // (where on the map what it belongs to is)
}

const onSheetClick = (e) => {
  const t = e.target.closest('[data-city],[data-gohex],[data-b],[data-floor],[data-act]');
  if (!t) return;
  if (t.dataset.city !== undefined) { goCity(+t.dataset.city); return; }
  if (t.dataset.gohex !== undefined) { const h = st.world.hexes[+t.dataset.gohex]; if (h) { st.cam = { ...st.cam, x: h.x, y: h.y }; goHex(h.i); } return; }
  if (t.dataset.b !== undefined) {
    const b = st.city.buildings[+t.dataset.b];
    if (st.selBuilding === b || t.classList.contains('btn')) goBuilding(b.id);
    else { st.selBuilding = b; centerOnBuilding(b); renderPanel(); }
    return;
  }
  if (t.dataset.floor !== undefined) { st.floor = +t.dataset.floor; st.selRoom = null; renderPanel(); requestDraw(); return; }
  const act = t.dataset.act;
  if (act === 'findb') { $('findBtn').onclick(); return; }
  if (act === 'closedrawer') { st.routeTold = false; setDrawer('closed'); return; }
  if (act === 'more') { setDrawer('open'); return; }
  if (act === 'unpick') { st.selHex = -1; st.hexSel = null; writeHash(false); renderPanel(); requestDraw(); return; }
  if (act === 'home') {
    const nh = st.view === 'world' ? st.world.hexes[st.selHex].settlement : st.city.settlement.id;
    if (nh !== st.home) st.company = [];
    st.home = nh;
    saveCompany();
    try { localStorage.setItem(`home:${st.seed}`, st.home); } catch (e) { /* ignore */ }
    writeHash(false); renderPanel(); requestDraw();
  }
  if (act === 'roll') {
    const ex = exploreHex(st.world, st.world.hexes[st.selHex]);
    const d = [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)];
    lastRoll = { hex: st.selHex, dice: d, total: d[0] + d[1] + ex.mod };
    const top = panel.scrollTop;
    renderPanel();
    panel.scrollTop = top;
    return;
  }
  if (act === 'openhex') { goHex(st.selHex); return; }
  if (act === 'clearroute') { st.route = null; renderPanel(); requestDraw(); return; }
  if (act === 'tohex') { goHex(st.city.settlement.hex); return; }
  if (act === 'enterplace') { goCity(`d${+t.dataset.d}:${+t.dataset.idx}`); return; }
  if (act === 'remove') {
    st.company.splice(+t.dataset.k, 1);
    saveCompany(); renderPanel();
  }
  if (act === 'deselect') { st.selBuilding = null; renderPanel(); requestDraw(); }
  if (act === 'back') history.length > 1 && location.hash.includes('b=') ? history.back() : goCity(st.cityId);
};
panel.addEventListener('click', onSheetClick);
statsEl.addEventListener('click', onSheetClick);
card.addEventListener('click', onSheetClick);

function saveCompany() {
  try {
    localStorage.setItem(`company:${st.seed}`, st.company.map((m) => `${m.name}~${m.bg}`).join('|'));
    localStorage.setItem(`home:${st.seed}`, st.home);
  } catch (e) { /* storage unavailable */ }
  writeHash(false);
}
panel.addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target;
  const name = f.n.value.trim().replace(/[~|]/g, '');
  if (!name) return;
  st.company.push({ name, bg: f.bg.value });
  saveCompany(); renderPanel();
  const job = panel.querySelector('.member:last-of-type');
  if (job) job.scrollIntoView({ block: 'center' });
});

function centerOnBuilding(b) {
  st.cam.x = b.cx; st.cam.y = b.cy;
  st.cam.s = Math.max(st.cam.s, st.fitS * 3.5);
  requestDraw();
}

// ---------- input ----------
function tap(sx, sy) {
  const p = toWorld(sx, sy);
  tip.hidden = true; // (what is picked says what it is: the label under the pointer has done its work)
  if (st.view === 'world' && st.routeMode) {
    const i = hexAt(p.x, p.y);
    if (i < 0 || st.world.hexes[i].water) { flash('Pick a hex on land'); return; }
    if (st.routeStart < 0) { st.routeStart = i; requestDraw(); return; }
    st.route = findRoute(st.world, st.routeStart, i);
    st.routeMode = false; st.routeEnd = i; st.routeTold = !!st.route;
    if (!st.route) flash('No way there on foot');
    renderPanel(); requestDraw();
    return;
  }
  if (st.view === 'world' && deep()) {
    // Close up: the place under the finger, in whichever district it lies; and the hex
    // that lies over the spot, for pointing at it.
    const i = hexAt(p.x, p.y), d = DG().at(p.x, p.y);
    if (i < 0) return;
    const hm = d >= 0 ? landData(d).hm : null;
    const it = hm ? countryHit(hm, (p.x - hm.x) * MI, (p.y - hm.y) * MI, MI / st.cam.s, st.player) : null;
    // (A town that already has its card, whether it was picked here or found by name, is gone into by the next tap on it.)
    if (it && st.selHex === i && it.kind === 'main' && (it === st.hexSel || !st.hexSel)) { goCity(it.sid); return; }
    if (it && it === st.hexSel && st.selHex === i && it.idx != null) { goCity(`d${it.d}:${it.idx}`); return; }
    st.selHex = i; st.hexSel = it;
    if (it && it.idx != null) nameHexPlace(it);
    writeHash(false); renderPanel();
  } else if (st.view === 'world') {
    // A town's mark is picked for its town, wherever in its hex the mark stands; anywhere
    // else it is the hex under the finger. A town already picked is gone into by a second
    // tap, as a building is; a bare hex is let go by one.
    const t = townAt(p), i = t ? t.hex : hexAt(p.x, p.y);
    if (i >= 0 && i === st.selHex && townOf(i)) { goCity(townOf(i).id); return; }
    st.selHex = i === st.selHex ? -1 : i; st.hexSel = null;
    writeHash(false); renderPanel();
  } else if (st.view === 'city') {
    const b = cityHit(st.city, p.x, p.y);
    if (b && b === st.selBuilding) { goBuilding(b.id); return; }
    st.selBuilding = b;
    renderPanel();
  } else {
    st.selRoom = roomHit(st.detail, st.floor, p.x, p.y);
    renderPanel();
  }
  requestDraw();
}

// The town whose mark on the map of the world lies under a point, if one does: the marks
// that are drawn at this zoom, and the nearest of them within a finger's width.
function townAt(p) {
  if (st.view !== 'world' || deep()) return null;
  const s = st.cam.s, showVillages = s > st.fitS * 2, showTowns = s > st.fitS * 1.1, reach = 15 / s;
  let best = null, bd = reach;
  for (const t of st.world.settlements) {
    const h = st.world.hexes[t.hex];
    if (knownOf(h) < 0.15 || (t.tier === 'village' && !showVillages && s < st.fitS * 1.4)) continue;
    if (!(t.tier === 'capital' || t.tier === 'city' || showTowns || showVillages)) continue;
    const d = Math.hypot((t.x ?? h.x) - p.x, (t.y ?? h.y) - p.y);
    if (d < bd) { bd = d; best = t; }
  }
  return best;
}
// The town of a hex, where the map knows of one.
const townOf = (i) => { const h = st.world.hexes[i]; return h && h.settlement >= 0 && knowLevel(knownOf(h)) < 3 ? st.world.settlements[h.settlement] : null; };

const ptrs = new Map();
let moved = 0, pinch = null, eaten = false;
canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  ptrs.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
  // (A touch that shut an open sheet did that and nothing more.)
  if (ptrs.size === 1) { moved = 0; eaten = shutBy; shutBy = false; }
  if (ptrs.size === 2) {
    const [a, b] = [...ptrs.values()];
    pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, s: st.cam.s };
    moved = 99;
  }
});
canvas.addEventListener('pointermove', (e) => {
  const p = ptrs.get(e.pointerId);
  if (!p) return;
  const nx = e.offsetX, ny = e.offsetY;
  if (ptrs.size === 1) {
    st.cam.x -= (nx - p.x) / st.cam.s; st.cam.y -= (ny - p.y) / st.cam.s; movedAt = performance.now();
    moved += Math.abs(nx - p.x) + Math.abs(ny - p.y);
    if (moved > 24) mapMoved();
  }
  p.x = nx; p.y = ny;
  if (ptrs.size === 2 && pinch) {
    const [a, b] = [...ptrs.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y), want = (pinch.s * d) / pinch.d, [lo, hi] = limits();
    // Pinching on well past the end of a level steps to the next one, like the + and −
    // buttons: out of a building into its town, out of a town onto the map, and back in.
    // One step for each pinch.
    const step = pinch.stepped ? 0 : want < lo * 0.6 && st.view !== 'world' ? -1 : want > hi * 1.7 && st.view !== 'building' ? 1 : 0;
    if (step) {
      if (step < 0) zoomOutOf(); else zoomInto();
      pinch = { d, s: st.cam.s, stepped: true };
    } else zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, want / st.cam.s);
  }
  requestDraw();
});
const up = (e) => {
  if (!ptrs.has(e.pointerId)) return;
  if (ptrs.size === 1 && moved < 8 && e.type === 'pointerup' && !eaten) tap(e.offsetX, e.offsetY);
  ptrs.delete(e.pointerId);
  if (ptrs.size < 2) pinch = null;
};
canvas.addEventListener('pointerup', up);
canvas.addEventListener('pointercancel', up);
// The wheel does the same: keep turning at the end of a level and it steps to the next.
let wheelPush = 0, wheelAt = 0, wheelRest = 0;
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  const [lo, hi] = limits(), out = e.deltaY > 0, now = performance.now();
  const atEnd = out ? st.cam.s <= lo * 1.001 : st.cam.s >= hi * 0.999;
  if (now - wheelAt > 600) wheelPush = 0;
  wheelAt = now;
  if (atEnd && (out ? st.view !== 'world' : st.view !== 'building')) {
    if (now < wheelRest) return; // just stepped: let the wheel settle
    wheelPush += Math.abs(e.deltaY);
    if (wheelPush > 500) { wheelPush = 0; wheelRest = now + 700; if (out) zoomOutOf(); else zoomInto(); }
    return;
  }
  wheelPush = 0;
  if (now < wheelRest) return;
  zoomAt(e.offsetX, e.offsetY, Math.exp(-e.deltaY * 0.0015));
}, { passive: false });
// Twice in quick succession on a town goes straight into it (the second of the two has
// done so already, as a second tap does); anywhere else it brings the map closer.
canvas.addEventListener('dblclick', (e) => {
  if (performance.now() - st.navAt < 700) return;
  const p = toWorld(e.offsetX, e.offsetY);
  if (st.view === 'world' && !st.routeMode && !deep()) { const t = townAt(p) || townOf(hexAt(p.x, p.y)); if (t) { goCity(t.id); return; } }
  zoomAt(e.offsetX, e.offsetY, 2);
});

document.getElementById('zoomIn').onclick = () => stepZoom(1);
document.getElementById('zoomOut').onclick = () => stepZoom(-1);

// The + and - buttons run on through the levels: past a level's closest zoom you go into
// whatever is at the middle of the screen; past its farthest you come out onto the same
// spot one level up.
let flashing = 0;
function flash(text) { hint.textContent = text; hint.classList.add('flash'); hint.classList.remove('gone'); clearTimeout(flashing); flashing = setTimeout(() => { hint.classList.remove('flash'); hint.textContent = ''; updateHint(); }, 1800); }
function stepZoom(dir) {
  const [lo, hi] = limits();
  const f = dir > 0 ? 1.6 : 1 / 1.6;
  const atEnd = dir > 0 ? st.cam.s >= hi * 0.999 : st.cam.s <= lo * 1.001;
  if (!atEnd) { zoomAt(W / 2, H / 2, f); return; }
  if (dir > 0) zoomInto(); else zoomOutOf();
}
function zoomInto() {
  const c = { x: st.cam.x, y: st.cam.y };
  if (st.view === 'world') {
    // As close as the map goes. It stays a map: a town is gone into only by its button
    // ("Enter ..." in the panel, after tapping it), never by zooming.
    flash('This is as close as the map goes · tap a town, then Enter to go in');
  } else if (st.view === 'city') {
    let best = null, bd = 40;
    for (const b of st.city.buildings) { const d = Math.hypot(b.cx - c.x, b.cy - c.y); if (d < bd) { bd = d; best = b; } }
    if (!best) { flash('Centre a building to go inside'); return; }
    goBuilding(best.id);
  } else flash('This is as close as it gets');
}
function zoomOutOf() {
  if (st.view === 'building') {
    const b = st.building;
    goCity(st.cityId);
    st.cam = { x: b.cx, y: b.cy, s: limits()[1] * 0.95 }; st.selBuilding = b; renderPanel(); requestDraw();
  } else if (st.view === 'city') {
    // Back onto the continent map, over the same spot, as close as it goes.
    const s = st.city.settlement, c = { x: st.cam.x, y: st.cam.y };
    const h = landData(districtOf(s)).hm, it = s.synthetic ? s.hexItem : placeItem(h, s);
    const u = (it ? it.x : 0) + c.x / M_PER_MI, v = (it ? it.y : 0) + c.y / M_PER_MI;
    goWorld();
    st.selHex = s.hex; st.hexSel = it || null;
    st.cam = { x: h.x + u / MI, y: h.y + v / MI, s: limits()[1] * 0.95 };
    writeHash(false); renderPanel(); requestDraw();
  } else flash('This is the whole known world');
}
document.getElementById('zoomFit').onclick = () => { closeAll(); fit(); requestDraw(); };
// ---------- map tools ----------
function loadLayers() {
  const def = { political: false, culture: false, fog: true, squares: false, things: true, names: true, roads: true, borders: true, grid: true, labels: true, trust: false, rings: false, colour: false, air: false };
  let L = def;
  try { L = { ...def, ...JSON.parse(localStorage.getItem('layers') || '{}') }; } catch (e) { /* keep the defaults */ }
  // The map is drawn in ink on parchment unless colour has been asked for.
  theme.ink = !L.colour;
  document.body.classList.toggle('ink', theme.ink);
  // (The map key is styled by the page: it takes its inks from the same table as the map.)
  for (const [name, value] of Object.entries(cssVars())) document.documentElement.style.setProperty(name, value);
  return L;
}
// (The home and the company as they are kept here, after a file of notes has been brought back.)
const readCompany = (co) => (co ? co.split('|').filter(Boolean).map((x) => { const [name, bg] = x.split('~'); return { name, bg }; }) : []);
function restoreCompany() {
  try {
    const home = localStorage.getItem(`home:${st.seed}`);
    st.home = home !== null && st.world.settlements[+home] ? +home : -1;
    st.company = readCompany(localStorage.getItem(`company:${st.seed}`));
  } catch (e) { /* ignore */ }
}
function loadNotes(seed) {
  const set = new Set();
  // (A note on a town, or on a house in it, marks the hex the town stands in.)
  try { for (let k = 0; k < localStorage.length; k++) { const key = localStorage.key(k), pre = `note:${seed}:`; if (key.startsWith(pre) && localStorage.getItem(key).trim()) { const h = hexOf(key.slice(pre.length), st.world, DG); if (h >= 0) set.add(h); } } } catch (e) { /* ignore */ }
  return set;
}
function overlayOpts() {
  const L = st.layers, home = st.home >= 0 ? st.world.settlements[st.home] : null;
  if (home && L.trust && st._trustFor !== st.home) { st._trust = trustMap(st.world, st.home); st._trustFor = st.home; }
  if (home && L.rings && st._daysFor !== st.home) { st._days = travelDays(st.world, home.hex); st._daysFor = st.home; }
  return { fitS: st.fitS, trust: home && L.trust ? st._trust : null, days: home && L.rings ? st._days : null, route: st.route, routeStart: st.routeMode ? st.routeStart : -1, notes: st.player ? new Set() : st.notes };
}
const pop = document.getElementById('pop'), tip = document.getElementById('tip'), toolsEl = document.getElementById('tools'), menu = document.getElementById('menu'), menuBtn = document.getElementById('menuBtn');
const $ = (id) => document.getElementById(id);
// ---- Sheets that open from a tool ---------------------------------------------------------
// One at a time. Each is shut by its cross, by Escape, by its own tool, or by a touch
// anywhere outside it (and that touch does nothing else: it does not also pick a hex).
let popKind = null, shutBy = false;
const setPop = (html) => { pop.innerHTML = `<button type="button" class="popx" data-close title="Close">${icon('close', 16)}</button>${html}`; };
function openPop(kind, html, wide = false) {
  if (popKind === kind && !pop.hidden) { closePop(); return false; }
  closeAll();
  popKind = kind; setPop(html);
  pop.classList.toggle('wide', wide);
  pop.hidden = false; pop.scrollTop = 0;
  syncTools();
  return true;
}
function closePop() { if (pop.hidden) return false; pop.hidden = true; popKind = null; syncTools(); return true; }
function closeMenu() { if (menu.hidden) return false; menu.hidden = true; menuBtn.classList.remove('on'); menuBtn.setAttribute('aria-expanded', 'false'); return true; }
function closeTray() { if (!toolsEl.classList.contains('open')) return false; toolsEl.classList.remove('open'); $('trayBtn').classList.remove('on'); $('trayBtn').setAttribute('aria-expanded', 'false'); return true; }
function closeAll() { const a = closePop(), b = closeMenu(), c = closeTray(); return a || b || c; }
document.addEventListener('pointerdown', (e) => {
  const t = e.target;
  shutBy = false;
  if (!pop.hidden && !pop.contains(t) && !t.closest('#tools, #bigMap')) shutBy = closePop() || shutBy;
  if (!menu.hidden && !menu.contains(t) && !t.closest('#menuBtn')) shutBy = closeMenu() || shutBy;
  if (toolsEl.classList.contains('open') && !t.closest('#tools')) shutBy = closeTray() || shutBy;
}, true);
pop.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) closePop(); });
menu.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) closeMenu(); });
// Escape shuts whatever is open; then gives up a route being planned; then lets go of
// whatever is picked.
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !st.world) return;
  if (closeAll()) return;
  if (st.routeMode) { st.routeMode = false; st.routeStart = -1; renderPanel(); requestDraw(); return; }
  const at = document.activeElement;
  if (at && /^(INPUT|TEXTAREA|SELECT)$/.test(at.tagName)) { at.blur(); return; }
  if (st.view === 'world' && st.route) { st.route = null; renderPanel(); requestDraw(); return; }
  if (st.view === 'world' && st.selHex >= 0) { st.selHex = -1; st.hexSel = null; writeHash(false); renderPanel(); requestDraw(); return; }
  if (st.view === 'city' && st.selBuilding) { st.selBuilding = null; renderPanel(); requestDraw(); return; }
  if (st.view === 'building' && st.selRoom) { st.selRoom = null; renderPanel(); requestDraw(); }
});

// ---- The tools ---------------------------------------------------------------------------
// Only those that belong to what is on the page are shown: the map of the world has its
// layers, its finder, its route and its key; a town has its plan, its own finder and key;
// a building has its floors and the way back to the street. A tool that is in use (its
// sheet open, a route being planned, the plan shown) is inked in.
// The floors of the building from the lowest up (the cellar, the ground floor, those
// above): the floor below the one shown, and the floor above it (-1 where there is none).
function floorSteps() {
  const F = st.detail.floors, level = (k) => (F[k].name === 'Cellar' ? -1 : k), order = F.map((f, k) => k).sort((x, y) => level(x) - level(y)), at = order.indexOf(st.floor);
  return [at > 0 ? order[at - 1] : -1, at >= 0 && at < order.length - 1 ? order[at + 1] : -1];
}
function syncTools() {
  for (const b of toolsEl.querySelectorAll('[data-views]')) b.hidden = !b.dataset.views.split(' ').includes(st.view);
  for (const [id, kind] of [['layers', 'layers'], ['search', 'search'], ['legendBtn', 'legend'], ['findBtn', 'find'], ['townKeyBtn', 'townkey'], ['exportBtn', 'save'], ['helpBtn', 'help']]) $(id).classList.toggle('on', popKind === kind);
  $('routeBtn').classList.toggle('on', st.routeMode || !!st.route);
  const plan = !st.layers.air, pb = $('planBtn');
  if (pb.dataset.shown !== String(plan)) { pb.dataset.shown = String(plan); pb.innerHTML = icon(plan ? 'air' : 'plan'); pb.title = plan ? 'Show the town from the air' : 'Show the town as a drawn plan'; }
  if (st.view === 'building' && st.detail) { const [down, up] = floorSteps(); $('floorUp').disabled = up < 0; $('floorDown').disabled = down < 0; }
  $('layers').title = st.view === 'building' ? 'What the plan shows' : 'Map layers';
  canvas.classList.toggle('routing', st.view === 'world' && st.routeMode);
}
// (On a narrow page the tools past the first two are folded away behind the third.)
$('trayBtn').onclick = () => { const open = !toolsEl.classList.contains('open'); closeAll(); toolsEl.classList.toggle('open', open); $('trayBtn').classList.toggle('on', open); $('trayBtn').setAttribute('aria-expanded', String(open)); };

const LAYER_NAMES = [['colour', 'Painted in full, not ink and wash'], ['air', 'A town as it is seen from the air, not as a map'], ['political', 'Kingdoms (tint)'], ['culture', 'Peoples'], ['roads', 'Roads'], ['borders', 'Borders'], ['grid', 'Hex grid'], ['labels', 'Names'], ['fog', 'Fog where the known world ends'], ['trust', 'How well your company is known'], ['rings', "Days' walk from home"]];
const PLAN_LAYERS = [['squares', 'Squares of 5 feet, for the game'], ['things', 'Furniture'], ['names', 'Names of the rooms']];
const layerRow = ([k, n]) => `<label><input type="checkbox" data-layer="${k}" ${st.layers[k] ? 'checked' : ''}> <span>${n}</span></label>`;
function layersHtml() {
  const noHome = st.home < 0;
  if (st.view === 'building') return `<h3>On the plan</h3>${PLAN_LAYERS.map(layerRow).join('')}`;
  return `<h3>Map layers</h3>${LAYER_NAMES.map(([k, n]) => {
    const needsHome = (k === 'trust' || k === 'rings') && noHome;
    return `<label class="${needsHome ? 'off' : ''}"><input type="checkbox" data-layer="${k}" ${st.layers[k] ? 'checked' : ''} ${needsHome ? 'disabled' : ''}> <span>${n}${needsHome ? ' <small>(set a home town first)</small>' : ''}</span></label>`;
  }).join('')}`;
}
const saveLayers = () => { try { localStorage.setItem('layers', JSON.stringify(st.layers)); } catch (err) { /* ignore */ } };
$('layers').onclick = () => openPop('layers', layersHtml());
pop.addEventListener('change', (e) => {
  const k = e.target.dataset.layer;
  if (!k) return;
  st.layers[k] = e.target.checked;
  if (k === 'political' && e.target.checked) st.layers.culture = false;
  if (k === 'culture' && e.target.checked) st.layers.political = false;
  if (k === 'colour') setInk(!e.target.checked);
  saveLayers();
  // (Cleared of its fog the map is of the whole land, and not only of what is known of it.)
  if (k === 'fog' && st.view === 'world') { fit(); renderPanel(); }
  setPop(popKind === 'save' ? saveHtml() : layersHtml());
  syncTools();
  requestDraw();
});
// Search: places, realms and the named land.
function searchItems() {
  const w = st.world, out = [];
  // (Each where it stands, and with its weight: among names that match alike, the greater place is listed first.)
  const weight = { capital: 6, city: 5, town: 4, fort: 2, village: 1 };
  for (const s of w.settlements) out.push({ s, name: s.name, sub: placeKind(s), x: s.x ?? w.hexes[s.hex].x, y: s.y ?? w.hexes[s.hex].y, hex: s.hex, weight: weight[s.tier] || 1, known: knownOf(w.hexes[s.hex]) >= 0.15 });
  w.realms.forEach((r, k) => { const c = w.settlements[r.capital]; if (c) out.push({ name: r.name, sub: 'realm', x: w.hexes[c.hex].x, y: w.hexes[c.hex].y, hex: c.hex, known: true }); });
  const F = w.features || {};
  for (const [kind, list] of Object.entries(F)) for (const f of list) {
    const pt = f.pts ? f.pts[Math.floor(f.pts.length / 2)] : [f.x, f.y];
    out.push({ name: f.name.replace(/^the /, ''), sub: { rivers: 'river', ranges: 'mountains', forests: 'forest', seas: 'sea', lakes: 'lake' }[kind], x: pt[0], y: pt[1], hex: hexAt(pt[0], pt[1]), known: true });
  }
  // And by what they are (data/marks.json, "finds"): castles, forts, mines, ruins,
  // crossings, harbours, springs, fields of battle.
  const at = (x, y) => { const i = hexAt(x, y); return { x, y, hex: i, known: i >= 0 && knownOf(w.hexes[i]) >= 0.15 }; };
  const ports = new Set((w.seaRoutes || []).flatMap((q) => [q.a, q.b])); // (where ships put in: every waterside place has a landing of some sort)
  const near = (x, y) => { let b = null, bd = Infinity; for (const s of w.settlements) { const d = Math.hypot((s.x ?? 0) - x, (s.y ?? 0) - y); if (d < bd) { bd = d; b = s; } } return b ? b.name : ''; };
  for (const o of out) if (o.s) {
    const s = o.s;
    o.kinds = [holdsKeep(s) && 'castle', s.tier === 'fort' && 'fort', (/mining/.test(s.kind || '') || (s.produce || []).some((p) => PRODUCE[p] && PRODUCE[p].pit)) && 'mine', ports.has(s.id) && 'harbour'].filter(Boolean);
  }
  for (const r of w.ruins) out.push({ name: `Ruins of ${r.name}`, sub: `a lost ${r.kind || 'place'}`, kinds: ['ruin'], ...at(r.x ?? w.hexes[r.hex].x, r.y ?? w.hexes[r.hex].y) });
  for (const c of w.crossings || []) {
    if (!['bridge', 'ferry', 'ford'].includes(c.kind)) continue;
    // (Told by the place it is nearest and, where the river has a name on the map, by that.)
    const river = (F.rivers || []).find((f) => f.pts.some(([x, y]) => Math.hypot(x - c.x, y - c.y) < 4)), by = near(c.x, c.y);
    out.push({ name: `${cap(c.kind)} by ${by}`, sub: `${c.kind === 'bridge' ? (c.stone ? 'stone' : 'timber') : 'crossing'}${river ? `, over the ${river.name.replace(/^the /i, '')}` : ''}`, kinds: [c.kind === 'bridge' ? 'bridge' : 'ferry'], weight: 1 + Math.min(1.9, (c.traffic || 0) / 1500), ...at(c.x, c.y) });
  }
  for (const [x, y] of w.springs || []) out.push({ name: `Spring by ${near(x, y)}`, sub: 'spring', kinds: ['spring'], weight: 0.5, ...at(x, y) });
  for (const b of w.battles || []) out.push({ name: `Field of ${b.place || 'battle'}`, sub: `a battle of ${b.war}`, kinds: ['battle'], ...at(b.at[0], b.at[1]) });
  return out.filter((o) => o.known);
}
// What has been typed, taken apart: a word that is a kind of place (or the beginning of
// one long enough to tell) looks for that kind, and the rest of the words for a name.
function askedFor(v, kinds) {
  if (!kinds) return { kind: null, rest: v };
  const words = v.split(/\s+/).filter(Boolean);
  for (let k = 0; k < words.length; k++) {
    const q = words[k].length > 3 ? words[k].replace(/s$/, '') : words[k], K = kinds.find((x) => x.words.some((t) => t === words[k] || t === q || (q.length >= 4 && t.startsWith(q))));
    if (K) return { kind: K.key, rest: words.filter((_, j) => j !== k).join(' ') };
  }
  return { kind: null, rest: v };
}
// (A finder: a line to type in and what it finds; `pick` is told which was chosen.)
function openFinder(kind, title, placeholder, items, none, pick, kinds = null) {
  // (With kinds to look for, each there is any of is a button of its own: the same as typing it.)
  const has = kinds ? kinds.filter((k) => items.some((o) => o.kinds && o.kinds.includes(k.key))) : [];
  if (!openPop(kind, `<h3>${title}</h3><input type="search" id="q" aria-label="${title}" placeholder="${placeholder}" autocomplete="off">${has.length ? `<div class="tabs finds">${has.map((k) => `<button type="button" data-find="${k.words[0]}">${esc(k.label)}</button>`).join('')}</div>` : ''}<div id="results"></div>`)) return;
  const q = $('q'), results = $('results');
  // (Not on a touch screen, where it would raise the keyboard over the map before anything is asked.)
  if (!matchMedia('(pointer: coarse)').matches) q.focus();
  const show = () => {
    const typed = q.value.trim().toLowerCase();
    // (A place called by such a word, Castle Ghos or Minehead, is found by its name as before.)
    const ask = askedFor(typed, kinds), v = ask.kind ? ask.rest : typed, most = ask.kind ? 60 : 30;
    const of = (o) => !ask.kind || (o.kinds && o.kinds.includes(ask.kind));
    for (const b of pop.querySelectorAll('[data-find]')) b.classList.toggle('on', !!ask.kind && has.find((k) => k.key === ask.kind) === has[[...pop.querySelectorAll('[data-find]')].indexOf(b)]);
    const byName = (o) => !v || o.name.toLowerCase().includes(v) || (o.also && o.also.toLowerCase().includes(v)) || (ask.kind && o.sub.toLowerCase().includes(v));
    const hits = v || ask.kind ? items.filter((o) => (of(o) && byName(o)) || (ask.kind && o.name.toLowerCase().includes(typed))).sort((a, b) => { const pa = a.name.toLowerCase().indexOf(v), pb = b.name.toLowerCase().indexOf(v); return ((b.weight || 3) + (pb === 0 ? 2.5 : 0)) - ((a.weight || 3) + (pa === 0 ? 2.5 : 0)) || (pa + 1 || 99) - (pb + 1 || 99) || (a.name < b.name ? -1 : 1); }).slice(0, most) : items.filter((o) => o.first).slice(0, 30);
    results.innerHTML = hits.map((o) => `<button type="button" class="res" data-k="${items.indexOf(o)}">${o.sign || ''}${esc(o.name)} <small>${esc(o.sub)}</small></button>`).join('') || (typed ? `<p class="sub">${none}</p>` : '');
  };
  q.oninput = show;
  show();
  // (By the keys: Enter takes the first, the arrows go down the list and back up it.)
  q.onkeydown = (e) => { const first = results.querySelector('.res'); if (first && (e.key === 'Enter' || e.key === 'ArrowDown')) { e.preventDefault(); if (e.key === 'Enter') first.click(); else first.focus(); } };
  results.onkeydown = (e) => {
    const at = document.activeElement.closest('.res');
    if (!at || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
    e.preventDefault();
    (e.key === 'ArrowDown' ? at.nextElementSibling || at : at.previousElementSibling || q).focus();
  };
  for (const b of pop.querySelectorAll('[data-find]')) b.onclick = () => { q.value = b.classList.contains('on') ? '' : b.dataset.find; show(); };
  results.onclick = (e) => { const r = e.target.closest('.res'); if (r) { closePop(); pick(items[+r.dataset.k]); } };
}
$('search').onclick = () => openFinder('search', 'Find a place', 'A name, or castle, mine, bridge…', searchItems(), 'Nothing of that name or kind on the known map.', (o) => {
  if (st.view !== 'world') goWorld();
  st.cam.x = o.x; st.cam.y = o.y; st.cam.s = Math.max(st.cam.s, st.fitS * 3);
  st.selHex = o.hex; st.hexSel = null; st.route = null;
  renderPanel(); requestDraw();
}, TABLES.marks.finds.kinds);
// A route is begun with the dividers and given up with them (or with Escape).
$('routeBtn').onclick = () => {
  closeAll();
  if (st.routeMode || st.route) { st.routeMode = false; st.routeStart = -1; st.route = null; hint.classList.remove('flash'); }
  else { st.routeMode = true; st.routeStart = -1; st.route = null; st.selHex = -1; st.hexSel = null; }
  renderPanel(); requestDraw();
};
$('legendBtn').onclick = () => openPop('legend', `<h3>Map key</h3>${legendHtml()}
  <p class="sub">${mapReading()}</p>
  <h4>Town walls</h4>${wallKeyHtml()}
  <h4>How well you are known</h4><div class="trustkey">${TRUST.map((t, k) => `<div><span style="background:${TRUST_COL[k]}"></span>${t.label}</div>`).join('')}</div>
  <p class="sub">Green contour lines mark each day's walk from home, every fifth stronger. The dashed red line is a planned route, with a dot at each day's end.</p>`, true);
// ---- A town's own tools: its plan or the view from the air, its finder, its key.
$('planBtn').onclick = () => { closeAll(); st.layers.air = !st.layers.air; saveLayers(); syncTools(); requestDraw(); };
$('findBtn').onclick = () => {
  const c = st.city, items = c.buildings.filter((b) => b.name).map((b) => {
    const T = TYPES[b.type], kind = b.type === 'shop' ? b.shop : b.label || T.label;
    // (Found by its name, by what its people call its kind, and by the plain word for it: an inn is an inn whatever it is called here.)
    return { b, name: b.name, also: `${kind} ${T.label} ${b.type}`, sub: `${kind} · ${c.districts[b.district] ? c.districts[b.district].name : ''}`, sign: signOf(b) ? `${signOf(b)} ` : '', first: !!(T.icon || b.type === 'shop') && (T.sign || 99) <= 6 };
  }).sort((x, y) => (TYPES[x.b.type].sign || 99) - (TYPES[y.b.type].sign || 99) || x.name.localeCompare(y.name));
  openFinder('find', 'Find a building', 'An inn, a smith, a name…', items, 'No building of that name or kind here.', (o) => { st.selBuilding = o.b; centerOnBuilding(o.b); renderPanel(); });
};
// (The signs on this town's map, each with what it marks and how many of them there are.)
function signKeyHtml() {
  const kinds = new Map();
  for (const b of st.city.buildings) {
    const ic = iconFor(b);
    if (!ic) continue;
    const name = b.type === 'shop' ? b.shop : b.label || TYPES[b.type].label, k = kinds.get(name) || { ic, n: 0, rank: TYPES[b.type].sign || 99 };
    k.n++; kinds.set(name, k);
  }
  const rows = [...kinds].sort((x, y) => x[1].rank - y[1].rank || x[0].localeCompare(y[0]));
  return rows.length ? `<div class="legend land">${rows.map(([name, k]) => `<div><span class="medal">${signSvg(k.ic)}</span>${esc(name)}${k.n > 1 ? ` <small>×${k.n}</small>` : ''}</div>`).join('')}</div>` : '<p class="sub">No building here hangs out a sign.</p>';
}
$('townKeyBtn').onclick = () => openPop('townkey', `<h3>Key to the town</h3>${quarterKeyHtml(st.city)}<h4>Signs</h4>${signKeyHtml()}<h4>Roofs</h4><p class="keynote">Close in, a small square on a roof is a chimney, a bar astride the ridge a smoke louvre, and a dark spot a smoke hole. Forges, ovens, inns and manors always have a chimney; how many homes do is their people’s way of building.</p><h4>Walls</h4>${wallSectionHtml(st.city.wall, st.city.wall && st.city.wall.citadel ? 'The citadel’s wall' : 'This town’s wall')}${wallSectionHtml(st.city.innerWall, 'The old wall')}${wallKeyHtml()}`, true);
// ---- A building's: its floors, and the way back to the street.
const toFloor = (k) => { if (k < 0) return; st.floor = k; st.selRoom = null; renderPanel(); requestDraw(); };
$('floorUp').onclick = () => toFloor(floorSteps()[1]);
$('floorDown').onclick = () => toFloor(floorSteps()[0]);
$('backBtn').onclick = () => { closeAll(); if (history.length > 1 && location.hash.includes('b=')) history.back(); else goCity(st.cityId); };
// ---- How the page is used, said in one small sheet and nowhere else.
const helpRow = (ic, text) => `<div class="helprow">${icon(ic, 18)}<span>${text}</span></div>`;
function helpHtml() {
  if (st.view === 'city') return `<h3>Reading a town</h3>
    <p>Drag to move the map; pinch, scroll or use + and − to bring it closer. Close in, shops and inns hang out their signs.</p>
    <p>Tap a building to see what it is. Tap it again, or <em>Go inside</em>, for its floors, its people and what it sells.</p>
    <h4>The tools</h4>
    ${helpRow('air', 'The town as it is seen from the air, or as a map again.')}
    ${helpRow('lens', 'Find a building by its name or its trade.')}
    ${helpRow('scroll', 'The key: this town’s signs, and the kinds of wall.')}
    ${helpRow('map', 'In the corner: give the map the whole page, or bring the book back.')}
    ${helpRow('save', 'Save a picture: this view, sharper than the page shows it, or the whole town.')}
    <p class="sub">What you write under “Your notes” on a town’s page or a house’s is kept in this browser, and goes into the same file as the rest of your notes.</p>`;
  if (st.view === 'building') return `<h3>Reading a plan</h3>
    <p>Tap a room to see how big it is and what stands in it. The street is at the foot of the plan.</p>
    <h4>The tools</h4>
    ${helpRow('stairsUp', 'Up a floor, and down one.')}
    ${helpRow('layers', 'What the plan shows: the game’s 5-foot squares, the furniture, the names of the rooms.')}
    ${helpRow('save', 'Save this floor as a picture for a virtual tabletop or the printer.')}
    ${helpRow('back', 'Back to the street.')}`;
  return `<h3>Reading the map</h3>
    <p>Drag to move the map; pinch, scroll or use + and − to bring it closer. Closer in, the ${MILES_PER_HEX}-mile hexes appear; closer still, each hex shows its villages, farms and fields.</p>
    <p>Tap a hex to pick it out. Tap a town for its card, then <em>Enter</em> (or tap it again, or double-click it) to walk its streets.</p>
    <p>The <em>Gazetteer</em> at the edge of the map is the book of this world: its realms, peoples and faiths, and what is known of whatever you have picked.</p>
    <h4>The tools</h4>
    ${helpRow('layers', 'Map layers: ink or paint, kingdoms, peoples, roads and names, and the fog where the known world ends; and with a home town set, how well your company is known and how many days’ walk it is from home.')}
    ${helpRow('lens', 'Find a town, a realm, a river or a range by name; or every castle, fort, mine, ruin or bridge.')}
    ${helpRow('dividers', 'Plan a route: tap where it starts, then where it ends. The same tool, or Esc, gives it up.')}
    ${helpRow('scroll', 'The key to the map’s lines and symbols.')}
    ${helpRow('save', 'Save a picture: this view, sharper than the page shows it, or the whole map.')}
    ${helpRow('globe', 'In the top bar: this world’s seed, another seed and how many realms it is to have, or a world left to chance.')}
    <p class="sub">Set a home town on a town’s page to see how far your company’s name carries.</p>`;
}
$('helpBtn').onclick = () => openPop('help', helpHtml(), true);
// ---- Pictures to keep: for a virtual tabletop, a printer, a handout -------------------
// A picture is drawn afresh on a sheet of its own, never copied from the page: this view,
// sharper than a screen is, or the whole of the map; and a floor as a tabletop wants it, a
// whole number of dots to each of the game's squares and nothing round it but whole squares.
const PICTURE = TABLES.marks.picture;
const plainName = (t) => String(t).replace(/[^\p{L}\p{N} _-]/gu, '').replace(/\s+/g, ' ').trim();
function floorPicture() {
  const G = squaresOf(st.building, st.detail, st.floor), nx = Math.round((G.x1 - G.x0) / G.u), ny = Math.round((G.y1 - G.y0) / G.u);
  const dots = PICTURE.squares.find((q) => nx * ny * q * q <= PICTURE.most) || PICTURE.squares[PICTURE.squares.length - 1];
  return { G, nx, ny, dots };
}
function saveHtml() {
  const note = '<p class="sub" id="picWord" role="status"></p>';
  if (st.view === 'building') {
    const { nx, ny, dots } = floorPicture();
    return `<h3>Save this floor</h3>${PLAN_LAYERS.map(layerRow).join('')}
      <button type="button" class="btn wide" data-pic="floor">Save ${esc(st.detail.floors[st.floor].name.toLowerCase())}</button>
      <p class="sub">${nx} squares by ${ny}, ${dots} dots to the 5-foot square. The picture begins and ends on a line of the squares, so a virtual tabletop’s own grid will lie on it: set it to ${dots} dots, or ${nx} squares across.</p>${note}`;
  }
  const town = st.view === 'city';
  return `<h3>Save a picture</h3>
    <button type="button" class="btn wide" data-pic="view">This view, ${PICTURE.sharper} times as sharp</button>
    <button type="button" class="btn secondary wide" data-pic="whole">${town ? `The whole of ${esc(st.city.settlement.name)}` : 'The whole map'}</button>
    <p class="sub">${town ? 'It is drawn as the page shows it now, as a map or from the air.' : 'It is drawn with the layers the page shows now. For the whole land with no fog at its edge, turn the fog off in Map layers first.'}</p>${note}`;
}
$('exportBtn').onclick = () => openPop('save', saveHtml());
pop.addEventListener('click', (e) => {
  const b = e.target.closest('[data-pic]');
  if (!b || b.disabled) return;
  const word = $('picWord'), all = pop.querySelectorAll('[data-pic]'), say = (t) => { if (word.isConnected) word.textContent = t; };
  for (const x of all) x.disabled = true;
  say('Drawing it…');
  // (A breath first, so that the word is on the page before the work begins.)
  setTimeout(() => (b.dataset.pic === 'floor' ? saveFloor() : saveMap(b.dataset.pic, (p) => say(`Drawing it… ${Math.round(p * 100)}%`))).then(
    (done) => say(`Saved, ${done.w} dots by ${done.h}.`),
    (err) => { console.error('picture failed', err); say('This browser has not the room to draw a picture so large. Bring the map closer and save the view instead.'); },
  ).finally(() => { for (const x of all) x.disabled = false; requestDraw(); }), 30);
});
// The sheet as a file. (Its memory is given back at once: a phone has little to spare.)
function savePng(sheet, name) {
  const { width: w, height: h } = sheet;
  return new Promise((resolve, reject) => sheet.toBlob((blob) => {
    sheet.width = sheet.height = 0;
    if (!blob) { reject(new Error('no picture')); return; }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `${name}.png`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    resolve({ w, h });
  }, 'image/png'));
}
async function saveFloor() {
  const { G, nx, ny, dots } = floorPicture(), sheet = document.createElement('canvas'), k = dots / PICTURE.pen, s = PICTURE.pen / G.u;
  sheet.width = nx * dots; sheet.height = ny * dots;
  const g = sheet.getContext('2d');
  g.setTransform(s * k, 0, 0, s * k, -G.x0 * s * k, -G.y0 * s * k);
  if (theme.ink) inkPen(g, true);
  try { drawBuilding(g, st.building, st.detail, st.floor, { x: (G.x0 + G.x1) / 2, y: (G.y0 + G.y1) / 2, s }, { ...planShows(), scale: false }); } finally { if (theme.ink) inkPen(g, false); }
  // (The number of squares goes into the name: some tabletops read it from there.)
  return savePng(sheet, plainName(`${st.city.settlement.name} ${st.detail.name} ${st.detail.floors[st.floor].name} ${nx}x${ny}`));
}
// The map looked at from somewhere else, on a page of another size, while `run` is run.
function asIf(page, run) {
  const was = { W, H, DPR, cam: st.cam, fitS: st.fitS, selHex: st.selHex };
  W = page.w; H = page.h; DPR = page.dpr; st.cam = { ...page.cam }; st.fitS = page.fitS; if (page.bare) st.selHex = -1;
  try { return run(); } finally { ({ W, H, DPR } = was); st.cam = was.cam; st.fitS = was.fitS; st.selHex = was.selHex; }
}
async function saveMap(kind, tell) {
  const world = st.world, view = st.view, city = st.city, whole = kind === 'whole';
  let page = { w: W, h: H, dpr: DPR * PICTURE.sharper, cam: { ...st.cam }, fitS: st.fitS };
  if (whole) {
    const b = bounds(), bw = b.x1 - b.x0, bh = b.y1 - b.y0, s = PICTURE.long / Math.max(bw, bh);
    page = { w: Math.round(bw * s), h: Math.round(bh * s), dpr: PICTURE.dense, cam: { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, s }, fitS: s / (view === 'city' ? PICTURE.town : PICTURE.close), bare: true };
    // (A town is drawn out to a circle and no farther: the sheet is kept inside it.)
    if (view === 'city') asIf(page, () => { clampCam(); page.cam = { ...st.cam }; });
  }
  page.dpr = Math.min(page.dpr, Math.sqrt(PICTURE.most / (page.w * page.h)));
  const still = () => { if (st.world !== world || st.view !== view || st.city !== city) throw new Error('the page was left'); };
  let detail = null;
  if (view === 'world') {
    // What lies in the view is laid out first, if it is near enough to be shown.
    if (asIf(page, deep)) {
      const rx = page.w / 2 / page.cam.s, ry = page.h / 2 / page.cam.s;
      const L = DG().list.filter((D) => knownOf(D) >= 0.08 && Math.abs(D.x - page.cam.x) <= rx + D.R / MI && Math.abs(D.y - page.cam.y) <= ry + D.R / MI);
      for (const D of L) { landInView.add(D.i); if (offThread()) await askLand(D.i); else { landData(D.i); await new Promise((ok) => setTimeout(ok, 0)); } still(); }
    }
    detail = await printDetail(world, st.tiles, page.cam, page, page.dpr, tell);
    still();
    checkWorldImages();
  }
  const sheet = document.createElement('canvas');
  sheet.width = Math.round(page.w * page.dpr); sheet.height = Math.round(page.h * page.dpr);
  const g = sheet.getContext('2d');
  asIf(page, () => {
    const cam = st.cam, box = { w: W, h: H }, air = view === 'city' && st.layers.air, was = theme.ink;
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    g.save();
    g.translate(W / 2, H / 2); g.scale(cam.s, cam.s); g.translate(-cam.x, -cam.y);
    if (air) { theme.ink = false; theme.aerial = true; }
    try {
      if (view === 'world') { paintWorld(g, { detail, whole: true }); drawOverlays(g, world, cam, overlayOpts()); }
      else drawCity(g, city, cam, box, { selBuilding: null, fitS: st.fitS, backdrop: cityBackdrop, avoid: [] });
    } finally { if (air) theme.ink = was; g.restore(); }
    if (air) { grainAir(g, W, H); vignetteAir(g, W, H); }
    if (view === 'world') frameWorld(g);
    try { drawNeatline(g, box, DPR); } finally { theme.aerial = false; }
  });
  if (detail) detail.dispose();
  const name = view === 'city' ? `${city.settlement.name}, ${world.name}` : world.name;
  return savePng(sheet, plainName(`${name}${whole ? '' : ' part'}`));
}
// ---- The players' view. Everything on these pages is written for whoever runs the table;
// with the eye shut the phone can be handed across it. What is hidden: whether a rumour is
// so, the threads and the realm's news, the underworld and its front, troubles and
// tempers in a house, encounter tables, what a hex-crawl would turn up, and the game
// master's own notes. What anybody could see or be told is left.
function loadPlayer() { try { return localStorage.getItem('playerView') === '1'; } catch (e) { return false; } }
function syncPlayer() {
  const b = $('playerBtn');
  b.innerHTML = icon(st.player ? 'eyeShut' : 'eye'); b.classList.toggle('on', st.player);
  b.setAttribute('aria-pressed', String(st.player));
  b.title = st.player ? 'Player view is on: show the secrets again' : 'Player view: hide the secrets';
  document.body.classList.toggle('players', st.player);
}
$('playerBtn').onclick = () => {
  st.player = !st.player;
  try { localStorage.setItem('playerView', st.player ? '1' : '0'); } catch (e) { /* ignore */ }
  if (st.player && st.hexSel && st.hexSel.kind === 'feature') st.hexSel = null;
  if (st.player) lastRoll = null;
  closeAll(); syncPlayer();
  const top = panel.scrollTop, down = mainEl.scrollTop;
  if (st.world) { renderPanel(); requestDraw(); }
  panel.scrollTop = top; mainEl.scrollTop = down;
  sayBriefly(st.player ? 'Player view: the secrets are hidden' : 'Game master\u2019s view: everything is shown');
};
let sayTimer = 0;
function sayBriefly(text) {
  let el = $('say');
  if (!el) { el = document.createElement('div'); el.id = 'say'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
  el.textContent = text; el.hidden = false;
  clearTimeout(sayTimer); sayTimer = setTimeout(() => { el.hidden = true; }, 2600);
}
syncPlayer();
// ---- Notes saved to a file and brought back (ui/notes.js).
$('notesSave').onclick = () => {
  let d;
  try { d = gatherNotes(); } catch (e) { $('notesWord').textContent = 'This browser keeps no notes here.'; return; }
  if (!Object.keys(d.worlds).length) { $('notesWord').textContent = 'There are no notes to save yet. Pick a hex on the map, or go into a town or a house, to write one.'; return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(d, null, 1)], { type: 'application/json' }));
  a.download = `world notes ${d.made.slice(0, 10)}.json`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  const n = Object.keys(d.worlds).length;
  $('notesWord').textContent = `Saved ${d.count} note${d.count === 1 ? '' : 's'} from ${n} world${n === 1 ? '' : 's'}.`;
};
$('notesLoad').onclick = () => $('notesFile').click();
$('notesFile').onchange = async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    const r = restoreNotes(await f.text());
    $('notesWord').textContent = `Brought back ${r.added} note${r.added === 1 ? '' : 's'}${r.joined ? `, and added to ${r.joined} you had already` : ''}${r.same ? `; ${r.same} ${r.same === 1 ? 'was' : 'were'} here already` : ''}.`;
    if (st.world) { st.notes = loadNotes(st.seed); restoreCompany(); renderPanel(); requestDraw(); }
  } catch (err) { $('notesWord').textContent = err.message; }
};
// ---- The world's own sheet, from its chip in the top bar: its seed, another, or chance.
menuBtn.onclick = () => {
  if (!menu.hidden) { closeMenu(); return; }
  closeAll();
  $('menuWorld').textContent = st.world ? `${st.world.name} · seed “${splitSeed(st.seed).base}” · ${st.world.realms.length} realms${splitSeed(st.seed).realms > st.world.realms.length ? ` (you asked for ${splitSeed(st.seed).realms}: this land has no room for more)` : ''}` : '';
  seedInput.value = splitSeed(st.seed || '').base; menuRealms.value = splitSeed(st.seed || '').realms || '';
  menu.hidden = false; menuBtn.classList.add('on'); menuBtn.setAttribute('aria-expanded', 'true');
};
$('toStart').onclick = () => { closeMenu(); try { history.pushState(null, '', location.pathname + location.search); } catch (e) { /* sandboxed preview */ } showStart(); };
// The route, in the panel.
function routePanel() {
  const r = st.route, w = st.world;
  const a = w.hexes[r.path[0]], b = w.hexes[r.path[r.path.length - 1]];
  const nm = (h) => (h.settlement >= 0 ? w.settlements[h.settlement].name : `hex ${String(h.col).padStart(2, '0')}${String(h.row).padStart(2, '0')}`);
  return `${collapseBtn}<h2>${esc(nm(a))} to ${esc(nm(b))}</h2>
  <div class="sub">${r.miles} miles · about ${r.days < 1.5 ? `${Math.round(r.hours)} hours` : `${Math.round(r.days * 2) / 2} days`} on foot</div>
  <dl class="stats"><dt>On roads</dt><dd>${r.onRoad} of ${r.path.length} hexes</dd>
  <dt>Realms</dt><dd>${r.realms.map((k) => esc(w.realms[k].name)).join(' → ') || 'unclaimed land'}</dd>
  <dt>Wild country</dt><dd>${r.risky} hex${r.risky === 1 ? '' : 'es'} where meetings tend to go badly</dd>
  ${r.unknown ? `<dt>Unmapped</dt><dd>${r.unknown} hex${r.unknown === 1 ? '' : 'es'} beyond any map</dd>` : ''}
  <dt>Places on the way</dt><dd>${r.places.map((s) => `<a class="link" data-city="${s.id}">${esc(s.name)}</a>`).join(', ') || 'none'}</dd></dl>
  <p class="sub">The quickest way on foot, at about 18 miles a day on roads and less in rough country. The dots on the map mark each day's end.</p>
  <button class="btn secondary" data-act="clearroute">Clear the route</button>`;
}
// Notes, kept in this browser: on a hex, a town or a house in one (`key`: ui/notes.js).
function noteAt(key) { try { return localStorage.getItem(`note:${st.seed}:${key}`) || ''; } catch (e) { return ''; } }
function notesHtml(key, what = 'this hex') {
  if (st.player) return ''; // (what the game master has written is his own)
  // Written of a town, the houses in it that have notes are named under its own; written of
  // a hex, so is its town.
  let more = '';
  const s = st.city && st.view === 'city' ? st.city : null;
  if (s && key === placeKey(st.cityId)) {
    const L = s.buildings.filter((b) => b.name && noteAt(placeKey(st.cityId, b.id)).trim());
    if (L.length) more = `<p class="sub">You have written of ${L.slice(0, 24).map((b) => `<a class="link" data-b="${b.id}">${esc(b.name)}</a>`).join(', ')}${L.length > 24 ? ` and ${L.length - 24} more` : ''} too.</p>`;
  } else if (st.view === 'world') {
    const L = (st.world.hexes[+key].places || []).filter((id) => noteAt(placeKey(id)).trim());
    if (L.length) more = `<p class="sub">You have written of ${L.map((id) => `<a class="link" data-city="${id}">${esc(st.world.settlements[id].name)}</a>`).join(', ')} too.</p>`;
  }
  return `<h3>Your notes</h3><textarea class="note" data-note="${esc(key)}" aria-label="Your notes on ${esc(what)}" placeholder="Anything to remember about ${esc(what)}…">${esc(noteAt(key))}</textarea>${more}`;
}
panel.addEventListener('input', (e) => {
  const key = e.target.dataset.note;
  if (key === undefined) return;
  try { if (e.target.value.trim()) localStorage.setItem(`note:${st.seed}:${key}`, e.target.value); else localStorage.removeItem(`note:${st.seed}:${key}`); } catch (err) { /* ignore */ }
  st.notes = loadNotes(st.seed);
  if (st.view === 'world') requestDraw();
});
// Hover: what is under the pointer, on the world map.
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse' || e.buttons || !st.world) { tip.hidden = true; return; }
  const p = toWorld(e.offsetX, e.offsetY), i = st.view === 'world' ? hexAt(p.x, p.y) : -1;
  // The pointer is a hand over whatever can be gone into: a town's mark on the map of the
  // world; close up, a village or a farm; in a town, a building.
  let over = false;
  if (st.view === 'city') over = !!cityHit(st.city, p.x, p.y);
  else if (st.view === 'world' && !st.routeMode) {
    if (!deep()) over = !!townAt(p);
    else if (i >= 0) { const d = DG().at(p.x, p.y), h = d >= 0 && st.landCache.has(d) ? st.landCache.get(d).hm : null, it = h ? countryHit(h, (p.x - h.x) * MI, (p.y - h.y) * MI, MI / st.cam.s, st.player) : null; over = !!it && (it.kind === 'main' || it.idx != null); }
  }
  canvas.classList.toggle('over', over);
  if (st.view !== 'world') { tip.hidden = true; return; }
  if (i < 0) { tip.hidden = true; return; }
  const h = st.world.hexes[i];
  // (What is picked has its card: it needs no second label under the pointer.)
  if (i === st.selHex && !card.hidden) { tip.hidden = true; return; }
  if (knownOf(h) < 0.15) { tip.textContent = 'Unknown'; }
  else {
    const parts = [`${String(h.col).padStart(2, '0')}${String(h.row).padStart(2, '0')}`, h.water ? (h.lakeHex ? (h.saltHex ? 'Salt lake' : 'Lake') : 'Sea') : landName(h)];
    if (h.realm >= 0) parts.push(st.world.realms[h.realm].name);
    if (h.settlement >= 0) parts.push(`${st.world.settlements[h.settlement].name} (${placeKind(st.world.settlements[h.settlement]).toLowerCase()})`);
    tip.textContent = parts.join(' · ');
  }
  tip.style.left = `${e.offsetX + 14}px`; tip.style.top = `${e.offsetY + 12}px`;
  tip.hidden = false;
});
canvas.addEventListener('pointerleave', () => { tip.hidden = true; });
document.getElementById('seedForm').onsubmit = (e) => {
  e.preventDefault();
  const v = joinSeed(seedInput.value.trim() || randomSeed(), menuRealms.value);
  closeAll();
  st.savedCams = {}; loadWorld(v).then((ok) => ok && goWorld(true));
};
document.getElementById('random').onclick = () => { closeAll(); st.savedCams = {}; loadWorld(joinSeed(randomSeed(), menuRealms.value)).then((ok) => ok && goWorld(true)); };

// ---------- start ----------
drawIcons();
resize();
applyHash().then(() => requestDraw());

// ---------- without the network ----------
// The site's files are kept by the browser (sw.js) so that it opens with no network, and
// can be put on a phone's home screen. (Not where the page is shown inside another, as a
// preview is: there is nothing to install there.)
{
  let top = false;
  try { top = window.top === window; } catch (e) { top = false; }
  if (top && 'serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    const keep = () => navigator.serviceWorker.register(new URL('../../sw.js', import.meta.url)).catch(() => { /* the browser will not have it: the site works as before */ });
    if (document.readyState === 'complete') keep(); else window.addEventListener('load', keep);
  }
}
