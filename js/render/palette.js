// Land colours, shared by the world map, its close-up tiles and the hex maps so every
// level matches. Like a physical atlas: colour comes mainly from height (green lowland,
// ochre upland, grey rock, snow), with climate blended in softly rather than as hard
// biome patches: dry country goes sandy, wet country darker green with woods, cold
// country grey-green, and snow sits on high ground but slides off steep faces.
import { TABLES } from '../gen/tables.js';

const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (c, d, t) => [c[0] + (d[0] - c[0]) * t, c[1] + (d[1] - c[1]) * t, c[2] + (d[2] - c[2]) * t];

// Height ramp (land 0..1).
// The colours themselves are data (data/paints.json, "land"): the ramp by height, and the
// colours of sand, woods, marsh, cold country and snow that climate blends into it.
const PAINT = TABLES.paints, RAMP = PAINT.land.ramp.map((r) => [r.height, r.color]);
function ramp(e) {
  for (let i = 1; i < RAMP.length; i++) {
    if (e <= RAMP[i][0]) { const [a, ca] = RAMP[i - 1], [b, cb] = RAMP[i]; return mix(ca, cb, (e - a) / (b - a)); }
  }
  return RAMP[RAMP.length - 1][1].slice();
}

const SAND = PAINT.land.sand, WOOD = PAINT.land.wood, MARSH = PAINT.land.marsh, COLD = PAINT.land.cold, SNOW = PAINT.land.snow;

// e: height 0..1, rain 0..1, t: temperature 0..1, slope: height change per map unit.
// Returns [r, g, b] and the forest weight (for tree texture).
export function landColor(e, rain, t, slope = 0) {
  let c = ramp(e);
  const low = 1 - ss(0.35, 0.6, e);
  const dry = ss(0.46, 0.14, rain) * ss(0.38, 0.66, t) * low;
  c = mix(c, SAND, dry * 0.8);
  const forest = ss(0.42, 0.75, rain) * (1 - ss(0.5, 0.66, e)) * ss(0.1, 0.22, t);
  c = mix(c, WOOD, forest * 0.5);
  const marsh = ss(0.74, 0.86, rain) * (1 - ss(0.03, 0.08, e));
  c = mix(c, MARSH, marsh * 0.5);
  const cold = ss(0.25, 0.1, t) * (1 - ss(0.62, 0.75, e));
  c = mix(c, COLD, cold * 0.6);
  // Snow: lower in cold country, higher in warm; it doesn't hold on cliffs.
  const line = 0.66 + (t - 0.2) * 0.6;
  const snow = ss(line - 0.04, line + 0.1, e) * (1 - ss(0.04, 0.12, slope) * 0.55);
  c = mix(c, SNOW, snow);
  return { c, forest: forest * (1 - snow) };
}

// River colour by size: pale and light where it rises, deeper blue downstream.
// Field colours, laid thinly over the land; the hex view and the town maps share them.
export const FIELD_TINTS = PAINT.fields;
export const WET_FIELD = PAINT.wetField; // laid over a flooded field (a paddy, the ditches of raised beds)

export function riverColor(size) {
  const k = Math.max(0, Math.min(1, size));
  const c = mix(PAINT.rivers.brook, PAINT.rivers.great, k);
  return `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
}
