// Town and city layout: streets, blocks, wards, districts, walls, water and buildings.
import { makeRng } from '../gen/rng.js';
import { TYPES, WARD_TYPES, WARDS } from './types.js';
import { WARD_SHOPS, shopAllowed } from '../rules/economy.js';
import { settlementProfile } from './profile.js';
import { personName, familyName, tavernName, deity } from '../gen/names.js';

const TIER = {
  village: { R: 115, bmin: 22, bmax: 34, fill: 0.6, walled: 0 },
  town: { R: 150, bmin: 28, bmax: 48, fill: 0.85, walled: 0.6 },
  city: { R: 230, bmin: 30, bmax: 52, fill: 0.92, walled: 1 },
  capital: { R: 310, bmin: 32, bmax: 54, fill: 0.95, walled: 1 },
  fort: { R: 64, bmin: 14, bmax: 22, fill: 0.95, walled: 1 },
};

function streetLines(rng, T, R) {
  const out = [{ pos: 0, w: 12, main: true }];
  for (const dir of [1, -1]) {
    let prev = out[0], count = 0;
    while (Math.abs(prev.pos) < R * 1.3) {
      count++;
      const main = count % 4 === 0;
      const w = main ? 10 : rng.range(4, 6.5);
      const pos = prev.pos + dir * (prev.w / 2 + rng.range(T.bmin, T.bmax) + w / 2);
      const st = { pos, w, main };
      out.push(st);
      prev = st;
    }
  }
  return out.sort((a, b) => a.pos - b.pos);
}

function splitLots(rng, r, maxArea, out, depth = 0) {
  if (r.w * r.h <= maxArea || depth > 8 || (r.w < 9 && r.h < 9)) { out.push(r); return; }
  const t = rng.range(0.38, 0.62);
  if (r.w >= r.h) {
    const w1 = r.w * t;
    splitLots(rng, { x: r.x, y: r.y, w: w1, h: r.h }, maxArea, out, depth + 1);
    splitLots(rng, { x: r.x + w1, y: r.y, w: r.w - w1, h: r.h }, maxArea, out, depth + 1);
  } else {
    const h1 = r.h * t;
    splitLots(rng, { x: r.x, y: r.y, w: r.w, h: h1 }, maxArea, out, depth + 1);
    splitLots(rng, { x: r.x, y: r.y + h1, w: r.w, h: r.h - h1 }, maxArea, out, depth + 1);
  }
}

const angDiff = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

export function generateCity(s) {
  const rng = makeRng(s.seed);
  const T = s.kind === 'mining camp' ? { R: 62, bmin: 16, bmax: 24, fill: 0.7, walled: 0 }
    : s.kind === 'crossroads hamlet' ? { R: 40, bmin: 14, bmax: 22, fill: 0.55, walled: 0 }
    : s.kind === 'estate' ? { R: 58, bmin: 16, bmax: 26, fill: 0.7, walled: 0 }
    : TIER[s.tier];
  const R = T.R;
  const profile = settlementProfile(s);
  const p1 = rng.range(0, 6.28), p2 = rng.range(0, 6.28);
  const a1 = rng.range(0.05, 0.13), a2 = rng.range(0.03, 0.08);
  const edge = (th) => R * (1 + a1 * Math.sin(3 * th + p1) + a2 * Math.sin(5 * th + p2));
  const inside = (x, y, k = 1) => Math.hypot(x, y) < edge(Math.atan2(y, x)) * k;

  const vs = streetLines(rng, T, R), hs = streetLines(rng, T, R);

  // Water lies where the world map says it does. The town grid is turned so that the
  // sea (or lake) is towards local +x, or so that a river runs along local x. The
  // renderer rotates local +x to world direction `angle`.
  let angle = rng.range(-0.45, 0.45);
  let water = null;
  const shoreDir = s.coastal && s.coastDir != null ? s.coastDir : s.lakeside && s.lakeDir != null ? s.lakeDir : null;
  if (shoreDir != null) {
    angle = shoreDir;
    water = { dx: 1, dy: 0, c: R * rng.range(0.4, 0.65), lake: !s.coastal };
  }
  let river = null;
  if (s.river) {
    if (shoreDir == null && s.riverDir != null) angle = s.riverDir;
    const side = s.riverSide || (rng.chance(0.5) ? 1 : -1);
    river = { off: -side * R * rng.range(0.2, 0.4), amp: rng.range(8, 22), f: rng.range(0.006, 0.014), ph: rng.range(0, 6.28), hw: s.tier === 'village' ? 6 : 9 };
  }
  const riverY = (x) => river.off + river.amp * Math.sin(x * river.f + river.ph);
  const inWater = (x, y, pad = 0) => (water && x * water.dx + y * water.dy > water.c - pad)
    || (river && Math.abs(y - riverY(x)) < river.hw + pad);

  // Old towns have had centuries to build walls; boom towns have not had the time.
  const walled = !s.boom && s.tier !== 'village' && (rng.chance(T.walled) || (s.founded < -600 && rng.chance(0.8)));
  if (s.tier === 'fort') { water = null; river = null; }
  const nobleAngle = rng.range(-Math.PI, Math.PI);

  // Districts from the profile: Voronoi-ish regions around random seed points.
  if (s.kind === 'mining camp') profile.districts = [{ name: 'The Diggings', trait: { key: 'Mining', desc: 'Huts, the minehead, ore sheds and spoil heaps, all within a shout of each other.' } }];
  if (s.tier === 'fort') profile.districts = [{ name: 'The Garrison', trait: { key: 'Military', desc: "Barracks, stores, stables and the commander's hall, all inside one wall." } }];
  const dPts = profile.districts.map((d, k) => {
    const a = (k / profile.districts.length) * Math.PI * 2 + rng.range(-0.4, 0.4);
    const r = k === 0 ? 0 : R * rng.range(0.35, 0.7);
    return { ...d, x: Math.cos(a) * r, y: Math.sin(a) * r };
  });

  const blocks = [];
  for (let i = 0; i < vs.length - 1; i++) {
    for (let j = 0; j < hs.length - 1; j++) {
      const x0 = vs[i].pos + vs[i].w / 2, x1 = vs[i + 1].pos - vs[i + 1].w / 2;
      const y0 = hs[j].pos + hs[j].w / 2, y1 = hs[j + 1].pos - hs[j + 1].w / 2;
      if (x1 - x0 < 8 || y1 - y0 < 8) continue;
      const corners = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]];
      if (s.tier === 'village' || s.tier === 'fort' ? !inside((x0 + x1) / 2, (y0 + y1) / 2, 0.9) : !corners.every(([x, y]) => inside(x, y))) continue;
      const samples = [...corners, [(x0 + x1) / 2, (y0 + y1) / 2], [(x0 + x1) / 2, y0], [(x0 + x1) / 2, y1], [x0, (y0 + y1) / 2], [x1, (y0 + y1) / 2]];
      if (samples.some(([x, y]) => inWater(x, y, 3))) continue;
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
      const nearCenter = Math.min(...corners.map(([x, y]) => Math.hypot(x, y))) < 14;
      const nearWater = water && samples.some(([x, y]) => x * water.dx + y * water.dy > water.c - 55);
      blocks.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0, cx, cy, nearCenter, nearWater });
    }
  }

  // Wards
  for (const b of blocks) {
    const th = Math.atan2(b.cy, b.cx);
    const d = Math.hypot(b.cx, b.cy) / edge(th);
    if (b.nearCenter && s.tier !== 'village') { b.kind = 'plaza'; b.ward = 'market'; }
    else if (s.tier === 'fort') { b.ward = 'fort'; }
    else if (s.tier === 'village') { b.ward = 'village'; }
    else if (b.nearWater) b.ward = 'docks';
    else if (d < 0.38) b.ward = 'market';
    else if ((s.tier === 'city' || s.tier === 'capital') && angDiff(th, nobleAngle) < 0.75 && d < 0.85) b.ward = 'noble';
    else if (s.tier !== 'town' && d > 0.78 && angDiff(th, nobleAngle) > 1.9) b.ward = 'slums';
    else if (s.tier === 'town' && d > 0.75 && rng.chance(0.35)) b.ward = 'slums';
    else b.ward = rng.chance(0.3) ? 'craft' : 'residential';
    let best = 0, bd = Infinity;
    dPts.forEach((p, k) => { const dd = Math.hypot(p.x - b.cx, p.y - b.cy); if (dd < bd) { bd = dd; best = k; } });
    b.district = best;
  }
  if (s.tier === 'village') {
    const c = blocks.filter((b) => b.nearCenter);
    if (c.length) rng.pick(c).kind = 'green';
  }
  // Special blocks: temple, keep, parks
  const free = () => blocks.filter((b) => !b.kind && b.ward !== 'docks');
  const pickNear = (maxD) => {
    const c = free().filter((b) => Math.hypot(b.cx, b.cy) < R * maxD);
    return c.length ? rng.pick(c) : null;
  };
  if (s.tier !== 'village' && s.tier !== 'fort') { const t = pickNear(0.5); if (t) t.kind = 'temple'; }
  if (s.tier === 'capital' || (s.tier === 'city' && rng.chance(0.6))) { const k = pickNear(0.7); if (k) k.kind = 'keep'; }
  if (s.tier === 'city' || s.tier === 'capital') for (let n = rng.int(1, 2); n > 0; n--) { const p = pickNear(0.85); if (p) p.kind = 'park'; }

  // Buildings. A village's buildings follow what it produces.
  const VT = {
    grain: [['farmhouse', 30], ['granary', 4]], cattle: [['farmhouse', 30]], pigs: [['farmhouse', 25]], goats: [['farmhouse', 20]],
    sheep: [['farmhouse', 25]], apples: [['farmhouse', 25]], honey: [['farmhouse', 20]],
    timber: [['woodcutter', 25]], charcoal: [['woodcutter', 25]], game: [['woodcutter', 12], ['farmhouse', 8]], furs: [['woodcutter', 15]],
    fish: [['fisherhut', 30]], salt: [['fisherhut', 20]], eels: [['fisherhut', 20]],
    iron: [['house', 15]], copper: [['house', 15]], stone: [['house', 15]], peat: [['house', 10], ['farmhouse', 10]],
  };
  const villageWeights = [['house', 20], ['smithy', 2]];
  for (const p of s.produce || []) villageWeights.push(...VT[p]);
  const buildings = [], gardens = [];
  const god = deity(rng);
  let tavernIdx = 0;
  const nextTavernName = () => profile.tavernNames[tavernIdx++] || tavernName(rng);
  const addBuilding = (r, type, ward, b) => {
    const id = buildings.length;
    const bd = { id, x: r.x, y: r.y, w: r.w, h: r.h, ward, type, district: b.district, seed: `${s.seed}:b${id}` };
    const owner = personName(rng);
    bd.owner = owner;
    if (type === 'shop') {
      const kinds = (WARD_SHOPS[ward] || WARD_SHOPS.residential).filter((k) => shopAllowed(k, s.tier));
      bd.shop = rng.pick(kinds);
      bd.name = rng.chance(0.5) ? `${owner.split(' ')[0]}'s ${bd.shop}` : `${familyName(rng)} ${bd.shop}`;
    } else if (type === 'tavern' || type === 'inn') bd.name = nextTavernName();
    else if (type === 'temple') bd.name = `Temple of ${god.name}`;
    else if (type === 'shrine') bd.name = `Shrine of ${deity(rng).name}`;
    else if (type === 'manor') bd.name = `${owner.split(' ').slice(-1)[0]} Manor`;
    else if (type === 'keep') bd.name = `Keep of ${s.name}`;
    else if (type === 'guildhall') bd.name = `${['Merchants', 'Masons', 'Weavers', 'Smiths', 'Brewers', 'Millers', 'Shipwrights'][rng.int(0, 6)]}' Guildhall`;
    else bd.name = `${TYPES[type].label} of ${owner}`;
    buildings.push(bd);
    return bd;
  };

  for (const b of blocks) {
    if (b.kind === 'plaza' || b.kind === 'park' || b.kind === 'green') continue;
    if (b.kind === 'temple') { addBuilding({ x: b.x + 5, y: b.y + 5, w: b.w - 10, h: b.h - 10 }, 'temple', b.ward, b); continue; }
    if (b.kind === 'keep') { addBuilding({ x: b.x + 4, y: b.y + 4, w: b.w - 8, h: b.h - 8 }, 'keep', b.ward, b); continue; }
    const W = WARDS[b.ward];
    const lots = [];
    splitLots(rng, { x: b.x, y: b.y, w: b.w, h: b.h }, W.lot, lots);
    for (const lot of lots) {
      const ins = rng.range(W.inset[0], W.inset[1]);
      const r = { x: lot.x + ins, y: lot.y + ins, w: lot.w - 2 * ins, h: lot.h - 2 * ins };
      if (r.w < 4 || r.h < 4) { gardens.push(lot); continue; }
      if (!rng.chance(T.fill)) { gardens.push(lot); continue; }
      const type = rng.weighted(b.ward === 'village' ? villageWeights : WARD_TYPES[b.ward]);
      addBuilding(r, type, b.ward, b);
    }
  }
  // Every settlement gets at least one tavern; towns get an inn and a sheriff.
  const ensure = (type, n, from = ['house', 'farmhouse'], minArea = 60) => {
    const have = buildings.filter((x) => x.type === type).length;
    const cands = buildings.filter((x) => from.includes(x.type) && x.w * x.h > minArea);
    for (let k = have; k < n && cands.length; k++) {
      const bd = cands.splice(rng.int(0, cands.length - 1), 1)[0];
      bd.type = type;
      bd.name = type === 'tavern' || type === 'inn' ? nextTavernName()
        : type === 'barracks' ? (s.tier === 'town' ? "Reeve's Hall" : "Sheriff's Office")
        : type === 'mill' ? `${s.name} Mill` : `${TYPES[type].label} of ${bd.owner}`;
    }
  };
  for (const bd of buildings) if (bd.type === 'barracks') bd.name = rng.chance(0.5) ? 'Watch House' : 'Guard Post';
  ensure('tavern', s.boom ? 6 : 1, ['house', 'farmhouse'], s.tier === 'village' ? 12 : 60);
  if (s.boom) {
    const gh = buildings.filter((x) => x.type === 'house' && x.w * x.h > 60).slice(0, 2);
    for (const bd of gh) { bd.type = 'shop'; bd.shop = 'Gambling House'; bd.name = `${bd.owner.split(' ')[0]}'s Gambling House`; }
  }
  if (s.tier !== 'village' && s.tier !== 'fort') { ensure('inn', 1); ensure('barracks', 1, ['house', 'shop', 'workshop'], 80); }
  const sheriff = buildings.slice().sort((x, y) => y.w * y.h - x.w * x.h).find((x) => x.type === 'barracks');
  if (sheriff && s.tier !== 'village') { sheriff.name = s.tier === 'fort' ? "Commander's Hall" : s.tier === 'town' ? "Reeve's Hall" : "Sheriff's Office"; sheriff.chief = true; }
  const prod = s.produce || [];
  if (s.tier === 'village') {
    if (prod.includes('grain') || s.river) ensure('mill', 1, ['house', 'farmhouse', 'granary'], 40);
    if (prod.some((p) => ['iron', 'copper', 'stone'].includes(p))) ensure('minehead', 1, ['house', 'farmhouse'], 30);
    if (rng.chance(0.6)) ensure('shrine', 1, ['house'], 30);
    if (s.kind === 'crossroads hamlet') {
      // No village here: just what farmers need on the way to market, around the crossing.
      buildings.length = 0;
      gardens.length = 0;
      const plan = [['tavern', 9, 9, 14, 10], ['smithy', -23, 9, 11, 9], ['shop', 9, -21, 12, 9], ['shrine', -21, -19, 8, 8], ['house', 26, 10, 8, 6], ['house', 10, 24, 8, 6], ['house', -22, 23, 7, 6]];
      // Keep the buildings on dry ground: mirror any that would sit in the river.
      for (const [type, x0, y0, w, h] of plan.slice(0, rng.int(5, 7))) {
        let x = x0, y = y0;
        if (inWater(x + w / 2, y + h / 2, 4)) y = -y0 - h;
        if (inWater(x + w / 2, y + h / 2, 4)) y = y0 > 0 ? y0 + 30 : y0 - 30;
        if (inWater(x + w / 2, y + h / 2, 4)) continue;
        const bd = addBuilding({ x, y, w, h }, type, 'village', { district: 0 });
        if (type === 'shop') { bd.shop = 'General Store'; bd.name = `${bd.owner.split(' ')[0]}'s General Store`; }
        if (type === 'tavern') bd.name = nextTavernName();
      }
      // Every crossroads has its alehouse: find dry ground for it if the river took its spot.
      if (!buildings.some((x) => x.type === 'tavern')) {
        for (let k = 0; k < 24; k++) {
          const a2 = (k / 24) * Math.PI * 2, x = Math.cos(a2) * 30 - 7, y = Math.sin(a2) * 30 - 5;
          if (inWater(x + 7, y + 5, 4)) continue;
          const bd = addBuilding({ x, y, w: 14, h: 10 }, 'tavern', 'village', { district: 0 });
          bd.name = nextTavernName();
          break;
        }
      }
    } else if (s.kind === 'estate') {
      // The great house at the centre, barns and labourers' cottages around it.
      const big = buildings.filter((x) => x.type !== 'tavern' && x.type !== 'inn').sort((x, y) => Math.hypot(x.x, x.y) - Math.hypot(y.x, y.y) || y.w * y.h - x.w * x.h).slice(0, 4).sort((x, y) => y.w * y.h - x.w * x.h)[0];
      if (big) { big.type = 'manor'; big.name = `${big.owner.split(' ').slice(-1)[0]} ${rng.pick(['Villa', 'Hall', 'House', 'Court'])}`; big.estateHouse = true; }
      ensure('granary', 2, ['house', 'farmhouse'], 25);
      for (const bd of buildings) if ((bd.type === 'house' || bd.type === 'farmhouse') && rng.chance(0.6)) { bd.type = 'hovel'; bd.name = `Labourers' cottage`; }
    } else if (s.kind !== 'mining camp') {
      // A nucleated village belongs to a lord: his manor house stands among the houses.
      const cands = buildings.filter((x) => x.type === 'house' || x.type === 'farmhouse').sort((x, y) => y.w * y.h - x.w * x.h);
      if (cands[0]) { cands[0].type = 'manor'; cands[0].name = `The Manor of ${s.name}`; }
    }
  }

  // Farm fields outside the walls
  const fields = [];
  const camp = s.kind === 'mining camp';
  const nFields = camp ? 10 : s.tier === 'fort' ? 8 : (s.tier === 'capital' ? 70 : 45) * (s.biome === 'desert' ? 0.3 : 1);
  const ring = s.tier === 'fort' ? [1.45, 2] : [1.12, 1.9];
  // Homesteads: each farm a family's own, with the farmhouse out among its fields.
  if (s.kind === 'crossroads hamlet') {
    for (let n = 0; n < 16; n++) {
      const a = rng.range(0, Math.PI * 2), r = edge(a) * rng.range(1.8, 3.4);
      const f = { x: Math.cos(a) * r - 22, y: Math.sin(a) * r - 16, w: rng.range(36, 60), h: rng.range(28, 44), c: rng.int(0, 3) };
      if (inWater(f.x + f.w / 2, f.y + f.h / 2, 10)) continue;
      fields.push(f);
      const id = buildings.length;
      const owner = personName(rng);
      buildings.push({ id, x: f.x + 3, y: f.y + 3, w: rng.range(7, 11), h: rng.range(5, 8), ward: 'village', type: 'farmhouse', district: 0,
        seed: `${s.seed}:b${id}`, owner, name: `${owner.split(' ').slice(-1)[0]} Farm`, homestead: true });
    }
  }
  for (let n = 0; n < (s.kind === 'crossroads hamlet' ? 0 : nFields); n++) {
    const a = rng.range(0, Math.PI * 2), r = edge(a) * rng.range(ring[0], ring[1]);
    const f = camp ? { x: Math.cos(a) * r, y: Math.sin(a) * r, w: rng.range(10, 25), h: rng.range(8, 18), c: 4 }
      : { x: Math.cos(a) * r, y: Math.sin(a) * r, w: rng.range(20, 55), h: rng.range(14, 40), c: rng.int(0, 3) };
    if (inWater(f.x + f.w / 2, f.y + f.h / 2, 10)) continue;
    fields.push(f);
  }

  const wall = [];
  for (let k = 0; k < 96; k++) {
    const a = (k / 96) * Math.PI * 2, r = edge(a) * (s.tier === 'fort' ? 1.3 : 1.04);
    wall.push([Math.cos(a) * r, Math.sin(a) * r]);
  }

  // Old ruins beside the town: broken walls and foundations outside the edge.
  let ruins = null;
  if (s.ruinBeside) {
    const a = rng.range(0, Math.PI * 2), r = edge(a) * 1.28 + 20;
    const cx = Math.cos(a) * r, cy = Math.sin(a) * r, size = Math.max(25, R * 0.2);
    const walls = [];
    for (let k = 0; k < 26; k++) {
      const x = cx + rng.range(-size, size), y = cy + rng.range(-size, size);
      if (inWater(x, y, 4)) continue;
      walls.push({ x, y, w: rng.range(6, 18), h: rng.range(6, 18), broken: rng.int(0, 3) });
    }
    ruins = { x: cx, y: cy, walls, name: s.ruinBeside };
  }
  return {
    settlement: s, profile, R, ruins, angle, walled, wall, water, river,
    streets: { vs, hs }, blocks, buildings, gardens, fields, districts: dPts, god,
    riverY: river ? riverY : null, inWater,
  };
}
