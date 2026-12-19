// How big a place is on the ground, from its people. The town maps and the hex detail both
// use this, so the hex knows how much room to leave each town and village.
import { makeRng } from '../gen/rng.js';

export function townSize(s) {
  const village = s.tier === 'village', fort = s.tier === 'fort';
  const pop = Math.max(30, s.pop || 200);
  // Buildings at roughly one per household.
  const target = s.kind === 'guard post' ? 3 : s.kind === 'crossroads hamlet' ? 7 : s.kind === 'estate' ? Math.max(12, Math.round(pop / 6)) /* (the lord's house, its barns, and a roof for each of its households) */ : Math.round(Math.max(8, Math.min(4000, pop / (village ? 5 : 6))));
  // Core radius from the ground the buildings need: about 150 m² each with yards and lanes.
  const R = Math.max(30, Math.min(420, Math.sqrt((target * 150) / Math.PI) * 1.15)) * (fort ? 0.9 : 1);
  return { pop, target, R };
}

// Water that boats can use. A river carries small boats where it is 15 m wide and barges
// where it is 30 m. A hill river runs fast and shallow, and carries nothing until it is
// 30 m wide; a mountain torrent carries nothing at all.
export const BOAT_RIVER = 15, BARGE_RIVER = 30;
export const boatable = (widthM, biome) => biome !== 'mountain' && biome !== 'snow' && widthM >= (biome === 'hills' ? BARGE_RIVER : BOAT_RIVER);

// How far (metres) from its old heart a place will go to keep its boats: a village wants
// them in sight of its houses, a town will build a quarter round its quay.
export function dockReach(s) {
  const small = s.tier === 'village' || s.tier === 'fort';
  return small ? Math.max(150, townSize(s).R * 2.2) : townSize(s).R * 1.5 + 80;
}

// How many people live in a village, hamlet, estate or farm of a hex: as many as the
// ground it farms can feed; a herder's steading on rough ground, a household.
export function hexPlacePop(it) {
  if (it.pop) return it.pop; // what its land feeds (country.js)
  const r = makeRng(`${it.seed}:pop`);
  // (A lone farm is a big household: a family, its kin and its hands.)
  return { village: r.int(120, 450), hamlet: r.int(15, 60), estate: r.int(40, 160), farm: it.rough ? r.int(4, 10) : r.int(8, 22) }[it.kind];
}
export const hexPlaceKind = (it) => (it.kind === 'estate' ? 'estate' : it.kind === 'farm' ? 'farmstead' : it.kind === 'hamlet' ? 'hamlet' : undefined);

// Fields start this far (metres) from the middle of a place: inside is the place's own
// ground, for its houses, yards and closes.
export function clearRadius(s) { return s.kind === 'farmstead' ? 45 : townSize(s).R * (s.tier === 'village' ? 2.2 : 2); }
