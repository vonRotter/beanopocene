// The kinds of units (docs/design.md, "Units"). Boats come with sea travel (a later milestone).

export type UnitKind = 'seeder' | 'scout' | 'stick' | 'gardener' | 'slinger' | 'guard' | 'rifle' | 'crawler' | 'rover';

export interface UnitDef {
  /** Work to build it. */
  cost: number;
  moves: number;
  attack: number;
  defense: number;
  /** Tiles it can see around it. */
  sight: number;
  /** Never fights (it is captured or sent home when an enemy steps in). */
  civil: boolean;
  /** A city must be at least this big to build it (a seeder takes one of the city's people). */
  minSize: number;
}

export const UNITS: Record<UnitKind, UnitDef> = {
  seeder: { cost: 30, moves: 1, attack: 0, defense: 1, sight: 1, civil: true, minSize: 2 },
  scout: { cost: 12, moves: 3, attack: 0, defense: 1, sight: 2, civil: true, minSize: 1 },
  stick: { cost: 15, moves: 1, attack: 2, defense: 2, sight: 1, civil: false, minSize: 1 },
  gardener: { cost: 20, moves: 1, attack: 0, defense: 1, sight: 1, civil: true, minSize: 1 },
  slinger: { cost: 20, moves: 1, attack: 3, defense: 1, sight: 1, civil: false, minSize: 1 },
  guard: { cost: 28, moves: 1, attack: 2, defense: 4, sight: 1, civil: false, minSize: 1 },
  rifle: { cost: 40, moves: 1, attack: 5, defense: 7, sight: 1, civil: false, minSize: 1 },
  crawler: { cost: 55, moves: 2, attack: 9, defense: 4, sight: 1, civil: false, minSize: 1 },
  rover: { cost: 70, moves: 3, attack: 12, defense: 9, sight: 2, civil: false, minSize: 1 },
};

/** Units in the order city menus list them. */
export const UNIT_ORDER: UnitKind[] = ['seeder', 'gardener', 'scout', 'stick', 'slinger', 'guard', 'rifle', 'crawler', 'rover'];

export interface Unit {
  id: number;
  owner: number;
  kind: UnitKind;
  /** Tile index. */
  at: number;
  /** Moves left this turn. */
  moves: number;
  hp: number;
  fortified: boolean;
  /** Told to wait this turn (skipped by "next unit"). */
  skip: boolean;
  /** Where it is walking to over several turns, or -1. */
  goal: number;
  /** A Gardener's work on its tile, and the turns left. */
  job: { kind: import('./techs').Job; left: number } | null;
}
