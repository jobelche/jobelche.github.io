// Building types, city wards, and which buildings appear in which ward: all of it data
// (data/buildings.json, data/wards.json), only read here.
//   buildings  each kind of building: its name, the colour that marks it on the painted
//              map, how many floors, how well off (wealth), its rooms on the ground floor
//              and above, who keeps it (occ), who works there (staff), how big its
//              family is, what it sells (the kind of shop in data/shops.json, and how
//              likely), its garrison, the sign it hangs out (icon), how it is drawn, and
//              the parts it can play when a town is made (roles)
//   wards      each kind of quarter: its name, its tint, the size of its lots, how far
//              houses stand back, and the mix of buildings in it (kind and weight)
import { TABLES, byKey } from '../gen/tables.js';

export const TYPES = byKey(TABLES.buildings);
export const WARDS = byKey(TABLES.wards);
export const WARD_TYPES = Object.fromEntries(TABLES.wards.map((w) => [w.key, w.mix]));
// The parts a kind of building can play in the making of a town ("roles" in the table):
//   plain     named for its owner ("House of ...")         hall      a great hall, set back in its own ground
//   home      may be turned to another use                 dwelling  a family's house: it may keep a pen, lodge strangers
//   millable  may be made the mill if it stands by water   front     a gang can work out of it
//   standing  the town wall is built round it, never through it
export const ROLE = {};
for (const t of TABLES.buildings) for (const r of t.roles || []) (ROLE[r] || (ROLE[r] = new Set())).add(t.key);
