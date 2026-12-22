import { couch, profileKey } from './couch';
import type { GameState } from './rules/state';

// What the Couch island hears about this game: a short list of things done, each written once with
// the time of the first one and never taken away ("p.<id>.island.from.beanopocene"). The island only reads
// it. Played on its own, nothing is written.

const KEY = 'island.from.beanopocene';
const told = new Set<string>();

/** Tell the island about things the player has done (safe to call often: each is written once). */
export function tellIsland(done: string[]): void {
  if (!couch) return;
  const fresh = done.filter((id) => !told.has(id));
  if (!fresh.length) return;
  try {
    let book: Record<string, number> = {};
    try {
      const d = (JSON.parse(localStorage.getItem(profileKey(KEY)) ?? 'null') as { done?: unknown } | null)?.done;
      if (d && typeof d === 'object' && !Array.isArray(d)) book = d as Record<string, number>;
    } catch { /* unreadable: start a new list (this game's save fills it in again) */ }
    const add = fresh.filter((id) => !book[id]);
    for (const id of add) book[id] = Date.now();
    if (add.length) localStorage.setItem(profileKey(KEY), JSON.stringify({ v: 1, done: book }));
    for (const id of fresh) told.add(id);
  } catch { /* storage full or blocked: tried again next time */ }
}

/** What a game shows has been done: any victory, the caring victory, a wonder built by your people. */
export function doneIn(s: GameState): string[] {
  const out: string[] = [];
  if (s.over?.player === 0) out.push('win');
  if (s.over?.player === 0 && s.over.how === 'care') out.push('winCare');
  if (s.cities.some((c) => c.owner === 0 && c.orig === 0 && c.wonders.length > 0)) out.push('wonder');
  return out;
}
