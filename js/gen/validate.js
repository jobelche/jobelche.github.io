// The last stage before the map is shown: check the world for anything broken, mend
// what can be mended, and list what could not. Problems are kept on the world so the
// tests (and the curious) can see them.
import { hexDistance } from './hexgrid.js';

export function validateWorld(W) {
  const problems = [], fixed = [];
  const S = W.settlements, H = W.hexes;
  const towns = S.filter((s) => s.tier !== 'village' && s.tier !== 'fort');
  const nearestTown = (s) => {
    let best = null, bd = Infinity;
    for (const t of towns) { if (t === s) continue; const d = hexDistance(H[s.hex], H[t.hex]); if (d < bd) { bd = d; best = t; } }
    return best;
  };
  const names = new Map();
  for (const s of S) {
    const hx = H[s.hex];
    if (!hx) { problems.push(`${s.name} has no hex`); continue; }
    if (hx.water) problems.push(`${s.name} stands in water`);
    // (A hex may hold several places: each must be among its hex's, and the hex's chief one must be one of them.)
    if (!(hx.places || []).includes(s.id)) { (hx.places = hx.places || []).push(s.id); if (!(hx.settlement >= 0)) hx.settlement = s.id; fixed.push(`${s.name} re-marked on its hex`); }
    if (s.tier !== 'village' && s.tier !== 'fort' && !(s.river || s.coastal || s.spring || s.lakeside || s.cistern)) {
      s.cistern = true; fixed.push(`${s.name} given a cistern for water`);
    }
    if ((s.tier === 'village' || s.tier === 'fort') && !(s.parent >= 0 && S[s.parent])) {
      const t = nearestTown(s);
      if (t) { s.parent = t.id; fixed.push(`${s.name} tied to ${t.name} as its market`); } else problems.push(`${s.name} has no market town`);
    }
    if (!Array.isArray(s.supply) || !s.supply.length) {
      s.supply = (s.produce && s.produce.length ? s.produce : ['grain']).slice();
      fixed.push(`${s.name} given a supply`);
    }
    if (!Array.isArray(s.produce) || !s.produce.length) { s.produce = ['grain']; fixed.push(`${s.name} given produce`); }
    if (!Array.isArray(s.exits)) { s.exits = []; fixed.push(`${s.name} given an empty list of roads`); }
    if (!s.culture) { s.culture = W.cultures[0]; fixed.push(`${s.name} given a people`); }
    if (!(s.pop > 0)) { s.pop = s.tier === 'fort' ? 40 : 100; fixed.push(`${s.name} given a population`); }
    if (names.has(s.name)) problems.push(`two places called ${s.name}`);
    names.set(s.name, s.id);
  }
  for (const r of W.roads) if (!r.path || r.path.length < 2) problems.push('a road with no length');
  for (const R of W.realms) if (!(R.capital >= 0 && S[R.capital])) problems.push(`realm ${R.name} has no capital`);
  return { problems, fixed };
}
