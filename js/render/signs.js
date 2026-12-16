// The signs that hang over doors (data/signs.json), as line drawings: on a canvas, where a
// town's map shows one on its medallion, and as SVG on the page, where one stands beside a
// name. A sign has a name ("mug", "anvil"); which house hangs which is said in the tables
// that describe the houses (data/buildings.json, data/shops.json: "icon").
import { TABLES } from '../gen/tables.js';

const T = TABLES.signs;
export const SIGN_BOX = T.box;
export const hasSign = (name) => !!(name && T.signs[name]);

const paths = new Map();
function pathOf(name) {
  let p = paths.get(name);
  if (p === undefined) {
    const d = T.signs[name];
    p = d && typeof Path2D !== 'undefined' ? new Path2D(d) : null;
    paths.set(name, p);
  }
  return p;
}

// A sign on a canvas: its middle at (x, y), `size` across, in `color`, its lines of the
// weight a small sign wants (in the units of its own square).
export function drawSign(ctx, name, x, y, size, color, weight = T.bold) {
  const p = pathOf(name);
  if (!p) return false;
  const k = size / T.box;
  ctx.save();
  ctx.translate(x - size / 2, y - size / 2); ctx.scale(k, k);
  ctx.strokeStyle = color; ctx.lineWidth = weight; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.stroke(p);
  ctx.restore();
  return true;
}

// A sign on the page, in the ink of the words it stands beside.
export function signSvg(name, cls = 'sign') {
  const d = name && T.signs[name];
  return d ? `<svg class="${cls}" viewBox="0 0 ${T.box} ${T.box}" fill="none" stroke="currentColor" stroke-width="${T.line}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>` : '';
}
