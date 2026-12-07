// Mini Six: Bare Knuckle Edition, as used by this site, plus our house rules.
// Rules based on Mini Six: Bare Knuckle Edition by Ray Nolan (AntiPaladin Games), CC BY 4.0.
// See DESIGN.md section 11 for the house rules (devotion, fatigue, travel, meetings, pursuit).
//
// Dice codes are kept as pips: 3 pips make 1D, so 3D+2 is 11.

export const ATTRS = ['might', 'agility', 'wit', 'charm'];
// Our skill list (Mini Six lets each table choose its own). Each skill belongs to an attribute.
export const SKILLS = {
  athletics: 'might', brawling: 'might', stamina: 'might',
  dodge: 'agility', melee: 'agility', missile: 'agility', ride: 'agility', stealth: 'agility',
  navigation: 'wit', survival: 'wit', tactics: 'wit', medicine: 'wit', animals: 'wit', perception: 'wit',
  persuasion: 'charm', command: 'charm', streetwise: 'charm', faith: 'charm',
};
export const DIFFICULTY = { 'Very simple': 5, Simple: 10, Moderate: 15, Hard: 20, 'Very hard': 25, Legendary: 30 };

export const code = (pips) => `${Math.floor(pips / 3)}D${pips % 3 ? `+${pips % 3}` : ''}`;
export const D = (n, plus = 0) => n * 3 + plus;

// Roll a dice code. One die explodes: on a 6 it is added and rolled again.
export function roll(rng, pips, penaltyDice = 0) {
  const dice = Math.max(0, Math.floor(pips / 3) - penaltyDice), plus = pips % 3;
  if (dice === 0) return { total: plus, dice: [] };
  const faces = [];
  for (let k = 0; k < dice - 1; k++) faces.push(rng.int(1, 6));
  let x = 0, f;
  do { f = rng.int(1, 6); x += f; } while (f === 6);
  faces.push(x);
  return { total: faces.reduce((a, b) => a + b, 0) + plus, dice: faces };
}

// A character's value for a skill: the attribute, plus any skill dice.
export const skill = (c, s) => c.attrs[SKILLS[s]] + (c.skills[s] || 0);
// Static defences and soak: dice x 3 plus plusses, which is the pip count itself.
export const defence = (c) => ({
  dodge: skill(c, 'dodge'),
  parry: skill(c, 'melee'),
  soak: c.attrs.might + (c.armor || 0),
});

// Wounds (Mini Six) and fatigue (house rule) share the same idea: levels with penalties.
export const WOUNDS = ['Unharmed', 'Stunned', 'Wounded', 'Severely wounded', 'Incapacitated', 'Mortally wounded', 'Dead'];
export const WOUND_PENALTY = [0, 1, 1, 2, 3, 99, 99];
export const FATIGUE = ['Fresh', 'Tired', 'Exhausted', 'Collapsed'];
export const FATIGUE_PENALTY = [0, 1, 2, 99];
export const penalty = (c) => WOUND_PENALTY[c.wound || 0] + FATIGUE_PENALTY[c.fatigue || 0];

// Damage past soak sets a wound level; a hit no worse than the current wound still moves
// the character one level on.
export function applyDamage(c, dmg) {
  const over = dmg - defence(c).soak;
  if (over <= 0) return 0;
  let lvl = over < 5 ? 1 : over < 10 ? 2 : over < 15 ? 4 : over < 20 ? 5 : 6;
  if (lvl === 2 && c.wound >= 2) lvl = 3;
  if (lvl <= c.wound) lvl = Math.min(6, c.wound + 1);
  c.wound = lvl;
  return lvl;
}

// A test against a difficulty, with the character's penalties.
export function test(rng, c, s, tn) {
  const r = roll(rng, skill(c, s), penalty(c));
  return { ...r, ok: r.total >= tn, by: r.total - tn };
}

// ---------- characters ----------
// Build a character from points: 11D across attributes, 7D for skills (max 2D in any one).
export function makeCharacter(name, attrs, skills, extra = {}) {
  const c = { name, attrs: {}, skills: {}, wound: 0, fatigue: 0, perks: [], gear: [], ...extra };
  for (const a of ATTRS) c.attrs[a] = attrs[a];
  for (const [s, v] of Object.entries(skills)) c.skills[s] = v;
  return c;
}
export function sheet(c) {
  const d = defence(c);
  const attrs = ATTRS.map((a) => `${a[0].toUpperCase() + a.slice(1)} ${code(c.attrs[a])}`).join(', ');
  const sk = Object.entries(c.skills).map(([s, v]) => `${s} ${code(skill(c, s))}`).join(', ');
  return `${c.name}${c.role ? ` (${c.role})` : ''}: ${attrs}. Skills: ${sk}. Dodge ${d.dodge}, Parry ${d.parry}, Soak ${d.soak}. ${c.weapon ? `${c.weapon.name} ${c.weapon.dmgText}.` : ''}${c.perks.length ? ` Perks: ${c.perks.join(', ')}.` : ''}`;
}

// Weapon damage is a dice code, often Might plus a bonus.
export const WEAPONS = {
  sword: { name: 'Sword', might: true, bonus: D(2, 2), dmgText: 'Might+2D+2' },
  spear: { name: 'Spear', might: true, bonus: D(2, 1), dmgText: 'Might+2D+1' },
  axe: { name: 'Axe', might: true, bonus: D(2, 2), dmgText: 'Might+2D+2' },
  club: { name: 'Club', might: true, bonus: D(1, 2), dmgText: 'Might+1D+2' },
  dagger: { name: 'Dagger', might: true, bonus: D(1), dmgText: 'Might+1D' },
  bow: { name: 'Bow', might: false, bonus: D(3, 2), dmgText: '3D+2', missile: true },
};
export const ARMOR = { none: 0, leather: 2, gambeson: 3, chain: 6, plate: 9, shield: 4 };
export const damageOf = (c) => (c.weapon.might ? c.attrs.might : 0) + c.weapon.bonus;

// ---------- a skirmish ----------
// Each round everyone able attacks one enemy. Melee rolls against the target's best of
// dodge or parry, missiles against dodge. Cover adds to defences.
// Morale (house rule): a side gives up once the share of it that is down reaches its
// break point: rabble 0.3, ordinary fighters 0.5, professionals 0.6. A surprised side
// loses the first round.
export function skirmish(rng, A, B, opts = {}) {
  const log = [];
  const coverA = opts.coverA || 0, coverB = opts.coverB || 0;
  const breakA = opts.breakA ?? 0.5, breakB = opts.breakB ?? 0.5;
  const up = (c) => c.wound < 4 && c.fatigue < 3;
  const down = (side) => side.filter((c) => !up(c)).length / side.length;
  for (let round = 1; round <= (opts.rounds || 8); round++) {
    const sides = [[A, B, coverB], [B, A, coverA]].filter(([att]) => !(round === 1 && ((opts.surpriseA && att === B) || (opts.surpriseB && att === A))));
    for (const [att, def, cov] of sides) {
      for (const c of att) {
        if (!up(c)) continue;
        const targets = def.filter(up);
        if (!targets.length) break;
        const t = targets[rng.int(0, targets.length - 1)];
        const dd = defence(t);
        const tn = (c.weapon.missile ? dd.dodge : Math.max(dd.dodge, dd.parry)) + cov;
        const r = roll(rng, skill(c, c.weapon.missile ? 'missile' : 'melee'), penalty(c));
        if (r.total >= tn) {
          const lvl = applyDamage(t, roll(rng, damageOf(c)).total);
          if (lvl) log.push(`${c.name} hits ${t.name}: ${WOUNDS[t.wound].toLowerCase()}`);
        }
      }
    }
    if (down(B) >= breakB) { log.push(`${opts.bName || 'They'} break and run`); return { winner: 'A', rounds: round, log }; }
    if (down(A) >= breakA) { log.push(`${opts.aName || 'The party'} can fight no more`); return { winner: 'B', rounds: round, log }; }
  }
  return { winner: 'none', rounds: opts.rounds || 8, log };
}
