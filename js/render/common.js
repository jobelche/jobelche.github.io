// Shared drawing helpers.
import { CORNERS } from '../gen/hexgrid.js';
import { theme, ink, paper } from './ink.js';
import { AIR, airCss } from './aerial.js';

export function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  const f = (c) => Math.max(0, Math.min(255, Math.round(amt < 0 ? c * (1 + amt) : c + (255 - c) * amt)));
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}


export function hexPath(ctx, x, y, size) {
  ctx.moveTo(x + CORNERS[0][0] * size, y + CORNERS[0][1] * size);
  for (let k = 1; k < 6; k++) ctx.lineTo(x + CORNERS[k][0] * size, y + CORNERS[k][1] * size);
  ctx.closePath();
}


// The two types of every map: small capitals for what is named in large, and the book's
// own type for the rest. (The pages beside the maps are set in the same two.)
export const SC_TYPE = "'IM Fell English SC', Georgia, serif", BOOK_TYPE = "Georgia, 'Book Antiqua', Palatino, serif";
export function label(ctx, text, x, y, size, opts = {}) {
  ctx.font = `${opts.bold ? 'bold ' : ''}${size}px ${opts.serif ? SC_TYPE : BOOK_TYPE}`;
  ctx.textAlign = opts.align || 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = size * 0.28;
  // (On a view from the air, lettering is white with a dark edge, as on any photograph.)
  ctx.strokeStyle = theme.aerial ? airCss(AIR.label.halo) : theme.ink ? paper(0.9) : opts.halo || 'rgba(244,236,216,0.9)';
  ctx.fillStyle = theme.aerial ? airCss(AIR.label.text) : theme.ink ? ink() : opts.color || '#2e2419';
  // (A name may be written faintly: one that is fading out as the map is brought closer.)
  const faint = opts.alpha != null && opts.alpha < 1, was = ctx.globalAlpha;
  if (faint) ctx.globalAlpha = was * Math.max(0, opts.alpha);
  ctx.strokeText(text, x, y);
  ctx.fillText(text, x, y);
  if (faint) ctx.globalAlpha = was;
}

