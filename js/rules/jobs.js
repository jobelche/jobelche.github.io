// Backgrounds, patrons, work, and how far a company's name carries.
//
// A character's background ties them to a real person in the company's home town.
// That person is their patron: the only one who will hand them work, and the source
// of a small advantage on the road.
import { makeRng } from '../gen/rng.js';
import { hexDistance } from '../gen/hexgrid.js';
import { personName } from '../gen/names.js';
import { PRODUCE } from '../gen/land.js';

// ---------- trust ----------
export const TRUST = [
  { label: 'Home', note: 'Everyone knows you. Doors open, credit is offered.', mult: 0.95, arms: true, rooms: true },
  { label: 'Known', note: 'You are known here through your home town. Fair prices.', mult: 1, arms: true, rooms: true },
  { label: 'Heard of', note: 'Folk know your town or your patron, not your faces. Polite, a little careful.', mult: 1.1, arms: true, rooms: true },
  { label: 'Strangers', note: 'Nobody knows you. Prices rise, questions are asked, the watch keeps an eye on you.', mult: 1.25, arms: true, rooms: true },
  { label: 'Foreigners', note: 'You are from another realm. Weapons and armor will not be sold to you, and rooms cost double if you get one at all.', mult: 1.5, arms: false, rooms: false },
];

const marketTown = (world, s) => {
  while (s.parent >= 0 && (s.tier === 'village' || s.tier === 'fort')) s = world.settlements[s.parent];
  return s;
};

export function trustLevel(world, homeId, targetId) {
  if (homeId < 0 || homeId == null) return null;
  const h = world.settlements[homeId], t = world.settlements[targetId];
  if (h === t) return 0;
  const ht = marketTown(world, h), tt = marketTown(world, t);
  if (ht === tt) return 1;
  if (h.realm !== t.realm || t.realm < 0) return 4;
  return hexDistance(ht.hex, tt.hex) <= 10 ? 2 : 3;
}

// Perks from the company's backgrounds can soften how a place treats them.
export function effectiveTrust(world, homeId, city, perks) {
  const base = trustLevel(world, homeId, city.settlement.id);
  if (base == null) return null;
  let t = base;
  const why = [];
  const sameRealm = world.settlements[homeId].realm === city.settlement.realm;
  if (perks.has('watch') && sameRealm && t > 2) { t = 2; why.push("the sheriff's name carries here"); }
  if (perks.has('guild') && t > 2 && city.buildings.some((b) => b.type === 'guildhall')) { t = 2; why.push('the guildhall here vouches for you'); }
  if (perks.has('seal') && t === 4) { t = 3; why.push("your lord's seal is respected, if not liked"); }
  if (perks.has('faith') && t > 2 && city.buildings.some((b) => b.type === 'temple')) why.push('the temple will shelter you for free');
  return { level: t, base, why, ...TRUST[t] };
}

export function travelDays(world, a, b) {
  const d = hexDistance(world.settlements[a].hex, world.settlements[b].hex);
  return Math.max(1, Math.ceil((d * 12) / 18)); // 12-mile hexes, about 18 miles a day on foot
}

// ---------- backgrounds ----------
// kind → what the background is, the perk it gives, and who in town can be the patron.
export const KINDS = {
  sheriff: { perk: 'watch', perkText: "The watch vouches for you: towns in your own realm treat you as 'heard of' rather than strangers.",
    titles: ['Child of {p}, the {role}', 'Deputy sworn to {p}', 'Former prisoner who owes {p} a debt'] },
  lord: { perk: 'seal', perkText: "You carry your lord's seal: across the border you are strangers, not foreigners, and can buy arms.",
    titles: ['Retainer of {p}', 'Younger child of the house of {p}', 'Groom to {p}\'s household'] },
  merchant: { perk: 'credit', perkText: '{p} gives you credit and 15% off at {b}.',
    titles: ['Trusted friend of {p}, of {b}', 'Apprentice to {p} at {b}', 'Carter for {p} of {b}'] },
  guild: { perk: 'guild', perkText: 'Guildhalls in other towns receive you as one of their own.',
    titles: ['Representative of the {b}', 'Journeyman of the {b}'] },
  faith: { perk: 'faith', perkText: 'Temples and shrines give you shelter and a meal without charge.',
    titles: ['Lay servant of the {b}', 'Foundling raised at the {b}'] },
  innkeeper: { perk: 'ears', perkText: 'You hear the real talk in any tavern: one extra piece of gossip wherever you drink.',
    titles: ['Raised at {b}', 'Pot-boy turned bouncer at {b}'] },
  smith: { perk: 'arms', perkText: '{p} mends your gear for nothing and sells you arms at cost.',
    titles: ['Apprentice to {p} the smith', 'Striker at {p}\'s forge'] },
  village: { perk: 'village', perkText: 'Every village that feeds your town knows your family and will put you up.',
    titles: ['Kin of the headman of {v}', 'Shepherd from {v}', 'Miller\'s child from {v}'] },
};

export function backgroundsFor(world, city) {
  const s = city.settlement;
  const out = [];
  const add = (kind, b, vars) => {
    const K = KINDS[kind];
    K.titles.forEach((t, k) => {
      const fill = (x) => x.replace('{p}', vars.p || '').replace('{b}', vars.b || '').replace('{role}', vars.role || '').replace('{v}', vars.v || '');
      out.push({ id: `${kind}:${b ? b.id : vars.vid}:${k}`, kind, bid: b ? b.id : null, vid: vars.vid ?? null, patron: vars.p || vars.b || vars.v, place: vars.b || vars.v, title: fill(t), perk: K.perk, perkText: fill(K.perkText) });
    });
  };
  const B = city.buildings;
  const sheriff = B.find((b) => b.chief);
  if (sheriff) add('sheriff', sheriff, { p: sheriff.owner, b: sheriff.name, role: s.tier === 'fort' ? 'commander' : s.tier === 'town' ? 'reeve' : 'sheriff' });
  const lord = B.find((b) => b.type === 'keep') || B.filter((b) => b.type === 'manor').sort((a, b) => b.w * b.h - a.w * a.h)[0];
  if (lord) add('lord', lord, { p: lord.owner, b: lord.name });
  B.filter((b) => b.type === 'shop').slice(0, 8).forEach((b) => add('merchant', b, { p: b.owner, b: b.name }));
  B.filter((b) => b.type === 'guildhall').forEach((b) => add('guild', b, { p: b.owner, b: b.name }));
  B.filter((b) => b.type === 'temple' || b.type === 'shrine').slice(0, 2).forEach((b) => add('faith', b, { p: b.owner, b: b.name }));
  B.filter((b) => b.type === 'inn' || b.type === 'tavern').slice(0, 3).forEach((b) => add('innkeeper', b, { p: b.owner, b: b.name }));
  B.filter((b) => b.type === 'smithy').slice(0, 2).forEach((b) => add('smith', b, { p: b.owner, b: b.name }));
  for (const v of s.villages) {
    const vs = world.settlements[v];
    const before = out.length;
    add('village', null, { v: vs.name, vid: v, p: vs.name });
    const alt = { homesteads: [`Homesteader's child from the ${vs.name} country`, `Hired hand on a homestead near ${vs.name}`, `Smith's child from ${vs.name} crossroads`],
      estates: [`Tenant on the ${vs.name} estate`, `Steward's child from ${vs.name}`, `Labourer on the ${vs.name} estate`],
      hamlets: [`From the hill hamlets around ${vs.name}`, `Charcoal burner's child from near ${vs.name}`, `Shepherd from the ${vs.name} hamlets`] }[vs.pattern];
    if (alt) alt.forEach((t, k) => { if (out[before + k]) out[before + k].title = t; });
  }
  return out;
}

// ---------- work ----------
const LETTER = ['a sealed letter', 'a writ', 'a tax summons', 'a marriage contract', 'a deed of land', 'a sealed packet'];
const CRIMES = ['theft of a horse', 'unpaid debts', 'a killing in a brawl', "poaching the lord's deer", 'breaking jail'];
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);

export function jobsFor(world, s, bg) {
  const rng = makeRng(`${s.seed}:jobs:${bg.kind}:${bg.bid ?? bg.vid}`);
  const all = world.settlements;
  const own = s.villages.map((v) => all[v]);
  const realm = all.filter((o) => o !== s && o.realm === s.realm && o.realm >= 0);
  const towns = realm.filter((o) => o.tier !== 'village');
  const outskirts = realm.filter((o) => hexDistance(o.hex, s.hex) >= 8).sort((a, b) => hexDistance(b.hex, s.hex) - hexDistance(a.hex, s.hex));
  const foreign = all.filter((o) => o.realm !== s.realm && o.tier !== 'village').sort((a, b) => hexDistance(a.hex, s.hex) - hexDistance(b.hex, s.hex));
  const missing = (cat) => all.filter((o) => o.tier !== 'village' && o !== s && o.supply.includes(cat)).sort((a, b) => hexDistance(a.hex, s.hex) - hexDistance(b.hex, s.hex))[0];
  const p = bg.patron;
  const jobs = [];
  const add = (target, title, detail, extraDays = 0, rate = [4, 8]) => {
    if (!target) return;
    const days = travelDays(world, s.id, target.id) * 2 + extraDays;
    jobs.push({ target: target.id, title, detail, days, pay: days * rng.int(rate[0], rate[1]) * 10, from: p });
  };
  const far = () => (outskirts.length ? rng.pick(outskirts.slice(0, Math.max(3, Math.ceil(outskirts.length / 2)))) : rng.pick(towns));

  switch (bg.kind) {
    case 'sheriff': {
      const t = far();
      if (t) add(t, `Carry ${rng.pick(LETTER)} to ${t.name}`, `${p} needs it put into the hands of the ${t.tier === 'village' ? 'headman' : t.tier === 'fort' ? 'commander' : 'magistrate'} of ${t.name}, on the edge of the realm, and an answer brought back. Nobody there knows you.`);
      const v = rng.pick(own);
      if (v) add(v, `Find out why ${v.name} has gone quiet`, 'No cart and no word for three weeks. Probably sickness or a washed-out ford. Go and look, and report back.', 1);
      const w = rng.pick(towns);
      if (w) add(w, `Bring back ${personName(rng)}`, `Wanted for ${rng.pick(CRIMES)}. Last seen heading for ${w.name}. The authorities there may not care to help.`, 2);
      break;
    }
    case 'lord': {
      const t = far();
      if (t) add(t, `Ride the bounds to ${t.name}`, `${p} wants to know the state of the roads, the bridges and the border folk's loyalty as far as ${t.name}.`, 2, [6, 10]);
      if (foreign[0]) add(foreign[0], `Carry ${p}'s greeting across the border to ${foreign[0].name}`, 'A rare errand to another realm. You will be foreigners there, and your seal is your only protection.', 1, [8, 12]);
      break;
    }
    case 'merchant': {
      const v = rng.pick(own.concat(towns.slice(0, 3)));
      if (v) add(v, `Collect a debt in ${v.name}`, `${personName(rng)} owes ${p} for goods taken on credit last winter and has stopped answering letters.`, 1, [3, 6]);
      const cat = rng.pick(['mining', 'forestry', 'fishing', 'farming'].filter((c) => !s.supply.includes(c))) ;
      const src = cat && missing(cat);
      if (src) add(src, `Bring back ${{ mining: 'iron and tin', forestry: 'timber and pitch', fishing: 'salt and dried fish', farming: 'grain and wool' }[cat]} from ${src.name}`, `${s.name} cannot make these. Buy a mule-load at ${src.name} and get it home without losing it to the road.`, 2, [5, 9]);
      break;
    }
    case 'guild': {
      const t = rng.pick(towns.filter((o) => o.tier !== 'town')) || rng.pick(towns);
      if (t) add(t, `Carry the guild's sealed letter to ${t.name}`, `For the guild's hall in ${t.name}. What is inside is not your business. Wait for a reply.`, 1, [6, 9]);
      const v = rng.pick(own);
      if (v) add(v, `Find who is undercutting the guild in ${v.name}`, 'Someone is selling below guild price at the market. Learn who, and who is supplying them.', 1, [4, 6]);
      break;
    }
    case 'faith': {
      const t = rng.pick(towns.filter((o) => o.tier === 'capital')) || far();
      if (t) add(t, `Carry the tithe to ${t.name}`, 'A locked box of coin for the great temple. Everyone on the road will guess what it is.', 1, [3, 6]);
      const v = rng.pick(own);
      if (v) add(v, `See a sick pilgrim home to ${v.name}`, 'She cannot walk far and cannot pay. The priest asks it as a kindness.', 1, [1, 3]);
      break;
    }
    case 'innkeeper': {
      const src = own.find((v) => v.produce.some((x) => PRODUCE[x] && PRODUCE[x].brews)) || rng.pick(own);
      if (src) add(src, `Fetch casks from ${src.name}`, `${p} has an arrangement with a brewer there. Bring back what is owed, unbroken.`, 1, [2, 4]);
      const t = rng.pick(towns);
      if (t) add(t, `Carry a letter to an innkeeper in ${t.name}`, `An old friend of ${p}. The letter is personal; the reply may be worth more to you than the pay.`, 0, [3, 5]);
      break;
    }
    case 'smith': {
      const src = missing('mining');
      if (src && !s.supply.includes('mining')) add(src, `Bring back iron from ${src.name}`, `${p} is down to scrap. Buy bar iron at ${src.name} and haul it home.`, 2, [5, 8]);
      const v = rng.pick(own);
      if (v) add(v, `Deliver ploughshares to ${v.name}`, 'Ordered before the thaw. They are heavy and they are late.', 1, [2, 4]);
      break;
    }
    case 'village': {
      const v = all[bg.vid];
      add(v, `Wolves on the high pasture at ${v.name}`, 'Three sheep lost this month. The headman will pay for the pelts.', 2, [2, 4]);
      const t = far();
      if (t && rng.chance(0.6)) add(t, `Bring a cousin home from ${t.name}`, 'Went for work years ago. Their mother is dying and wants them home.', 1, [2, 4]);
      break;
    }
  }
  return jobs;
}

export { cap };
