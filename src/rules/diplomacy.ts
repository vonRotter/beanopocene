// Peace and war with the rivals, what they think of you, and trade deals (docs/design.md, "Diplomacy (simple)").
// Rivals keep the peace with each other; each one is at peace or at war with you.

import type { GameState, Stance } from './state';
import { UNITS } from './units';

export function newStance(turn: number): Stance {
  return { war: false, since: turn, mood: 0, deal: false, notes: [], warned: -99, asked: -99 };
}

export const stance = (s: GameState, rival: number): Stance => s.players[rival].dip!;

/** Are these two peoples at war? */
export function atWar(s: GameState, a: number, b: number): boolean {
  if (a === b) return false;
  const r = a === 0 ? b : b === 0 ? a : -1;
  return r > 0 && !!s.players[r].dip?.war;
}

/** A rival remembers something (the newest six). */
export function remember(s: GameState, rival: number, key: string): void {
  const d = stance(s, rival);
  d.notes.push({ turn: s.turn, key });
  if (d.notes.length > 6) d.notes.shift();
}

export function addMood(s: GameState, rival: number, n: number): void {
  const d = stance(s, rival);
  d.mood = Math.max(-10, Math.min(10, d.mood + n));
}

export type MoodWord = 'friendly' | 'warm' | 'calm' | 'annoyed' | 'angry';
export function moodWord(m: number): MoodWord {
  return m >= 4 ? 'friendly' : m >= 1 ? 'warm' : m >= -2 ? 'calm' : m >= -5 ? 'annoyed' : 'angry';
}

/** A people's strength in arms: its fighters, and a little for each city. */
export function power(s: GameState, p: number): number {
  let n = 2 * s.cities.filter((c) => c.owner === p).length;
  for (const u of s.units) if (u.owner === p && !UNITS[u.kind].civil) n += UNITS[u.kind].attack + UNITS[u.kind].defense;
  return n;
}

/** War between you and a rival. When you start it, every rival remembers. */
export function declareWar(s: GameState, rival: number, byYou: boolean): void {
  const d = stance(s, rival);
  if (d.war) return;
  d.war = true;
  d.since = s.turn;
  d.deal = false;
  if (byYou) {
    addMood(s, rival, -4);
    remember(s, rival, 'youWar');
    for (const p of s.players) {
      if (p.id === 0 || p.id === rival || !p.dip) continue;
      addMood(s, p.id, -2);
      remember(s, p.id, 'youWarOther');
    }
  } else remember(s, rival, 'theyWar');
}

export function makePeace(s: GameState, rival: number): void {
  const d = stance(s, rival);
  if (!d.war) return;
  d.war = false;
  d.since = s.turn;
  d.mood = Math.max(d.mood, -3);
  remember(s, rival, 'peace');
}

/** Why a rival says no to peace, or null when it says yes. */
export function peaceAnswer(s: GameState, rival: number): string | null {
  const d = stance(s, rival);
  if (!d.war) return 'notWar';
  if (s.turn - d.since < 5) return 'tooSoon';
  if (d.mood < -3 && power(s, rival) >= power(s, 0)) return 'angry';
  return null;
}

/** How much a rival must like you before a trade deal (the Lima League likes deals more). */
export const dealMood = (rival: number): number => (rival === 1 ? 0 : 1);

/** Why a rival says no to a trade deal, or null when it says yes. */
export function dealAnswer(s: GameState, rival: number): string | null {
  const d = stance(s, rival);
  if (d.war) return 'atWar';
  if (d.deal) return 'already';
  if (d.mood < dealMood(rival)) return 'notFriends';
  return null;
}

export function makeDeal(s: GameState, rival: number): void {
  const d = stance(s, rival);
  d.deal = true;
  addMood(s, rival, 1);
  remember(s, rival, 'deal');
}

export function endDeal(s: GameState, rival: number): void {
  const d = stance(s, rival);
  if (!d.deal) return;
  d.deal = false;
  addMood(s, rival, -2);
  remember(s, rival, 'dealEnded');
}

/** Trade deals a people has (yours: one per rival with a deal; a rival's: its deal with you). */
export function deals(s: GameState, p: number): number {
  if (p === 0) return s.players.filter((o) => o.dip?.deal && o.alive).length;
  return s.players[p].dip?.deal && s.players[0].alive ? 1 : 0;
}
