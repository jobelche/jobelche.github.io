// Backgrounds, patrons, work, and how far a company's name carries.
//
// A character's background ties them to a real person in the company's home town.
// That person is their patron: the only one who will hand them work, and the source
// of a small advantage on the road.
import { makeRng } from '../gen/rng.js';
import { hexDistance } from '../gen/hexgrid.js';
import { personName } from '../gen/names.js';
import { PRODUCE } from '../gen/land.js';
import { TABLES, byKey } from '../gen/tables.js';

// ---------- trust ----------
// How a place takes a company, from home to foreigners: what each level is called, what
// it does to prices, and whether arms and rooms are to be had (data/trust.json).
export const TRUST = TABLES.trust;

const marketTown = (world, s) => {
  while (s.parent >= 0 && (s.tier === 'village' || s.tier === 'fort')) s = world.settlements[s.parent];
  return s;
};

export function trustLevel(world, homeId, targetId) {
  if (homeId < 0 || homeId == null) return null;
  const h = world.settlements[homeId], t = world.settlements[targetId];
  if (h === t) return 0;
  const ht = marketTown(world, h), tt = marketTown(world, t);
  if (ht === tt) return 1;
  if (h.realm !== t.realm || t.realm < 0) return 4;
  return hexDistance(ht.hex, tt.hex) <= 10 ? 2 : 3;
}

// Perks from the company's backgrounds can soften how a place treats them.
export function effectiveTrust(world, homeId, city, perks) {
  const base = trustLevel(world, homeId, city.settlement.id);
  if (base == null) return null;
  let t = base;
  const why = [];
  const sameRealm = world.settlements[homeId].realm === city.settlement.realm;
  if (perks.has('watch') && sameRealm && t > 2) { t = 2; why.push(KINDS.sheriff.why); }
  if (perks.has('guild') && t > 2 && city.buildings.some((b) => b.type === 'guildhall')) { t = 2; why.push(KINDS.guild.why); }
  if (perks.has('seal') && t === 4) { t = 3; why.push(KINDS.lord.why); }
  if (perks.has('faith') && t > 2 && city.buildings.some((b) => b.type === 'temple')) why.push(KINDS.faith.why);
  return { level: t, base, why, ...TRUST[t] };
}

export function travelDays(world, a, b) {
  const d = hexDistance(world.settlements[a].hex, world.settlements[b].hex);
  return Math.max(1, Math.ceil((d * 12) / 18)); // 12-mile hexes, about 18 miles a day on foot
}

// ---------- backgrounds ----------
// Each kind of background (data/backgrounds.json): the perk it gives, the titles a
// character may hold, and who in town can be the patron ("from": the sheriff, the lord,
// the keepers of so many buildings of some kinds, or the town's villages).
const BG = TABLES.backgrounds;
export const KINDS = byKey(BG.kinds);

export function backgroundsFor(world, city) {
  const s = city.settlement;
  const out = [];
  const add = (kind, b, vars) => {
    const K = KINDS[kind];
    K.titles.forEach((t, k) => {
      const fill = (x) => x.replace('{p}', vars.p || '').replace('{b}', vars.b || '').replace('{role}', vars.role || '').replace('{v}', vars.v || '');
      out.push({ id: `${kind}:${b ? b.id : vars.vid}:${k}`, kind, bid: b ? b.id : null, vid: vars.vid ?? null, patron: vars.p || vars.b || vars.v, place: vars.b || vars.v, title: fill(t), perk: K.perk, perkText: fill(K.perkText) });
    });
  };
  const B = city.buildings;
  for (const K of BG.kinds) {
    if (K.from === 'chief') {
      const sheriff = B.find((b) => b.chief);
      if (sheriff) add(K.key, sheriff, { p: sheriff.owner, b: sheriff.name, role: BG.sheriffRole[s.tier] || BG.sheriffRole.default });
    } else if (K.from === 'lord') {
      const lord = B.find((b) => b.type === 'keep') || B.filter((b) => b.type === 'manor').sort((a, b) => b.w * b.h - a.w * a.h)[0];
      if (lord) add(K.key, lord, { p: lord.owner, b: lord.name });
    } else if (K.from === 'villages') {
      for (const v of s.villages) {
        const vs = world.settlements[v];
        const before = out.length;
        add(K.key, null, { v: vs.name, vid: v, p: vs.name });
        // (Where the country is not in villages, the titles are those of its homesteads, estates or hamlets.)
        const alt = BG.villageTitles[vs.pattern];
        if (alt) alt.forEach((t, k) => { if (out[before + k]) out[before + k].title = t.replace('{v}', vs.name); });
      }
    } else {
      const from = B.filter((b) => K.from.types.includes(b.type));
      (K.from.max ? from.slice(0, K.from.max) : from).forEach((b) => add(K.key, b, { p: b.owner, b: b.name }));
    }
  }
  return out;
}

// ---------- work ----------
// The errands each kind of patron hands out (data/jobs.json). Each says where it sends
// the company ("target": ways of choosing a place, tried in turn until one finds
// somewhere), what it is called and what the patron says, the days it adds to the
// journey there and back, and the pay by the day. In the wording {p} is the patron, {t}
// the place, {s} the home town, and {letter}, {crime}, {person}, {office} and {goods}
// are filled in as they are met.
const J = TABLES.jobs;
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);

export function jobsFor(world, s, bg) {
  const rng = makeRng(`${s.seed}:jobs:${bg.kind}:${bg.bid ?? bg.vid}`);
  const all = world.settlements;
  const own = s.villages.map((v) => all[v]);
  const realm = all.filter((o) => o !== s && o.realm === s.realm && o.realm >= 0);
  const towns = realm.filter((o) => o.tier !== 'village');
  const outskirts = realm.filter((o) => hexDistance(o.hex, s.hex) >= 8).sort((a, b) => hexDistance(b.hex, s.hex) - hexDistance(a.hex, s.hex));
  const foreign = all.filter((o) => o.realm !== s.realm && o.tier !== 'village').sort((a, b) => hexDistance(a.hex, s.hex) - hexDistance(b.hex, s.hex));
  const missing = (cat) => all.filter((o) => o.tier !== 'village' && o !== s && o.supply.includes(cat)).sort((a, b) => hexDistance(a.hex, s.hex) - hexDistance(b.hex, s.hex))[0];
  const p = bg.patron;
  const jobs = [];
  let goods = '';
  // The ways of choosing where a job leads.
  const find = {
    far: () => (outskirts.length ? rng.pick(outskirts.slice(0, Math.max(3, Math.ceil(outskirts.length / 2)))) : rng.pick(towns)), // somewhere on the edge of the realm
    own: () => rng.pick(own),                                         // one of the town's own villages
    town: () => rng.pick(towns),                                      // any town of the realm
    near: () => rng.pick(own.concat(towns.slice(0, 3))),              // a village, or one of the first towns
    greatTown: () => rng.pick(towns.filter((o) => o.tier !== 'town')), // a city, a capital or a fort
    capital: () => rng.pick(towns.filter((o) => o.tier === 'capital')),
    foreign: () => foreign[0],                                        // the nearest town of another realm
    brewer: () => own.find((v) => v.produce.some((x) => PRODUCE[x] && PRODUCE[x].brews)),
    lacking: () => { const cat = rng.pick(J.trades.filter((c) => !s.supply.includes(c))); goods = J.goods[cat]; return cat && missing(cat); }, // the nearest town with something this one lacks
    source: (job) => missing(job.of),                                 // the nearest town with one named thing
    home: () => all[bg.vid],                                          // the patron's own village
  };
  for (const job of J.work[bg.kind] || []) {
    let target;
    for (const how of job.target) { target = find[how](job); if (target) break; }
    if (!target) continue;
    if (job.lacks && s.supply.includes(job.lacks)) continue;
    if (job.chance != null && !rng.chance(job.chance)) continue;
    const words = { p: () => p, t: () => target.name, s: () => s.name, goods: () => goods, office: () => J.offices[target.tier] || J.offices.default,
      letter: () => rng.pick(J.letters), crime: () => rng.pick(J.crimes), person: () => personName(rng) };
    const fill = (text) => text.replace(/\{(\w+)\}/g, (m, k) => (words[k] ? words[k]() : m));
    const title = fill(job.title), detail = fill(job.detail), rate = job.rate || J.rate;
    const days = travelDays(world, s.id, target.id) * 2 + (job.extra || 0);
    jobs.push({ target: target.id, title, detail, days, pay: days * rng.int(rate[0], rate[1]) * 10, from: p });
  }
  return jobs;
}

export { cap };
