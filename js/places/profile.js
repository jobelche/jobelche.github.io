// Settlement profile built from the FSG data tables (government, wealth, age, districts, taverns...):
// data/fsg.json, the tables of the Python generator this project grew from.
//
// Nothing here is drawn blind. By the time a place has a profile a good deal is known of
// it (gen/styles.js, "standing"): its rank, its walls, how it pays, what realm it is in
// and how far from the capital, how old it is and who founded it, how well its land feeds
// it, who lives in it and what they believe. Each row of the tables says what it needs
// of that, what it cannot stand, and what makes it likelier (gen/traits.js), and each
// choice adds to what is known for the next: wealth first, then who rules, then what the
// place is known for. So a garrison has walls, colonists are found on a young frontier, no
// syndicate runs a village, and a town called decadent is a rich one. Among the rows
// that fit, the draw is still a draw.
import { makeRng } from '../gen/rng.js';
import { TABLES } from '../gen/tables.js';
import { ageLabel } from '../gen/history.js';
import { allowed, offers, plus } from '../gen/traits.js';
import { CULTURES } from '../gen/culture.js';

const FSG = TABLES.fsg; // (data/fsg.json)
const SETTING = TABLES.setting || {}, DWELLERS = SETTING.dwellers || {};

const weighted = (rng, rows) => rng.weighted(rows.map((r) => [r, r.weight || 1]));
// One row of a table by what is known of the place: only rows that make sense there,
// each as likely as its weight and how well it likes the place.
const fitting = (rng, rows, ctx) => rng.weighted(offers(rows, ctx, { base: 1 }));

function uniqueWeighted(rng, rows, n) {
  const pool = rows.slice(), out = [];
  while (out.length < n && pool.length) {
    const r = weighted(rng, pool);
    out.push(r);
    pool.splice(pool.indexOf(r), 1);
  }
  return out;
}

// What a place of this many people is called: the largest name whose floor it reaches,
// among those its rank allows (a village is never called a town, however big).
function sizeLabel(pop, ctx) {
  let label = FSG.size_label[0].key;
  for (const r of FSG.size_label) {
    const floor = r.floor != null ? r.floor : parseInt(r.desc, 10);
    if (!isNaN(floor) && pop >= floor && allowed(r, ctx)) label = r.key;
  }
  return label.replace(/\s[\d,+-]+$/, '').replace(/\s\d.*$/, '');
}

// What a town mostly lives by, from the land it stands in (data/land.json, "industry").
const INDUSTRY_BY_BIOME = Object.fromEntries(TABLES.land.biomes.filter((x) => x.industry).map((x) => [x.key, x.industry]));

// What is known of the place: what it was given when it was set on its ground, or, for a
// town built on its own, only its rank and the kind of world it is in.
const knownOf = (s) => (s.style && s.style.traits ? s.style.traits : plus({ [`tier:${s.tier}`]: 1, [`dwellers:${DWELLERS.mode || 'peoples'}`]: 1 }, SETTING.gives || []));

// Who is counted in the place (data/setting.json, "dwellers").
//  - peoples: the peoples of its own ground, in their shares (gen/culture.js).
//  - kindreds: each people has a mix of kindreds of its own, fixed for the world (one
//    kindred much the commonest, drawn by the table's weights), and the place inherits
//    the mix of the peoples in it, a little off either way.
function kindredsOf(worldSeed, ck) {
  const rng = makeRng(`${worldSeed}:kindreds:${ck}`), rows = FSG.race_percentage, own = DWELLERS.ownShare ?? 0.86;
  const chief = weighted(rng, rows), rest = rows.filter((r) => r !== chief), tot = rest.reduce((a, r) => a + r.weight, 0) || 1;
  return Object.fromEntries(rows.map((r) => [r.key, r === chief ? own : ((1 - own) * r.weight) / tot]));
}
function dwellersOf(s, wobble) {
  const mix = (s.cultureMix && s.cultureMix.length ? s.cultureMix : [[s.culture, 1]]).filter(([ck]) => CULTURES[ck]);
  const round = (list) => {
    const tot = list.reduce((a, x) => a + x.w, 0) || 1;
    return list.map((x) => ({ name: x.name, pct: Math.round((x.w / tot) * 100) })).filter((x) => x.pct > 0).sort((a, b) => b.pct - a.pct);
  };
  if ((DWELLERS.mode || 'peoples') === 'kindreds') {
    const worldSeed = String(s.seed || '').replace(/:s\d+.*$/, ''), share = {};
    for (const [ck, w] of mix.length ? mix : [[s.culture, 1]]) for (const [k, v] of Object.entries(kindredsOf(worldSeed, ck))) share[k] = (share[k] || 0) + v * w;
    return { mode: 'kindreds', label: (DWELLERS.labels || {}).kindreds || 'Kindreds', list: round(FSG.race_percentage.map((r, k) => ({ name: r.key, w: (share[r.key] || 0) * (0.85 + 0.3 * ((wobble[k] - 0.4) / 1.4)) }))) };
  }
  return { mode: 'peoples', label: (DWELLERS.labels || {}).peoples || 'Peoples', list: round(mix.map(([ck, w]) => ({ name: CULTURES[ck].name, w }))) };
}

export function settlementProfile(s) {
  const rng = makeRng(`${s.seed}:profile`);
  let ctx = knownOf(s);
  // (The draws keep the order they have always had, one number from the place's stream for
  // each, so that giving the tables conditions changed nothing else about any town.)
  // ---- How rich it is.
  const wealthRow = fitting(rng, FSG.settlement_wealth, ctx);
  const wealthBias = { capital: -1, city: 0, town: 0, village: 1, fort: 1 }[s.tier];
  // (A capital leans richer and a village poorer, but never past what its own row allows.)
  let level = Math.max(1, Math.min(5, parseInt(wealthRow.key, 10) + (rng.chance(0.5) ? wealthBias : 0)));
  if (!allowed(FSG.settlement_wealth.find((r) => parseInt(r.key, 10) === level), ctx)) level = parseInt(wealthRow.key, 10);
  const W = FSG.settlement_wealth.find((r) => parseInt(r.key, 10) === level);
  const wealth = { level, label: W.desc };
  ctx = plus(ctx, W.gives);

  let industry = INDUSTRY_BY_BIOME[s.biome] || 'farming';
  if (s.coastal && rng.chance(0.55)) industry = 'fishing';
  else if (rng.chance(0.2)) industry = rng.pick(FSG.industry_raw).key;

  // ---- Who is counted here.
  const dwellers = dwellersOf(s, FSG.race_percentage.map(() => rng.range(0.4, 1.8)));

  const districtCount = Math.min(8, 1 + Math.floor(s.pop / 4000));
  // (What kind of quarter each is; its name is given where the town is laid out, in
  // the way its people name things: places/city.js.)
  const districtTraits = uniqueWeighted(rng, FSG.district_trait, districtCount);
  const districts = districtTraits.map((trait) => ({ name: null, trait }));

  // ---- The tale told of it. A tale is told of one place in a world, and the world says
  // which (gen/legends.js); a town built on its own has none.
  if (s.tier !== 'fort' && !s.kind && rng.chance(0.6)) rng.next();
  const flavor = s.legend ? s.legend.text : null;

  // ---- Who rules. A fort is its garrison's, and a capital is ruled by whoever rules the
  // realm (gen/realms.js); everywhere else the table is asked.
  const military = FSG.settlement_government.find((r) => /military/i.test(r.key));
  let government;
  if (s.tier === 'fort' && military) government = military;
  else {
    government = fitting(rng, FSG.settlement_government, ctx);
    if (s.court) government = { key: s.court.ruler, name: s.court.name, desc: s.court.says, gives: [`gov:${s.court.rule === 'council' ? 'council' : 'crown'}`], court: true };
  }
  ctx = plus(ctx, government.gives);

  const age = s.founded != null ? ageLabel(-s.founded) : weighted(rng, FSG.settlement_age).key;
  const alignment = weighted(rng, FSG.settlement_alignment).desc;
  // ---- What it is known for.
  const trait = fitting(rng, FSG.settlement_trait, ctx).key;
  // ---- How well the land round it provides: a word for how well it is fed (the same
  // measure its setting is described by), a little off either way; or, with no land to
  // go by, any word, by weight.
  const u = rng.next();
  let density;
  if (ctx.plenty != null && FSG.settlement_density.every((r) => r.at != null)) {
    const p = ctx.plenty + (u - 0.5) * 0.12;
    density = FSG.settlement_density.filter((r) => r.at <= Math.max(0, p)).pop() || FSG.settlement_density[0];
  } else {
    let r = u * FSG.settlement_density.reduce((a, x) => a + (x.weight || 1), 0);
    density = FSG.settlement_density.find((x) => (r -= x.weight || 1) <= 0) || FSG.settlement_density[FSG.settlement_density.length - 1];
  }

  return {
    sizeLabel: s.kind || (s.tier === 'fort' ? 'fort' : sizeLabel(s.pop, ctx)),
    government, wealth, age, alignment, trait,
    density: density.desc,
    industry,
    dwellers,
    districts,
    flavor,
    // What the place must have for its rulers to make sense (a temple, for priests).
    wants: government.wants || [],
    known: ctx,
    services: rng.shuffle(FSG.industry_services.map((r) => r.key)).slice(0, 6),
    tavernNames: rng.shuffle(FSG.tavern_names.map((r) => r.key)),
  };
}

export function tavernDescription(rng) {
  return weighted(rng, FSG.tavern_description).key;
}

export function npcFirstName(rng) {
  return rng.pick(FSG.npc_names).key;
}
