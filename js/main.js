// App state, navigation between map levels, input handling and the info panel.
import { generateWorld, BIOMES, MAP_W, MAP_H, hexAt, TIER_LABEL } from './world.js';
import { generateCity } from './city.js';
import { generateBuilding } from './building.js';
import { exploreHex } from './hexcrawl.js';
import { randomSeed } from './rng.js';
import { TYPES, WARDS } from './types.js';
import { formatPrice } from './economy.js';
import { prerenderWorld, drawWorld, drawCity, cityHit, drawBuilding, roomHit, iconFor } from './render.js';

const canvas = document.getElementById('map');
const ctx = canvas.getContext('2d');
const panel = document.getElementById('panel');
const crumbs = document.getElementById('crumbs');
const hint = document.getElementById('hint');
const seedInput = document.getElementById('seed');

const st = {
  seed: null, world: null, terrain: null, layer: 'political',
  view: 'world', city: null, cityId: -1, cityCache: new Map(),
  building: null, detail: null, floor: 0, selHex: -1, selBuilding: null, selRoom: null,
  cam: { x: 0, y: 0, s: 1 }, fitS: 1, savedCams: {},
};
let W = 0, H = 0, DPR = 1;

// ---------- helpers ----------
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const fmtPop = (n) => n.toLocaleString('en-US');

function bounds() {
  if (st.view === 'world') return { x0: 0, y0: 0, x1: MAP_W, y1: MAP_H };
  if (st.view === 'city') { const r = st.city.R * 1.15; return { x0: -r, y0: -r, x1: r, y1: r }; }
  const b = st.building; return { x0: -b.w / 2 - 2, y0: -b.h / 2 - 2.5, x1: b.w / 2 + 2, y1: b.h / 2 + 2 };
}
function fit() {
  const b = bounds();
  st.fitS = Math.min(W / (b.x1 - b.x0), H / (b.y1 - b.y0));
  st.cam = { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, s: st.fitS };
}
const limits = () => (st.view === 'world' ? [st.fitS * 0.7, st.fitS * 14] : st.view === 'city' ? [st.fitS * 0.5, st.fitS * 12] : [st.fitS * 0.6, st.fitS * 5]);
const toWorld = (sx, sy) => ({ x: (sx - W / 2) / st.cam.s + st.cam.x, y: (sy - H / 2) / st.cam.s + st.cam.y });
function zoomAt(sx, sy, f) {
  const before = toWorld(sx, sy);
  const [lo, hi] = limits();
  st.cam.s = Math.max(lo, Math.min(hi, st.cam.s * f));
  const after = toWorld(sx, sy);
  st.cam.x += before.x - after.x; st.cam.y += before.y - after.y;
  requestDraw();
}

// ---------- drawing ----------
let pending = false;
function requestDraw() { if (!pending) { pending = true; requestAnimationFrame(draw); } }
function draw() {
  pending = false;
  if (!st.world) return;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.scale(st.cam.s, st.cam.s);
  ctx.translate(-st.cam.x, -st.cam.y);
  if (st.view === 'world') drawWorld(ctx, st.world, st.cam, { w: W, h: H }, { terrain: st.terrain, layer: st.layer, selHex: st.selHex, fitS: st.fitS });
  else if (st.view === 'city') drawCity(ctx, st.city, st.cam, { w: W, h: H }, { selBuilding: st.selBuilding, fitS: st.fitS });
  else drawBuilding(ctx, st.building, st.detail, st.floor, st.cam, { selRoom: st.selRoom });
  ctx.restore();
  updateHint();
}
function updateHint() {
  const z = st.cam.s / st.fitS;
  if (st.view === 'world') hint.textContent = z < 3 ? 'Zoom in for the hex grid · tap a town to visit' : 'Tap a hex to explore it · 1 hex = 6 miles';
  else if (st.view === 'city') hint.textContent = z < 1.6 ? 'Zoom in to see shops and inns · tap any building' : 'Tap a building for details';
  else hint.textContent = 'Tap a room · switch floors in the panel';
}

function resize() {
  const r = canvas.getBoundingClientRect();
  DPR = window.devicePixelRatio || 1;
  const first = !W;
  const oldFit = st.fitS;
  W = r.width; H = r.height;
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
  if (st.world) {
    if (first) fit();
    else { const z = st.cam.s / oldFit; const c = { x: st.cam.x, y: st.cam.y }; fit(); st.cam = { ...c, s: st.fitS * z }; }
  }
  requestDraw();
}
new ResizeObserver(resize).observe(canvas);

// ---------- navigation ----------
function writeHash(push) {
  const p = new URLSearchParams({ seed: st.seed });
  if (st.view !== 'world') p.set('town', st.cityId);
  if (st.view === 'building') p.set('b', st.building.id);
  const url = `#${p}`;
  if (location.hash === url) return;
  try { push ? history.pushState(null, '', url) : history.replaceState(null, '', url); } catch (e) { /* sandboxed preview */ }
}

function loadWorld(seed) {
  st.seed = seed;
  seedInput.value = seed;
  st.world = generateWorld(seed);
  st.terrain = prerenderWorld(st.world);
  st.cityCache.clear();
  st.selHex = -1;
}

function getCity(id) {
  if (!st.cityCache.has(id)) st.cityCache.set(id, generateCity(st.world.settlements[id]));
  return st.cityCache.get(id);
}

function goWorld(push = true) {
  st.view = 'world'; st.city = null; st.building = null; st.selBuilding = null;
  fit();
  if (st.savedCams.world) st.cam = { ...st.savedCams.world };
  writeHash(push); renderPanel(); requestDraw();
}
function goCity(id, push = true) {
  if (st.view === 'world') st.savedCams.world = { ...st.cam };
  st.view = 'city'; st.cityId = id; st.city = getCity(id); st.building = null; st.selBuilding = null; st.selRoom = null;
  st.selHex = st.world.settlements[id].hex;
  fit();
  if (st.savedCams.cityId === id && st.savedCams.city) st.cam = { ...st.savedCams.city };
  writeHash(push); renderPanel(); requestDraw();
}
function goBuilding(bid, push = true) {
  if (st.view === 'city') { st.savedCams.city = { ...st.cam }; st.savedCams.cityId = st.cityId; }
  st.view = 'building';
  st.building = st.city.buildings[bid];
  st.selBuilding = st.building;
  st.detail = generateBuilding(st.building, st.city);
  st.floor = 0; st.selRoom = null;
  fit();
  writeHash(push); renderPanel(); requestDraw();
}

function applyHash() {
  const p = new URLSearchParams(location.hash.slice(1));
  const seed = p.get('seed') || randomSeed();
  if (seed !== st.seed) loadWorld(seed);
  const town = p.get('town'), b = p.get('b');
  if (town !== null && st.world.settlements[+town]) {
    if (st.view !== 'city' || st.cityId !== +town || b === null) goCity(+town, false);
    if (b !== null && st.city.buildings[+b]) goBuilding(+b, false);
  } else goWorld(false);
}
window.addEventListener('popstate', applyHash);

// ---------- crumbs ----------
function renderCrumbs() {
  const parts = [`<a data-nav="world">${esc(st.world.name)}</a>`];
  if (st.view !== 'world') parts.push(`<a data-nav="city">${esc(st.city.settlement.name)}</a>`);
  if (st.view === 'building') parts.push(`<span>${esc(st.building.name)}</span>`);
  crumbs.innerHTML = parts.join('<span class="sep">›</span>');
}
crumbs.addEventListener('click', (e) => {
  const n = e.target.dataset.nav;
  if (n === 'world' && st.view !== 'world') goWorld();
  if (n === 'city' && st.view === 'building') goCity(st.cityId);
});

// ---------- panel ----------
const priceTable = (rows, showStock) => `<table class="price">${rows.map((r) => `<tr><td>${esc(r.name)}${r.local ? '<span class="tag">local</span>' : ''}</td>${showStock ? `<td class="q">${r.stock ? `×${r.stock}` : 'sold out'}</td>` : ''}<td class="p">${formatPrice(r.price)}</td></tr>`).join('')}</table>`;
const collapseBtn = '<button class="collapse" data-act="collapse" title="Show or hide panel">▾</button>';

function worldPanel() {
  const w = st.world;
  const big = w.settlements.filter((s) => s.tier !== 'village').sort((a, b) => b.pop - a.pop);
  return `${collapseBtn}<h2>${esc(w.name)}</h2><div class="sub">Seed: ${esc(w.seed)} · ${w.settlements.length} settlements</div>
  <p>Drag to pan, pinch or scroll to zoom. Zoom in to reveal the hex grid for a hex crawl, then tap any hex. Tap a town to walk its streets.</p>
  <h3>Realms</h3><ul class="list">${w.realms.map((r) => `<li><span class="swatch" style="background:${r.color}"></span>${esc(r.name)} <span class="sub">— capital <a data-city="${r.capital}">${esc(w.settlements[r.capital].name)}</a></span></li>`).join('')}</ul>
  <h3>Cities &amp; towns</h3><ul class="list">${big.map((s) => `<li><a data-city="${s.id}">${esc(s.name)}</a> <span class="sub">${TIER_LABEL[s.tier]}, pop. ${fmtPop(s.pop)}</span></li>`).join('')}</ul>
  <p class="sub">Map layer button (🗺️) switches between political and terrain views.</p>`;
}

function hexPanel(i) {
  const w = st.world, h = w.hexes[i], b = BIOMES[h.biome];
  const realm = h.realm >= 0 ? w.realms[h.realm] : null;
  const ex = exploreHex(w, h);
  const code = `${String(h.col).padStart(2, '0')}${String(h.row).padStart(2, '0')}`;
  let html = `${collapseBtn}<h2>Hex ${code}</h2><div class="sub">${b.name}${realm ? ` · ${esc(realm.name)}` : b.water ? '' : ' · Unclaimed wilds'}</div>`;
  if (h.settlement >= 0) {
    const s = w.settlements[h.settlement];
    html += `<p><strong>${esc(s.name)}</strong> — ${TIER_LABEL[s.tier]}, population ${fmtPop(s.pop)}${s.coastal ? ', coastal' : ''}${s.river ? ', on a river' : ''}.</p>
    <button class="btn" data-city="${s.id}">Enter ${esc(s.name)} →</button>`;
  }
  if (ex.water) return `${html}<h3>At sea</h3><ul>${ex.encounters.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>`;
  html += `<dl class="stats">
    <dt>Terrain</dt><dd>${b.name}${h.river ? ', river' : ''}${h.road ? ', road' : ''}</dd>
    <dt>Elevation</dt><dd>${Math.round(h.h * 9000).toLocaleString()} ft</dd>
    <dt>Crossing</dt><dd>about ${ex.travelHours} hours on foot</dd>
    <dt>Forage DC</dt><dd>${ex.forage}</dd>
    <dt>Resource</dt><dd>${esc(ex.resource)}</dd>
    <dt>Weather</dt><dd>${esc(ex.weather)}</dd></dl>`;
  if (ex.feature) html += `<h3>${esc(ex.feature[0])}</h3><p>${esc(ex.feature[1])}</p>`;
  if (ex.landmark) html += `<p><strong>Landmark:</strong> ${esc(ex.landmark)}</p>`;
  if (ex.local) html += `<p><strong>Who you might meet:</strong> ${esc(ex.local)}</p>`;
  html += `<h3>Encounters (d6)</h3><ol>${ex.encounters.map((e) => `<li>${esc(e)}</li>`).join('')}</ol>`;
  return html;
}

function cityPanel() {
  const c = st.city, s = c.settlement, p = c.profile;
  const count = (t) => c.buildings.filter((b) => b.type === t);
  const notable = c.buildings.filter((b) => ['inn', 'tavern', 'shop', 'temple', 'keep', 'guildhall'].includes(b.type));
  const groups = [['Inns & taverns', notable.filter((b) => b.type === 'inn' || b.type === 'tavern')],
    ['Shops', notable.filter((b) => b.type === 'shop').sort((a, b) => a.shop.localeCompare(b.shop))],
    ['Landmarks', notable.filter((b) => ['temple', 'keep', 'guildhall'].includes(b.type))]];
  const realm = s.realm >= 0 ? st.world.realms[s.realm] : null;
  return `${collapseBtn}<h2>${esc(s.name)}</h2><div class="sub">${cap(p.sizeLabel)} · pop. ${fmtPop(s.pop)}${realm ? ` · ${esc(realm.name)}` : ''}</div>
  ${p.flavor ? `<p class="flavor">${esc(p.flavor)}</p>` : ''}
  <p>${esc(s.name)} is a ${esc(p.age)} ${esc(p.sizeLabel)} in the ${BIOMES[s.biome].name.toLowerCase()}${s.coastal ? ' on the coast' : ''}${s.river ? ' beside a river' : ''}, under the control of ${esc(p.government.key)}. ${esc(p.government.desc)}</p>
  <dl class="stats">
    <dt>Wealth</dt><dd>${esc(p.wealth.label)}</dd>
    <dt>Alignment</dt><dd>${esc(p.alignment)}</dd>
    <dt>Trait</dt><dd>${esc(p.trait)}</dd>
    <dt>Density</dt><dd>${esc(p.density)}</dd>
    <dt>Industry</dt><dd>${cap(p.industry)} <span class="sub">(local goods are cheaper)</span></dd>
    <dt>Faith</dt><dd>${esc(c.god.name)}, god of ${esc(c.god.domain)}</dd>
    <dt>Defenses</dt><dd>${c.walled ? 'Stone walls and gates' : 'No walls'}</dd>
    <dt>Buildings</dt><dd>${c.buildings.length} (${count('house').length + count('hovel').length + count('farmhouse').length} homes)</dd>
    <dt>Races</dt><dd>${p.races.map((r) => `${cap(r.race)} ${r.pct}%`).join(', ')}</dd></dl>
  <h3>Districts</h3>${c.districts.map((d) => `<p><strong>${esc(d.name)}</strong> — ${esc(d.trait.key)}: ${esc(d.trait.desc)}</p>`).join('')}
  ${groups.map(([title, list]) => list.length ? `<h3>${title}</h3><ul class="list">${list.map((b) => `<li>${iconFor(b)} <a data-b="${b.id}">${esc(b.name)}</a>${b.type === 'shop' ? '' : ` <span class="sub">${TYPES[b.type].label}</span>`}</li>`).join('')}</ul>` : '').join('')}`;
}

function buildingPreview(b) {
  const c = st.city;
  return `${collapseBtn}<h2>${iconFor(b)} ${esc(b.name)}</h2><div class="sub">${b.type === 'shop' ? esc(b.shop) : TYPES[b.type].label} · ${WARDS[b.ward].label} ward · ${esc(c.districts[b.district].name)}</div>
  <p>Run by ${esc(b.owner)}.</p>
  <button class="btn" data-b="${b.id}">Go inside →</button> <button class="btn secondary" data-act="deselect">Back to ${esc(c.settlement.name)}</button>`;
}

function buildingPanel() {
  const b = st.building, d = st.detail, c = st.city;
  let html = `${collapseBtn}<h2>${iconFor(b)} ${esc(d.name)}</h2><div class="sub">${b.type === 'shop' ? esc(b.shop) : d.label} · ${esc(c.districts[b.district].name)}, ${esc(c.settlement.name)}</div>
  <div class="tabs">${d.floors.map((f, k) => `<button data-floor="${k}" class="${k === st.floor ? 'on' : ''}">${esc(f.name)}</button>`).join('')}</div>
  ${st.selRoom ? `<p><strong>Selected:</strong> ${esc(st.selRoom.label)} (${st.selRoom.w.toFixed(1)} × ${st.selRoom.h.toFixed(1)} m)</p>` : ''}
  ${d.atmosphere ? `<p class="flavor">${esc(d.atmosphere)}</p>` : ''}
  <p>${esc(d.desc)}</p><p class="sub">Footprint ${d.size}.</p>`;
  if (d.menu) {
    html += `<h3>Menu</h3><p><strong>Today's special:</strong> ${esc(d.menu.special)}</p>
    <p><strong>Food</strong></p>${priceTable(d.menu.food)}<p><strong>Drink</strong></p>${priceTable(d.menu.drinks)}
    <p><strong>${b.type === 'inn' ? 'Lodging' : 'Rooms'}</strong></p>${priceTable(d.menu.rooms)}
    <p class="sub">About ${d.patrons} patrons inside right now.</p>`;
  }
  if (d.shop) {
    html += `<h3>${d.shop.icon} ${esc(d.shop.kind)} — for sale</h3><p class="sub">${esc(d.shop.quality)} quality · prices ${d.shop.markup > 1.05 ? 'a little above' : d.shop.markup < 0.97 ? 'a little below' : 'around'} the going rate</p>${priceTable(d.shop.items, true)}`;
  }
  html += `<h3>People</h3><ul>${d.people.map((p) => `<li><strong>${esc(p.name)}</strong>, ${esc(p.role)}, ${p.age} — ${esc(p.trait)}</li>`).join('')}</ul>`;
  if (d.garrison) html += `<p>Garrison: ${d.garrison} soldiers.</p>`;
  html += `<h3>Plot hooks</h3><ul>${d.hooks.map((h) => `<li>${esc(h)}</li>`).join('')}</ul>
  <button class="btn secondary" data-act="back">← Back to ${esc(c.settlement.name)}</button>`;
  return html;
}

function renderPanel() {
  renderCrumbs();
  let html;
  if (st.view === 'world') html = st.selHex >= 0 ? hexPanel(st.selHex) : worldPanel();
  else if (st.view === 'city') html = st.selBuilding ? buildingPreview(st.selBuilding) : cityPanel();
  else html = buildingPanel();
  panel.innerHTML = html;
  panel.scrollTop = 0;
}

panel.addEventListener('click', (e) => {
  const t = e.target.closest('[data-city],[data-b],[data-floor],[data-act]');
  if (!t) return;
  if (t.dataset.city !== undefined) { goCity(+t.dataset.city); return; }
  if (t.dataset.b !== undefined) {
    const b = st.city.buildings[+t.dataset.b];
    if (st.selBuilding === b || t.classList.contains('btn')) goBuilding(b.id);
    else { st.selBuilding = b; centerOnBuilding(b); renderPanel(); }
    return;
  }
  if (t.dataset.floor !== undefined) { st.floor = +t.dataset.floor; st.selRoom = null; renderPanel(); requestDraw(); return; }
  const act = t.dataset.act;
  if (act === 'collapse') panel.classList.toggle('min');
  if (act === 'deselect') { st.selBuilding = null; renderPanel(); requestDraw(); }
  if (act === 'back') history.length > 1 && location.hash.includes('b=') ? history.back() : goCity(st.cityId);
});

function centerOnBuilding(b) {
  const a = st.city.angle, cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  st.cam.x = cx * Math.cos(a) - cy * Math.sin(a);
  st.cam.y = cx * Math.sin(a) + cy * Math.cos(a);
  st.cam.s = Math.max(st.cam.s, st.fitS * 3.5);
  requestDraw();
}

// ---------- input ----------
function tap(sx, sy) {
  const p = toWorld(sx, sy);
  if (st.view === 'world') {
    const i = hexAt(p.x, p.y);
    st.selHex = i === st.selHex ? -1 : i;
    panel.classList.remove('min');
    renderPanel();
  } else if (st.view === 'city') {
    const b = cityHit(st.city, p.x, p.y);
    if (b && b === st.selBuilding) { goBuilding(b.id); return; }
    st.selBuilding = b;
    panel.classList.remove('min');
    renderPanel();
  } else {
    st.selRoom = roomHit(st.detail, st.floor, p.x, p.y);
    renderPanel();
  }
  requestDraw();
}

const ptrs = new Map();
let moved = 0, pinch = null;
canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  ptrs.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
  if (ptrs.size === 1) moved = 0;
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
    st.cam.x -= (nx - p.x) / st.cam.s; st.cam.y -= (ny - p.y) / st.cam.s;
    moved += Math.abs(nx - p.x) + Math.abs(ny - p.y);
  }
  p.x = nx; p.y = ny;
  if (ptrs.size === 2 && pinch) {
    const [a, b] = [...ptrs.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, (pinch.s * d / pinch.d) / st.cam.s);
  }
  requestDraw();
});
const up = (e) => {
  if (!ptrs.has(e.pointerId)) return;
  if (ptrs.size === 1 && moved < 8 && e.type === 'pointerup') tap(e.offsetX, e.offsetY);
  ptrs.delete(e.pointerId);
  if (ptrs.size < 2) pinch = null;
};
canvas.addEventListener('pointerup', up);
canvas.addEventListener('pointercancel', up);
canvas.addEventListener('wheel', (e) => { e.preventDefault(); zoomAt(e.offsetX, e.offsetY, Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
canvas.addEventListener('dblclick', (e) => zoomAt(e.offsetX, e.offsetY, 2));

document.getElementById('zoomIn').onclick = () => zoomAt(W / 2, H / 2, 1.6);
document.getElementById('zoomOut').onclick = () => zoomAt(W / 2, H / 2, 1 / 1.6);
document.getElementById('zoomFit').onclick = () => { fit(); requestDraw(); };
document.getElementById('layer').onclick = () => { st.layer = st.layer === 'political' ? 'terrain' : 'political'; requestDraw(); };
document.getElementById('seedForm').onsubmit = (e) => {
  e.preventDefault();
  const v = seedInput.value.trim() || randomSeed();
  st.savedCams = {}; loadWorld(v); goWorld(true);
};
document.getElementById('random').onclick = () => { st.savedCams = {}; loadWorld(randomSeed()); goWorld(true); };

// ---------- start ----------
resize();
applyHash();
fit();
requestDraw();
