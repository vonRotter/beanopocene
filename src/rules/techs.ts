// Research: bean history with real echoes, in three ages (docs/design.md, "Eras and research"). Each tech costs ideas
// and opens units, buildings, or Gardener work. The footprint and the World Garden come in later milestones; the
// techs that lead there are in the tree already.

import type { BuildingKind } from './buildings';
import type { UnitKind } from './units';

export type Age = 'sprout' | 'steam' | 'spark';
export type Job = 'farm' | 'mine' | 'road' | 'clear' | 'plant';

export type TechId =
  | 'gathering' | 'fire' | 'farming' | 'clay' | 'stone' | 'boats' | 'letters' | 'wheel' | 'bronze'
  | 'iron' | 'steam' | 'press' | 'medicine' | 'factories' | 'rails' | 'rifles'
  | 'spark' | 'windsun' | 'recycling' | 'cleaner' | 'living';

export interface TechDef {
  age: Age;
  cost: number;
  needs: TechId[];
  units?: UnitKind[];
  buildings?: BuildingKind[];
  jobs?: Job[];
}

export const TECHS: Record<TechId, TechDef> = {
  gathering: { age: 'sprout', cost: 0, needs: [] },
  fire: { age: 'sprout', cost: 12, needs: ['gathering'] },
  farming: { age: 'sprout', cost: 15, needs: ['gathering'], units: ['gardener'], jobs: ['farm', 'plant'] },
  clay: { age: 'sprout', cost: 30, needs: ['fire'], buildings: ['granary'] },
  stone: { age: 'sprout', cost: 30, needs: ['fire'], units: ['slinger'], buildings: ['workshop'], jobs: ['mine', 'clear'] },
  boats: { age: 'sprout', cost: 32, needs: ['gathering'] },
  letters: { age: 'sprout', cost: 50, needs: ['clay'], buildings: ['library'] },
  wheel: { age: 'sprout', cost: 50, needs: ['stone'], jobs: ['road'] },
  bronze: { age: 'sprout', cost: 70, needs: ['stone', 'wheel'], units: ['guard'], buildings: ['walls'] },
  iron: { age: 'steam', cost: 180, needs: ['bronze'] },
  steam: { age: 'steam', cost: 210, needs: ['iron', 'wheel'], units: ['crawler'] },
  press: { age: 'steam', cost: 195, needs: ['letters'] },
  medicine: { age: 'steam', cost: 210, needs: ['press'], buildings: ['park'] },
  factories: { age: 'steam', cost: 250, needs: ['steam'], buildings: ['factory'] },
  rails: { age: 'steam', cost: 250, needs: ['steam'] },
  rifles: { age: 'steam', cost: 225, needs: ['iron'], units: ['rifle'] },
  spark: { age: 'spark', cost: 320, needs: ['factories', 'medicine'], units: ['rover'] },
  windsun: { age: 'spark', cost: 350, needs: ['spark'], buildings: ['windsun'] },
  recycling: { age: 'spark', cost: 350, needs: ['spark'], buildings: ['recycler'] },
  cleaner: { age: 'spark', cost: 380, needs: ['recycling'] },
  living: { age: 'spark', cost: 450, needs: ['windsun', 'cleaner'] },
};

export const TECH_IDS = Object.keys(TECHS) as TechId[];
export const AGES: Age[] = ['sprout', 'steam', 'spark'];

/** Techs that can be researched now (all needs known, not known yet). */
export function available(known: TechId[]): TechId[] {
  return TECH_IDS.filter((id) => !known.includes(id) && TECHS[id].needs.every((n) => known.includes(n)));
}

/** The age a people is in: the latest age it knows a tech of. */
export function ageOf(known: TechId[]): Age {
  let a: Age = 'sprout';
  for (const id of known) if (AGES.indexOf(TECHS[id].age) > AGES.indexOf(a)) a = TECHS[id].age;
  return a;
}

export const unitUnlocked = (known: TechId[], kind: UnitKind): boolean =>
  !TECH_IDS.some((id) => TECHS[id].units?.includes(kind)) || TECH_IDS.some((id) => known.includes(id) && TECHS[id].units?.includes(kind));
export const buildingUnlocked = (known: TechId[], kind: BuildingKind): boolean =>
  TECH_IDS.some((id) => known.includes(id) && TECHS[id].buildings?.includes(kind));
export const jobUnlocked = (known: TechId[], job: Job): boolean => TECH_IDS.some((id) => known.includes(id) && TECHS[id].jobs?.includes(job));
