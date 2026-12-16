// The kinds of units (docs/design.md, "Units"). The early build has the Sprout Age's first four.

export type UnitKind = 'seeder' | 'scout' | 'stick' | 'gardener';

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
};

/** What cities can build in the early build, in menu order. */
export const BUILDABLE: UnitKind[] = ['seeder', 'scout', 'stick'];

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
}
