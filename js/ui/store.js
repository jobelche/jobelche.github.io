import { GEN_VERSION } from '../gen/version.js';
// Worlds are kept in the browser's own database (IndexedDB), so a world is built once
// and opened instantly after that. Each saved world carries the generator version it was
// built with; when the generator changes, GEN_VERSION goes up and old copies are rebuilt.
export { GEN_VERSION };
const DB = 'fantasy-worlds', STORE = 'worlds', KEEP = 6; // keep the six most recent worlds

function open() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'seed' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function tx(db, mode, fn) {
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode), s = t.objectStore(STORE);
    const out = fn(s);
    t.oncomplete = () => resolve(out && out.result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

export async function loadSavedWorld(seed) {
  try {
    const db = await open();
    const rec = await tx(db, 'readonly', (s) => s.get(seed));
    db.close();
    if (!rec || rec.version !== GEN_VERSION) return null;
    return rec.world;
  } catch (e) { return null; } // no database here (private mode, sandbox): just build
}

export async function saveWorld(seed, world) {
  try {
    const db = await open();
    await tx(db, 'readwrite', (s) => s.put({ seed, version: GEN_VERSION, savedAt: Date.now(), world }));
    // Drop the oldest worlds beyond the limit; each is several megabytes.
    const all = await tx(db, 'readonly', (s) => s.getAll());
    const old = all.sort((a, b) => b.savedAt - a.savedAt).slice(KEEP);
    if (old.length) await tx(db, 'readwrite', (s) => { for (const r of old) s.delete(r.seed); });
    db.close();
  } catch (e) { /* quota or no database: the world still works, it just isn't kept */ }
}

export function lastSeed() { try { return localStorage.getItem('lastSeed'); } catch (e) { return null; } }
// The worlds lately opened here, newest first, for the start screen: seed and name only
// (the worlds themselves are several megabytes each, too much to read just to list them).
export function keptWorlds() {
  let list = [];
  try { list = JSON.parse(localStorage.getItem('worlds') || '[]'); } catch (e) { list = []; }
  if (!Array.isArray(list)) list = [];
  const last = lastSeed();
  if (last && !list.some((w) => w.seed === last)) list.push({ seed: last, name: '' }); // (one opened before the list was kept)
  return list.filter((w) => w && typeof w.seed === 'string');
}
export function rememberSeed(seed, name = '') {
  try {
    localStorage.setItem('lastSeed', seed);
    const list = keptWorlds().filter((w) => w.seed !== seed);
    list.unshift({ seed, name });
    localStorage.setItem('worlds', JSON.stringify(list.slice(0, KEEP)));
  } catch (e) { /* ignore */ }
}

// Forget a world kept here (or, with no seed, all of them): its name on the start
// screen's list and the copy of it in the browser's database. The world itself is not
// lost: its seed builds it again.
export async function forgetWorld(seed = null) {
  try {
    const list = seed === null ? [] : keptWorlds().filter((w) => w.seed !== seed);
    localStorage.setItem('worlds', JSON.stringify(list));
    if (seed === null || lastSeed() === seed) { if (list.length) localStorage.setItem('lastSeed', list[0].seed); else localStorage.removeItem('lastSeed'); }
  } catch (e) { /* ignore */ }
  try {
    const db = await open();
    await tx(db, 'readwrite', (s) => (seed === null ? s.clear() : s.delete(seed)));
    db.close();
  } catch (e) { /* no database here: there was nothing kept */ }
}
