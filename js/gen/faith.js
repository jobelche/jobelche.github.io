// Faiths: the logic. The kinds of faith and the shapes of temple are tables
// (data/faiths.json, data/temples.json).
//
// Each world has its own faiths: what a people worships, and the shape of the temple it
// builds for it, are drawn afresh from the seed. A kin leans toward some kinds of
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

// The gods of a kin, settled once for a world, so that a god holds one office wherever
// he is worshipped and no two gods hold the same one.
//  - The god a faith is named for holds the office that faith gives him ("judge of the
//    dead", "maker of everything": data/faiths.json, "office"). A faith of one god has no
//    others; and where two peoples of one kin hold different faiths, neither counts
//    the other's god among its own.
//  - The kin's remaining gods each take one of its domains, shared out afresh in each
//    world and the same in every faith that knows them. A kind of domain the setting has
//    no god for is left out (data/setting.json: no god of magic in a world with little of
//    it); and in a faith whose own god already holds a domain ("takes": the judge of the
//    dead has the dead), no lesser god is given it again.
const SETTING = TABLES.setting || {};
const low = (x) => x.toLowerCase();
const without = (d, barred) => d.split(' and ').filter((part) => !barred.some((w) => low(part).includes(low(w)))).join(' and ');
function lesserGods(rng, C, chiefs, taken = []) {
  const barred = (SETTING.gods && SETTING.gods.without) || [];
  const names = rng.shuffle(C.names.gods.filter((g) => !chiefs.includes(g)));
  let domains = [...new Set(C.names.domains.map((d) => without(d, barred)).filter(Boolean))];
  if (domains.length < names.length) domains = [...new Set(domains.flatMap((d) => d.split(' and ')))];
  rng.shuffle(domains);
  // (A domain one of the kin's faiths gives its own god goes last, to whoever is left.)
  const free = (d) => without(d, taken) === d;
  domains = [...domains.filter(free), ...domains.filter((d) => !free(d))];
  return names.map((name, k) => ({ name, domain: domains[k] || null }));
}
// A faith's own gods and what it says of them, once its kin's gods are settled.
function settle(f, C, lesser) {
  const kind = FAITHS[f.kind] || TABLES.faiths[0], phrase = kind.lesser || 'god of {domain}';
  const gods = [{ name: f.god, office: kind.office || '', chief: true }];
  if (!kind.oneGod) for (const g of lesser) {
    const domain = g.domain ? without(g.domain, kind.takes || []) : '';
    gods.push({ name: g.name, office: domain ? phrase.replace('{domain}', domain) : '', domain: domain || null });
  }
  const held = gods.filter((g) => g.domain).map((g) => low(g.domain));
  const d = (held.length >= 2 ? held : C.names.domains.map(low)).slice(0, 3), domains = `${d.slice(0, -1).join(', ')} and ${d[d.length - 1]}`;
  const text = (t) => t.replace(/\{god\}/g, f.god).replace('{domains}', domains);
  f.name = text(kind.name); f.says = text(kind.desc); f.pantheon = gods;
  return f;
}
// The god a place looks to: one of its people's own faith, the faith's own god likeliest.
export function patronOf(faith, seed) {
  const P = faith && faith.pantheon && faith.pantheon.length ? faith.pantheon : [{ name: faith ? faith.god : '', office: '', chief: true }];
  if (P.length === 1) return P[0];
  return makeRng(`${seed}:patron`).weighted(P.map((g) => [g, g.chief ? 2 : 1]));
}

function record(kind, form, C, god) {
  return {
    kind: kind.key, form: form.key, family: C.family, god, oneGod: !!kind.oneGod, name: '', says: '',
    label: (kind.labels && kind.labels[form.key]) || form.label, where: form.desc, shrine: kind.shrineShape, shrineLabel: kind.shrine,
  };
}
// One faith for a people of culture C, given what is known of it (ctx). `avoid` is its
// kin's faith, when this people is to differ from them.
function drawFaith(rng, C, ctx, avoid, named = []) {
  let kinds = TABLES.faiths.filter((k) => allowed(k, ctx) && !(avoid && avoid.kind === k.key));
  if (!kinds.length) kinds = TABLES.faiths;
  const kind = rng.weighted(kinds.map((k) => [k, listed(C.creeds || [], k.key, 0.25) * (1 + fit(k.likes, ctx))]));
  const c2 = plus(ctx, kind.gives);
  let forms = TABLES.temples.filter((t) => allowed(t, c2));
  if (!forms.length) forms = TABLES.temples;
  const form = rng.weighted(forms.map((t) => [t, listed(kind.forms, t.key, 0.12) * (1 + fit(t.likes, c2) * 0.6) * (avoid && avoid.form === t.key ? 0.15 : 1)]));
  // (A people apart names its faith for another god than its kin's: the next in its list.)
  let god = rng.pick(C.names.gods);
  // (Nor for one that another of its kin's faiths is named for already.)
  for (let k = 0; avoid && k < C.names.gods.length && (avoid.god === god || named.includes(god)); k++) god = C.names.gods[(C.names.gods.indexOf(god) + 1) % C.names.gods.length];
  return record(kind, form, C, god);
}

// The faiths of one world. Every kin present has one; now and then a people breaks
// from its kin and holds another. Returns the list, and for each people the index of its
// faith. ctxs: what is known of each people (its homeland, way of life and building).
export function makeFaiths(seed, cultures, CULTURES, ctxs) {
  const rng = makeRng(`${seed}:faith`);
  const faiths = [], byFamily = {}, of = {}, count = {}, first = {};
  for (const k of cultures) count[CULTURES[k].family] = (count[CULTURES[k].family] || 0) + 1;
  for (const k of cultures) {
    const C = CULTURES[k], fam = C.family, ctx = ctxs[k] || {};
    if (byFamily[fam] == null) { byFamily[fam] = faiths.length; faiths.push({ id: faiths.length, ...drawFaith(rng, C, ctx) }); of[k] = byFamily[fam]; first[fam] = C; continue; }
    // A people apart: a different kind of faith from its kin's, and a different temple.
    if (count[fam] > 1 && rng.chance(0.22)) { of[k] = faiths.length; faiths.push({ id: faiths.length, ...drawFaith(rng, C, ctx, faiths[byFamily[fam]], faiths.filter((f) => f.family === fam).map((f) => f.god)), sect: k }); } else of[k] = byFamily[fam];
  }
  // The gods of each kin, and what each of its faiths makes of them.
  for (const [fam, C] of Object.entries(first)) {
    const own = faiths.filter((f) => f.family === fam), lesser = lesserGods(makeRng(`${seed}:gods:${fam}`), C, own.map((f) => f.god), own.flatMap((f) => (FAITHS[f.kind] && FAITHS[f.kind].takes) || []));
    for (const f of own) settle(f, C, lesser);
  }
  // Two faiths of one name (the kinds that name no god) are told apart by whose they are.
  const named = {};
  for (const f of faiths) (named[f.name] = named[f.name] || []).push(f);
  for (const list of Object.values(named)) {
    if (list.length < 2) continue;
    for (const f of list) {
      const C = f.sect ? CULTURES[f.sect] : first[f.family];
      f.name = TABLES.names.faith.among.replace('{name}', f.name).replace('{kin}', (f.sect ? C.name : C.kin) || C.name);
    }
  }
  return { faiths, of };
}

// The faith a culture has when there is no world to say (a town built on its own): its
// kin's most usual kind, in the temple its builders are used to.
export function defaultFaith(ck, CULTURES) {
  const C = CULTURES[ck] || CULTURES[Object.keys(CULTURES)[0]];
  const kind = FAITHS[(C.creeds || [[TABLES.faiths[0].key]])[0][0]] || TABLES.faiths[0];
  const form = TEMPLES[C.shapes.temple[0][0]] || { key: C.shapes.temple[0][0], label: 'Temple', desc: '' };
  const f = settle(record(kind, form, C, C.names.gods[0]), C, lesserGods(makeRng(`usual:${ck}`), C, [C.names.gods[0]], kind.takes || []));
  return { ...f, says: C.faith || f.says, label: (C.labels && C.labels.temple) || f.label, shrineLabel: (C.labels && C.labels.shrine) || f.shrineLabel };
}
