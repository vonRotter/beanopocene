// Planet projects (docs/design.md, "Planet projects"): one-time works of a whole people, from the late Steam Age on,
// that heal the planet in ways you can see. A city builds one like a building; each people can build each project
// once, in one city at a time, and it then works for all of that people's cities. Nothing repeats.

import { landOwners } from './borders';
import { tileDist } from './hex';
import type { GameState } from './state';

export type ProjectKind = 'riverclean' | 'seeddrones' | 'sunroofs' | 'smokecatch';

export const PROJECTS: Record<ProjectKind, { cost: number }> = {
  riverclean: { cost: 180 },
  seeddrones: { cost: 220 },
  sunroofs: { cost: 240 },
  smokecatch: { cost: 200 },
};

export const PROJECT_KINDS = Object.keys(PROJECTS) as ProjectKind[];
export const isProject = (id: string): id is ProjectKind => id in PROJECTS;

/** River Clean-up: health at once. */
export const RIVER_ONCE = 3;
/** Seed Drones: forests they plant at most (each heals like a Gardener's planting, planet.ts PLANT_HEAL). */
export const DRONE_FORESTS = 8;
/** Sun Roofs: every turn, for each city of the people. */
export const SUNROOF_HEAL = 0.02;
/** Smoke Catchers: the share of a Factory's smoke left. */
export const CATCHER_SMOKE_LEFT = 0.5;

/** Has this people finished the project? */
export const hasProject = (s: GameState, player: number, k: ProjectKind): boolean => !!s.players[player]?.projects?.includes(k);

/** Open land where Seed Drones would plant: meadow or plains in the people's land, with no farm, city, or worker on it,
 * nearest to `from` first. `worked` are the tiles its cities work (they keep their fields). */
export function droneSpots(s: GameState, player: number, from: number, worked: Set<number>): number[] {
  const land = landOwners(s);
  const cities = new Set(s.cities.map((c) => c.at));
  const out: number[] = [];
  for (let i = 0; i < s.tiles.length; i++) {
    const t = s.tiles[i];
    if (land[i] !== player || cities.has(i) || worked.has(i) || t.imp || t.place) continue;
    if (t.t === 'meadow' || t.t === 'plains') out.push(i);
  }
  return out.sort((a, b) => tileDist(a, from, s.w) - tileDist(b, from, s.w) || a - b);
}

/** Land in the people's land that dry years or the sea changed (River Clean-up turns it back). */
export function changedLand(s: GameState, player: number): number[] {
  const land = landOwners(s);
  return s.tiles.map((t, i) => (t.was && land[i] === player ? i : -1)).filter((i) => i >= 0);
}
