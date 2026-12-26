// The kinds of world a game can be played on, and the peoples you can lead (docs/design.md, "Worlds and peoples").
// A world changes the land and how it behaves; a people changes what you are good and bad at. The rivals keep their
// own characters (ai.ts) on every world. The Garden and the Bean Folk are the game as it always was: a save without
// these fields is one of those.

import type { GameState } from './state';
import { TERRAIN, type Terrain, type Tile } from './terrain';
import { isFighterKind, type UnitKind } from './units';

export type WorldId = 'garden' | 'islands' | 'ice' | 'worn';
export const WORLDS: WorldId[] = ['garden', 'islands', 'ice', 'worn'];

export type FolkId = 'bean' | 'wayfarers' | 'kiln' | 'tellers' | 'grove';
export const FOLKS: FolkId[] = ['bean', 'wayfarers', 'kiln', 'tellers', 'grove'];

export const worldOf = (s: GameState): WorldId => s.world ?? 'garden';

/** The people you lead; the rivals have none of these (null). */
export const folkOf = (s: GameState, owner: number): FolkId | null => (s.players[owner]?.human ? s.folk ?? 'bean' : null);

// ---------------------------------------------------------------- worlds

/** The land's share of the map, and how fine the coastline is (bigger: more, smaller islands). */
export const LAND: Record<WorldId, { share: number; grain: number }> = {
  garden: { share: 0.46, grain: 0.16 },
  islands: { share: 0.46, grain: 0.3 },
  ice: { share: 0.5, grain: 0.16 },
  worn: { share: 0.48, grain: 0.16 },
};

/** The Scattered Isles: three big islands, one for each people, and three small ones nobody lives on. Returns how much
 * higher the ground is at a point (x in tiles, y in rows times 0.87). */
export function isleShape(r: () => number, w: number, h: number): (x: number, y: number) => number {
  const H = h * 0.87, flip = r() < 0.5;
  const at = (fx: number, fy: number, size: number, tall: number) =>
    ({ x: fx * w + (r() - 0.5) * 2, y: (flip ? 1 - fy : fy) * H + (r() - 0.5) * 1.5, size, tall });
  const all = [
    at(0.19, 0.32, 6.4, 1), at(0.52, 0.7, 6.4, 1), at(0.82, 0.32, 6.4, 1),
    at(0.17, 0.82, 3, 0.8), at(0.5, 0.17, 3, 0.8), at(0.86, 0.83, 3, 0.8),
  ];
  return (x, y) => Math.max(...all.map((o) => o.tall * Math.max(0, 1 - ((x - o.x) ** 2 + (y - o.y) ** 2) / (o.size * o.size)))) * 0.9;
}
/** On the Isles the peoples meet by boat: when a rival knows Reed Boats, its canoe finds you, from this turn on. */
export const ISLES_MEET = 45;

/** The Long Winter: ice lies from this far north and south (0: the middle row, 1: the edge) at the start. */
export const ICE_FROM = 0.4;
/** Where the snow stays for ever, as on every world. */
export const SNOW_FROM = 0.74;
/** The first turn a tile thaws; from then on one each turn, two while the planet is sick (health below 50). */
export const THAW_TURN = 15;

/** Lays the ice over the land (the ground under it is kept in `ice`). */
export function freeze(tiles: Tile[], w: number, h: number): void {
  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i], lat = Math.abs(Math.floor(i / w) / (h - 1) - 0.5) * 2;
    if (lat <= ICE_FROM || !TERRAIN[t.t].land || t.t === 'mountains' || t.t === 'snow') continue;
    t.ice = t.t;
    t.t = 'snow';
  }
}

/** A tile's place in the thaw: the ice goes from the middle of the world outwards, a little unevenly. */
const thawOrder = (s: GameState, i: number): number =>
  Math.abs(Math.floor(i / s.w) / (s.h - 1) - 0.5) * 2 + ((Math.imul(i + 1, 2654435761) ^ s.seed) >>> 0) / 4294967296 * 0.14;

/** The ice goes back: returns the tiles that thawed this turn. */
export function thaw(s: GameState): number[] {
  if (worldOf(s) !== 'ice' || s.turn < THAW_TURN) return [];
  const cold: number[] = [];
  for (let i = 0; i < s.tiles.length; i++) if (s.tiles[i].ice && s.tiles[i].t === 'snow') cold.push(i);
  cold.sort((a, b) => thawOrder(s, a) - thawOrder(s, b));
  const out = cold.slice(0, s.health < 50 ? 2 : 1);
  for (const i of out) {
    s.tiles[i].t = s.tiles[i].ice!;
    delete s.tiles[i].ice;
  }
  return out;
}
/** Tiles still under the ice. */
export const iceLeft = (s: GameState): number => s.tiles.filter((t) => t.ice).length;

/** After the Smoke: the planet's health at the start, and the share of the land that is worn out. */
export const WORN_HEALTH = 54;
const WORN: Partial<Record<Terrain, [Terrain, number]>> = {
  meadow: ['plains', 0.5], plains: ['desert', 0.45], forest: ['plains', 0.6],
};
/** Wears the land out, as people before you left it; every worn tile can come back (`was`). Start places are spared. */
export function wearOut(tiles: Tile[], spare: Set<number>, r: () => number): void {
  tiles.forEach((t, i) => {
    const to = WORN[t.t], p = r();
    if (!to || spare.has(i) || p >= to[1]) return;
    t.was = t.t;
    t.t = to[0];
    // berries do not grow on worn land
    if (t.bonus === 'berries') t.bonus = null;
  });
}

// ---------------------------------------------------------------- peoples

/** Wayfarers: beans that never fight walk one step further, Seeders cost less, and cities grow slower. */
export const WAY_SEEDER = 20;
export const WAY_GROW = 1.25;
/** Kiln Folk: every mine they work gives one work more, and their mines and Factories smoke more. */
export const KILN_SMOKE = 1.5;
/** Story Tellers: one more idea in every city; fighters cost more. */
export const TELL_FIGHTER = 1.3;

/** What a unit costs this people. */
export function unitCost(folk: FolkId | null, k: UnitKind, cost: number): number {
  if (folk === 'wayfarers' && k === 'seeder') return WAY_SEEDER;
  if (folk === 'tellers' && isFighterKind(k)) return Math.round(cost * TELL_FIGHTER);
  return cost;
}
