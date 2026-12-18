// The tales told of places (data/fsg.json, "background_flavor": the village backgrounds of
// the Python generator this grew from).
//
// A tale belongs to one place. Each world tells most of the tales it could, each of the
// one place that fits it best: the tale says what it needs (a hill to stand on, an old
// empire's ground, a market town big enough to keep a college), what it cannot stand (a
// world with little magic has no fairy folk), and what makes a place likelier; the place
// is asked what is known of it (gen/styles.js). Then the tale is told in the place's own
// terms: its name, a name one of its people might bear, the empire whose ground it is.
import { TABLES } from './tables.js';
import { makeRng } from './rng.js';
import { allowed, fit } from './traits.js';
import { CULTURES } from './culture.js';
import { peoplesAt } from './landread.js';
import { styleOf } from './styles.js';
import { defaultFaith } from './faith.js';
import { personOf } from './names.js';

const TALES = TABLES.fsg.background_flavor;
const PLACE = { capital: 'city', city: 'city', town: 'town', village: 'village', fort: 'fort' };
const TOLD = 0.85; // the share of tales a world tells at all

function tell(tale, s, world, rng) {
  const old = s.at ? peoplesAt(world, s.at[0], s.at[1]).old : null; // (the old empire whose ground the place stands on)
  let top = s;
  for (let k = 0; k < 6 && top.parent >= 0; k++) top = world.settlements[top.parent];
  const words = {
    place: PLACE[s.tier] || 'place',
    name: s.name,
    person: personOf(rng, s.culture).name,
    years: rng.int(20, 60),
    empire: old && world.empires[old.empire] ? world.empires[old.empire].name : 'old empire',
    market: top.name,
  };
  return tale.desc.replace(/\{(\w+)\}/g, (m, k) => (words[k] != null ? words[k] : m));
}

export function tellLegends(world) {
  const rng = makeRng(`${world.seed}:legends`), known = new Map();
  const knownOf = (s) => {
    if (!known.has(s.id)) known.set(s.id, styleOf(world, s, CULTURES, (ck) => defaultFaith(ck, CULTURES)).traits);
    return known.get(s.id);
  };
  for (const s of world.settlements) delete s.legend;
  for (const tale of rng.shuffle(TALES.slice())) {
    if (!rng.chance(TOLD)) continue;
    let best = null, top = -Infinity;
    for (const s of world.settlements) {
      if (s.legend) continue;
      const ctx = knownOf(s);
      if (!allowed(tale, ctx)) continue;
      const score = fit(tale.likes, ctx) + rng.next() * 1.5;
      if (score > top) { top = score; best = s; }
    }
    if (best) best.legend = { key: tale.key, text: tell(tale, best, world, rng) };
  }
}
