// The sojourner's record told as a journal: plain sentences, day by day, saying only what
// the record holds. (The record itself is the data: sojourn.js.)
import { landWalked } from '../gen/land.js';
import { dateOf } from '../gen/calendar.js';
import { yearsAgo } from '../gen/chronicle.js';
const nf = (n) => Math.round(n).toLocaleString('en-US');
const cap = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : '');
// A day of the journey in the traveller's own reckoning (the calendar copied into the
// record), or by number where an older record has none.
const dayOf = (d, year, cal) => {
  if (!cal) { const y = Math.floor(d / year) + 1; return `Day ${Math.floor(d % year) + 1} of year ${y}`; }
  const date = dateOf(cal, d);
  return `${cap(date.text)}, ${date.era}`;
};

function townLines(f) {
  const out = [];
  out.push(`${f.name}: ${f.size.toLowerCase()} of ${nf(f.pop)} people${f.realm ? ` in the ${f.realm}` : ''}. ${f.why}`);
  out.push(f.history);
  if (f.tale) out.push(`The tale told of it: ${f.tale}`);
  out.push(`Ruled by ${f.ruledBy.who}${f.ruledBy.name ? `, ${f.ruledBy.name}` : ''}. ${f.ruledBy.says}${f.province ? ` ${f.province.name}${f.province.isSeat ? ', of which it is the seat' : `, governed from ${f.province.seat}`}${f.province.governor ? `; ${f.province.title} ${f.province.governor}` : ` (${f.province.title})`}.` : ''}`);
  out.push(`Wealth: ${f.wealth.toLowerCase()}. Known for: ${f.knownFor.toLowerCase()}. The land round it: ${f.plenty.toLowerCase()}; ${f.lieOfLand}.${f.produce && f.produce.length ? ` ${f.produce.join(' ')}` : f.flour ? ` Flour ${f.flour}.` : ''}${f.waterfront ? ` ${f.waterfront}.` : ''}`);
  out.push(`${f.dwellers.kind}: ${f.dwellers.list.map((d) => `${d.name} ${d.pct}%`).join(', ')}.${f.people ? ` ${f.people.name}: ${f.people.about}` : ''}`);
  if (f.faith) out.push(`Faith: ${f.faith.name}. They worship ${f.faith.says}${f.faith.gathers ? `; they gather ${f.faith.gathers}` : ''}. The town's patron is ${f.patron.name}${f.patron.office ? `, ${f.patron.office}` : ''}.`);
  // (How its country is farmed, and what it does with its dead: sections 10q and 10r.)
  if (f.farming) out.push(`Its fields: ${f.farming.fields || f.farming.name}${f.closesSaid ? `; ${f.closesSaid}` : ''}.`);
  if (f.dead && f.dead.text) out.push(f.dead.text);
  out.push(`Defences: ${f.defences}.${f.pays ? ` ${f.pays.name}. ${f.pays.says}` : ''}${f.strangers ? ` Strangers: ${f.strangers.name.toLowerCase()}. ${f.strangers.says}` : ''}`);
  if (f.trust) out.push(`How it took me: ${f.trust.label}. ${f.trust.says}`);
  const c = f.counts;
  out.push(`Counted: ${c.buildings} buildings (${c.homes} homes), ${c.taverns} taverns, ${c.inns} inns, ${c.shops} shops, ${c.trades - c.shops} workshops, ${c.temples} temples, ${c.shrines} shrines${f.yardsSaid ? `, ${f.yardsSaid}` : ''}.${f.underworld ? ` Outside the law: a ${f.underworld.kind} of about ${f.underworld.hands} hands.` : ''}`);
  for (const h of f.houses || []) {
    let line = `${h.name} (${h.kind}), kept by ${h.keptBy}. ${h.looks}`;
    if (h.menu) line += ` Special: ${h.menu.special}.`;
    if (h.talk && h.talk.length) line += ` Talk: ${h.talk.join(' ')}`;
    out.push(line);
  }
  return out;
}

export function journalText(r) {
  const year = r.plan.rules.daysInYear, cal = r.traveller.calendar || null, L = [];
  // (A traveller whose byname is already "of" his home town is not said to be of it twice.)
  const who = r.traveller.name.endsWith(` of ${r.traveller.home}`) ? r.traveller.name : `${r.traveller.name} of ${r.traveller.home}`;
  L.push(`THE JOURNEY OF ${who.toUpperCase()} ACROSS ${r.world.name.toUpperCase()}`);
  L.push(`(world seed "${r.seed}")`, '');
  L.push(`${nf(r.totals.miles)} miles on foot in ${r.totals.walkingDays} days of walking, ${nf(r.totals.days)} days from door to door; ${r.totals.towns} towns, ${r.totals.forts} forts and ${r.totals.ruins} ruins stopped at, ${r.totals.placesPassed} villages passed.`);
  if (r.plan.unreached.length) L.push(`Not reached, being across water: ${r.plan.unreached.join(', ')}.`);
  L.push('');
  for (const realm of r.world.realms) L.push(`${realm.name}: ${realm.age} years old, ruled by ${realm.ruledBy || 'nobody known'}${realm.ruler ? `, ${realm.ruler}` : ''}, from ${realm.capital}; its people are the ${realm.people}.`);
  for (const e of r.world.empires) L.push(`Before them, the ${e.name} of the ${e.people}: it rose ${nf(e.rose)} years ago and fell ${nf(e.fell)} years ago.`);
  L.push('');
  if (cal) L.push(`The year is reckoned here as the ${r.traveller.people || 'traveller\'s people'} reckon it, in twelve months of thirty days: ${cal.months.map((m) => m.name).join(', ')}; then ${cal.over.name}. The journey began on the first day of ${cal.months[0].name}, in ${cal.era.text.replace('{n}', cal.era.year)}.`, '');
  if (r.world.chronicle && r.world.chronicle.length) {
    L.push('WHAT IS REMEMBERED');
    for (const e of r.world.chronicle) L.push(`${cap(yearsAgo(e.year))}: ${e.text}`);
    L.push('');
  }
  r.stops.forEach((stop, k) => {
    if (k > 0) {
      const leg = r.legs[k - 1], roads = leg.road === leg.hexes.length ? 'all of it on a road' : leg.road ? `${leg.road * 12} of them on a road` : 'none of it on a road';
      L.push(`-- ${r.stops[k - 1].name || cap(r.stops[k - 1].kind)} to ${stop.name || `the ${stop.kind}`}: ${leg.miles} miles, ${leg.days} days of walking, ${roads}.`);
      for (const h of leg.hexes) {
        const bits = [`${dayOf(h.day, year, cal)}: ${landWalked(h.land, h.high)}${h.river ? ' by a river' : ''}, ${h.way || 'no road'}; ${h.sky.toLowerCase()}`];
        if (h.names) bits.push(`here begins ${h.names.join(' and ')}`);
        if (h.place) bits.push(h.place.again ? `${h.place.name} again` : `${h.place.name}, a ${h.place.what} of ${nf(h.place.pop)}${h.place.produces.length ? ` (${h.place.produces.join(', ').toLowerCase()})` : ''}${h.place.tale ? `. Its tale: ${h.place.tale}` : ''}`);
        if (h.ruin) bits.push(h.ruin.says);
        if (h.stands) bits.push(`${h.stands[0]}: ${h.stands[1]}`);
        if (h.mark) bits.push(`landmark, ${h.mark}`);
        if (h.local) bits.push(`met ${h.local}`);
        if (h.met) bits.push(h.met.replace(/^[^:]+: /, ''));
        if (h.rumor) bits.push(h.rumor);
        L.push(`   ${bits.join('. ').replace(/\.\./g, '.')}.`.replace(/\.\.$/, '.'));
      }
      L.push('');
    }
    L.push(`== ${dayOf(stop.day, year, cal)}, ${stop.season}: ${k === 0 ? `${stop.name}, home` : k === r.stops.length - 1 ? `${stop.name}, home again` : stop.name || `the ${stop.kind} of the land`}${stop.stay ? ` (stayed ${stop.stay} days)` : ''}`);
    if (stop.says) L.push(stop.says);
    if (stop.facts && stop.facts.counts) L.push(...townLines(stop.facts));
    else if (stop.facts) L.push(`${stop.facts.name}: ${stop.facts.kind || stop.facts.tier} of ${nf(stop.facts.pop)}. ${stop.facts.why} ${stop.facts.history}`);
    L.push('');
  });
  L.push('WHAT DOES NOT AGREE');
  const bad = r.audit.checks.filter((c) => c.count > 0);
  if (!bad.length) L.push('Nothing counted.');
  for (const c of bad) L.push(`${c.what}: ${c.count}${c.of ? ` of ${c.of}` : ''}. ${c.examples.slice(0, 3).join('; ')}`);
  return L.join('\n');
}
