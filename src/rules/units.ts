// The kinds of units (docs/design.md, "Units"): beans on land, and boats that carry them over the water.

export type UnitKind =
  | 'seeder' | 'scout' | 'stick' | 'gardener' | 'slinger' | 'rider' | 'guard' | 'flinger' | 'rifle' | 'crawler' | 'rover'
  | 'canoe' | 'steamer';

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
  /** Throws from this many tiles away (2), as well as fighting next to it. */
  range?: number;
  /** A boat: it goes on water (and into its people's cities by the water). */
  sea?: boolean;
  /** Beans a boat carries. */
  carries?: number;
  /** The next unit in its line (an old fighter in a city can become it). */
  next?: UnitKind;
}

export const UNITS: Record<UnitKind, UnitDef> = {
  seeder: { cost: 30, moves: 1, attack: 0, defense: 1, sight: 1, civil: true, minSize: 2 },
  scout: { cost: 12, moves: 3, attack: 0, defense: 1, sight: 2, civil: true, minSize: 1 },
  stick: { cost: 15, moves: 1, attack: 2, defense: 2, sight: 1, civil: false, minSize: 1, next: 'guard' },
  gardener: { cost: 20, moves: 1, attack: 0, defense: 1, sight: 1, civil: true, minSize: 1 },
  slinger: { cost: 20, moves: 1, attack: 3, defense: 1, sight: 1, civil: false, minSize: 1, range: 2, next: 'flinger' },
  rider: { cost: 25, moves: 2, attack: 3, defense: 1, sight: 1, civil: false, minSize: 1, next: 'crawler' },
  guard: { cost: 28, moves: 1, attack: 2, defense: 4, sight: 1, civil: false, minSize: 1, next: 'rifle' },
  flinger: { cost: 40, moves: 1, attack: 6, defense: 1, sight: 1, civil: false, minSize: 1, range: 2 },
  rifle: { cost: 40, moves: 1, attack: 5, defense: 7, sight: 1, civil: false, minSize: 1 },
  crawler: { cost: 55, moves: 2, attack: 9, defense: 4, sight: 1, civil: false, minSize: 1, next: 'rover' },
  rover: { cost: 70, moves: 3, attack: 12, defense: 9, sight: 2, civil: false, minSize: 1 },
  canoe: { cost: 20, moves: 3, attack: 0, defense: 1, sight: 1, civil: true, minSize: 1, sea: true, carries: 2, next: 'steamer' },
  steamer: { cost: 50, moves: 4, attack: 6, defense: 5, sight: 2, civil: false, minSize: 1, sea: true, carries: 3 },
};

/** Units in the order city menus list them. */
export const UNIT_ORDER: UnitKind[] = [
  'seeder', 'gardener', 'scout', 'stick', 'slinger', 'rider', 'guard', 'flinger', 'rifle', 'crawler', 'rover', 'canoe', 'steamer',
];

/** A unit that fights (on land or at sea). */
export const isFighterKind = (k: UnitKind): boolean => !UNITS[k].civil;

export const isBoat = (u: { kind: UnitKind }): boolean => !!UNITS[u.kind].sea;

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
  /** The boat it rides in (its id), or -1 on land. */
  aboard: number;
  /** A Gardener that keeps working: when it has nothing to do at the end of your turn, it picks its next farm, mine,
   * road, or forest by itself (ai.ts keepWorking). On for new Gardeners. */
  keep?: boolean;
  /** A Scout (or a boat with nobody in it) that explores by itself: at the end of your turn it walks toward land nobody of its people has seen, away
   * from danger (ai.ts explore). Off until you turn it on. */
  explore?: boolean;
  /** Fights won, the name it got with its first star, and what it is good at (vets.ts). */
  wins?: number;
  name?: string;
  skills?: import('./vets').Skill[];
}
