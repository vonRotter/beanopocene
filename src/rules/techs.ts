// Research: bean history with real echoes, in three ages (docs/design.md, "Eras and research"). Each tech costs ideas
// and opens units, buildings, wonders, or Gardener work.

import type { BuildingKind } from './buildings';
import type { ProjectKind } from './projects';
import type { UnitKind } from './units';
import type { WonderKind } from './wonders';

export type Age = 'sprout' | 'steam' | 'spark';
export type Job = 'farm' | 'mine' | 'road' | 'clear' | 'plant';

export type TechId =
  | 'gathering' | 'fire' | 'farming' | 'clay' | 'stone' | 'boats' | 'letters' | 'wheel' | 'bronze'
  | 'iron' | 'steam' | 'press' | 'medicine' | 'factories' | 'rails' | 'rifles'
  | 'spark' | 'windsun' | 'recycling' | 'cleaner' | 'living' | 'moonbean';

export interface TechDef {
  age: Age;
  cost: number;
  needs: TechId[];
  units?: UnitKind[];
  buildings?: BuildingKind[];
  jobs?: Job[];
  wonders?: WonderKind[];
  projects?: ProjectKind[];
  /** It opens the Great Beanstalk (stalk.ts). */
  stalk?: boolean;
}

export const TECHS: Record<TechId, TechDef> = {
  gathering: { age: 'sprout', cost: 0, needs: [] },
  fire: { age: 'sprout', cost: 12, needs: ['gathering'] },
  farming: { age: 'sprout', cost: 15, needs: ['gathering'], units: ['gardener'], jobs: ['farm', 'plant'] },
  clay: { age: 'sprout', cost: 30, needs: ['fire'], buildings: ['granary'] },
  stone: { age: 'sprout', cost: 30, needs: ['fire'], units: ['slinger'], buildings: ['workshop'], jobs: ['mine', 'clear'] },
  boats: { age: 'sprout', cost: 32, needs: ['gathering'], units: ['canoe'], wonders: ['lantern'] },
  letters: { age: 'sprout', cost: 50, needs: ['clay'], buildings: ['library'], wonders: ['storytree'] },
  wheel: { age: 'sprout', cost: 50, needs: ['stone'], units: ['rider'], jobs: ['road'] },
  bronze: { age: 'sprout', cost: 70, needs: ['stone', 'wheel'], units: ['guard'], buildings: ['walls'], wonders: ['pod'] },
  iron: { age: 'steam', cost: 250, needs: ['bronze'], units: ['flinger'] },
  steam: { age: 'steam', cost: 295, needs: ['iron', 'wheel'], units: ['crawler', 'steamer'] },
  press: { age: 'steam', cost: 275, needs: ['letters'] },
  medicine: { age: 'steam', cost: 295, needs: ['press'], buildings: ['park'], wonders: ['vault'], projects: ['riverclean'] },
  factories: { age: 'steam', cost: 350, needs: ['steam'], buildings: ['factory'], wonders: ['clockwork'] },
  rails: { age: 'steam', cost: 350, needs: ['steam'] },
  rifles: { age: 'steam', cost: 315, needs: ['iron'], units: ['rifle'] },
  spark: { age: 'spark', cost: 545, needs: ['factories', 'medicine'], units: ['rover'], projects: ['seeddrones'] },
  windsun: { age: 'spark', cost: 595, needs: ['spark'], buildings: ['windsun'], projects: ['sunroofs'] },
  recycling: { age: 'spark', cost: 595, needs: ['spark'], buildings: ['recycler'] },
  cleaner: { age: 'spark', cost: 645, needs: ['recycling'], projects: ['smokecatch'] },
  living: { age: 'spark', cost: 1100, needs: ['windsun', 'cleaner'], wonders: ['garden'] },
  moonbean: { age: 'spark', cost: 700, needs: ['spark'], stalk: true },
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
export const projectUnlocked = (known: TechId[], kind: ProjectKind): boolean => TECH_IDS.some((id) => known.includes(id) && TECHS[id].projects?.includes(kind));
