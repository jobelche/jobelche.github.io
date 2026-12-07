# Fantasy World Generator

A browser-based fantasy world generator that zooms from a whole continent down to a single room.

**Live site:** https://jobelche.github.io

## The setting

This is a hard, low-magic world:

- **Magic and wanderers are rare.** Magic is distrusted, and people who wander for a living are rare and mistrusted.
- **Towns feed themselves.** Each town lives off the villages around it. The long roads between towns are dangerous and little used.
- **The land decides where people live.** How much food and water lies within a day's walk sets where settlements stand, how big they get, and how many villages surround them. Forts hold desert springs, mountain passes and borders.
- **Rain can stand in for a river.** Where enough rain falls, cisterns catch the runoff. That supports villages, mountain garrisons and mining camps, but never a large town.
- **A village's buildings follow its produce.** A grain village has mills and granaries, a fishing village has fisher huts, and so on. Anything a town's own land can't supply is imported, expensive and scarce.
- **Characters have patrons.** Each character's background ties them to a real person in the company's home town, such as the sheriff, a merchant, a guild or a smith. That patron is the only one who gives the character work, and grants one perk.
- **Trust fades with distance.** You're known at home and in your own villages, a stranger farther out, and a foreigner across the border. Strangers pay more, and foreigners can't buy arms.

## Levels

1. **World map**: a physical map of one large continent, with shaded relief, vegetation, sea depths, rivers, roads, kingdoms and settlements. The edges fade into fog.
2. **Hex crawl**: zoom in to reveal a numbered hex grid (1 hex = 12 miles). Tap a hex to see its terrain, travel time, forage DC, resources, weather and any landmark. Encounters use a 2d6 reaction roll, from 2 (violent) to 12 (very friendly). The roll gets a bonus near towns and on travelled roads and a penalty in wild or unmapped country, so trouble is rare at home and common far from it. A button rolls it for you.
3. **Town map**: streets, wards, named districts, walls and gates, docks, rivers and bridges, farm fields, and labeled shops, inns and taverns.
4. **Buildings**: floor plans on a 5-ft grid with floor tabs, residents, staff, and the occasional household trouble.
   - Inns and taverns list food, drink and room prices.
   - Shops list their stock and prices. Prices change with the town's wealth, and goods from the local industry cost less.

Every world is built from a seed, so the same seed always gives the same world. Each view has its own link (`#seed=...&town=...&b=...`) that you can share.

## Data

Settlement profiles come from the data tables of my earlier Python project, *fantasy_settlement_generator*. That includes government, wealth, age, alignment, traits, races, district names and traits, tavern names, descriptions, menus, and background flavor. The converted tables are in `js/data/fsg.js`.

Base equipment prices follow the 5e SRD.

## How the world is built

The world is built in stages. Each stage is a small library that takes data in and returns data out, with no drawing code.

1. **Terrain** (`gen/terrain.js`): a continent's uplift and mountain belts are eroded with the stream power law (Cordonnier et al., 2016). Rivers are routed with priority-flood, which also turns closed basins into lakes. Rivers carve down to a base level far below the future sea. Only then is the ocean filled in, so drowned valleys become rias and fjords (cold coasts get extra glacial carving) and the biggest rivers keep cutting across the shelf as submarine canyons. Deltas and barrier islands are deposited last.
2. **Climate**: wind brings rain off the ocean and mountains wring it out, leaving rain shadows behind them. Temperature falls toward the north and with height.
3. **Hexes** (`gen/hexgrid.js`, `gen/world.js`): the fine terrain is sampled into 12-mile hexes.
4. **Settlements**: food and water within a day's walk decide where towns stand and how big they get, inside a settled core of the continent. Villages, forts, mining camps, realms and roads follow.
5. **History** (`gen/history.js`, `gen/roads.js`): two to four empires rose and fell before the present kingdoms. They built cities on the best ground and paved roads between them. Some of those cities still stand under new masters, giving young kingdoms ancient towns. Others are ruins, sometimes with a newer town beside them. Imperial roads are kept up where people still live at both ends and grassed over where they don't, and new roads follow the old alignments. Boom towns are young, rich, unwalled and reached only by a rough track.
6. **Population** (`gen/population.js`): how many people the land holds, and why villages exist.
   - Each hex's country population comes from its terrain, at medieval densities (good arable land around 45 people per square mile; forest, hills and marsh much less).
   - Peasants farm within about an hour's walk of home, so each village district is really dozens of villages and hamlets a few miles apart. The map shows the principal one.
   - Fields are worked from the nearest settlement. Roads extend that reach, and daughter villages grow up along roads beyond it, feeding their parent village and, through it, the market town.
   - Towns live on the surplus of everything below them. Only about 8% of all people live in the named towns.
   - How the countryside is organized depends on safety and government:
     - **Nucleated villages** around a lord's manor near borders, near the wilds, or under weak realms.
     - **Homesteads** in the safe interior of strong, settled realms. Free farmers live on their own land, and a crossroads with a smithy, a store and an alehouse takes the place of a village.
     - **Estates** (villas) in the old imperial heartlands.
     - **Hamlets** in hill and forest country.
7. **Knowledge** (`gen/knowledge.js`): how well each hex is mapped. It fades with travel distance from major towns, from surveyed land to travellers' accounts to rumor (which can be wrong) to unmapped.

## Code layout

| Folder | What's in it |
| --- | --- |
| `js/gen/` | World building: rng, noise, names, terrain, hexgrid, land, history, roads, population, sitegeo, world, knowledge, hexcrawl |
| `js/places/` | Settlement contents: town layout, buildings, profiles, building types, FSG data |
| `js/rules/` | Game rules: economy and prices, backgrounds, patrons, jobs and trust |
| `js/render/` | Drawing only: world map, town map, floor plans |
| `js/ui/` | Screen, panels, navigation, input |
| `tests/` | `node tests/run.mjs` builds several worlds and checks the setting's rules |

It uses plain JavaScript with no build step. To run it locally, use `python3 -m http.server` and open http://localhost:8000.
