// The Great Beanstalk (docs/design.md, "The Great Beanstalk"): a fourth way to win. A people that knows the Moon Bean
// plants it in one of its cities, and every city it has can feed it with its work, turn after turn, until it reaches the
// moon. It needs a clear sky, everyone on the planet can see it, whoever takes its city takes it too, and at each
// height its people choose how to go on. Each people has at most one.

import { atWar } from './diplomacy';
import { reveal, type TurnEvent } from './game';
import { roll } from './rng';
import type { City, GameState } from './state';

/** Growth at which each height is reached: above the roofs, in the clouds, above the clouds, the moon. */
export const HEIGHTS = [500, 1400, 2600, 4000];
export const MOON = HEIGHTS[3];

/** What its people choose at each of the first three heights. */
export type StalkPick = 'roots' | 'leaves' | 'open' | 'own' | 'soup' | 'tiptoe';
export const STALK_PICKS: [StalkPick, StalkPick][] = [['roots', 'leaves'], ['open', 'own'], ['soup', 'tiptoe']];

export interface Stalk {
  owner: number;
  /** The city it stands in. */
  city: number;
  grown: number;
  planted: number;
  /** One choice for each height passed. */
  picks: StalkPick[];
}

/** Many leaves: this much more growth. */
export const LEAVES = 1.15;
/** Open to all: growth each turn from every other people that is not at war with its owner. */
export const GUESTS = 10;
/** Our own: work each turn in each of the people's cities. */
export const OWN_WORK = 2;
/** The giant's soup: growth when he lifts (it takes the food stored in all the people's cities). */
export const SOUP = 200;
/** Tiptoe past the giant: the chance he sleeps on, the growth then, and what his sneeze costs. */
export const TIPTOE = 0.65, TIPTOE_UP = 400, SNEEZE = 280;
/** A storm (health below 50, no deep roots): the chance each turn, and the growth it breaks off. */
export const STALK_STORM = 0.15, STORM_BREAK = 60;
/** What is left of the growth when its city is taken. */
export const TAKEN_LEFT = 0.75;

export const stalkOf = (s: GameState, owner: number): Stalk | undefined => s.stalks?.find((k) => k.owner === owner);
export const stalkIn = (s: GameState, c: City): Stalk | undefined => s.stalks?.find((k) => k.city === c.id);
/** The heights passed, 0 to 4. */
export const heightOf = (grown: number): number => HEIGHTS.filter((h) => grown >= h).length;

/** Its leaves need light: the share of the work that becomes growth at this health. */
export const lightAt = (health: number): number => (health >= 70 ? 1 : health >= 50 ? 0.75 : health >= 30 ? 0.5 : 0.25);

/** Peoples that climb along (open to all). */
export function guests(s: GameState, k: Stalk): number {
  if (!k.picks.includes('open')) return 0;
  return s.players.filter((p) => p.alive && p.id !== k.owner && !(p.id === 0 ? atWar(s, k.owner, 0) : k.owner === 0 && atWar(s, p.id, 0))).length;
}

/** Growth in one turn from this much work. */
export function growthFrom(s: GameState, k: Stalk, work: number): number {
  return Math.round((work * (k.picks.includes('leaves') ? LEAVES : 1) + GUESTS * guests(s, k)) * lightAt(s.health));
}

/** The choice waiting for its people: the height (1 to 3), or 0. */
export function pickDue(k: Stalk): number {
  const h = Math.min(3, heightOf(k.grown));
  return h > k.picks.length ? k.picks.length + 1 : 0;
}

/** Its people choose. For the giant, returns whether he slept on. */
export function pickStalk(s: GameState, k: Stalk, pick: StalkPick): boolean | null {
  const h = pickDue(k);
  if (!h || !STALK_PICKS[h - 1].includes(pick)) return null;
  k.picks.push(pick);
  if (pick === 'soup') {
    for (const c of s.cities) if (c.owner === k.owner) c.food = 0;
    k.grown = Math.min(MOON - 1, k.grown + SOUP);
  }
  if (pick === 'tiptoe') {
    const sleeps = roll(s) < TIPTOE;
    k.grown = Math.min(MOON - 1, k.grown + (sleeps ? TIPTOE_UP : -SNEEZE));
    return sleeps;
  }
  return true;
}

/** What a rival chooses: the League is careful and shares, the Fava Folk hurry and keep it for themselves. */
export const rivalStalkPick = (r: number, h: number): StalkPick => STALK_PICKS[h - 1][r === 1 ? 0 : 1];

/** The end of the turn: the work of the cities that feed it (by people), storms, and new heights. */
export function stalksGrow(s: GameState, fed: Map<number, { work: number; first: City }>, ev: TurnEvent[]): void {
  for (const [owner, f] of fed) {
    let k = stalkOf(s, owner);
    if (!k) {
      k = { owner, city: f.first.id, grown: 0, planted: s.turn, picks: [] };
      (s.stalks ??= []).push(k);
      ev.push({ kind: 'stalkPlanted', city: f.first.id, owner });
    }
  }
  for (const k of s.stalks ?? []) {
    const before = heightOf(k.grown);
    k.grown = Math.min(MOON, k.grown + growthFrom(s, k, fed.get(k.owner)?.work ?? 0));
    if (s.health < 50 && !k.picks.includes('roots') && k.grown < MOON && k.grown > HEIGHTS[0] && roll(s) < STALK_STORM) {
      k.grown -= STORM_BREAK;
      ev.push({ kind: 'stalkStorm', city: k.city, owner: k.owner, n: STORM_BREAK });
    }
    const now = heightOf(k.grown);
    // (a height is news once: not again after a storm or a sneeze)
    if (now >= 2) for (const p of s.players) reveal(s, p.id, s.cities.find((c) => c.id === k.city)!.at, 1); // seen from everywhere
    if (now > before && now > k.picks.length) ev.push({ kind: 'stalkUp', city: k.city, owner: k.owner, n: now });
    if (!s.players[k.owner].human) for (let h = pickDue(k); h; h = pickDue(k)) pickStalk(s, k, rivalStalkPick(k.owner, h));
  }
}

/** Its city was taken: the stalk goes with it, a little shorter. A people keeps only its taller one. */
export function takeStalk(s: GameState, c: City, by: number, ev: TurnEvent[]): void {
  const k = stalkIn(s, c);
  if (!k) return;
  const from = k.owner;
  k.owner = by;
  k.grown = Math.round(k.grown * TAKEN_LEFT);
  const other = s.stalks!.find((o) => o !== k && o.owner === by);
  if (other) s.stalks = s.stalks!.filter((o) => o !== (other.grown > k.grown ? k : other));
  ev.push({ kind: 'stalkTaken', city: c.id, owner: by, other: from });
}
