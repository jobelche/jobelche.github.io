// The last stage before the map is shown: check the world for anything broken, mend
// what can be mended, and list what could not. Problems are kept on the world so the
// tests (and the curious) can see them.

// A town with no river, shore, lake or spring keeps its water in cisterns. This is settled
// before anything is written or told of the town: a tale that cannot be told of a place
// with a cistern was being told of towns that were handed one afterwards (the sojourner
// found the same tale so placed in four worlds).
export function giveWater(W) {
  for (const s of W.settlements) if (s.at && s.tier !== 'village' && s.tier !== 'fort' && !(s.river || s.coastal || s.spring || s.lakeside || s.cistern)) s.cistern = true;
}

export function validateWorld(W) {
  const problems = [], fixed = [];
  const S = W.settlements, T = W.terrain;
  const towns = S.filter((s) => s.tier !== 'village' && s.tier !== 'fort');
  const nearestTown = (s) => {
    let best = null, bd = Infinity;
    for (const t of towns) { if (t === s) continue; const d = Math.hypot(t.at[0] - s.at[0], t.at[1] - s.at[1]); if (d < bd) { bd = d; best = t; } }
    return best;
  };
  const names = new Map();
  for (const s of S) {
    if (!s.at) { problems.push(`${s.name} stands nowhere`); continue; }
    // (Where it stands is land: asked of the land's own raster at its ground.)
    const x = s.x ?? s.at[0], y = s.y ?? s.at[1], k = Math.max(0, Math.min(T.H - 1, Math.floor(s.at[1] / T.CS))) * T.W + Math.max(0, Math.min(T.W - 1, Math.floor(s.at[0] / T.CS)));
    if (T.water[k] && T.water[Math.max(0, Math.min(T.H - 1, Math.floor(y / T.CS))) * T.W + Math.max(0, Math.min(T.W - 1, Math.floor(x / T.CS)))]) problems.push(`${s.name} stands in water`);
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
  for (const r of W.roads) if (!r.way || r.way.length < 2) problems.push('a road with no length');
  for (const R of W.realms) if (!(R.capital >= 0 && S[R.capital])) problems.push(`realm ${R.name} has no capital`);
  return { problems, fixed };
}
