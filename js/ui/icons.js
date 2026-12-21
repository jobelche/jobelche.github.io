// The tools of the page, drawn as a map-maker's own: thin ink lines of one weight, with no
// colour of their own (each takes the ink of the chip that holds it). Every picture is
// drawn in a box of 24 by 24.
const LINES = {
  plus: '<path d="M12 5.5v13M5.5 12h13"/>',
  minus: '<path d="M5.5 12h13"/>',
  // Fit to the page: the four corners of a frame round a point.
  fit: '<path d="M4.5 9V4.5H9M15 4.5h4.5V9M19.5 15v4.5H15M9 19.5H4.5V15"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/>',
  // Layers: three sheets lying one on another.
  layers: '<path d="M12 3.8 20.5 8 12 12.2 3.5 8z"/><path d="M3.5 12 12 16.2 20.5 12"/><path d="M3.5 16 12 20.2 20.5 16"/>',
  // A hand lens.
  lens: '<circle cx="10.3" cy="10.3" r="5.9"/><path d="M14.7 14.7 20.3 20.3" stroke-width="2.2"/><path d="M7.2 9.6a3.4 3.4 0 0 1 2.4-2.4" stroke-width="1"/>',
  // Dividers, walking a distance off along the road.
  dividers: '<circle cx="12" cy="4.7" r="1.7"/><path d="M11.3 6.2 6.4 20M12.7 6.2 17.6 20"/><path d="M9.3 12.2h5.4" stroke-width="1"/><path d="M6.4 20q5.6 2.3 11.2 0" stroke-width="1" stroke-dasharray="1.5 1.9"/>',
  // A scroll, part unrolled: the key.
  scroll: '<path d="M6.5 5.5h10.8a2 2 0 0 1 2 2V8H8.6V6.9a1.5 1.5 0 0 0-2.1-1.4z"/><path d="M8.6 8v10.2a1.9 1.9 0 0 1-3.8 0V7.2a1.7 1.7 0 0 1 1.7-1.7"/><path d="M6.7 20.1h9.2a1.9 1.9 0 0 0 1.9-1.9V8"/><path d="M11 11.2h4.3M11 14h4.3M11 16.8h2.6" stroke-width="1"/>',
  // A picture set down in a tray: save this view.
  save: '<path d="M12 4v10.5M7.8 10.6 12 14.8l4.2-4.2"/><path d="M4.5 15.5v3a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5v-3"/>',
  help: '<circle cx="12" cy="12" r="8.2"/><path d="M9.4 9.6a2.7 2.7 0 1 1 3.9 2.4c-.9.5-1.3 1-1.3 2.1"/><circle cx="12" cy="17" r=".9" fill="currentColor" stroke="none"/>',
  // An eye open: everything is shown. An eye shut: the players may look.
  eye: '<path d="M3 12c2.4-4 5.4-6 9-6s6.6 2 9 6c-2.4 4-5.4 6-9 6s-6.6-2-9-6z"/><circle cx="12" cy="12" r="2.8"/>',
  eyeShut: '<path d="M3 10.5c2.4 3.6 5.4 5.4 9 5.4s6.6-1.8 9-5.4"/><path d="M6.2 13.8 4.6 16.2M12 16v3M17.8 13.8l1.6 2.4"/>',
  // The world: a globe on its lines.
  globe: '<circle cx="12" cy="12" r="8.2"/><path d="M3.8 12h16.4M12 3.8c-3 2.4-3 14 0 16.4M12 3.8c3 2.4 3 14 0 16.4"/><path d="M5.3 7.6h13.4M5.3 16.4h13.4" stroke-width="1"/>',
  // A die, for a world left to chance.
  die: '<rect x="4.5" y="4.5" width="15" height="15" rx="2.6"/><circle cx="8.6" cy="8.6" r="1.1" fill="currentColor" stroke="none"/><circle cx="15.4" cy="8.6" r="1.1" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.1" fill="currentColor" stroke="none"/><circle cx="8.6" cy="15.4" r="1.1" fill="currentColor" stroke="none"/><circle cx="15.4" cy="15.4" r="1.1" fill="currentColor" stroke="none"/>',
  // An open book: the page beside the map.
  book: '<path d="M12 6.6C10 5.2 7 4.9 4 5.4v12.4c3-.5 6-.2 8 1.2 2-1.4 5-1.7 8-1.2V5.4c-3-.5-6-.2-8 1.2z"/><path d="M12 6.6V19"/><path d="M6.4 9c1.3-.1 2.4 0 3.4.4M6.4 12c1.3-.1 2.4 0 3.4.4M14.2 9.4c1-.4 2.1-.5 3.4-.4M14.2 12.4c1-.4 2.1-.5 3.4-.4" stroke-width="1"/>',
  // A folded map: the map given the whole page.
  map: '<path d="M4 6.5 9.3 4.6l5.4 1.9L20 4.6v12.9l-5.3 1.9-5.4-1.9L4 19.4z"/><path d="M9.3 4.6v12.9M14.7 6.5v12.9" stroke-width="1"/>',
  // A drawn plan: walls and a door.
  plan: '<path d="M4.5 5h15v14h-15z"/><path d="M11 5v5.4M11 14.2V19M11 12.3h8.5"/><path d="M11 14.2a3.8 3.8 0 0 0-3.8-3.8" stroke-width="1"/><path d="M7.2 10.4H4.5" stroke-width="1"/>',
  // A bird over the roofs: the view from the air.
  air: '<path d="M3.5 9.8c2.5-2.6 5.6-2.5 8.5.5 2.9-3 6-3.1 8.5-.5"/><path d="M12 10.3v2.2" stroke-width="1"/><path d="M5 19.5l3.2-3 3 3M12.8 19.5l3-3.8 3.2 3.8" stroke-width="1.2"/>',
  up: '<path d="M5.5 14.5 12 8l6.5 6.5"/>',
  down: '<path d="M5.5 9.5 12 16l6.5-6.5"/>',
  // Stairs going up, and going down.
  stairsUp: '<path d="M4 19.5h4.2v-4.2h4.2v-4.2h4.2V6.9H20"/><path d="M5.5 9.5 9.8 5.2M9.8 5.2H6.7M9.8 5.2v3.1" stroke-width="1.2"/>',
  stairsDown: '<path d="M4 6.9h4.2v4.2h4.2v4.2h4.2v4.2H20"/><path d="M14.2 5.2l4.3 4.3M18.5 9.5V6.4M18.5 9.5h-3.1" stroke-width="1.2"/>',
  // Out by the door: back to the street.
  back: '<path d="M10.5 6.5 5 12l5.5 5.5M5.2 12H19"/>',
  close: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
  more: '<circle cx="6" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="18" cy="12" r="1.5" fill="currentColor" stroke="none"/>',
  enter: '<path d="M13.5 6.5 19 12l-5.5 5.5M18.8 12H5"/>',
};

export function icon(name, size = 22) {
  const p = LINES[name];
  return p ? `<svg class="ico" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>` : '';
}
// Every element that names a picture (data-icon) is given it.
export function drawIcons(root = document) {
  for (const el of root.querySelectorAll('[data-icon]')) if (!el.querySelector('svg.ico')) el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon, +el.dataset.iconSize || 22));
}
export const ICON_NAMES = Object.keys(LINES);
