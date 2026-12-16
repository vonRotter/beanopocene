// City buildings (docs/design.md, "Cities"). What they do to the planet's health is in planet.ts.

export type BuildingKind = 'granary' | 'workshop' | 'library' | 'walls' | 'park' | 'factory' | 'windsun' | 'recycler';

export interface BuildingDef {
  cost: number;
  /** Extra work, as a share of the city's work (0.25 = +25 %). */
  workPct?: number;
  /** Extra ideas, as a share, plus a flat amount. */
  ideasPct?: number;
  ideasFlat?: number;
  /** Keeps this share of the food store when the city grows. */
  keepFood?: number;
  /** Extra defence for units in the city (walls double it; see combat.ts). */
  defense?: number;
}

export const BUILDINGS: Record<BuildingKind, BuildingDef> = {
  granary: { cost: 30, keepFood: 0.5 },
  workshop: { cost: 36, workPct: 0.25 },
  library: { cost: 45, ideasPct: 0.5, ideasFlat: 1 },
  walls: { cost: 40, defense: 1 },
  park: { cost: 40, ideasFlat: 1 },
  factory: { cost: 80, workPct: 0.5 },
  windsun: { cost: 90, workPct: 0.25 },
  recycler: { cost: 60, workPct: 0.1 },
};

export const BUILDING_KINDS = Object.keys(BUILDINGS) as BuildingKind[];
