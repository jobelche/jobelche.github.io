// The relic mission, played with Mini Six (Bare Knuckle Edition) and our house rules.
// Run with: node tools/relic-mission.mjs <world seed> <dice seed>
//
// Before leaving, each soldier has an errand in the capital: cover papers, matching
// uniforms, a donkey and supplies, a healing pack. What is happening in town that week
// changes the rolls, and the quality of what they come back with follows them all the way.
import { generateWorld } from '../js/gen/world.js';
import { generateCity } from '../js/places/city.js';
import { makePathfinder } from '../js/gen/roads.js';
import { trustLevel, TRUST } from '../js/rules/jobs.js';
import { hexDistance } from '../js/gen/hexgrid.js';
import { BIOMES, placeKind } from '../js/gen/land.js';
import { makeRng } from '../js/gen/rng.js';
import { personName } from '../js/gen/names.js';
import { exploreHex } from '../js/gen/hexcrawl.js';
import * as M from '../js/rules/minisix.js';

const [seed = 'salt-temple', dseed = 'r1'] = process.argv.slice(2);
const rng = makeRng(dseed);
const w = generateWorld(seed, () => {}), S = w.settlements, H = w.hexes;
const findPath = makePathfinder(H);
const out = [], say = (t) => out.push(t);
const realmName = (r) => (r >= 0 ? w.realms[r].name : 'unclaimed land');
const home = S.filter((s) => s.tier === 'capital').sort((a, b) => b.pop - a.pop)[0];
let target, path;
for (const c of S.filter((s) => s.tier !== 'village' && s.tier !== 'fort' && s.realm !== home.realm).sort((a, b) => hexDistance(home.hex, b.hex) - hexDistance(home.hex, a.hex))) {
  const p = findPath(home.hex, c.hex, 20000);
  if (p && generateCity(c).buildings.some((b) => b.type === 'temple')) { target = c; path = p; break; }
}
const temple = generateCity(target).buildings.find((b) => b.type === 'temple');
const keep = generateCity(home).buildings.find((b) => b.type === 'keep' || b.type === 'barracks');
const ATT = { proud: 0.9, tolerant: 0.6, resentful: 0.25, occupied: 0.05 };
const attOf = (p) => { const r = makeRng(`${seed}:att:${p}`).next(); return r < 0.3 ? 'proud' : r < 0.75 ? 'tolerant' : r < 0.93 ? 'resentful' : 'occupied'; };

// ---------- the party: 11D attributes, 7D skills each ----------
const nr = makeRng(`${seed}:names`), used = new Set(), nm = () => { let n; do n = personName(nr, home.culture).split(' ')[0]; while (used.has(n)); used.add(n); return n; };
const D = M.D;
const party = [
  M.makeCharacter(nm(), { might: D(3), agility: D(3), wit: D(3), charm: D(2) },
    { melee: D(2), command: D(1, 1), tactics: D(1, 1), survival: D(1), dodge: 2, navigation: 2 },
    { role: 'sergeant, the commander\'s old comrade', weapon: M.WEAPONS.sword, armor: M.ARMOR.gambeson + M.ARMOR.shield }),
  M.makeCharacter(nm(), { might: D(2, 1), agility: D(4), wit: D(3), charm: D(1, 2) },
    { missile: D(2), stealth: D(1, 1), survival: D(1, 2), perception: D(1), dodge: D(1) },
    { role: 'scout and archer', weapon: M.WEAPONS.bow, armor: M.ARMOR.leather }),
  M.makeCharacter(nm(), { might: D(4), agility: D(3), wit: D(2), charm: D(2) },
    { melee: D(2), athletics: D(1, 1), stamina: D(1, 2), brawling: D(1), animals: D(1) },
    { role: 'spearman, minds the donkey', weapon: M.WEAPONS.spear, armor: M.ARMOR.gambeson + M.ARMOR.shield }),
  M.makeCharacter(nm(), { might: D(3), agility: D(2, 2), wit: D(3, 1), charm: D(2) },
    { medicine: D(2), melee: D(1, 1), survival: D(1), faith: D(1), persuasion: D(1), animals: 2 },
    { role: 'camp hand and field medic, pious but not Devout', weapon: M.WEAPONS.axe, armor: M.ARMOR.gambeson }),
];
const [SOR, LEY, NAS, SHI] = party;
// Veterans of the last war: on top of the starting 7D, each has 3D of experience in the
// skills that keep soldiers alive (Mini Six advancement, bought before play).
const VET = [{ melee: 3, dodge: 3, tactics: 3 }, { missile: 3, dodge: 3, stealth: 3 }, { melee: 3, dodge: 3, perception: 3 }, { melee: 3, dodge: 3, medicine: 3 }];
party.forEach((c, k) => { for (const [sk, v] of Object.entries(VET[k])) c.skills[sk] = (c.skills[sk] || 0) + v; c.role += ', veteran'; });
const best = (s) => party.filter((c) => c.wound < 4).sort((a, b) => M.skill(b, s) - M.penalty(b) * 3 - (M.skill(a, s) - M.penalty(a) * 3))[0];
const T = (c, s, tn, bonus = 0) => { const r = M.test(rng, c, s, tn - bonus); return { ...r, total: r.total + bonus, ok: r.total + bonus >= tn, by: r.total + bonus - tn }; };
const npc = (pips) => M.roll(rng, pips).total;
const fmt = (r, tn) => `${r.total ?? r} vs ${tn}`;
const QUALITY = ['Poor', 'Fair', 'Good', 'Excellent'];
const qualityOf = (total) => (total >= 20 ? 3 : total >= 15 ? 2 : total >= 10 ? 1 : 0);

const G0 = { signal: 0 };
const COIN = (() => { // the old empire's coin: "old Gartholyn crowns"
  const n = (w.empires && w.empires[0] && w.empires[0].name) || 'Imperial Realm';
  const words = n.split(' ').filter((x) => !['Old', 'Elder', 'First', 'Drowned', 'Iron', 'Golden'].includes(x));
  return `old ${words.slice(0, -1).join(' ') || words[0]} crowns`;
})();
const P = { trade: 0, food: 0, water: 8, purse: 0, relic: false, forcedRun: 0, hungerDays: 0, prisoner: false, donkey: null, papers: 0, uniforms: 0, pack: -1, packUses: 0 };
P.purse = 4 * 3 * Math.ceil(path.length * 6.5 / 8) * 2 + 150;
const cp = (n) => (n >= 100 ? `${(n / 100).toFixed(1)} gp` : `${n} cp`);
const status = () => party.map((c) => `${c.name} ${c.wound ? M.WOUNDS[c.wound].toLowerCase() : 'unhurt'}${c.fatigue ? `, ${M.FATIGUE[c.fatigue].toLowerCase()}` : ''}`).join('; ');

say(`MISSION: ${home.name}, capital of the ${realmName(home.realm)}. Orders from ${keep ? keep.name : 'the garrison'}: fetch what the ${temple.name} in ${target.name} (${placeKind(target)}, ${realmName(target.realm)}) has promised, and draw no attention.`);
say(`Cover story: a prisoner-return request. The papers say a man wanted by the army is held in ${target.name}, and that this detail has come to collect him.`);
say(`Route: ${path.length - 1} hexes (${hexDistance(home.hex, target.hex)} as the crow flies). Travel purse ${cp(P.purse)} in home silver, plus 2 gp for the errands.\n`);
say('THE PARTY (Mini Six: Bare Knuckle Edition)');
for (const c of party) say(`  ${M.sheet(c)}`);

// ---------- this week in the capital ----------
const EVENTS = [
  { key: 'race', text: 'Festival week. Someone is hosting a donkey race, and every sound donkey in town has been bought up and raced all week.' },
  { key: 'scribe', text: 'The garrison\'s master scribe is down with a fever. His twelve-year-old apprentice is doing the copying.' },
  { key: 'fever', text: 'A fever is going round the lower town. The apothecaries have been stripped of bandages and salves.' },
  { key: 'count', text: 'The quartermaster is doing his yearly stock count. Nothing leaves the stores without three signatures.' },
  { key: 'caravan', text: 'A caravan has just come in. The market is full of animals and dry goods.' },
  { key: 'pay', text: 'The garrison\'s pay is late. Everyone wants silver and nobody gives credit.' },
  { key: 'quiet', text: 'An ordinary week.' },
  { key: 'quiet', text: 'An ordinary week.' },
];
const week = new Set();
const ev = [rng.pick(EVENTS), rng.pick(EVENTS)].filter((e, k, a) => a.findIndex((x) => x.key === e.key) === k);
for (const e of ev) week.add(e.key);
let errandPurse = 200;
const spent = new Map(party.map((c) => [c, 0])); // how loudly each soldier spent
const spend = (c, n, loud = n) => { errandPurse -= n; spent.set(c, spent.get(c) + loud); };
say(`\nTHIS WEEK IN ${home.name.toUpperCase()}`);
for (const e of ev) if (e.key !== 'quiet' || ev.length === 1) say(`  ${e.text}`);
const priceMult = week.has('pay') ? 1.25 : 1;
let prepDays = 1;

// Soraya: cover papers. Real seals, false names, a fake prisoner request.
{
  const L = ['\nSORAYA: COVER PAPERS'.replace('SORAYA', SOR.name.toUpperCase())];
  let scribe = { who: 'the garrison\'s master scribe', skill: D(5) };
  if (week.has('scribe')) scribe = { who: 'the master scribe\'s twelve-year-old apprentice', skill: D(2) };
  const r = T(SOR, 'command', 15);
  L.push(`  ${SOR.name} calls in a favour with the clerks for real seals on false orders (command ${fmt(r, 15)}).`);
  let days = 1;
  if (!r.ok) { L.push('  The clerks stall. It takes an extra day and a jug of wine to get the seals.'); days++; spend(SOR, 20); }
  if (week.has('scribe')) {
    if (r.total >= 20) { scribe = { who: 'a retired army scribe she tracked down in the old town', skill: D(4) }; spend(SOR, 40, 60); days++; L.push(`  With the master scribe sick, she finds ${scribe.who} and pays him 40 cp.`); }
    else L.push('  The master scribe is sick. The apprentice will have to do.');
  }
  const q = npc(scribe.skill);
  P.papers = qualityOf(q);
  L.push(`  Written by ${scribe.who} (${q}): ${QUALITY[P.papers].toLowerCase()} papers.`);
  L.push(['    The hand is shaky, a word is misspelled and the seal sits crooked. They look like a child wrote them, because a child did.',
    '    Passable: the right forms, the right seals, a little careless in the details.',
    '    Clean work: the right forms, the right turns of phrase, the right seals.',
    '    Flawless. Even the ink looks properly aged.'][P.papers]);
  prepDays = Math.max(prepDays, days);
  say(L.join('\n'));
}
// Leyla: uniforms that match the cover orders (a prisoner-escort detail).
{
  const L = [`\n${LEY.name.toUpperCase()}: UNIFORMS`];
  const tn = week.has('count') ? 20 : 15;
  const r = T(LEY, 'persuasion', tn);
  let days = 1;
  let detail;
  if (r.ok) { detail = npc(D(3)); L.push(`  She talks the quartermaster's clerk into issuing escort-detail kit against the sergeant's chit (persuasion ${fmt(r, tn)}).`); }
  else {
    const s2 = T(LEY, 'stealth', tn);
    L.push(`  The clerk won't issue anything${week.has('count') ? ' during the stock count' : ''} (persuasion ${fmt(r, tn)}). She goes into the stores after dark instead (stealth ${fmt(s2, tn)}).`);
    if (s2.ok) detail = npc(D(3)) - (s2.by < 3 ? 5 : 0);
    else { detail = npc(D(2)); days++; spend(LEY, 30); L.push('  Nearly caught. She ends up buying cast-offs from a rag-dealer and stitching on the badges herself.'); }
  }
  const look = T(LEY, 'perception', 10);
  P.uniforms = Math.max(0, Math.min(3, qualityOf(detail + (look.ok ? 3 : 0))));
  L.push(`  She checks the badges and colours against the orders (perception ${fmt(look, 10)}): ${QUALITY[P.uniforms].toLowerCase()} uniforms.`);
  L.push(['    Mismatched: two tunics are from the wrong regiment.', '    Near enough, if nobody looks closely.', '    Right regiment, right badges.', '    Spotless and correct, down to the cord on the shoulder.'][P.uniforms]);
  prepDays = Math.max(prepDays, days);
  say(L.join('\n'));
}
// Nasrin: the donkey and supplies.
{
  const L = [`\n${NAS.name.toUpperCase()}: DONKEY AND SUPPLIES`];
  const tn = week.has('race') ? 20 : week.has('caravan') ? 10 : 15;
  const r = T(NAS, 'animals', tn);
  const grade = r.ok ? (r.by >= 5 ? 3 : 2) : r.by >= -5 ? 1 : 0;
  P.donkey = [
    { name: 'old and frail', food: 20, lame: 0.06, text: 'Grey in the muzzle, ribs showing, and blowing hard after the first hill. It was the only one left after the races.' },
    { name: 'tired but sound', food: 24, lame: 0.03, text: 'Raced all week and footsore, but sound enough.' },
    { name: 'healthy', food: 28, lame: 0.01, text: 'Sound, sure-footed and even-tempered.' },
    { name: 'strong', food: 32, lame: 0.005, text: 'A big, strong jenny who will carry more than her share.' },
  ][grade];
  L.push(`  ${week.has('race') ? 'With every good donkey raced half to death, ' : ''}${NAS.name} looks for a beast that will last (animals ${fmt(r, tn)}): ${P.donkey.name}.`);
  L.push(`    ${P.donkey.text}`);
  const h = T(NAS, 'persuasion', 15);
  const cost = Math.round((grade >= 2 ? 120 : 60) * priceMult * (h.ok ? 0.8 : 1));
  spend(NAS, cost, week.has('race') ? cost * 2 : cost); // buying a donkey in race week gets talked about
  L.push(`  Donkey, fodder and dry rations: ${cp(cost)} (haggling ${fmt(h, 15)}${priceMult > 1 ? '; prices up while pay is late' : ''}).`);
  P.food = 16 + P.donkey.food;
  prepDays = Math.max(prepDays, 1);
  say(L.join('\n'));
}
// Shirin: a healing pack. Rare: it takes asking all over town.
{
  // Shirin: trade coin. Home silver loses value abroad (55 to 70%); the old imperial coin
  // is taken almost at face everywhere. Changing it costs about a third up front, which
  // makes sense on paper and tells anyone watching that she has silver to burn.
  const L = [`\n${SHI.name.toUpperCase()}: TRADE COIN`];
  const foreignHexes = path.filter((i) => H[i].realm !== home.realm).length;
  const want = process.env.NOEXCHANGE ? 0 : Math.round(Math.min(P.purse * 0.6, foreignHexes * 2 * 3 * 4 * 1.1)); // silver to change: the foreign days, there and back
  L.push(`  ${SHI.name} does the sums: ${foreignHexes * 2} foreign hexes there and back, where home silver is worth 55 to 70%. Trading ${cp(want)} of silver for ${COIN} now loses about a third, but saves more than that on the road.`);
  let handed = 0, got = 0, day = 0;
  while (handed < want && day < 3) {
    day++;
    const stock = rng.int(100, 300);
    const r = T(SHI, 'persuasion', 15);
    let rate = 0.65 + (r.ok ? 0.05 : 0) + (r.by >= 5 ? 0.05 : 0) + (week.has('caravan') ? 0.05 : 0) - (week.has('pay') ? 0.05 : 0);
    const give = Math.min(want - handed, Math.round(stock / rate));
    handed += give; got += Math.round(give * rate);
    L.push(`  Day ${day}: a money-changer ${['by the grain market', 'in the street of the goldsmiths', 'at the caravan inn', 'behind the temple of the old faith'][day - 1] || ''} has ${cp(stock)} of ${COIN} (haggling ${fmt(r, 15)}): ${cp(give)} of silver for ${cp(Math.round(give * rate))} at ${Math.round(rate * 100)}%.`);
  }
  P.purse -= handed; P.trade = got;
  spent.set(SHI, spent.get(SHI) + Math.round(handed * 1.5)); // nobody ordinary changes silver like that
  G0.signal = handed;
  L.push(`  She leaves with ${cp(got)} in ${COIN}, paid for with ${cp(handed)} of silver: ${cp(handed - got)} gone before the first step. Logical. Also exactly what someone with a lot of money does.`);
  P.pack = 1; P.packUses = 5;
  L.push(`  For wounds she has the ordinary army field kit (fair; 5 serious treatments).`);
  prepDays = Math.max(prepDays, day);
  say(L.join('\n'));
}
P.purse += Math.max(0, errandPurse);
// Someone in town has noticed who is spending.
const gr = makeRng(`${seed}:${dseed}:gang`);
const GANG = `the ${gr.pick(['Ditch', 'Mill', 'Tanner', 'Ford', 'Gallows', 'Crow', 'Salt'])} ${gr.pick(['Knives', 'Boys', 'Lot', 'Brothers', 'Crew', 'Hands'])}`;
const loudest = [...spent.entries()].sort((a, b) => b[1] - a[1])[0][0];
const why = loudest === SHI ? `just changed ${cp(G0.signal)} of silver into ${COIN} at a third's loss without blinking` : `has been spending hard (${spent.get(loudest)} cp worth of noise)`;
// How hard the gang comes depends on how rich the party looked.
const reach = G0.signal >= 400 ? 4 : G0.signal >= 150 ? 3 : 2;
say(`\nNOTED: ${loudest.name} ${why}. An informant for ${GANG}, a gang that works the roads, marks them as people with money. ${['', '', 'Worth a few knives.', 'Worth the whole gang.', 'Worth the whole gang, and worth hiring help.'][reach]} Someone will follow them out of town.`);
const G = { wary: false, waves: 0, nextWave: Infinity, messenger: false, safe: false, lost: false };
const PACK_BONUS = [0, 0, 3, 6], PAPERS_TN = [8, 12, 16, 20], UNIFORM_MOD = [-3, 0, 2, 4];
const coverTN = () => PAPERS_TN[P.papers] + UNIFORM_MOD[P.uniforms];
say(`\nREADY after ${prepDays} day${prepDays > 1 ? 's' : ''}: ${QUALITY[P.papers].toLowerCase()} papers, ${QUALITY[P.uniforms].toLowerCase()} uniforms, a${P.donkey.name.startsWith('o') ? 'n' : ''} ${P.donkey.name} donkey, ${cp(P.trade)} in ${COIN}. Cover holds against inspection at ${coverTN()}. Purse ${cp(P.purse)} in home silver.\n`);

// ---------- cover checks ----------
// An official looks the papers over: their Perception against the cover number.
function inspect(lines, who, skillPips, why, hx = null) {
  // At home the cover isn't needed: the sergeant shows her real rank and a word from the Citadel.
  if (hx && hx.realm === home.realm) { lines.push(`    ${who} checks them. ${SOR.name} shows her own rank and the Citadel's token, and they are waved on.`); return true; }
  let tn = coverTN();
  if (P.relic && P.water > 6) tn -= 2; // a pack that is always wet and crusted with salt
  const r = npc(skillPips);
  if (r < tn) { lines.push(`    ${who} reads the papers (${r} vs cover ${tn}) and waves them on.`); return true; }
  const talk = T(SOR, 'command', 15);
  if (talk.ok) { lines.push(`    ${who} is suspicious (${r} vs cover ${tn})${why ? `: ${why}` : ''}. ${SOR.name} stares him down (command ${fmt(talk, 15)}), and they pass.`); return true; }
  const bribe = Math.min(P.purse + P.trade, 60);
  if (bribe >= 40) { const t = Math.min(P.trade, bribe); P.trade -= t; P.purse -= bribe - t; lines.push(`    ${who} doesn't believe a word (${r} vs cover ${tn}). ${SOR.name}'s bluster fails (command ${fmt(talk, 15)}). It costs ${cp(bribe)} to make the problem go away.`); return true; }
  lines.push(`    ${who} doesn't believe a word (${r} vs cover ${tn}), and they can't pay. Held a day while a rider checks with the nearest garrison, then released when no answer comes.`);
  return false;
}

// ---------- meeting people (house rule) ----------
const TONES = ['Hostile', 'Wary', 'Neutral', 'Friendly', 'Very friendly'];
const WHO = {
  Hostile: ['outlaws holding the road', 'deserters who want your boots and your donkey', 'a wolf pack following the scent of the donkey'],
  Wary: ['charcoal burners with axes close to hand', 'toll-takers at a ford', 'a lord\'s riders who want to see your papers', 'shepherds who won\'t say which way the road runs'],
  Neutral: ['merchants going the other way', 'a carter with a broken wheel', 'a herd of deer', 'woodcutters at work'],
  Friendly: ['farmers who trade bread for news', 'pilgrims sharing their fire', 'a village militia patrol', 'a pedlar with odds and ends'],
  'Very friendly': ['a family offering a roof for the night', 'a patrol going your way', 'a shepherd who warns of trouble ahead'],
};
function disposition(hx) {
  const ex = exploreHex(w, hx);
  let d = 2 + Math.round(ex.mod / 1.5);
  const foreign = hx.realm !== home.realm;
  if (foreign) d -= 1;
  else if (hx.province >= 0) d += { proud: 1, tolerant: 0, resentful: -1, occupied: -2 }[attOf(hx.province)];
  return { d: Math.max(0, Math.min(4, d)), foreign };
}
const BANDIT = (k) => M.makeCharacter(`outlaw ${k}`, { might: D(2, 1), agility: D(2, 1), wit: D(2), charm: D(2) }, { melee: D(1) }, { weapon: k % 2 ? M.WEAPONS.club : M.WEAPONS.spear, armor: M.ARMOR.leather });
const WOLF = (k) => M.makeCharacter(`wolf ${k}`, { might: D(2), agility: D(3), wit: D(1), charm: D(1) }, { melee: D(1) }, { weapon: { name: 'bite', might: true, bonus: D(1), dmgText: 'Might+1D' }, armor: 0 });

function fight(lines, foes, label) {
  const r = M.skirmish(rng, party, foes, { bName: label, rounds: 10 });
  lines.push(`    Fight (${r.rounds} round${r.rounds > 1 ? 's' : ''}): ${r.log.join('. ')}.`);
  for (const c of party) if (c.wound === 1) c.wound = 0;
  return r.winner;
}
function meeting(lines, hx) {
  const { d, foreign } = disposition(hx);
  let tone = TONES[d];
  const who = rng.pick(WHO[tone]);
  lines.push(`  Meet ${who} (${tone.toLowerCase()}${foreign ? ', you are foreigners here' : ''}).`);
  if (/riders|patrol|militia/.test(who)) inspect(lines, /riders/.test(who) ? 'Their captain' : 'The patrol leader', D(3), P.relic ? 'where is the prisoner?' : '', hx);
  if (d <= 1 && !/wolf|riders/.test(who)) {
    const r = T(best('persuasion'), 'persuasion', 15);
    const step = r.total >= 20 ? 2 : r.ok ? 1 : 0;
    lines.push(`    ${best('persuasion').name} talks (persuasion ${fmt(r, 15)}): ${step ? `it eases to ${TONES[d + step].toLowerCase()}.` : 'no help.'}`);
    tone = TONES[d + step];
  }
  if (tone === 'Hostile') {
    if (/wolf/.test(who)) { const n = rng.int(2, 4); lines.push(`    ${n} wolves.`); fight(lines, Array.from({ length: n }, (_, k) => WOLF(k + 1)), 'The wolves'); }
    else { const n = rng.int(3, 5); lines.push(`    ${n} of them.`); if (fight(lines, Array.from({ length: n }, (_, k) => BANDIT(k + 1)), 'The outlaws') !== 'A') { P.purse = Math.floor(P.purse / 2); P.food = Math.max(0, P.food - 12); lines.push('    They lose half the purse and some food.'); } }
  } else if (/toll/.test(who)) { P.purse -= 40; lines.push('    Paid 40 cp.'); }
  else if (tone === 'Friendly' && /bread|pilgrims/.test(who)) { P.food += 4; lines.push('    A day\'s food gained.'); }
  else if (tone === 'Very friendly' && /roof/.test(who)) { for (const c of party) c.fatigue = Math.max(0, c.fatigue - 1); lines.push('    A night under a roof.'); return true; }
  return false;
}

// ---------- the gang ----------
// Cutthroats first, then more of them, then the whole gang with its boss, then hired swords.
const WAVES = [
  { name: 'cutthroats', n: [3, 4], make: (k) => BANDIT(k + 1), brk: 0.3, careless: true },
  { name: 'a bigger crew of cutthroats', n: [6, 8], make: (k) => BANDIT(k + 1), brk: 0.3, careless: true },
  { name: 'the whole gang, with its boss and two bowmen', n: [10, 13], make: (k) => (k === 0 ? BOSS() : k <= 2 ? ARCHER(k) : BANDIT(k + 1)), brk: 0.5, careless: false },
  { name: 'hired swords, real soldiers once', n: [5, 6], make: (k) => MERC(k + 1), brk: 0.6, careless: false },
];
const BOSS = () => M.makeCharacter('the boss', { might: D(3, 1), agility: D(3), wit: D(3), charm: D(3) }, { melee: D(2) }, { weapon: M.WEAPONS.sword, armor: M.ARMOR.leather + M.ARMOR.shield });
const ARCHER = (k) => M.makeCharacter(`bowman ${k}`, { might: D(2), agility: D(3), wit: D(2), charm: D(2) }, { missile: D(1) }, { weapon: M.WEAPONS.bow, armor: 0 });
const MERC = (k) => M.makeCharacter(`sellsword ${k}`, { might: D(3), agility: D(3), wit: D(2, 1), charm: D(2) }, { melee: D(1, 2), dodge: D(1) }, { weapon: M.WEAPONS.sword, armor: M.ARMOR.chain });
let backDay = 0;
function gangDay(lines, hx, k, route) {
  backDay++;
  if (G.safe) return;
  if (hx.realm === home.realm && hexDistance(hx.i, home.hex) <= 6) {
    G.safe = true;
    if (G.waves) lines.push(`  Deep in home country now, with army patrols on every road. ${GANG.charAt(0).toUpperCase() + GANG.slice(1)} give up the chase.`);
    return;
  }
  if (backDay === 2 && !G.messenger) {
    G.messenger = true;
    lines.push(`  A rider overtakes them at a gallop, a messenger's satchel on his back, and is gone over the next rise. ${G.wary ? `${LEY.name} knows exactly what he is.` : 'Nobody thinks much of it.'} There is no catching him.`);
    G.nextWave = backDay + 2;
    return;
  }
  if (backDay < G.nextWave || G.waves >= reach) return;
  const wave = WAVES[G.waves];
  const n = rng.int(...wave.n);
  const foes = Array.from({ length: n }, (_, j) => wave.make(j));
  lines.push(`  ${GANG.charAt(0).toUpperCase() + GANG.slice(1)} come for them: ${n}, ${wave.name}.`);
  // Leyla scouts ahead: does the party see them coming?
  const spot = T(LEY, 'perception', 15, G.wary ? 3 : 0);
  const warned = spot.ok;
  lines.push(`    ${LEY.name} ${warned ? 'spots them first' : 'misses the signs'} (perception ${fmt(spot, 15)})${!warned && G.wary ? ', but they have been marching ready for this since the messenger passed: no surprise' : ''}.`);
  const hurt = party.filter((c) => c.wound >= 2 || c.fatigue >= 2).length;
  const able = party.filter((c) => c.wound < 4).length;
  const evade = warned && (n >= 8 || hurt >= 2 || wave.name.startsWith('hired') || able <= 2);
  if (evade) {
    const r = T(LEY, 'stealth', 10 + n);
    if (r.ok) { lines.push(`    They leave the road and slip past through the back country, ${LEY.name} leading (stealth ${fmt(r, 10 + n)}). Half a day lost; the gang will try again.`); G.nextWave = backDay + 2; return; }
    lines.push(`    They try to slip past but are seen (stealth ${fmt(r, 10 + n)}), and turn to face them on the best ground at hand.`);
  }
  let cover = 0;
  if (warned) {
    const t = T(SOR, 'tactics', 15);
    cover = t.ok ? (['hills', 'forest', 'mountain'].includes(hx.biome) || hx.settlement >= 0 ? 10 : 5) : 0;
    lines.push(`    ${SOR.name} sets an ambush of her own (tactics ${fmt(t, 15)})${cover ? `: +${cover} cover` : ''}.`);
  }
  if (wave.careless) lines.push('    The cutthroats expect a few frightened travellers and walk straight in.');
  const r = M.skirmish(rng, party, foes, { coverA: cover, breakB: wave.brk, surpriseA: warned || wave.careless, surpriseB: !warned && !wave.careless && !G.wary, bName: 'The gang', rounds: 10 });
  lines.push(`    Fight (${r.rounds} round${r.rounds > 1 ? 's' : ''}): ${r.log.join('. ')}.`);
  for (const c of party) if (c.wound === 1) c.wound = 0;
  if (r.winner === 'B') { G.lost = true; lines.push(`    ${GANG.charAt(0).toUpperCase() + GANG.slice(1)} take the dripping bundle and leave the soldiers in the road. MISSION FAILED.`); return; }
  G.waves++;
  G.nextWave = backDay + rng.int(3, 4);
  if (G.waves < reach) lines.push('    The survivors run. Word will reach the rest of the gang.');
  else lines.push(`    That was all ${GANG} thought the job was worth.`);
}

// ---------- healing: Mini Six natural healing, plus the medic with whatever pack she has ----------
const HEAL_TN = [0, 0, 6, 6, 8, 9], MED_TN = [0, 5, 15, 15, 20, 25];
function heal(lines) {
  for (const c of party) {
    if (!c.wound || c.wound >= 6) continue;
    const canTreat = SHI.wound < 4 && c !== SHI;
    const noPack = P.pack < 0 || P.packUses <= 0;
    const bonus = noPack ? -5 : PACK_BONUS[P.pack];
    if (c.wound === 5) {
      const r = canTreat ? T(SHI, 'medicine', 25, bonus) : { ok: false, total: 0 };
      if (canTreat && !noPack) P.packUses--;
      if (r.ok) { c.wound = 4; lines.push(`  ${SHI.name} saves ${c.name}'s life (medicine ${fmt(r, 25)}${noPack ? ', with no proper kit' : ''}).`); }
      else { c.wound = 6; lines.push(`  ${c.name} dies of their wounds${canTreat ? ` (medicine ${fmt(r, 25)}${noPack ? ', with no proper kit' : ''})` : ''}.`); }
      continue;
    }
    c.woundDays = (c.woundDays || 0) + 1;
    if (canTreat) {
      const r = T(SHI, 'medicine', MED_TN[c.wound], bonus);
      if (c.wound >= 3 && !noPack) P.packUses--;
      if (r.ok) { c.wound--; c.woundDays = 0; lines.push(`  ${SHI.name} treats ${c.name} (medicine ${fmt(r, MED_TN[c.wound + 1])}): now ${M.WOUNDS[c.wound].toLowerCase()}.`); continue; }
    }
    const need = { 2: 1, 3: 2, 4: 7 }[c.wound] || 1;
    if (c.woundDays >= need && M.roll(rng, c.attrs.might).total >= HEAL_TN[c.wound]) { c.wound--; c.woundDays = 0; }
  }
}

// ---------- the march ----------
let day = 0;
const WEATHER = [['Clear', 0], ['Overcast', 0], ['Light rain', 1], ['Heavy rain', 2], ['Fog', 0], ['Strong wind', 0], ['Hot and still', -1], ['Cold snap', 0]];
function leg(route, back) {
  let k = 0, hours = 0;
  while (k < route.length - 1) {
    day++;
    const lines = [];
    const [wx, wet] = rng.pick(WEATHER);
    const tired = Math.max(...party.map((c) => c.fatigue));
    let pace = tired >= 2 ? 'rest' : 'normal';
    // Out of water: resting only makes it worse. Search for a spring or stream, and keep moving.
    if (P.water < 4 && !P.relic) {
      const here0 = H[route[k]], tn = { forest: 10, swamp: 10, grass: 10, beach: 10, plains: 15, hills: 15, tundra: 15 }[here0.biome] || 20;
      const r = T(best('survival'), 'survival', tn);
      if (r.ok) { P.water = 8; lines.push(`  ${best('survival').name} finds water (survival ${fmt(r, tn)}).`); }
      else { pace = 'normal'; lines.push(`  No water to be found (survival ${fmt(r, tn)}); they push on.`); }
    }
    if (pace === 'normal' && P.food < 12 && P.purse < 40) pace = 'slow';
    let budget = { normal: 8, slow: 4, rest: 0 }[pace];
    const hexesToday = [];
    while (budget > 0 && k < route.length - 1) {
      const hx = H[route[k + 1]], ex = exploreHex(w, hx);
      let cost = ex.travelHours * (P.donkey && P.donkey.lameNow ? 1.25 : 1);
      if (hx.know < 0.4) { const nv = best('navigation'), tn = hx.know < 0.15 ? 15 : 10, r = T(nv, 'navigation', tn); if (!r.ok) { cost += 4; lines.push(`  Lost the way for half a day (${nv.name}, navigation ${fmt(r, tn)}).`); } }
      if (hours + budget < cost) { hours += budget; budget = 0; break; }
      budget -= cost - hours; hours = 0; k++;
      hexesToday.push(hx);
      if (hx.realm !== H[route[k - 1]].realm) {
        lines.push(`  Cross into ${realmName(hx.realm)}.${hx.road ? '' : ' No post here.'}`);
        if (hx.road) { lines.push('    Border post.'); if (!inspect(lines, 'The border sergeant', D(4), P.relic ? 'an escort detail with no prisoner, and a dripping pack' : '', hx)) { day++; } }
      }
      if (hx.river || hx.lakeHex || hx.settlement >= 0 || (hx.m > 0.45 && hx.biome !== 'desert')) P.water = 8;
    }
    const hx = H[route[k]];
    const terr = hexesToday.length ? [...new Set(hexesToday.map((h) => BIOMES[h.biome].name.toLowerCase()))].join(', ') : BIOMES[hx.biome].name.toLowerCase();
    lines.unshift(`Day ${day}${back ? ' (return)' : ''}: ${pace === 'rest' ? 'rest day' : `${pace} pace, ${hexesToday.length} hex${hexesToday.length === 1 ? '' : 'es'}`} in ${terr}${hexesToday.length && hexesToday.every((h) => h.road) ? ' on the road' : ''}. ${wx}.`);
    // the donkey
    if (P.donkey && hexesToday.length) {
      const rough = hexesToday.some((h) => !h.road || ['hills', 'mountain', 'forest', 'swamp'].includes(h.biome));
      if (rng.next() < P.donkey.lame * (rough ? 2 : 1)) {
        const r = T(NAS, 'animals', 15);
        if (r.ok || !P.donkey.lameNow) { P.donkey.lameNow = true; lines.push(`  The donkey goes lame. ${NAS.name} ${r.ok ? 'binds the leg and lightens the load' : 'does what he can'} (animals ${fmt(r, 15)}); slower going for now.`); }
        else { lines.push(`  The donkey goes down and won't get up (animals ${fmt(r, 15)}). They share out what they can carry and leave the rest.`); P.donkey = null; P.food = Math.min(P.food, 16); }
      } else if (P.donkey && P.donkey.lameNow && rng.next() < 0.3) { P.donkey.lameNow = false; lines.push('  The donkey is walking sound again.'); }
    }
    const foodCap = 16 + (P.donkey ? P.donkey.food : 0);
    // water and food
    if (wet > 0) P.water = 8;
    if (P.relic) P.water = Math.min(11, P.water + 3);
    const thirst = 4 + (hx.biome === 'desert' || wet < 0 ? 2 : 0) + (P.prisoner ? 1 : 0);
    if (P.water >= thirst) P.water -= thirst; else { P.water = 0; for (const c of party) c.fatigue = Math.min(3, c.fatigue + 1); lines.push('  Not enough water: everyone tires.'); }
    const eat = 4 + (P.prisoner ? 1 : 0);
    if (P.food >= eat) { P.food -= eat; P.hungerDays = 0; } else { P.food = 0; P.hungerDays++; if (P.hungerDays % 2 === 0) for (const c of party) c.fatigue = Math.min(3, c.fatigue + 1); lines.push('  Short of food.'); }
    for (let f = 0; f < (pace === 'slow' ? 2 : 1); f++) if (P.food < 8 || pace === 'slow') {
      const fg = best('survival'), tn = { forest: 10, swamp: 10, grass: 10, beach: 10, plains: 15, hills: 15 }[hx.biome] || 20, r = T(fg, 'survival', tn);
      if (r.ok) { const fed = 2 + Math.floor(r.by / 5); P.food += fed; lines.push(`  ${fg.name} forages (survival ${fmt(r, tn)}): food for ${fed}.`); }
    }
    let roof = false;
    if (!back && day <= 3 && !G.wary) {
      const r = T(LEY, 'perception', npc(D(3, 1)));
      if (r.ok) { G.wary = true; lines.push(`  ${LEY.name} notices the same man on a mule, always the same distance behind (perception ${r.total}). They say nothing, but they know.`); }
    }
    if (back) gangDay(lines, hx, k, route);
    if (P.relic && G.lost) { say(lines.join('\n')); return false; }
    if (rng.int(1, 6) <= exploreHex(w, hx).chance) roof = meeting(lines, hx);
    // night
    const set = hx.settlement >= 0 ? S[hx.settlement] : null;
    let rested = pace === 'rest' || roof;
    if (set) {
      const t = trustLevel(w, home.id, set.id), own = set.realm === home.realm, att = own ? attOf(set.province) : null;
      const p = set === home ? 1 : own ? ATT[att] * Math.exp(-hexDistance(home.hex, set.hex) / 12) : 0;
      if (rng.next() < p) { P.food = foodCap; rested = true; lines.push(`  Night: billeted in ${set.name} (${att} of the army): fed and housed free.`); }
      else {
        const worth = own ? Math.max(0.8, 1 - hexDistance(home.hex, set.hex) * 0.01) : set.tier === 'village' ? 0.55 : 0.7;
        let need = Math.max(0, foodCap - P.food), bought = 0, paid = [];
        if (!own && P.trade > 0) { // the trade coin goes almost at face
          const tw = set.tier === 'village' ? 0.9 : 0.97, u = 3 * TRUST[t].mult / tw;
          const c = Math.min(need, Math.floor(P.trade / u)), sp = Math.round(c * u);
          P.trade -= sp; need -= c; bought += c; if (sp) paid.push(`${cp(sp)} in crowns`);
        }
        const unit = 3 * TRUST[t].mult / worth;
        const can = Math.min(need, Math.floor(P.purse / unit)), spent = Math.round(can * unit);
        P.purse -= spent; bought += can; if (spent) paid.push(`${cp(spent)} in silver at ${Math.round(worth * 100)}%`);
        P.food += bought;
        lines.push(`  Night: tents by ${set.name}${own ? ` (${att}; no billet)` : ' (foreign)'}.${bought ? ` Bought ${Math.max(1, Math.floor(bought / 4))} day${Math.floor(bought / 4) > 1 ? 's' : ''}' food for ${paid.join(' and ')}.`.replace("1 day' food", "a day's food") : ''}`);
      }
    } else if (!roof) lines.push('  Night: tents.');
    if (rested) for (const c of party) c.fatigue = Math.max(0, c.fatigue - 1);
    heal(lines);
    lines.push(`  [food ${Math.floor(P.food / 4)} days · water ${(P.water / 4).toFixed(1)} days${P.relic ? ' + the crystal' : ''} · purse ${cp(P.purse)}${P.trade ? ` + ${cp(P.trade)} crowns` : ''} · ${P.donkey ? `donkey ${P.donkey.lameNow ? 'lame' : P.donkey.name}` : 'no donkey'}${` · field kit ${P.packUses} left`}${P.prisoner ? ' · one prisoner' : ''} · ${status()}]`);
    say(lines.join('\n'));
    if (party.every((c) => c.wound >= 4)) { say('The whole party is down. MISSION FAILED.'); return false; }
  }
  return true;
}

let ok = leg(path, false);
if (ok) {
  const L = [`\nARRIVAL, day ${day}: ${target.name}.`];
  L.push(`  ${SOR.name} presents the prisoner request to the magistrate, as the cover requires.`);
  const passed = inspect(L, 'The magistrate', D(4), '');
  if (passed) {
    const d6 = rng.int(1, 6);
    if (d6 <= 2) { P.prisoner = true; L.push('  The magistrate is delighted to help. He has a man in the cells who fits the description well enough, and he hands him over in irons. The party now has a prisoner to feed and guard, who swears he has never heard of their army.'); }
    else L.push('  The magistrate promises to have his sergeants look for the man, and the party is free to wait in town a few days.');
  } else L.push('  The magistrate is not satisfied. They are told to be out of town by morning.');
  L.push(`  At night ${SHI.name} visits the ${temple.name}. The old keeper gives her a wrapped bundle that will not stop dripping, and asks nothing for it.`);
  {
    const r = T(LEY, 'perception', 15, G.wary ? 3 : 0);
    L.push(r.ok ? `  ${LEY.name}, keeping watch from the temple steps, sees a man in the alley watching the handover. He is gone before she can reach him (perception ${fmt(r, 15)}).`
      : `  Nobody sees the man in the alley who watches the handover (${LEY.name}'s perception ${fmt(r, 15)}).`);
    if (r.ok) G.wary = true;
  }
  say(L.join('\n') + '\n');
  P.relic = true;
  ok = leg([...path].reverse(), true);
}
if (ok) say(`\nHOME, day ${day} (plus ${prepDays} day${prepDays > 1 ? 's' : ''} of preparation). The relic reaches ${keep ? keep.name : 'the commander'}${P.prisoner ? ', along with a bewildered prisoner nobody asked for' : ''}. Purse left: ${cp(P.purse)} in silver, ${cp(P.trade)} in crowns. ${status()}.`);
console.log(out.join('\n'));
