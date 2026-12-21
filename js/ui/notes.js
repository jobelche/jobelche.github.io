// What the reader has written, saved to a file and brought back from one. Notes on the
// hexes, the home town and the company's members are kept in this browser alone
// (localStorage): clear the browser and they are gone, change phones and they stay
// behind. The file holds those of every world, by its seed. The worlds themselves are not
// in it: a seed builds its world again.
export const FORMAT = 'world-notes/1';
const KINDS = ['note', 'home', 'company'];
const DIVIDER = '\n\n--- from the file ---\n';

// The parts of a key: "note:<seed>:<hex>", "home:<seed>", "company:<seed>". (A seed may
// itself have a colon in it; a hex never has.)
function read(key) {
  const kind = KINDS.find((k) => key.startsWith(`${k}:`));
  if (!kind) return null;
  const rest = key.slice(kind.length + 1);
  if (kind !== 'note') return { kind, seed: rest };
  const at = rest.lastIndexOf(':'), hex = rest.slice(at + 1);
  return at > 0 && /^\d+$/.test(hex) ? { kind, seed: rest.slice(0, at), hex } : null;
}

export function gatherNotes(store = localStorage) {
  const worlds = {};
  for (let i = 0; i < store.length; i++) {
    const key = store.key(i), k = read(key), v = store.getItem(key);
    if (!k || !v || (k.kind === 'home' && v === '-1')) continue;
    const w = worlds[k.seed] || (worlds[k.seed] = { notes: {} });
    if (k.kind === 'note') w.notes[k.hex] = v; else w[k.kind] = v;
  }
  const n = Object.values(worlds).reduce((a, w) => a + Object.keys(w.notes).length, 0);
  return { format: FORMAT, made: new Date().toISOString(), worlds, count: n };
}

// Puts a file's notes back. Nothing written here is ever lost by it: where both have
// something to say of one hex, what is here stays and what is in the file is added under it.
// Returns how many notes were added, joined and already the same; throws if the file is not one of ours.
export function restoreNotes(text, store = localStorage) {
  let d;
  try { d = JSON.parse(text); } catch (e) { throw new Error('That file cannot be read.'); }
  if (!d || d.format !== FORMAT || typeof d.worlds !== 'object' || !d.worlds) throw new Error('That is not a file of notes saved from here.');
  const out = { added: 0, joined: 0, same: 0, worlds: 0 };
  for (const [seed, w] of Object.entries(d.worlds)) {
    if (!w || typeof w !== 'object') continue;
    out.worlds++;
    for (const [hex, v] of Object.entries(w.notes || {})) {
      if (!/^\d+$/.test(hex) || typeof v !== 'string' || !v.trim()) continue;
      const key = `note:${seed}:${hex}`, had = store.getItem(key) || '';
      if (!had.trim()) { store.setItem(key, v); out.added++; } else if (had.includes(v)) out.same++; else { store.setItem(key, had + DIVIDER + v); out.joined++; }
    }
    // (The home and the company go together, and are taken only where there is none here.)
    if (typeof w.home === 'string' && /^\d+$/.test(w.home) && !/^\d+$/.test(store.getItem(`home:${seed}`) || '')) {
      store.setItem(`home:${seed}`, w.home);
      if (typeof w.company === 'string') store.setItem(`company:${seed}`, w.company);
    }
  }
  return out;
}
