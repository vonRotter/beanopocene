// Wonders (docs/design.md, "Wonders"): one of each in the world; the first people to finish one gets it, and it goes
// with its city when the city is taken. And the ways to win ("Winning"): by care, by conquest, or by score at the end.

import { MOON } from './stalk';
import type { City, GameState } from './state';
import { TECHS, TECH_IDS, type TechId } from './techs';

export type WonderKind = 'pod' | 'lantern' | 'storytree' | 'clockwork' | 'vault' | 'garden';

export const WONDERS: Record<WonderKind, { cost: number }> = {
  lantern: { cost: 90 },
  pod: { cost: 120 },
  storytree: { cost: 140 },
  vault: { cost: 220 },
  clockwork: { cost: 260 },
  garden: { cost: 600 },
};

export const WONDER_KINDS = Object.keys(WONDERS) as WonderKind[];
export const isWonder = (id: string): id is WonderKind => id in WONDERS;

/** The Great Pod: +25 % work in its city. */
export const POD_WORK = 0.25;
/** The Story Tree: +2 ideas in its city (and a free tech once). */
export const STORY_IDEAS = 2;
/** The Seed Vault: planet health every turn (the design said +1; that would pin health at 100 and erase the
 * footprint, so it is the size of a Factory's smoke instead). */
export const VAULT_HEAL = 0.25;
/** Planet health the World Garden needs to bloom (and win). Finished earlier, it waits for it. */
export const CARE_HEALTH = 75;
/** The last turn: after it, the game ends with a score. */
export const LAST_TURN = 200;
/** Points for each planet project a people finished (its own care, on top of the planet's health shared by all). */
export const PROJECT_POINTS = 5;

/** The tech that opens a wonder. */
export const wonderTech = (w: WonderKind): TechId => TECH_IDS.find((id) => TECHS[id].wonders?.includes(w))!;

/** The city that has a wonder, if anyone finished it. */
export const wonderCity = (s: GameState, w: WonderKind): City | undefined => s.cities.find((c) => c.wonders.includes(w));

/** Does this people hold a wonder (in any of its cities)? */
export const holds = (s: GameState, player: number, w: WonderKind): boolean =>
  s.cities.some((c) => c.owner === player && c.wonders.includes(w));

/** Wonders a people can start now: its research opened them, and nobody has finished them. */
export function wondersOpen(s: GameState, player: number): WonderKind[] {
  const known = s.players[player].known;
  return WONDER_KINDS.filter((w) => known.includes(wonderTech(w)) && !wonderCity(s, w));
}

// ---------------------------------------------------------------- winning

export type Victory = 'care' | 'climb' | 'conquest' | 'score';

export interface Score {
  cities: number;
  people: number;
  techs: number;
  wonders: number;
  planet: number;
  /** PROJECT_POINTS for each planet project. */
  projects: number;
  total: number;
}

/** Points: 2 a city, 1 a person, 2 a tech, 10 a wonder, the planet's health (shared by everyone) / 4, and 5 for each
 * planet project the people finished (so caring counts for who leads). */
export function scoreOf(s: GameState, player: number): Score {
  const own = s.cities.filter((c) => c.owner === player);
  const cities = own.length * 2;
  const people = own.reduce((n, c) => n + c.size, 0);
  const techs = (s.players[player].known.length - 1) * 2;
  const wonders = own.reduce((n, c) => n + c.wonders.length, 0) * 10;
  const planet = Math.round(s.health / 4);
  const projects = (s.players[player].projects?.length ?? 0) * PROJECT_POINTS;
  return { cities, people, techs, wonders, planet, projects, total: cities + people + techs + wonders + planet + projects };
}

/** The capitals (first cities) of the other peoples, and how many of them this people holds. */
export function capitalsHeld(s: GameState, player: number): { held: number; of: number } {
  const caps = s.cities.filter((c) => c.capital && c.orig !== player);
  return { held: caps.filter((c) => c.owner === player).length, of: caps.length };
}

/** Has someone won? Care first, then the beanstalk at the moon, then conquest; at the end of the last turn, the best score. */
export function winner(s: GameState): { player: number; how: Victory } | null {
  for (const p of s.players) {
    if (!p.alive) continue;
    if (s.health >= CARE_HEALTH && holds(s, p.id, 'garden')) return { player: p.id, how: 'care' };
  }
  const top = s.stalks?.find((k) => k.grown >= MOON && s.players[k.owner].alive);
  if (top) return { player: top.owner, how: 'climb' };
  for (const p of s.players) {
    if (!p.alive) continue;
    const c = capitalsHeld(s, p.id);
    if (c.of >= s.players.length - 1 && c.held === c.of) return { player: p.id, how: 'conquest' };
  }
  if (s.turn >= LAST_TURN) {
    const best = s.players.filter((p) => p.alive).map((p) => ({ p: p.id, n: scoreOf(s, p.id).total }))
      .sort((a, b) => b.n - a.n || a.p - b.p)[0];
    if (best) return { player: best.p, how: 'score' };
  }
  return null;
}
