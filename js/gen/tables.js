// The tables. Everything the world is made of is data, kept as JSON in /data and only read
// here: nothing about any people, place, building, job or price is written into the code.
// To change the world, edit the tables.
//
// Peoples
//   hearts        the one idea at the heart of a kin, with the realms, offices, gods' domains,
//                 bynames and street marks that go with it
//   tongues       the sounds a kin's language is invented from
//   realnames     real names and words, packed, that no invented name may be
//                 (tools/realnames.py makes it)
//   homes         how a house and a street are set out, and which style packs its builders know
//   kitchens      what is eaten and drunk         arts      what a kin makes best
//   justice       how a wrong is settled          labels    its words for the kinds of building
//   currencies    what a people pays in, how it is judged, and what it will not touch
//   ranks         how standing is shown           offences  what a stranger gets wrong
//   joins         what comes of it where two of these traits meet
//   flavor        lines of colour for each trait: greetings, proverbs, insults, sights
//   people_names  what a people may be called
//   ways          ways of life: the "about" of a people, with what land each needs
//   faiths        kinds of faith            temples   the shapes a temple can take
//   burial        what a people do with their dead, and the ground a town keeps for them
//   naming        habits of naming buildings, gates and farms
//   naming_kinds  which pattern list each kind of building is named from
//   names         the names of a land with no people of its own, and the patterns realms,
//                 rivers, ranges, forests, lakes and seas are named on
// Land and history
//   land          the kinds of land, how many people each keeps, the patterns of settlement
//   produce       what the land yields (crops, herds, timber, fish, ores), and where
//   fields        how the land is cut up to be farmed: strips, closes, terraces, paddies,
//                 round plots ... and which people and which ground each belongs to
//   tiers         the sizes of place: capital, city, town, village, fort
//   history       what old empires were called, and why a town booms
//   realms        the colours of realms, what provinces are called, who governs them
//   sites         the words a place's setting is described in
//   water         the stream every lake lies on: how far up it is drawn, how wide a brook is
//   hexcrawl      what a party meets and finds in a hex: encounters, features, rumours
//   setting       what kind of world this is, said once: how much magic, who is counted
//                 in a town, which domains no god holds, how the sojourner travels
// Towns
//   styles        the style packs: how houses and roofs look
//   walls         what a town wall can be built of, and when
//   defences      whether a place is open, has toll bars, a wall, two walls or a citadel
//                 (each kin's own shares, by size of place, come of its homes and its heart)
//   buildings     the kinds of building: rooms, keepers, staff, family, what each sells
//   wards         the kinds of quarter and the mix of buildings in each
//   households    people's traits, what a house is built of, its troubles and gossip
//   town_words    the set names and phrases of a town (the Sheriff's Office, the Diggings)
//   sea           ways by water: what a leg costs, how far ships go, the words for them
//   marks         the marks places are shown by on the map, by kind and size; how close the map goes
//   trees         the species of tree: where each grows, what orchards and gardens may hold besides
//   pulls         what draws people where inside a town: the waterfront, the market, the barracks ...
//   chronicle     what a world remembers: falls of empires, foundings, reigns, wars, hard years
//   calendar      the months of the year, what each people calls them, and what years are counted from
//   fsg           the settlement tables of the Python generator this grew from: wealth,
//                 government, kinds of district, tavern menus, background flavour ...
// Trade and work
//   economies     how people pay: coin, the tally, goods as money, the state's
//                 storehouse, or gift and obligation
//   strangers     where a stranger may sleep: any inn, the foreign quarter, outside the
//                 gate, as somebody's guest, or at the state's way-station
//   establishments how many people it takes to keep one tavern, inn, bakery ... by what its people are
//   shops         kinds of shop: stock, prices, and how many people keep one in business
//   prices        what wealth does to prices, grades of goods, the drinks and beds of a
//                 western tavern
//   trust         how a place takes a company, from home to foreigners
//   backgrounds   the backgrounds a character may have, their perks and patrons
//   jobs          the errands each kind of patron hands out
//   minisix       the numbers of the game's rules
// Drawing
//   inks          the colours of the ink map       paints   the colours of the painted map
//   aerial        how a town looks on its own page, seen from the air: sun, shadows, haze
//   furniture     what stands in each kind of room, and what each piece looks like from above
//   plans         how the plan of a building's floor is drawn: walls hatched by what they are
//                 built of, doors with their swing, boards and flags, the lettering
//   signs         the signs that hang over doors, each a line drawing
//
// A people is put together from entries of the first group (gen/kin.js, gen/culture.js),
// under the rules in gen/traits.js, so hardly any two are ever alike.
//
// The files are read when the page starts (and again by the world-building worker), by
// fetch in a browser and from disk under Node, where the tests run.
const FILES = ['hearts', 'tongues', 'realnames', 'homes', 'kitchens', 'arts', 'justice', 'labels', 'currencies', 'ranks', 'offences', 'joins', 'flavor', 'people_names', 'ways', 'styles', 'walls', 'faiths', 'temples', 'naming', 'naming_kinds', 'produce', 'fsg',
  'defences', 'economies', 'strangers', 'establishments', 'shops', 'inks',
  'buildings', 'wards', 'households', 'trust', 'backgrounds', 'jobs', 'hexcrawl', 'sites', 'names', 'history', 'realms', 'land', 'tiers', 'prices', 'minisix', 'town_words', 'paints', 'aerial', 'setting', 'sea', 'marks', 'trees', 'pulls', 'stories', 'chronicle', 'calendar', 'water', 'fields', 'burial', 'plans', 'furniture', 'signs'];
async function read(name) {
  const url = new URL(`../../data/${name}.json`, import.meta.url);
  if (url.protocol === 'file:') { const { readFile } = await import('node:fs/promises'); return JSON.parse(await readFile(url, 'utf8')); }
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not load the table data/${name}.json (${res.status})`);
  return res.json();
}
// Each table under its file's name (people_names is TABLES.peopleNames).
const loaded = await Promise.all(FILES.map(read));
export const TABLES = Object.fromEntries(FILES.map((name, k) => [name.replace(/_(\w)/g, (m, c) => c.toUpperCase()), loaded[k]]));
export const byKey = (table) => Object.fromEntries(table.map((e) => [e.key, e]));
