// Storylines: what is happening now in each realm, threads that run through several real
// places, and what is said in the taverns (data/stories.json).
//
// The map is made to lie beside other people's tabletop games, so this is written for
// whoever runs the table. Nothing here adds to the world: it is all read off the finished
// world, from its seed, and every line points at something that is really on the map: a
// town, a road, a ruin, a province and its governor, a crossing, a find of the hex crawl.
// The tables say what may be said and when ("needs", against what is known of the realm);
// the 'casts' below find the real things a line is about. A realm with no river has no
// sickness on its river; a realm with one province has no rival governors.
import { TABLES } from './tables.js';
import { makeRng } from './rng.js';
import { allowed, landTraits } from './traits.js';
import { personName } from './names.js';
import { customTraits } from './culture.js';
import { PRODUCE } from './land.js';
import { exploreHex } from './hexcrawl.js';
import { riverLines, nearestRiver } from './riverlines.js';
import { HEX, hexAt } from './hexgrid.js';
import { domainAt } from './landread.js';

export const STORIES = TABLES.stories;
const S = STORIES, MI = 12 / (HEX * Math.sqrt(3)); // miles to one unit of the map
const xy = (p) => (p.x != null ? [p.x, p.y] : p.at);
const miles = (a, b) => { const [ax, ay] = xy(a), [bx, by] = xy(b); return Math.hypot(ax - bx, ay - by) * MI; };
const dirOf = (from, to, turn = 0) => { const [ax, ay] = xy(from), [bx, by] = xy(to); return S.words.dirs[(((Math.round(Math.atan2(by - ay, bx - ax) / (Math.PI / 4)) + turn) % 8) + 8) % 8]; };
const roundMiles = (m) => (m < 10 ? Math.max(1, Math.round(m)) : Math.round(m / 5) * 5);
const lower = (t) => t.charAt(0).toLowerCase() + t.slice(1);
const upper = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const article = (t) => (/[^s]s$/.test(t) ? `the ${lower(t)}` : `${/^[aeiou]/i.test(t) ? 'an' : 'a'} ${lower(t)}`); // ("the standing stones", "an old barrow")
const bare = (t) => t.replace(/^the /i, '');
// A line with its real things put in. (A sentence that begins with one begins with a capital.)
export function fill(text, slots) {
  const out = text.replace(/\{(\w+)\}/g, (m, k) => (slots[k] != null ? String(slots[k]) : m));
  return out.replace(/(^|[.!?:] )([a-z])/g, (m, a, b) => (a === ': ' ? m : a + b.toUpperCase()));
}
const hexName = (h) => `Hex ${String(h.col).padStart(2, '0')}${String(h.row).padStart(2, '0')}`;
const townPlace = (s) => ({ kind: 'town', id: s.id, name: s.name });
const hexPlace = (world, i) => ({ kind: 'hex', id: i, name: hexName(world.hexes[i]) });
const ruinPlace = (r) => ({ kind: 'ruin', id: r.id, name: r.name, hex: r.hex });

// ---- What is known of a realm ----------------------------------------------------------
function realmTraits(world, realm) {
  const t = {}, mine = world.settlements.filter((s) => s.realm === realm.id);
  const now = realm.rulers && realm.rulers[realm.rulers.length - 1], years = now ? Math.max(0, -now.from) : 10;
  if (years >= 22) t['ruler:old'] = 1;
  if (years <= 5) t['ruler:new'] = 1;
  if (realm.order) t[`order:${realm.order}`] = 1;
  if (world.realms.length > 1) t.neighbour = 1;
  for (const e of world.chronicle) {
    if (e.kind === 'war' && e.realms && e.realms.includes(realm.id) && (e.to ?? e.year) >= -20) t['war:recent'] = 1;
    if (e.kind === 'event' && e.realm === realm.id && e.what === 'rising') t['rising:past'] = 1;
  }
  if (world.ruins.some((r) => world.hexes[r.hex] && world.hexes[r.hex].realm === realm.id)) t.ruins = 1;
  // (And what its ruling people is made of: a kin that marries its towns to rivers has other
  // troubles than one that burns its books: gen/culture.js, customTraits.)
  for (const k of customTraits(realm.culture)) t[k] = 1;
  if (mine.some((s) => s.river)) t.river = 1;
  if (mine.some((s) => s.kind === 'mining camp')) t.mines = 1;
  const cap = world.settlements[realm.capital], land = cap && world.hexes[cap.hex] ? landTraits(world.hexes[cap.hex]) : {};
  for (const k of ['dry', 'cold', 'warm', 'wet', 'desert']) if (land[k]) t[k] = land[k];
  return { t, mine, years };
}

// ---- The casts: the real things a line is about -----------------------------------------
// Each finds what it is named for in one realm, or says there is none (null). What it
// finds goes into the line by name ({town}); the same thing under a '_' is the place itself.
function makeCasts(world, realm, K, rng) {
  const W = world, mine = K.mine, towns = mine.filter((s) => s.tier !== 'village' && !s.kind);
  const provinces = realm.provinces.map((i) => W.provinces[i]).filter((p) => p && p.governor && W.settlements[p.seat]);
  const provinceOf = (s) => (s.province >= 0 ? W.provinces[s.province] : null);
  const lordOf = (p) => (p && p.governor ? { governor: p.governor, govTitle: p.title, province: p.name } : { governor: `${realm.ruler}'s steward`, govTitle: 'steward', province: p ? p.name : realm.name });
  const person = (ck) => personName(rng, ck || realm.culture);
  const ruinsHere = W.ruins.filter((r) => W.hexes[r.hex] && W.hexes[r.hex].realm === realm.id);
  const C = {
    capital() { const s = W.settlements[realm.capital]; return s ? { capital: s.name, _capital: townPlace(s) } : null; },
    rivals() {
      if (provinces.length < 2) return null;
      const [a, b] = rng.shuffle([...provinces]);
      return { governor: a.governor, province: a.name, seatA: W.settlements[a.seat].name, _seatA: townPlace(W.settlements[a.seat]), rival: b.governor, province2: b.name, seatB: W.settlements[b.seat].name, _seatB: townPlace(W.settlements[b.seat]), govTitle: a.title };
    },
    province() {
      if (!provinces.length) return null;
      const p = rng.pick(provinces), s = W.settlements[p.seat];
      return { ...lordOf(p), town: s.name, _town: townPlace(s) };
    },
    road() {
      const R = W.roads.map((r, i) => [r, i]).filter(([r]) => r.a != null && r.b != null && W.settlements[r.a] && W.settlements[r.b] && W.settlements[r.a].realm === realm.id && W.settlements[r.b].realm === realm.id && r.path && r.path.length >= 3);
      if (!R.length) return null;
      const [r, i] = rng.pick(R), flip = rng.chance(0.5), a = W.settlements[flip ? r.b : r.a], b = W.settlements[flip ? r.a : r.b];
      const exit = (a.exits || []).find((e) => e.to && e.to.includes(b.id));
      return { town: a.name, _town: townPlace(a), other: b.name, _other: townPlace(b), roadKind: exit ? exit.kind : r.ancient ? 'old road' : 'road', _road: i, _flip: flip, good: goodOf(a), ...lordOf(provinceOf(b)) };
    },
    // A place on that road, and somewhere off it to be led to: a ruin if one is near, else a
    // find of the hex crawl, else the nearest hex off the road.
    roadside(slots) {
      const r = slots._road != null ? W.roads[slots._road] : null, from = W.settlements[slots._town.id];
      let hi = -1;
      if (r) { const path = slots._flip ? [...r.path].reverse() : r.path; hi = path[Math.max(1, Math.min(path.length - 2, Math.round(path.length * rng.range(0.35, 0.65))))]; }
      else {
        // (No road in the tale: a spot of open country a few miles out of the town.)
        const round = W.hexes.filter((x) => !x.water && x.settlement < 0 && x.i !== from.hex && miles(x, from) < 26);
        if (round.length) hi = rng.pick(round).i;
      }
      const h = W.hexes[hi];
      if (!h) return null;
      const out = { _roadHex: hexPlace(W, hi), miles: roundMiles(miles(from, h)) };
      const near = W.ruins.map((x) => [x, miles(x, h)]).filter(([, d]) => d < 45).sort((p, q) => p[1] - q[1])[0];
      if (near) return { ...out, lair: `the ruins of ${near[0].name}`, _lair: ruinPlace(near[0]) };
      const round = W.hexes.filter((x) => !x.water && x.i !== hi && !x.road && x.settlement < 0 && miles(x, h) < 30).sort((p, q) => miles(p, h) - miles(q, h));
      for (const x of round.slice(0, 18)) {
        const ex = exploreHex(W, x);
        if (ex.landmark) return { ...out, lair: `the ${bare(ex.landmark)}`, _lair: hexPlace(W, x.i) };
        if (ex.feature) return { ...out, lair: article(ex.feature[0]), _lair: hexPlace(W, x.i) };
      }
      if (!round.length) return null;
      return { ...out, lair: `the empty country ${dirOf(h, round[0])} of there`, _lair: hexPlace(W, round[0].i) };
    },
    border() {
      const others = W.realms.filter((o) => o.id !== realm.id && W.settlements[o.capital]);
      if (!others.length || !towns.length) return null;
      const cap = W.settlements[realm.capital] || towns[0];
      const o = others.sort((p, q) => miles(W.settlements[p.capital], cap) - miles(W.settlements[q.capital], cap))[0], oc = W.settlements[o.capital];
      const pool = towns.filter((s) => s.id !== realm.capital), s = (pool.length ? pool : towns).sort((p, q) => miles(p, oc) - miles(q, oc))[rng.int(0, Math.min(1, Math.max(0, pool.length - 1)))];
      const war = W.chronicle.filter((e) => e.kind === 'war' && e.realms && e.realms.includes(realm.id) && e.realms.includes(o.id)).pop();
      return { neighbour: bare(o.name), town: s.name, _town: townPlace(s), war: war ? war.name : S.words.noWar, good: goodOf(s) };
    },
    river() {
      const lines = riverLines(W.terrain, W.seed), by = new Map();
      for (const s of mine) {
        if (!s.river) continue;
        const q = nearestRiver(lines, s.x, s.y, 4);
        if (!q) continue;
        if (!by.has(q.r)) by.set(q.r, []);
        by.get(q.r).push(s);
      }
      const groups = [...by.entries()].filter(([, l]) => l.length >= 2);
      if (!groups.length) return null;
      const [r, l] = rng.pick(groups), hgt = (s) => (W.hexes[s.hex] ? W.hexes[s.hex].h : 0);
      const [a, b] = rng.shuffle([...l]).slice(0, 2).sort((p, q) => hgt(q) - hgt(p)); // (the higher is upstream)
      return { town: a.name, _town: townPlace(a), other: b.name, _other: townPlace(b), _river: r };
    },
    // Up the river from the upper town: where what fouls it lies.
    upstream(slots) {
      const r = slots._river, a = W.settlements[slots._town.id];
      if (!r || !a) return null;
      const P = r.pts, hOf = (p) => { const h = W.hexes[hexAt(p[0], p[1])]; return h ? h.h : 0; };
      const up = hOf(P[0]) >= hOf(P[P.length - 1]) ? 1 : -1; // (which end of the line is the head of the river)
      let k = 0, bd = Infinity;
      for (let i = 0; i < P.length; i += 8) { const d = Math.hypot(P[i][0] - a.x, P[i][1] - a.y); if (d < bd) { bd = d; k = i; } }
      const want = rng.range(14, 28) / MI;
      let p = P[k];
      for (let i = k; i >= 0 && i < P.length; i -= up * 4) { p = P[i]; if (Math.hypot(p[0] - a.x, p[1] - a.y) >= want) break; }
      const hi = hexAt(p[0], p[1]);
      if (hi < 0 || !W.hexes[hi] || hi === a.hex) return null;
      return { _source: hexPlace(W, hi), sourceThing: rng.pick(S.threads.sources), colour: rng.pick(S.threads.colours) };
    },
    ruin() {
      if (!ruinsHere.length) return null;
      const r = rng.pick(ruinsHere), near = [...mine].sort((p, q) => miles(p, r) - miles(q, r))[0];
      return { ruin: r.name, ruinKind: r.kind, empire: W.empires[r.empire] ? W.empires[r.empire].name : 'old empire', _ruin: ruinPlace(r), town: near.name, _town: townPlace(near), ...lordOf(provinceOf(near)) };
    },
    ruinPair() {
      const byEmpire = new Map();
      for (const r of W.ruins) { if (!byEmpire.has(r.empire)) byEmpire.set(r.empire, []); byEmpire.get(r.empire).push(r); }
      const cap = W.settlements[realm.capital];
      const groups = [...byEmpire.values()].filter((l) => l.length >= 2 && l.some((r) => ruinsHere.includes(r)));
      if (!groups.length || !cap) return null;
      const l = rng.pick(groups), a = rng.pick(l.filter((r) => ruinsHere.includes(r))), b = l.filter((r) => r !== a).sort((p, q) => miles(p, a) - miles(q, a))[0];
      const near = [...mine].sort((p, q) => miles(p, b) - miles(q, b))[0];
      return { ruin: a.name, ruinKind: a.kind, _ruin: ruinPlace(a), ruin2: b.name, ruinKind2: b.kind, _ruin2: ruinPlace(b), empire: W.empires[a.empire] ? W.empires[a.empire].name : 'old empire', ...lordOf(provinceOf(near)) };
    },
    city() {
      const l = mine.filter((s) => s.tier === 'city' || s.tier === 'capital');
      if (!l.length) return null;
      const s = rng.pick(l);
      return { town: s.name, _town: townPlace(s) };
    },
    shrine() {
      const f = (W.faiths || []).find((x) => x.family === realm.family) || (W.faiths || [])[0];
      const pool = towns.filter((s) => s.id !== realm.capital);
      if (!f || !towns.length) return null;
      const s = rng.pick(pool.length ? pool : towns);
      return { god: f.god, shrineTown: s.name, _shrineTown: townPlace(s) };
    },
    mine() {
      const l = mine.filter((s) => s.kind === 'mining camp');
      if (!l.length || !towns.length) return null;
      const s = rng.pick(l), market = s.parent >= 0 && W.settlements[s.parent] ? W.settlements[s.parent] : [...towns].sort((p, q) => miles(p, s) - miles(q, s))[0];
      const mid = hexAt((s.x + market.x) / 2, (s.y + market.y) / 2);
      return { town: s.name, _town: townPlace(s), other: market.name, _other: townPlace(market), ...lordOf(provinceOf(market)), _roadHex: mid >= 0 && W.hexes[mid] && !W.hexes[mid].water ? hexPlace(W, mid) : townPlace(market) };
    },
  };
  // The people a line names, of the realm's own folk; and what holds of the realm whatever is cast.
  const base = () => {
    const out = { realm: realm.name, rulerName: realm.rulerName || realm.ruler, title: realm.ruler, titleBare: bare(realm.ruler), years: K.years };
    for (const k of ['patron', 'buyer', 'clerk', 'priest', 'healer', 'keeper', 'scholar', 'elder', 'captain', 'finder']) out[k] = person();
    return out;
  };
  // Everything a line asks for, or null if any of it is not to be had here. (A later cast
  // may lean on an earlier: the road's side needs the road. What is cast first keeps its
  // names: a later cast adds only what is not yet said.)
  const cast = (names) => {
    let slots = base();
    for (const n of names || []) {
      const got = C[n] ? C[n](slots) : null;
      if (!got) return null;
      slots = { ...got, ...slots };
    }
    return slots;
  };
  return { cast, lordOf, provinces };
}
const goodOf = (s) => { const k = (s.produce || [])[0]; return k && PRODUCE[k] ? lower(PRODUCE[k].label).replace(' & ', ' and ') : 'salt'; };

// ---- The world's storylines --------------------------------------------------------------
const cache = new WeakMap();
export function storiesOf(world) {
  let out = cache.get(world);
  if (out) return out;
  const rng = makeRng(`${world.seed}:stories`);
  const events = [], threads = [], known = new Map();
  for (const realm of world.realms) {
    const K = realmTraits(world, realm), casts = makeCasts(world, realm, K, rng);
    known.set(realm.id, { K, casts, gives: {} });
    // What is happening now: one or two things, drawn from what is true of the realm.
    const want = K.mine.length <= S.now.small ? 1 : rng.int(S.now.perRealm[0], S.now.perRealm[1]);
    const pool = S.now.events.filter((e) => allowed(e, K.t));
    for (let n = 0, tries = 0; n < want && pool.length && tries < 12; tries++) {
      const e = rng.weighted(pool.map((x) => [x, x.weight || 1])), slots = casts.cast(e.cast);
      pool.splice(pool.indexOf(e), 1);
      if (!slots) continue;
      // (Where it is: the real places the line as written names.)
      const text = fill(rng.pick(e.text), slots), cast = Object.entries(slots).filter(([k, v]) => k[0] === '_' && v && v.kind).map(([, v]) => v);
      const named = cast.filter((p) => text.includes(p.name)), where = named.length ? named : cast;
      events.push({ id: events.length, key: e.key, title: e.title, realm: realm.id, text, talk: e.talk.map((t) => fill(t, slots)), garbled: (e.garbled || []).map((t) => fill(t, slots)), really: e.really ? fill(e.really, slots) : '', where });
      for (const g of e.gives || []) known.get(realm.id).gives[g] = 1;
      n++;
    }
  }
  // Threads: each three or four steps in different real places.
  const total = Math.max(S.threads.least, Math.min(S.threads.most, Math.round(world.settlements.length / S.threads.per)));
  const used = new Set(), starts = new Set(), told = new Map();
  // (A tale told a second time in one world is told in other words.)
  const freshHook = (T) => { const had = told.get(T.key) || [], left = T.hook.filter((h) => !had.includes(h)), h = rng.pick(left.length ? left : T.hook); told.set(T.key, [...had, h]); return h; };
  for (let tries = 0; threads.length < total && tries < total * 8; tries++) {
    const realm = rng.weighted(world.realms.map((r) => [r, Math.max(1, known.get(r.id).K.mine.length)])), kn = known.get(realm.id);
    const ctx = { ...kn.K.t, ...kn.gives };
    const pool = S.threads.list.filter((t) => allowed(t, ctx) && !used.has(`${realm.id}:${t.key}`));
    if (!pool.length) continue;
    // (A tale already told somewhere in the world is told again elsewhere only now and then.)
    const T = rng.weighted(pool.map((x) => [x, (x.weight || 1) / (1 + 40 * threads.filter((t) => t.key === x.key).length)])), slots = kn.casts.cast(T.cast);
    used.add(`${realm.id}:${T.key}:${tries >> 3}`); // (the same thread may come again in a large realm, a good deal later)
    if (!slots) { used.add(`${realm.id}:${T.key}`); continue; }
    const steps = [];
    for (const st of T.steps) {
      const place = slots[`_${st.at}`];
      if (!place) { steps.length = 0; break; }
      steps.push({ place, text: fill(st.text, slots) });
    }
    const key0 = steps.length ? `${steps[0].place.kind}:${steps[0].place.id}` : '';
    if (steps.length < 3 || starts.has(key0) || new Set(steps.map((x) => `${x.place.kind}:${x.place.id}`)).size < 3) continue;
    starts.add(key0); used.add(`${realm.id}:${T.key}`);
    threads.push({ id: threads.length, key: T.key, title: T.title, realm: realm.id, hook: fill(freshHook(T), slots), steps });
  }
  // Where each touches the map.
  const byTown = new Map(), byHex = new Map();
  const note = (place, what) => {
    const M = place.kind === 'town' ? byTown : byHex, id = place.kind === 'ruin' ? place.hex : place.id;
    if (!M.has(id)) M.set(id, { events: [], steps: [] });
    const e = M.get(id);
    if (what.event) { if (!e.events.includes(what.event)) e.events.push(what.event); return; }
    // (A thread that comes back to where it began is one thread there, with both its steps.)
    const had = e.steps.find((x) => x.thread === what.thread);
    if (had) had.ns.push(what.n); else e.steps.push({ ...what, ns: [what.n] });
  };
  for (const e of events) for (const p of e.where) note(p, { event: e });
  for (const t of threads) t.steps.forEach((st, n) => note(st.place, { thread: t, n }));
  out = { events, threads, byTown, byHex };
  cache.set(world, out);
  return out;
}
// Where a place of a storyline is on the map.
export function placeAt(world, place) {
  if (place.kind === 'town') return xy(world.settlements[place.id]);
  if (place.kind === 'ruin') return xy(world.ruins[place.id]);
  return xy(world.hexes[place.id]);
}

// ---- What is said in the taverns ------------------------------------------------------------
// Each thing said points at something real; whether what is said of it is so is told beside
// it, for whoever runs the table. 'city' (the town as laid out) adds talk of its quarters.
const talkCache = new WeakMap();
export function rumoursFor(world, s, city = null) {
  let M = talkCache.get(world);
  if (!M) talkCache.set(world, (M = new Map()));
  const key = `${s.id}:${city ? 1 : 0}`;
  if (M.has(key)) return M.get(key);
  const ST = storiesOf(world), R = S.rumours, rng = makeRng(`${world.seed}:talk:${s.id}`);
  const here = { x: xy(s)[0], y: xy(s)[1] }, reach = (k) => R.reach[k];
  const realm = s.realm >= 0 ? world.realms[s.realm] : null;
  const far = (p) => ({ miles: roundMiles(miles(here, p)), dir: dirOf(here, p), wrongDir: dirOf(here, p, 4) });
  const cands = []; // [kind key, slots, link]
  // Ruins near.
  for (const [r, d] of world.ruins.map((x) => [x, miles(here, x)]).filter(([, d]) => d > 3 && d <= reach('ruin')).sort((a, b) => a[1] - b[1]).slice(0, 2)) {
    cands.push(['ruin', { ruin: r.name, ruinKind: r.kind, empire: world.empires[r.empire] ? world.empires[r.empire].name : 'old empire', age: Math.round(-r.abandoned), ...far(r) }, ruinPlace(r)]);
  }
  // The realm's wars.
  if (realm) for (const e of world.chronicle.filter((x) => x.kind === 'war' && x.realms && x.realms.includes(realm.id)).slice(-2)) {
    const b = (world.battles || []).find((x) => x.war === e.name), o = world.realms[e.realms.find((i) => i !== realm.id)];
    const link = e.place != null && world.settlements[e.place] ? townPlace(world.settlements[e.place]) : null;
    // (Where it was fought is this realm's own land, or the other's, or neither's; and whether either had the better of it.)
    const field = e.place != null && world.settlements[e.place] ? world.settlements[e.place].realm : e.at ? domainAt(world, e.at).realm : -1;
    const A = world.realms[e.realms[0]], B = world.realms[e.realms[1]], end = (S.words.outcomes[e.outcome] || S.words.outcomes.draw).replace('{a}', A ? bare(A.name) : 'one').replace('{b}', B ? bare(B.name) : 'other');
    cands.push(['war', { _is: { undecided: e.outcome === 'draw' || e.outcome === 'truce' ? 1 : 0, 'fought:theirs': o && field === o.id ? 1 : 0 }, war: e.name, battle: (b && b.place) || (link && link.name) || 'the border', neighbour: o ? bare(o.name) : 'enemy', years: Math.round(-e.year), cause: S.words.causes[e.cause] || 'an old grudge', outcome: end }, link]);
  }
  // What the town is short of, and who makes it.
  {
    const own = new Set([...(s.produce || []), ...((s.villages || []).flatMap((v) => (world.settlements[v] || {}).produce || []))]), seen = new Set();
    const makers = world.settlements.filter((o) => o.id !== s.id && (o.produce || []).length && miles(here, o) <= reach('good')).sort((a, b) => miles(here, a) - miles(here, b));
    for (const o of makers) for (const k of o.produce) {
      if (own.has(k) || seen.has(k) || !PRODUCE[k] || cands.filter((c) => c[0] === 'short').length >= 2) continue;
      seen.add(k);
      const label = PRODUCE[k].label.replace(' & ', ' and ');
      cands.push(['short', { good: label, goodLower: lower(label), other: o.name, ...far(o) }, townPlace(o)]);
    }
  }
  // What is happening in the realm, and the threads that begin within reach.
  if (realm) for (const e of ST.events.filter((x) => x.realm === realm.id)) cands.push(['now', { talk: rng.pick(e.talk), garbled: e.garbled.length ? rng.pick(e.garbled) : rng.pick(e.talk), reallyEvent: e.really }, e.where[0] || null]);
  for (const t of ST.threads) {
    const at = placeAt(world, t.steps[0].place), d = Math.hypot(at[0] - here.x, at[1] - here.y) * MI;
    if (d <= reach('thread')) cands.push(['thread', { hook: t.hook }, t.steps[0].place, d]);
  }
  // Finds of the hex crawl near by.
  {
    const near = world.hexes.filter((h) => !h.water && miles(here, h) <= reach('find') && miles(here, h) > 4).sort((a, b) => miles(here, a) - miles(here, b));
    let n = 0;
    for (const h of near) {
      if (n >= 2) break;
      const ex = exploreHex(world, h);
      if (!ex.feature && !ex.landmark) continue;
      const find = ex.feature ? article(ex.feature[0]) : `the ${bare(ex.landmark)}`;
      cands.push(['find', { find, findLower: find, findText: ex.feature ? ex.feature[1] : '', ...far(h) }, hexPlace(world, h.i)]); n++;
    }
  }
  // The nearest crossing.
  {
    const c = (world.crossings || []).map((x) => [x, miles(here, x)]).filter(([, d]) => d > 2 && d <= reach('crossing')).sort((a, b) => a[1] - b[1])[0];
    if (c) { const hi = hexAt(c[0].x, c[0].y); cands.push(['crossing', { crossing: c[0].kind, ...far(c[0]) }, hi >= 0 && world.hexes[hi] ? hexPlace(world, hi) : null]); }
  }
  // The lords of the provinces.
  if (realm) {
    const provs = realm.provinces.map((i) => world.provinces[i]).filter((p) => p && p.governor && world.settlements[p.seat]);
    const own = provs.find((p) => p.id === s.province), p = own && rng.chance(0.6) ? own : provs.length ? rng.pick(provs) : null;
    if (p) cands.push(['lord', { governor: p.governor, govTitle: p.title, seat: world.settlements[p.seat].name, title: realm.ruler }, townPlace(world.settlements[p.seat])]);
  }
  // A quarrel between two quarters of the town itself.
  if (city && city.districts && city.districts.length >= 2) {
    const [a, b] = rng.shuffle(city.districts.map((d) => bare(d.name))).slice(0, 2);
    cands.push(['feud', { quarterA: a, quarterB: b }, null]);
  }
  // As many as a place of this size hears, the likelier kinds oftener, no two alike.
  const want = R.count[s.kind ? 'other' : s.tier] || R.count.other, kinds = Object.fromEntries(R.kinds.map((k) => [k.key, k])), out = [];
  const pool = cands.filter((c) => kinds[c[0]]);
  while (out.length < want && pool.length) {
    const c = rng.weighted(pool.map((x) => [x, (kinds[x[0]].weight || 1) / (1 + out.filter((o) => o.kind === x[0]).length * 3)]));
    pool.splice(pool.indexOf(c), 1);
    const K = kinds[c[0]];
    let truth = K.truth || rng.weighted(Object.entries(R.truth));
    if (!K[truth] || !K[truth].length) truth = K.true ? 'true' : Object.keys(K).find((k) => Array.isArray(K[k]));
    // (A line may be a plain one, or one with what it needs of the thing it is about.)
    const lines = K[truth].filter((l) => typeof l === 'string' || allowed(l, c[1]._is || {})), line = rng.pick(lines.length ? lines : K[truth]);
    const text = fill(typeof line === 'string' ? line : line.text, c[1]).replace(/\s+$/, '');
    if (out.some((o) => o.text === text)) continue; // (two wars that ended alike are not told twice in the same words)
    const really = K.really && K.really[truth] ? fill(K.really[truth], c[1]) : '';
    out.push({ kind: c[0], text, truth, label: R.words[truth] || truth, really, link: c[2] && !(c[2].kind === 'town' && c[2].id === s.id) ? c[2] : null }); // (no need to be sent to the town one is in)
  }
  M.set(key, out);
  return out;
}
// What one tavern's keeper will tell: a few of the town's rumours, not the same few at every bar.
export function barTalk(world, city, b) {
  const all = rumoursFor(world, city.settlement, city), rng = makeRng(`${world.seed}:bar:${city.settlement.id}:${b.id}`);
  return rng.shuffle([...all]).slice(0, Math.min(all.length, rng.int(S.rumours.bar[0], S.rumours.bar[1])));
}
