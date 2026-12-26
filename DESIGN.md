# Design notes

The rules of the setting and how the generator should follow them. Each idea is marked
**built**, **partly built** or **planned**. The README describes how the current code works;
this file is the record of what the world is meant to be.

## 0. What it is for *(noted 19 December 2026)*

**The main use of the map is to supplement other people's tabletop games.** It is not a
game of its own and should not grow into one. Someone running a table brings their own
rules, their own story and their own players; what they want from this is a believable
world to set them in, and things to say when the players ask "what is over that hill?",
"what is the talk in the tavern?", "who rules here and who wants to?".

Every design choice is weighed against that:

- **Whoever runs the table is the reader.** Pages say what is so, plainly, and where
  something said in the world is not so, the page says that too (the talk of the taverns
  is marked true, partly true, false or gossip). Nothing is hidden from the reader to be
  discovered by play; hiding it from the players is the reader's job.
- **Everything points at the map.** A rumour, a job, a thread or a piece of news names real
  towns, roads, ruins and hexes that can be gone to with one tap. Colour with nothing
  behind it is worth little at a table.
- **Rules stay out of the way.** The Mini Six numbers (section 11) are an aid, not the
  frame: a town, its prices and its rumours must be usable with any system.
- **It must be to hand.** At a table the map is on a phone or a tablet, often with poor
  signal: it opens from the home screen, works without the network, and never stops under
  the finger while it works something out (sections 10z to 10ab).
- **Leave room.** Gossip about a governor is marked as the reader's to decide. The threads
  give three or four steps and stop: how it ends is the table's business.

## 1. The world in one paragraph

A low-magic, mostly self-sufficient medieval world. Towns feed themselves from the
villages around them, long-distance travel is rare and risky, and people who wander for a
living are distrusted. Magic is real but small, slow and costly, and most of it is divine.
Adventures begin with a local patron giving a job to people they trust, and those people
become strangers the further they go from home.

## 1a. We build the world; the world doesn't build us

Only what matters at the scale of the world map is generated up front: land, water,
peoples, realms, towns and roads. Everything smaller waits until it is needed:
- A hex, town or building is built when someone opens it. *(built)*
- **Story things are placed by the story.** A relic, a remote monastery, a particular
  hermit or a rival sect does not exist until a quest needs it. When a quest calls for a
  far temple holding a salt crystal, the generator finds a believable place for that
  temple in the existing world (remote, defensible, with a faith that fits) and adds it,
  with its monks and relic, consistently with everything already there. *(planned)*
- What is added becomes permanent for that world and seed, so it is still there next
  time.

## 1b. How a world is built: what we take from Dwarf Fortress and Minecraft

Two games build worlds in two opposite ways, and each is right for part of the job.
*(Decided 9 December 2026; tarns and salt lakes are the first things built to it.)*

**Dwarf Fortress simulates, in order.** It lays out fields over the whole map
(elevation, rainfall, temperature, drainage, salinity, volcanism, savagery), settles the
elevations, then adjusts rain for rain shadows, runs rivers from the mountains to the
sea (eroding as they go), grows lakes along the rivers, sets salinity, and only then
reads biomes off the fields (much rain and poor drainage is a swamp). It checks the
result and throws the world away if it fails ("rejection"). Then it runs centuries of
history, so every town and ruin has a reason. (Sources: the Dwarf Fortress wiki on
world generation and advanced world generation; Tarn Adams's Q&A in Game Developer,
"Dissecting the development of Dwarf Fortress".)

**Minecraft computes, on demand.** Everything is a function of the seed and the place.
A handful of smooth fields (continentalness, erosion, peaks and valleys, temperature,
humidity) pick the biome at any spot. Structures are placed on a grid of regions: each
region gets one try at a spot of its own, worked out from the seed, the region's
position and a number of the structure's own (its "salt"), with a spacing and a minimum
separation, and the try is kept only if the land there suits. Nothing exists until a
player comes near, and nothing depends on the order places are visited. (Sources: the
Minecraft wiki on world generation; Mojang's structure-placement settings: spacing,
separation, salt.)

**Our rule, from both:**
1. **Things that shape other things are simulated once, in order** (Dwarf Fortress):
   uplift, rain, erosion and rivers, lakes, seas, then peoples, towns, history and
   roads. Each step may read everything before it. This is the world worker's pipeline
   (`js/gen/world.js`), and it is the same order Dwarf Fortress uses for its land.
2. **Things that depend only on the land where they sit are computed from the seed and
   the spot, when looked at** (Minecraft): tarns now; next springs, caves, standing
   stones, a hermit's hut, a wreck on a beach. The recipe (`js/gen/tarns.js`): cut the
   map into squares, give each square one try at a spot of its own from a hash of the
   seed, the square and the feature's own number, and keep it only if the land there
   suits. The same answer at every level, nothing stored, nothing built until seen.
3. **Fields before features.** A new kind of place should come from fields we already
   have, as Dwarf Fortress's biomes do: a salt lake is "a closed basin (drainage) in
   hot dry country (rain, temperature)", not a stamp.
4. **Every step ends with a check** (Dwarf Fortress's rejection): we cannot throw a
   seed's world away, so a step that fails is retried or mended (lakes try other
   valleys; `validate.js` mends towns), and the tests fail if a world comes out wrong.
5. **History gives reasons** (Dwarf Fortress): fallen empires explain old roads, ruins
   and fallen bridges; more of this is planned (section 5).

## 2. Magic and the divine

**Magic is rare and distrusted.** *(built: no magic shops or services)*

**Divine power is real, quiet and slow.** *(planned)*
- It never produces spectacle. It makes things go right that might have gone wrong: a
  harvest comes in, a cistern stays sweet through a drought, a brew doesn't sour, a
  festival gets fair weather, a broken leg heals clean without infection (but no faster).
- What it does is small. That it can be relied on makes it very powerful over a lifetime:
  "if you sow, it will come up" is a huge guarantee in a world of famines.
- It works at a distance and for others: a devout traveller can pray over a farmer's only
  horse, and if the horse recovers over a season, that is a miracle to the farmer.

**Devotion belongs to people, not places.** *(planned)*
- Devotion is personal. A devout person makes vows and keeps them, and in return gets the
  benefit of the doubt from their god.
- **A vow must cost something that matters where you live.** Each deity expects different
  things, and what impresses depends on local life. Giving up beef means nothing in a
  swamp where cattle can't live. A moon god's devotee might give up daylight and live by
  night. Other vows: blindness, silence, never sleeping under a roof, never cutting hair,
  fasting on certain days.
- **The bigger the result, the greater the devotion it takes.**
  - *Ordinary piety* (most people): festivals, offerings and household rites. Enough to
    tilt small things, such as good weather for the festival itself.
  - *Real devotion* (a few in any district): vows kept for years. Enough to protect one
    field, one well or one patient.
  - *Full devotion* (rare): worship as a full-time and difficult life. Two or three such
    people can guarantee that no harm comes to a whole crop, but they contribute little
    else, so a community must be able to feed them.
- Not everyone is expected to be devout, and nobody is blamed for ordinary piety.
- **Devotion is private.** The devout keep their dealings with their god to themselves;
  it is a personal god, not a great congregation. Large temples and famous preachers do
  exist, but size and fame say nothing about real devotion.
- **Imitation is not devotion.** Many people copy what the devout do without the personal
  bond: instead of never going out by day, they stay in one day a week. Their god is not
  false and their piety is not worthless; it counts as ordinary piety. It just never
  crosses the threshold where the divine actually acts. Some know this; many don't, and
  sincerely believe they are devout. Outright frauds exist too.
- **Nobody can see devotion.** In play it is a hidden quality of a character. Others can
  only judge by results over time, so a "holy man" may be the real thing, a sincere
  imitator, or a fraud.

**Holy places and holy people can live where others can't.** *(planned; placed when a quest needs one)*
- Because the devout can count on their harvest and water, a monastery, hermitage or
  shrine community can survive on land far too poor or too risky for a village: cliff
  hermitages, desert-spring monasteries, island priories, high-pass hospices. In the hex
  map they show as an unlikely green terrace or garden in harsh country.
- Habitability rule: a fully devout community needs only a fraction of the food and water
  margin an ordinary settlement needs, but stays small (a few dozen people).

**Relics** *(planned; created only when a quest needs one)* are divine power held in an object: small, steady and undeniable.
- Example: a salt crystal that is always damp and drips a few gallons of slightly brackish
  water a day. Enough to keep a squad alive in an emergency; drunk alone for months, it
  would harm you. It changes nothing in the world, except that it proves magic is real.
- Others: a lamp that burns on very little oil, a bell heard a mile further than it should
  be, bread that keeps for a season.
- Because they prove the divine, rival faiths and wary lords want them, hide them, or call
  them witchcraft.
- **Relics are secrets.** Their existence, and even more what they do, is usually known
  to very few. Often even their keepers only half understand them, like a treasure map
  nobody has had time to follow or a locked box whose key will turn up someday. In the
  generator a relic is never shown on the map: at most there is a rumour, a guarded
  room, or monks who won't say what they keep. Its nature is learned through play.
- **Relics look ordinary.** Most aren't revered or obviously wondrous; they are oddities.
  A damp salt crystal could sit forgotten on a back shelf for years. Only when someone
  studies it long and hard does it become clear that it cannot be natural: the water never
  runs out and nothing explains it. Its importance comes from that slow realisation, not
  from spectacle. Keepers may value it highly, or hardly at all.

**Deities differ by region.** *(partly built: each culture has its own faith and gods)*
Each deity should say what it values and what vows impress it.

## 3. Land, water and food

- Settlements exist only where water and food support them. *(built)*
- Water can come from rivers, coast, lakes, springs or rain-fed cisterns. Cisterns support
  villages, garrisons and mining camps, never large towns. *(built)* Coast and lake
  count only where the shore is in the hex, and a place with water for boats keeps
  boats on it: a harbour, a wharf or a landing (section 10b).
- About 95% of people work the land, walking to fields from a town or village. Satellite
  villages grow further out where roads give access, and they have satellites of their
  own. *(built)*
- How the countryside is settled depends on safety and government: nucleated villages
  where protection is needed, homesteads under strong governments, estates in old imperial
  land, and hamlets in rough country. *(built)*
- A village's buildings follow its produce. *(built)*
- Towns are self-supporting. Imports are expensive and scarce. *(built)*
- **Lakes (9 December 2026).** Worlds had none (0 or 1 in every world checked). The
  cause: to make rivers reach the sea, erosion filled every hollow as it formed, sixty
  times over, so no hollow was left for water to stand in. The rest of the site already
  knew what to do with a lake (lakeside towns, lake names, lake colours); the land just
  never made one. Real lakes are held up by something the river has not cut through
  yet, or lie in ground the ice scoured out, so now, after erosion:
  - *Valley lakes:* a few valleys get a dam (a moraine, a landslide, a bar of hard
    rock) just high enough to hold a lake of 8 to 110 cells; the water finds its own
    level and shore. No dam where the water would find another way out.
  - *Great lakes:* two to four broad, ragged basins are lowered until the water they
    hold covers 60 to 600 square miles. A lake spills where its rim is lowest, and one
    river leaves it there.
  - *Where:* on a stream, clear of the coast, and likelier where it is wet and cold
    (where the ice lay). A dry world still gets a few, in its wetter corners.
  - Typical world: 12 to 22 lakes, three or four of them of a hundred square miles or
    more (the largest seen, about 650). Every
    lake of 8 square miles or more is named. A hex with 4 square miles of lake in it
    counts as lakeside, so towns and villages stand on lake shores. A dry world gains
    most: "dune" went from 83 places to 117.
  - *Salt lakes:* in hot dry country, one basin for about every twelve thousand square
    miles of desert (at most three) is a closed one: what runs in never leaves. The
    bottom of the basin is an end for water in the flow routing, as the sea is, so no
    river runs out and the rivers below it shrink. The lake is only as big as its
    inflow can keep against the sun (8 to 60 square miles), ringed by white salt flats
    one to two and a half times its size. Its hexes are not "lakeside": the water is not
    fit to drink, and nobody founds a town on it, but its shore yields salt.
  - *Tarns:* mountain lakes 70 to 340 yards from middle to shore, too small for the
    terrain grid, in hollows of high cold country. Placed from the seed and the spot
    (section 1b), 300 to 450 a world. They are water wherever anyone asks: drawn on the
    close-up map, kept clear by roads, lanes and villages, shown on a town's own map.
    A hex with a big one counts as having water, and a mining camp or fort may stand on
    its shore. The forty biggest are named.
  - Not yet: marsh round a lake's shallow end, brackish water at river mouths, and
    lakes that have dried to bare salt pans.
- **Where on the land (December 2026):** towns and villages sit low, in the valley or
  on its edge, on gentle ground, and in hill country on the slope that faces the sun.
  They stand just above the river, not on the floodplain. Forts take the high ground.
  In the hex detail, villages and hamlets keep to valleys and the foot of slopes, while
  lone farms go where their fields are. *(built)*
- **Rivers in towns:** a steep bank a couple of metres high, then a flat floodplain of
  meadow (wider for bigger rivers), then the valley sides. Houses mostly keep off the
  floodplain, except in a crowded old core. The castle takes the hill above the town;
  markets and temples take level ground above the floods. *(built)*
- Towns are not flat. Each town takes the lie of its land from the hex map around it
  (heights over a 4 km window), plus small bumps, a valley along its river and a fall
  toward the shore. Side streets bend along the slope rather than straight up it, and
  nobody builds on ground steeper than about 1 in 3, except mountain folk, who
  terrace. Town maps show hill shading and contours every 5 m, heavier every 25 m. The
  town panel says how steep the place is. *(built)*

## 4. Map and knowledge

- A realistic physical top map of one large continent with the rest in fog. The terrain
  grid is 2 map units per cell (doubled in December 2026; seeds made before that now give
  different worlds). Terrain is
  built land first, then oceans, giving fjords, rias, submarine canyons, deltas and
  barrier islands. *(built)*
- Information becomes less reliable away from major towns: hearsay hexes can be
  wrong. *(built)*
- Levels: world → 12-mile hex → town or village → building. Each level takes its land
  from the one above, and water and roads line up across levels. *(built)*
- The continent and the hexes are one continuous map (December 2026). Zooming in on the
  continent keeps going until each hex's villages, farms, tracks and fields appear on
  it, made a hex at a time as they come into view. There is no separate hex map to
  load. Every settlement has one site (s.x, s.y) chosen at world generation: on its
  river, at the water's edge for a port, otherwise near the middle of its hex. Roads
  start and end there, and the hex detail, town map and continent all use it. Rivers
  and coastlines come from one shared source (riverlines.js, makeWater), so they
  line up at every zoom. Roads that share a route are drawn as one road. *(built)*
- River width follows flow: about 12 m for a brook up to 350 m for a great river
  (width grows with flow to the power 0.75, riverWidthM). On screen a brook is never
  thinner than a hairline and a great river never thinner than about 4 px, and the
  colour deepens with size. Town maps take the same width. *(built)*
- The map is drawn in black ink on bleached parchment, with a symbol for each kind of
  land; the map in atlas colours is kept behind a switch in the map layers. Both are
  drawn from the same land, water and roads (section 10c). *(built)*
- Detail is generated lazily: names, people and encounters only when opened. *(built)*

### Fertile ground is scarce *(built, December 2026)*

Good farmland is not everywhere. One map of fertile ground (`js/gen/fertility.js`)
now decides how many country folk a hex feeds, where its villages and farms stand, and
where their fields lie.

- **Where it is:** on the flood plain of a river (a brook's meadows reach a few hundred
  yards, a great river's over a mile), and on patches of good soil a mile or two across
  in open, level, well-watered country. Forest and hill country has only clearings and
  valley bottoms. Desert is farmed only along its rivers. About 6% of all land is
  fertile; about 13% of plains and 16% of grassland, from none to most of a hex.
- **People follow it:** a square mile of fertile ground keeps about 165 villagers, or
  about 80 where families live apart on their own big farms. Land that is not ploughed
  carries 1 to 5 herders, woodcutters or fishers a square mile. Rural population is
  about a third lower than before and towns shrank with it (cities from about 13,000
  to about 8,600 on average in the test world).
- **Homesteads are rarer:** families on their own scattered farms are found only where
  good land is thin (under 14% of the hex); where it is plentiful people gather in
  villages. A farm is a big household of 8 to 22 working about 120 acres. A homestead
  hex now has from a handful to about 90 farms (it was 146 to 244), gathered on the
  patches of good ground, plus at most six herders' steadings on the rough.
- **Fields follow it:** strips along roads and blocks of closes lie only on fertile
  ground within reach of a place. Fertile ground nobody lives near stays meadow.
- **Settlements follow it:** a hex's food is its wild food plus its fertile share, so
  towns are founded amid good land. Worlds have somewhat fewer places; a dry world
  can have a third fewer.
- The hex panel says how much good farmland a hex has. The tests fail if a field or a
  farm stands on poor ground, or a road has no line on the map.
- Next: a map layer showing fertile ground; soil that history can wear out or improve.

### One land at every level *(built, December 2026)*

A town map used to make up its own river, shore, roads and fields, so it disagreed with
the map of the country around it: houses stood on the continent's river, fields lay on
top of other fields. Now each town or village map is built from its hex
(`js/places/townsite.js`), and the tests build towns the same way the app does.

- **Rivers:** the town draws the continent's own river lines at their true width. In one
  test world this took buildings standing on the river from 132 to none, and every river
  town now shows its river. River towns stand on the bank (45 to 140 m back, by size);
  a city laid out as a walled square stands wholly on one bank.
- **Shore:** the town takes the continent's waterline (how wet the land is, sampled every
  25 m). A place on the sea or a lake stands 72 to 200 m back from it, with its quay,
  piers or landing at the waterline (section 10b). A port may stand nearer its hex's
  edge than other towns, since the sea is beyond it.
- **Height of the water:** a lake lies at its own height on the hex map, and the land
  comes down to a shore rather than standing over it as a bank (section 10b).
- **Roads:** the hex's roads and tracks are the town's main roads, so its bridges stand
  where those roads cross the river. In a planned city they run to the gates. A road
  passes through a settlement on its way if that costs it little, and otherwise passes
  it by (section 10a).
- **Fields:** one layout per hex (`js/places/hexfields.js`): strips side by side along
  roads and tracks within reach of a place, closes filling in around it, a few small
  fields by each lone farm. No field overlaps another, lies on water, or is crossed by
  a road, track or river. Each place keeps the ground within about twice its core
  radius for itself (`js/places/size.js`); its own closes go there and nothing is built
  on the hex's fields. Near a hex edge a town also sees the next hex's fields.
- **Crossings on the continent map:** a bridge, ford, ferry or fallen bridge, by what
  the traffic over it will pay for (section 10a).
- **Checks (`tests/run.mjs`):** no building in water or on a field, no field on water or
  overlapping another, no hex field crossed by a road or river, every river in view on
  the town's map, every place on its own road. Four worlds, about 500 towns and 240
  hex villages and farms.
- **Known limits:** villages of one hex do not know the next hex's villages. (A
  "coastal" town used to stay inland when its hex's coast lay beyond the hex edge;
  since 9 December a hex is coastal only if the shore is in it, section 10b.)

## 4a. Towns: what makes them feel real

- Every settlement starts from a practical reason to exist (water, food, trade,
  defense, a resource); the town panel says why. *(built)*
- **Trades and taverns scale with people:** about one shop or workshop per 150
  people and one tavern or inn per 200. Surplus trades become homes, commonest kinds
  first, so variety survives. *(built)*
- **At a glance (G.U.A.R.D.S.):** each town panel lists Government, Underworld,
  Altars, Resources, Defenses and Social hubs. *(built)*
- **Underworld:** every town over about 800 people has someone working outside the
  law: a smuggling ring in ports, a thieves' guild in big cities, otherwise a gang,
  a fence and his crew, a protection racket or a gambling ring. Forts get a
  deserters' racket. Each has a front building, which the GM sees in that
  building's panel. *(built)*
- Planned grids point to a deliberate founding; winding streets point to slow growth.
  Ruins and old walls of earlier eras stand beside new towns. *(built)*
- **Look:** pitched roofs shaded by how each slope faces the sun (gables on long
  buildings, hips on square ones), soft shadows, trees in gardens, along rivers and
  in clumps, street edges and a faint ground grain. Houses front their streets with
  narrow plots. Big cities have up to 4,000 buildings. *(built)*
- **Shared walls by density:** where a town is crowded, streets are lined with
  terraces: narrow houses wall to wall along the street, no setback, an alley through
  to the yards every ten houses or so, and yards behind with the odd workshop, stable
  or shed at the back. Thinner places, and every village, keep detached houses with
  gaps and gardens. Crowded cores are no longer infilled at random, so their yards
  stay open. *(built)*
- Next: subdivide whole blocks as polygons, so corners turn neatly and both sides of a
  block meet. *(planned)*

## 5. History

- Ancient realms can hold new towns and new realms ancient ones. Ruins stand near new
  towns. Imperial roads outlast their empires. Boom towns have few roads. *(built)*
- Old empires leave their building styles in the towns they founded. *(built)*

## 6. Peoples and cultures

- No people is a real one, or a real one renamed. Each world makes its own kins, with
  invented languages, out of parts, and each people of a kin has money, ranks and manners
  of its own: section 10ag. (Until 21 December 2026 there were twelve culture families,
  each after a real tradition.) *(built)*
- Cultures fade and mix toward borders. *(built)*
- **Technology follows culture, and it is a chance, not a rule.** Each people has its own
  odds of building each kind of mill or waterworks. Odds are lower in villages (×0.6)
  and forts (×0.3) and higher in cities (×1.3) and capitals (×1.45). The site must
  allow it too: a watermill needs a river, a tide mill a sea coast, a windmill open
  ground (it stands on the highest open spot at the edge of town), and a water wheel
  for irrigation (noria) a river in dry country. A qanat needs dry land with no river:
  a line of shafts runs from the hills to a cistern. Only cities and capitals get
  aqueducts. A village builds at most one mill, and only if it grows grain. Where there
  is no mill, flour is ground by hand at home, and the town panel says so. *(built;
  since section 10o it is said in the line for the grain itself, not in a row of its own)*

  (The odds are the `tech` of each way of housing in `data/homes.json`.)

## 7. Politics *(planned)*

- **Relations between realms:** allied, neutral, rival or at war. Allied soldiers are
  treated as strangers rather than foreigners and can carry letters of passage.
- **How a province feels about its own crown's soldiers:** proud, tolerant, resentful or
  occupied. Set from history (recent conquest, a different culture from the crown) plus
  chance. This affects billeting, prices, reactions and who reports your movements.
- **Unrest:** some provinces or towns are in turmoil (riots, rival factions, a pretender),
  which makes encounters near them tense.
- **Rival faiths:** where two faiths share a city, each watches the other.

## 8. Characters, patrons and trust

- Adventurers are rare and rarely call themselves that. *(built)*
- Each character's background ties them to a real patron in the home town, who is the
  source of work and of one perk. *(built: sheriff, lord, merchant, guild, faith,
  innkeeper, smith, village)*
- Trust fades with distance: home, known, heard of, strangers, foreigners. *(built)*
- **Military background** *(planned)*: the patron is a commander. The perk is billeting:
  near home, villages and forts feed and house soldiers freely because the army is
  respected. The chance falls with distance from the capital and depends on the province's
  attitude to soldiers.

## 9. Travel and encounters

- Encounters use a 2d6 reaction roll: 2 is potentially violent, 12 friendly. Friendlier
  near people and roads, harsher in the wilds. *(built)*
- **Journey mode** *(planned)*, in the spirit of The Oregon Trail: choose a destination
  and get a route with its days, hexes and resupply points. Then travel day by day,
  choosing road or shortcut, pace, camp, tolls, and billeting, with a roll and a log entry
  each day. Some days go well, some go badly through bad luck.
- **Pursuit** *(planned)*: when something valuable (such as a relic) is noticed, a clock
  starts. A fast scouting party comes first, with the main band a day or two behind. A
  forced march gains ground at a cost, normal pace holds it, and rest or slow ground loses
  it. Stay ahead and you never meet the main band. Stopping somewhere defensible (a hill,
  ruined tower, ford, friendly fort or a village that hides you) trades distance for an
  advantage. Whether anyone notices depends on where the relic was collected and how.

## 9a. Supplies on the road *(planned; tried in the smoke-test script)*

- **Kit:** each soldier carries a pack with about 4 days of food and half a day of
  water. The pack donkey carries the tents, about 7 more days of food for four, 1.5 days
  of water and a few days of fodder. The donkey grazes on grass and farmland but needs
  fodder in desert, snow, mountains and tundra.
- **Water** refills at rivers, lakes, settlements and wet country. Desert days cost
  extra. Water is heavy, so a party carries only one or two days of it.
- **The army's purse** covers cheap food for the round trip plus a little for trouble.
  Soldiers are expected to sleep in tents and eat cheap food, not to stay at inns.
- **Billeting:** in their own realm, villages and forts may feed and house soldiers for
  free. The chance depends on the province's attitude (proud about 90%, tolerant 60%,
  resentful 25%, occupied 5%) and falls with distance from the capital (halving roughly
  every 8 hexes). Abroad there is no billeting, though allies may be planned to give some.
- **Foraging** is only needed when food runs low.

## 9b. Coins and what they're worth *(planned; tried in the smoke-test script)*

- **Each realm mints its own coin.** It is worth full value near the mint and less the
  further it travels.
- **Metal matters.**
  - *Copper* is small change, good only near home. Abroad it is often refused.
  - *Silver* spends throughout its own realm (a little less in the far provinces, where
    people suspect clipping), and abroad at a discount, through a money-changer in towns.
    Villages abroad have no use for foreign silver and give poor value, or would rather
    barter.
  - *Gold* is weighed rather than counted and is accepted almost anywhere, but it is rare,
    and too large for buying bread.
- **A few coins are trusted everywhere.** An old imperial coin still in circulation, or
  the coin of a famous trading city, is taken at close to full value across the
  continent. They are scarce and worth carrying for a long journey.
- **Money-changers** in towns take a cut (around 10%) to swap foreign coin for local.
- **Barter** fills the gap in the countryside: salt, needles, news, a day's work.
- Stand-in values used in the smoke test: own realm 100%, falling about 1% per hex from
  the capital to no less than 80%; foreign towns 70%; foreign villages 55%.

## 10. Smoke test: four soldiers fetch a relic (7 Dec 2026)

Scenario: four soldiers, sent by their commander (a friend of the party's leader from an
old war), travel to a distant friendly temple in a time of unrest to collect a promised
relic. Run on six worlds and 40 dice sequences.

Findings:
- Fixed: towns had no temples or keeps, because landmark buildings failed when streets
  already covered their anchor.
- Too safe: routes stay on roads and pass 10 to 19 settlements, so nearly every hex has a
  +2 or +3 reaction bonus. In 40 runs there were no violent encounters and 7 wounds.
  Long roads between realms are too common for a world where trade is rare.
- The far temple is always well mapped; missions never reach hearsay country.
- There are no allied realms, so the friendly temple town treats soldiers as foreigners.
- There is no military background, and the background list repeats entries.
- Food and water never matter, because villages are always close.
- No route planner or travel turn exists; travel days are estimated straight-line.
- A sacred, ancient temple with a relic shouldn't usually be in a capital; it is more likely a
  remote monastery (see section 2).

### Supplies run (same scenario, with packs, donkey, purse and billeting)

- On every world tried, the capital was only 1 to 4 days from the border, so billeting
  mattered for a day or two and the rest of the trip was tents and bought food.
- The purse always lasted (about 60 to 70% left on arrival, which covers most of the
  return) when coins kept full value. With coin worth falling abroad, the purse dropped
  to 30 to 50% on arrival, and 20 to 30% of what was spent was lost to exchange: not
  enough for the return without billeting, barter, foraging or work. Food and water
  were never a problem, because the route ran through farmland
  with a village every day or two. Supplies only matter on routes through wild country,
  which current roads avoid.

### Does the commander's plan hold up?

Mostly yes. A small, trusted, deniable party is the right choice when a commander is
unsure a thing exists and doesn't want to be seen reaching for it. The gaps are where
the stories are:
- **Soldiers abroad are noticed.** Four armed men in their realm's colours with a donkey
  and an army purse are a small party, but not an invisible one. Crossing the border
  needs papers, and papers are a record. A believable cover (escorting a letter, a
  pilgrimage, a remount purchase) works better than secrecy.
- **The temple's promise leaks.** Someone carried the promise to the commander, and the
  monks are in a district in unrest. Others may already know.
- **The relic gives itself away.** A crystal that drips gallons of brine a day leaves the
  donkey's pack always wet and salt-crusted. It is hard to hide, and very useful in the
  desert.
- **What is the commander's plan?** Proof that the divine is real is worth something to
  a lord, a rival faith or a crown, and the party doesn't know which.
- **The monks may not agree.** Some may not know which object was promised, or may not
  want it to go.

This counts as a patron's job, not a plot hook in the "something is wrong here" sense.
The hooks come from the commander's reasons, the leak, and the wet pack on the way home.

### Mini Six run (same mission, real rules; `tools/relic-mission.mjs`)

Party: a sergeant (the commander's old comrade), a scout-archer, a spearman who minds
the donkey, and a camp hand who is the field medic. Ordinary opponents are built at 2D
with one skill die; the rival temple sends 2 to 3 riders ahead of a band of 8 to 12
zealots.
- 16 runs: 13 brought the relic home (one with a soldier dead), 3 lost it. Trips took
  34 to 71 days for the round trip.
- Mini Six fights are short and deadly: one or two hits decide them, so good ground
  (+5/+10 cover) and numbers matter a lot. That makes the fortify choice meaningful.
- The purse ran out on almost every run, so the return depends on foraging, which slows
  the party and lets pursuers close. Two runs stretched to 60 to 70 days this way.
- The medic is a single point of failure: when the medic is mortally wounded nobody can
  stabilise them. A second person with some Medicine is worth having.
- Found and fixed in the test: the crystal's water adds to supplies each day (a few
  gallons, slightly short of four people's needs) rather than replacing them.
- Still crude at this stage: one break point for everyone. Replaced by the morale rule
  below.

### Relic mission, version 3: errands, cover and the gang (`tools/relic-mission.mjs`)

The rival temple is dropped. The danger now comes from the party's own preparations.

**Preparation errands** *(tried in the script)*. Before leaving, each soldier has an
errand in the capital, rolled on Mini Six. Whatever is happening in town that week
changes the rolls, and the quality of the result follows them all the way:
- *Cover papers* (the sergeant): real seals, false names, and a fake prisoner-return
  request for the town nearest the temple. Command to get the seals; then the scribe's
  roll sets the quality. If the master scribe is sick, his twelve-year-old apprentice
  writes them, unless the sergeant can find and pay someone better.
- *Uniforms matching the cover* (the scout): talked out of the quartermaster's clerk,
  or taken from the stores at night, or bought as cast-offs and re-badged.
- *Donkey and supplies* (the spearman): Animals to judge the beast. In a festival week
  with a donkey race, every sound animal has been raced half to death.
- *Trade coin* (the medic, who is good with sums): changing home silver for the old
  empire's crowns, which are taken almost at face value abroad (90 to 97%) while home
  silver is worth 55 to 70%. The money-changers take about a third (60 to 75%, better
  with good haggling or a caravan in town, worse when pay is late), and each has only a
  little stock, so it takes several of them. On paper it pays. But casually taking a
  30% loss now to save more later is what people with a lot of money do, and it is this
  trade the gang's informant notices. *(Replaces the healing-pack errand; the medic
  carries an ordinary army field kit.)*
- Town events: donkey-race festival, sick scribe, fever, the quartermaster's stock
  count, a caravan arriving, late pay (prices up), or an ordinary week.
- Quality runs Poor, Fair, Good, Excellent. Papers plus uniforms set a cover number
  that officials must beat with Perception to doubt them. At home the sergeant just
  shows her real rank.

**The leak.** Every errand records how loudly it spent. Whoever spent hardest is noticed
by an informant for a road gang. A shadow follows them out (the scout may spot him), a
man watches the handover at the temple (she may spot him), and on the way back a
messenger overtakes them and can't be caught.

**How hard the gang comes depends on how rich the party looked.** Changing less than
1.5 gp of silver is worth a few knives (two waves of cutthroats); up to 4 gp is worth
the whole gang; more than that and they hire swords as well.

**The gang** then comes in growing waves, every few days, until the party is deep in
home country: a few cutthroats; a bigger crew; the whole gang with its boss and
bowmen; finally hired swords. The cutthroats expect frightened travellers and walk
straight in. Each time, if the scout sees them first, the party chooses to slip past
(Stealth, losing half a day; the gang tries again) or to fight from ground the
sergeant picks (Tactics for cover). Once the party knows it is hunted it can't be
surprised.

**Veterans.** The four are built as Mini Six starting characters plus 3D of
experience each in the skills that keep soldiers alive (melee or missile, dodge, and
one speciality). They are professionals against rabble.

**Morale** *(house rule, in `js/rules/minisix.js`)*: a side gives up when the share of
it that is down reaches its break point: rabble 0.3, ordinary fighters 0.5,
professionals 0.6. A surprised side loses the first round.

Trade coin against keeping home silver, same 20 dice seeds: with the exchange, 15 of 20
brought the relic home and round trips took 34 to 42 days, because the money lasted.
Without it, all 20 got home (the gang thought them worth only a few cutthroats), but
money ran out abroad and foraging stretched trips to 34 to 56 days. The exchange is the
right call on paper and the wrong one in practice: the blunder is in how it looks.

Earlier results, with the healing-pack errand: over 20 runs, 14 brought the relic home (3 of those with a soldier dead), 6
lost it, nearly always to the whole gang in the third wave. Poor papers mean bribes at
every border and patrol and days held for checks. The medic is still the soldier most
often killed, because nobody else can save a mortally wounded medic.

## 10a. Roads, crossings and lanes *(research, and built 9 December 2026)*

**What was wrong.** Measured on four worlds before the change (`tests/roads-diag.mjs`):

| | test | dune | amber-oak-3 | x |
|---|---|---|---|---|
| River crossings (places) | 243 (117) | 226 (77) | 221 (94) | 255 (118) |
| ...of which back over the same river within 8 miles | 95 | 102 | 110 | 125 |
| Lanes to hex villages that were one straight line | all | all | all | all |
| Lanes crossing rivers, in 40 hexes (rivers over 30 m) | 42 (29) | 23 (23) | 35 (27) | 37 (26) |

Why: a river was a row of grid squares that cost nothing to travel along, so a road
"followed" a river by running down the squares the river was in, and the drawn river
wandered either side of it. Every road was also forced through every village on its
hexes, whichever bank that village was on. Lanes inside a hex were ruler lines to the
nearest point of the network, and every crossing by a main road was a bridge.

**What others have found.**
- *Galin, Peytavie, Maréchal, Guérin, "Procedural Generation of Roads" (2010).* A road
  is the cheapest path between its ends over a cost built from slope, water and
  vegetation, searched in many directions (not just 8) so it curves; the search itself
  chooses a bridge where one is cheaper than going round.
  https://perso.liris.cnrs.fr/egalin/Articles/2010-roads.pdf
- *Galin, Peytavie, Guérin, Beneš, "Authoring Hierarchical Road Networks" (2011).* Which
  places are joined: a proximity graph on travel cost. Biggest roads first; lesser roads
  are made to join them rather than run alongside; close paths are merged at junctions.
  https://www.cs.purdue.edu/homes/bbenes/papers/Galin11CGF.pdf
- *Emilien et al., "Procedural Generation of Villages on Arbitrary Terrains" (2012).*
  Roads and settlers pull on each other: a road draws houses, houses extend the road.
- *Herzog, "Least-cost Paths: Some Methodological Issues" (Internet Archaeology 36, 2014).*
  How archaeologists rebuild old routes. Slope cost 1 + (s/c)² after Llobera and Sluckin
  (2007), where c is the "critical slope": at c the going costs double, and above it a
  path does better to zig-zag. For roads used by wheels, c between 8% and 15% rebuilt
  known historic roads well (for walkers it is 20 to 30%). For streams, van Leusen
  raised the crossing price until paths stopped weaving across them (5.5, 22 and 88
  times a normal step for small, larger and major streams); Herzog found 5 to 10 and 10
  to 20 enough. Fords are at shallow, straight reaches; old roads left the wet valley
  floor quickly for firmer, higher ground. https://intarch.ac.uk/journal/issue36/5/
- *Helbing, Keltsch, Molnár, "Modelling the evolution of human trail systems" (Nature,
  1997).* Trails are worn by use: walkers prefer a path already trodden, so paths bundle
  and a new destination joins the nearest trail.
- *Harrison, "The Bridges of Medieval England" (2004) and "Bridges: past and future".*
  Early England was "a land of fords". Bridges came where main roads met rivers, mostly
  at towns; they were paid for by kings at first, then by lords, bishops, bequests and
  bridge estates, and they were dear. By the 1400s bridges on many rivers were under 5
  miles apart, and most later bridge sites were already in use by 1500.
- *Viabundus (Göttingen), "What did medieval roads look like?"* Unmade ways, often a
  bundle of parallel tracks worn into holloways, keeping to valley shoulders and
  terraces in hilly country; Roman paving was mostly left unused.
- *Roman roads.* Surveyed and built by the state, straight in stretches between
  sighting points, but bending for hills and rivers (English Heritage, "How to spot a
  Roman road"; the 2026 Itiner-e study of 300,000 km of Roman roads found them straight
  only where the land allowed).
- *Fields and markets.* Fields more than a mile or so from the house are not worth the
  walk (Chisholm, "Rural Settlement and Land Use"); a new market within 6⅔ miles of an
  old one was held to harm it (Bracton).

**What is built** (`js/gen/roadlines.js`, `js/gen/ground.js`, `js/places/hextracks.js`).

*One ground.* The fine relief the close-up map shades is now one function
(`ground.js`), and roads are routed over it on a grid of 1 map unit (0.58 mile), four
times as fine as before.

*What a mile of road costs.* Level open ground is 1.
- **Slope:** 1 + (grade/c)², with c = 8% for a made road, 10% for a track, 12% for an
  imperial road; steeper than c the cost grows only in step with the climb (zig-zags).
- **Ground:** hollows are wet and swells dry (up to 35% dearer or cheaper); forest,
  desert, tundra and marsh are slower; and the going varies by about a quarter from
  mile to mile for reasons no map shows. So a road wanders even on a plain, and the
  line passes a little off the middle of each grid cell so it never runs along the grid.
- **Rivers are lines.** A step that cuts the drawn river pays for a new crossing:
  1.2 + w/8 for a track (w = width in metres), 1.5 + w/12 for a made road, 2.5 + w/30 for
  the empire, more if it crosses at a slant, half at a town's own door. A crossing
  already made costs 0.5 + w/100. Ground within 300 yards of a bank is soft (2.2 times
  dearer), and no road may run along in the water. So a road keeps to one bank, on the
  valley's shoulder, and crosses where there is already a crossing.
- **Reuse:** a road already there costs 0.35, and the strip right beside one 2.5, so a
  new road joins it or keeps clear, except round the places it serves, where roads fan
  out. Where two roads run together they are the same line point for point, and they
  join at one shared point.
- **Places on the way:** a road goes through a place on its hexes if that adds little:
  up to 6 for a village, 3 for an estate or a mine, 25 for a crossroads hamlet or guard
  post, 40 for a town, any price for a city. Otherwise it passes by, and the place has
  its own track (and its own ferry, if it is across the river).
- **Empire:** imperial roads are straightened between sighting points wherever a
  straight line stays dry, climbs no worse than 1 in 6 and needs no extra bridge.

*Traffic.* Travellers a day between a road's ends: 0.0026 × people × people ÷ miles²
(a gravity model). At each crossing, add market traffic: 5% of the people of each place
that road serves, thinning to nothing ten miles away.
- A link between two towns is **made up into a road** at 20 travellers a day (10 if it
  joins two realms); quieter links stay tracks.
- **What stands at a crossing.** A bridge needs 40 × (span/20)^1.3 travellers a day:
  about 40 for 20 m, 170 for 60 m, 550 for 150 m. A town at the bridge-foot pays 30% of
  that, a city half. The realm keeps the bridges of an imperial road still in use (up
  to 250 m); a garrison builds its own in timber (up to 60 m). Otherwise a ford if the
  river is 45 m wide or less, a ferry if wider. Where only an abandoned imperial road
  crosses a river too wide to wade, the map shows a fallen bridge.

*Inside a hex.*
- **Villages by their land.** A village needs the plough-land for 150 people (about a
  square mile) within a mile's walk, and grows to 500 where there is more; an estate 40
  to 160 within 0.8 mile; a hamlet 20 to 60 within half a mile. In village country a
  hamlet is only an outlier: a pocket of good ground over a mile and a quarter from any
  village. Each place takes the nearest ground, so the next must find its own, and no
  place stands in a river.
- **Lanes** are found like roads, on a grid of 200 yards over the same ground: cheap on
  a way already there (0.3), wading a stream up to 20 m for the price of 0.8 mile, a
  river up to 45 m for 2.5 miles, and anything wider only if there is no way round (14
  miles; then it is a ferry). Each place joins the nearest way, nearest places first,
  so lanes branch like a tree. A hex with no road sends its lanes out over the lowest
  dry point of the edge toward its market, and the next hex carries them on.

**After.** Same four worlds (`tests/roads-diag.mjs`):

| | test | dune | amber-oak-3 | x |
|---|---|---|---|---|
| River crossings (places) | 113 (44) | 96 (32) | 78 (37) | 97 (34) |
| ...back over the same river within 8 miles | 4 | 3 | 2 | 0 |
| Bridges / fords / ferries / fallen bridges | 22 / 14 / 8 / 0 | 14 / 8 / 5 / 5 | 20 / 8 / 7 / 2 | 17 / 8 / 8 / 1 |
| Travellers a day over the median bridge | 272 | 206 | 350 | 201 |
| Lanes crossing rivers, in 40 hexes (rivers over 30 m) | 10 (7) | 6 (5) | 6 (3) | 8 (4) |
| Villages per settled hex (before) | 5.3 (8.1) | 2.2 (3.8) | 3.2 (5.3) | 4.8 (7.4) |
| Imperial roads turn, degrees a mile | 5 | 4 | 4 | 5 |
| Other roads turn, degrees a mile | 26 | 28 | 26 | 25 |

(These numbers are from before lakes were added, later the same day; the lakes changed
each world, and the checks still pass.) The few crossings still counted as "back over the same river" are two streams meeting
at a village, or a place standing in a river's bend. The only bridges with little
traffic are the realm's, on imperial roads, and the garrisons'. World building is a
little quicker than before (about 16 s here against 18), because the search for the
nearest river now uses an index.

**Checks added** (`tests/run.mjs`): at most 8 re-crossings a world; under a mile of
road in a river; every crossing has something built at it, and what is built is what
its traffic explains; imperial roads turn under 9 degrees a mile and other roads over
12; lanes bend, keep out of water, end on a way, and never wade a river over 45 m.

**Known limits.**
- The land is gentle at this scale (95% of road has a grade under 2.5%), so roads seldom
  have to zig-zag; they follow valleys and swells rather than contour lines on cliffs.
- Hex and town maps still roughen their ground with relief of their own, stronger than
  the map's shading shows. Lanes and roads use the shared ground; villages are sited,
  and town streets laid, on the rougher private one.
- A lane only knows its own hex and the lanes handed over its edge, so a village cut
  off by a great river has its own ferry even if the next hex has a bridge.
- Traffic is counted between a road's two ends and from the places it serves; long
  journeys through several towns are not followed.
- River towns: which bank a town stands on is chosen before the roads, so a busy road
  may need a crossing at the town that a town on the other bank would not.

**Rivers.** Today: stream-power erosion and flow accumulation; a river wherever flow
passes a threshold; width grows with the square root of flow.
- Width already follows the classic hydraulic geometry (Leopold and Maddock 1953:
  width grows about as flow^0.5, depth as flow^0.4). Add depth, and use it for fords.
- Meanders: one full bend is about 10 to 14 channel widths long (about 11 on average).
  Rivers meander (sinuosity 1.5 or more) on flat, low-gradient floodplains, run
  straighter in steep valleys, and braid where gradient and sediment are high. Use a
  sine-generated curve sized to the river's width at the hex and town levels.
- Stream order (Strahler) to decide which rivers are named and which show at each zoom.

## 10b. Docks, landings and ferries *(built 9 December 2026)*

**What was wrong.** The test world had no pier, wharf or boat anywhere. Measured, in
that one world:

- Of 248 hexes called coastal, 123 had no sea in them. A hex was coastal if the hex
  next door was sea, and the waterline could be miles past the edge. Both "coastal"
  towns stood in the middle of their hexes, seven miles or more from the water, and
  were still said to live on fish from the sea. Lakes had the same fault: a hex next
  to a lake hex was beside the lake, wherever the shore was.
- Lake towns stood on a bank above their lake and built nothing near it. The town's
  ground took all water to lie at sea level, so a lake 82 m up was drawn as a pit
  82 m deep and its shore was too steep to build on.
- Sea towns that did reach the water got seven piers whatever their size, and nothing
  else. Lake towns got a bare quay. River towns got nothing. Villages got nothing.
- Every road over a river was drawn as a bridge on the town map, even where the
  country map showed a ferry or a ford (7 of the 24 places that stand at a crossing).

**The rules now.**

1. *Coast means the shore is here.* A hex is coastal when four square miles or more
   of sea lie inside it (three cells of the terrain grid), and beside a lake when the
   same is true of a fresh lake, or it holds a tarn big enough to build by. A place
   on the sea or a lake stands 72 to 200 m back from the waterline, by its size, so
   its landing is part of it.
2. *Boat water.* Each place knows what water it can put a boat on (`s.harbour`): the
   sea or a lake within reach, or else a river wide enough. Reach is 150 m or 2.2
   times the place's radius for a village, and one and a half radii plus 80 m for a
   town, which will build a quarter round its quay. A river carries small boats at
   15 m wide and barges at 30 m; hill rivers count only at 30 m, and mountain
   torrents not at all. These widths are our own round numbers, not measurements.
3. *What is built* (`js/places/city.js`, the waterfront, laid out before the streets):

   | | On the sea | On a lake | On a river |
   | --- | --- | --- | --- |
   | Town or city | A quay along the waterfront and one pier for every 1,100 people (1 to 9), each 26 to 48 m long. The quay is stone in a city, or in a sea town of 3,000. Fishing boats along the piers, a ship at the end of some. | A quay and one jetty for every 1,600 people (1 to 5), 14 to 29 m long. | A wharf along the bank, one metre for every 30 people (24 to 240 m; a little over half that on a river under 30 m). It lies below the bridge, because a masted boat cannot pass one. Barges tie up along it; a river 60 m wide has jetties as well. |
   | Village of 110 or more | Boats drawn up on the beach, one for every 55 people (more where fish is the living), and a jetty 10 to 16 m long. | The same. | A landing stage 8 to 14 m long (from 60 people) and one boat for every 90. |
   | Smaller | A boat or two on the shore. | The same. | A skiff tied to the bank, six times in ten. |

   A harbour of a thousand people, or a wharf on a barge river with 1,500, has a
   boatyard: the building of its docks nearest the water, with a slip and a hull on
   it. A city has two.
4. *The docks quarter.* A river wharf is one of the things a town grows round, like
   a market or a temple: it has its own small core of warehouses, fishmongers and
   taverns, a street along the quay, and a street to the rest of the town. Ground on
   the waterfront is built on first, and is built on though it floods. A town's wall
   is left open along its harbour. A planned city keeps its square, with its wharf
   outside the wall and a road from the quay to the nearest gate.
5. *Ferries and fords.* The town map shows what the country map shows: a ferry is a
   rope from bank to bank with a stage at each end and the ferry boat; a ford is a
   line of stones through the water. Where the road itself has no bridge, no side
   street has one either.
6. *At a river's mouth* the harbour stands on the open shore beside it, and the sea
   is drawn over the river's end.

**What had to change underneath.**

- The hex map now gives water its own height (a lake lies at the lake's level), and
  the hex's own bumps fade out over the last 130 m before a shore.
- A tarn's edge was a step in the water map, so a town sampling it every 25 m put
  the shore up to 25 m out, and houses stood in the tarn. It is a slope now.
- A new world showed three roads sharing 600 yards of a river's outside bend. A
  step of the road search between two dry points could clip a bend without crossing
  the river's middle; such a step is now refused, and the road builder follows the
  river's line twice as closely.

**After, in the four test worlds** (towns and villages the world names, plus about
50 hex villages and farms a world):

| | test | dune | amber-oak-3 | x |
| --- | --- | --- | --- | --- |
| Places with boat water: sea, lake, river | 4, 4, 49 | 6, 5, 33 | 6, 1, 33 | 9, 2, 40 |
| Harbours (sea or lake towns) | 4 | 4 | 2 | 4 |
| River wharves | 16 | 11 | 12 | 14 |
| Village landings and stages | 34 | 29 | 24 | 36 |
| Piers and jetties | 23 | 25 | 21 | 36 |
| Boats | 250 | 217 | 186 | 253 |
| Ferries shown on town maps | 7 | 5 | 6 | 11 |
| Boatyards | 20 | 19 | 12 | 19 |

**Checks added** (`tests/run.mjs`): a coastal hex has sea in it; a place on the coast
or a lake stands within reach of its water unless a river drew it away; a town with
boat water has a harbour or a wharf, and a village of 110 or more keeps boats; every
pier runs from the shore out over water; every boat floats, or lies on dry ground;
nothing is built on a pier or a boat, and none overlap; no street bridges a river
that the road crosses by ferry or ford, and the ferry is on the map.

**Known limits.**
- A river is judged by its width alone. There are no falls, shallows or tides, so a
  wide river is boat water from source to sea.
- Docks do not yet earn anything. A port is no richer than an inland town, no ships
  run between ports, and goods do not come cheaper by water.
- A harbour is put on the shore nearest the old heart of the town. Nothing looks for
  a sheltered cove, and there are no moles, sea walls or lighthouses.
- About half of every coastline lies in hexes that are mostly sea, and nobody can
  settle those, so the shore is emptier than it should be.
- Civilisation holds the middle of the continent (section 3), so a world has only a
  handful of sea ports; most docks are on rivers.
- On the colour map at its closest zoom the ground is drawn from coarse tiles, and
  the shore under a port is a blurred dark band. (The ink map draws the shore as a pen
  line at every zoom: section 10c.)

## 10c. The map in ink *(built 9 December 2026)*

**What was asked.** A map in one colour: black ink on bleached parchment, with the
kinds of land told apart by drawn symbols (trees, bushes, grass, snow, mountains,
peaks, swamp, beach sand, desert sand) and not by colour.

**What it is now.** Ink is the map at every level. The older map in atlas colours is
kept as it was behind one switch at the top of the map layers (then "In colour, not in
ink"; since 10i, "Painted in full, not ink and wash"); the choice is remembered in the
browser. Nothing about how a world is built
changed, so a seed gives the same world in either style and saved worlds stay good.

**The sheet.**

- *Paper* is a warm off-white (246, 241, 229), mottled a little so that it is not
  flat, with a fine grain added pixel by pixel. (The grain also stops the slow
  mottling from showing as bands when a tile is stretched.)
- *Ink* is one near-black (24, 20, 16): full strength for lines, thinned with paper
  for washes. Nothing on the map has a hue of its own. *(No longer so: 10i gave the
  map washes and coloured inks.)*
- *Water* is the paper under a one-in-ten wash of ink. *(Since 10i, a blue wash.)*
- *Unmapped land* is the sheet left unbleached, a shade darker and warmer
  (236, 227, 206). The band where the known world gives out is hatched with slanting
  pen strokes.

**Water.**

- The shore is a firm pen line. On the water side three finer lines follow it out,
  each fainter than the last, at about 1.3, 2.7 and 4.4 miles: the water lining of
  an engraved map.
- From far off the shore and its lines are taken from the terrain grid. Close up
  they are traced again from the same water the tiles are painted from (`makeWater`),
  a piece at a time as it comes into view. So the shore is a clean pen line right down
  to the streets of a port, where the colour map has a blur.
- A river is a pen line, heavier the more water it carries, and stops exactly at the
  shore of the sea or lake it runs into. A river wide enough on the page to have two
  banks is drawn as both, with the water tint between them, open to the sea at its
  mouth.

**The land: one symbol for each kind.** The kind of land at a spot comes from the same
height, rain and warmth the colour map paints from (`cellBiome`), so the two styles
never disagree about where the forest ends.

| Land | Symbol | Where |
| --- | --- | --- |
| Forest | a clump of round-headed trees | rain above 0.55 |
| Fir forest | a clump of firs | forest where it is cold (warmth under 0.3) |
| Jungle | palms | forest where it is hot and very wet |
| Grassland | tufts of grass, a bush now and then | rain above 0.38 |
| Dry plains | bushes and tufts, thinly | drier than grassland |
| Swamp | reeds standing on a water line | very wet, low ground |
| Desert | dots of sand, and dunes | rain under 0.3, and hot |
| Beach | fine dots along the shore | low, warm ground at the water's edge |
| Salt flats | dots and small cracks | the dry bed round a salt lake |
| Hills | a rounded hump, shaded on one side | height above 0.38 |
| Mountains | a peak with a shaded side, two together where higher | height above 0.62 |
| Snow peaks | taller peaks with a snow line | height above 0.85, or above 0.62 and cold |
| Tundra | a tuft and dots, with snow stars | cold ground below the mountains |
| Snow, bare rock | small stars; a small jagged mark | high ground, seen close up |

Mixed country comes out mixed: woods on the hills, firs on the lower slopes of a
range, scrub among the grass.

**Where the symbols stand.**

1. *A grid fixed to the world.* Spots stand one to a cell of a square grid, the cell
   being a power of two in map units, chosen so that spots are 11 to 22 pixels apart
   on the screen. Each spot's place in its cell, and which of a symbol's few
   drawings it gets, come from a hash of the cell, so the map is the same every time.
2. *Zooming in only adds.* A cell of the next finer grid takes its parent's spot if
   that spot lies inside it, and a spot of its own if not. So no tree moves or goes
   away as you zoom in: new ones come up between those already there, a few at a
   time and not all at once.
3. *A mountain stands for a mountain.* Each kind has a closest spacing (a peak 2.6
   map units, a mountain 1.6, a hill 0.8, a dune 0.6). Nearer than that the great
   symbols stop multiplying, and the ground between them is filled with what really
   lies there: rock, snow, firs, scrub.
4. *Nearer covers farther.* Symbols are drawn from the top of the page down, each
   with paper inside its outline, so a peak in front hides the foot of the one behind.
5. *Not everywhere.* No symbol stands on water, inside a town, or on land known only
   by rumour.

**Lines and marks.**

- Water and roads are told apart by one rule: *an unbroken single line is water* (a
  river or a shore), and no road is drawn that way. A double line is an imperial
  road still kept up, a dotted line one that has grassed over, a heavy broken line a
  main road, a light broken line a track. (Main roads were first drawn as one firm
  stroke, and a great river beside one could not be told from it.)
- Crossings: a bridge is two short strokes with paper between, a ford a row of dots,
  a ferry a dashed line from bank to bank.
- Borders: a long stroke and a dot for a realm, with a grey wash along the inside; a
  line of dots for a province; a finer dotted line where maps give way to hearsay.
- Places: a star in a ring for a capital, a square for a city, a ring with a dot for
  a town, a dot for a village, a tower for a fort. Names are ink with a halo of paper.

**Close up.** A field is a plot of clear paper with a pen line round it and the
furrows of the plough along it. Farms and village houses are solid blocks. A town seen
from the country is its buildings in solid ink with the main streets left as paper;
closer, each building is outlined, and the roads of the country stay pen lines up to
the edge of the town, where its streets begin.

**Town maps and floor plans.** These are not drawn a second time. The same drawing
runs with the pen turned to ink (`inkPen` in `js/render/ink.js`): every colour the
drawing asks for is turned into a tone of the one ink by how light it is.

- Dark colours become ink and light ones paper.
- Greens (grass, leaves) come out almost paper, and blues come out as the water tint.
- A dark colour used for a *line* becomes full ink, so outlines stay sharp while the
  fills stay pale.
- Shop signs are painted once each to a small picture and toned the same way.
- The yellow ring round what you have chosen, the route, and the home-town overlays
  keep their colour: they are marks made on the map, not part of it.

**Speed.** A broken or dotted line costs by its length, on the page or off it, and
close up nearly all of every road and border is off it. In ink there are many more
such lines than in colour, and at the closest zoom the ink map took about three times
as long to draw as the colour one. Now only the borders of hexes in view are drawn,
and only the stretch of a road that is in view, begun at its own place in the dash
pattern so the dashes stay put as the map moves. The two styles now draw equally fast.

**Three old faults found on the way** (both styles had them).

- The ring round a place's symbol was sized in map units, not pixels, so on zooming
  in it swelled until the symbol was a black disc. It is a pen line of one width now.
- The map kept the town plans of only five places, whatever was on the page. Close up
  near a capital more than five villages are in view at once, so each one built pushed
  out another still showing, and the map went on building and redrawing them for as
  long as it sat there (about six redraws a second, measured with nothing touched).
  Now every place in view is kept, with the town being walked and the five others
  most lately used; the hexes of the close-up map follow the same rule. The map comes
  to rest.
- A link to a building wrote the town's address first and the building's a moment
  later. A reload between the two opened the town and lost the building. The address
  is now written once, by the last step.

**Known limits.**

- Fields are drawn over the symbols, so a tree that stands across the edge of a field
  is cut by it.
- The kingdoms and peoples tints are still colours when switched on, laid over the
  ink like hand tinting. They are not yet hatchings.
- A town map in ink is the colour drawing toned down: roofs are grey washes, not
  hatched, and nothing was redrawn for the pen. *(Since 10i the washes keep part of
  their colour.)*
- The symbols do not follow the lie of the land. A range is a scatter of peaks, with
  no ridge line joining them, and a wood has no drawn edge.
- Sea depth, which the colour map shows by shade, is not shown in ink beyond the
  three lines along the shore. *(Since 10i the blue wash deepens out to sea.)*

## 10d. Tables and traits: peoples, styles, faiths and walls *(built 11 December 2026)*

**What was asked.** Better town walls, with something drawn where a wall meets water,
and walls of different stuff (mud brick, stone, timber). Ten or twelve "texture packs"
given out by place and culture, so that crossing the map feels like crossing cultures.
A temple type tied to a religion when a world is made, but not the same one in the next
world. Far more cultures and sub-cultures than one map can show. Naming as part of a
culture (section 10e). And two rules for all of it: nothing hard-coded (the tables are
data, as the old Python generator read its XML: "the name Wealdmen isn't always a
charcoal burner"), and nothing purely random either (a draw inherits from what is
already known: "no coconut palm orchards in a cold dry mountain village").

**The tables.** Everything below is data in `/data`, read when the page starts
(`js/gen/tables.js`). An entry has a `key`, a `weight` and a `desc`, as the Python
generator's rows did, plus whatever fields its table needs. To change the world, edit a
table; to add a people's name, a way of life, a crop, a temple or a wall, add an entry.

| File | Entries | What an entry is |
|---|---|---|
| `hearts.json` and eleven more | | What peoples are made of: section 10ag |
| `people_names.json` | 77 | What a people may be called ("River {kin}", "Wealdmen", "People of the Bend"), and the land or the way of life the name asks for |
| `ways.json` | 50 | A way of life: the "about" of a people, the land it needs, and the traits it gives (herding, seafaring, trading, masonry ...) |
| `styles.json` | 12 | A style pack: walls, roofs, roof forms and textures, yards, the walls and towers its builders favour |
| `faiths.json` | 12 | A kind of faith, with the temple forms it may take and its wayside shrine |
| `temples.json` | 14 | A temple form: its plan, its name, what it likes to be built of |
| `walls.json` | 5 | A town-wall material: when it is chosen, how thick, how it is drawn |
| `naming.json` | 12 | A habit of naming (section 10e) |
| `naming_kinds.json` | 18 | Which list of patterns each kind of building is named from |
| `produce.json` | 34 | What the land yields: crops, herds, timber, fish, ores, each with the land it needs |
| `fsg.json` | 20 tables | The settlement tables of the Python generator: wealth, government, kinds of district, tavern menus, background flavour |
| `defences.json` | 5 | Open, toll bars, citadel, wall, two walls: what shifts the odds of each (10f) |
| `economies.json` | 5 | How people pay (10g) |
| `strangers.json` | 5 | Where a stranger may sleep (10h) |
| `establishments.json` | 16 | People needed to keep one tavern, inn, bakery, shop ..., by family and economy (10h) |
| `shops.json` | 41 | Kinds of shop: stock, prices, numbers, who has them (10h) |

**The rule of every draw** (`js/gen/traits.js`). What is known about a place is a set of
traits, some with amounts. The land gives the first (cold, warm, hot, wet, dry, desert,
forest, grass, hills, high, mountain, swamp, river, coast, lake). Each choice made adds
more: the family (`kin:hearth`), the way of life (`herding`, `nomad`, `seafaring`,
`trading`, `masonry`, `irrigation` ...), the style pack (`build:timber`, `build:stone`,
`build:mud`, `build:brick`, `build:tent`, and its roof), the faith, and at a town what
is near (`wood-near`, `stone-near`, `clay-near`), how rich it is, and what it makes.
An entry of any table can then say:

- `needs`: traits that must be there (a list inside the list means any one of them);
- `not`: traits that must not be;
- `likes`: traits that make it likelier, by how much;
- `gives`: what choosing it adds to what is known.

A trait counts as there from a quarter of its full amount. Among the entries allowed,
the chance of each is its weight, raised by what it likes. So a later choice inherits
every earlier one. Dates need warmth, dry country and water; coconuts a hot wet shore;
rice warmth and water; reindeer and furs the cold. Palm wine and fish in coconut are on
a tavern's board only where palms grow. A tent town needs a nomad people. A temple hall
of timber is not raised by tent-dwellers or in a desert, and a sea-god has no temple
inland. If nothing in a table is allowed the whole table is offered, so no draw fails.

**Kins and peoples** (`js/gen/kin.js`, `js/gen/culture.js`). A *kin* is a language and a
heart, made for the world (section 10ag; there used to be twelve fixed families here). A
*people* is what a traveller meets:

1. A world holds four or five kins, each made for the country of one of its provinces.
2. Each realm is ruled by the kin in the world that suits its capital best (with some
   luck, and less chance for a kin that rules already).
3. A people of that kin is made for the land: a way of life the land allows, then a name
   that fits both. Neither is used twice in a world. A name and a way of life must be
   about the same country (no "Coast" people of upland millet farmers), and a name that
   implies a way of life asks for it in the table (Horse peoples ride; Boat peoples fish
   or sail).
4. The people takes one of its kin's style packs (the usual one most often, by what the
   land likes), one of the naming habits its heart leans to, a faith, and its own money,
   ranks and manners.
5. Each province is settled by the ruling people near the capital, by another people of
   the kin where the land is different, or, far from the capital, by a subject people of
   another kin.

**What the land yields** (`produce.json`, `js/gen/land.js`). A village's two kinds of
produce are drawn by the same rule from thirty-four: grain, rice, millet, cattle,
sheep, goats, pigs, horses, camels, reindeer, apples, grapes, olives, dates, coconuts,
cotton, flax, tea, spices, honey; timber, charcoal, game, furs, pitch; fish, salt,
eels; iron, copper, stone, rock salt, peat, clay. Each entry also lists the homes of
those who live by it, and whether it is milled, brewed, dug from a pit or fished from
boats, so the village's buildings, its mill, its minehead and its jetty follow from the
table. A quarry, a timber camp or a clay pit puts that stuff near for the town's
builders.

**Style packs** (`styles.json`, `js/gen/styles.js`, `js/render/roofs.js`). Twelve ways
of building, each with its roof colours, roof forms (gable, hip, flat, upturned eaves,
cone, tent), textures and yards:

| Pack | Looks like | Where |
|---|---|---|
| Timber and thatch | wattle walls, steep straw roofs | not desert; wet, wooded or grassy |
| Field stone and turf | low thick walls, turf roofs | cold, hills |
| Logs and shingle | notched logs, tall wooden roofs | cold forest |
| Stone and slate | grey stone, slate roofs, chimneys | hills |
| Timber frame and clay tile | black frames, white plaster, red tile | wet, wooded, rivers |
| Whitewash and pantile | low terracotta roofs | warm coasts |
| Mud brick and flat roofs | mud plaster, flat roofs to sleep on | dry, desert |
| Limewash and terraces | white cubes stepping up a slope | warm, dry, coasts |
| Grey tile and courtyards | halls round a court, upturned eaves | rivers, wet |
| Felt and lattice | round tents | a nomad people on grass, dry or cold land |
| Fired brick and terracotta | brick, carved doors, verandas | warm rivers |
| Stilts and palm thatch | houses on posts | wet, swamp or coast; warm |

A people has its pack; a province may drift to a neighbouring pack of the same family
where the land is different, and has its own slight tint of roof colour and its own
favourite roof form. A town is built in its province's pack; buildings of a minority
people in the town are in theirs; an old imperial quarter keeps the empire's.

**Faiths and temples** (`faiths.json`, `temples.json`, `js/gen/faith.js`). Each family
in a world holds one faith: one of twelve kinds (a court of gods, the thousand spirits,
the ancestors, the sky, the undying flame, the one god, the way, the mysteries, the
sun, the honoured dead, the tide, the star-readers), drawn by what the family's peoples
are (a sea faith needs a coast; the sky faith likes the grass and the nomad). The faith
then takes a temple form, from the forms its kind allows and by what its people build
with: stone circle, sacred grove, temple hall, domed temple, relic mound, pagoda,
temple tower, colonnaded temple, basilica, minster, round temple, step pyramid, gateway
temple, court temple. So the Sun Cult builds step pyramids in one world and gateway
temples in another, and every temple of that faith in that world has the same shape.
Where a family has several peoples, one may break away as a sect with a form of its
own. Wayside shrines follow the faith too (a cairn, a spirit house, a chapel).

**Town walls** (`walls.json`, `js/places/walls.js`, `js/render/walls.js`).

- *What it is built of.* Stone, fired brick, mud brick, rammed earth or timber. The
  chance of each is the builders' habit (their pack's) times what the place offers:
  stone where there are hills or a quarry near and the town is rich; brick where there
  is clay and money; mud brick where it is dry; an earth rampart where there is little
  else; a palisade where there is forest and not much money, never in a desert.
- *Where it runs.* Round the dense core, straight from tower to tower. The line is
  first moved out round any house it would run through, if the house is near, and
  never cuts inside what it was drawn round. Whatever still stands on the line (a few
  houses in a hundred, with their pens and trees) was cleared when the wall went up:
  a strip is kept free on both sides. The town's great buildings stay.
- *Towers.* At real corners, at each bank of a river, at the shore, and between,
  spaced by the material (a palisade's platforms far apart, a mud wall's towers
  close). Round, half-round, square or bastions by the builders' fashion; timber
  platforms on a palisade or a rampart. None crowds a gatehouse.
- *Gates.* Where the main streets go out: twin towers, one gate tower, a barbican, two
  great pylons, or a timber gate, by fashion and material. Each has a name (10e).
- *Water.* A river up to 46 m wide is crossed on arches, with pointed piers in the
  stream and a grating in each arch, between two bank towers: a water gate. A wider
  one is closed by a chain or a boom of logs on floats between the towers. A palisade
  is carried across on piles, with a gap for boats closed by a floating log. At the
  sea or a lake the town lies open to its harbour, and each end of the wall runs down
  to the water and ends in a tower at its edge.
- *How it is drawn.* Stone and brick as a band with battlements; mud brick as a thick
  band with buttresses; an earth rampart as hachures down both slopes with a
  breastwork along the top and its ditch outside; a palisade as a row of posts on a
  bank, with its ditch. In ink a wall is the heaviest thing in a town, and what it is
  made of can be read without colour (stone dark, brick lighter, mud pale, earth
  hachured, timber dotted). From far off any wall is a firm line with dots for towers.
  The map key shows each kind, drawn by the same code.

**Still written in the code, not in tables.** Building types and what each ward holds
(`places/types.js`), jobs and patrons (`rules/jobs.js`), and the land classes
themselves. (Shops moved to a table with section 10h.) They can move to tables
under the same rule when wanted.

**Known limit.** Different browsers round a few numbers differently in the last place
(sines and the like). Now and then that tips a close decision, so the same seed can
give a town a few houses different, or with or without a wall, on another browser. The
world map has not been seen to differ. Curing it means replacing the browser's own
arithmetic for those functions everywhere a world is built.

## 10e. How things are named *(research, and built 11 December 2026)*

**What was asked.** "Part of the culture is how things get named. Some would name a park
after a person, maybe another culture would name a college after a god, but no one
would ever name a building like 'bards guild'. It might be the Smith estate, or Loki
grounds. Maybe the Eagle Roost, or Cityview Tower." And: even a guild house that holds
a bards' guild "would still seem more likely to just be called a guilds house".

**What real names do.**

- A building is nearly always known by *who* (owner, founder, patron, god) or *where*
  (what it stands by, where its road leads), seldom by a description of who uses it. A
  town's one guild house is "the Guildhall".
- Before houses had numbers, which came in the eighteenth century, town houses in
  Europe were known by a name and a painted or carved sign: the Golden Lion, the Three
  Kings. Inns kept the habit.
- In the Near East a building carries the name of whoever endowed it, or a poet's
  count of its glories (forty columns, eight paradises).
- In China names are chosen to be lucky (halls of harmony, gates of lasting peace) or
  for a view; and a merchants' lodge is named for the home province of the merchants
  who built it.
- In Greece and Rome public buildings bear the name of the family that gave them, or
  of a god. In India the god, or the queen or prince who gave the work; forts by their
  colour.
- In Japan a shop takes a house-name, often the founder's home province with "-ya".
- City gates almost everywhere are named for where the road goes, or for what stands
  beside them.
- Quarters are named for a trade (Tanners' Row, Potters' Quarter), for what stands
  there, for a founding family, for a god's house, or for the side of town.

**The habits** (`naming.json`, `js/gen/naming.js`). A family knows a few habits and a
people takes one, so two peoples of one language can still name things differently.

| Habit | Known to | Some names it gives |
|---|---|---|
| Owner | Hearthfolk, Borovan | Tegid Hall · Bryn the Baker · Rhys's Brewery · the Guildhall · Northgate · Tanners' Row |
| Patron | Qasrani, Iteran, Varuni, Wagari | Garden of Farid · Forty Columns · Baker of Leyla · Gate of Victories · Quarter of the Weavers |
| Fortune | Liang, Akitsu | Hall of Lasting Harmony · River-Viewing Tower · Gate of Heavenly Peace · Ward of Bright Prosperity |
| Colour and beast | Tengri, Tawani, Wagari, Hearthfolk, Qasrani (herders and riders only) | White Mare Camp · Batu's Great Tent · the Grey Gate · Blue Wolf Camp |
| Donor | Thalassan, Qasrani, Varuni | Stoa of Kleon · House of the Dolphin · At the Sign of the Owl · Potters' Quarter |
| Giver | Varuni, Qasrani, Iteran | Palace of Winds · the Queen's Stepwell · the Red Fort · Vikram's Bazaar |
| Plain | Borovan, Hearthfolk, Akitsu, Tengri, Tawani | the Old Kremlin · Granary Gate · the Kilns · New Town |
| House of | Iteran, Tollani | House of the god · Estate of Senmut · "Hathera Is Satisfied" · District of the Scribes |
| Houses | Tollani, Tawani | House of the Eagles · Gate of the Jaguar · Place of Reeds |
| Lineage | Wagari, Tengri | Kondeh Compound · Kondeh Quarter · the Great temple, plainly |
| Home province | Akitsu | a shop called after another town with "-ya" · Villa of Pure Water · Smiths' Town |
| Made of | Tawani, Tollani | the Condor's Perch · the Golden Enclosure · Upper and Lower halves of a town |

A habit is a list of patterns for each kind of thing: manor, keep, guildhall, temple,
shrine, shop, craft, mill, store, waterworks, gate, farm, estate, district. A pattern
is a phrase with gaps: the owner's given name or family, a god, an emblem or a colour
from the family's own lists, the people's word for the kind of building, the trade,
the town, where the gate's road goes, a compass point, another town, and the habit's
own word lists (virtues, views, numbers and things, praises). Only patterns whose every
gap can be filled are offered, so a gate with no road to name it after is not
"somewhere Gate".

**Rules that hold for every habit.**

- A guild house is "the Guildhall" (or the people's word for it: the Stoa, the
  Merchants' Khan, the House of Scribes), never named for the trade inside.
- A shop is its keeper: "Parisa the Baker" where the kind names a person, "Parisa's
  Brewery" where it names a place.
- Ordinary houses have no name of their own: they are somebody's house.
- No two notable buildings in a town share a name; a second is the New one, the Lower
  or the Little.
- A temple's kind-word is its faith's (Fire Temple, Minster, Sun Pyramid), any other
  building's is its people's (Kremlin, Citadel, Yamen).
- A gate is most often named for the town its road leads to.
- A quarter is named for the trades and places that its kind of district has
  (`fsg.json`), a founder, a god, or its side of town, in the people's habit, with the
  people's word for a quarter (Row, End, Ward, Bazaar, Camp, Town, District). The old
  table of invented district names is gone.
- A surname that has a man's and a woman's form (son of Koli, daughter of Koli;
  Borisov, Borisova) follows the given name; as the name of a house it is plain.
- Places can be named after people where the family does that (`eponym`).

## 10f. Who has a wall, and how many *(research, and built 11 December 2026)*

**What was asked.** "Find percentages of historic places that would have had a wall and
why and apply that logic. It is okay to have a randomization: just because a town meets
the criteria for having a wall, or multiple walls as the city grew, doesn't mean it
should have walls. There should always be some randomization in everything."

**What the record says.**

- *England and Wales.* Walls were the exception. Counting earthworks and bare gates as
  defences, no more than about a quarter of English towns and a third of Welsh ones were
  defended, and fewer in Scotland (Creighton and Higham, *Medieval Town Walls*). Of
  England's 249 chartered towns, 108 were walled by 1520. Large English towns also
  lacked the rings within rings of Bruges, Cologne or Paris: London stayed inside its
  Roman wall.
- *Why there, and not elsewhere.* Walls cost a great deal. From the 1220s English towns
  paid for them with murage, a toll on goods coming in, granted by the Crown, which
  also had to nag boroughs to keep them up; in peace they were let go. Grants cluster
  where the danger was (the Welsh border), and some were for extending a wall round
  suburbs. By the late Middle Ages a wall and its gatehouses were as much civic pride
  and a place to take tolls as a defence.
- *China.* The word for a city and for its wall is the same. About 80% of cities were
  walled in the fifteenth century and 95% in the sixteenth; the Mongols had torn many
  down before that. Walls were bigger where the jurisdiction was more populous and
  stronger on the frontier, and a new, larger wall was often built when suburbs grew.
- *Japan.* In a castle town only the lord's castle was fortified; the townspeople's
  quarters lay open, and were thought of as part of the castle's outworks. A few towns
  (Sakai) had a moat and bank, and some later castle towns were given an outer line.
- *Italy and the great continental cities.* Florence counts up to six circuits, Milan
  and Bologna several: each time the town outgrew a wall it built another.
- *Mesoamerica and the Andes.* Town walls were unusual (Mayapan's is the famous one,
  and it also controlled who and what came in); defence was a hilltop stronghold or a
  walled precinct.

**How it is applied** (`data/defences.json`, each kin's shares, from
`homes.json` and `hearts.json`, `civicsOf` in `js/gen/styles.js`). A place has one of five things:
nothing; bars and a ditch (gates where tolls are taken, and no wall); a citadel alone
with the town open below it; a town wall; or an old wall inside a newer one.

1. *The family's habit.* Each family has, for its capitals, cities, towns and
   villages, the share that had a wall, a citadel alone, or bars only. These are the
   historical shares, set by hand from the above and from general reading:

   | Family | Walled capitals / cities / towns / villages | Citadel alone (towns) | Bars only (towns) |
   |---|---|---|---|
   | Hearthfolk | 85 / 65 / 28 / 1 % | 20% | 17% |
   | Borovan | 88 / 75 / 45 / 4 % | 40% | 3% |
   | Thalassan | 95 / 90 / 70 / 3 % | 8% | 7% |
   | Qasrani | 95 / 90 / 68 / 15 % | 12% | 5% |
   | Iteran | 65 / 50 / 25 / 3 % | 18% | 5% |
   | Wagari | 85 / 75 / 45 / 10 % | 10% | 8% |
   | Tengri | 40 / 22 / 8 / 0 % | 10% | 3% |
   | Varuni | 85 / 65 / 30 / 2 % | 22% | 6% |
   | Liang | 97 / 95 / 78 / 5 % | 2% | 6% |
   | Akitsu | 15 / 10 / 4 / 1 % | 40% | 6% |
   | Tollani | 22 / 14 / 5 / 0 % | 15% | 3% |
   | Tawani | 12 / 8 / 3 / 0 % | 10% | 2% |

2. *The place's situation* shifts those odds: a border with another realm, the unclaimed
   wild next door, a weak realm, wealth, age and being a seat of government all make a
   wall likelier; the peaceful interior of a strong realm makes it less likely, and makes
   toll bars likelier where there is trade.
3. *Then the dice.* The result is drawn, so a rich old border town may still lie open
   and a sleepy one may have a wall its grandfathers paid for.
4. *A second wall.* A walled town may have outgrown its first wall: about one capital
   in four, one city in seven and one town in thirty, more often if it is old and rich.
   The old wall still stands round the old town, of whatever the town could afford when
   it was smaller, with houses built up against it; the new one takes in the suburbs.
5. Forts are always walled. Boom towns, estates, mining camps and hamlets never are. A
   village may be (the fortified villages of the dry lands, a stockade on a frontier).

## 10g. How people pay: five economies *(research, and built 11 December 2026)*

**What was asked.** Different economic cultures. A rural settler seldom has cash, and
may go seasons producing only enough to live on, with a little over for trade among
friends and family. Not every economy runs on money: a small place can keep in its
head who owes whom ("if you gave your neighbour an elk hide you might just expect a
few baskets of apples when the fruit was ripe"). But this should be rare, and no empire
is built on it: "armies need treasure, while a 200 person fishing community on a
remote island might not."

**What the record says.**

- *Barter was never the base.* Anthropologists have found no society that ran on plain
  barter; where there is no money, people deal by credit and gift, and spot exchange is
  for strangers and those nobody trusts (Humphrey; Graeber, *Debt*).
- *Villages ran on credit.* In medieval England credit was basic to ordinary villagers,
  most of it small dealings inside the village, settled from time to time at a
  "reckoning" where the parties agreed what was owed. Coin was short, so even London
  merchants worked on bonds and sales on credit.
- *An empire can run without money, but not without accounts.* The Inca had no money
  and almost no markets: every household owed labour to the state and drew food, tools
  and cloth from state storehouses, all recorded by the keepers. That is the opposite
  of a village's memory: it is a treasury in kind.
- *Goods can be money.* In Mexico cacao beans were small change and standard cotton
  cloaks the larger unit (a turkey hen for 100 beans, an avocado for one, in a price
  list of 1545). Elsewhere cowries, salt, furs, tea bricks, rice and cloth did the same.

**How it is applied** (`data/economies.json`, each family's `treasury` and `money`).

| Economy | Where | How a price is given |
|---|---|---|
| Coin and market | capitals, cities, garrisons, most towns, villages on a road | 3 sp |
| Tally and reckoning | most villages, some towns | 3 sp on the tally (settled after harvest; a stranger gets no tally) |
| Goods as money | peoples that have such goods, most of all in a realm whose treasury is kept in them | 3 cotton cloaks and 50 cacao beans |
| Storehouse and labour-service | realms that run on it (Tawani nearly always, Iteran sometimes) | issued; nothing is for sale, there are no shops and no market |
| Gift and obligation | a few small villages at the end of a track, most often fishers, hunters and herders | a return gift |

- Each realm's treasury is drawn from its ruling family's custom: coin, goods, or
  storehouse. Capitals, cities and forts always pay in one of those three: armies need
  treasure.
- A village is "remote" when it has a single cart track and its market town is a day
  or more away, and "small" at 300 people or fewer. Only a small remote village can
  live by gift, and most do not: about one village in thirty.
- Goods that pass for money are each family's own: squirrel and marten skins and bars
  of silver; cowries, salt bars and gold dust; cacao beans, cotton cloaks and quills of
  gold dust; tea bricks, sheep and horses; rice by the measure and the bale; loaves and
  beer, deben of copper and sacks of grain. Prices everywhere are worked in the game's
  coin and shown in the local money.
- This ties to trust (section 8): credit is for the Known. A stranger in a tally
  village pays in coin or work and pays over the odds; in a gift village he is a guest,
  and owes a gift; under the storehouse he needs an official's token.

## 10h. Houses of business by the numbers, and where strangers sleep *(research, and built 11 December 2026)*

**What was asked.** How many of each kind of building a settlement would really have,
more kinds of building, and cultures that differ: not everybody has inns and taverns
selling ale and cheese; some cities keep foreigners to their own quarter, and some will
not let a stranger through the gate at all, so that the only bed is outside the walls.

**What the record says.**

- *Numbers.* The Paris tax roll of 1292 lists its tradesmen (70 mercers, 70 coopers, 62
  bakers, 58 water carriers, 56 wine sellers, 51 saddlers ...), and S. John Ross's
  "Medieval Demographics Made Easy" turns such counts into the people needed to keep one
  business: a shoemaker to every 150, a tailor 250, a tavern 400, a baker 800, a butcher
  1,200, a blacksmith 1,500, a bathhouse 1,900, an inn 2,000. A village of 400 has a
  fifth of an inn, which is to say one chance in five of having one.
- *Drink.* England in 1577 had about 24,000 alehouses, one to every 142 people; inns
  and taverns were a small, grander fraction. Hungerford that year had one inn, one
  tavern and seven alehouses.
- *Strangers.* Round the Mediterranean the traveller's lodging was the pandocheion,
  then the funduq, then the fondaco: hostel, warehouse and customs post in one, a
  hundred or more in a big trading city, and each foreign nation with its own. Christian
  Valencia made Muslim traders lodge in theirs. At Canton foreigners were held to a
  strip of riverbank outside the city wall, could not enter the city, stayed for the
  season only, and answered to the merchants who housed them.

**How it is applied.**

- *The census* (`data/establishments.json`, in `js/places/city.js`). Each kind of
  house of business has the number of people it takes to keep one, by family and by
  economy: a place to drink to every 150 Hearthfolk, 180 Borovan, 220 Iteran, 300 Liang,
  500 Tollani, 700 Qasrani; no bakery where the staple is rice or maize; a shop to every
  90 people where there is coin and 260 on the tally. A place too small for a whole one
  has that chance of one, so a village may have nowhere to drink. Too many of a kind
  become homes; too few take over houses near the middle.
- *More kinds.* Caravanserais by the gate in the dry trading lands; pilgrims' guest
  houses; the state's way-stations; the strangers' lodge; the foreign merchants' house
  (Funduq, Fondaco, Kontor-like "Steelyard"); schools (Madrasa, Academy, House of Life);
  the common house of a gift village; the feast hall and the rows of numbered
  storehouses under the storehouse economy.
- *Shops* (`data/shops.json`, moved out of the code). Forty-one kinds, each with its
  stock, the people needed to keep one (so cobblers and tailors are everywhere and
  locksmiths are few), the wards it is found in, and who has it at all: no stables or
  saddlers among peoples without horses, tea merchants and carpet weavers only where
  those are made, furriers in the cold, moneychangers only where there is coin.
- *Strangers* (`data/strangers.json`). One of five rules, drawn by people and place:
  lodge at any inn; in the foreign quarter (all the inns are there, with the foreign
  merchants' house); outside the gate (no inn stands inside the walls; a strangers'
  lodge stands outside a gate); as a guest in a house (no inn at all); or at the
  state's way-station, with a pass.

## 10i. Colour on the ink map *(built 11 December 2026)*

**What was asked.** A little more colour on the map, with more of it for water and for
what people built: roads, gates, bridges, houses, villages.

**What it is now.** The ink map (10c) is still a pen drawing, but it has been coloured by
hand, as engraved maps were: thin washes laid over the sheet and a few coloured inks.
Three strengths, by what a thing is:

- *Land* gets a little. The sheet carries a thin wash of the land's own colour, the
  one the painted map gives it from height and climate, without that map's shading:
  sage green lowland, cream upland, grey rock, white where snow lies. Each symbol is
  penned in ink that leans toward its own pigment and washed inside its outline (green
  crowns on the trees, brown hills and mountains, ochre sand). A peak's snow cap is
  left white above its snow line.
- *Water* gets more. Sea and lakes are a clear blue wash that deepens away from the
  shore; rivers, both banks of a great river, and the fine lines that follow the shore
  are in blue ink. The shoreline itself stays black.
- *What is built* gets the most. Roads are red-brown: a double line with a pale
  middle for an imperial road, a heavy broken line for a main road, a light broken
  one for a track, dots for one grown over. Capitals, cities, towns, villages and
  forts are red inside a pen line. A bridge is timber brown; a ford's stones and a
  ferry's line are in the road's ink. Fields are washed in the colour of their crop.
  A farm or a village seen from far off is red houses; a town seen from far off is
  solid blocks in the colour its people roof with, so a tiled town, a thatched one
  and a slated one differ before a single house can be made out.

On a town map the pen (10c) used to turn every colour to grey. It now lets part of each
colour back through: roofs, streets, yards, wharves and boats keep about three fifths
of their hue, grass and leaves a fifth, and all water becomes the one blue wash, so a
town's river meets the country's without a seam. A wall is laid in the colour of its
stuff (grey stone, red brick, sandy mud brick, brown timber, straw-coloured earth),
gatehouses and towers with it. Trees are green rings. Shop signs keep their colours.

A realm's border ribbon, which in ink was the same grey for every realm, is now each
realm's own colour laid thin, as a mapmaker tints the edge of each country.

**One table.** Every colour is in `data/inks.json` and nowhere in the code:

| Entry | What it holds |
|---|---|
| `paper`, `ink`, `unknown` | the sheet, the pen, and the unbleached sheet of unmapped land |
| `water` | the wash at the shore and far out to sea |
| `keep` | how much of its own colour a thing keeps: `land` 0.21, `fields` 0.34, `built` 0.62, `walls` 0.9 |
| `pigments` | the coloured inks and paints (water, road, built, wood, fir, grass, reed, sand, rock, snow, timber) |
| `marks` | which pigment each kind of mark is drawn in (river, shore, road, track, crossing, bridge, place, house, mine, ruin) |
| `symbols` | which pigment tints each land symbol, how far its line leans toward it and how strong the wash inside it is |

To make the whole map paler, lower the numbers under `keep`; to make roads another
colour, change the `road` pigment. The map key takes the same colours (the page reads
them from the table into its style sheet), so key and map cannot fall out of step.

**The rule of the pen.** For any colour asked for: first its tone, as before (how light
it is decides how much paper shows through, so outlines stay dark and roofs become pale
washes); then it takes back `keep` times its own hue. The hue is reckoned from the
sheet's own warmth, in proportion to how much sheet shows through, so cream paint on
the cream sheet stays the sheet and grey paint comes out a little cooler than it. A
pigment mixed with black is an ink for lines; the pigment alone is paint for filling a
small shape; the pigment thinned toward the paper is a wash for a large one.

**Cost.** A close-up tile of the ink map used to be only water and paper. The land's
wash changes slowly, so it is worked out at every fourth pixel and spread between, with
the corner points shared by neighbouring tiles so that they meet without a seam.
Measured in Node on one world (seed `dune`): 10 to 56 ms a tile in ink, against 15 to
165 ms for the same tile fully painted.

**Two old faults found on the way** (both styles had them).

- The line of a realm's border had a least width fixed in map units, not pixels. Zoomed
  in to the villages it swelled into a black band a furlong wide. It is now never more
  than a pen's width; the dotted line where maps give way to hearsay had the same
  fault.
- Where two roads of one kind ran along the same stretch, each was drawn as its own
  broken line, out of step with the other, so the gaps filled and the road read as an
  unbroken line (which on this map means water). A shared stretch is now drawn once.

**Checked.** In the browser at phone size, with no errors: the continent of four seeds
far off and close up; a city with two brick walls, an adobe capital with a mud-brick
wall, a village and its fields; a floor plan; the map key; and the painted map, which
is unchanged. The generation tests and the zoom tests pass. Building a
world is untouched, so a seed gives the same world and saved worlds stay good.

**Known limits.**

- The land is not shaded for relief on the ink map: the wash is flat, and height is
  still told by the symbols.
- On a town map the sea is the one flat wash; only the country map deepens it.
- A main road and a track that share a stretch are both still drawn there.
- Only the kinds of mark listed under `marks` can be given another pigment from the
  table; the colours of roofs, streets and crops are still those of the painted map,
  thinned.

## 10j. The start screen, names that do not pile up, and the last of the tables *(built 11 December 2026)*

**What was asked.** Do the town names. Load the page but not the map: give the reader a
chance to enter a seed first. Never mind how long a world takes to build, but make sure
the progress bar is seen to be working. Finish the tables.

**The start screen.** An address with no seed in it used to build a world at once, the
last one opened or a random one, and a world takes a while. Now it builds nothing. The
page opens on "Choose a world": a box for a seed, a button for a random world, and the
worlds lately opened in this browser, by name. An address that does name a seed (a
shared link, a reload) opens that world as before. The header's seed box still works.

**The progress bar.** Three things keep it alive.

- The longest silence in the build was its very first stretch, about a third of the
  whole, when the continent is shaped and the mountains raised with nothing said. Those
  two passes now report as they go, and the last stage is three, each with its name. The
  longest gap between two reports fell from 3.6 seconds to 0.9 (seed `dune`, in Node on
  one machine), and the number of reports rose from 85 to 173.
- The builder used to speak only when the whole percent changed. It now speaks every
  half a percent and whenever the work in hand changes.
- The bar itself always moves: stripes travel along the part that is done and a light
  passes over the whole track. Both move by transform, which a browser keeps animating
  while the page is busy, so the bar is alive even through one long step.

**Names on the town map.** Every shop sign and name was written where its building
stood, whatever was already there, so a busy street was a heap of letters. Now
everything written is set down in order of how much it matters, and takes its place
only if the place is free: the names of quarters, the roads out, the gates, then each
building's sign by the rank of its kind (the keep before the temple, the inns before the
shops, the larger building first among equals). A building's name tries below it, above
it, and to either side. What finds no room waits for the map to be zoomed in, when the
same signs stand further apart. The great houses are named from farther off than the
rest. The rank of each kind's sign, and whether its name is written at all, are in the
buildings table.

**No two inns of one name.** Once the names could be read, it showed that a town repeated
them: one capital had five inns called The Red Drum. A people has only a few dozen signs
(six adjectives by six nouns, for some) and a capital has ninety inns and taverns. Now a
sign already taken is drawn again, from a stream of its own so that nothing else about
the town changes, and when no free sign turns up the house is known by its keeper
("Nefer's Beer House"), as most alehouses were. In one world (`dune`) the towns with a
repeated name fell from twelve of twenty-four to two, and in those two it is a keeper
with two houses.
Everything else about every town is the same as before (checked: see below).

**The last of the tables.** The rule was that nothing is written into the code (10d).
A good deal still was. It is now in seventeen more tables, thirty-four in all:

| Table | What came out of the code |
|---|---|
| `buildings` | the kinds of building: rooms, keepers, staff, family size, garrison, what each sells, its sign, and the parts it can play when a town is made (`roles`) |
| `wards` | the kinds of quarter and the mix of buildings in each |
| `households` | traits, how people are related, materials and roofs by wealth, troubles, gossip |
| `town_words` | the set names of a town: the Sheriff's Office, mills and cisterns, the Diggings, what a gang is called |
| `land`, `tiers` | kinds of land, people to the square mile, patterns of settlement; sizes of place and their populations |
| `names`, `history`, `realms`, `sites` | the names of a land with no people of its own, how rivers, ranges, lakes, seas, realms, provinces and empires are named, why a town booms, the words a setting is told in |
| `hexcrawl` | reaction bands, encounters on land, sea and lake, features, rumours, weather |
| `trust`, `backgrounds`, `jobs` | how a place takes a company; backgrounds, perks and patrons; every errand a patron hands out |
| `prices`, `minisix` | what wealth does to prices, a western tavern's drinks and beds; the numbers of the rules |
| `paints` | the colours of the painted map (the ink map's were already in `inks`) |

A patron's errands were the hardest to lift out, because each was a few lines of code
choosing where to send the company. An errand is now an entry saying which ways of
choosing a place to try in turn (`far`, `own`, `town`, `near`, `greatTown`, `capital`,
`foreign`, `brewer`, `lacking`, `source`, `home`), what it is called and what the patron
says, with `{p}`, `{t}`, `{letter}`, `{crime}`, `{person}` and the rest filled in as they
are met. The ways of choosing stay in the code; which errand uses which is data.

*What is still code, on purpose:* the rules by which the world is built (how a river
runs, where a town is sited, how a wall goes round), the wording of the page itself
(buttons, help, the panels), and the shapes of the drawing (how a tree or a tower is
penned). Tables hold what the world is made of; code holds how it is put together.

**Checked.**

- *Nothing changed that should not have.* Before any table was moved, everything the
  generators make was fingerprinted for four seeds (`dune`, `x`, `test`, `amber-oak-3`):
  every part of the world, and for seventeen towns in each the buildings, the town's
  plan, a third of the building details, all backgrounds, jobs and trust. After the
  tables were moved every fingerprint was the same. After the inns were renamed, the
  only fingerprints that differed were those that hold building names.
- The generation tests pass on all four seeds, and the zoom tests pass.
- In a phone-sized browser, with no errors: the bare address shows the start screen and
  builds nothing; a seed typed there builds its world, with 85 changes of the bar seen;
  the address then carries the seed; the bare address again lists the world by name, and
  it opens from the list. Two towns were looked at close up for their names.

**Known limits.**

- The start screen lists worlds by a note kept in the browser, not by looking in its
  database: a world the browser has since thrown away is still listed, and is simply
  built again when chosen.
- A name that finds no room is left out until the map is zoomed in; nothing says so.
- Where one keeper has two inns they can still share a name.
- A town map is still built in one go when it is opened, with no bar: a capital takes a
  moment.

## 10k. A town from the air, roads that run into each other, and the page of a book *(built 12 December 2026)*

**What was asked.** Four things, in order:

1. Keep the graphics a map all the way down, until the button to enter a town is pressed;
   then the town's own page is more like a photograph.
2. Make sure the roads blend into each other.
3. Lay the town's page out like a status page: the map to the left, a block of status to
   the right, and all the town's attributes in two columns of text like a Dungeons &
   Dragons book. Do the same when a building is picked, so that going from town to
   building is not jarring.
4. It is fine to paint the roads in several passes to make them merge smoothly and change
   from one to the next naturally.

**The map stays a map.** Zooming in on the continent used to walk into a town by itself
once it was close enough. It no longer does: the map (ink and wash, or painted in full)
is a map at every zoom, down to the farms, and at its closest it says "this is as close
as the map goes: tap a town, then Enter to go in". Only the Enter button opens a town.

**A town from the air.** A town's own page is no longer drawn as a plan. It is the town as
it would look from above on a clear day (`js/render/aerial.js`, every number and colour in
`data/aerial.json`):

- No pen lines. Every painted colour goes through "the air's pen": a little of its colour
  is taken out, it is made a little darker, and what was a dark outline becomes the soft
  edge of a shadow.
- The ground is tinted and mottled. A tint is laid over everything that lies on the
  ground, by the kind of land the town stands on (a town in the sand is not seen through a
  meadow's green), and soft blotches at two sizes and two angles, so that no stretch of
  ground is one flat colour and the blotches never show as a grid.
- Everything that stands up throws a shadow as long as it is high: each building by its
  storeys and roof, towers, the town wall and its towers, trees, bridges on the water. All
  the shadows are one shape, so that where two overlap the ground is no darker.
- A fine grain over the whole, and the corners of the page darkened as a lens darkens
  them.
- The drawn plan is one switch away (map layers, "A town as a drawn plan, not from the
  air"), in ink or painted as the map is.

**Roads that run into each other.** From the air there is one kind of way: beaten earth.
Streets, lanes, squares, the roads in from the country and farm tracks are all that same
earth, at their true widths, and an imperial road is stone laid in it. The country's roads
were made the same widths as the town's ends of them (`countryRoads` in
`data/paints.json`; a track's width is `roads.track` in `data/aerial.json`), so nothing
changes at the edge of town. They are painted together in coats, each coat on a sheet of
its own and laid on at one strength, so that where two ways overlap the coat is no
stronger than along either:

| Coat | What it is |
| --- | --- |
| Verge, wide | Grass worn thin for some metres beside every way: faint, very soft at its edge, and left as grass in patches |
| Verge, narrow | The same close against the way: stronger, less patchy. Between them a way has no edge, only a fading |
| Surface | The earth of every way and every earth square, as one shape with a slightly soft edge |
| Stone | A paved road's stone, a little narrower than the way (earth shows at its sides), soft at its edge and under earth in patches |
| Wear, wide and narrow | The middle of every way trodden paler, in streaks; a square is palest in its middle |

A soft coat is painted on a sheet coarser than the picture, by as much as it is soft, and
stretched back: that is what softens it, and it is quick. Patches are rubbed out of a coat
with a tile of blotches that is fixed to the ground, so they do not swim when the map
moves.

Where ways meet is worked out once for each town and each stretch of country, by finding
what every end of every way runs into (`meetings` in `aerial.js`; the numbers are
`roads.meet` in the table):

- **Into the side of another way.** The corners are rounded: the way opens out into the
  one it joins, by a share of its own width. Its wear sweeps round into the other's wear,
  both ways, as carts turning the corner would leave it.
- **Into a wider or narrower way, end to end.** It widens gradually to meet it.
- **Earth into stone.** The earth is carried on to the stone and thins away along it: the
  stone coat is rubbed out round the meeting place.
- **Into nothing.** A lane or track that ends in the open thins away instead of stopping
  in a round blob. (Not a road that goes on beyond what is drawn, nor one that ends in a
  square.)

Three things that broke the run of a road were mended with it:

- **Gates.** The plan lays a strip of street colour through a gate. From the air nothing
  is laid there: the road itself is seen running between the towers, or is hidden under
  the roof of a gate tower.
- **Bridges.** A bridge was drawn as a slab for each stretch of the street it carried,
  with a seam between them. From the air it is one deck from bank to bank: weathered
  timber (stone where the road is paved), darker at its edges, its shadow on the water,
  the way's wear carried across, and the road's earth trodden on to each end of it. Where
  two streets meet on a bridge it is still one bridge.
- **Squares.** A market, bazaar, quay or keep's yard is earth laid down with the streets;
  a temple's court is paved (`roads.squares` in the table says which is which).

**The picture is kept.** A view from the air costs far more to draw than a plan. In a
phone-sized page in this workspace's browser, dragging the capital's map took 280 to 700
thousandths of a second for each frame from far off and 120 to 180 close up, against 33 to
117 for the drawn plan; the road coats alone were 75 to 100. So the town is drawn once, a
little wider than the page, and kept (`drawCityAir` in `js/ui/main.js`):

- While the map is dragged or zoomed, the kept picture is moved and stretched. When the
  map comes to rest, a fresh one is taken, as a photograph sharpens when the lens stops
  turning. A fresh one is also taken at once if the kept one has been stretched too far or
  left mostly behind.
- Only the ring round the building that has been picked is drawn afresh every time, so
  picking a building costs nothing.
- The picture is taken again when what it shows changes: the layers, the size of the
  page, the villages around the town once they have been built, a typeface arriving.
- Measured the same way afterwards: nine frames in ten at the screen's own rate while
  dragging, with one of 180 to 450 thousandths of a second when the picture is retaken.
  A town page takes two pictures as it opens (the second once the villages around are
  built), none when a building is tapped, one after a zoom, none for a small drag.

**The page of a book.** A town and a building are each laid out as a page
(`layoutSheet` in `js/ui/main.js`, styles at the end of `css/style.css`):

- The map to the left. To its right a block of particulars set out as a rule book sets
  out a creature: the name in small capitals, a line in italics under it, red rules that
  taper, and each short particular as a bold red label and its value. A particular too
  long for the block goes underneath, under "In particular".
- Underneath, everything else in two columns of book type under red headings with a gold
  rule, the first paragraph opening with a great first letter.
- The text is dealt out on to pages. Each page is two columns about as tall as the screen
  shows, so that reading runs down one column and then the next and never from the foot
  of a long column back up to the head of the other. Every block (a paragraph, a table's
  row, an entry in a list) is measured at the width of a column; a section that will not
  fit in what is left of a page is cut there, between two blocks, and carried over under
  the same heading marked "(continued)". A heading is never left at the foot.
- A building's page is one page whether the building is picked out on the town's map or
  gone into: the same block (kept by, quarter, size, storeys, people), the same sections
  (menu, goods for sale, people, trouble). From the street it has "Go inside" and "Back";
  inside it has its floors, at the head of the block. Going from town to building changes
  what the page says and not where anything is.
- The block's buttons stay in sight at its foot however far its lines are scrolled. On a
  narrow screen they say less ("Back") and the map's own buttons are smaller.
- A button in the map's corner gives the map the whole page, and brings the page back.
- The map of the world keeps its own layout: the whole screen, with its panel.

**Two faults found on the way, and mended.**

- The map's box could be held to a stale shape. A canvas has a shape of its own (its
  width to its height), and a box that sizes itself by its contents took that shape: going
  from a town's page back to the world left the map too tall and its panel squeezed. The
  map now fills its box and never sizes it.
- A link straight to a town opened it before the world's map had ever been shown, and
  remembered "where the map was being looked at from" as nowhere; going back to the world
  then showed a blank corner of the map. Nothing is remembered until the map has been
  looked at, and the world then opens fitted to the screen.

**The table.** `data/aerial.json`: `sun` (where shadows fall and how long), `shadow`,
`heights`, `grade` (what the air does to a colour), `ground` (tint by kind of land,
mottling), `roads` (earth, stone, worn and overgrown colours; a track's width; the verge,
stone and wear coats; what is done where ways meet; which squares are earth or paved),
`bridge`, `water`, `label`, `grain`, `vignette`. Nothing about the view is written into
the code.

**Checks.**

- Every script passes a syntax check and all 35 tables parse.
- Generation is untouched: the fingerprint of everything the generators make for one seed
  is the same as before, with no differences, and the generation tests pass on all four
  seeds.
- The zoom test passes (building, town, map by the button, the wheel and a pinch). Its
  pinch now keeps both fingers on the map and clear of its buttons, which matters now the
  map is narrower than the screen beside a page. The start-screen test passes.
- Looked at in a phone-sized browser, with no errors on the page: a river city, a port, a
  desert town, a village and the capital from the air; close up, a gate, a bridge, lanes
  meeting a paved road, a track meeting a road in the country, a track across fields; the
  same town as an ink plan and a painted plan; a town's page, a picked building, the
  inside of one, the map given the whole page; a village's page; the world after leaving
  a town. And at desktop size.

**Known limits.**

- While a kept picture is being stretched it is blurred, and its lettering with it, until
  the map rests. Dragged past the picture's edge, bare ground colour shows until a fresh
  one is taken.
- A town's first picture takes a moment, with no bar; a capital the longest.
- On a phone the map beside the block is small (a little over half the screen's width);
  the corner button gives it the whole page.
- Houses in a town's outer ward have no lanes between them (the town's layout, not its
  drawing), so there is nothing there to blend.
- Shadows are hard-edged. The villages seen in the country round a town are drawn as
  before, with short shadows and plain streets.
- The ground's tint goes by the kind of land the town itself stands on, not by each patch
  of country round it.
- A section can be cut after its first paragraph; a row of a table or an entry in a list
  is never cut.

## 10l. Smoke test: a traveller writes a book of the world *(12 December 2026)*

Scenario: a keeper of measures from Per-Sobkar, the last town of the east in the world
"dune" (Calelra), walks east until the land ends, then west until it ends again, and home by
the south, and writes down what he sees in the manner of an ancient travel book: customs,
gods, empires, marvels told as hearsay. Every place, distance, price, custom and piece of
gossip in the book is what the site shows for that world, and the days are reckoned by the
site's own rules of travel (4 hours a hex on a road, 6 in open country times the land's
factor, 8 hours a day). He walked 2,580 miles in 156 days: 1,008 miles and 86 days in the
east, where there is no road; 120 miles and 6 days out of Meneat in the winter; 840 miles
and 35 days from Meneat to the Western Sea; 612 miles and 29 days home. He saw all 18 towns,
4 of the 6 forts and 6 of the 9 dead cities. The book is the doc "Travels across Calelra,
from east to west". The counts below come from `tools/world-audit.mjs`, which runs on any
seed.

The question was whether such a book shows logical flaws in the world. It does. The ground
holds together; what breaks is nearly always a table drawn at random on top of the world,
which never looks at the layers under it. A dozen tables (produce, ways, shops, styles and
the rest) carry `needs`, `not` and `likes`. `fsg.json`, `hexcrawl.json` and
`households.json` carry none, and patron gods and weather are free draws too. That is where
section 1a ("inherit from what is already true") is not yet applied.

What held together:
- Roads, crossings and travel times; kept and overgrown imperial roads.
- What feeds each town: the towns claim 1,300,501 farmers and the land holds 1,381,808
  country folk.
- Lodging for strangers, each rule matched by a real building (foreign quarter, way-station,
  strangers' house outside the gate), and the five ways of paying by culture.
- The dates of empires, ruins and towns agree everywhere; every fort has a stated reason.
- Culture mixes show in shrines, taverns and names.

Findings (section 10m says which have since been mended). Random draws that ignore the
layers under them:
- Who rules a town (`places/profile.js`, from `fsg.json`): 4 of 18 towns, 7 villages and a
  mining camp of 70 are "ruled by a secret syndicate"; 3 heartland towns and 4 villages by
  "distant colonists"; Bamaba and Hueihuac are "armed garrisons" with no walls; the Great
  King's capital is "ruled by an overlord"; a Free Town of plutocrats stands on "crown
  lands". Trait and "density" likewise ("Resettled Ruins" with no ruin, "Sparse" for a city
  of 29,000). Mend: tags, so a garrison needs walls or a fort, colonists a frontier, a
  capital its realm's ruler, and a village cannot hold a syndicate.
- Town legends: the table has ten, and this world tells eight of them of 50 places (Old Jim
  Straw's flame in six, the bard college of "Highnote" in five, the arena in seven). Tekako
  has "no ownership of anything" and 320 shops; fae and "wild magic" appear in a low-magic
  world; cities are called "this village". Mend: tag each legend with what it needs, tell
  each once in a world, and fill in the town's name and a local name.
- Gods (`deity()` in `gen/names.js`: a name and a random domain): Borovans who "worship
  Ladana alone" have Mokosha, Svarozh and Perunas over their towns; Pemba has three
  domains; three gods share "Gold and Serpents"; the judge of the dead is Sobkar in the
  faith and Rahor in the town; there is a "god of Magic". Mend: one pantheon for each faith
  in a world, fixed pairs of name and domain, and a town's patron taken from its own
  people's pantheon.
- Races: random for each town and unrelated to the peoples; humans are under half in 17 of
  18 towns. Mend: decide it once for the setting, and inherit it from peoples and regions.
- Storehouse towns ("nothing is bought or sold, no shops and no market") list a market
  square, 13 to 24 shops, a criminal ring and gossip about prices. Mend: the way of paying
  decides building types, underworld and gossip.
- Buildings: random walls and roofs (slate, lead, timber frame in mud-brick towns); one
  list of "inside you notice" for everything (job postings in a governor's house, an
  owlbear head in three inns, a peephole in a barrow); a Great Barrow that is "never
  entered" has three priests inside; one adult in twenty is "secretly a spy" and a child can
  be a "retired adventurer". Mend: materials from the culture's style, interior details
  tagged by building type and magic level, traits split by age and role.
- Menus follow the keeper's culture only (hibiscus water and guinea fowl two days from the
  tundra). Mend: filter by what the town grows, is supplied with or can bring in by road.

Open country that ignores who lives there:
- Works of living people where nobody lives: 156 land hexes have no people and no road, 42
  of them have a feature and 67 a named local; 42 of 45 toll bridges are not on both a road
  and a river; 24 of 28 ferry crossings have no water; 28 of 39 charcoal clearings are
  outside forest; militia and farmers are met 300 miles from a village. Mend: the same tags
  on hex-crawl features and encounters (road, river, forest, people within a day).
- "Houses cluster around the lord's manor and church" is shown for 947 of the Nome's 982
  peopled hexes, 877 of which hold under 1,000 people (the hex of Niagu: 21 farmsteads), and
  for peoples with neither lords nor churches. Mend: word it from the culture and from what
  the hex really holds.
- Country locals and landmarks are English in every culture ("Quilla Silverstone", "Grey
  Cairn of Draorhaven"); one rumour says "church", another "this hex"; "a herb-woman"
  called Garrick; "a outlaw".
- Gossip ignores the map: "nobody here has ever been" of a town two days off; "the old road
  to Wasuopet" in Sumanbugu, 276 miles away with no road between.
- Weather is one fixed draw for each hex ("Hot and still" in 44 of 301 snow and tundra
  hexes, rain in 62 of 203 desert hexes, the same on every visit), and there is no calendar,
  so nothing can be dated and there are no seasons.

History and politics with gaps:
- No realm has a named ruler, no empire a cause for its fall, no war is recorded though
  forts watch "rival realms" and old battlefields exist; the 930 years between the League
  and the oldest realm are blank; a Wagari empire lay where Iterans now live and no
  migration is told. Mend: a short generated chronicle that histories, battlefields and
  gossip quote.
- "Its oldest quarter still stands in the style of the empire that founded it" on towns
  founded after that empire fell (Per-Sobkar, Meneat, Vyazapol, Lubobor, Dobriov). Mend:
  say it only of towns that empire founded.
- Realms and empires are named for places that do not exist; province kinds and titles are
  drawn apart (a Duchy under a baron) and are European in every culture; one name governs
  two provinces twice; a lord shares a name with an innkeeper; bynames cite places not on
  the map ("of Waset", "of Novgrad").
- The Nome claims 1,038 hexes: 769 are beyond its own maps, the farthest 408 miles from its
  nearest settlement, and one province has 718 hexes. Mend: claim only land within a few
  days of a settlement or fort.
- Borislavsk "watches the border with a rival realm" and is fed from Zlatino by the only
  road, which runs 84 miles through that rival and its town Meneat.
- Peoples against their homes: riders who call a fixed house "a kind of grave" in
  stone-walled cities; forest people who "distrust anyone that lives where the sky is wide"
  in an ocean port; raiders with nobody in reach; harbours and shipyards and no sea routes.

Geography and counts:
- The Nebakhem is 104 m wide at Tekako, Bamaba and Dobriov while its flow grows from 3.3 to
  15.3, then 28 m at Lubobor where the flow is 20.7.
- The nearest tundra to desert is 108 miles (much of that tundra is high ground); olives and
  apples share a village.
- Homes against people: 191 homes for 3,760 in Per-Sobkar, 3 for 150 in Per-Ptahmes.
- Smaller: Sundikunda's gold is "in the river gravel" with no river, and "the only way here
  is a rough track" beside a long road; desert-spring towns have "rich farmland all around";
  Maloudu is ruled by priests and has no temple; the capital of 29,000 grinds flour by hand
  while towns a tenth its size have mills; the Vale of Kumko is 168 miles from Kumko.

## 10m. Mending what the traveller found, and a sojourner on the site *(built 12 December 2026)*

Section 10l ended with a list of flaws and one cause: tables drawn at random on top of the
world, which never asked what was already true under them. This round applies section 1a to
those tables, and turns the traveller into part of the site, so the same reading can be done
on any number of worlds and counted.

**The rule.** Nothing new was hard coded. Every table that was a free draw now carries the
same conditions as the tables of section 10d (`needs`, `not`, `likes`, `gives`), and the code
asks one question of it: what is allowed here, given what is known? There is still chance in
every draw. A table only loses the answers that cannot be true.

**What is known of a town** (`standing()` in `gen/styles.js`, added to what `townTraits`
already knew of its land, rank, people, economy, lodging and defences): the setting
(`magic:low`); whether it is `young`, `new` or `ancient`; a `boom` town; founded by an empire
(`imperial`) or beside a `ruin`; an estate, a camp or a crossroads; a `harbour`, a `spring` or
a `cistern`; a `mixed` people; how well its land feeds it (`plenty`, `abundant`); whether it
stands on an old empire's ground; whether its realm is ruled by a crown or a council; `far`
from the capital; under a city's market; its faith, and whether that faith has one god.
**What is known of a hex** (`hexTraits()` in `gen/hexcrawl.js`): its land and biome, a road
or an old road, whether anyone lives there (`peopled`, `settled`, `near-town`, and `folk` for
any of these), a town or a ruin in it, `wild`, `claimed`, `border`, `frontier`, the kind of
river crossing the roads built there, the season, and whether the day is one of `heat` or
`frost`.

**The setting, said once** (`data/setting.json`): what kind of world this is. It gives
`magic:low`, which every later draw inherits; it says who is counted in a town; it names
the kinds of domain no god holds here; and it holds the sojourner's numbers.

What was mended, in the order of section 10l:

- **Who rules.** A realm is named for its capital ("Great King's Realm of Tekako"), and the
  realm's name gives its ruler's title and whether one person rules or a council
  (`realms.json`, `rulers`). The ruler has a name. A province's word and its governor's title
  go together (a Duchy has a duke), the capital's province is the crown's own land or a
  council's home land, no name holds two offices, and a province is not named for a town
  that stands elsewhere. The ruler keeps court in the capital and owns its keep; a governor
  owns the keep of his seat; nobody else in that town bears the name. A town's government,
  wealth and trait (`fsg.json`, conditions added to the rows in place, weights untouched) are
  drawn under what is known: a garrison needs walls or a fort, colonists a frontier, a
  syndicate a town, priests a temple (the town is given one), and a capital is ruled by its
  realm's court. "Density" is said from how well the land feeds the place.
- **Tales.** Each tale says what it needs and what it cannot stand. A world tells most of
  them (85%), each of the one place that fits it best, in that place's terms: its name, a
  name one of its people might bear, the empire whose ground it is. Tales that need magic
  are not told in this setting.
- **Gods.** Each family of faiths has one set of gods in a world, each with one office
  (`faiths.json`: `office`, `lesser`, `takes`); a sect names another chief god than its kin;
  a town's patron is one of its own faith's gods and holds the same office everywhere; no
  god holds a domain the setting bars.
- **Peoples, not races.** The setting decides it once. Here everyone is human, and a town's
  variety is its peoples in the shares its own ground has them ("Peoples: Delta Wagari 55%,
  ..."). The other mode (`kindreds`) gives each people a fixed mix for the world, which towns
  inherit.
- **The old quarter** is in an empire's style only where that empire founded the town or a
  ruin of its stands beside it.
- **How people pay decides more** (`economies.json`: `hub`, `trades`, `underworld`): a
  storehouse town has a storehouse yard and workshops in place of a market and shops, a
  pilfering ring in place of a thieves' guild, and talk of what the storehouse issues in
  place of talk of prices.
- **Open country.** Features, encounters, rumours, locals and landmarks carry conditions
  (`hexcrawl.json`). Works of living people need people within reach; a toll bridge or a
  ferry stands where the roads built that crossing, and nowhere else; charcoal needs
  woodland. Locals and landmarks bear names of the people whose country it is. Where a hex
  holds scattered farmsteads the note says so (`land.json`, `thin`).
- **Seasons and weather.** A day count gives the season (four of equal length). Weather is
  the day's, drawn from the hex's climate and the season (`hexcrawl.json`: `seasons`,
  `weather`): no heat on the snow, no steady rain in the desert, and a second visit finds
  another sky.
- **Inside a building** (`households.json`: `inside`, `gossip`): what is noticed depends on
  the kind of house and the setting. Gossip names a real village nearby, a real town far
  off (twelve hexes or more for "nobody here has ever been"), and the town's real lord.
- **Names from the map.** An old empire is named for its oldest lost city ("Golden Djenouba
  Empire").

What did not move. The new decisions use their own seeded dice, so for a given seed the
terrain, settlements, roads, hexes and feature names are what they were (checked by
fingerprint on two seeds); realm, province and empire names and titles changed. A town's
streets and anchors stand where they did. Its list of houses can differ a little: in Tekako
a workshop keeper bore the Great King's name and was named again, the draws after him fell
differently, and 1,740 of 2,004 buildings stand where they did; in Bamaba and Nebuat all
do. The generator's version went up (`gen/version.js`), so saved worlds are rebuilt.

### The sojourner (`js/sojourn/`, `tools/sojourner.mjs`)

One traveller, the same on every world. He sets out from the easternmost town of the
landmass with the most towns, walks east until the land ends, then west through every town
he can reach on foot until it ends again, and home. The way between two places is the
cheapest in hours on foot (the map's own rule: 4 hours a hex on a road, 6 in open country
times what the land costs; 8 hours a day). The order of the towns is the shortest round he
can find. He turns aside for a ruin or a fort that adds no more than 36 hours of walking.
Each stay is stretched so the whole journey takes two years of 365 days
(`setting.json`, `sojourner`), and the day of the journey gives the season and the sky.

What he writes down (`sojourn.js`) is plain data with nothing in it but what the world's
tables and rules produced: every hex crossed (land, road, sky, what stands there, who was
met, any village passed), every town's page as `places/facts.js` says it (the same words the
site shows) with a few houses looked into, and the world's realms, peoples, faiths and
empires. `journal.js` tells the record as a journal. `audit.js` counts contradictions: 41
checks, each with a count, how many were looked at, and examples.

Where it runs. On the site: "send a sojourner across many worlds" on the start screen, or
`#sojourner` (and `#sojourner=seed1,seed2`). Seeds go in one to a line, or random ones are
added; each world is built and walked in its own worker, as many at once as asked (one
fewer than the machine's cores by default); a table sums the contradictions across worlds;
the record is saved as one `.json` or `.json.gz`, the journals as `.txt`. From the command
line: `node tools/sojourner.mjs seed1 seed2 --out record.json --jobs N`, or `--random N`.
A world takes about 25 seconds here (two cores), and its record is about 0.3 MB, 0.05 MB
compressed.

### The counts, before and after

On "dune" (the world of section 10l), from the old counts to the new:

| | before | after |
|---|---|---|
| Places whose rule, wealth or trait breaks its own conditions | many (4 towns, 7 villages and a camp under a syndicate alone) | 0 of 106 |
| Tales told of more than one place | 8 tales of 50 places | 6 tales of 6 places |
| Gods with two offices, offices with two gods, patrons outside the faith | all three | 0 |
| Shops in towns where nothing is bought or sold | 13 to 24 a town | 0 |
| Toll bridges away from a road's river crossing | 42 of 45 | 0 of 3 |
| Ferries without water | 24 of 28 | 0 of 3 |
| Charcoal clearings outside woodland | 28 of 39 | 0 of 16 |
| Works and named locals where nobody lives | 42 and 67 | 0 and 0 |
| "Hot and still" on snow and tundra; rain in the desert | 44 of 301; 62 of 203 | 0; 0 |
| The village note on hexes of scattered farmsteads | 877 | 0 of 1,507 |
| Realms without a named ruler; titles that do not fit | 3 of 3; several | 0; 0 of 18 |
| Old quarters without builders | 5 | 0 |

Across ten worlds (dune, x, test, amber-oak-3, fenwick, marrow-7, salt-road, q1, kestrel,
"two words"), 32 of the 41 checks count nothing in any of them, and `tests/run.mjs` now
fails if one of those 32 counts anything. The sojourner walked 3,024 to 3,672 miles in 177
to 214 days of walking, through 13 to 21 towns, 2 to 6 forts and 4 to 16 ruins.

A caution on what zero means. Several checks ask a table whether its own condition holds
("unfit"). Those catch code that ignores the table, and they cannot say whether the
condition is the right one. That is still for a reader: the journals are where new flaws
will show.

Still counted after this round, in every one of the ten worlds unless said (all mended in
section 10n):
- Realms claim land far beyond any place of their own, and some provinces are huge.
- No chronicle: no wars, no fall of empires, no migrations; blank centuries (5 worlds).
- Tundra within a few days of desert.
- Towns with more than twelve people to a home drawn (the layout draws fewer houses than
  the people need).
- Harbours and no sea routes (8 worlds).
- A river narrower at one town than at another with less water (7 worlds).
- A fort fed through a rival realm (4 worlds).

Not yet touched from the list of 10l (all taken up in section 10n): a calendar with named months; walls and roofs from
the people's style; menus by what the town can get; household traits by age and role (the
child who is a "retired adventurer"), and priests inside a barrow that is "never entered";
bynames that cite places not on the map; province words and titles by culture; peoples set
against their own descriptions; two faiths of different families with one name.

One finding withdrawn: a capital that grinds flour by hand is not a flaw. Which mills a
people builds is in its culture's table, by design.

## 10n. The rest of the traveller's list *(built 12 December 2026)*

Section 10m left nine counted contradictions and a list of ten things not yet counted. This
round mends all of them, and gives each a check of its own, so that the sojourner now makes
64 checks. Across the ten worlds it was built against none of them counts anything, and
`tests/run.mjs` fails if any does. Sixteen worlds it had never seen were then walked: 14
counted nothing, and 2 showed one fault that was not new, an old empire named for a place
not on the map (an empire with no city in ruins kept an invented name; it is now called
after the oldest of its cities still lived in). That is what the sojourner is for: more
worlds will show more.

The rule is the same as before: nothing hard coded, every new choice drawn from a table
under what is already true, with chance left in it. Three new tables (`sea.json`,
`chronicle.json`, `calendar.json`) bring the count to 39.

**Keeping a world what it was.** A world's towns, villages, roads and names all come off
one run of dice, so anything that makes an early step throw once more, or once less, renames
every town after it. Two mends did that at first and were redone:
- River widths feed the measure of farmland, which feeds where towns stand. The first
  version turned Tekako into Sosouko and 106 settlements into 115. So the farmland is still
  measured along the rivers as they were (`floodLines`), and only what is drawn and built
  on takes the new widths.
- A people's way of life is chosen by a step that throws once for every way on offer, so
  ruling ways in or out moved the dice. The check of a way against its people's own state
  is now a last pass with dice of its own.

For "dune" the result, against the world as it was before this round: all 106 settlements
have the names and hexes they had; 7 villages differ in how many people they hold and 1
in kind (a village's kind follows how near the realm's edge is); realms, faiths, empires, ruins and rivers keep their
names; 14 of 18 provinces are renamed (their words are now their people's own); there is
one more road (125 to 126), and 8 of the river crossings changed kind with the rivers'
widths. The generator's version went up, so saved worlds are rebuilt.

### What was still counted

- **What a realm holds** (`holdClaims` in `gen/realms.js`; `realms.json`, `claims`). A
  realm grew over all the land its capital could reach, people or no people. That land is
  now its sphere: the country that looks to its capital, and that its villages are founded
  in. What it holds is the land within so many hexes of a place of its own, by the place's
  rank (a capital or city 6, a town 5, a fort 4, a village 3, a guard post 2; one place in
  three or so holds a hex less), over land, and never beyond the sphere. The rest is
  nobody's. In "dune" the three realms held 604, 1,038 and 374 hexes and now hold 519, 181
  and 184; no province is over 90 hexes, where one had 718. A village's kind and the
  words "border" and "frontier" follow the land held.
- **How a fort is fed** (`supplyForts`). Where the only road from a fort to its market
  town ran through another realm's land, the fort now looks to another town of its own
  realm at the end of a road, or a track is cut round (one in "dune", six hexes long). A
  fort set to watch a border watches the wilds instead if no other realm holds land within
  six hexes of it.
- **Tundra beside desert.** In four worlds measured, the tundra nearest a desert was 84 to
  108 miles from it and stood at a height of 0.46 to 0.61 (hills begin at 0.38): cold by
  height, as the Pamirs are over the Taklamakan, not by the north. Lowland tundra (under
  0.25) was 0 to 7 hexes a world, and none of it within 240 miles of a desert. So nothing
  about the land was changed. Cold bare land at 0.3 and over is now called what it is,
  "High fells" (`land.json`, `high`; `landName` in `gen/land.js`), and the check counts
  lowland tundra only.
- **A river as wide as its water** (`gen/riverlines.js`). A river is drawn in stretches of
  one width. A new stretch began only when the river had grown a quarter wider than the
  widest part so far, which a river that gathers its water little by little never does: so
  it kept its mouth's width up to its head. A stretch now ends when the river is a quarter
  wider than at the head of that stretch. The Nebakhem is 45 m wide at Tekako, 83 m at
  Bamaba and 104 m at Dobriov, where it was 104 m at all three. Where two rivers run
  through one town and its wharf is on the lesser, the page says so (`town_words.json`).
  The check now measures the water inside the town's own map.
- **Ways by sea and lake** (`gen/sea.js`, `sea.json`). Places that keep boats on open
  water are joined over water only, keeping to the coast where they can: on each sea the
  towns with harbours by the fewest legs that link them all, none too long to sail, with
  now and then one more; villages and forts with boats are called at by the coasters of
  the nearest port. Each leg has its miles, its days under sail, and whether ice shuts it
  in winter. Legs are drawn on the map as lines of dots, listed on the town's page ("By
  sea"), named in a sea hex's panel, and talked of at the bar. A port with none says why.
  The ten worlds have 0 to 9 legs each.
- **A chronicle** (`gen/chronicle.js`, `chronicle.json`). Each old empire has how it rose,
  why it fell (a cause its own country allows) and what the years after are called. Each
  people living where an empire of other kin once ruled has when it came, never later than
  its own oldest place there, and never after an empire of its own kin rose. Each realm has
  who founded it and where: in a town that stood then, so a realm older than its capital
  is told as ruled from an older seat until the court moved (Tekako's realm was 350 years
  old and Tekako 71). A crown has its reigns, unbroken from the founder to the ruler who
  sits now. Realms whose countries meet have their wars, never before both were founded,
  each with a field on the border named for a place that stood at the time; a ruler may
  fall there, a town be burned and built again, a fort be raised afterwards if its date
  allows. Each realm has its hard years and great works, of kinds its capital allows
  (walls raised only where there are walls). Towns' foundings are entered, and any stretch
  of more than 250 years with nothing in it is named as an age. A world has 28 to 53
  entries. It is shown in the world's panel; a burned town's history says so; the field of
  a battle is what its hex shows; tavern talk names the last war.
- **A calendar** (`gen/calendar.js`, `calendar.json`). The year is twelve months of thirty
  days, three to a season, and five days over; the season of a day is its month's. Each
  people names its months for the work and weather of its own homeland, and counts its
  years from its realm's founding, the fall of the last empire over its country, or the
  founding of its oldest town. The sojourner dates his journal by his own people's.
- **Homes for the people** (`places/city.js`; `households.json`, `census`). A town's map
  has room for fewer houses than it has households, so the houses were short by half and
  more. Now every kept building holds its keeper's household, and the rest of the people
  live in the houses: one household to a house, then more, the middle of the town first,
  as far as the floors allow (6 m² of floor a person, with the house built to its full
  height) and custom (8 households under one roof in a capital, 5 in a town, 2 in a
  village). Whoever is left lives beyond the plan, and the page says how many. Per-Sobkar
  reads "186 houses for about 717 households; most shared by 4". A shared house's page
  names the heads of the other households, and is as tall as the count assumed.

### What was not yet counted

- **Titles by people.** A province's word and its governor's title are its realm's ruling
  people's own (`realms.json`, `kin`): a Kafu under a kafu-tigi, a Voivodeship under a
  voivode, a Commandery under a grand administrator.
- **Bynames from the map.** "Of {place}" in a family's names is filled with a town where
  people of that family live; for a ruler of the past, with a town that stood in his day.
  It costs no throw of the dice.
- **Faith names.** Two faiths of one name are told apart by whose they are.
- **Peoples that fit their seats** (`ways.json`, `unless` and `only`). Riders who hold a
  fixed house to be a kind of grave do not rule from a city; wood-dwellers who distrust
  the open sky hold no port; nobody lives by raiding with no one in reach. In six worlds,
  3 peoples of 47 changed their way (the Steppe Iteran of "dune" from riders to free
  horsemen), keeping their names.
- **Walls and roofs.** Each building style has its own, from the poorest house to the
  richest (`styles.json`, `built`): mud brick and a flat roof stay mud brick and a flat
  roof.
- **Menus.** More dishes say what they need. A dish its country cannot grow is still
  served where it is brought in (a trading town, a port with a way by sea, a city), at the
  price of an import; where too little of a people's own cooking can be had, the land's
  plain fare fills the board (`prices.json`, `fare`).
- **Traits by age and town.** A trait may say the least age it is said of and what the
  town must be: nobody is very old at thirty, and a spy is found where there is something
  to spy on.
- **Temples that are no building.** A mound that is never entered is told from outside,
  with its keepers living beside it; so are a grove and a ring of stones.
- **Smaller.** Farmland is said by measure (how much of the land round a place is good to
  plough), so the dry plains round a desert spring are "some farmland", not "rich". A boom
  town's cause is one its ground has (no river gold without a river), and its history
  speaks of a road where the map has one. Apples do not grow where it is warm enough for
  olives.

### The sojourner's record

It still says `sojourner/1`, with more in it: the chronicle and the ways by water; the
traveller's calendar and the date of each stop; for a town its ways by water, how its
people are housed and its widest river; for a house its style, storeys, households and its
people's ages. He now looks into two plain houses in each town as well, since they are
where shared roofs are.

The caution of 10m stands. About half the checks ask a table whether its own condition
holds, which catches code that ignores the table and says nothing of whether the condition
is right. The chronicle, the calendar and the ways by sea are new text and new rules; what
is wrong with them will show in the journals, not in the counts.

Not done, and not counted: the sojourner goes on foot and takes no ship; a war moves no
border on the map; a shared house's page tells only its first household in full; there are
no feast days in the calendar; goods do not yet travel the sea lanes.

## 10o. What becomes of what a place produces *(built 12 December 2026)*

A place's page had two rows that belonged together: "Produces" (a list of names) and
"Flour" (how grain is ground, said even of a village that grows none). A reader asked what
flour was doing there on its own. The answer is that it is one step in what happens to the
grain, so it is now said there, and the row is gone.

Every kind of produce carries a chain (`produce.json`, `chain`): the steps it goes through
where it is grown, and where the rest goes. In each step the first line the place can say
is said. A line that names buildings is said only where the place has one, and is filled
with the ones it has: grain is "ground at the watermills and windmill" in Tekako, "ground
at the animal mill" in Akhuopet, and "ground by hand at home" where there is no mill; it
is "baked at the bakery" or "baked at home"; "some is brewed into ale for the tavern" where
there is one. The last step says where the rest goes: a village's to its market town (as
flour where it has a mill, as grain where it has none), a town's to its own market, called
what its economy calls it (`economies.json`, `hub`). A town whose mills grind grain it
does not grow says whose grain it is: its villages'.

So the "Produces" row now reads, for a village: "Grain: ground by hand at home; baked at
home; some is brewed into ale for the tavern; what is left over goes to Tekako as grain."
The words that join the steps are in `town_words.json` (`produce`), and a building's
plural where it is not plain is in `buildings.json`. Nothing about the world changes: the
same buildings stand in the same places, and only the page tells them differently. The
sojourner's record carries the lines (`facts.produce`) in place of `facts.flour`.

## 10p. The stream every lake lies on *(built 15 December 2026)*

A reader asked whether lakes without rivers should not be very rare. They should. A lake
is a wide place in a stream: water runs into it, and out of it at the lowest point of its
rim. On a map at this scale (a hex is twelve miles) the real exceptions are few: a salt
lake in a dry basin, which has feeders and no outlet; and ponds too small to draw, which
on this map are the tarns.

The map did not show that. Counted over three worlds, 26 of 40 freshwater lakes had no
river drawn into them or out of them, and 7 of 8 salt lakes had none drawn in. The cause
was a threshold, not the water: lakes are dammed on streams that carry at least 0.4% of
the greatest river's flow (section 9, step 3b), and a river is drawn only from 1.8%. So
most lakes stood on a stream that was there in the terrain and not on the map.

The mend draws the stream a lake lies on, whatever it carries (`gen/terrain.js`, "The
stream every lake lies on"):

- **Out of a fresh lake**, from its spill down to the next water on the map: a river,
  another lake, or the sea.
- **Into it**, by its largest feeder, up to where the feeder carries a quarter of what it
  brings to the lake (`water.json`, `lakes.feeder`), and never for fewer than three cells.
- **Into a salt lake** only: it keeps what runs in until the sun takes it. Its feeder
  runs only after rain, so it is a *wash*, drawn as a broken line.

These are the terrain's `brooks`: the same kind of segment as a river's, with a flow under
1 (1 is the least flow drawn as a river) and a mark for a wash. `terrain.lakes` lists each
lake with what runs in and out. A brook is 2.5 to 12 m wide (`water.json`, `brook`), drawn
as a hairline thinner than any river, at every level: the continent map, the close-up and
the hex (`riverlines.js`, `brookLines` and `streamLines`).

**What a brook changes, and what it does not.** Rivers are what farmland, the siting of
river towns, the roads and the names of rivers were worked out on, and the list of rivers
is exactly what it was, so no town, road or name moves. Beyond the drawing, a brook does
four things. A hex it runs through says so ("High fells, brook, lake"). In a hex's detail,
houses and fields keep off it as they keep off a river, and a lane fords it. A town is not
sited in its bed, and a town it runs past has it on its own map (of some six hundred
places in six worlds, two stand within a mile of a brook: Yggdale in the world "fenwick"
is at the mouth of its lake's feeder). And where
a road crosses one there is a ford, or a small bridge if the road has any traffic: these
crossings are listed after the rivers' own, which keep their places. Fingerprints of three
worlds before and after differ in nothing but those added crossings (none in "dune", five
in "fenwick", two in "marrow-7").

**Not done.** Tarns still have no stream. A beck from every tarn down to the first river
on the map was measured: about 7,700 miles of it in one world, four times the whole river
network, so the close-up would be all becks. A tarn is a few hundred yards across and its
outflow is one of the thousands of streams too small for this map. The sojourner has a
65th check, "Lakes with no river or brook drawn into them or out of them", which counts
on the map itself; it counts nothing in the worlds tried.

## 10q. Fields that are not all square *(built 15 December 2026)*

Every field was a rectangle: strips along the lanes, and everywhere else a grid of
identical blocks, in every country and for every people. A reader pointed out that not all
plots are square. How land is cut up is one of the most visible habits a people has, and
it follows the ground as much as the people, so it is now a table with conditions like
the rest (`fields.json`, read by `places/hexfields.js`).

**Thirteen field systems**, each with what it needs and likes (section 10d's rules):

| System | What it looks like | Whose it mostly is |
|---|---|---|
| open fields in strips | furlong blocks, each ploughed in 4 to 8 strips, turned every way | Hearth, Borov; villages and estates |
| hedged closes of every shape | crooked four-sided fields, no two alike | hamlets and lone farms; Hearth, Thalassa |
| long lots running back from the road | ribbons 500 to 900 m long and 50 to 90 m wide | Borov; forest and riverside |
| terraces walled along the slopes | narrow bands that follow the hill | Tawan, Thalassa, Liang, Akitsu; steep ground only |
| paddies flooded between low banks | small crooked ponds, washed blue | rice growers; warm, wet ground |
| flood basins banked along the river | squared basins, long side to the river | Iteru; dry country beside a river |
| walled gardens and groves | small crowded plots | Qasr; dry and desert country |
| round plots hoed about each compound | round and oval plots, scattered | Wagar |
| clearings burned out of the forest | ragged rounded holes | Tollan; forest only |
| raised beds between ditches | long thin beds with water between | Tollan, Tawan; by a lake, a river or marsh |
| square fields, eight round a ninth | the one system that is all squares | Liang; estates |
| fields set like spokes round the village | wedges, ring on ring, narrow at the houses | Borov, Wagar; villages only |
| wide paddocks fenced for the herds | a few large crooked enclosures | herding peoples who grow no grain |

**How a hex gets its system.** The people of a hex draw one, by who they are (`kin:`), how
they are settled (`pattern:`), what their market town grows (`makes:`) and the land. The
draw is thrown once for a people in a province, not hex by hex, so neighbours of one
people farm alike wherever their land is alike and the fields do not change at every hex
edge. Then each stretch of country about a mile across keeps to that system, unless the
ground there suits one of the four systems that answer to ground (terraces on a slope,
basins or paddies or beds by water) much better. A people of the terraces has a second
system for level ground. There is always chance in it (the chances are squared, as for the
rites of section 10r, so the likeliest system is likelier still): counted over two worlds,
three hexes in five are farmed in their people's commonest way, and the rest in that
people's other habits, a province at a time, or as the ground calls for.

**Shapes.** A field is still a box of ground that belongs to it alone, and a field that is
not a rectangle carries its true outline as well (`poly`, a convex shape). All the tests a
field must pass (no overlap, not on water, not across a road, lane or river, clear of the
houses) are made on the outline, so a wedge or a crooked close is held to the same rules
as a rectangle was. In a block of closes the corners of the cells wander, and a corner
moves only where all four cells round it are fields, so no field can stray onto a road or
a neighbour; a corner at the edge of the fields is drawn in a little way into its own cell
instead. Terraces bend together along the hill. Strips are drawn as lines across the field
they divide. A town's own small closes take the plot shape of its people's system
(`plot`: crooked, round, tapered or square).

The hex panel has a "Fields" row saying how the hex is farmed, and a town's page says it
of the country round the town. The pattern note for villages no longer says "the fields
lie in strips", which was only sometimes true.

**Counts.** In the hexes the tests look at, about three fields in four are now something
other than a rectangle, and all thirteen systems are in use. Laying out a hex takes about
as long as it did (a mean of 158 ms against 142 ms for the farmed hexes of one world).

**Not done.** Outlines are convex, so a terrace is a row of straight bands that bend at
their joints, not one curved wall; and fallow is not shown. (Orchards and vineyards in
rows came with section 10s.) The sojourner checks that a town's system is one its table allows
that people on that land ("fields.system-unfit").

## 10r. The dead *(built 15 December 2026)*

A reader asked for burial sites: some cultures have them, especially next to large cities;
some are buildings and some are open air. Nothing in a town showed where its dead went
(the old tables could call a district "Graveyard", in name only).

**A rite for each people** (`burial.json`, `gen/burial.js`). Seventeen rites, each with
what it needs and likes. A people draws one in each world by its kin, the faith it holds
there, what it builds in, how it lives and the land of its homeland, with its own dice
(the chances are squared, so a people mostly buries as its kin and faith would have it and
now and then does not).

| Open to the sky | Built |
|---|---|
| barrow field (round mounds) | city of the dead (streets of house-tombs) |
| burying ground (rows of stones in a walled yard) | tomb cliff (chambers cut in rock) |
| burning ground (pyres at the water) | catacombs (galleries under the streets, a chapel over the stair) |
| urn field (ashes under small stones) | towers of the dead (round towers open to the sky) |
| sky ground (platforms for the birds) | ancestor hall (name tablets, with hill graves) |
| grove of the dead | tomb field (brick benches; a pyramid for a founder) |
| stones of the drowned (the dead go to the sea) | bone house |
| cairn field | tomb towers on the ridge |

One rite keeps no ground at all: the dead lie under the floors of their own houses.

**A ground beside each place** (`places/graves.js`). A place keeps the rite of its people.
A village keeps a simpler one where theirs needs a town (catacombs become a burying
ground); a people who give their dead to the sea raise cairns inland; a fort, a guard post
or a mining camp sends its dead home. The ground lies outside the houses and outside the
wall, clear of it, in the place the rite chooses: the highest ground near, the water's
edge, beside a road out, by the temple. It is as large as the people and the age of the
place have filled it: in the worlds tried a village has 6 to 9 graves, a town 30 to 60, a
city about 200, and the ground beside a capital is 200 m long. **A realm's capital has the
tomb of its founder there**, the founder the chronicle names (section 10n): "The Pyramid
of Koli Djeli stands there."

A built rite has one building that can be gone into (a bone house, an embalmers' house,
a bearers' lodge, a family tomb, a chapel over the catacombs), with its own rooms and
keeper. It is a new kind of building, `deadhouse`, added as the last building of the town
with dice of its own, so every other building keeps its number, its name and its people.
The ground is laid out after the wall is known, never more than a few hundred metres from
the houses. It may take ground that has nothing on it but one of the town's own closes;
the fields of the country round the town, which every level of the map shares, it leaves
alone.

**Where it is told.** On the town's map, in ink, in colour and from the air: the bound (a
wall with a gate, a fence, or none), and each mound, stone, tomb, bench, tower, platform
and pyre. In "People and customs", a row "The dead" says what this town does and what the
custom of its people is. The sojourner's record carries it (`facts.dead`).

**Checked.** Four new checks: a people's rite is one its table allows it; a rite said to
be open has nothing built on it but a founder's tomb, and one said to be built has
something built; a place that keeps a ground has one on its map; a great tomb is in a
realm's capital and is its founder's.

**Not done.** A ground is one rectangle beside the town: a city has no second, older
ground, and no tombs line the roads for miles as a great city's did. The dead are not
counted against the town's age and people beyond the number of marks drawn. Nobody is
buried there by name, so the building pages of a town do not yet say where a family's
dead lie. Hex villages and farms are given their people's rite but have a ground only
when their own map is opened.

**Found on the way.** These three changes were walked by the sojourner in sixteen worlds,
two of them never seen before. In one of those two it counted a fault older than any of
this: a boom town opened its two gambling houses even where the way of paying keeps no
shops at all (the storehouse, the gift), so two towns had "shops where nothing is bought
or sold". A boom town now opens them only where `establishments.json` keeps shops. With
that, the 70 checks count nothing in any of the sixteen.

## 10s. Orchards and paddocks, barns and stables *(built 15 December 2026)*

Every field was ploughland and every building a house, a shop or a hall. A reader asked
for orchards and paddocks, and then for barns and stables. All four are what a farm has
that is neither field nor house, and all four follow from what a place grows and keeps,
so they are in the tables with conditions like everything else.

**What a plot is used for.** A crop or a herd may say what kind of plot it wants
(`produce.json`, `plot`) and how much of a place's land:

| Use | Wanted by | Where its plots are found (`fields.json`, `uses`) |
|---|---|---|
| orchard | apples, olives, dates, coconuts, spices | nearest the houses |
| vineyard | grapes, tea | on the slopes, and on thin ground |
| paddock | cattle, sheep, goats, pigs, horses, camels | the wet ground by the water, and the poorer soil |

The fields themselves are laid out exactly as before (section 10q). Then each farmed place
shares its own fields out: every field is given to the place nearest it, each use a place
has takes its share of the place's land, and the fields that suit a use best go to it
first, with luck in it (each field has its own throw, from dice that belong to that hex
and are thrown after its fields are laid). Never more than four parts in five of a
place's land are out of the plough. In the country every village, hamlet and farm of a
hex does this by what it produces itself; a town's own closes do it by what the town
produces and by where each close lies (nothing is thrown for those). Counted over the
sampled hexes of one world: of 15,576 fields, 3,061 are paddocks, 506 orchards and 18
vineyards.

**How they are drawn.** An orchard is trees in rows: real trees on a town's map, with
their shadows from the air, and rows of dots on the map of the country. A vineyard is
close broken rows. A paddock is grass with no furrows inside a post-and-rail fence and,
close up, the beasts themselves, in the colours and sizes of their kind (`paints.json`,
`beasts`); where each stands is worked out from where the paddock lies, so they are the
same every time it is drawn. Trees are palms for dates and coconuts. Each use says in the
table how it is drawn (`drawn`: trees, rows or fence), and the drawing goes by that and
not by the use's name, so a new use is a row in the table.

**Barns and stables** are two new kinds of building (`buildings.json`), the first that
belong to another building. Each says in the table which buildings it stands beside and
how often (`beside`), and each rule may have likes and conditions of its own:

| Outbuilding | Beside | How often |
|---|---|---|
| barn | a farmhouse | 0.45; more where the place makes grain or keeps cattle, sheep or horses, and in cold country |
| barn | the manor of a village or town | 0.8 |
| stable | an inn | 0.7; more among trading peoples and on a road |
| stable | a manor | 0.85 |
| stable | a keep | 0.95 |
| stable | barracks | 0.35; more among riding peoples |
| stable | a guildhall; a tavern | 0.25; 0.04 |
| stable | a farmhouse | 0.03; half of them where the place breeds horses |

A people may rule a kind out: the Tollan peoples, whose roads are worked by porters and
runners, have no stables (none in the 32 Tollan places of one world looked at), and a
people who live as wandering horse-herders have no barns (none in their seven camps in
another, where their settled kin have barns as anyone does). A people's own word for the
kind comes from its family's labels ("Horse Lines" in a camp of the Tengri, "Llama Fold"
among the Tawan, with llamas in the paddock), and a place that breeds camels and no
horses has "Camel Lines".

**Where one stands.** Beside its house: against one of its four sides, lying along it or
end on, at the middle of the side or toward a corner; then a little smaller; then farther
off, a barn by no more than 5 m, a stable across the yard or the lane, to 26 m (`yard`
in the table). It is built only where the ground is free: not on a street, in water, on
anybody's field, in the wall's way, on the line of the old wall or within the bounds of
another building. So where houses stand wall to wall there is often no stable at all,
and the count falls with the crowding. In one
world: 28 of the 34 inns of its capitals have a stable, 11 of the 38 inns of its cities
and towns; 108 of 153 great houses in the capitals and 50 of 65 village manors; and half
the farmhouses of its villages have a barn (544 of 1,088). Seven stables in ten want a
paddock: the place's own close if the stable stands by one, or else a small one fenced
beside it where there is room.

**Keeping a place what it was.** They are raised after everything else, the burial ground
included, with dice of their own, and are added after every other building. Compared
building by building over two worlds (210 places) with the version before: every building
that was there keeps its number, name, keeper, place and households, the pages of the
buildings looked into read the same, and the burial grounds, the households and the walls
are unchanged. Nobody is counted as living in a barn or a stable (`households.json`,
`empty`); a farmhand works in the one, a groom and stable boys in the other.

**Found on the way: closes under the wall.** A town's closes are laid out before its
wall, and the wall took no notice of them: in one world the wall ran across 93 of the
1,403 closes of its walled places (18 of its 19). While a close was only a patch of
colour nobody saw it; a fenced paddock with a wall through it showed it at once. A close
the wall runs across is now gone, taken for the wall and the clear strip along it, and a
test holds it.

**The page.** A town's Fields row says what its own closes are ("its own closes: 3
paddocks, 12 under the plough"), and its count of buildings names its barns and stables.
A barn's or stable's page says which house it belongs to, and that house's page says what
stands in its yard; each is a link to the other. What is noticed inside one is its own
kind of thing (swallows in the beams, harness on pegs, hay to the rafters:
`households.json`, `inside`), and the hearths, portraits and songbirds of houses are kept
out of them. A hex's Fields row adds "with paddocks and orchards" where a field in forty
or more is one.

**Checks.** The tests hold each outbuilding to its table (the right kind of house, within
reach of it, on no other building, nobody living in it, none among a people who do not
build them), each orchard, vineyard and paddock to something the place grows or keeps (or
to a stable), and every close clear of the wall. In the four worlds of the tests: 4,563
barns and 1,638 stables in 575 of 630 places; of 14,400 closes, 2,970 are paddocks (416 of
them a stable's own), 560 orchards and 44 vineyards. The sojourner has two more checks,
72 in all: "yards.outbuilding-unfit" and "fields.close-use-unfit"; walked over twelve more
worlds they count nothing (1,591 outbuildings and 4,152 orchards, vineyards and paddocks
looked at). Laying out a farmed hex takes a mean of 177 ms where it took 153 ms.

**Not done.** Hay meadow, fallow and common pasture are not shown, and beasts are not
counted, so a paddock says nothing of the size of the herd. There are no sheepfolds,
dovecotes or cart sheds. An inn with no free ground beside it has no stable of its own,
only the stable office among its rooms; giving it one would mean laying out its lot when
the inn is placed, which would move the rest of the town.

## 10t. The page as one book *(built 16 December 2026)*

A reader sent a review of the page in two lists, how it looks and how it is used: thirteen
things. The world itself is not touched by any of them (the same seed builds the same
world, and worlds kept in a browser are still good); what changed is the page round it.

**How it looks.**

| Asked for | What was done |
|---|---|
| Ink and parchment tools in place of system emoji on dark buttons | Every tool is a line drawing in the page's ink on a chip of parchment (`js/ui/icons.js`: 23 drawings on a 24-unit square, one weight of line; an element says which it wants with `data-icon`). A shop's sign on a town's map is a medallion: a muted disc in a sepia ring with its picture in one ink (`paints.json`, `signs`), where it was a white circle with a coloured emoji. The same pictures beside names in the book and in the keys are toned to sepia. |
| One typography | Two types and no third: small capitals (IM Fell English SC) for names and headings, a book face (IM Fell English, then Georgia) for everything else, on the page (`--caps`, `--book`) and on the canvas (`SC_TYPE`, `BOOK_TYPE` in `render/common.js`): panels, cards, sheets, the hover label, the plan's lettering. The sans face is gone. Boxes to tick take the page's rust (`accent-color`). |
| Map furniture and a frame | Round every map a neatline of two rules with a square at each corner. On the map of the world a compass rose of eight points on two rings, a scale of miles in four parts lettered in the book face with no box behind it, and a cartouche with the world's name in spaced capitals over "12 miles to the hex" (`ui/maptools.js`, `drawFurniture`): bottom left on a wide page, top middle on a narrow one. |
| Softer selection and hints | What the reader has picked (a hex, a place in a hex, a building, a room) is ringed twice in vermilion over a faint warm tint, by one function (`handMark`, `render/ink.js`) from one row of `inks.json` (`reader`), where each view had its own yellow. The advice at the foot of the map is a chip of parchment that fades once the map has been moved, and comes back only when there is something new to say (a route being planned). |
| Architectural floor plans | Section below. |
| A clean start and a quiet top bar | The page opens on a cover and nothing else: no bar, no tools, no empty panel. With a world open the bar is one line (38 px; 34 on a phone): the way back up (world, hex, town, building) and one chip, a globe, behind which are the world's name and seed, a box for another seed, the die, and the way back to the cover. |
| Town names that do not pile up | The names of a town's quarters are moved gently apart, each staying over its own quarter, and fade as the map is brought close enough for the signs of single buildings. Together they may cover a share of the town's ground and no more, largest quarter first, so a metropolis on a phone names four quarters at first and the rest as it is brought closer. A page narrower than 420 px is lettered smaller, by up to a fifth. A name is kept on the page and out from under the tools, and a road to more places than the page is wide names the nearest ("to Nanabugu & beyond"). |

**How it is used.**

| Asked for | What was done |
|---|---|
| The map fills the screen | The map of the world has the whole page. Its book, the gazetteer, is a drawer: opened by the tab at the map's edge or by "More" on a card, shut by its cross. On a wide page it opens by itself when something is picked, on a narrow one only when asked (or when a route has been found, to tell it). Opening it changes neither the map's scale nor which names are written (what is "far off" is measured against the whole page). The gazetteer tells of the world (realms, peoples, faiths, fallen empires, roads and waters, the chronicle) and no longer of the page; how the page is used is behind the `?`. |
| A direct way into a town | The pointer is a hand over a town. A tap on its mark picks it and puts a card beside it: name, kind, people, Enter, More. A second tap, or a double-click, goes straight in. A hex with no town has a card too while the book is shut. |
| Tools that fit the view | Each tool says which views it belongs to (`data-views`). The world: layers, find a place, route, key, save, help. A town: its plan or the view from the air, find a building (by name, by what it is called here, or by the plain word: an inn is found as "inn" where inns are Strangers' Lodges), the key to its signs and walls, save, help. A building: up a floor, down a floor, back to the street. Zooming and "fit" are everywhere. On a phone everything past the first two is folded behind a third chip. |
| Sheets that shut, tools that show they are on | Every sheet (layers, finder, key, help, the world's menu) shuts by its cross, by Escape, or by a touch outside it, and that touch picks nothing on the map. A tool whose sheet is open, or that is on (the route, the plan), is inked in. Escape gives up a route being planned, then a route found, then whatever is picked. |
| Proportions | On a page 1100 px wide or more a town's or a building's map has the whole height at the left, and the particulars and the book's columns are beside it. On a phone the bar is one line, the tools one short column, and the map and its particulars share the top of the page. A building's plan is fitted beside the tools where it would lie under them. |
| The country told twice | Close in on a hex, what its country is like was printed in the panel twice. Once now. |

**A floor as a draughtsman draws it** (`render/building.js`, `data/plans.json`). The sheet
is the page's parchment under a faint grid of the game's five-foot squares. The outer wall
is a band hatched by what the house is built of, which the building already knows
(`styles.json` `built`, `households.json` `materials`): the first row of the table one of
whose words is in the material.

| Wall of | Drawn |
|---|---|
| stone, rubble, marble, flint | crossed two ways, the thickest |
| brick, mud brick, rammed earth, daub, turf | slanted one way |
| timber, logs, planks, bamboo | inked in, thin |
| felt, lattice, hide, reed | dotted, thinnest |

Each room is laid with what its floor would be: boards on an upper floor, flags in a
cellar and on a stone or brick ground floor, bare earth under mud, turf and felt, cobbles
in a courtyard, each clipped to its room. A door is a gap with its leaf and the quarter
circle it swings through; the street door has a sill; windows are in the outer wall except
underground; stairs have their treads and an arrow. In a round house each wedge has its
door to the hearth. A room's name is measured before it is written, on one line or two,
no larger than the room allows and no larger than 17 px, and left out where it could not
be read. A scale of two squares, lettered in feet, stands over the plan.

**Checks.** A fourth browser test, `tests/ui-page.py`, goes through the page at a desk's
width and a phone's, 31 checks each: the cover alone; the map with the whole page under a
bar of one line; the tools of each view; the gazetteer's tab and cross; each way a sheet
shuts; the route and Escape; a town's card, the hand over it, Enter, the second tap and
the double-click; the finder; a plan clear of the tools; no fault on the page. The tests
of worlds draw every floor of every kind and shape of building on a pen that counts and
check that none faults, that each floor of several rooms has a door, and that the table
has a hatching for every wall material in use: 11,660 floors of 131 kinds and shapes;
walls slanted 4,107, crossed 1,490, inked 807, dotted 36. The older tests pass as they
did (the start screen, zooming out of a building, the sojourner's panel and its 72
checks).

**Not done.** A sign's picture was still one of the system's emoji, shown in one ink
(drawn since: section 10u). The two types come from Google Fonts, and Georgia stands in where they
cannot be fetched. The page was checked in a browser at a phone's size, not on a phone.
The book's columns go beside the map only on a wide page; between a phone's width and
1100 px the town's page is as it was.

## 10u. Signs drawn in ink *(built 16 December 2026)*

The last pictures on the page that were not its own were the signs over doors: each was
one of the system's emoji, toned to sepia, so a mug on one phone was not the mug on
another, and none of them was drawn with the pen that drew the rest of the page.

**The table.** `data/signs.json` holds 58 signs, each a line drawing on a square of 24
units: an SVG path of lines with round ends and joins, never filled (a dot is a line of no
length), kept within ten units of the middle so that it sits on a round medallion. The
tables that describe houses name their sign where they carried an emoji (`icon` in
`buildings.json` and `shops.json`: "mug", "anvil", "shears"), so which house hangs which
sign is still data, and a new sign is a new row.

| Hung by | Sign |
|---|---|
| tavern, brewery | mug |
| inn | bed |
| smithy, blacksmith | anvil |
| temple; shrine, chandler | an arch with a flame; a candle |
| keep; guildhall; manor | a crenellated tower; a columned hall; a house |
| sheriff's office; moneychanger | scales; a stack of coins |
| mill, granary, miller; watermill; windmill; tide mill; animal mill; water wheel | an ear of grain; a wheel in water; sails; waves; an ox; a wheel of buckets |
| boatyard; fishmonger, fisher's hut; cistern; stepwell | anchor; fish; a drop over a basin; steps down to water |
| stable; saddler; house of the dead; minehead; woodcutter | horseshoe; stirrup; a standing stone; a pick; an axe |
| the shops | basket, pack, crossed swords, shield, bow, sprig, ring, shears, boot, hide, loaf, chart, scroll, key, bottle, lute, saw, jar, gear, dice, gate, logs, cleaver, steaming bath, bolt of cloth, chilli, barrel, goblet, teapot, rug, feather, fox, barber's pole |

Some houses that shared an emoji now have signs of their own: a saddler's stirrup is not
a stable's horseshoe, a moneychanger's coins are not the sheriff's scales, a mercer's bolt
of cloth is not a tailor's shears, a leatherworker's hide is not the ox of an animal mill.

**Where they are drawn** (`render/signs.js`). On a town's map the drawing is stroked on
its medallion in the ink of the map it is on (the ink map's ink; the sepia of
`paints.json` `signs` on the painted map and from the air), a little heavier than on the
page because it is small. On the page it is an SVG in the ink of the words beside it: in
the lists of a town's inns, shops and landmarks, at the head of a building's page, in the
finder, and on a medallion in the key to the town. The sojourner's three save buttons,
which carried an arrow that a phone may show as a coloured emoji, have the tools' own
drawing instead. No table now holds a pictograph.

**Checks.** The tests of worlds check that every sign named is drawn, that every drawing
is hung by something, that each keeps to the round middle of its square (the widest, the
mill wheel, reaches 9.92 of 12), and that no table carries a pictograph. The page's
browser test checks, in a town, that signs are drawn and that no pictograph is typed
anywhere on the page.

**Not done.** A temple has one sign whatever its faith. A people does not yet hang a
sign of its own for a house it calls by its own name (a pulque house and a millet-beer
yard both hang the mug).

## 10v. Town walls at their real width *(built 16 December 2026)*

A reader asked for a deep dive into how wide town walls were and how they were built,
supposing them much thicker than the map drew them. He was right in the main, though not
of every kind of wall.

**What walls measured.**

| Wall | Built of | Through | High | Before it |
|---|---|---|---|---|
| Conwy, a new town of 1283 | stone | 1.7 m | 9 m (5.2 m to the walk) | a ditch; 21 towers in 1.3 km |
| Ávila | stone | 3 m | 12 m | 88 towers in 2.5 km |
| Rome, Aurelian's wall | brick-faced concrete | 3.5 m | 8 m, later 16 | a tower every 30 m |
| Roman town walls generally | stone, brick | 1.5 to 2.5 m | up to 10 m | |
| Constantinople, the inner wall | stone and brick | 4.5 to 5 m | 12 m | towers every 55 m; a terrace 15 to 20 m; an outer wall 2 m thick; a moat 18 to 20 m wide and over 6 m deep: 60 m of works |
| Xi'an | rammed earth faced with brick | 15 to 18 m at the foot, 12 to 14 m at the top | 12 m | a moat 18 m wide and 6 m deep; a platform every 120 m |
| Ming prefectural capitals | rammed earth | 10 to 20 m at the foot | | |
| Khiva, the inner town | mud brick | 5 to 6 m at the foot, sometimes 8 | 8 to 10 m | towers every 30 m; a walk at 6 to 7 m behind a parapet |
| Kano | mud | 12 m at the foot | 9 to 15 m | a wide ditch |
| A lesser Hausa town | mud | 3 m at the foot | 6 m | two walls and three ditches |
| Trelleborg, a ring fort | earth and turf faced with oak, a palisade on top | 17 m | 5 m | a berm of 5 m, a ditch 17 m wide and 4 m deep |
| An English burh | bank and ditch | about 8 m | 2 to 3 m | |

**What that made of the map.** A wall had one thickness for its kind, whatever the town:
stone 3.2 m, brick 3.4, mud brick 4.6, rammed earth 9, and a palisade 1.8 m, which was
its logs and not its bank.

- Stone and brick were about right for a middling city (Ávila, Rome) and wrong at both
  ends: too thick for a small town, too thin for a capital.
- Mud brick and rammed earth were right for a small town and far too thin for a city:
  a great city's wall of earth is five or six times as thick as its wall of stone would be.
- A palisade's bank is as wide as an earth rampart, and was drawn as a line.
- No wall had a ditch, and the ditch is as wide as the wall or wider: at Constantinople
  and Xi'an four times the width of a stone curtain.

**The measures** (`data/walls.json`). Each kind of wall gives its measures as a pair, a
small town's and a great city's:

| Kind | Through at the foot | At the top | High | Ditch | Towers |
|---|---|---|---|---|---|
| stone | 1.8 to 4.8 m | 0.88 of the foot | 7 to 12 m | 8 to 18 m wide, 2.5 to 6 deep | every 60 to 36 m |
| brick | 2.2 to 4.2 m | 0.9 | 6.5 to 11 m | 7 to 16 m | every 52 to 30 m |
| mud brick | 3 to 12 m | 0.45 | 6 to 13 m | 6 to 15 m | every 46 to 30 m |
| rammed earth | 8 to 18 m | 0.76 | 6 to 12 m | 8 to 18 m | every 72 to 110 m, the greater the broader |
| timber | a bank 6 to 15 m | 0.34 | 3.5 to 6.5 m to the top of the logs | 5 to 14 m | every 84 to 60 m |

A town's place between the two is its grade (`data/setting.json`, `defences`): nothing at
600 people and everything at 30,000, by the logarithm; more for a capital and for a rich
town; never less than 0.3 for a fort, which its realm built; and a tenth either way by
the town's own chance. An old wall left inside a newer one has less than half the town's
grade, and its ditch was filled in long ago; a citadel has no ditch, the town having
grown up to it. Where a river runs by, the ditch of a great enough wall is a moat, in six
towns of ten.

**The ground it takes** (`places/walls.js`). Nothing stands in the ditch or on the berm:
the band kept clear outside the wall is now the berm and the ditch (up to 25 m), where it
was the 2.5 m kept inside. The line is still moved out to take in houses near it, so few
are pulled down (in the capital of the first world tried, 11 of 1,901). A lodge for
strangers outside a gate stands beyond the ditch. At a gate the road goes over on a
causeway and the ditch stops short of it.

**The drawing** (`render/walls.js`). From far off a wall is still a firm line with dots
for towers. Once it is 3.4 pixels wide it is drawn to its measures: the ditch with its two
slopes hachured, or the moat's water between its banks; masonry as its two faces and its
walk, with the battlements along the outer edge only (they stood on both); mud brick
with its faces sloping in to a walk under half as wide as its foot, and buttresses on the
outside; earth and timber as a bank hachured down both slopes, with a breastwork of
stakes or the palisade's own logs along the front of the crest. From the air a wall
throws the shadow of its own height. Towers are the size of their wall.

**The page.** A town's Defences row gives the measures ("Stone walls 12 m high and 5 m
thick, behind a moat 18 m wide, 3 gates"), and the key to the town draws its wall in
section, with a man beside it, and gives each kind's measures.

**Checks.** The tests hold each wall to its kind's measures, a town's own wall to its
ditch and an old wall or a citadel to none, a moat to a river, and nothing to stand in
the ditch; and over every world tried, the walls of the greater towns to be thicker than
those of the smaller of the same kind. The sojourner has a 73rd check,
"walls.size-unfit", and copies a wall's measures into each town's record (`wall`,
`oldWall`).

**Not done.** A second, lower wall before the first (Constantinople's) and the terrace
between them. Chinese platforms and gate barbicans as large as they were (Xi'an's stand
12 m out and 20 m across). Thorns in a dry ditch (Kano). Stairs and ramps up to the walk.
A wall's height shows only in its shadow and in the section. Battlements on the inner
edge of the walk.

**Sources.** Wikipedia: Fortifications of Xi'an; Defensive wall; Walls of
Constantinople; Aurelian Walls; Walls of Ávila; Conwy town walls; Ancient Kano City
Walls; Itchan Kala; Trelleborg (Slagelse); List of town walls in England and Wales.
Shaanxi provincial government, "Xi'an City Wall". The Byzantine Legacy, "Theodosian
Walls". Medieval Heritage, "Conwy: town defensive walls". Ávila Turismo, "The Wall".
National Museum of Denmark, "Facts about the fortress" (Trelleborg). AFP, "People and
politics threaten Kano's ancient walls" (2018). Turkestan Travel, "Walls of Ichan Kala".

## 10w. Hexes last: borders decided on the land *(begun 16 December 2026)*

A reader pointed out that the hexes make boundaries in the world that no real world has:
a world is not built round hexes; hexes are laid over a finished world to help a reader
find his way. He asked that the hex be only something seen, and no part of how a world
is made. That is the aim. This is the first stage of it.

**Where hexes are in the making of a world.** The land is made on a fine raster (cells
of 2 map units, about ten to a hex's width) with no hex in it. Then it is sampled into
hexes, and every later stage works hex by hex: how many the land can feed, where towns
and villages stand, fallen empires, realms and provinces, peoples, roads (found hex to
hex, then laid on the land), forts and guard posts, what is known, the ways by sea, the
chronicle. The page too is hex by hex: a hex's villages, farms and fields are laid out
inside that hex and stop at its edge.

**Stage one, built** (`gen/domains.js`, `render/borders.js`). Whose land is whose is
decided on the land's own raster:

- A realm spreads from its capital over the ground itself, slowed by rough country and
  checked at rivers, so its border runs along a river or a ridge.
- A province spreads from its seat the same way, inside its realm.
- What a realm holds is the ground within reach of its own places, measured over the land.
- Each hex then reads off what lies at its middle, for the stages that still ask a hex.
- The map draws borders, and the wash of each realm's colour, from the land's raster as
  rounded lines; none follows the side of a hex.

Worlds are different for it (a saved world is rebuilt once), but of the same kind: in the
first world tried the three realms hold 535, 182 and 166 hexes where they held 519, 181
and 184.

**Stage two, built: what is known.** Word of the land is carried from each place over
the land's own raster (and the water's): cheaply along a road, dearly across the deep,
as far as a place of its rank is heard of. The fog and the dotted line where trustworthy
maps end are drawn from that raster, so the edge of the known world is a line on the
ground; a hex reads off what lies at its middle. (In the first world tried 600 hexes are
surveyed where 536 were.)

**Stage three, begun: where towns stand.** What the land can keep is reckoned at spots
a third of a hex apart over the land itself (`habitability.js`, `landKeep`): the food
of the country within two and a half hex steps of the spot, the nearer counting more,
and whether there is water at it. Capitals, cities and towns are founded on the best
of those spots, wherever in a hex they fall, and keep their distance from one another as
the crow flies. The hex a spot falls in then holds the town. Not yet off the hexes in
this stage: a town's people are still reckoned from its hex's keep; its exact ground is
still looked for inside that hex; villages, mines, forts and daughter villages are still
founded by the hex; and there is still one place to a hex.

**Founded only where the land supports it; a capital is a seat, not a size**
*(17 December 2026; `data/setting.json`, "founding")*. A world no longer has a set number
of capitals, cities and towns put on its least bad land. A spot's worth is what the land
round it can feed, raised by up to six tenths where mining country (hills and mountains)
lies within a day of it. A city is founded only where the worth is 38 or more and there is
water at the spot; a town where it is 26 or more; as many as the land supports, up to
nine cities and eighteen towns, kept apart as the crow flies. In four worlds tried that
gave 4 to 8 cities and 17 or 18 towns, several of the towns standing in mining country.

A capital is where a government sits. Each realm's seat is chosen among the places
founded, by worth, by how well it can be held (hill country, a river) and by chance: it
need be neither the best spot nor the largest place, and may be a town (the page then
says "Capital, a town in size"). The court adds four tenths to its people.

**The ways travel takes of itself** (`habitability.js`, `naturalRoutes`). Roads are laid
after towns, so "road access" at a founding has to come from what the land offers before
any road. Travellers are sent between the thirty best-fed parts of the land, the more of
them the more those parts could feed and the nearer they lie, each by the easiest going:
round water, over the lowest ground, a river costing a good deal to ford. What passes
over each piece of ground is counted, between a way's two ends and not at them. A spot on
a busy way is worth up to half as much again, and one where a way fords a river a little
more. In two worlds tried, cities stand on ways carrying 0.54 and 0.57 of the busiest
and towns 0.43 and 0.47; six of 26 places and three of 25 stand at a ford. The town's
page has a row, "Why here", that says it: the land, the way or the ford, the mines.

Two faults these worlds showed were mended by asking the land and not the hex: a river
that runs by a place is by it whether or not its hex was counted a river's (a village's
own map found its river and the world's did not), and a place whose hex has a tarn in
it but which stands out of reach of the water is not called lakeside.

**A way improves where enough passes** (`data/setting.json`, "crossings" and
"founding.routes"). A crossing is a ladder, and each step is taken when the traffic
over it will pay for it:

| Step | When |
|---|---|
| ford | a river no wider than 45 m is waded for nothing |
| ferry | once 12 travellers a day and 0.15 more for each metre of water pass (a busy ford gets a ferryman), or wherever the river is too wide to wade |
| bridge, of timber | when the traffic pays for the span: 40 a day for 20 m, 170 for 60 m, 550 for 150 m; less with a town or a city at its foot; none longer than 320 m |
| bridge, of stone | with three times that traffic, or a city at its foot, or where the realm keeps an imperial road |

A bridge draws to itself three tenths of the traffic of the lesser crossings of the
same river within twelve miles, busiest bridge first, which can leave a ferry a ford.
Every crossing knows its next step and how many more travellers a day would pay for it
(`crossingNext`), and the hex panel says so: "A ferry over 62 m of water, with about 48
travellers a day. 131 more a day would pay for a bridge."

The ways travel takes before any road improve the same way. Travel is sent twice: after
the first sending, a crossing that carries enough (three tenths of the busiest ways' on
a narrow river, six tenths on a wide one) is taken to be bridged and costs little to
cross; in the second sending the ways gather at those bridges, and a town founded there
is worth more than one at a ford. In two worlds tried, 6 and 7 places were founded at a
crossing busy enough to bridge.

**Roads on the same ladder, and towns and roads growing together** (`roadlines.js`,
`growTogether`; `data/setting.json`, "roads"). A road is what the traffic along it pays
to keep: a footpath, a cart track from 5 travellers a day, a made road from 30, a paved
highway from 180. Traffic is no longer reckoned from a road's own two ends: travel is
sent over the whole network, between every pair of towns (by their people and the miles
between) and from each village to its market, by the quickest roads there are, and a
road carries whatever passes over it. That is done in three rounds:

1. travel is sent over the roads as they are;
2. each road becomes what its traffic pays for, and a better road is quicker;
3. each town grows by what passes through it (6 parts in a hundred for every doubling
   beyond 80 travellers a day, up to 30), and a bigger town sends more;

and round again. So a town on a trunk road grows, a road between growing towns is made
up, and a made road draws the traffic of a worse one beside it. In three worlds tried,
of about 130 roads 18 to 26 are highways and 26 to 42 made roads, and 16 to 19 of some
25 towns grew by trade, from 3 to 30 parts in a hundred. The hex panel says what each
road is and what would improve it ("Cart track, with about 22 travellers a day. 8 more
a day would make it a made road"), and a town's "Why here" says what trade added.

**Places change their kind by growing** (`roadlines.js`, `promotePlaces`;
`data/setting.json`, "roads.promote"). The growing is done as soon as the people are
first reckoned, before places are set on their ground and given their lords, so that
what follows treats a place as what it has become:

- A village becomes a market town where roads meet (three ways or more out of it) or
  where 60 travellers a day pass, if no town stands within three hex steps: the busiest
  first, no more than four in a world.
- A town becomes a city where trade has added a fifth to its people and 300 travellers
  a day pass through it: no more than two in a world.
- The people are then reckoned again, and what trade added is added again.

In three worlds tried, two towns in each became cities, and none, one and two villages
became towns (one of them at a crossroads). The page says so: "It was a village, and
grew into a market town where the roads meet."

Not done: a wholly new town is not founded at a crossroads where no village stands; a
place does not shrink when a better road passes it by; the map draws a highway no
heavier than a made road; a road's line on the ground is laid once, not re-laid as it
is made up.

Not done: the ways are not drawn on the map; the roads laid later do not yet follow
them; travel by water (along a coast, down a river) is not counted.

(Two faults the new worlds showed were mended on the way: a shaped field whose outline
chance had dented is given its hull, and a town on a bent bank gets a shorter wharf
rather than none.)

**Roads find their way over the land** (`gen/landways.js`). Every way that is asked
for (a village's track to its market, the links between towns, a fort's supply road, an
old empire's roads) is now looked for on the land's own grid of spots, a fifth of a hex
apart, and not from hex to hex: by the easiest going, round water, over a river where
the ways of travel ford, ferry or bridge it (the same crossings the founding of towns
used), and along a road already made rather than beside it. The hexes a way passes
through are read off it afterwards, each once and each next to the last, for the stages
that still ask a hex; and the road is laid on the ground through each hex where the way
passed, not through the hex's middle. Still by the hex: a way keeps to hexes counted as
land, and a road "already made" is known by its hexes being marked.

A citadel's yard no longer creeps (found by the new worlds): looked over four times, its
wall went out a street further each time round whatever stood in its way, until one took
in a quarter of its city and pulled down fifty houses. It now goes round its neighbours
no further than `reach` from where it was first drawn, and of a wide, a middling and a
close yard takes the one that costs fewest houses.

**Every place is founded on a spot of the land.** After the towns, the lesser places
are too (`data/setting.json`, `founding.places`; distances in hex steps as the crow
flies): a village on the best-fed ground within a day or so of its market town, a
village's walk from the next; a mining camp on hill ground with mountain close above it
and a market within reach; a fort for a reason read off the land a step away on its
eight sides (mountain on three of them for a pass, another realm's ground for a border,
no realm's for the edge of the wilds); a guard post a little back from the very point
where a road's own way crosses from one realm's ground to another's; a daughter village
at a spot of a road's way. Each remembers its spot (`s.at`). The ground a place is built
on is then looked for round that spot and not round the middle of its hex, each mile
from the spot counting against a piece of ground, and no place takes ground within
`sited` of one that chose before it (the greater choose first): so a town founded at a
ford stands at the ford, and two places in neighbouring hexes do not end up side by
side across the hex's edge.

**The country close up has no ruled edge** (`places/cells.js`; `data/setting.json`,
"districts"). The villages, farms, fields and lanes are still laid out a district at a
time, but a district is no longer a hex: its bounds are the hex's edges moved this way
and that by a slow sway and a finer one, as a parish boundary wanders, so the fields no
longer stop along a straight line twelve miles from the last one and the six-sided
shape does not show through the land. Which district a point is in depends only on
where the point is, so the two sides always agree on the line, a field or a hamlet is in
one district only, and neighbouring layouts cannot lie over one another (the tests look
for both). Near a town or village the sway dies away, so a place stands well inside its
own district; and a lane passes from one district to the next at a point of the true
bound, not of the ruled edge. What this is not: the layouts on the two sides of a bound
are still made separately, so field systems change at it (as they do at a real parish
bound), and a village cannot plough ground across it.

A great building the wall spared is not made a dwelling afterwards (found by the new
worlds): where foreigners keep to one quarter their factory is moved there and its old
house becomes a home, but a factory standing hard against the citadel's wall had been
spared when the wall went up for being a great house, and as a home it stood in the
wall. It stays what it was.

**Peoples are blended on the land** (`gen/culture.js`, `blendCultures`). How far each
piece of ground lies from each people's own country is measured over the land itself
(round a bay, not across it), and from the middle of each old empire; the blend is kept
as a raster of the land a third of a hex across (`domains.peoples`: each people's share of
every cell, and which old empire's layer lies under it). A hex reads the blend at its
middle, a town or village at the spot it was founded on, a hamlet where it stands. The
map's Peoples layer is drawn from the raster, read smoothly between its cells, so one
people shades into the next across the country and no hex is one flat tint. Still by the
hex: a people's own country is its provinces, whose bounds are on the land already, but
the people a hex is said to be "of" is read at the hex's middle.

**The country people are counted on the land** (`gen/population.js`; `data/setting.json`,
"country"). The land's grid of spots (a fifth of a hex across) carries, for each spot,
the custom its people settle by, the place it is worked from and how many people live on
it (`domains.country`).

- *Custom.* Hamlets in rough country, villages near a border or where the land is little
  known, estates in patches of an old empire's warm heartland where the ground is good,
  lone farms under a strong realm where good ground is thin: the old rules, but each
  asked of the spot. Distance from a border is measured over the land, "how much good
  ground" is that of the country within half a hex of the spot, and the patches of
  estates wander by a slow noise where they used to be blocks five hexes square.
- *Market.* Each spot is worked from the place that reaches it most cheaply over the
  ground, along the roads' own ways where there are roads, and no further than `reach`.
- *People.* What the spot's kind of country carries wild, plus what its good ground
  feeds under its custom, or a twentieth of that where no market reaches.

A hex reads what its ground comes to: its people are those of the spots in it (each spot
shared out by quarters), its custom and its market those of most of its ground. A market's
country folk are those of the ground worked from it; a village is of the custom of the
ground it stands on. And the country close up is laid out by the ground and not by the
hex: each piece of good ground in a district is of its own custom and market, each custom
houses its own share of the district's people, and a village, estate, hamlet or farm is
put only on ground of the custom it belongs to. So where villages give way to lone farms,
or where a market's reach ends, is a line across the country and can pass through a hex.

**The hex crawl measures on the land** (`gen/hexcrawl.js`). The place whose country a hex
is in is the nearest by distance on the land from the hex's middle to where the place
stands, and "on a border" or "on the frontier" is read off the realms' raster a step from
the middle on eight sides, not off the six hexes next to it. A town's or village's own
land (`cap`) is that of its founding spot, and a daughter village is judged by what the
ground carries where it would stand.

**A place has the facts of its own ground** (`gen/settlements.js`, `groundAt`). A town or
village used to take its kind of country, its coast, river and lake, and so its produce,
from its hex: a village five miles inland was "coastal" because its hex touched the sea,
and one in a wood in a hex of open plain grew the plain's crops. Now the kind of country
is that of the spot it was founded on, and the sea, a lake or a river counts only if it
lies within reach of that spot (`founding.places.ground.water`: two miles for a village,
three for a city: as far as a place of that size will shift to stand by it). Produce is
drawn for that ground. Since a place is no longer dragged across its hex to the water,
it is founded at the water in the first place: a city must have water by its own ground,
a town with water in the country round it is founded at the water, villages much prefer
ground with water by it, and a spot with the sea by it is worth more for its harbour
(`founding.harbour`). About a third of places stand in country unlike their hex's.
(Springs and cisterns are still the hex's.)

**The settled country has no six-sided edge** (`findCore`; `founding.heart`). How far
villages, mines and forts may be founded from the heart of the country was so many hex
steps, which gave civilisation six straight sides. It is measured on the land: a rough
round as large as the hexagon was, that swells and draws in a little as it goes round,
asked of the spot a place is founded on.

Found by the new worlds and mended: a lane that was one long stride between two fixed
points ran ruler straight (it now goes by the ground half way); a guard post so small
that its two gatehouses left no corner clear had one tower (it has two, at the corners
furthest from its gates); and the test that a lane leads somewhere still looked for the
hex's ruled edge where a lane now ends at the district's true bound.

**Districts and their neighbours** (`data/setting.json`, "districts"). A district is
still laid out without knowing what its neighbour put on the other side of their bound,
which let two villages stand side by side across it (in one world's sample, four pairs
nearer than 0.7 of the room such places keep, the nearest at half). Each district now
keeps `keep` of a place's room back from the bound, so a village on one side and one on
the other are no nearer than villages are anywhere (nearest pair in the same sample:
1.08 of its room). And two neighbouring districts that are both peopled and worked from
a market are joined by a lane, over `lanes.share` of such bounds: it passes the bound at
the same point whichever side asks, and each side carries it on to the nearest way it
has. Before, a lane crossed a bound only to bring a roadless district to its market.
Still not done: a village cannot plough ground across a bound.

**A hex may hold several places, and villages stand close together on good ground.**
Measured first: with the old spacing the one-place-to-a-hex rule refused 0 and 2
foundings in two worlds and held back the ground of 7 and 11 places of about 140. What
kept named places apart was the spacing rule (a village no nearer a town than 0.9 of a
hex step, no nearer another village than 1.7), not the hex. Closer villages needed both
the rule changed and the hex opened.

- *The hex opened.* `hx.places` lists every place in a hex; `hx.settlement` is its chief
  one, the greatest (`seatPlaces`). The others are its companions: villages only. A
  companion has no road of its own on the map (the roads still go from hex to hex, to the
  chief place); it stands in the hex's close-up as a place of the map with its own mark,
  farms the ground round it, and is joined to the ways by a lane, which is its way out
  on its own page ("Cart track to ..."). The page finds a place by where it stands, not
  by its hex; the hex panel lists the others that stand there; a district's bound stays
  calm round every place in it.
- *The rule changed* (`founding.places.village`). A village may stand a quarter of a hex
  step (three miles) from its town, and villages are `apart[0]` from one another on the
  best ground and `apart[1]` on the poorest, so they crowd the good land round a town as
  real villages do. A greater market has more of them (`most` by its size).
- *What came of it.* About 200 to 250 places to a world where there were about 130; 45
  to 73 of them companions, in 37 to 46 hexes; a village's nearest place is 5.5 to 7.9
  miles off at the median and under 2 at the least.
- The finder lists greater places first among names that match alike (a city is not
  lost behind thirty villages), and goes to where a place stands.

**A road goes through the places that stand by its way** (`gen/roadlines.js`). Looked at
again, most of what was thought hex-bound in the roads was already on the land: a road's
way is found over the land, its line is laid by a finer search that follows roadbeds
already there, and two roads join wherever their lines meet. What was still by the hex:
a road tried to go through the *chief place of each hex it passed* and no other. It now
tries every place of those hexes, companions too, in the order its way comes to them,
goes through each one that costs it less than the place is worth and passes the rest
by. A companion the road goes through is on the map's road, with the road leaving it
both ways on its own page; in one world 27 of 45 companions are. The others keep their
lanes. Left as they are, because travel is by the hex: a road keeps to hexes counted as
land, a hex is marked as having a road, and traffic is reckoned over the roads' hexes.

**The old empires are sited on the land** (`gen/history.js`). An empire's heart and its
cities were picked from the hexes with the most food by the first rough reckoning, hex
steps apart, and a lost city's ruin was dropped anywhere in its hex. Now the heart and
the cities stand on the best-fed spots of the land (the same spots the towns of the
present are founded on), an empire's reach and the room between its cities are measured
as the crow flies, a living town counts as the old city if it stands within a hex step
or so of the spot, and a ruin has its own spot: the map draws it there, the country
close up shows it there (it was four miles off on average), and an old road to it ends
there. Old roads are found from spot to spot. Whether a place lies within an old
empire's reach, for the chronicle and the calendar, is measured on the land too.

Found by the new worlds and mended: an estate's house named "Nameless" where its people's
habit of naming wants their word for such a house (it is given the word); and a village
with a landing on a great river that the world did not count, because a brook ran nearer
(the world now sees any boat-carrying river within a place's reach, as the town's own map
does, and judges it by the place's own country).

**Hexes last (the world).** The world is now built with no hexes in it at all. No stage
of the making has a hex to ask: places are founded on spots of the land, roads and old
roads find their way spot by spot and are laid from place to place, realms, peoples,
knowledge and the country folk are rasters of the land, the seas are charted on the
water itself (its bodies numbered as a boat sails them, each place's boats on the nearest
open water), ranges and forests are named off a coarse square picture of the land, and
the chronicle's battles are fought at points. The first reckoning of the land (water,
food, what ground could feed) is of spots; springs are points with dice of their own.

The very last stage, *Laying the hexes over the land* (`gen/overlay.js`), samples the
hexes off the finished map and gives each its readings: its country and water, its realm
and people, which places, roads, ruins, sea lanes and battlefields lie in it. A hex that
has a place or a road in it is land, whatever the sample says. Nothing reads a hex before
that stage, because there is none.

**Hexes last (the country close up).** The country close up (villages, farms, fields,
lanes) is laid out a district at a time, and a district was a hex with wandering edges.
Districts now come from the land and the places on it (`places/districts.js`, from
`data/setting.json` "districts"):

- every named place is the middle of some ground of its own; a lesser place within
  `size.join` miles of a greater shares the greater's district;
- the open country between is filled with middles of its own, dropped on the land by
  the world's dice so that none is within `size.apart` miles of another (nine miles gives
  districts of about a hex's 125 square miles, and about as many of them as hexes);
- a point of the land belongs to the middle nearest it, after the slow sway and the finer
  one that keep any bound from being a ruled line. Near a place the sway dies away.

A district has neighbours (those whose ground touches its own), a bound with each, and a
gateway on that bound where a lane may pass: the lowest dry spot along it, the same
whichever side asks. It has its own readings of the land (its people, their custom and
market, its kind of country, its realm and people) made the way a hex's are, from the
rasters. Its map (`places/country.js`, with `places/fields.js` and `places/tracks.js`)
is drawn about the middle of the ground it holds, out as far as that ground goes.

The page keeps and draws the close-up by district. A hex is still what one points at: its
panel reads the districts that lie under it (a hex may take in parts of several) and
counts the places and the good ground that fall inside its own six sides. A village of the
close-up is known by its district and its number there (`#land=…&place=…`).

What the hex crawl finds in a hex (a feature, a landmark) is of the hex, so it is marked
last and shapes nothing: each find lies at a spot of its hex, and is drawn on the map of
whichever district that spot is in.

**The proof.** `node tests/overlay.mjs [seed] [dx dy]` builds the same world twice, the
second time with the whole hex grid moved (by 7.3, 5.1 units unless told), and compares
every stage and every record of the finished world but the hex readings themselves; then
every district, and a dozen of their maps place for place, lane for lane and field for
field (all but the finds). It says *the same land wherever the hexes are laid*, or names
the first stage, part and field that differ. All four test worlds pass. Anything that
ever lets a hex shape the world or the country again fails it.

**What a hex still is.** A reading of the land and a way of pointing at it, and the unit
of travel: the hex crawl, the route tool and the sojourner move hex by hex, at so many
hours to a hex, and what the crawl finds is found by the hex. That is what the hexes are
for. Nothing is generated by them.

### 10x. The map stays a map

**Marks, not streets.** However close the map of the world is brought, a place on it is a
mark and never its streets; those are seen by going in. The map goes only as close as
`deepest` pixels to the mile (`data/marks.json`): close enough to tell one farm from the
next, and no closer. Before, it zoomed until whole towns were drawn on it, over their own
fields and each other's names.

**More marks.** The marks are in `data/marks.json`. A named place takes its tier's mark,
or its kind's for the lesser ones, in the size its people reach: a capital and a great
capital (a second ring), a city and a great city (a tower at each corner), a small town
and a town (a second ring), a village and a large village, a fort and a castle (in its
bailey), a mine and a great mine, an estate, a crossroads hamlet, a guard post. A place
that keeps boats has a little boat drawn at its side. A mark is never smaller than the
ground its place covers. The villages, hamlets, estates and farms of the close-up have
marks by size too: so many houses, a green, a shrine, a great farm's yard, an estate's
wings. The map key draws the same marks.

**A town is the map drawn closer.** A town's own page is now in the map's own ink: every
house, tree, field and street where it stands, with no shadows and no hill shading (its
contour lines tell the lie of the land). The view from the air is still there, behind the
same button, as the thing asked for and not the thing shown first (the layer is `air`).
Its trees are little drawings in the pen of the map's woods, each standing where the tree
stands: twenty-odd forms of broadleaf, fir, pine, palm and shrub, each in several hands
(`data/marks.json` "trees", `render/inksymbols.js`), and which one a tree gets is settled
by where it stands.

**A town is shown only as far as it is drawn.** A town's map is drawn out to `city.B` from
its middle (its streets, fields, water and the roads leaving it all end there). The view
is kept inside that: it zooms out until the drawn ground fills the page and moves until
the page's corner meets its edge. Before, the page could show past it, where roads
stopped dead and a lake ended in a ruled arc.

**Looking ahead.** The country close up is laid out before it is asked for
(`data/marks.json` "ahead"): once the map is near the zoom at which the close-up first
shows, the districts round the middle of the view are made while the map lies still,
nearest first; in the close-up, those a little beyond the view. Nothing is made while the
map is being moved.

**Chimneys.** Where a fire's smoke goes is its people's way of building
(`data/setting.json` "smoke"; each style pack's and each kind of building's own `smoke`):
stone-and-slate towns have a chimney on nearly every house, thatch and turf mostly a
louvre or a smoke hole, flat-roofed towns few of either. A forge, an oven, an inn or a
manor always has a stack. They are drawn on the roofs once one is close enough to see
them.

**Trees by species.** A town's trees are now of named species (`data/trees.json`, fifty-one
of them; `places/trees.js`), each with where it grows by the same rules as everything else
that follows the land (`needs`, `not`, `likes`, `weight`). A town's own trees are the four
species that suit its land best, with waterside ones (willow, alder, poplar, tamarisk,
bamboo, mangrove) along its river and shore: fir, spruce, birch and larch in the cold
hills, tamarisk and date palm in the desert, oak, elm and ash on the plains. Two things are
let off the rule, as asked. An orchard is planted: it is of the tree its crop names (apple
and pear, olive, date palm, coconut palm, spice tree), or else of any orchard tree the
climate would not kill, native or not. And a town, city or capital has exotics in the
gardens of its middle (one tree in twenty, ten or seven): cedar, cypress, plane, orange,
pomegranate and the like, species that could not grow wild there but live if tended. A
village or a fort has none, and a `tender` species lives only where it is warm. A burying
ground has one kind of tree (yew, cypress). The town's page says what grows there. Each
species has drawings of its own (birch, willow, cypress, cedar, olive, baobab, banyan,
bamboo and so on: about 250 in all, on `tests/tree-sheet.html`), and the map's woods are
of their climate too: birch among the firs toward the north, pine and cypress in the warm
hills, jungle in the wet heat, thorn trees on the hot grassland.

### 10y. What draws people where: loose quarters

A town used to be cut into wards with a rule for each: a list of buildings for the docks,
another for the market, and a shop's trade drawn from its ward's own list. Quarters are now
loose (`places/pulls.js`, all of it from `data/pulls.json`). There are **pulls**: places
in the town that make some things likelier near them, each fading with distance.

| pull | where it is | what it gathers |
|---|---|---|
| waterfront | the harbour or wharf, and the bank and shore that boats use | warehouses, fishers' huts, fishmongers, boatyards, sailors' taverns; chandlers, coopers, spice merchants |
| old town and market | the first middle and any market | shops, inns, guildhalls; jewellers, mercers, moneychangers, scribes |
| barracks | the keep and the first few barracks | soldiers' homes, taverns, smithies; weaponsmiths, armourers, fletchers, gambling |
| gates | where each road in first meets built ground | inns, stables, smithies; saddlers, outfitters, carters |
| edge | wherever the town is thinly built | farmhouses, woodcutters, hovels, barns |
| temple | the temple | shrines; chandlers, herbalists; priests, almsmen |
| high ground | the top quarter of the rise the town is built on | manors; jewellers, wine sellers |
| foul end | where the river leaves the town, or the side the wind blows to | workshops, hovels; tanners, dyers, butchers, potters |
| works side | toward what the town makes (only a place that makes something) | smithies, workshops, warehouses; masons, sawyers, millers |

A spot feels several at once. A ward's mix of buildings is kept, but each kind in it is
made likelier or rarer by the pulls on the spot, and each pull brings kinds of its own
(chiefly where it is felt, and a `stray` few anywhere: the odd warehouse uptown). Nothing
is forbidden anywhere.

**The economy inside the economy.**

- *Ground has a worth* (0 cheap to 1 dear): dear at the middle and on the hill, cheap at
  the edge and the foul end. Great houses take dear ground and hovels cheap; a household
  is richer or poorer by it; a shop's and a tavern's prices are up to a fifth dearer or
  cheaper by it.
- *Trades gather or keep apart.* A second goldsmith is likelier beside the first, so
  streets of one trade form of themselves; a baker, a butcher or a general store is
  likelier where there is none yet, since every street needs one. How many of each trade
  a town has is still the table's business; the pulls only say where.
- *A ward's own list of trades is kept loosely*: any trade may open anywhere, one from
  outside the list being about a tenth as likely.
- *Goods are cheaper where they come in*: fish by the water, the farms' own at the edge.
- *Who lives where*: a house's householder is drawn from what any house may hold and from
  the folk of the pulls on it: soldiers and armourers by the barracks, fishers and boatmen
  by the water, farmhands at the edge, tanners at the foul end, priests by the temple.
- *Customers*: when a house is turned to a tavern, an inn or a smithy to make up the
  town's number of them, the houses that suit that trade's pulls are the likeliest.

**Named quarters.** A named quarter of a kind that belongs somewhere (the user's own table
of district traits says what kinds there are) is put where the pull that suits it is
strongest: Military by the barracks, Portage by the water, Rich on the hill, Hazardous and
Poor at the foul end. A quarter named for a trade is where that trade's shops are five
times likelier, so the Quarter of the Tanners is where the leatherworkers are.

**How strongly a town sorts itself** is drawn for each town (0.55 to 1.6): some keep
every trade to its own street and some are a jumble. The town's page says which.

**Seeing it.** The ground of a town's map has a faint wash by what is felt there, and the
roofs lean to the same colour: blue by the water, ochre in the old middle, grey-violet by
the barracks, green at the edge, gold on the hill, brown at the foul end. The key to the
town lists them first, each with what has gathered under it in this town; a building's
page says what its spot is by and whether its ground is dear or cheap.

The pulls throw dice of their own, so a town's streets and lots are what they were.

### 10z. Off the page's own thread *(built 19 December 2026)*

Laying out a district of the country took about a fifth of a second on a desk and a good
deal longer on a phone, and a large town most of a second; both were done on the page's own
thread, so the map stopped under the finger each time. Now both are made on a thread of
their own (`js/places/worker.js`, asked through `js/ui/places.js`):

- The page sends the finished world to the worker once. After that it asks for a
  district's map or a town and goes on drawing; the district shows when it comes.
  Entering a town not yet made shows "Laying out the streets…" over a map that still moves.
- Everything is made from the world's seed, so what the worker makes is what the page
  would have made. If a browser will not start the worker, or it fails, the page makes
  them itself as before.
- Functions cannot be sent between threads, and both things carried functions. A
  district's map now carries the numbers its questions are answered from, and is given
  its functions again on arrival (`dressMap` in `places/country.js`): the map made here and
  the map sent across answer alike. A town is harder (its questions lean on everything
  that laid it out), so everything the page asks of a town is read off once as plain
  numbers (`places/townview.js`: the height of its ground, where its pulls are felt, which
  stretches of street cross water) and the page asks only that.
- Tested: a town and its district's map are copied as they would be sent, and must give
  the same street crossings, the same heights, the same households and the same answers
  about the ground (`tests/run.mjs`).

### 10aa. The same world, sooner *(built 19 December 2026)*

Building a world took about 17 seconds on the test machine; it takes about 12. Nothing
about the world changed: a fingerprint of every number in it is the same before and after.

- The flood that finds where water runs is run sixty times over every cell of the land. Its
  heap is now worked in place, popped and pushed in exactly the order it was.
- The distance from each cell to each mountain range was measured to every stretch of the
  range; now the nearest stretch is found by squares and only that one measured. Out at
  sea, where mountains count for nothing, it is not worked out at all.
- The searches that spread realms, provinces and natural routes over the land share one
  heap kept in typed arrays (`js/gen/heap.js`), sifting as the old ones did so that things
  of equal cost still come out in the same order.
- What remains is the erosion itself. Making it cheaper would change the worlds, and was
  left alone.

### 10ab. On the home screen, without the network *(built 19 December 2026)*

The site can be installed (`manifest.webmanifest`, the marks in `icons/`) and opens with no
network (`sw.js`). The site has no build step and its tables may be edited by hand at any
time, so the rule is: **never show an old file while a new one can be had.** Every file
is asked of the network first; the kept copy is used only when the network does not
answer. All the site's own files are fetched and kept when the worker is installed, so
that parts never opened (the sojourner) are there too. The list of them is written into
`sw.js` by `node tools/offline.mjs`, and `node tests/offline.mjs` fails while it is out of
date. Worlds already built are kept by the browser as before, so a saved world opens
with no network; a new one can be built with none too.

### 10ac. Storylines *(built 19 December 2026)*

Three things for whoever runs the table (section 0), all in `data/stories.json` and
`js/gen/stories.js`. None of it adds to the world or is kept with it: it is read off the
finished world, from its seed, the same whoever asks.

- **What is happening now.** One or two things in each realm, drawn from what is true of
  it: an old ruler failing where the ruler has reigned long, a new one not yet sworn to,
  a watched border where there is a neighbour, tax resisted where order is weak or there
  was a rising, a road not safe, a great fair, sickness on a river, a failed harvest,
  diggers at a real ruin, trouble at a real mine. Each names real places and people (the
  governors of the provinces, by name) and is shown on the world's page and on the pages of
  the towns it touches.
- **Threads.** Each is three or four steps in different real places: a caravan lost on an
  actual road, with the hex where the ruts turn off and the ruin they lead to; two
  governors' claims to one seat, with the two seats, the town where the oath was witnessed
  and the capital; a sickness along a river, traced upstream to its source; the two halves
  of a seal in two ruins of the same fallen empire. A thread is listed on the world's page,
  and each place it passes shows its own step.
- **Talk of the town.** Every place hears a few things, more in a city than a village: a
  ruin near by, a war of the chronicle and where it was fought, a good the town lacks and
  the real town that makes it, the realm's news, the opening of a thread within a few days'
  travel, a find of the hex crawl, the nearest crossing, gossip about a real governor, and
  (once the town is laid out) a quarrel between two of its real quarters. **Some of it is
  wrong.** Each thing said is marked true, partly true, false or gossip, with what is
  really so beside it. A tavern's keeper tells two or three of the town's rumours, not
  the same ones at every bar.

**The logic.** A line may be used only where its `needs` are met by what is known of the
realm, in the same way as every other table (`gen/traits.js`). What a line is *about* is
found by a "cast": `road` finds a real road between two towns of the realm, `rivals` two
governed provinces, `river` two towns on the same river, `ruinPair` two ruins of one
empire, and so on. A line whose cast cannot be filled is not used. Which lines are drawn,
which places are cast, and which rumours are true are all thrown by the world's seed.

**Adding to it** is adding to the table: a new piece of news is a `needs`, a `cast`, and
its lines; a new thread is a cast and its steps, each `at` one of the cast's places. A new
*kind* of real thing to point at needs a new cast in `gen/stories.js`.

Tested for every world (`tests/run.mjs`): every realm has news; every line is filled in;
every place named is real; every thread passes through three different real places; what
is marked true names the real thing at its real distance; and the talk is a mix of true
and false.

### 10ad. What seven walked worlds found *(19 December 2026)*

Seven worlds were walked by the sojourner on a desktop machine (about 160 seconds each;
3,400 to 4,500 miles, 23 to 29 towns a world) and the record sent back: 73 checks a
world, 511 in all. **One flaw was found**, and following it up found two more of the same
family that the sojourner could not have seen, because it stops only at towns.

1. **A harbour town on a cliff** (Fengyang, pop. 1,060, in `wyrm-amber-174`: fourteen
   houses, 670 people "beyond the plan"). The district's map gives the land its own
   bumps and let them die away over the last furlong before the water, so that the land
   should come down to a shore. Over a furlong, a hill two hundred metres high made a
   cliff of itself: a band of ground steeper than 1 in 2 all along the shore, exactly where
   a harbour town stands. The bumps now die away gently over most of a mile
   (`SHORE_FADE` in `places/country.js`). Fengyang has its houses.
2. **Villages on rivers with half their houses.** Checking every village of a world for
   the same thing found 40 of 148 with over a quarter of their people beyond the plan,
   every one of them on a river: the river cut their small ground in two and its flood
   meadow took the rest. A place that has not the houses its people need now builds on
   outward beside those it has, on dry ground, nearer the middle sooner; a village set
   wholly on a flood meadow builds on the higher parts of it and keeps back only from the
   bank (`places/city.js`, "Hemmed in"). A place that already has its houses is untouched.
   2 of 148 remain short, both of about 100 people.
3. **Estates of two hundred people with a dozen buildings.** An estate was always laid
   out with twelve buildings however many it held. It now has the lord's house, its
   barns, and a roof for each of its households (`places/size.js`).

`tests/run.mjs` now holds every place of over 200 people to the rule the sojourner
applied to towns: no more than a quarter of its people left to live beyond its plan.

**The findings alone.** The whole record is half a megabyte a world, nearly all of it the
journal. A flaw is mended from the world's seed and the name of what was wrong, since the
world can be made again from its seed. The sojourner's panel now saves (or copies, to
paste into a chat) **the findings**: each flawed world's seed with its flawed checks and
their examples, the seeds found sound, each check's total, and any world that could not
be walked, with the error it stopped on. Seven worlds come to under two thousand letters.
The whole record and the journals can still be saved.

### 10ae. What fifty walked worlds found *(20 December 2026)*

Fifty worlds were walked (1,341 towns, 183,000 miles; 73 checks a world, 3,650 in all)
after the mending of 10ad. Sixteen worlds had something set down against them, under six
heads. **Three were flaws of the world and three were flaws of the sojourner's own
measuring**, and each is told apart here because the two are mended differently.

*Flaws of the world, mended in the world:*

1. **Namesakes.** One people (the Liang) could make only 140 different place-names, and
   another (the Akitsu) 168, where a world has two or three hundred places: one world had
   forty pairs of towns and villages of one name, and six of its provinces were "governed
   from Wuhe" with two Wuhes on the map. Both peoples now have 468 names to give
   (`data/families.json`), and where a name is still taken after twenty tries the second
   place of it is told from the first as such places are: Lower Wuhe, New Hanzhou
   (`data/names.json`, "again"). The sojourner now counts namesakes directly.
2. **A tale told of a town it does not fit** (the same tale, in four worlds). A town
   with no river, shore, lake or spring was handed a cistern at the world's very last
   check, after the tales had been told: so a tale that cannot be told of a place with a
   cistern was told of it. What a town drinks is now settled before the town is described
   or told of (`giveWater` in `gen/validate.js`).
3. **An eel fishery on a river that was not there.** A boom town takes its cause from
   what it lives on; one said to fish, with no water near, had no cause its ground
   allowed and was given one at random. It now booms on another count that its ground
   does allow (`gen/history.js`).

*Flaws of the measuring, mended in the sojourner:*

4. **Forts "fed through another realm"** (ten, in six worlds). The world feeds its forts by
   roads that keep to their own realm's *land*; the sojourner asked the *hexes*, and a
   road that keeps to its own ground may still cut the corner of a hex that is mostly
   another's. The check now asks the land the roads were laid on (`roadReach` in
   `gen/landways.js`), as "hexes last" requires of everything. All ten are sound.
5. **A brook 244 metres wide.** A capital on a brook had a great river clipping the far
   corner of its map; the page told the width of the great river and the check set it
   against the brook's water. The water is now that of the same river whose width is told.
6. **A port with nowhere to sail.** It stood 170 miles from the next port as the crow
   flies, on the same sea, and about seven hundred by water, with the land between. The
   check now measures by water, as a ship must go (`sailCosts` in `gen/sea.js`).

*And one more, found in the mending.* Giving two peoples more names changed one of the
test worlds, and in the changed world a road ran 2.2 miles in a river. A road goes
through the places that stand near its way, in the order it comes to them; that order
was taken from the nearest point of the way, and a way has a point only every few miles.
Two villages by one point were taken in the order of their numbers, and a village lying
just *past* the town a road ends at counted as on the way to it: the road went out past
its own goal, back, out again and back, across a river three times where there was no
bridge. The order is now where each place stands along the line of the road, and a place
beyond the road's end is not gone out to (`gen/roadlines.js`).

**Left as it is, and worth knowing.** A road reaches a village a little off its line by
going out to it and back by the same track, so on the map it reads as a branch. About a
fifth of roads do this for a few miles; where two such villages share a stem, the stem is
gone over three or four times. Nothing is drawn wrong by it, but the road's own line is
longer than the road. Making each branch a track of its own would be the clean mend, and
touches everything that reads a road's line.

All sixteen worlds were built again and are sound on every one of the six, and
`tests/run.mjs` holds every world to them. Worlds saved before this are rebuilt
(`GEN_VERSION` 2026-12-20a).

### 10af. A reading of the pages, and the players' view *(21 December 2026)*

The site was gone through as a phone user at a table would, its pages read as text, and
what looked wrong was measured over five worlds.

**Mended.**

- *Real names.* The peoples' syllables make some real names by chance (Xinjiang,
  Nagasaki, Rostov). Every name each people can make was screened against the world's
  cities of 100,000 and more and the provinces of China; those are listed in
  `data/names.json` ("real") and never given to a place.
- *A thread shown twice* on the page of a town it begins and ends in. It is one thread
  there, with both its steps marked.
- *An army "that never went home" camped in its own country.* A line of the rumour table
  may now have `needs` and `not` of its own, asked of the thing it is about: where a war
  was fought, whether anyone won. The cause and the end of a war are told in words (they
  had been the bare keys of the chronicle: "over heirs, and ended as a").
- *Namesakes in one town.* One capital had thirty-eight Far Sun Stones of Tlalok. After
  the New one and the Old, a house is known by its owner's whole name (`names.json`,
  "apart"). Shops, which had never been told apart at all, now are; a tavern is named by
  the people who keep it.
- *Labels.* "Density" measured how much the land gives, and is called Countryside; a town
  with a form of government and no named ruler says Government.

**The players' view.** The eye in the top bar. All these pages are written for whoever runs
the table; with the eye shut the phone can be handed across it. Hidden: whether a rumour
is so and where it points, the realms' news, the threads, the underworld and its front,
troubles and tempers in a house, encounter tables, what a hex-crawl would turn up (on
the page and on the map), and the notes. Left: what anybody could see or be told. **Anything
new that is for the game master alone must ask `st.player` before it is written.**

**Notes to a file** (`js/ui/notes.js`; the globe's sheet). Notes, home town and company,
of every world, by seed. Bringing a file back never loses what is here: where both have
something to say of one hex, the file's is added under it.

**On a phone.** The map opens closer on a tall page, over the middle of where people live;
marks of places are drawn smaller there and grow to their full size as it is brought in;
every button is 40 px or more; a great city's shops, inns and shrines are folded by kind
under their number. Six more threads were written (the bride who turned back, the grain
counted twice, a toll nobody ordered, good money and bad, the physician's rounds, the
town that answered letters), each thread has three openings, and a tale is told twice in
a world only when no other fits.

Two tests were measuring the wrong thing and were put right: villages were counted forty
to a *hex*, though a district may be twice a hex's size (now by area); and the walls of
greater and smaller towns were compared with forts among them, which have one least wall
whatever their number.

### 10ag. Peoples made of parts *(built 21 December 2026)*

The twelve culture families were real ones under other names: one had the Norse gods' halls,
one the shoguns' titles, one the Nile. Echoes of history are welcome here; real peoples,
places and gods are not. So the families are gone, and with them the bundle: what a people
speaks, how it builds, what it eats and how it is ruled are now drawn apart, and never come
back together as anybody's.

**A kin** (`js/gen/kin.js`) is a group of peoples with one language and one *heart*, the
single idea everything else about it bends to (`data/hearts.json`):

| Heart | In a line |
|---|---|
| Owers | Debt is kinship; to pay somebody in full is to be done with them |
| Lamp-Wakers | They live by night |
| Name-Bearers | A name belongs to the town and is lent, with its debts and feuds |
| Two-Year People | One government while the days lengthen, another while they shorten |
| Shifting Folk | The town walks: pulled down at one end each year and built at the other |
| Wall-Makers | The guilty build the wall, and their stones say why |
| Quiet Folk | Anything said aloud is an oath, so they talk with their hands |
| Halved People | Each is joined for life to a child of another house, and neither can act alone |
| Doorless | No doors, and no word for one |
| Hive-Tellers | What the bees have not been told has not, in law, happened |
| Unfinishers | What is finished is dead |
| Young-Bench People | Children judge |
| Wedded Towns | A town is married to its river or its hill, which has a seat in council |
| Book-Burners | Every seventh year all debts, verdicts and grudges are burned |
| Low-Seated | The higher the person, the lower the chair |
| Stranger-Ruled | No one born in a town may rule it |

Then a tongue, a way of housing, a kitchen, two arts, a law and its words for things, each
from its own table. **A people** of the kin adds its way of life, its money, what it will not
touch, how it shows rank, what a stranger gets wrong, its style of building, its habit of
naming and its faith. The land goes first at every step, by the same rules as everything else
(section 10d): shell money needs a shore, water tokens a dry country.

**Where traits meet** (`data/joins.json`). A list of oddities is not a culture. So where two
of a people's traits meet, a third thing comes of it: people of the night who ride have lamps
on the harness; owers who refuse gold always pay one piece short; the quiet who pay in tuned
chimes have made every purse a kind of speech. Every heart has something written for every
kind of livelihood (96 rows), and 84 more are rarer meetings, with money, law, rank, craft or
faith. Each people is given two or three, no two about the same pair, and one already used in
the world is seldom used again.

**Token money** *(22 December 2026)*. Bead money is one idea; what the bead is made of is
whatever the country has. So a token is a *shape* (square, bead, ring, button, tube: how a
changer tries it) in a *material* (shell, amber, ironwood, bone, horn, clay, glass, black
glass, plum stone, coral, eggshell: what makes a good piece, and where it comes from), 41
moneys out of 16 short entries, beside 15 moneys that are not tokens. Shell needs water and
not a coast: it is got from the sea, a river, a lake, a marsh, a small stream or the ditches
that water the fields, whichever its people have, and each says so in its own way (`from`).
A new material is one row in `data/currencies.json`.

**Whose money is good where** *(22 December 2026; `js/gen/money.js`)*. A bead and a coin are
the same promise; the coin keeps it further from home, since it lasts and is worth its
metal. So every money has a reach: within it, it passes at face, and beyond it halves with
each such distance more, while struck metal never falls below its weight. River shell is
good for about 35 miles, amber 120, punched silver 300. Each town is measured as a
crossroads from the travellers and ships that come through it (0 to 1), and that moves
two things. A busy town is likelier to deal in struck coin, or in **two moneys** (its own
for bread and beer, struck metal for a horse or anything bound abroad), and keeps more
moneychangers, while a village at the end of a track keeps to its own or to the tally. And
a busy town knows more kinds of foreign money from further off. The town page says so under
*Your money here*: what gold and silver fetch, then each foreign money, whose it is, and
what it is worth there.

**Tongues** (`js/gen/tongue.js`, `data/tongues.json`). Fourteen palettes of sounds; a kin
takes some of the consonants and vowels of one and makes its beginnings and endings of
place-names, its words for river, hill, shore and wood (which its towns' names then end
with), its given names, houses and gods. A word must be sayable, and must not be real: it is
tried against 120,000 cities, countries, gods, titles, given names, surnames and common words
of sixteen languages. The list is kept as a Bloom filter, 145 kB instead of 1 MB: it never
lets a listed word through, and now and then refuses a harmless one, which costs a throw of
the dice. `tools/realnames.py` makes it.

**Real traditions.** An entry that leans on one says so (`echo`), and no people may lean on
any one of them more than twice. The tests hold the tables to it, and look through them for
real peoples and titles.

**What it changes.** Prices are asked in the people's own money, with the game's coin beside
it. Provinces, realms and offices are the heart's. How many taverns there are goes by what is
drunk; which shops there are, by what is eaten and made; how the dead are kept, by heart and
house as well as faith. A town's own page shows some of it: lamps along the streets, white
stones by the roads, painted sills, hives, scaffolds, the scorched ring where the books burn
(`js/render/customs.js`). Nineteen new things may be happening in a realm that could happen
only to its kin: a storm that beaches a fortune in shell, a governor whose nine years are up
and whose successor is lost, a chapel that somebody has finished. In the players' view what a
stranger gets wrong is left out, and so is how to tell who is who.

**Flavour, and a script to come.** `data/flavor.json` is lines by trait and kind (greetings,
proverbs, insults, sights). It is shaped so that a script can fill it: a key is a trait, a
kind is one of four, a line is a line, and `tests/cultures.mjs` says what is wrong with any
of them. No model is called by the site.

**Mended on the way.** A ruin that has to stand off a town now takes the nearest spot that
will do, not the first; a strangers' lodge is never put up inside the line it is meant to
stand outside of.

### 10ah. What is taken to the table *(built 26 December 2026)*

Fourteen things asked for by the owner after using the site, all toward the same end: that
what is on the page can be lifted off it and put in front of players.

**Floor plans.** The squares were always the game's 5 feet, but ruled so faintly, and only
outside the walls, that they read as graph paper of no particular size. They are now a layer
of the plan ("On the plan": squares, furniture, names of the rooms), ruled over everything
from the inside corner of the walls outward so that the rooms begin on a line. The save tool
in a building draws the floor afresh, a whole number of squares each way and a whole number
of dots to a square (140 where it fits, `data/marks.json` "picture"), with nothing round it,
and puts the number of squares into the file's name.

**Furniture** (`js/places/furnish.js`, `data/furniture.json`). A room's label says what is
put in it: a piece, how many or one to so many square metres, and the odds of it. A piece
says where it stands (a wall, a corner, the open floor, the middle), how far in front of it
must be clear, what lesser piece does where there is no room for it, and what it looks like
from above. Doors are settled in the same place and first, because each has to keep out of
the other's way. Two faults of the old plans went with it: a door was put in the middle of a
room's own wall, though the wall of the next room might end just there; and the front door
could open on to the end of a partition. Now a door goes in the middle of what two rooms
share, enough of them that every room can be reached, and the first room lies at the front.
A tent's people have mats, low tables and a fire in the middle for beds, tables and hearths
(`swaps`). `tests/plans.mjs` walks every floor of some hundreds of buildings on a net of
points, through the doors and round the furniture, and fails if a room cannot be entered.

**Pictures.** The save tool used to copy the canvas, which with the book open was a box of
820 by 862. It now looks at the map *as if* from another page (`asIf` in `js/ui/main.js`):
the same view with twice the dots, or the whole of it on a sheet 2200 wide at two dots each.
The close-up land for it is made tile by tile and let go (`printDetail`), so that a phone
needs only the picture's own memory. No picture is over 15 million dots.

**The fog** is a layer. Off, `opts.all` goes to everything that asks what is known: names,
symbols, places, the finder, the hexes' own pages. The page is fitted again, since what is
to be shown is then the whole land.

**Realms** (`js/gen/seed.js`). Two to five by the odds in `data/setting.json`, or as many as
are asked for, two to six. What is asked is written at the end of the seed (`dune~5`), so the
address, the saved world, the notes and a friend's copy all follow without another word; the
land is the plain seed's. Seats are first looked for nine steps apart, then nearer by
degrees; where a land will not carry so many, the world's sheet says so.

**Notes** may be of a town or a house as well as a hex (`js/ui/notes.js`: `t12`, `t12b87`,
`d40.3`). A town's page names the houses in it that have been written of, a hex's its towns,
and all of them go into the one file. Files saved before still come back.

**The finder** knows kinds (`data/marks.json` "finds"). So that it can tell where the castles
are without laying out a town, whether a city has one is now settled by the city itself
(`holdsKeep` in `js/places/city.js`), and the test holds every town to it.

**On a phone** a town's page and a building's are one column that scrolls as a whole.
Side by side the particulars were a strip two fingers wide with the buttons lying over the
words. **Smaller things:** a road names the nearest one or two places it leads to and counts
the rest; a village says that it cannot be a home, and where the nearest market is; the
places on a route are links; the sojourner's door on the cover is "World checker", and says
that it is not needed to play; what the finder finds are buttons, and the arrows go down them;
a realm's name looks for clear ground where a town's own stands in the middle of it.
`tests/ui-tools.py` holds all of it, on a phone and on a wide page.

## 11. Rules: Mini Six (Bare Knuckle Edition) plus house rules

The core rules and the house rules for fatigue, wounds and skirmishes are in
`js/rules/minisix.js` *(partly built)*.

**The core system is Mini Six: Bare Knuckle Edition** by Ray Nolan, AntiPaladin Games,
licensed CC BY 4.0. It is a short, complete version of OpenD6 (the West End Games D6
System). Use it as written wherever it covers something; the house rules below fill the
gaps for this setting. The earlier homemade 2d6 reaction rules are retired.

Why this one:
- It uses only six-sided dice, is short enough to show in a sidebar, and is complete.
- It is CC BY 4.0, so the site can use and adapt it with a credit line. (The larger
  OpenD6 books are OGL and much heavier; they can still be consulted for ideas.)
- Wound levels, static defences and difficulty numbers are easy to show in the app.

**What we take from Mini Six as written:** attributes (Might, Agility, Wit, Charm), skills
and specialisations, dice codes with plusses, the exploding die, difficulty numbers
(5, 10, 15, 20, 25, 30+), static defences and soak, wound levels and healing, hero
points, experience, perks and complications, and combat.

**House rules** *(planned)*:
- **No sorcery.** The Sorcerer perk and spellcasting are not available to characters.
- **Devotion replaces magic.** A Devout perk, bought like any perk, names the god and
  the vow. Only Devout characters can call on miracles, using a Faith skill (Charm).
  Miracles are slow: one roll per day of prayer for a single patient, field or well, at
  Hard (20) or more, and the result is that things go right (no infection, the crop
  holds), never anything faster or showier. Breaking the vow loses the perk until it is
  restored. Anyone can take Faith skill for ordinary piety (festivals, rites, knowing
  the gods), but without the perk it never works miracles; the character may not know
  that. The GM keeps the perk secret if the player wishes.
- **Healing:** Mini Six's natural healing as written. A devout blessing means failed
  healing rolls never make a wound worse, but healing is no faster.
- **Meeting people (replaces the old 2d6 reaction table):** each hex sets how strangers
  tend to feel: friendly, neutral, wary or hostile, from population, roads, the
  province's attitude to soldiers and whether the party is foreign. The party may try a
  Charm roll (Persuasion, or Command for soldiers dealing with their own side) at
  Moderate (15) to move it one step, Hard (20) for two. Violence comes only from hostile
  meetings that go badly, or from monsters and outlaws in wild country.
- **Travel day:** choose a pace: slow (half distance, can forage and hide tracks), normal,
  or forced (half again more distance, Might roll at Simple 10 rising by 5 for each
  forced day in a row).
- **Fatigue** works like wound levels, but separately: Tired (-1D), Exhausted (-2D),
  Collapsed (can't march). A failed forced-march roll, a day without enough water, or two
  days without food adds a level. A full rest day or a night billeted under a roof
  removes one.
- **Navigation:** Wit (Navigation) at Simple (10) in hearsay hexes, Moderate (15) beyond
  the maps; failure costs half a day.
- **Foraging:** Wit (Survival): Simple (10) in forest, swamp, grassland and coast;
  Moderate (15) in plains and hills; Hard (20) in mountains, tundra, snow and desert.
  Success feeds two people for a day, plus one more per 5 points over.
- **Supplies, coins and billeting:** as in sections 9a and 9b. Mini Six has no money or
  encumbrance rules, so ours stand.
- **Carrying:** a person carries a pack (about 4 days' food, half a day's water, kit)
  without penalty; more gives -1D to Agility rolls and forced marches. A donkey carries
  three packs' worth.
- **Pursuit:** track the distance in hours. Each day, pursuers make a tracking roll
  (Wit, Survival) against the party's best Survival roll to hide their trail (only at
  slow pace) or a fixed Simple (10) otherwise. Success closes the gap by the difference
  in pace; failure loses half a day. When the scouts close the gap there is a fight or
  a standoff.
- **Fortifying:** stopping for half a day in a defensible spot, with a Wit (Tactics) roll
  at Moderate (15), gives the party Mini Six cover: +5 to their defences, or +10 in a
  strong place (ruined tower, walled farm, ford). Pursuers who see a fortified party
  must decide whether to attack, wait or parley.

Credit line for the site: "Rules based on Mini Six: Bare Knuckle Edition by Ray Nolan
(AntiPaladin Games), CC BY 4.0, with house rules." Rule text on the site is written in
our own words.

## 12. Build order (proposed)

1. World: realm relations, province attitudes to soldiers, unrest, rival faiths, fewer
   cross-border roads.
2. Characters: military background and billeting; fix repeated background entries.
3. Quests: a patron gives a job, and the generator places what the job needs (such as a
   remote monastery with its relic) where it fits the world.
4. Journey mode with daily turns, a log and the pursuit clock, using the Mini Six rules
   and house rules in section 11 (party sheets with attributes, skills, wounds and
   fatigue).
5. Consistency, from the traveller's book (section 10l). Done in section 10m: conditions
   on the town profile, the legends and the hex-crawl tables; one set of gods for each
   family of faiths; peoples decided once for the setting; seasons, and weather drawn from
   climate; named rulers. Done in section 10n: realm claims that stop where the people
   do; a chronicle of rulers, wars and migrations; a calendar with months; ways by sea; a
   fort supplied by its own realm's ways; a river's width from its flow; homes for the
   people a town has; traits by age; and the rest of the list. The sojourner
   (`tools/sojourner.mjs`, or `#sojourner` on the site) now counts nothing in ten worlds;
   it is the way to find what is wrong next.
6. From what readers of the map have asked since (sections 10p to 10s): every lake on its
   stream; fields in thirteen systems, not all square; a burial rite for each people and
   a ground beside each town; orchards, vineyards and paddocks among the fields, and
   barns and stables beside the houses they belong to (section 10s). Open still: becks
   for tarns, curved terraces, a second and older burial ground beside a great city, hay
   meadow and common pasture, a stable for an inn in a crowded street.
7. The page itself, from a reader's review (section 10t): tools in ink, one typography,
   a framed map with its furniture, floor plans as a draughtsman's, the map with the
   whole page and its book in a drawer, a card and a way in beside a town, tools by view.
   The signs over doors are line drawings of their own (section 10u). Open still: the
   page tried on a phone in the hand.
8. Town walls at the width and height such walls had, greater for greater towns, each
   with its ditch or moat (section 10v). Open still: an outer wall before a great
   city's, platforms and barbicans at their real size, the way up to the walk.
