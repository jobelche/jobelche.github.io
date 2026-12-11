// Faiths: the logic. The kinds of faith and the shapes of temple are tables
// (data/faiths.json, data/temples.json).
//
// Each world has its own faiths: what a people worships, and the shape of the temple it
// builds for it, are drawn afresh from the seed. A family leans toward some kinds of
// faith and a kind of faith toward some shapes of temple, but neither is fixed, so the
// people who raise stone circles in one world may build domed temples to a single god
// in the next. The draw still has to make sense (gen/traits.js): only a people of the
// coast holds a faith of the sea, and builders in felt raise no colonnades.
import { makeRng } from './rng.js';
import { TABLES, byKey } from './tables.js';
import { plus, fit, allowed } from './traits.js';

export const TEMPLES = byKey(TABLES.temples);
export const FAITHS = byKey(TABLES.faiths);

const listed = (pairs, key, other) => (pairs.find(([x]) => x === key) || [0, other])[1];
function record(kind, form, C, god) {
  const d = C.names.domains.slice(0, 3).map((x) => x.toLowerCase()), domains = `${d.slice(0, -1).join(', ')} and ${d[d.length - 1]}`;
  const text = (s) => s.replace(/\{god\}/g, god).replace('{domains}', domains);
  return {
    kind: kind.key, form: form.key, family: C.family, god, oneGod: !!kind.oneGod, name: text(kind.name), says: text(kind.desc),
    label: (kind.labels && kind.labels[form.key]) || form.label, where: form.desc, shrine: kind.shrineShape, shrineLabel: kind.shrine,
  };
}
// One faith for a people of culture C, given what is known of it (ctx). `avoid` is its
// kin's faith, when this people is to differ from them.
function drawFaith(rng, C, ctx, avoid) {
  let kinds = TABLES.faiths.filter((k) => allowed(k, ctx) && !(avoid && avoid.kind === k.key));
  if (!kinds.length) kinds = TABLES.faiths;
  const kind = rng.weighted(kinds.map((k) => [k, listed(C.creeds || [], k.key, 0.25) * (1 + fit(k.likes, ctx))]));
  const c2 = plus(ctx, kind.gives);
  let forms = TABLES.temples.filter((t) => allowed(t, c2));
  if (!forms.length) forms = TABLES.temples;
  const form = rng.weighted(forms.map((t) => [t, listed(kind.forms, t.key, 0.12) * (1 + fit(t.likes, c2) * 0.6) * (avoid && avoid.form === t.key ? 0.15 : 1)]));
  return record(kind, form, C, rng.pick(C.names.gods));
}

// The faiths of one world. Every family present has one; now and then a people breaks
// from its kin and holds another. Returns the list, and for each people the index of its
// faith. ctxs: what is known of each people (its homeland, way of life and building).
export function makeFaiths(seed, cultures, CULTURES, ctxs) {
  const rng = makeRng(`${seed}:faith`);
  const faiths = [], byFamily = {}, of = {}, count = {};
  for (const k of cultures) count[CULTURES[k].family] = (count[CULTURES[k].family] || 0) + 1;
  for (const k of cultures) {
    const C = CULTURES[k], fam = C.family, ctx = ctxs[k] || {};
    if (byFamily[fam] == null) { byFamily[fam] = faiths.length; faiths.push({ id: faiths.length, ...drawFaith(rng, C, ctx) }); of[k] = byFamily[fam]; continue; }
    // A people apart: a different kind of faith from its kin's, and a different temple.
    if (count[fam] > 1 && rng.chance(0.22)) { of[k] = faiths.length; faiths.push({ id: faiths.length, ...drawFaith(rng, C, ctx, faiths[byFamily[fam]]), sect: k }); } else of[k] = byFamily[fam];
  }
  return { faiths, of };
}

// The faith a culture has when there is no world to say (a town built on its own): its
// family's most usual kind, in the temple its builders are used to.
export function defaultFaith(ck, CULTURES) {
  const C = CULTURES[ck] || CULTURES[Object.keys(CULTURES)[0]];
  const kind = FAITHS[(C.creeds || [[TABLES.faiths[0].key]])[0][0]] || TABLES.faiths[0];
  const form = TEMPLES[C.shapes.temple[0][0]] || { key: C.shapes.temple[0][0], label: 'Temple', desc: '' };
  const f = record(kind, form, C, C.names.gods[0]);
  return { ...f, says: C.faith || f.says, label: (C.labels && C.labels.temple) || f.label, shrineLabel: (C.labels && C.labels.shrine) || f.shrineLabel };
}
