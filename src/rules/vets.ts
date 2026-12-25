// Veterans (docs/design.md, "Veterans"): a fighter that has beaten somebody gets a name, a star, and something it is
// good at, chosen by its people. A second star comes after three wins. It keeps them when it is upgraded.

import type { GameState } from './state';
import { UNITS, type Unit } from './units';

export type Skill = 'bold' | 'steady' | 'quick' | 'healer';
export const SKILLS: Skill[] = ['bold', 'steady', 'quick', 'healer'];

/** Wins for the first and the second star. */
export const STAR_WINS = [1, 3];
/** Bold: attack times this. Steady: defence times this. */
export const BOLD = 1.25;
export const STEADY = 1.25;
/** Healer: health each turn for every bean of its people on its tile and next to it (itself too). */
export const HEAL = 2;

const NAMES = [
  'Barley', 'Dot', 'Juniper', 'Moss', 'Olive', 'Pepper', 'Rowan', 'Clover', 'Hazel', 'Tansy', 'Bramble', 'Fennel',
  'Nettle', 'Quince', 'Sorrel', 'Thistle', 'Willow', 'Yarrow', 'Basil', 'Poppy', 'Sage', 'Aster', 'Linden', 'Maple',
];

export const has = (u: Unit, k: Skill): boolean => !!u.skills?.includes(k);

/** Stars it has earned: one for each skill it has or can still choose. */
export const starsOf = (u: Unit): number => STAR_WINS.filter((n) => (u.wins ?? 0) >= n).length;
/** Skills it can still choose. */
export const picksOf = (u: Unit): number => starsOf(u) - (u.skills?.length ?? 0);

export const attackOf = (u: Unit): number => UNITS[u.kind].attack * (has(u, 'bold') ? BOLD : 1);

/** Gives it a skill, when it has one to choose. */
export function learnSkill(u: Unit, k: Skill): boolean {
  if (picksOf(u) <= 0 || has(u, k)) return false;
  u.skills = [...(u.skills ?? []), k];
  return true;
}

/** It won a fight. The rivals choose at once: Lady Lima's beans stand fast and look after each other, Old Fava's go
 * at it. Returns whether it earned a star. */
export function noteWin(s: GameState, u: Unit): boolean {
  const before = starsOf(u);
  u.wins = (u.wins ?? 0) + 1;
  if (starsOf(u) === before) return false;
  u.name ??= NAMES[(u.id * 7 + s.seed) % NAMES.length];
  if (!s.players[u.owner].human) learnSkill(u, (u.owner === 1 ? (['steady', 'healer'] as const) : (['bold', 'quick'] as const))[starsOf(u) - 1]);
  return true;
}
