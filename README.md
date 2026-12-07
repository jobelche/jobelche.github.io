# Fantasy World Generator

A browser-based fantasy world generator that zooms from a whole continent down to a single room.

**Live site:** https://jobelche.github.io

## Levels

1. **World map**: continents, biomes, rivers, roads, kingdoms and settlements. Switch between political and terrain layers.
2. **Hex crawl**: zoom in to reveal a numbered hex grid (1 hex = 6 miles). Tap a hex to see its terrain, travel time, forage DC, resources, weather, a landmark or lair, and a d6 encounter table.
3. **Town map**: streets, wards, named districts, walls and gates, docks, rivers and bridges, farm fields, and labeled shops, inns and taverns.
4. **Buildings**: floor plans on a 5-ft grid with floor tabs, residents, staff and plot hooks.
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
| `js/render.js` | Drawing all map levels |
| `js/main.js` | Navigation, input, info panel |

It uses plain JavaScript with no build step. To run it locally, use `python3 -m http.server` and open http://localhost:8000.
