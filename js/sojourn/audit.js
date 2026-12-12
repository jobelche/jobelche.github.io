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
import { hexDistance, neighbors, MILES_PER_HEX } from '../gen/hexgrid.js';
import { settlementProfile } from '../places/profile.js';
import { styleOf } from '../gen/styles.js';
import { CULTURES } from '../gen/culture.js';
import { defaultFaith, patronOf } from '../gen/faith.js';
import { allowed } from '../gen/traits.js';
import { TABLES } from '../gen/tables.js';
import { PATTERNS, THIN_FOLK, countryNote } from '../gen/population.js';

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
    const clash = world.provinces.filter((p) => !p.crown && p.place && byName.has(p.place) && byName.get(p.place).id !== p.seat).map((p) => `${p.name}, which is governed from ${S[p.seat].name}`);
    add('names.province-is-a-town-elsewhere', 'Names and offices', 'Provinces bearing the name of a town that lies elsewhere', clash, world.provinces.length);
    const titles = (REALMS.provinces && REALMS.provinces.titles) || {};
    const wrong = world.provinces.filter((p) => !p.crown && p.word && titles[p.word] && titles[p.word] !== p.title).map((p) => `${p.name} under a ${p.title}`);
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
    if ((world.empires || []).length) {
      const gap = Math.min(...world.realms.map((r) => r.founded)) - Math.max(...world.empires.map((e) => e.end));
      add('history.blank-years', 'History', 'Centuries between the last empire and the oldest realm of which nothing is told', gap > 300 ? [`${gap} years`] : [], 1, { years: gap });
    }
    add('history.no-chronicle', 'History', 'Realms with no remembered event (a war, a founding, a ruler before this one)', world.realms.filter((r) => !r.chronicle).map((r) => r.name), world.realms.length);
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
    const tundra = land.filter((h) => h.biome === 'tundra'), desert = land.filter((h) => h.biome === 'desert');
    let close = Infinity;
    for (const a of tundra) for (const b of desert) close = Math.min(close, hexDistance(a.i, b.i));
    if (isFinite(close)) add('climate.tundra-beside-desert', 'Climate', 'Tundra and desert closer than 200 miles', close * MILES_PER_HEX < 200 ? [`${close * MILES_PER_HEX} miles apart`] : [], 1, { miles: close * MILES_PER_HEX });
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
    const bad = [], forts = S.filter((s) => s.tier === 'fort' && s.parent >= 0);
    for (const f of forts) {
      const goal = S[f.parent].hex, seen = new Set([f.hex]), q = [f.hex];
      let found = false;
      for (let k = 0; k < q.length && !found; k++) {
        for (const nb of neighbors(q[k])) {
          if (nb < 0 || seen.has(nb) || !H[nb].road || H[nb].water) continue;
          if (H[nb].realm !== f.realm && nb !== goal) continue;
          if (nb === goal) { found = true; break; }
          seen.add(nb); q.push(nb);
        }
      }
      if (!found) bad.push(`${f.name}, fed from ${S[f.parent].name}`);
    }
    add('fort.fed-through-another-realm', 'Forts', "Forts with no road to their market town that stays inside their own realm", bad, forts.length);
  }
  // ---- Harbours with nowhere to sail.
  {
    const ports = S.filter((s) => s.harbour === 'sea');
    add('sea.harbours-without-sea-routes', 'The sea', 'Sea harbours in a world with no sea routes between them', world.seaRoutes && world.seaRoutes.length ? [] : ports.length > 1 ? ports.map((s) => s.name) : [], ports.length);
  }
  // ---- What only a town's own page can show.
  if (visited && visited.length) {
    const byId = new Map(visited.map((t) => [t.id, t]));
    const priests = [], shops = [], crowded = [], rivers = [], gossip = [], outside = [];
    for (const t of visited) {
      if (/theocrat/i.test(t.ruledBy.who) && !t.counts.temples) priests.push(t.name);
      if (t.pays && (t.pays.key === 'storehouse' || t.pays.key === 'gift') && t.counts.shops) shops.push(`${t.name}: ${t.counts.shops} shops where ${t.pays.key === 'gift' ? 'nothing has a price' : 'nothing is bought or sold'}`);
      if (t.counts.homes && t.pop / t.counts.homes > 12) crowded.push(`${t.name}: ${t.pop} people in ${t.counts.homes} homes`);
      if (t.faith && t.faith.gods.length && !t.faith.gods.some((g) => g.name === t.patron.name)) outside.push(`${t.name}: ${t.patron.name}`);
      for (const h of t.houses || []) for (const line of h.talk || []) {
        const m = /people of ([^.]+?) speak against us\. Nobody here has ever been/.exec(line), other = m && byName.get(m[1]);
        if (other && hexDistance(other.hex, S[t.id].hex) <= 4) gossip.push(`${t.name}, of ${other.name}, ${hexDistance(other.hex, S[t.id].hex) * MILES_PER_HEX} miles off`);
      }
    }
    // A river is no narrower where it carries more water.
    const flowAt = (s) => Math.max(0, ...(world.rivers || []).filter((r) => Math.hypot(r[0] - s.x, r[1] - s.y) < 14 || Math.hypot(r[2] - s.x, r[3] - s.y) < 14).map((r) => r[4]));
    const onRiver = visited.filter((t) => t.river && t.river.width).map((t) => ({ t, flow: flowAt(S[t.id]) })).filter((x) => x.flow > 0);
    // (Counted by town: each town whose river is narrower than that of some town with less water, said with the plainest case.)
    for (const a of onRiver) {
      const b = onRiver.filter((x) => a.flow >= x.flow * 1.5 && a.t.river.width < x.t.river.width * 0.7).sort((x, y) => x.flow - y.flow)[0];
      if (b) rivers.push(`${a.t.name}: ${a.t.river.width} m wide with flow ${a.flow.toFixed(1)}; ${b.t.name}: ${b.t.river.width} m with flow ${b.flow.toFixed(1)}`);
    }
    add('rule.priests-without-a-temple', 'Towns', 'Towns ruled by priests that have no temple', priests, visited.length);
    add('trade.shops-where-nothing-is-sold', 'Towns', 'Shops in towns where nothing is bought or sold', shops, visited.length);
    add('homes.too-few-for-the-people', 'Towns', 'Towns with more than twelve people to a home', crowded, visited.length);
    add('river.narrower-with-more-water', 'Towns', 'A town with a narrower river than another that has less water in it', rivers, onRiver.length);
    add('talk.nobody-has-been-next-door', 'Towns', '"Nobody here has ever been" said of a town within two days\' walk', gossip, visited.length);
    add('gods.town-patron-outside-the-faith', 'Towns', "Towns whose patron is not among their faith's gods", outside, visited.length);
    void byId;
  }
  const flawed = checks.filter((c) => c.count > 0);
  return { checks, flawed: flawed.length, instances: flawed.reduce((a, c) => a + c.count, 0) };
}
