// What each kind of ground gives and costs (docs/design.md, "The world").

export type Terrain = 'meadow' | 'plains' | 'forest' | 'hills' | 'mountains' | 'desert' | 'snow' | 'marsh' | 'coast' | 'ocean';
export type Bonus = 'berries' | 'fish' | 'clay' | 'stone';
/** The great places (finds.ts): three of them in every new world. */
export type PlaceId = 'oldtree' | 'springs' | 'crystals' | 'stones' | 'arch';

export interface TerrainDef {
  food: number;
  work: number;
  ideas: number;
  /** Moves it costs to step in (0: cannot be entered on foot). */
  move: number;
  land: boolean;
  /** Extra defence for a unit standing here (0.5 = +50 %). */
  defense: number;
}

export const TERRAIN: Record<Terrain, TerrainDef> = {
  meadow: { food: 2, work: 0, ideas: 0, move: 1, land: true, defense: 0 },
  plains: { food: 1, work: 1, ideas: 0, move: 1, land: true, defense: 0 },
  forest: { food: 1, work: 2, ideas: 0, move: 2, land: true, defense: 0.25 },
  hills: { food: 1, work: 1, ideas: 0, move: 2, land: true, defense: 0.5 },
  mountains: { food: 0, work: 1, ideas: 0, move: 0, land: true, defense: 1 },
  desert: { food: 0, work: 1, ideas: 0, move: 1, land: true, defense: 0 },
  snow: { food: 0, work: 0, ideas: 0, move: 1, land: true, defense: 0 },
  marsh: { food: 1, work: 0, ideas: 0, move: 2, land: true, defense: 0 },
  coast: { food: 1, work: 0, ideas: 1, move: 0, land: false, defense: 0 },
  ocean: { food: 1, work: 0, ideas: 0, move: 0, land: false, defense: 0 },
};

export const BONUS: Record<Bonus, { food: number; work: number; ideas: number }> = {
  berries: { food: 1, work: 0, ideas: 0 },
  fish: { food: 2, work: 0, ideas: 0 },
  clay: { food: 0, work: 1, ideas: 0 },
  stone: { food: 0, work: 2, ideas: 0 },
};

/** What a great place gives on top of its ground, to the city that works it: whole when the planet is well (60 and
 * more), half when it is sick. */
export const PLACE: Record<PlaceId, { food: number; work: number; ideas: number }> = {
  oldtree: { food: 2, work: 0, ideas: 2 },
  springs: { food: 4, work: 0, ideas: 0 },
  crystals: { food: 0, work: 0, ideas: 4 },
  stones: { food: 0, work: 2, ideas: 2 },
  arch: { food: 0, work: 4, ideas: 0 },
};
export const PLACE_HEALTH = 60;

export interface Tile {
  t: Terrain;
  /** A river runs through the tile (+1 food). */
  river: boolean;
  /** Where the river flows on to (a neighbouring tile index), or -1. */
  down: number;
  bonus: Bonus | null;
  /** A great place stands here (nothing is built or planted on it). */
  place?: PlaceId;
  /** Height from the generator (0 to 1), for the look only. */
  elev: number;
  /** A Gardener's farm or mine. */
  imp: 'farm' | 'mine' | null;
  road: boolean;
  /** What the tile was before the planet's health changed it (a dry year or the sea); it turns back as health
   * returns. */
  was?: Terrain;
  /** The ground under the ice, on the Long Winter's world (worlds.ts); it comes back when the tile thaws. */
  ice?: Terrain;
}

export interface Yield {
  food: number;
  work: number;
  ideas: number;
}

export function tileYield(tile: Tile): Yield {
  const d = TERRAIN[tile.t];
  const y = { food: d.food, work: d.work, ideas: d.ideas };
  if (tile.river) y.food += 1;
  if (tile.imp === 'farm') y.food += 1;
  if (tile.imp === 'mine') y.work += tile.t === 'hills' ? 2 : 1;
  if (tile.bonus) {
    const b = BONUS[tile.bonus];
    y.food += b.food;
    y.work += b.work;
    y.ideas += b.ideas;
  }
  return y;
}

/** Where a farm can go: flat, open ground (desert only by a river). */
export const canFarm = (tile: Tile): boolean =>
  ['meadow', 'plains', 'hills'].includes(tile.t) || (tile.t === 'desert' && tile.river);
/** Where a mine can go. */
export const canMine = (tile: Tile): boolean => tile.t === 'hills' || tile.t === 'desert';
