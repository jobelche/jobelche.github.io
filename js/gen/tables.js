// The tables. Everything a culture is made of is data, kept as JSON in /data and only
// read here: nothing about any people is written into the code. To change the world,
// edit the tables.
//   families      the culture families: language (name parts, people's names), food,
//                 gods, shapes of house, and which packs and naming habits they know
//   people_names  what a people may be called
//   ways          ways of life: the "about" of a people, with what land each needs
//   styles        the style packs: how houses and roofs look
//   walls         what a town wall can be built of, and when
//   produce       what the land yields (crops, herds, timber, fish, ores), and where
//   fsg           the settlement tables of the Python generator this grew from: wealth,
//                 government, kinds of district, tavern menus, background flavour ...
//   faiths        kinds of faith            temples   the shapes a temple can take
//   naming        habits of naming buildings, gates and farms
//   naming_kinds  which pattern list each kind of building is named from
// A people is put together from one entry of each (gen/culture.js), under the rules in
// gen/traits.js, so the same name can go with a different way of life in another world.
//
// The files are read when the page starts (and again by the world-building worker), by
// fetch in a browser and from disk under Node, where the tests run.
const FILES = ['families', 'people_names', 'ways', 'styles', 'walls', 'faiths', 'temples', 'naming', 'naming_kinds', 'produce', 'fsg'];
async function read(name) {
  const url = new URL(`../../data/${name}.json`, import.meta.url);
  if (url.protocol === 'file:') { const { readFile } = await import('node:fs/promises'); return JSON.parse(await readFile(url, 'utf8')); }
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not load the table data/${name}.json (${res.status})`);
  return res.json();
}
const [families, peopleNames, ways, styles, walls, faiths, temples, naming, namingKinds, produce, fsg] = await Promise.all(FILES.map(read));

export const TABLES = { families, peopleNames, ways, styles, walls, faiths, temples, naming, namingKinds, produce, fsg };
export const byKey = (table) => Object.fromEntries(table.map((e) => [e.key, e]));
