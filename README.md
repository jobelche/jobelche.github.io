# Fantasy World Generator

A browser-based fantasy world generator that zooms from a whole continent down to a single room.

**What it is for:** to lie beside other people's tabletop games. It is not a game itself. Whoever runs a table brings their own rules and story; this gives them a believable world to set it in, and something to say when the players ask what is over the hill or what the talk is in the tavern. Everything is written for that reader (see `DESIGN.md`, section 0).

**Live site:** https://jobelche.github.io

## Map features

- **Player view.** The eye in the top bar hides everything meant for the game master (what is true of a rumour, threads, the underworld, encounters, finds, your notes), so the phone can be handed to the players.
- **Notes to a file.** From the globe's sheet, save every world's notes, home and company to a file, and bring them back on any device.
- **Storylines** for whoever runs the table. Each realm has one or two things happening now, drawn from its own history; a dozen or so threads run through three or four real places each (a caravan lost on an actual road, two governors' claims to one seat, a sickness traced up a river); and every town has its talk, more in a city than a village, each rumour pointing at a real ruin, town, crossing or hex and marked true, partly true, false or gossip with what is really so. A tavern's keeper tells a few of them. All of it is in `data/stories.json`.
- **To hand at the table.** The site installs to a phone's home screen and works without the network (`sw.js`, `manifest.webmanifest`); worlds already built open offline. Districts and towns are laid out on a thread of their own, so the map never stops under the finger.
- Drawn in ink on bleached parchment and coloured by hand, as old maps were. Each kind of land has its own symbol (trees, firs, palms, bushes, tufts of grass, reeds, dots of sand, dunes, hills, mountains, snow peaks) over a thin wash of the land's own colour. Water is a blue wash that deepens out to sea, with rivers and the fine lines along the shore in blue ink. What people built has the most colour: red-brown roads, red towns and villages, fields in the colour of their crop, roofs and town walls in the colour of what they are made of.
- Every colour of that map is in one table, `data/inks.json`: make the washes paler or richer, or change a pigment, without touching the drawing.
- The fully painted map is one switch away (map layers, "Painted in full, not ink and wash"): atlas colours from height and climate, the same at every zoom level; snow on high ground, rivers darkening downstream.
- The map is a map at every zoom, down to the farms. A town's own page, opened with its Enter button, is the town seen from the air: no pen lines, the ground tinted by its land and mottled, every roof, wall, tower, tree and bridge throwing a shadow, a fine grain over the whole. The drawn plan is one switch away (map layers, "A town as a drawn plan, not from the air").
- From the air every way is the same beaten earth (an imperial road is stone laid in it), painted in coats so that streets, lanes, squares, tracks and the roads in run into each other: verges that fade into the grass, corners rounded where one way joins another, a way widening gradually into a wider one, earth carried on to stone where the two meet, a lane that ends in the open thinning away, the road's earth trodden on to each end of a bridge.
- A town and a building are each laid out as a page of a rule book: the map to the left, a block of particulars to the right, and everything else as pages of two columns (beside the map on a wide screen, where the map has the whole height; on a phone one column that scrolls: map, particulars, book). The layout is the same for both, so going from a town into one of its buildings changes the words and not where anything is.
- The page is one book. Its tools are ink drawings on chips of parchment (a hand lens, dividers, a scroll), not coloured pictures on dark buttons; everything is set in two types, small capitals and a book face; a shop's sign is a line drawing of its own (a mug, an anvil, a pair of shears: 58 of them), on a sepia medallion on a town's map and beside its name in the book. The map of the world has the whole page inside a neatline, with a compass rose of eight points, a scale of miles and its title in a cartouche; its book, the gazetteer, is a drawer at the map's edge.
- A town is picked by a tap on its mark, and a card beside it has the way in; a second tap, or a double-click, goes straight in. Each view has only its own tools: the world its layers, finder, route and key; a town its plan, its own finder and key; a building its floors and the way back.
- A building's floor is drawn as a draughtsman's plan: the outer wall hatched by what the house is built of (stone crossed, mud and brick slanted, timber inked in), doors with the arc they swing through, windows, boards on the upper floors and flags or bare earth below.
- Roads joined by a proximity network on travel cost (after Galin et al. 2011) and laid along the land (after Galin et al. 2010): they keep to one bank of a river, go round hills, and join the roads already there. Imperial roads run straight; everything else wanders. A bridge stands only where the traffic pays for one, otherwise a ford or a ferry.
- Docks wherever there is water for boats: a quay and piers at a town on the sea, jetties on a lake, a wharf along the bank of a river that carries barges, a landing and beached boats at a village, each sized by the people who use it.
- Peoples that differ from world to world. Each has its own way of building (twelve style packs, from timber and thatch to felt tents and flat-roofed mud brick), its own faith and shape of temple, and its own habit of naming things, so the look of the towns and the names on the map change as you travel.
- Town walls of stone, brick, mud brick, rammed earth or timber, by what the builders had to hand, with named gates. Where a wall meets a river it crosses on arches as a water gate, or the river is closed by a chain and boom; at the sea it runs down to a tower at the water's edge.
- A wall is as thick and as high as such walls were, and greater for a greater town: a small town's stone curtain is under 2 m thick and a capital's nearly 5 m; a great city's rammed-earth wall is 18 m through at the foot; a palisade stands on a bank 6 to 15 m through. Before every town wall is its ditch, 5 to 18 m wide, or a moat where a river runs by to fill it. Close in, the wall is drawn to its true width with its walk, its battlements and its towers; the town's page gives its measures, and the key shows it in section.
- Not every town has a wall. The share follows what is known of real towns (most Chinese cities, about a quarter of English towns, almost no Japanese ones, which had a castle instead), shifted by borders, wealth, age and peace, and then left to chance. A town that outgrew its first wall keeps it inside a second.
- Five economies: coin, the village tally, goods that pass for money (cacao beans, cowries, furs), the state's storehouse, and in a few remote villages gift and obligation. Prices are shown the way they are asked locally.
- Taverns, inns, bakeries and shops in the numbers a place of that size and people would keep, and a rule for strangers in each town: any inn, the foreign quarter, a lodge outside the gate, a host's fire, or the state's way-station.
- Named rivers, mountain ranges, forests, seas, bays and lakes, lettered without overlaps.
- Fog of war like the edge of an old map, with a dotted line where maps give way to hearsay.
- Nothing said of a place is drawn blind. Who rules a town, how rich it is, what it is known for and the tale told of it are asked of what is already known of it: a garrison has walls, colonists live on a young frontier, a capital is ruled by its realm's own ruler (who has a name, and sits in its keep), and each tale is told of one place in a world. Each faith has its gods settled once for a world, and a town's patron is one of them. The open country follows the same rule: a toll bridge stands where a road has a bridge, charcoal is burnt in a wood with people near, and it does not lie hot and still on the snow.
- A realm holds only the land within reach of its own places; the rest of the country is nobody's. Rivers are as wide as the water in them, from head to mouth.
- Ways by sea and lake between the places that keep boats, drawn on the map and listed on each port's page.
- A chronicle for every world: why each old empire fell, how each people came to its country, who founded each realm and who has ruled it since, the wars between neighbours and the hard years. Each people keeps its own calendar, with months named for the work and weather of its homeland.
- Houses that hold the people: a town's page says how many households share its houses, and a shared house says who else lives under its roof.
- Every lake lies on a stream: a brook runs into it and out of it where no river does, drawn thinner than any river, and a salt lake has the dry wash that feeds it after rain.
- Fields that are not all square. Thirteen field systems (open fields in strips, crooked hedged closes, long lots, terraces along the slopes, paddies, flood basins, walled gardens, round hoed plots, forest clearings, raised beds, measured squares, wedges round a village, herders' paddocks), each belonging to particular peoples and particular ground, so the look of the farmland changes with the country.
- Orchards, vineyards and paddocks among the fields, by what each place grows and keeps: apple, olive and palm trees in rows near the houses, vines on the slopes, and fenced paddocks with the cattle, sheep, horses or camels in them. Barns stand in the farmyards and stables beside inns, manors and keeps, wherever there is ground for them; each belongs to a house and says which.
- What each people does with its dead: seventeen rites, some open to the sky (barrows, a burying ground, pyres at the water, platforms for the birds, a grove) and some built (streets of house-tombs, towers of the dead, a bone house, catacombs under a chapel). Every town has its ground outside the houses, larger beside a large town, and a realm's capital has the tomb of its founder.
- **The sojourner.** A traveller who walks a world from its eastern end to its western end and home again, by the same rules of travel the map uses, copies out the page of every town on the way, and counts every place where the world contradicts itself. The World checker (on the start screen) walks as many worlds as you name, several at once, on your own machine. It saves (or copies, to paste) **the findings**: each world's seed and what was found wrong in it, a few thousand letters, which is all that is needed to mend a flaw. The whole record and the journals can be saved as well.
- **Floor plans to play on.** Every room is furnished for what it is (beds, tables, bars, hearths, stalls, pews, a forge and its anvil), nothing stands in a door's way, and every room can be walked into. The 5-foot squares can be ruled over the plan, and any floor saved as a PNG that is a whole number of squares across, so a virtual tabletop's own grid lies on it.
- **Pictures to keep.** The save tool draws afresh, never copying the screen: this view at twice the sharpness, the whole map or a whole town on a sheet of about 15 million dots, or a floor.
- **As many realms as you want.** Two to five by chance, or two to six asked for beside the seed. The number is kept at the end of the seed (`amber-oak~5`), so a link or a friend gets the same world.
- **The whole land.** The fog where the known world ends is a map layer: off, the continent is drawn and named from shore to shore, on the page and in what is saved.
- Tools: layers; a finder that knows names and kinds (castle, fort, mine, ruin, bridge, ferry, harbour, spring, battlefield); a route planner (days, realms, and the places on the way, each a link into it); trust and day-walk overlays from your home town; map key, scale bar and compass; hover tips; and notes on any hex, town or building.

## The setting

The full design, including planned features, is in [DESIGN.md](DESIGN.md).

Worlds are saved in the browser (IndexedDB) the first time they are built, and open from there afterwards; the six most recent are kept. The dice builds a new world. When the generator changes, raise `GEN_VERSION` in `js/gen/version.js` so saved worlds are rebuilt (a sojourner's record carries the version it walked).

Rules are based on [Mini Six: Bare Knuckle Edition](https://www.antipaladingames.com/) by Ray Nolan (AntiPaladin Games), licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), with house rules described in DESIGN.md.

This is a hard, low-magic world:

- **Magic and wanderers are rare.** Magic is distrusted, and people who wander for a living are rare and mistrusted.
- **Towns feed themselves.** Each town lives off the villages around it. The long roads between towns are dangerous and little used.
- **The land decides where people live.** How much food and water lies within a day's walk sets where settlements stand, how big they get, and how many villages surround them. Forts hold desert springs, mountain passes and borders.
- **Rain can stand in for a river.** Where enough rain falls, cisterns catch the runoff. That supports villages, mountain garrisons and mining camps, but never a large town.
- **A village's buildings follow its produce.** A grain village has mills and granaries, a fishing village has fisher huts, and so on. Anything a town's own land can't supply is imported, expensive and scarce.
- **Characters have patrons.** Each character's background ties them to a real person in the company's home town, such as the sheriff, a merchant, a guild or a smith. That patron is the only one who gives the character work, and grants one perk.
- **Trust fades with distance.** You're known at home and in your own villages, a stranger farther out, and a foreigner across the border. Strangers pay more, and foreigners can't buy arms.

## Levels

1. **World map**: a physical map of one large continent, in ink and wash with a symbol for each kind of land (or painted in full, with shaded relief, vegetation and sea depths), with rivers, roads, kingdoms and settlements. The edges fade into fog. The map has the whole page; the *Gazetteer* tab at its edge opens the book of the world (realms, peoples, faiths, fallen empires, the chronicle, and whatever has been picked on the map).
2. **Hex crawl**: zoom in to reveal a numbered hex grid (1 hex = 12 miles). Tap a hex to see its terrain, travel time, forage DC, resources, weather and any landmark. Encounters use a 2d6 reaction roll, from 2 (violent) to 12 (very friendly). The roll gets a bonus near towns and on travelled roads and a penalty in wild or unmapped country, so trouble is rare at home and common far from it. A button rolls it for you.
3. **Hex map**: open a hex to see its 12 miles in detail. The land is the world terrain under the hex at about 100-yard resolution. Rivers, coast and roads continue from the world map. The hex shows its town or fort and everywhere else its people live, according to the local pattern and what the land can feed: a village needs about a square mile of good ground within a mile's walk. Lanes wind from each place to the nearest road or lane, wading streams and going round rivers. It also shows fields, ruins and landmarks. A hex is built only when it is opened, and the places in it are named only when tapped. Any village, hamlet, estate or farm can be entered as its own small map.
4. **Town**: opened from the card that appears beside it when it is tapped (or by a second tap, or a double-click), and seen from the air: streets, wards, named districts, walls and gates, rivers with their bridges, fords and ferries, quays, piers and boats, farm fields, and labeled shops, inns and taverns, on a page with its particulars beside the map and the rest in two columns underneath. (Or as a drawn plan, by a switch.)
5. **Buildings**: floor plans drawn as a draughtsman's, on a 5-ft grid, with floor tabs (and steps up and down among the tools), residents, staff, and the occasional household trouble, on a page laid out like its town's.
   - Inns and taverns list food, drink and room prices.
   - Shops list their stock and prices. Prices change with the town's wealth, and goods from the local industry cost less.

Every world is built from a seed, so the same seed always gives the same world. The page opens on its cover and builds nothing until it is told which world is wanted: type a seed, ask for a world left to chance, or pick one opened before in this browser. (With a world open, the globe in the top bar has the same choices.) The `?` among the tools says how the page is used; Escape shuts whatever is open, gives up a route being planned, and lets go of whatever is picked. A progress bar then names each stage of the build and keeps moving while it runs. Each view has its own link (`#seed=...&hex=...`, `#seed=...&town=...&b=...`) that you can share; a link opens its world directly.

## The sojourner

The sojourner is a way of reading a whole world at once, and of finding where it does not hold together. One traveller sets out from the easternmost town of the mainland, walks east until the land ends, then west through every town he can reach on foot until it ends again, and comes home by another way. He turns aside for a ruin or a fort within a day or two of his road, stays a while in every town (long enough that the journey takes two years: `data/setting.json`), and writes down:

- for every hex he crosses: its land, road, weather that day, what stands there, who he met, and any village he passed;
- for every town: everything its page says (who rules it, its people and faith, its walls, how it pays, how it takes strangers), and a few of its houses looked into (the keep, the temple, an inn, two taverns, a shop);
- for the world: its realms, peoples, faiths and old empires; and the audit, which counts every place where one part of the world contradicts another (a tale told of two towns, a god with two offices, a fort fed through a rival realm).

To run it on your own machine:

- **On the site.** Open the start screen and choose "World checker" (or go to `#sojourner`). Name the worlds, one seed to a line, or add random ones; set how many to walk at once (one fewer than the machine's cores is a good number); and when they are done, save the record. A world takes about as long to walk as to build. Nothing is sent anywhere.
- **From the command line.** `node tools/sojourner.mjs dune x --out record.json`, or `node tools/sojourner.mjs --random 40 --jobs 6`. Add `--journal journal.txt` for the journeys as plain text. A name ending in `.gz` (`--out record.json.gz`) writes the record gzipped.

The record is one JSON file (`format: "sojourner/1"`), about 0.3 MB a world, or a sixth of that as `.json.gz`: `worlds[]`, each with `world` (realms, peoples, faiths, empires, the chronicle, the ways by water), `traveller` (with his people's calendar), `plan`, `totals`, `stops[]` (each town's `facts`), `legs[]` (each hex crossed) and `audit.checks[]` (each with a `count`, how many were looked at, and examples).

## Data

Nothing about a people, a crop, a building, a job, a price or a colour is written into the code. It is all in 61 JSON tables in `data/`, read when the page starts, in the same spirit as my earlier Python project, *fantasy_settlement_generator*, which read its tables from XML. An entry has a `key`, a `weight` and a `desc`, plus the fields its table needs. To change the world, edit a table.

| Table | What it holds |
| --- | --- |
| `stories.json` | Storylines: what may be happening now in a realm and when, the threads and their steps, what is said in taverns in its true, half-true and false tellings, and how many rumours a place of each size hears |
| `hearts.json` | The sixteen hearts: the one idea a kin of peoples is built round, with its realms and offices, its gods' domains, bynames, house signs, and what it leaves in the streets |
| `tongues.json`, `realnames.json` | The sounds languages are invented from; and 120,000 real names and words, packed small, that no invented name may be (made by `tools/realnames.py`) |
| `homes.json`, `kitchens.json`, `arts.json` | How houses and streets are set out; what is eaten and drunk; what a kin makes best |
| `justice.json`, `labels.json` | How a wrong is settled; what each kind of building is called |
| `currencies.json`, `ranks.json`, `offences.json` | What a people pays in, how it is judged and what it will not touch; how standing is shown; what a stranger gets wrong and how to mend it |
| `joins.json` | What comes of it where two traits meet: people of the night who also ride, ride with lamps |
| `flavor.json` | Lines of colour for each trait: greetings, proverbs, insults, sights. The file to add to (see below) |
| `people_names.json`, `ways.json` | What a people may be called, and the ways of life it may have |
| `styles.json` | The twelve style packs |
| `faiths.json`, `temples.json` | Kinds of faith and the forms a temple can take |
| `walls.json` | What a town wall can be built of, how each is drawn, and its measures as a small town builds it and as a great city does: how thick at the foot and at the top, how high, its ditch and berm, its towers |
| `naming.json`, `naming_kinds.json` | Habits of naming buildings, gates, farms and quarters |
| `produce.json` | What the land yields, the land each crop, herd or ore needs, the kind of plot it wants (an orchard, a vineyard, a paddock) and how much of a place's land, and what becomes of it: how it is worked where it is grown, what is done with it, and where the rest goes |
| `defences.json` | Whether a place is open, has toll bars, a citadel, a wall or two walls; each kin's shares come of its `homes.json` and `hearts.json` |
| `economies.json`, `strangers.json` | How people pay (coin, tally, goods as money, storehouse, gift) and where a stranger may sleep |
| `establishments.json`, `shops.json` | How many people it takes to keep one tavern, inn, bakery or shop, by what its people are and how they pay; shop stock and prices |
| `inks.json` | The colours of the ink map: paper and ink, the washes on land and water, how much of its own colour each kind of thing keeps, the pigments, and which pigment each mark (road, river, place, bridge) and each land symbol is drawn in; and the reader's own marks (what is picked out, ringed twice in vermilion; the home town's hex) |
| `buildings.json`, `wards.json` | The kinds of building (rooms, keepers, staff, family size, what each sells, its sign and how much that sign matters; for a barn or a stable, which buildings it stands beside, how often, and how it finds its ground) and the kinds of quarter with their mix of buildings |
| `households.json`, `town_words.json` | People's traits, what a house is built and roofed with, its troubles and gossip; and the set names and phrases of a town (the Sheriff's Office, the Diggings, what a gang is called) |
| `land.json`, `tiers.json` | The kinds of land and how many people each keeps, the patterns of settlement; the sizes of place (capital to fort) with their populations |
| `names.json`, `history.json`, `realms.json`, `sites.json` | The names of a land with no people of its own, and the patterns rivers, ranges, lakes, seas, realms, provinces and old empires are named on; why a town booms; the words a place's setting is told in |
| `hexcrawl.json` | What a party meets and finds in a hex: the reaction bands, encounters on land, sea and lake, features, rumours, who lives out there, landmarks, the weather and the seasons, each entry with what it needs of the hex |
| `trust.json`, `backgrounds.json`, `jobs.json` | How a place takes a company; the backgrounds a character may have, with their perks and patrons; the errands each kind of patron hands out |
| `prices.json`, `minisix.json` | What wealth does to prices, the grades of goods, a western tavern's drinks and beds; the numbers of the game's rules |
| `paints.json` | The colours of the fully painted map: land by height and climate, rivers, fields, orchards and paddocks and the beasts in them, a town's ground, streets, plazas and trees, and the medallion a shop's sign is shown on |
| `plans.json` | How a building's floor is drawn: the hatching of the outer wall by what it is built of, what each floor is laid with, doors, windows, stairs, the lettering and the scale |
| `furniture.json` | What stands in each kind of room and how many of it, and what each piece looks like from above, in boxes, rounds and lines |
| `signs.json` | The signs that hang over doors, each a line drawing on a square of 24 units: a tavern's mug, a smith's anvil, a saddler's stirrup. Which house hangs which is its `icon` in `buildings.json` and `shops.json` |
| `aerial.json` | How a town looks from the air: where shadows fall and how long, how high things stand, what the air does to a colour, the ground's tint by kind of land and its mottling, the coats a road is painted in and what is done where ways meet, bridges, water, grain |
| `fsg.json` | The Python project's own tables: government, wealth, age, alignment, traits, races, kinds of district, tavern names, descriptions and menus, background flavour |
| `sea.json` | Ways by water: what each kind of water costs to cross, how far a leg may be, a day's sail, when ice shuts a leg, and the words for it all |
| `chronicle.json` | What a world remembers: how empires rise and why they fall, the ages after, how peoples came, how realms are founded, how reigns end, the causes and ends of wars, the hard years and great works |
| `calendar.json` | The twelve months and the days over, the names each may bear by the people's homeland, and what years are counted from |
| `water.json` | The stream every lake lies on: how far up a feeder is drawn, how wide a brook is, and the words for a brook and a wash |
| `fields.json` | The field systems: what each looks like (strips, cells, how crooked, how unequal, which way the rows run), and which people, pattern of settlement, crop and ground each needs and likes; and what a plot may be used for when it is not ploughed (orchard, vineyard, paddock) and which ground each use looks for |
| `burial.json` | What a people do with their dead: each rite, open or built, what stands on its ground and how much room it takes, where the ground is put, the building that goes with it, and the founder's tomb of a capital |
| `setting.json` | What kind of world this is, said once: how much magic (a tale that needs magic is not told where there is little), who is counted in a town (its peoples, or kindreds inherited from them), which domains no god holds, how great a town's wall is for its people, rank and wealth, and how the sojourner travels |

Draws from the tables are not random. An entry can say what it `needs`, what it must `not` have, what it `likes`, and what it `gives`, in terms of traits handed down from the land to the people to the town (`js/gen/traits.js`). So dates grow only where it is warm and dry with water near, a tent town needs a nomad people, and no timber temple is raised in a desert. `DESIGN.md` sections 10d and 10e describe the tables, the rule, and how things are named.

Base equipment prices follow the 5e SRD.

## How the world is built

`js/gen/world.js` is a pipeline. Each stage is a small library that takes data in and returns data out, and builds on the stages before it. Generation runs in a background worker (`js/gen/worker.js`) with a progress bar.

| Stage | Library | What it decides, and why |
| --- | --- | --- |
| Land | `terrain.js` | A continent's uplift and mountain belts. Rain comes off the ocean and leaves rain shadows. Erosion uses the stream power law (Cordonnier et al., 2016), with priority-flood routing. Lakes stand behind dams in a few valleys and in two to four scoured basins; closed desert basins hold salt lakes ringed by salt flats; and tarns too small for the terrain grid are placed from the seed and the spot (`tarns.js`). Rivers carve below the future sea, then the oceans are filled, giving rias, fjords and submarine canyons. Deltas and barrier islands come last. |
| Hexes | `hexes.js` | The fine terrain sampled into 12-mile hexes and biomes. A hex is coastal, or beside a lake, only where that shore lies inside it. |
| Habitability | `habitability.js` | Water (river, coast, lake, spring, or rain-fed cisterns), food, and how many people the land within a day's walk could feed. |
| Towns and cities | `settlements.js` | A settled core on the richest land. Capitals, cities and towns go on the best-watered, best-fed ground, spaced by rank. |
| Fallen empires | `history.js` | Empires founded cities on the best sites and paved roads between them. Their cities became ancient towns or ruins, and their roads were kept up or grassed over. |
| Whose land is whose | `domains.js` | Realm and province borders and what a realm holds are decided on the land's own fine raster, not hex by hex; each hex reads off what lies at its middle. (The first stage of taking the hexes out of the making of a world: DESIGN.md 10w.) |
| Ways over the land | `landways.js` | Every road's way is found on the land's own grid of spots (a fifth of a hex apart): by the easiest going, round water, over rivers where travel fords, ferries or bridges them, and along roads already made. The hexes it passes are read off it afterwards, and the road is laid where the way ran. |
| Peoples on the land | `culture.js` | The blend of peoples is worked out over the land (how far each piece of ground lies from each people's own country) and kept as a raster; hexes and places read it where they are, and the Peoples layer is drawn from it. |
| Country people on the land | `population.js` | The custom people settle by, the market each piece of ground is worked from and the people on it are worked out for each spot of the land (a fifth of a hex across) and kept as a raster; a hex reads what its ground comes to, and the country close up is laid out by the ground's own custom. |
| Several places to a hex | `settlements.js` | A hex has a chief place (`hx.settlement`) and may have companions (`hx.places`): villages founded close by, joined to the roads by lanes in the close-up, each with its own page. Villages stand close together on good ground and far apart on poor. |
| Realms | `realms.js` | Each realm grows out from its capital until terrain and distance stop it. Some are strong, some weak. A realm is called after its capital, and its name says who rules it: one person with a title and a name, or a council (`data/realms.json`). |
| Peoples | `kin.js`, `tongue.js`, `culture.js`, `styles.js`, `faith.js` | Four or five kins are made for the world, each with a heart and an invented language. Each realm is ruled by the kin that best fits its capital, and each province is settled by a people of that kin made for its land (a way of life, a name, money, ranks and manners, a style of building, a habit of naming, a faith), or by a subject people of another kin. Cultures blend toward borders, and an old empire's style survives in the towns it founded. |
| Provinces | `realms.js` | Each realm is split into provinces governed from seats: crown lands around the capital, plus the realm's cities and largest towns. |
| Villages and mines | `settlements.js` | Villages on the farmland around each town. Mines where there is ore, water, and a market town within reach. |
| Forts | `defense.js` | Garrisons at desert springs, mountain passes, realm borders, and province edges that face the unclaimed wilds. |
| Roads | `roads.js` | Tracks from villages, mines and forts to their towns, and a sparse network between towns. Boom towns get no road yet. |
| Guard posts | `defense.js` | A guard post on each side of every road that crosses a realm border, or a ford post where a river is the border. |
| Daughter villages | `population.js` | New villages along roads that run past the existing ones. |
| What a realm holds | `realms.js` | Once every place is founded, each realm is drawn in to the land within reach of its own places (a capital reaches further than a village); the rest of its sphere is nobody's. A fort whose road to its market town ran through another realm's land gets another town or another road. |
| Knowledge | `knowledge.js` | How well each hex is mapped, fading with distance from major towns. |
| Countryside and people | `population.js` | Nucleated villages, homesteads, estates or hamlets depending on safety and government. Population at medieval densities, with towns living on their hinterland's surplus. |
| Finishing | `sitegeo.js`, `roadlines.js`, `roads.js`, `describe.js` | Where each town stands, the line of every road on the land, what stands at each river crossing, where roads leave each town, and why the town is where it is. |
| Rulers and tales | `realms.js`, `legends.js` | Who sits in each seat's keep (the realm's ruler in the capital, the governor in a province's seat), and of which one place each tale is told. |
| Ways by water | `sea.js` | The legs ships sail between places that keep boats on the sea or a lake: ports joined to ports, villages and forts called at by the nearest port's coasters. |
| Chronicle and calendar | `chronicle.js`, `calendar.js` | What the world remembers, drawn under what is already true of it and dated so that nothing happens before it could; and each people's months and the year it counts from. |
| Checks | `validate.js` | Looks for anything broken before the map is shown: places in water, towns without water, villages without a market, missing supplies, duplicate names, realms without a capital. Mends what it can and lists the rest. |

The country close up, towns and buildings are built later, when someone looks at them (`places/country.js` by district, `places/districts.js`, `places/city.js`, `places/building.js`). Each level takes its land from the one above: a district from the world terrain, and a town from where it sits in its hex.

### Peoples

No people here is a real one, or a real one renamed. Each world makes four or five **kins**, groups of peoples with one invented language and one *heart*, out of separate tables: how they build, what they eat, how they judge, what they make best. Each **people** of a kin then has a way of life, money, ranks, manners, a style of building and a faith of its own. The land comes first, so shell money is found by the sea and people who live by night where the days are hot. And where two traits meet, they make a third:

- A kin that lives by night and also rides, rides with lamps on the harness, on pale horses, along roads edged with white stones.
- A kin to whom debt is kinship, and which will not touch gold, pays in squares of dark shell. A changer judges them with a steel set-square held up to a lamp, and a polite payment is always one piece short.

There are 16 hearts, 14 palettes of sound, 10 ways of housing, 10 kitchens, 14 arts, 15 kinds of justice, 50 ways of life, 56 kinds of money (41 of them a shape in a local material), 15 of rank, 28 offences and 180 joins, so hardly any two peoples are ever alike.

Money is good only so far from home. A town page's *Your money here* says what gold, silver and each foreign money fetch there: a great crossroads takes almost anything, a village deep in the country little but its own (`gen/money.js`).

**Adding flavour.** `data/flavor.json` holds, for each trait (`heart:lamp`, `money:shell`, `justice:cord`, a join as `join:lamp-h`), lists of lines by kind: `greet`, `proverb`, `insult`, `sight`. A line added there turns up in every world where the trait does, and nothing else has to be changed. `node tests/cultures.mjs` checks that every key is a real trait and every line keeps the rules at the top of the file.

Each building's style is drawn from the town's blend of peoples, so border towns are mixed and an ancient town's old quarter keeps its founders' style. Round and courtyard buildings get matching floor plans. Buildings, gates, farms and quarters are named in the people's own habit: after an owner, a patron, a god, a painted sign, a lucky phrase, or where the road goes.

### Towns

Towns are grown, not gridded (`js/places/city.js`):

- **Site.** The sea, lake or river sits where the world map shows it.
- **Waterfront.** Laid out before the streets: a harbour, wharf or landing on whatever water will carry boats, and a ferry or ford where the world's road has no bridge. A wharf gathers its own quarter of warehouses.
- **Anchors.** Each town grows from what made it: a harbour, a river crossing or a crossroads market. Larger towns add later anchors, such as a new temple quarter, a castle on high ground or a second market. Each anchor has its own dense core.
- **Streets.** Main roads come in from the world's roads. Side streets and lanes branch where it is dense, and lots line every street.
- **Density.** The densest lots fill first, and yards behind them fill in, so towns thin out naturally toward the edges.
- **Walls.** Walls wrap the dense core, straight from tower to tower, with named gates where the main streets go out and a strip kept clear on both sides. The material follows the builders and the country (`js/places/walls.js`, `js/render/walls.js`). Suburbs spill outside.
- **The dead.** When the wall stands, the ground the place keeps for its dead (`graves.js`), by the rite of its people (`gen/burial.js`): outside the houses and the wall, in the place the rite chooses, as large as the town's people and age have filled it.
- **Yards.** After that, barns and stables are raised beside the houses they belong to, where there is free ground (`buildings.json`, `beside`), and a stable may fence a paddock.
- **Closes.** Last of all, the place's own closes are shared out among its orchards, vineyards, paddocks and ploughland by what it produces (`fields.json`, `uses`), and the trees of its orchards are planted in their rows.

## Code layout

| Folder | What's in it |
| --- | --- |
| `data/` | The JSON tables everything is drawn from (see Data) |
| `js/gen/` | World building: the pipeline (`world.js`), its stages, the worker, and rng, noise, names, hexgrid, land and hexcrawl. `tables.js` reads the tables, `traits.js` is the rule for drawing from them, `culture.js`, `styles.js`, `faith.js` and `naming.js` make the peoples |
| `js/places/` | Settlement contents: town layout, town walls, buildings, profiles, building types; the districts of the country, which come from the land and not from the hexes (`districts.js`), each one's close-up map (`country.js`), its lanes (`tracks.js`) and its fields in their field systems (`fields.js`) and a town's burial ground (`graves.js`); `facts.js` is what a town's page says, as plain words and data, for the page and the sojourner alike The country close up is laid out by districts whose bounds wander either side of the hex's edge (`cells.js`), so no ruled line shows in the fields. |
| `js/sojourn/` | The sojourner: the journey and the record (`sojourn.js`), the count of contradictions (`audit.js`), the record told as a journal (`journal.js`), and the worker that walks one world off the main thread (`worker.js`) |
| `js/rules/` | Game rules: economy and prices, backgrounds, patrons, jobs and trust |
| `js/gen/stories.js` | Storylines read off the finished world: each realm's news, the threads, and the talk of every town (`storiesOf`, `rumoursFor`, `barTalk`) |
| `js/places/worker.js`, `js/ui/places.js` | Districts and towns made on a thread of their own and handed to the page as plain numbers (`places/townview.js`, `dressMap` in `places/country.js`) |
| `js/render/` | Drawing only: world map, town map, floor plans. The signs over doors are drawn by `signs.js`, on a canvas and on the page. Roofs and temple shapes by style pack are in `roofs.js`, walls in `walls.js`. The ink style is in `ink.js` (paper, ink, washes and pigments read from `data/inks.json`, and the pen that turns any colour to ink and wash), `inksymbols.js` (the land's symbols and where they stand) and `inklines.js` (the shore traced close up). A town from the air is in `aerial.js` (the air's pen, the ground, the coats a road is painted in and where ways meet, shadows, grain), read from `data/aerial.json` |
| `js/ui/` | Screen, panels, navigation, input. `main.js` also keeps a town's picture from the air between frames and lays a town's or a building's page out as a book's; `icons.js` is the tools' ink drawings; `maptools.js` draws the map's furniture (neatline, compass rose, scale, cartouche) and its overlays |
| `tests/` | `node tests/run.mjs` builds several worlds and checks the setting's rules; `node tests/roads-diag.mjs` measures the road network; `python3 tests/ui-zoom.py` also checks that the map goes only so close, that a town is never shown beyond what is drawn of it, and that the close-up country is laid out ahead; `node tests/overlay.mjs [seed]` builds a world twice with the hex grid moved and proves the land comes out the same (the hexes are laid over the finished world last and shape nothing); `python3 tests/ui-zoom.py`, `python3 tests/ui-start.py`, `python3 tests/ui-sojourner.py` and `python3 tests/ui-page.py` drive the page in a browser (zooming between building, town and map; the start screen and progress bar; the sojourner's panel; the page itself at a desk's width and a phone's: the cover, the map and its gazetteer, a town's card and the ways in, the tools of each view, sheets that shut) |
| more tests | `node tests/offline.mjs` (the list of files kept for use without the network is current); `python3 tests/ui-offline.py` (the page, a saved world and a town open with the network cut); `node tests/notes.mjs` (notes saved and brought back lose nothing); `python3 tests/ui-table.py` (player view, notes, folded lists, button sizes); `python3 tests/ui-stories.py` (news, threads and talk on the pages, every line filled in, every place named can be gone to) |
| `sw.js`, `manifest.webmanifest`, `icons/` | Use without the network and from the home screen. Every file is asked of the network first and the kept copy used only when there is none; `node tools/offline.mjs` rewrites the list of files kept, `node tests/offline.mjs` checks it |
| `tools/` | `node tools/sojourner.mjs` walks worlds from the command line; `node tools/world-audit.mjs` counts a world's contradictions; `node tools/relic-mission.mjs` plays the relic mission |

It uses plain JavaScript with no build step. To run it locally, use `python3 -m http.server` and open http://localhost:8000.
