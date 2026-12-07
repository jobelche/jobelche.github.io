// Name generators for places, people, taverns and gods.

const P_START = ['Ael', 'Bar', 'Cor', 'Dun', 'El', 'Fal', 'Gal', 'Har', 'Ist', 'Kel', 'Lor', 'Mar', 'Nor',
  'Orl', 'Pel', 'Quin', 'Ros', 'Sel', 'Tor', 'Ul', 'Val', 'Wyn', 'Yr', 'Zan', 'Ash', 'Bre', 'Cal', 'Dra',
  'Eth', 'Gil', 'Hol', 'Kar', 'Mor', 'Ost', 'Rav', 'Sten', 'Thal', 'Vor'];
const P_MID = ['a', 'e', 'i', 'o', 'an', 'en', 'or', 'ar', 'il', 'ur', 'ith', 'al', '', '', ''];
const P_END = ['dor', 'mere', 'wick', 'ford', 'holm', 'gate', 'haven', 'burg', 'stead', 'vale', 'moor',
  'fell', 'reach', 'spire', 'crest', 'mouth', 'barrow', 'ton', 'by', 'wood', 'hollow', 'watch', 'bridge'];

const FIRST = ['Aldric', 'Bryn', 'Cedric', 'Dara', 'Edda', 'Fenn', 'Greta', 'Hale', 'Ilsa', 'Joran', 'Kira',
  'Lorne', 'Mira', 'Nils', 'Orla', 'Pell', 'Quilla', 'Rowan', 'Sefa', 'Tamsin', 'Ulric', 'Vesna', 'Wren',
  'Yorick', 'Zara', 'Ansel', 'Bess', 'Corin', 'Della', 'Emric', 'Fia', 'Gideon', 'Hesta', 'Ivo', 'Jessa',
  'Kell', 'Liesl', 'Marten', 'Nessa', 'Oswin', 'Petra', 'Roderick', 'Saoirse', 'Tobin', 'Una', 'Viggo',
  'Willa', 'Agnes', 'Brom', 'Cass', 'Doran', 'Elspeth', 'Garrick', 'Hilde', 'Isolde', 'Jory', 'Maud'];
const L_START = ['Ash', 'Black', 'Bright', 'Copper', 'Dun', 'Elder', 'Fair', 'Gold', 'Grey', 'Hart', 'Iron',
  'Long', 'Marsh', 'Oak', 'Red', 'Salt', 'Silver', 'Stone', 'Thorn', 'White', 'Wolf', 'Wood', 'Crow'];
const L_END = ['ford', 'well', 'wood', 'brook', 'hill', 'son', 'smith', 'ward', 'more', 'ley', 'field',
  'hand', 'bough', 'water', 'stone', 'mantle', 'ridge', 'barrow', 'wick'];

const ADJ = ['Gilded', 'Rusty', 'Drunken', 'Laughing', 'Sleeping', 'Prancing', 'Crooked', 'Silver', 'Black',
  'Wandering', 'Jolly', 'Broken', 'Golden', 'Howling', 'Salty', 'Merry', 'Lonely', 'Red', 'Blind', 'Lucky'];
const NOUN = ['Griffin', 'Dragon', 'Goose', 'Stag', 'Anchor', 'Lantern', 'Tankard', 'Boar', 'Raven', 'Mermaid',
  'Pony', 'Crown', 'Kettle', 'Fox', 'Barrel', 'Owl', 'Hound', 'Wyvern', 'Candle', 'Unicorn', 'Eel', 'Harp'];

const DEITY_A = ['Aur', 'Bel', 'Cael', 'Dhar', 'Ish', 'Myr', 'Ost', 'Sol', 'Tyr', 'Vael', 'Zeph', 'Ner'];
const DEITY_B = ['anis', 'ethra', 'iel', 'oros', 'una', 'adon', 'ith', 'ara', 'enos', 'ael'];
const DOMAINS = ['the Dawn', 'the Harvest', 'the Deep', 'the Forge', 'Storms', 'the Hearth', 'Mercy',
  'the Hunt', 'Secrets', 'the Moon', 'Justice', 'the Road', 'the Sea', 'the Dead', 'Wisdom'];

export function placeName(rng) {
  const s = rng.pick(P_START) + rng.pick(P_MID) + rng.pick(P_END);
  return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
}

export function realmName(rng) {
  const base = placeName(rng);
  return rng.pick([`Kingdom of ${base}`, `${base} March`, `Duchy of ${base}`, `${base} Reach`,
    `Free Cities of ${base}`, `Principality of ${base}`, `${base} Dominion`]);
}

export function worldName(rng) {
  const s = rng.pick(P_START) + rng.pick(['ae', 'ou', 'ia', 'or', 'an', 'el']) + rng.pick(['th', 'ra', 'n', 'ris', 'mor', 'dal']);
  return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
}

export function familyName(rng) {
  return rng.pick(L_START) + rng.pick(L_END);
}

export function personName(rng) {
  return `${rng.pick(FIRST)} ${familyName(rng)}`;
}

export function firstName(rng) {
  return rng.pick(FIRST);
}

export function tavernName(rng) {
  return `The ${rng.pick(ADJ)} ${rng.pick(NOUN)}`;
}

export function deity(rng) {
  return { name: rng.pick(DEITY_A) + rng.pick(DEITY_B), domain: rng.pick(DOMAINS) };
}
