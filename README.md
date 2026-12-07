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

1. **World map**: continents, biomes, rivers, roads, kingdoms and settlements. Switch between political and terrain layers.
2. **Hex crawl**: zoom in to reveal a numbered hex grid (1 hex = 6 miles). Tap a hex to see its terrain, travel time, forage DC, resources, weather, any landmark, and a d6 encounter table.
3. **Town map**: streets, wards, named districts, walls and gates, docks, rivers and bridges, farm fields, and labeled shops, inns and taverns.
4. **Buildings**: floor plans on a 5-ft grid with floor tabs, residents, staff, and the occasional household trouble.
   - Inns and taverns list food, drink and room prices.
   - Shops list their stock and prices. Prices change with the town's wealth, and goods from the local industry cost less.

Every world is built from a seed, so the same seed always gives the same world. Each view has its own link (`#seed=...&town=...&b=...`) that you can share.

## Data

Settlement profiles come from the data tables of my earlier Python project, *fantasy_settlement_generator*. That includes government, wealth, age, alignment, traits, races, district names and traits, tavern names, descriptions, menus, and background flavor. The converted tables are in `js/data/fsg.js`.

Base equipment prices follow the 5e SRD.

## Code layout

| File | What it does |
| --- | --- |
| `js/world.js` | Hex grid, terrain, rivers, kingdoms, settlements, roads |
| `js/hexcrawl.js` | Contents of each hex |
| `js/profile.js` | Settlement profile from the FSG tables |
| `js/city.js` | Town layout and building placement |
| `js/building.js` | Floor plans, residents, hooks |
| `js/economy.js` | Shop inventories, tavern menus, prices |
| `js/jobs.js` | Backgrounds, patrons, jobs and trust |
| `js/render.js` | Drawing all map levels |
| `js/main.js` | Navigation, input, info panel |

It uses plain JavaScript with no build step. To run it locally, use `python3 -m http.server` and open http://localhost:8000.
