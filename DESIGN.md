# Design notes

The rules of the setting and how the generator should follow them. Each idea is marked
**built**, **partly built** or **planned**. The README describes how the current code works;
this file is the record of what the world is meant to be.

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
  villages, garrisons and mining camps, never large towns. *(built)*
- About 95% of people work the land, walking to fields from a town or village. Satellite
  villages grow further out where roads give access, and they have satellites of their
  own. *(built)*
- How the countryside is settled depends on safety and government: nucleated villages
  where protection is needed, homesteads under strong governments, estates in old imperial
  land, and hamlets in rough country. *(built)*
- A village's buildings follow its produce. *(built)*
- Towns are self-supporting. Imports are expensive and scarce. *(built)*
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
  25 m). Ports stand 105 to 200 m back from it, with piers run out from the waterline.
  A port may stand nearer its hex's edge than other towns, since the sea is beyond it.
- **Roads:** the hex's roads and tracks are the town's main roads, so its bridges stand
  where those roads cross the river. In a planned city they run to the gates. The
  world's roads now pass through every settlement on their way, not just near it.
- **Fields:** one layout per hex (`js/places/hexfields.js`): strips side by side along
  roads and tracks within reach of a place, closes filling in around it, a few small
  fields by each lone farm. No field overlaps another, lies on water, or is crossed by
  a road, track or river. Each place keeps the ground within about twice its core
  radius for itself (`js/places/size.js`); its own closes go there and nothing is built
  on the hex's fields. Near a hex edge a town also sees the next hex's fields.
- **Crossings on the continent map:** a bridge where a kept road crosses a river; on a
  track or overgrown road, a ford over a brook (up to 30 m), a plank bridge over a
  middling river, a ferry over a great one (over 120 m).
- **Checks (`tests/run.mjs`):** no building in water or on a field, no field on water or
  overlapping another, no hex field crossed by a road or river, every river in view on
  the town's map, every place on its own road. Four worlds, about 500 towns and 240
  hex villages and farms.
- **Known limits:** a "coastal" town whose hex has its coast beyond the hex edge stays
  inland. Villages of one hex do not know the next hex's villages. Road lines are only
  as fine as the terrain grid (about a mile).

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

- Six cultures, including eastern and near-eastern ones, each with its own buildings
  (often not rectangular), town plans, food, names and faith. *(built)*
- Cultures fade and mix toward borders. *(built)*
- **Technology follows culture, and it is a chance, not a rule.** Each people has its own
  odds of building each kind of mill or waterworks. Odds are lower in villages (×0.6)
  and forts (×0.3) and higher in cities (×1.3) and capitals (×1.45). The site must
  allow it too: a watermill needs a river, a tide mill a sea coast, a windmill open
  ground (it stands on the highest open spot at the edge of town), and a water wheel
  for irrigation (noria) a river in dry country. A qanat needs dry land with no river:
  a line of shafts runs from the hills to a cistern. Only cities and capitals get
  aqueducts. A village builds at most one mill, and only if it grows grain. Where there
  is no mill, flour is ground by hand at home, and the town panel says so. *(built)*

  | People | Watermill | Windmill | Animal mill | Tide mill | Water wheel | Qanat | Aqueduct | Cistern | Stepwell |
  |---|---|---|---|---|---|---|---|---|---|
  | Hearth | 60% | 12% | 20% | 30% | | | | | |
  | Qasr | 25% | 45% | 40% | | 55% | 60% | | 55% | |
  | Liang | 75% | 5% | 30% | | 45% | | | | |
  | Tengri | 6% | 4% | 15% | | | | | | |
  | Thalassa | 45% | 25% | 55% | 10% | | | 50% | 40% | |
  | Varuni | 20% | 6% | 40% | | 35% | | | | 60% |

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

## 10a. Research: roads and rivers *(planned)*

**Roads.** *(Built December 2026: proximity graph with g = 3, one link between any two realms, classes by traffic, terrain-following lines with 16 directions; hex maps and town exits use the same lines.)* Before that: A* over the 12-mile hex grid, with biome move costs and existing roads
at half cost; each village to its market town, each town to the nearest bigger town in
its realm, and capitals chained to each other. No slope, no river-crossing cost, and
the capital chain is why long roads are too common.

Proposed, after Galin et al. 2010 ("Procedural Generation of Roads") and 2011
("Authoring Hierarchical Road Networks"):
- *Which places get joined:* build a proximity graph on travel cost, not straight-line
  distance. Keep a link a-b only if no other place p has
  cost(a,b)^g < cost(a,p)^g + cost(b,p)^g. Small g gives a dense network, large g a
  sparse one (g = 2 is a Gabriel graph; very large g a relative-neighbourhood graph).
  Build it level by level: capitals and cities first, then towns, then villages to
  their market, each level preferring to reuse the roads of the level above.
- *Where the road goes:* least-cost path on the fine terrain grid. Costs for slope
  (impassable above a maximum, so roads find passes), water depth (fords where shallow,
  bridges only where a town can afford one), forest and marsh. Search with more than 8
  directions (the papers' "k-neighbourhood" masks) so roads curve smoothly instead of
  zig-zagging.
- *Junctions:* where two roads run close together, merge them into one and make a
  junction.
- *Class by traffic (ours):* count trips between places (bigger places, more trips;
  further, fewer) along each stretch. Busy stretches are roads, quiet ones tracks.
  Cross-border links depend on realm relations. This keeps long trade roads rare.
- *Village tracks:* footpaths that reinforce where people already walk (Helbing's
  "active walker" trail model) suit the hex level.

**Rivers.** Today: stream-power erosion and flow accumulation; a river wherever flow
passes a threshold; width grows with the square root of flow.
- Width already follows the classic hydraulic geometry (Leopold and Maddock 1953:
  width grows about as flow^0.5, depth as flow^0.4). Add depth, and use it for fords.
- Meanders: one full bend is about 10 to 14 channel widths long (about 11 on average).
  Rivers meander (sinuosity 1.5 or more) on flat, low-gradient floodplains, run
  straighter in steep valleys, and braid where gradient and sediment are high. Use a
  sine-generated curve sized to the river's width at the hex and town levels.
- Stream order (Strahler) to decide which rivers are named and which show at each zoom.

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
