// How each people names its buildings, gates and farms. Naming is part of a culture:
// what a thing is called after (its owner, its patron, a god, a painted sign, the road it
// stands on, a lucky phrase) differs more from people to people than the buildings do.
//
// What this follows, from how places really have been named (DESIGN.md, section 10e):
//  - A building is nearly always known by WHO (owner, founder, patron, god) or WHERE
//    (what it stands by, where its road leads), seldom by a description of its users.
//    A town's one guild house is "the Guildhall"; nobody calls it after the trade inside.
//  - Northern Europe: the owner's name and a plain word; inns and town houses by the
//    sign that hung on them, before houses had numbers.
//  - The Near East: the patron who endowed it, or a poet's count of its glories (forty
//    columns, eight paradises).
//  - China: lucky and poetic names (halls of harmony, towers named for their view); a
//    merchants' lodge named for the home town of the merchants who built it.
//  - Rome and Greece: the family that gave the building to the city, or the god.
//  - India: the god, or the queen or prince who gave it; forts and palaces by colour.
//  - Japan: a shop named for its founder's home province with "-ya"; temples by a poetic
//    quality; castles by a bird.
//  - Gates, almost everywhere: the town the road leads to.
//
// The habits themselves are a table (data/naming.json); each family knows a few and a
// people takes one. A pattern is a phrase with gaps: {first} and {house} are the owner's given name and
// family; {owner} both; {god}; {sign} a beast or emblem; {look} a colour or quality;
// {label} this people's word for the kind of building; {trade} what a shop sells;
// {town} this town; {toward} where the gate's road goes; {dir} north, south, east or
// west; {other} some other town of this people; {eponym} a place-name made from the
// owner's name; and whatever word lists the family adds ({virtue}, {view}, {num} ...).
import { CULTURES } from './culture.js';
import { TABLES, byKey } from './tables.js';
import { placeName, deity, eponymOf } from './names.js';

// The habits of naming (data/naming.json). A people has one of those its family knows.
export const NAMING = byKey(TABLES.naming);
// Which of a habit's pattern lists a kind of building is named from (data/naming_kinds.json).
const KIND_OF = Object.fromEntries(TABLES.namingKinds.map((e) => [e.key, e.named]));
export const nameKind = (type) => KIND_OF[type] || type;
export const habitOf = (ck) => { const C = CULTURES[ck] || CULTURES[Object.keys(CULTURES)[0]]; return NAMING[C.habit] || TABLES.naming[0]; };
// A gap is filled from the people's own words where it has them (its beasts, its
// colours), else from the habit's lists.
const LISTS = { sign: 'signs', look: 'looks', virtue: 'virtues', view: 'views', num: 'nums', things: 'things', praise: 'praises', near: 'nears', title: 'titles' };

// (A shop's kind that names a person, going by its last word: Baker, Instrument Maker.)
const TRADER = /(er|or|ist|smith|wright|monger|man|ian|ant|eon)$/;
// The owner's given name and family out of a full name, whichever way round this people
// writes it. A family that is a phrase ("of the Ford") is no use in a name like
// "... Hall", so the given name stands in for it.
function parts(C, owner) {
  const w = String(owner || '').split(' ');
  if (w.length < 2) return { first: w[0] || 'Someone', house: w[0] || 'Someone' };
  const first = C.names.familyFirst ? w[w.length - 1] : w[0];
  const rest = C.names.familyFirst ? w.slice(0, -1) : w.slice(1);
  // (A family name that has a woman's form is used in its plain form for a house.)
  const plain = (name) => { for (const f of C.names.family) if (f.includes('|') && f.split('|').includes(name)) return f.split('|')[0]; return name; };
  return { first, house: rest.length === 1 && /^[A-Z][A-Za-z'-]+$/.test(rest[0]) ? plain(rest[0]) : first };
}

// Name one thing. kind: a building type, or 'gate', 'farm', 'estate'. ctx carries what
// is known: owner, god, town, toward, dir, label, trade, and `taken`, the names already
// used in this town.
export function nameThing(rng, ck, kind, ctx = {}) {
  const C = CULTURES[ck] || CULTURES[Object.keys(CULTURES)[0]], H = habitOf(ck);
  const list = H.patterns[kind] || H.patterns.craft;
  const P = ctx.owner ? parts(C, ctx.owner) : null;
  const slot = (key) => {
    if (LISTS[key]) { const words = C[LISTS[key]] || (H.lists && H.lists[LISTS[key]]); return words ? rng.pick(words) : null; }
    if (key === 'first' || key === 'house') return P ? P[key] : null;
    if (key === 'owner') return ctx.owner || null;
    if (key === 'god') return ctx.god || deity(rng, ck).name;
    if (key === 'other') return placeName(rng, ck);
    if (key === 'eponym') return eponymOf(rng, ck, P && P.first);
    // What a shop sells may be a trade (Baker: "Parisa the Baker") or a place
    // (Brewery: "Parisa's Brewery"); a pattern can ask for either.
    if (key === 'trader') return ctx.trade && TRADER.test(ctx.trade) ? ctx.trade : null;
    if (key === 'shopword') return ctx.trade && !TRADER.test(ctx.trade) ? ctx.trade : null;
    return ctx[key] || null; // town, toward, dir, label, trade
  };
  // Only the patterns whose every gap can be filled here are offered (a gate with no
  // road to name it after is not called "{toward} Gate").
  const can = (key) => (LISTS[key] ? !!(C[LISTS[key]] || (H.lists && H.lists[LISTS[key]])) : key === 'first' || key === 'house' ? !!P : key === 'god' || key === 'other' ? true
    : key === 'eponym' ? !!C.eponym : key === 'trader' ? !!ctx.trade && TRADER.test(ctx.trade) : key === 'shopword' ? !!ctx.trade && !TRADER.test(ctx.trade) : !!ctx[key]);
  const fits = list.filter(([pat]) => (pat.match(/\{(\w+)\}/g) || []).every((m) => can(m.slice(1, -1))));
  let out = null;
  for (let tries = 0; fits.length && tries < 6; tries++) {
    out = rng.weighted(fits).replace(/\{(\w+)\}/g, (m, key) => slot(key));
    if (!ctx.taken || !ctx.taken.has(out)) break;
  }
  if (!out) out = (ctx.label || ctx.trade) && ctx.owner ? `${ctx.label || ctx.trade} of ${ctx.owner}` : ctx.label || ctx.trade || 'Nameless';
  // Two of a name in one town: the later is the New one, or the Lower, or its owner's.
  if (ctx.taken) {
    // (A great city has more shrines and shops than its people have names for: one capital
    // had thirty-eight Far Sun Stones of Tlalok. After the New one and the Old, a house is
    // known by whose it is, name and family, and then by both: data/names.json, "apart".)
    if (ctx.taken.has(out)) {
      const base = out.replace(/^The /, ''), what = ctx.label || ctx.trade, AP = TABLES.names.apart;
      const whose = ctx.owner && what ? AP[!ctx.label && TRADER.test(what) ? 'trader' : 'other'].replace('{owner}', ctx.owner).replace('{what}', what) : null;
      const tries = [...['New', 'Old'].map((w) => `The ${w} ${base}`), ...(whose ? [whose] : []), ...['Lower', 'Upper', 'Little', 'Far'].map((w) => `The ${w} ${base}`), ...(whose ? TABLES.names.again.map((w) => `The ${w} ${whose}`) : [])];
      const free = tries.find((t) => !ctx.taken.has(t));
      if (free) out = free; else { let k = 2; while (ctx.taken.has(`${base} (${k})`)) k++; out = `${base} (${k})`; }
    }
    ctx.taken.add(out);
  }
  return out;
}
