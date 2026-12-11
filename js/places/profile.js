// Settlement profile built from the FSG data tables (government, wealth, age, districts, taverns...):
// data/fsg.json, the tables of the Python generator this project grew from.
import { makeRng } from '../gen/rng.js';
import { TABLES } from '../gen/tables.js';
import { ageLabel } from '../gen/history.js';

const FSG = TABLES.fsg; // (data/fsg.json)

const weighted = (rng, rows) => rng.weighted(rows.map((r) => [r, r.weight || 1]));

function uniqueWeighted(rng, rows, n) {
  const pool = rows.slice(), out = [];
  while (out.length < n && pool.length) {
    const r = weighted(rng, pool);
    out.push(r);
    pool.splice(pool.indexOf(r), 1);
  }
  return out;
}

function sizeLabel(pop) {
  let label = FSG.size_label[0].key;
  for (const r of FSG.size_label) {
    const floor = parseInt(r.desc, 10);
    if (!isNaN(floor) && pop >= floor) label = r.key;
  }
  return label.replace(/\s[\d,+-]+$/, '').replace(/\s\d.*$/, '');
}

const INDUSTRY_BY_BIOME = {
  mountain: 'mining', hills: 'mining', snow: 'mining', forest: 'forestry', swamp: 'forestry',
  plains: 'farming', grass: 'farming', desert: 'mining', tundra: 'forestry', beach: 'fishing',
};

export function settlementProfile(s) {
  const rng = makeRng(`${s.seed}:profile`);
  const wealthRow = weighted(rng, FSG.settlement_wealth);
  const wealthBias = { capital: -1, city: 0, town: 0, village: 1, fort: 1 }[s.tier];
  const level = Math.max(1, Math.min(5, parseInt(wealthRow.key, 10) + (rng.chance(0.5) ? wealthBias : 0)));
  const wealth = { level, label: FSG.settlement_wealth.find((r) => parseInt(r.key, 10) === level).desc };

  let industry = INDUSTRY_BY_BIOME[s.biome] || 'farming';
  if (s.coastal && rng.chance(0.55)) industry = 'fishing';
  else if (rng.chance(0.2)) industry = rng.pick(FSG.industry_raw).key;

  // Race mix: start from the FSG weights and wobble them per settlement.
  const races = FSG.race_percentage.map((r) => ({ race: r.key, w: r.weight * rng.range(0.4, 1.8) }));
  const tot = races.reduce((a, r) => a + r.w, 0);
  races.forEach((r) => (r.pct = Math.round((r.w / tot) * 100)));
  races.sort((a, b) => b.pct - a.pct);

  const districtCount = Math.min(8, 1 + Math.floor(s.pop / 4000));
  // (What kind of quarter each is; its name is given where the town is laid out, in
  // the way its people name things: places/city.js.)
  const districtTraits = uniqueWeighted(rng, FSG.district_trait, districtCount);
  const districts = districtTraits.map((trait) => ({ name: null, trait }));

  const flavor = s.tier !== 'fort' && !s.kind && rng.chance(0.6) ? weighted(rng, FSG.background_flavor) : null;
  const military = FSG.settlement_government.find((r) => /military/i.test(r.key));

  return {
    sizeLabel: s.kind || (s.tier === 'fort' ? 'fort' : sizeLabel(s.pop)),
    government: s.tier === 'fort' && military ? military : weighted(rng, FSG.settlement_government),
    wealth,
    age: s.founded != null ? ageLabel(-s.founded) : weighted(rng, FSG.settlement_age).key,
    alignment: weighted(rng, FSG.settlement_alignment).desc,
    trait: weighted(rng, FSG.settlement_trait).key,
    density: weighted(rng, FSG.settlement_density).desc,
    industry,
    races: races.filter((r) => r.pct > 0),
    districts,
    flavor: flavor ? flavor.desc : null,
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
