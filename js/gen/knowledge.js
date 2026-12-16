// How well each hex is known. Maps are made by people who travel, so knowledge is
// strongest around major towns and along roads, and fades with distance into rumor
// and then into blank parchment.
import { neighbors } from './hexgrid.js';
import { knowOn, cellAt } from './domains.js';

const REACH = { capital: [17, 1], city: [14, 1], town: [10, 0.95], fort: [7, 0.85], village: [4, 0.75] };

export const KNOW_LEVELS = [
  { min: 0.7, label: 'Surveyed', note: 'Mapped and travelled often. Reliable.' },
  { min: 0.4, label: "Travellers' accounts", note: 'Known from people who have passed through. Mostly reliable.' },
  { min: 0.15, label: 'Rumor', note: 'Pieced together from hearsay. Details may be wrong.' },
  { min: 0, label: 'Unmapped', note: 'Nobody you could ask has been here.' },
];
export const knowLevel = (k) => KNOW_LEVELS.findIndex((l) => k >= l.min);

// What a hex step costs a traveller who carries word of the land: over water near the
// shore, at sea and in the deep; along a road and an old road; and what a river saves him
// (he follows it). Over open land it is the land's own going.
const STEP_OVER = { shore: 1.2, sea: 2, deep: 4, road: 0.5, oldRoad: 0.8, river: 0.8 };

// Worked out on the land itself (gen/domains.js), cell by cell; a hex then reads off what
// lies at its middle, and the map draws the fog and the edge of the known world from the
// land's own raster.
export function computeKnowledge(world) {
  const { hexes } = world, G = world.ground, D = world.domains;
  // (Old roads, as the pairs of neighbouring hexes they pass through.)
  world.oldWays = [];
  for (const hx of hexes) if (hx.oldRoad) for (const n of neighbors(hx.i)) if (n > hx.i && hexes[n].oldRoad) world.oldWays.push([hx, hexes[n]]);
  const know = knowOn(world, REACH, STEP_OVER);
  delete world.oldWays;
  D.know = Uint8Array.from(know, (v) => Math.round(Math.min(1, v) * 255));
  for (const hx of hexes) hx.know = D.know[cellAt(G, hx.x, hx.y)] / 255;
}
