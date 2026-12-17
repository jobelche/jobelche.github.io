// How the year is reckoned (data/calendar.json). The year's shape is the same for
// everyone: twelve months of thirty days, three to a season beginning with spring, and
// a few days over. What the months are called is each people's own: named for the work
// and weather of its homeland, drawn once for the people in this world. Each people
// counts its years from something it remembers.
import { inEmpire } from './history.js';
import { TABLES } from './tables.js';
import { makeRng } from './rng.js';
import { hexDistance } from './hexgrid.js';
import { landTraits, blend, offers, allowed } from './traits.js';

export const CALENDAR = TABLES.calendar;
const C = CALENDAR;
export const YEAR_DAYS = C.months.reduce((a, m) => a + m.days, 0) + C.over.days;
const nth = (n) => { const t = n % 100, o = n % 10; return `${n}${t > 10 && t < 14 ? 'th' : o === 1 ? 'st' : o === 2 ? 'nd' : o === 3 ? 'rd' : 'th'}`; };

// The season of a day of the year (0 is the first day of spring): its month's.
export function seasonOfDay(day) {
  let d = ((Math.floor(day) % YEAR_DAYS) + YEAR_DAYS) % YEAR_DAYS;
  for (const m of C.months) { if (d < m.days) return m.season; d -= m.days; }
  return C.over.season;
}

// What is known of a people's homeland: its own hexes, taken together.
export function homeland(world, ck) {
  const mine = world.hexes.filter((h) => !h.water && h.culture === ck);
  const list = mine.length ? mine : world.hexes.filter((h) => !h.water && h.settlement >= 0 && world.settlements[h.settlement].culture === ck);
  const step = Math.max(1, Math.floor(list.length / 40));
  return blend(list.filter((h, k) => k % step === 0).map((h) => landTraits(h)));
}

const made = new WeakMap();
// A people's calendar in this world: { months: [{ name, days, season }], over, era }.
export function calendarOf(world, ck) {
  if (!made.has(world)) made.set(world, new Map());
  const cache = made.get(world);
  if (cache.has(ck)) return cache.get(ck);
  const rng = makeRng(`${world.seed}:calendar:${ck}`), ctx = homeland(world, ck), used = new Set();
  const name = (rows) => {
    const row = rng.weighted(offers(rows, ctx, { skip: (e) => used.has(e.name) }));
    used.add(row.name);
    return row.name;
  };
  const months = C.months.map((m) => ({ name: name(m.names), days: m.days, season: m.season }));
  const over = { name: name(C.over.names), days: C.over.days, season: C.over.season };
  // The era: the realm most of the people live under, the last empire over their country,
  // or their oldest town.
  const S = world.settlements.filter((s) => s.culture === ck);
  const count = new Map();
  for (const s of S) if (s.realm >= 0) count.set(s.realm, (count.get(s.realm) || 0) + 1);
  const realm = [...count.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => world.realms[id])[0] || null;
  const empire = (world.empires || []).filter((e) => S.some((s) => inEmpire(e, world.hexes, s.hex))).sort((a, b) => b.end - a.end)[0] || null;
  const town = S.filter((s) => ['capital', 'city', 'town'].includes(s.tier)).sort((a, b) => a.founded - b.founded)[0] || null;
  const known = {};
  if (realm) known.realm = 1;
  if (empire) known.empire = 1;
  if (town) known.town = 1;
  const row = rng.weighted(offers(C.era, known));
  const from = row.key === 'realm' && realm ? realm.founded : row.key === 'fall' && empire ? empire.end : town ? town.founded : 0;
  const era = { key: row.key, from, year: Math.round(-from) + 1, text: row.text.replace('{realm}', realm ? realm.name : '').replace('{empire}', empire ? empire.name : '').replace('{town}', town ? town.name : '') };
  const cal = { people: ck, months, over, era, days: YEAR_DAYS };
  cache.set(ck, cal);
  return cal;
}

// A day of a journey as a people would write it. `day` counts from the first day of
// spring in the present year; `cal` is a calendar from calendarOf (or one copied out).
export function dateOf(cal, day) {
  const year = Math.floor(day / cal.days);
  let d = Math.floor(day) - year * cal.days;
  let month = null, k = 0;
  for (; k < cal.months.length; k++) { if (d < cal.months[k].days) { month = cal.months[k]; break; } d -= cal.months[k].days; }
  const text = (month ? C.words.day : C.words.over).replace('{nth}', nth(d + 1)).replace('{month}', month ? month.name : cal.over.name);
  return { text, year: cal.era.year + year, month: month ? k : -1, season: month ? month.season : cal.over.season, era: cal.era.text.replace('{n}', (cal.era.year + year).toLocaleString('en-US')) };
}

// The calendar in a sentence, for a people's panel.
export function calendarText(cal) {
  return C.words.told.replace('{months}', cal.months.map((m) => m.name).join(', ')).replace('{over}', cal.over.name).replace('{days}', cal.over.days)
    .replace('{era}', cal.era.text.replace('{n}', cal.era.year.toLocaleString('en-US')));
}

// For the audit: month names a people's own homeland does not allow.
export function unfitMonths(world, ck) {
  const cal = calendarOf(world, ck), ctx = homeland(world, ck), bad = [];
  cal.months.forEach((m, k) => { const row = C.months[k].names.find((r) => r.name === m.name); if (row && !allowed(row, ctx) && C.months[k].names.some((r) => allowed(r, ctx))) bad.push(m.name); });
  return bad;
}
