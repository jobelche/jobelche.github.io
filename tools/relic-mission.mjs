// The relic mission, played with Mini Six (Bare Knuckle Edition) and our house rules.
// Run with: node tools/relic-mission.mjs <world seed> <dice seed>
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
const best = (s) => party.filter((c) => c.wound < 4).sort((a, b) => M.skill(b, s) - M.penalty(b) * 3 - (M.skill(a, s) - M.penalty(a) * 3))[0];
const T = (c, s, tn) => M.test(rng, c, s, tn);
const fmt = (r, tn) => `${r.total} vs ${tn}`;

const CAP = { food: 44, water: 8 };
const P = { food: CAP.food, water: CAP.water, purse: 0, relic: false, forcedRun: 0, hungerDays: 0 };
P.purse = 4 * 3 * Math.ceil(path.length * 6.5 / 8) * 2 + 150;
const worth = (s) => (s.realm === home.realm ? Math.max(0.8, 1 - hexDistance(home.hex, s.hex) * 0.01) : s.tier === 'village' ? 0.55 : 0.7);
const cp = (n) => (n >= 100 ? `${(n / 100).toFixed(1)} gp` : `${n} cp`);
const status = () => party.map((c) => `${c.name} ${c.wound ? M.WOUNDS[c.wound].toLowerCase() : 'unhurt'}${c.fatigue ? `, ${M.FATIGUE[c.fatigue].toLowerCase()}` : ''}`).join('; ');

say(`MISSION: ${home.name}, capital of the ${realmName(home.realm)}. Orders from ${keep ? keep.name : 'the garrison'}: fetch what the ${temple.name} in ${target.name} (${placeKind(target)}, ${realmName(target.realm)}) has promised, and draw no attention.`);
say(`Route: ${path.length - 1} hexes (${hexDistance(home.hex, target.hex)} as the crow flies). Issued ${cp(P.purse)} in home silver, 11 days' food, a day and a half of water, two tents, one donkey.\n`);
say('THE PARTY (Mini Six: Bare Knuckle Edition)');
for (const c of party) say(`  ${M.sheet(c)}`);
say('');

// ---------- meeting people (house rule) ----------
const TONES = ['Hostile', 'Wary', 'Neutral', 'Friendly', 'Very friendly'];
const WHO = {
  Hostile: ['outlaws holding the road', 'deserters who want your boots and your donkey', 'a wolf pack following the scent of the donkey', 'raiders driving stolen cattle'],
  Wary: ['charcoal burners with axes close to hand', 'toll-takers at a ford', 'a lord\'s riders who think you are poachers', 'shepherds who won\'t say which way the road runs'],
  Neutral: ['merchants going the other way', 'a carter with a broken wheel', 'a herd of deer', 'woodcutters at work'],
  Friendly: ['farmers who trade bread for news', 'pilgrims sharing their fire', 'village militia', 'a pedlar with odds and ends'],
  'Very friendly': ['a family offering a roof for the night', 'a patrol going your way', 'a shepherd who warns of trouble ahead'],
};
function disposition(hx) {
  const ex = exploreHex(w, hx);
  let d = 2 + Math.round(ex.mod / 1.5);
  const foreign = hx.realm !== home.realm;
  if (foreign) d -= 1;
  else if (hx.province >= 0) d += { proud: 1, tolerant: 0, resentful: -1, occupied: -2 }[attOf(hx.province)];
  return { d: Math.max(0, Math.min(4, d)), foreign, ex };
}
const BANDIT = (k) => M.makeCharacter(`outlaw ${k}`, { might: D(2, 1), agility: D(2, 1), wit: D(2), charm: D(2) }, { melee: D(1) }, { weapon: k % 2 ? M.WEAPONS.club : M.WEAPONS.spear, armor: M.ARMOR.leather });
const WOLF = (k) => M.makeCharacter(`wolf ${k}`, { might: D(2), agility: D(3), wit: D(1), charm: D(1) }, { melee: D(1) }, { weapon: { name: 'bite', might: true, bonus: D(1), dmgText: 'Might+1D' }, armor: 0 });
const SCOUT = (k) => M.makeCharacter(`rider ${k}`, { might: D(2, 2), agility: D(3), wit: D(2, 2), charm: D(2) }, { melee: D(1), survival: D(1, 1), ride: D(1) }, { weapon: M.WEAPONS.sword, armor: M.ARMOR.leather });
const ZEALOT = (k) => M.makeCharacter(`zealot ${k}`, { might: D(2, 1), agility: D(2, 1), wit: D(2), charm: D(2) }, { melee: D(1) }, { weapon: k % 3 ? M.WEAPONS.club : M.WEAPONS.spear, armor: 0 });

function fight(lines, foes, cover = 0, label = 'They') {
  const r = M.skirmish(rng, party, foes, { coverA: cover, bName: label, rounds: 10 });
  lines.push(`    Fight (${r.rounds} round${r.rounds > 1 ? 's' : ''}${cover ? `, +${cover} cover` : ''}): ${r.log.slice(-6).join('. ')}.`);
  for (const c of party) if (c.wound === 1) c.wound = 0; // stuns pass by evening
  return r.winner;
}

function meeting(lines, hx) {
  const { d, foreign, ex } = disposition(hx);
  let tone = TONES[d];
  const who = rng.pick(WHO[tone]);
  let text = `  Meet ${who} (${tone.toLowerCase()}${foreign ? ', you are foreigners here' : ''}).`;
  let step = 0;
  if (d <= 1) {
    const talker = /riders|patrol|militia/.test(who) && !foreign ? best('command') : best('persuasion');
    const sk = /riders|patrol|militia/.test(who) && !foreign ? 'command' : 'persuasion';
    if (!/wolf/.test(who)) {
      const r = T(talker, sk, 15);
      step = r.total >= 20 ? 2 : r.ok ? 1 : 0;
      text += ` ${talker.name} talks (${sk}, ${fmt(r, 15)}): ${step ? `it eases to ${TONES[d + step].toLowerCase()}.` : 'it does not help.'}`;
      tone = TONES[d + step];
    }
  }
  lines.push(text);
  if (tone === 'Hostile') {
    if (/wolf/.test(who)) { const n = rng.int(2, 4); lines.push(`    ${n} wolves.`); fight(lines, Array.from({ length: n }, (_, k) => WOLF(k + 1)), 0, 'The wolves'); }
    else if (/toll|riders/.test(who)) { P.purse -= 40; lines.push('    They pay 40 cp to be let go.'); }
    else { const n = rng.int(3, 5); lines.push(`    ${n} of them.`); const win = fight(lines, Array.from({ length: n }, (_, k) => BANDIT(k + 1)), 0, 'The outlaws'); if (win !== 'A') { P.purse = Math.floor(P.purse / 2); P.food = Math.max(0, P.food - 12); lines.push('    They lose half the purse and some food.'); } }
  } else if (tone === 'Wary' && /toll/.test(who)) { P.purse -= 40; lines.push('    Paid 40 cp.'); }
  else if (tone === 'Friendly' && /bread|pilgrims/.test(who)) { P.food += 4; lines.push('    A day\'s food gained.'); }
  else if (tone === 'Very friendly' && /roof/.test(who)) { for (const c of party) c.fatigue = Math.max(0, c.fatigue - 1); lines.push('    A night under a roof.'); return true; }
  return false;
}

// ---------- healing each night (Mini Six natural healing, plus the medic once a day) ----------
const HEAL_TN = [0, 0, 6, 6, 8, 9], MED_TN = [0, 5, 15, 15, 20, 25];
function heal(lines) {
  const medic = party[3];
  for (const c of party) {
    if (c.wound === 5) {
      const r = medic.wound < 4 && c !== medic ? T(medic, 'medicine', 25) : { ok: false, total: 0 };
      if (r.ok) { c.wound = 4; lines.push(`  ${medic.name} saves ${c.name}'s life (medicine ${fmt(r, 25)}).`); }
      else { c.wound = 6; lines.push(`  ${c.name} dies of their wounds.`); }
      continue;
    }
    if (!c.wound || c.wound >= 6) continue;
    c.woundDays = (c.woundDays || 0) + 1;
    if (medic.wound < 4 && c !== medic) { const r = T(medic, 'medicine', MED_TN[c.wound]); if (r.ok) { c.wound--; c.woundDays = 0; lines.push(`  ${medic.name} tends ${c.name} (medicine ${fmt(r, MED_TN[c.wound + 1])}): now ${M.WOUNDS[c.wound].toLowerCase()}.`); continue; } }
    const need = { 2: 1, 3: 2, 4: 7, 5: 14 }[c.wound] || 1;
    if (c.woundDays >= need) { const r = M.roll(rng, c.attrs.might); if (r.total >= HEAL_TN[c.wound]) { c.wound--; c.woundDays = 0; } }
  }
}

// ---------- the march ----------
let day = 0;
const WEATHER = [['Clear', 0], ['Overcast', 0], ['Light rain', 1], ['Heavy rain', 2], ['Fog', 0], ['Strong wind', 0], ['Hot and still', -1], ['Cold snap', 0]];
function leg(route, back) {
  let k = 0, hours = 0;
  let gapS = back ? 8 : Infinity, gapM = back ? 24 : Infinity;
  let fortified = 0;
  while (k < route.length - 1) {
    day++;
    const lines = [];
    const [wx, wet] = rng.pick(WEATHER);
    // choose pace
    const tired = Math.max(...party.map((c) => c.fatigue));
    let pace = 'normal';
    if (back && gapS < 8 && tired < 2) pace = 'forced';
    if (!back && tired >= 2) pace = 'rest';
    if (back && tired >= 2 && gapS > 10 && gapM > 16) pace = 'rest';
    if (pace === 'normal' && P.food < 12 && P.purse < 40 && (!back || gapM > 20)) pace = 'slow'; // broke: live off the land
    // fortify when scouts are close and the men are spent, on good ground
    const here = H[route[k]];
    const strong = here.settlement >= 0 || /tower|Waystation|farmstead|Hunting/.test((exploreHex(w, here).feature || [''])[0]) || here.ruin != null;
    const goodGround = strong || ['hills', 'forest', 'mountain'].includes(here.biome);
    if (back && ((gapS <= 6 && goodGround) || gapM <= 8) && !fortified) pace = 'fortify';
    if (back && fortified && gapM <= 10) pace = 'fortify'; // hold the position
    let budget = { normal: 8, forced: 12, slow: 4, rest: 0, fortify: 4 }[pace];
    if (pace === 'forced') {
      P.forcedRun++;
      for (const c of party) { const r = T(c, 'stamina', 10 + 5 * (P.forcedRun - 1)); if (!r.ok) c.fatigue = Math.min(3, c.fatigue + 1); }
    } else P.forcedRun = 0;
    if (pace === 'fortify') {
      const sg = best('tactics'), r = T(sg, 'tactics', 15);
      fortified = r.ok ? (strong ? 10 : 5) : 0;
      lines.push(`  ${sg.name} picks a place to stand (tactics ${fmt(r, 15)}): ${fortified ? `+${fortified} cover` : 'no real advantage'}.`);
    }
    const hexesToday = [];
    while (budget > 0 && k < route.length - 1) {
      const hx = H[route[k + 1]], ex = exploreHex(w, hx);
      let cost = ex.travelHours;
      if (hx.know < 0.4) { const nv = best('navigation'), tn = hx.know < 0.15 ? 15 : 10, r = T(nv, 'navigation', tn); if (!r.ok) { cost += 4; lines.push(`  Lost the way for half a day (${nv.name}, navigation ${fmt(r, tn)}).`); } }
      if (hours + budget < cost) { hours += budget; budget = 0; break; }
      budget -= cost - hours; hours = 0; k++;
      hexesToday.push(hx);
      if (hx.realm !== H[route[k - 1]].realm) lines.push(`  Cross into ${realmName(hx.realm)}.${hx.road ? ' Papers checked at the post.' : ' No post here.'}`);
      if (hx.river || hx.lakeHex || hx.settlement >= 0 || (hx.m > 0.45 && hx.biome !== 'desert')) P.water = CAP.water;
    }
    const hx = H[route[k]];
    const terr = hexesToday.length ? [...new Set(hexesToday.map((h) => BIOMES[h.biome].name.toLowerCase()))].join(', ') : BIOMES[hx.biome].name.toLowerCase();
    lines.unshift(`Day ${day}${back ? ' (return)' : ''}: ${pace === 'rest' ? 'rest day' : pace === 'fortify' ? 'dig in' : `${pace} pace, ${hexesToday.length} hex${hexesToday.length === 1 ? '' : 'es'}`} in ${terr}${hexesToday.some((h) => !h.road) ? '' : hexesToday.length ? ' on the road' : ''}. ${wx}.`);
    // water and food
    if (wet > 0) P.water = CAP.water;
    if (P.relic) P.water = Math.min(CAP.water + 3, P.water + 3); // a few gallons of brackish water a day
    const thirst = 4 + (hx.biome === 'desert' || wet < 0 ? 2 : 0);
    if (P.water >= thirst) P.water -= thirst; else { P.water = 0; for (const c of party) c.fatigue = Math.min(3, c.fatigue + 1); lines.push('  Not enough water: everyone tires.'); }
    if (P.food >= 4) { P.food -= 4; P.hungerDays = 0; } else { P.food = 0; P.hungerDays++; if (P.hungerDays % 2 === 0) for (const c of party) c.fatigue = Math.min(3, c.fatigue + 1); lines.push('  Short of food.'); }
    for (let f = 0; f < (pace === 'slow' ? 2 : 1); f++) if (P.food < 8 || pace === 'slow') {
      const fg = best('survival'), tn = { forest: 10, swamp: 10, grass: 10, beach: 10, plains: 15, hills: 15 }[hx.biome] || 20, r = T(fg, 'survival', tn);
      if (r.ok) { const fed = 2 + Math.floor(r.by / 5); P.food += fed; lines.push(`  ${fg.name} forages (survival ${fmt(r, tn)}): food for ${fed}.`); }
    }
    // a meeting? (d6: 1-2 near people and roads, 1 elsewhere)
    let roof = false;
    const ex = exploreHex(w, hx);
    if (rng.int(1, 6) <= ex.chance) roof = meeting(lines, hx);
    // pursuit
    if (back) {
      const myHours = { normal: 8, forced: 12, slow: 4, rest: 0, fortify: 4 }[pace];
      const ride = hx.road ? 12 : 10;
      const tracker = SCOUT(0), hideTN = pace === 'slow' ? M.roll(rng, M.skill(best('survival'), 'survival')).total : 10;
      const tr = M.roll(rng, M.skill(tracker, 'survival'));
      if (tr.total >= hideTN) { gapS -= ride - myHours; gapM -= 9 - myHours; }
      else { gapS += 4; gapM += 4; lines.push(`  The scouts lose the trail for half a day (tracking ${fmt(tr, hideTN)}).`); }
      if (gapS <= 0) {
        const n = rng.int(2, 3);
        lines.push(`  ${n} mounted scouts from the rival temple catch up${fortified ? ' and find them dug in' : ''}.`);
        const win = fight(lines, Array.from({ length: n }, (_, k2) => SCOUT(k2 + 1)), fortified, 'The scouts');
        if (win === 'A' || win === 'none') { gapS = Infinity; lines.push('    The scouts fall back to shadow them and wait for the main band.'); }
        else { lines.push('    The scouts take the bundle. MISSION FAILED.'); say(lines.join('\n')); return false; }
      } else lines.push(`  Behind them: ${gapS === Infinity ? 'scouts shadowing at a distance' : `scouts about ${Math.round(gapS)} hours back`}${gapM === Infinity ? '' : `, the main band about ${Math.round(gapM)}`}.`);
      if (gapM <= 0) {
        const n = rng.int(8, 12);
        lines.push(`  The main band of ${n} zealots arrives.${fortified ? ' The party is dug in.' : ''}`);
        const sg = party[0], r = T(sg, 'command', fortified >= 10 ? 15 : fortified ? 20 : 25);
        if (r.ok) { lines.push(`    ${sg.name} parleys from behind cover (command ${fmt(r, fortified >= 10 ? 15 : fortified ? 20 : 25)}): they won't pay the price of an assault, and turn back.`); gapS = gapM = Infinity; }
        else { const win = fight(lines, Array.from({ length: n }, (_, k2) => ZEALOT(k2 + 1)), fortified, 'The band'); if (win !== 'A') { lines.push('    The relic is lost. MISSION FAILED.'); say(lines.join('\n')); return false; } gapS = gapM = Infinity; }
      }
      if (pace !== 'fortify' && pace !== 'rest') fortified = 0;
    }
    // night
    const set = hx.settlement >= 0 ? S[hx.settlement] : null;
    let rested = pace === 'rest' || roof;
    if (set) {
      const t = trustLevel(w, home.id, set.id), own = set.realm === home.realm, att = own ? attOf(set.province) : null;
      const p = set === home ? 1 : own ? ATT[att] * Math.exp(-hexDistance(home.hex, set.hex) / 12) : 0;
      if (!back && rng.next() < p) { P.food = CAP.food; rested = true; lines.push(`  Night: billeted in ${set.name} (${att} of the army): fed and housed free.`); }
      else {
        const need = Math.max(0, CAP.food - P.food), unit = 3 * TRUST[t].mult / worth(set);
        const can = Math.min(need, Math.floor(P.purse / unit)), spent = Math.round(can * unit);
        P.food += can; P.purse -= spent;
        lines.push(`  Night: tents by ${set.name}${own ? ` (${att}; no billet)` : ` (foreign; silver at ${Math.round(worth(set) * 100)}%)`}.${can ? ` Bought ${Math.floor(can / 4)} days' food for ${cp(spent)}.` : ''}`);
      }
    } else if (!roof) lines.push('  Night: tents.');
    if (rested) for (const c of party) c.fatigue = Math.max(0, c.fatigue - 1);
    heal(lines);
    lines.push(`  [food ${Math.floor(P.food / 4)} days · water ${(P.water / 4).toFixed(1)} days${P.relic ? ' + the crystal' : ''} · purse ${cp(P.purse)} · ${status()}]`);
    say(lines.join('\n'));
    if (party.every((c) => c.wound >= 4)) { say('The whole party is down. MISSION FAILED.'); return false; }
  }
  return true;
}
let ok = leg(path, false);
if (ok) {
  say(`\nARRIVAL, day ${day}: ${target.name}, the ${temple.name}. The monks hand over a wrapped bundle that will not stop dripping. A rival temple sees the soldiers leave with something wet and heavy.\n`);
  P.relic = true;
  ok = leg([...path].reverse(), true);
}
if (ok) say(`\nHOME, day ${day}. The relic reaches ${keep ? keep.name : 'the commander'}. Purse left: ${cp(P.purse)}. ${status()}.`);
console.log(out.join('\n'));
