// What this player has won so far: the hardest level won on each kind of world and with each people. It only shows as a
// small trophy where you choose them; nothing in the game is locked behind it.

import { storeGet, storeSet } from './couch';
import type { GameState, Level } from './rules/state';
import { FOLKS, folkOf, worldOf, WORLDS, type FolkId, type WorldId } from './rules/worlds';

const KEY = 'beanopocene.wins';
const ORDER: Level[] = ['easy', 'normal', 'hard'];

export interface Wins {
  worlds: Partial<Record<WorldId, Level>>;
  folks: Partial<Record<FolkId, Level>>;
}

/** Reads the record; anything that is not a known world, people, or level is left out. */
export function readWins(raw: string | null = storeGet(KEY)): Wins {
  const out: Wins = { worlds: {}, folks: {} };
  try {
    const d = JSON.parse(raw ?? 'null') as { worlds?: Record<string, Level>; folks?: Record<string, Level> } | null;
    for (const id of WORLDS) if (ORDER.includes(d?.worlds?.[id] as Level)) out.worlds[id] = d!.worlds![id];
    for (const id of FOLKS) if (ORDER.includes(d?.folks?.[id] as Level)) out.folks[id] = d!.folks![id];
  } catch { /* unreadable: an empty record */ }
  return out;
}

/** The record after this game, or the same object when it adds nothing. */
export function withWin(w: Wins, s: GameState): Wins {
  if (s.over?.player !== 0) return w;
  const world = worldOf(s), folk = folkOf(s, 0) ?? 'bean';
  const better = (old: Level | undefined) => ORDER.indexOf(s.level) > (old ? ORDER.indexOf(old) : -1);
  if (!better(w.worlds[world]) && !better(w.folks[folk])) return w;
  return {
    worlds: better(w.worlds[world]) ? { ...w.worlds, [world]: s.level } : w.worlds,
    folks: better(w.folks[folk]) ? { ...w.folks, [folk]: s.level } : w.folks,
  };
}

/** Writes a won game into the record (safe to call often). */
export function noteWin(s: GameState): void {
  const old = readWins(), now = withWin(old, s);
  if (now !== old) storeSet(KEY, JSON.stringify(now));
}
