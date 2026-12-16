// Borders: every city claims the land around it (one ring, two from size 3, three from size 6). The nearest city wins a tile; on a tie,
// the older city keeps it. A city works only tiles that are not another people's land, and no city can be founded in
// another people's land. Units at peace may still walk through (borders are drawn on the board, not walls).

import { tileDist, within } from './hex';
import type { GameState } from './state';

export const borderRadius = (size: number): number => (size >= 6 ? 3 : size >= 3 ? 2 : 1);

/** For each tile, the id of the city whose land it is, or -1. */
export function landCities(s: GameState): Int32Array {
  const out = new Int32Array(s.w * s.h).fill(-1);
  const best = new Float64Array(s.w * s.h).fill(Infinity);
  const order = [...s.cities].sort((a, b) => a.founded - b.founded || a.id - b.id);
  for (const c of order) {
    for (const j of within(c.at, borderRadius(c.size), s.w, s.h)) {
      const d = tileDist(c.at, j, s.w);
      if (d < best[j]) {
        best[j] = d;
        out[j] = c.id;
      }
    }
  }
  return out;
}

/** For each tile, the people whose land it is, or -1. */
export function landOwners(s: GameState): Int32Array {
  const byCity = landCities(s);
  const owner = new Map(s.cities.map((c) => [c.id, c.owner]));
  return byCity.map((id) => (id < 0 ? -1 : owner.get(id) ?? -1));
}
