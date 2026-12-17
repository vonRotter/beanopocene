// Sprout's step-by-step help (docs/design.md, "Help for new players"). The first steps wait for the player to do
// something (move, found a city, choose a build, choose research, end the turn); the later ones are tips that show
// when the game gets there (meeting a rival, the planet getting sick, the ways to win) and wait for "Got it".
// GameState.help holds the step shown now, or -1 when the help is done or turned off.

import { met } from './rules/game';
import type { GameState } from './rules/state';

/** What the player does that a step can wait for. */
export type HelpDo = 'move' | 'found' | 'build' | 'research' | 'end';

export interface HelpStep {
  id: string;
  /** The action that finishes the step; without one the step has a "Got it" button. */
  wait?: HelpDo;
  /** Already true: the step is passed without being shown (a saved game, a player who went ahead). */
  passed?: (s: GameState) => boolean;
  /** A tip waits, hidden, until this is true. */
  when?: (s: GameState) => boolean;
  /** A step that waits for an action can also be passed with "Got it" (the city already has a good first build). */
  ok?: boolean;
  /** What to make glow while the step is shown (a CSS selector in the HUD). */
  glow?: string;
}

const hasCity = (s: GameState): boolean => s.cities.some((c) => c.owner === 0);

export const HELP: HelpStep[] = [
  { id: 'move', wait: 'move', passed: (s) => s.turn > 1 || hasCity(s) },
  { id: 'found', wait: 'found', passed: hasCity, glow: '[data-act="found"]' },
  { id: 'build', wait: 'build', ok: true, passed: (s) => s.turn > 1, glow: '.panel .builds' },
  { id: 'research', wait: 'research', passed: (s) => !!s.players[0].research || s.players[0].known.length > 1, glow: '.research-chip' },
  { id: 'end', wait: 'end', passed: (s) => s.turn > 1, glow: '#end' },
  { id: 'explore', passed: (s) => s.turn > 4 },
  { id: 'met', when: (s) => met(s).length > 0, glow: '.peoples-btn' },
  { id: 'planet', when: (s) => s.health < 100, glow: '.planet-btn' },
  { id: 'win', when: (s) => s.turn >= 20, glow: '.win-btn' },
];

/** Moves past the steps that are already passed. Returns the step to show now, or null (done, or a tip not due). */
export function helpNow(s: GameState): HelpStep | null {
  while (s.help >= 0 && s.help < HELP.length && HELP[s.help].passed?.(s)) s.help++;
  if (s.help >= HELP.length) s.help = -1;
  if (s.help < 0) return null;
  const step = HELP[s.help];
  return !step.when || step.when(s) ? step : null;
}

/** The player did something: the step waiting for it is done. Returns true when the help moved on. */
export function helpDid(s: GameState, what: HelpDo): boolean {
  if (s.help < 0) return false;
  // the step shown last is the one asked for (the action itself may have passed it already: a city now exists)
  const before = s.help;
  if (HELP[s.help]?.wait === what) s.help++;
  helpNow(s);
  return s.help !== before;
}

/** "Got it" on a step (any step can be passed this way). */
export function helpNext(s: GameState): void {
  if (s.help < 0) return;
  s.help++;
  helpNow(s);
}

/** Turns the help on again: from the first step not yet passed. */
export function helpOn(s: GameState): void {
  s.help = 0;
  helpNow(s);
}
