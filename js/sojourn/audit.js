// The audit: every place where one part of a world contradicts another, counted.
//
// A world is built in layers, each inheriting what the ones before it settled
// (gen/traits.js). The audit reads the finished world as a traveller with a tally stick
// would, and counts where a later layer says something an earlier one rules out: a
// realm claiming country nobody of its own lives near, a toll bridge with no road, a town
// ruled by priests with no temple, a god with two offices, a tale told of two towns.
// Each check gives a count, how many were looked at, and a few examples. Checks that ask
// a table whether its own conditions hold ("unfit") should always count nothing: they
// are there to catch a table edited wrongly.
//
// `visited` is the list of town records the sojourner copied out (places/facts.js), for
// the checks that need a town's buildings; without it those checks are left out.
import { exploreHex, hexTraits, nearestPlace } from '../gen/hexcrawl.js';
import { hexDistance, neighbors, within, MILES_PER_HEX, HEX, hexAt } from '../gen/hexgrid.js';
import { settlementProfile } from '../places/profile.js';
import { styleOf } from '../gen/styles.js';
import { CULTURES, wayOf, wayFits, peopleState } from '../gen/culture.js';
import { defaultFaith, patronOf } from '../gen/faith.js';
import { allowed } from '../gen/traits.js';
import { TABLES } from '../gen/tables.js';
import { isHigh, PRODUCE } from '../gen/land.js';
import { fallFits } from '../gen/chronicle.js';
import { provinceTitles } from '../gen/realms.js';
import { calendarOf, unfitMonths, YEAR_DAYS } from '../gen/calendar.js';
import { waterOf, wayOverWater, sailCosts, SEA } from '../gen/sea.js';
import { roadReach } from '../gen/landways.js';
import { cellAt } from '../gen/domains.js';
import { riverLines } from '../gen/riverlines.js';
import { districtsOf } from '../places/districts.js';
import { PATTERNS, THIN_FOLK, countryNote } from '../gen/population.js';
import { fieldSystem, farmTraits, USE_KEYS } from '../places/fields.js';
import { BUILT_MARKS } from '../places/facts.js';
import { burialOf, burialTraits } from '../gen/burial.js';

const FSG = TABLES.fsg, X = TABLES.hexcrawl, REALMS = TABLES.realms, SETTING = TABLES.setting || {};
const WORKS = /Toll bridge|Hunting lodge|Wayside shrine|Waystation|Charcoal|Ferry crossing|Outlaw camp|farmstead/;
const few = (list, n = 6) => list.slice(0, n);

export function auditWorld(world, visited = null) {
  const H = world.hexes, land = H.filter((h) => !h.water), S = world.settlements, checks = [];
  const add = (id, group, what, bad, of, extra = {}) => checks.push({ id, group, what, count: bad.length, of, examples: few(bad), ...extra });
  const byName = new Map(S.map((s) => [s.name, s]));

  // ---- Realms: what is claimed against what is held.
  {
    const far = [], huge = [], lines = [];
    for (const r of world.realms) {
      const mine = S.filter((s) => s.realm === r.id), hx = land.filter((h) => h.realm === r.id);
      let out = 0, worst = 0;
      for (const h of hx) { const d = Math.min(...mine.map((s) => hexDistance(s.hex, h.i))); worst = Math.max(worst, d); if (d > 6) out++; }
      if (out) far.push(`${r.name}: ${out} of ${hx.length} hexes lie more than 72 miles from any place of its own (the farthest ${worst * MILES_PER_HEX} miles)`);
      lines.push({ realm: r.name, claimed: hx.length, unheld: out, farthestMiles: worst * MILES_PER_HEX, beyondMaps: hx.filter((h) => h.know < 0.15).length });
    }
    for (const p of world.provinces) { const n = land.filter((h) => h.province === p.id).length; if (n > 300) huge.push(`${p.name}: ${n} hexes`); }
    add('claims.unheld', 'Realms', 'Realms that claim country far from any place of their own', far, world.realms.length, { realms: lines });
    add('claims.huge-province', 'Realms', 'Provinces of more than 300 hexes', huge, world.provinces.length);
  }
  // ---- Names and offices.
  {
    const offMap = world.realms.filter((r) => !r.name.includes(S[r.capital].name)).map((r) => `${r.name} (capital ${S[r.capital].name})`);
    add('names.realm-off-map', 'Names and offices', 'Realms named for a place that is not on the map', offMap, world.realms.length);
    const known = new Set([...S.map((s) => s.name), ...(world.ruins || []).map((r) => r.name)]);
    const lostEmpires = (world.empires || []).filter((e) => ![...known].some((n) => e.name.includes(n))).map((e) => e.name);
    add('names.empire-off-map', 'Names and offices', 'Old empires named for a place that is not on the map', lostEmpires, (world.empires || []).length);
    // No two places of one name. (A people with few names to give ran out of them: one walked
    // world had forty pairs of namesakes, and was caught only because six provinces were
    // called after the wrong one of a pair.)
    const seen = new Map();
    for (const x of S) seen.set(x.name, (seen.get(x.name) || 0) + 1);
    add('names.two-places-one-name', 'Names and offices', 'Places that share their name with another', [...seen].filter(([, n]) => n > 1).map(([name, n]) => `${name} (${n})`), S.length);
    const clash = world.provinces.filter((p) => !p.crown && p.place && byName.has(p.place) && byName.get(p.place).id !== p.seat).map((p) => `${p.name}, which is governed from ${S[p.seat].name}`);
    add('names.province-is-a-town-elsewhere', 'Names and offices', 'Provinces bearing the name of a town that lies elsewhere', clash, world.provinces.length);
    const titlesOf = (p) => provinceTitles(world.realms[p.realm].family);
    const wrong = world.provinces.filter((p) => !p.crown && p.word && titlesOf(p)[p.word] && titlesOf(p)[p.word] !== p.title).map((p) => `${p.name} under a ${p.title}`);
    const foreign = world.provinces.filter((p) => !p.crown && p.word && !titlesOf(p)[p.word]).map((p) => `${p.name}, in the ${world.realms[p.realm].name}`);
    add('office.province-word-of-another-people', 'Names and offices', "Provinces called by a word that is not their realm's people's own", foreign, world.provinces.length);
    add('office.title-does-not-fit', 'Names and offices', 'Provinces whose ruler bears the title of another kind of province', wrong, world.provinces.length);
    const held = {};
    for (const r of world.realms) if (r.rulerName) (held[r.rulerName] = held[r.rulerName] || []).push(`${r.ruler} of the ${r.name}`);
    for (const p of world.provinces) if (p.governor) (held[p.governor] = held[p.governor] || []).push(`${p.title} of the ${p.name}`);
    add('office.one-name-twice', 'Names and offices', 'One name holding more than one office', Object.entries(held).filter(([, v]) => v.length > 1).map(([k, v]) => `${k}: ${v.join(' and ')}`), Object.keys(held).length);
    add('office.no-ruler', 'Names and offices', 'Realms with no ruler to name', world.realms.filter((r) => !r.ruler || (r.rule !== 'council' && !r.rulerName)).map((r) => r.name), world.realms.length);
  }
  // ---- History.
  {
    const late = S.filter((s) => s.oldCulture && s.foundedBy == null && !s.ruinBeside).map((s) => `${s.name} (founded ${-s.founded} years ago)`);
    add('history.old-quarter-without-builders', 'History', 'Towns with a quarter in the style of an empire that neither founded them nor left a ruin beside them', late, S.filter((s) => s.oldCulture).length);
    // What the chronicle tells (gen/chronicle.js), against the dates the world already had.
    const CH = world.chronicle || [], R = world.realms, told = CH.filter((e) => e.kind !== 'age').map((e) => e.year).sort((a, b) => a - b), ages = CH.filter((e) => e.kind === 'age');
    const blank = [];
    for (let k = 0; k < told.length; k++) {
      const next = k + 1 < told.length ? told[k + 1] : 0, gap = next - told[k];
      if (gap > 300 && !ages.some((a) => a.from <= told[k] && a.to >= next)) blank.push(`${gap} years, from ${-told[k]} to ${-next} years ago`);
    }
    if (!CH.length && (world.empires || []).length) blank.push('no chronicle at all');
    add('history.blank-years', 'History', 'Stretches of more than 300 years of which nothing is told', blank, 1);
    add('history.no-chronicle', 'History', 'Realms with no remembered event (a founding, a ruler, a war)', R.filter((r) => !(r.chronicle && r.chronicle.length)).map((r) => r.name), R.length);
    const wars = CH.filter((e) => e.kind === 'war');
    add('history.war-before-realm', 'History', 'Wars fought by a realm that was not yet founded', wars.filter((w) => w.realms.some((id) => R[id].founded > w.year)).map((w) => `${w.name}, ${-w.year} years ago`), wars.length);
    add('history.battle-at-unbuilt-place', 'History', 'Battles named for a place that was not yet founded', wars.filter((w) => w.place != null && S[w.place].founded > w.year).map((w) => `${w.name}: ${S[w.place].name}`), wars.length);
    add('history.town-burned-before-it-stood', 'History', 'Towns said to have been burned in a war before they were founded', S.filter((s) => s.sacked && s.founded > s.sacked.year).map((s) => s.name), S.filter((s) => s.sacked).length);
    const crowns = R.filter((r) => r.rule === 'crown');
    const broken = crowns.filter((r) => {
      const L = r.rulers || [];
      if (!L.length || L[0].from !== r.founded || L[L.length - 1].to !== 0 || L[L.length - 1].name !== r.rulerName || L[0].name !== r.founder) return true;
      for (let k = 0; k < L.length; k++) if (L[k].to <= L[k].from || (k && L[k].from !== L[k - 1].to)) return true;
      return false;
    });
    add('history.reigns-do-not-add-up', 'History', 'Realms whose reigns do not run unbroken from the founder to the ruler who sits now', broken.map((r) => r.name), crowns.length);
    const seatless = R.filter((r) => (S[r.capital].founded > r.founded && !CH.some((e) => e.realm === r.id && e.moved)) || (r.firstSeat != null && S[r.firstSeat].founded > r.founded));
    add('history.capital-younger-than-realm', 'History', 'Realms older than their capital, with nothing told of where they were ruled from before it', seatless.map((r) => `${r.name}: ${-r.founded} years old, ${S[r.capital].name} ${-S[r.capital].founded}`), R.length);
    add('history.fall-unfit', 'History', 'Empires said to have fallen by something their country could not have suffered', (world.empires || []).filter((e) => !fallFits(world, e)).map((e) => `${e.name}: ${e.fall}`), (world.empires || []).length);
    const came = CH.filter((e) => e.kind === 'people' && !e.before);
    const lateFolk = came.filter((e) => S.some((s) => s.culture === e.people && s.foundedBy == null && s.founded < e.year));
    add('history.people-arrive-after-their-towns', 'History', 'Peoples said to have come into a country after their own oldest place in it was founded', lateFolk.map((e) => CULTURES[e.people] ? CULTURES[e.people].name : e.people), came.length);
  }
  // ---- Peoples, and what people are called.
  {
    const unfit = [];
    for (const ck of world.cultures || []) {
      const way = wayOf((world.peoples || {})[ck]);
      if (way && CULTURES[ck] && !wayFits(way, peopleState(world, ck))) unfit.push(`${CULTURES[ck].name}: ${way.key}`);
    }
    add('people.way-unfit', 'Peoples', 'Peoples whose way of life their own seats contradict (those who scorn a fixed house, ruling from a city)', unfit, (world.cultures || []).length);
    // A byname "of X" cites a town on the map; for someone of the past, one that stood then.
    const TOWN = new Set(['capital', 'city', 'town']), towns = new Map(S.filter((s) => TOWN.has(s.tier)).map((s) => [s.name, s])), free = TABLES.names.byname.noPlace;
    const cited = (name) => { const m = / of ([A-Z][^ ]*(?: [A-Z][^ ]*)?)$/.exec(name || ''); return m && !/(son|daughter) of [^ ]+$/.test(name) ? m[1] : null; };
    const living = [...world.realms.map((r) => r.rulerName), ...world.provinces.map((p) => p.governor)].filter(Boolean);
    const past = world.realms.flatMap((r) => (r.rulers || []).slice(0, -1).map((q) => ({ name: q.name, year: q.from })).concat(r.founder && r.founder !== r.rulerName ? [{ name: r.founder, year: r.founded }] : []));
    const offMap = [...living, ...past.map((q) => q.name)].filter((n) => cited(n) && cited(n) !== free && !towns.has(cited(n)));
    add('names.byname-off-map', 'Names and offices', 'Office-holders, now or in the past, called after a place that is not on the map', [...new Set(offMap)], living.length + past.length);
    const early = past.filter((q) => towns.has(cited(q.name)) && towns.get(cited(q.name)).founded > q.year).map((q) => `${q.name}, ${-q.year} years ago`);
    add('names.byname-before-its-town', 'Names and offices', 'Rulers of the past called after a town that was not yet founded in their day', early, past.length);
    const faithNames = (world.faiths || []).map((f) => f.name);
    add('gods.two-faiths-one-name', 'Gods', 'Two faiths of one name', [...new Set(faithNames.filter((n, k) => faithNames.indexOf(n) !== k))], faithNames.length);
  }
  // ---- The dead: every people's rite is one its own table allows it.
  {
    const peoples = [...new Set(S.map((s) => s.culture))].filter((ck) => CULTURES[ck]), bad = [];
    for (const ck of peoples) { const rite = burialOf(world, ck); if (!allowed(rite, burialTraits(world, ck))) bad.push(`${CULTURES[ck].name}: ${rite.label}`); }
    add('dead.rite-unfit', 'The dead', 'Peoples whose way with their dead their own table rules out for them', bad, peoples.length);
  }
  // ---- The calendar.
  {
    const peoples = [...new Set(S.map((s) => s.culture))].filter((ck) => CULTURES[ck]), bad = [], twice = [];
    for (const ck of peoples) {
      const cal = calendarOf(world, ck), names = [...cal.months.map((m) => m.name), cal.over.name];
      if (new Set(names).size !== names.length || cal.months.reduce((a, m) => a + m.days, 0) + cal.over.days !== YEAR_DAYS) twice.push(CULTURES[ck].name);
      const u = unfitMonths(world, ck);
      if (u.length) bad.push(`${CULTURES[ck].name}: ${u.join(', ')}`);
    }
    add('calendar.month-unfit', 'Calendar', "Months named for work or weather their people's country does not have", bad, peoples.length);
    add('calendar.broken', 'Calendar', 'Calendars with two months of one name, or whose days do not make a year', twice, peoples.length);
  }
  // ---- The open country.
  {
    const unfit = [], bridges = [], ferries = [], charcoal = [], works = [], locals = [], hot = [], rain = [];
    let feats = 0, named = 0, cold = 0, desert = 0, nToll = 0, nFerry = 0, nChar = 0;
    for (const h of land) {
      const e = exploreHex(world, h), name = e.feature ? e.feature[0] : '', at = `${h.col},${h.row}`;
      const { near } = nearestPlace(world, h), ctx = hexTraits(world, h, near, 0);
      if (name) {
        feats++;
        const row = X.features.find((f) => f.name === name);
        if (row && !allowed(row, ctx)) unfit.push(`${name} at ${at} (${h.biome})`);
        if (/Toll bridge/.test(name)) { nToll++; if (!ctx['crossing:bridge'] && (!h.road || !h.river)) bridges.push(at); }
        if (/Ferry/.test(name)) { nFerry++; if (!ctx['crossing:ferry'] && !h.river && !h.lakeIn && !h.coastal) ferries.push(at); }
        if (/Charcoal/.test(name)) { nChar++; if (h.biome !== 'forest') charcoal.push(`${at} (${h.biome})`); }
        if (!ctx.folk && WORKS.test(name)) works.push(`${name} at ${at}`);
      }
      if (e.local) { named++; if (!ctx.folk && !/gives no name/.test(e.local) && !/trapper|prospector/.test(e.local)) locals.push(`${e.local} at ${at}`); }
      if (h.biome === 'snow' || h.biome === 'tundra') { cold++; if (e.weather === 'Hot and still') hot.push(at); }
      if (h.biome === 'desert') { desert++; if (/rain/i.test(e.weather)) rain.push(at); }
    }
    add('country.feature-unfit', 'Open country', "Things standing where their own table says they cannot", unfit, feats);
    add('country.toll-bridge-off-road', 'Open country', 'Toll bridges where no road has a bridge', bridges, nToll);
    add('country.ferry-without-water', 'Open country', 'Ferry crossings where no road has a ferry and there is no water', ferries, nFerry);
    add('country.charcoal-without-wood', 'Open country', "Charcoal burners' clearings outside forest", charcoal, nChar);
    add('country.works-where-nobody-lives', 'Open country', 'Works of living people in country with no people and no road', works, feats);
    add('country.locals-where-nobody-lives', 'Open country', 'Settled folk named in country with no people and no road', locals, named);
    add('weather.hot-on-the-snow', 'Open country', '"Hot and still" on snow and tundra (first day of spring)', hot, cold);
    add('weather.rain-in-the-desert', 'Open country', 'Rain in the desert (first day of spring)', rain, desert);
    // A lake is a wide place in a stream: water runs into it, and out of it unless it is
    // a salt lake. Counted on the map itself: every lake of the terrain, and the rivers
    // and brooks drawn to its shore (a lake that opens straight into the sea or another
    // lake needs no outlet of its own, and none is asked of it here).
    {
      const T = world.terrain, bare = [];
      let nLakes = 0;
      if (T && T.lake) {
        const { W: TW, H: TH, CS, lake, salt } = T, id = new Int32Array(TW * TH).fill(-1), comps = [];
        for (let i = 0; i < TW * TH; i++) {
          if (!lake[i] || id[i] >= 0) continue;
          const q = [i], briny = !!salt && salt[i] === 1;
          id[i] = comps.length;
          for (let k = 0; k < q.length; k++) {
            const x = q[k] % TW, y = (q[k] / TW) | 0;
            for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
              const X = x + dx, Y = y + dy, v = Y * TW + X;
              if (X >= 0 && Y >= 0 && X < TW && Y < TH && lake[v] && id[v] < 0 && (!!salt && salt[v] === 1) === briny) { id[v] = comps.length; q.push(v); }
            }
          }
          comps.push({ at: q[0], cells: q.length, touched: 0 });
        }
        const cellOf = (x, y) => Math.min(TH - 1, Math.max(0, Math.floor(y / CS))) * TW + Math.min(TW - 1, Math.max(0, Math.floor(x / CS)));
        for (const list of [T.rivers || [], T.brooks || []]) for (const r of list) {
          const a = id[cellOf(r[0], r[1])], b = id[cellOf(r[2], r[3])];
          if (a === b) continue;
          if (a >= 0) comps[a].touched++;
          if (b >= 0) comps[b].touched++;
        }
        nLakes = comps.length;
        const sqmi = (CS * MILES_PER_HEX / (HEX * Math.sqrt(3))) ** 2;
        for (const c of comps) if (!c.touched) { const h = world.hexes[hexAt(((c.at % TW) + 0.5) * CS, (((c.at / TW) | 0) + 0.5) * CS)]; bare.push(`a lake of ${Math.max(1, Math.round(c.cells * sqmi))} sq mi${h ? ` in hex ${String(h.col).padStart(2, '0')}${String(h.row).padStart(2, '0')}` : ''}`); }
      }
      add('country.lake-without-a-stream', 'Open country', 'Lakes with no river or brook drawn into them or out of them', bare, nLakes);
    }
    const thin = [];
    let nuc = 0;
    for (const r of world.realms) {
      const list = land.filter((h) => h.realm === r.id && h.ruralPop > 0 && h.pattern === 'nucleated');
      nuc += list.length;
      const few1000 = list.filter((h) => h.ruralPop < THIN_FOLK && h.settlement < 0 && countryNote(h) === PATTERNS.nucleated.note).length;
      if (few1000) thin.push(`${r.name}: ${few1000} of ${list.length}`);
    }
    add('country.village-words-for-farmsteads', 'Open country', 'Hexes of under 1,000 people, with no village in them, told as a country of villages', thin, nuc);
  }
  // ---- Climate.
  {
    // (Cold high ground may stand over a desert, as the Pamirs do; the tundra of the north cannot.)
    const tundra = land.filter((h) => h.biome === 'tundra' && !isHigh(h)), desert = land.filter((h) => h.biome === 'desert');
    let close = Infinity;
    for (const a of tundra) for (const b of desert) close = Math.min(close, hexDistance(a.i, b.i));
    add('climate.tundra-beside-desert', 'Climate', 'Lowland tundra and desert closer than 200 miles', close * MILES_PER_HEX < 200 ? [`${close * MILES_PER_HEX} miles apart`] : [], 1, { miles: isFinite(close) ? close * MILES_PER_HEX : null });
  }
  // ---- Every place's profile, asked of the tables again.
  {
    const style = (s) => s.style || (s.style = styleOf(world, s, CULTURES, (ck) => defaultFaith(ck, CULTURES)));
    const rule = [], small = [], open = [], crown = [], trait = [], wealth = [], patron = [];
    const told = {}, taleUnfit = [];
    let n = 0, tales = 0;
    for (const s of S) {
      const v = style(s), p = settlementProfile(s), g = p.government;
      n++;
      const row = FSG.settlement_government.find((r) => r.key === g.key);
      if (row && s.tier !== 'fort' && !allowed(row, p.known)) rule.push(`${s.name}: ${g.key}`);
      if (/syndicate|plutocrat/i.test(g.key) && (s.tier === 'village' || s.kind)) small.push(`${s.name} (${s.kind || s.tier}): ${g.key}`);
      if (/military/i.test(g.key) && s.tier !== 'fort' && !['wall', 'two-walls', 'citadel'].includes(v.defence)) open.push(`${s.name}: ${v.defence}`);
      const realm = s.realm >= 0 ? world.realms[s.realm] : null;
      if (s.tier === 'capital' && realm && g.key !== realm.ruler) crown.push(`${s.name}: ruled by ${g.key}, in the ${realm.name}`);
      const tr = FSG.settlement_trait.find((r) => r.key === p.trait);
      if (tr && !allowed(tr, p.known)) trait.push(`${s.name}: ${p.trait}`);
      const wr = FSG.settlement_wealth.find((r) => r.desc === p.wealth.label);
      if (wr && wr.needs && !allowed({ needs: wr.needs }, p.known)) wealth.push(`${s.name}: ${p.wealth.label}`);
      if (s.legend) {
        tales++;
        (told[s.legend.key] = told[s.legend.key] || []).push(s.name);
        const tale = FSG.background_flavor.find((r) => r.key === s.legend.key);
        if (tale && !allowed(tale, v.traits)) taleUnfit.push(`${s.name}: ${s.legend.key}`);
      }
      const god = patronOf(v.faith, `${s.seed}:${s.culture}`);
      if (v.faith && v.faith.pantheon && !v.faith.pantheon.some((x) => x.name === god.name)) patron.push(`${s.name}: ${god.name}`);
    }
    add('rule.unfit', 'Who rules', 'Places ruled in a way their own table says they cannot be', rule, n);
    add('rule.syndicate-in-a-village', 'Who rules', 'Villages, camps and estates run by a syndicate or by merchant princes', small, n);
    add('rule.garrison-without-walls', 'Who rules', 'Garrison towns with neither wall nor citadel', open, n);
    add('rule.capital-not-the-ruler', 'Who rules', "Capitals not ruled by the realm's own ruler", crown, world.realms.length);
    add('trait.unfit', 'Who rules', "Places known for something their own table rules out", trait, n);
    add('wealth.unfit', 'Who rules', 'Places richer or poorer than their own table allows', wealth, n);
    add('tale.told-twice', 'Tales', 'Tales told of more than one place', Object.entries(told).filter(([, v]) => v.length > 1).map(([k, v]) => `${k}: ${v.join(', ')}`), tales);
    add('tale.unfit', 'Tales', 'Tales told of a place they do not fit', taleUnfit, tales);
    add('gods.patron-outside-the-faith', 'Gods', "Places whose patron is not a god of their own people's faith", patron, n);
  }
  // ---- Gods: one office to a god, one god to an office, and none the setting has no room for.
  {
    const offices = {}, shared = [], barred = [], without = ((SETTING.gods && SETTING.gods.without) || []).map((w) => w.toLowerCase());
    let gods = 0;
    for (const f of world.faiths || []) {
      const seen = {};
      for (const g of f.pantheon || []) {
        gods++;
        (offices[`${f.family}: ${g.name}`] = offices[`${f.family}: ${g.name}`] || new Set()).add(g.chief ? g.office || '' : g.domain || '');
        if (g.office && seen[g.office]) shared.push(`${f.name}: ${seen[g.office]} and ${g.name}, both ${g.office}`);
        if (g.office) seen[g.office] = g.name;
        if (without.some((w) => (g.office || '').toLowerCase().includes(w))) barred.push(`${g.name}, ${g.office}`);
      }
    }
    add('gods.one-god-two-offices', 'Gods', 'Gods who hold different offices in different faiths of one world', Object.entries(offices).filter(([, v]) => v.size > 1).map(([k, v]) => `${k.replace(/^[^:]+: /, '')}: ${[...v].join(' / ')}`), gods);
    add('gods.two-gods-one-office', 'Gods', 'Two gods of one faith holding the same office', shared, gods);
    add('gods.office-the-setting-bars', 'Gods', 'Gods of a domain the setting has no god for', barred, gods);
  }
  // ---- Forts: fed by a road that stays in their own realm.
  {
    // (Asked of the land the roads were laid on, as the world asked it when it fed its
    // forts, and not of the hexes laid over the land: a road that keeps to its own realm's
    // ground may still cut the corner of a hex that is mostly another's. Fifty walked
    // worlds had ten forts so miscounted.)
    const bad = [], forts = S.filter((s) => s.tier === 'fort' && s.parent >= 0), D = world.domains;
    for (const f of forts) {
      const reached = roadReach(world, f.at, (x, y) => { const r = D.realm[cellAt(D, x, y)]; return !(r >= 0 && r !== f.realm); });
      if (!reached(S[f.parent].at)) bad.push(`${f.name}, fed from ${S[f.parent].name}`);
    }
    add('fort.fed-through-another-realm', 'Forts', "Forts whose only road to their market town runs through another realm's land", bad, forts.length);
  }
  // ---- The sea: ports with nowhere to sail, and ways by water that go overland.
  {
    const TOWN = new Set(['capital', 'city', 'town']), R = world.seaRoutes || [];
    const ports = S.filter((s) => s.harbour === 'sea' && TOWN.has(s.tier));
    // The water each port's boats lie on, and how far apart two ports stand: asked of the
    // water and the land, not of the hexes laid over them.
    const sea = new Map(ports.map((p) => [p.id, waterOf(world, p)]));
    const milesApart = (a, b) => (Math.hypot(a.x - b.x, a.y - b.y) / (HEX * Math.sqrt(3))) * MILES_PER_HEX;
    const sailing = new Set(R.flatMap((r) => [r.a, r.b]));
    // A port with no way by water, though another port lies within a leg's sail of it: by
    // water, as a ship must go, not as the crow flies. (Two ports a hundred and seventy miles
    // apart on the same sea were seven hundred apart by water, with the land between them.)
    const idle = ports.filter((p) => !sailing.has(p.id) && sea.get(p.id) >= 0 && sailCosts(world, p, ports.filter((o) => o !== p && sea.get(o.id) === sea.get(p.id)), SEA.maxLeg).some((c) => c <= SEA.maxLeg));
    add('sea.harbours-without-sea-routes', 'The sea', "Ports with no way by sea, though another port lies within a leg's sail of them", idle.map((s) => s.name), ports.length);
    // A way by water lies over water: no more than half a hex of land in any one stretch of it.
    const dry = R.filter((r) => wayOverWater(world, r).dry > MILES_PER_HEX / 2).map((r) => `${S[r.a].name} to ${S[r.b].name}`);
    add('sea.route-over-land', 'The sea', 'Ways by water that cross land', dry, R.length);
    const wrong = R.filter((r) => S[r.a].harbour !== r.water || S[r.b].harbour !== r.water).map((r) => `${S[r.a].name} to ${S[r.b].name}`);
    add('sea.route-without-harbour', 'The sea', 'Ways by water that end where no boats are kept', wrong, R.length);
  }
  // ---- What a place is said to stand in.
  {
    const L = TABLES.sites.land, poor = [];
    let said = 0;
    for (const s of S) {
      if (typeof s.site !== 'string' || !s.site.includes(L.farmRich)) continue;
      said++;
      const around = [...within(s.hex, 2)].map(([i]) => H[i]).filter((h) => !h.water), mean = around.reduce((a, h) => a + (h.fertile || 0), 0) / Math.max(1, around.length);
      if (mean < L.someAt) poor.push(`${s.name}: ${(mean * 100).toFixed(0)}% of the land round it is good to plough`);
    }
    add('site.rich-farmland-on-poor-land', 'Towns', 'Places said to have rich farmland all around, where little of the land is good to plough', poor, said);
    // A boom town's reason is one its ground allows (no gold in the river gravel without a river).
    const booms = S.filter((s) => s.boom), gravel = booms.filter((s) => /river/.test(s.boom.reason) && !s.river && !H[s.hex].river).map((s) => `${s.name}: ${s.boom.reason}`);
    add('site.boom-without-its-cause', 'Towns', 'Boom towns whose cause their ground does not have (river gold with no river)', gravel, booms.length);
  }
  // ---- What only a town's own page can show.
  if (visited && visited.length) {
    const byId = new Map(visited.map((t) => [t.id, t]));
    const priests = [], shops = [], crowded = [], rivers = [], gossip = [], outside = [];
    // The houses looked into: built in their people's own style, kept by people whose
    // traits suit their years, with nobody inside a temple that is never entered, and
    // nothing on the board that the town could neither grow nor bring in.
    const style = [], years = [], sealed = [], board = [], cramped = [];
    let nHouses = 0, nPeople = 0, nTemples = 0, nDishes = 0, nShared = 0;
    const PACK = Object.fromEntries(TABLES.styles.map((p) => [p.key, p])), TRAIT = Object.fromEntries(TABLES.households.traits.filter((e) => typeof e !== 'string').map((e) => [e.text, e]));
    const dishes = new Map();
    for (const F of TABLES.kitchens.kitchens) for (const item of [...(F.food || []), ...(F.drinks || [])]) if (item[2] && !dishes.has(item[0])) dishes.set(item[0], item[2]);
    for (const item of [...TABLES.prices.fare.food, ...TABLES.prices.fare.drinks]) if (item[2] && !dishes.has(item[0])) dishes.set(item[0], item[2]);
    const K = TABLES.households.census;
    for (const t of visited) {
      const known = styleOf(world, S[t.id], CULTURES, (ck) => defaultFaith(ck, CULTURES)).traits;
      for (const h of t.houses || []) {
        nHouses++;
        const P = h.built && PACK[h.built.pack];
        if (P && P.built && (!P.built.walls.includes(h.built.walls) || !P.built.roofs.some((r) => r.includes(h.built.roof))) && h.entered !== false) style.push(`${h.name} in ${t.name}: ${h.built.walls}, ${h.built.roof}`);
        for (const q of h.people || []) {
          nPeople++;
          const row = TRAIT[q.trait];
          if (row && ((row.min != null && q.age < row.min) || !allowed(row, known))) years.push(`${q.name} of ${t.name}, ${q.stage}: ${q.trait}`);
        }
        if (h.type === 'temple') { nTemples++; if (h.entered === false && /Inside you notice/.test(h.looks || '')) sealed.push(`${h.name} in ${t.name}`); }
        for (const line of [...((h.menu && h.menu.food) || []), ...((h.menu && h.menu.drink) || [])]) {
          nDishes++;
          const name = line.replace(/ \([^()]*\)$/, ''), cond = dishes.get(name);
          if (cond && !allowed(cond, known) && !(cond.or || []).some((k) => known[k])) board.push(`${name} in ${t.name}`);
        }
        if (h.households > 1) { nShared++; const m = /^([\d.]+) × ([\d.]+) m/.exec(h.size || ''); if (m && (Number(m[1]) * Number(m[2]) * h.storeys) / (h.households * K.household) < K.room * 0.9) cramped.push(`${h.name} in ${t.name}: ${h.households} households in ${h.size.split(' (')[0]}, ${h.storeys} storeys`); }
      }
      if (/theocrat/i.test(t.ruledBy.who) && !t.counts.temples) priests.push(t.name);
      if (t.pays && (t.pays.key === 'storehouse' || t.pays.key === 'gift') && t.counts.shops) shops.push(`${t.name}: ${t.counts.shops} shops where ${t.pays.key === 'gift' ? 'nothing has a price' : 'nothing is bought or sold'}`);
      // The people of a town are housed: its households (at so many people each), its
      // soldiers and those beyond the plan come to its people, give or take a tenth; and
      // not more than a quarter of them live beyond the plan.
      if (t.housing && t.counts.households != null) {
        const housed = t.counts.households * t.housing.household + (t.counts.soldiers || 0) + t.housing.beyond;
        if (Math.abs(housed - t.pop) > t.pop * 0.1 + 15) crowded.push(`${t.name}: ${t.pop} people, ${housed} housed`);
        else if (t.housing.beyond > t.pop * 0.25) crowded.push(`${t.name}: ${t.housing.beyond} of ${t.pop} live beyond the plan`);
      } else if (t.counts.homes && t.pop / t.counts.homes > 12) crowded.push(`${t.name}: ${t.pop} people in ${t.counts.homes} homes`);
      if (t.faith && t.faith.gods.length && !t.faith.gods.some((g) => g.name === t.patron.name)) outside.push(`${t.name}: ${t.patron.name}`);
      for (const h of t.houses || []) for (const line of h.talk || []) {
        const m = /people of ([^.]+?) speak against us\. Nobody here has ever been/.exec(line), other = m && byName.get(m[1]);
        if (other && hexDistance(other.hex, S[t.id].hex) <= 4) gossip.push(`${t.name}, of ${other.name}, ${hexDistance(other.hex, S[t.id].hex) * MILES_PER_HEX} miles off`);
      }
    }
    // A river is no narrower where it carries more water. (The water is what flows within
    // the town's own map, a mile and a half each way; the width is that of the widest river
    // the town's page tells of.)
    // (The water of the same river whose width is told: the widest of the rivers that cross
    // the town's own map. A capital on a brook, with a great river clipping the far corner
    // of its map, was being set down as a brook 244 metres wide.)
    const NEAR = 2.75, lines = riverLines(world.terrain, world.seed); // map units: the town's own map is a square a mile and a half each way from its middle
    const flowAt = (s) => { let best = null; for (const r of lines) { if (best && r.w <= best.w) continue; if (r.pts.some((p) => Math.abs(p[0] - s.x) < NEAR && Math.abs(p[1] - s.y) < NEAR)) best = r; } return best ? best.a : 0; };
    const onRiver = visited.filter((t) => t.river && t.river.width).map((t) => ({ t, w: t.river.widest || t.river.width, flow: flowAt(S[t.id]) })).filter((x) => x.flow > 0);
    // (Counted by town: each town whose river is narrower than that of some town with less water, said with the plainest case.)
    for (const a of onRiver) {
      const b = onRiver.filter((x) => a.flow >= x.flow * 1.5 && a.w < x.w * 0.7).sort((x, y) => x.flow - y.flow)[0];
      if (b) rivers.push(`${a.t.name}: ${a.w} m wide with flow ${a.flow.toFixed(1)}; ${b.t.name}: ${b.w} m with flow ${b.flow.toFixed(1)}`);
    }
    // The dead (data/burial.json). A rite said to be open ground has nothing built on it
    // but a founder's tomb, and a rite said to be built has something built; a place that
    // keeps a ground has one laid out; and a capital's great tomb is its realm's founder's.
    {
      const mixed = [], lost = [], wrong = [];
      let kept = 0, tombs = 0;
      for (const t of visited) {
        const d = t.dead;
        if (!d || !d.rite || !d.ground) continue;
        kept++;
        if (!d.placed) { lost.push(`${t.name}: ${d.label}`); continue; }
        const built = Object.keys(d.marks).filter((k) => BUILT_MARKS.has(k)), great = d.great ? 1 : 0;
        const builtN = built.reduce((a, k) => a + d.marks[k], 0);
        if (d.open ? !!d.house || builtN > great : !d.house && !builtN) mixed.push(`${t.name}: ${d.label} (${d.open ? 'open' : 'built'}) with ${builtN} built and ${d.house || 'no house'}`);
        if (d.great) { tombs++; const s = S[t.id], r = s.realm >= 0 ? world.realms[s.realm] : null; if (!r || r.capital !== s.id || !d.great.endsWith(r.founder)) wrong.push(`${t.name}: ${d.great}`); }
      }
      add('dead.open-or-built', 'The dead', 'Burial grounds said to be open ground with buildings on them, or said to be built with nothing built', mixed, kept);
      add('dead.no-ground-laid-out', 'The dead', 'Places that keep a burial ground and have none on their map', lost, kept);
      add('dead.great-tomb-not-the-founder', 'The dead', "Great tombs that are not in a realm's capital, or not its founder's", wrong, tombs);
    }
    // How a town's country is farmed (data/fields.json): the system its people drew must be
    // one their own table allows them, on that land. (How steep each stretch is only the
    // hex's own map knows, so a system of the slopes is taken at its word on that.)
    {
      const unfit = [];
      let farmedN = 0;
      for (const t of visited) {
        if (!t.farming) continue;
        farmedN++;
        // (Of the district the town stands in: its fields are laid out by district, places/districts.js.)
        const s = S[t.id], DGa = districtsOf(world), hx = DGa.list[DGa.of(s)], sys = fieldSystem(t.farming.key);
        const ctx = farmTraits(world, { culture: hx.culture, pattern: t.farming.pattern }, hx);
        ctx.steep = 1; ctx.waterside = hx.biome === 'swamp' || hx.lakeside || hx.river ? 1 : 0;
        if (!sys || !allowed(sys, ctx)) unfit.push(`${t.name}: ${t.farming.name}`);
      }
      add('fields.system-unfit', 'Towns', 'Towns whose fields are cut up in a way their own table rules out for that people and land', unfit, farmedN);
    }
    // Barns, stables and closes (data/buildings.json "beside", data/fields.json "uses"). An
    // outbuilding stands beside a kind of house its own table gives it, among a people
    // whose table allows it; a close is an orchard, a vineyard or a paddock only where the
    // place grows or keeps what wants one, or where it is a stable's own.
    {
      const OUT = TABLES.buildings.filter((t) => t.beside), wrong = [], unfit = [], stabled = new Set(OUT.filter((t) => t.paddock).map((t) => t.paddock.use));
      let nOut = 0, nUsed = 0;
      for (const t of visited) {
        const s = S[t.id], known = styleOf(world, s, CULTURES, (ck) => defaultFaith(ck, CULTURES)).traits;
        for (const [kind, y] of Object.entries(t.yards || {})) {
          const T = OUT.find((x) => x.key === kind);
          nOut += y.n;
          if (!T || !allowed(T, known)) { wrong.push(`${t.name}: ${y.n} ${kind}`); continue; }
          for (const [of, n] of Object.entries(y.beside)) if (!T.beside.some((r) => r.of.includes(of) && allowed(r, known))) wrong.push(`${t.name}: ${n} ${kind} beside a ${of}`);
        }
        const wants = new Set((s.produce || []).map((k) => PRODUCE[k] && PRODUCE[k].plot && PRODUCE[k].plot.use).filter(Boolean)), n = t.closes || {};
        for (const use of USE_KEYS) {
          const own = (n[use] || 0) - (stabled.has(use) ? n.stable || 0 : 0);
          nUsed += n[use] || 0;
          if (own > 0 && !wants.has(use)) unfit.push(`${t.name}: ${own} ${TABLES.fields.uses[use].name}, and it makes ${(s.produce || []).join(', ') || 'nothing'}`);
        }
        if ((n.stable || 0) > ((t.yards || {}).stable || { n: 0 }).n) unfit.push(`${t.name}: ${n.stable} stable paddocks and ${((t.yards || {}).stable || { n: 0 }).n} stables`);
      }
      add('yards.outbuilding-unfit', 'Towns', 'Barns and stables of a kind their people do not build, or beside a house their table does not give them', wrong, nOut);
      add('fields.close-use-unfit', 'Towns', 'Orchards, vineyards or paddocks among the closes of a town that grows or keeps nothing that wants one', unfit, nUsed);
    }
    // A wall's measures (data/walls.json; data/setting.json "defences"). Each lies between
    // its kind's least and greatest; a town's own wall has its ditch and an old wall or a
    // citadel has none; a moat has a river to fill it; and of two walls of one kind in one
    // world, the town with ten times the people does not have the thinner.
    {
      const KINDS = new Map(TABLES.walls.map((r) => [r.key, r])), odd = [], walls = [];
      const inside = (v, r) => v >= Math.min(...r) - 0.06 && v <= Math.max(...r) + 0.06;
      for (const t of visited) for (const [w, old] of [[t.wall, false], [t.oldWall, true]]) {
        if (!w) continue;
        const M = KINDS.get(w.material);
        if (!M) { odd.push(`${t.name}: a wall of ${w.material}, which is in no table`); continue; }
        walls.push([t, w, old]);
        if (!inside(w.thick, M.thickness) || !inside(w.high, M.height)) odd.push(`${t.name}: a ${M.name} wall ${w.thick} m thick and ${w.high} m high`);
        else if (old || w.citadel ? w.ditch > 0 : !(w.ditch > 0)) odd.push(`${t.name}: ${old ? 'an old wall' : w.citadel ? 'a citadel' : 'a town wall'} with ${w.ditch ? `a ditch ${w.ditch} m wide` : 'no ditch'}`);
        else if (w.wet && !w.riverBy) odd.push(`${t.name}: a moat and no river`);
      }
      const own = walls.filter(([, w, old]) => !old && !w.citadel);
      for (const [a, wa] of own) for (const [b, wb] of own) if (wa.material === wb.material && S[a.id].pop >= S[b.id].pop * 10 && wa.thick < wb.thick) odd.push(`${a.name} (${S[a.id].pop} people) has a ${wa.thick} m wall and ${b.name} (${S[b.id].pop}) one of ${wb.thick} m`);
      add('walls.size-unfit', 'Towns', "Walls thicker or thinner than their kind's, without their ditch, or thinner than a far smaller town's", odd, walls.length);
    }
    add('rule.priests-without-a-temple', 'Towns', 'Towns ruled by priests that have no temple', priests, visited.length);
    add('trade.shops-where-nothing-is-sold', 'Towns', 'Shops in towns where nothing is bought or sold', shops, visited.length);
    add('homes.too-few-for-the-people', 'Towns', 'Towns whose houses, households and soldiers do not come to their people', crowded, visited.length);
    add('river.narrower-with-more-water', 'Towns', 'A town with a narrower river than another that has less water in it', rivers, onRiver.length);
    add('houses.built-in-another-style', 'Houses', "Houses whose walls or roof are not of their builders' style", style, nHouses);
    add('houses.trait-against-age-or-town', 'Houses', 'People with a trait their years or their town do not allow (very old at thirty)', years, nPeople);
    add('houses.inside-a-sealed-temple', 'Houses', 'Temples that are never entered, told from the inside', sealed, nTemples);
    add('houses.dish-the-town-cannot-get', 'Houses', 'Dishes or drinks on a board that the town can neither grow nor bring in', board, nDishes);
    add('houses.too-many-under-one-roof', 'Houses', 'Shared houses with less floor than their households need', cramped, nShared);
    add('talk.nobody-has-been-next-door', 'Towns', '"Nobody here has ever been" said of a town within two days\' walk', gossip, visited.length);
    add('gods.town-patron-outside-the-faith', 'Towns', "Towns whose patron is not among their faith's gods", outside, visited.length);
    void byId;
  }
  const flawed = checks.filter((c) => c.count > 0);
  return { checks, flawed: flawed.length, instances: flawed.reduce((a, c) => a + c.count, 0) };
}
