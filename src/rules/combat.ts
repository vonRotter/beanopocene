// Fights (docs/design.md, "Units"). A fight is a few rounds: each round the attacker wins with a chance of
// attack / (attack + defence), and the loser of the round loses 3 health. The first to run out of health loses: a beaten
// bean drops its tool and runs home in a puff of dust (the unit is gone, nobody is hurt). A Slinger can also throw from
// two tiles away: three rounds, and it cannot be beaten that way (it only hurts).
// Units that never fight (Seeders, Scouts, Gardeners) run home when a fighter steps onto them.

import { atWar } from './diplomacy';
import { neighbors, tileDist } from './hex';
import { roll } from './rng';
import type { City, GameState } from './state';
import { isBoat, UNITS, type Unit, type UnitKind } from './units';
import { attackOf, has, noteWin, STEADY } from './vets';

/** Health lost by the loser of a round. */
export const DAMAGE = 3;
/** Rounds in a throw from two tiles away. */
export const RANGED_ROUNDS = 3;

const cityOn = (s: GameState, i: number): City | undefined => s.cities.find((c) => c.at === i);

export const isFighter = (u: Unit): boolean => !UNITS[u.kind].civil;

/** How much the ground helps a defender: hills and forest, and a river to cross. */
export function groundBonus(s: GameState, i: number): number {
  const t = s.tiles[i];
  return (t.t === 'hills' ? 1.5 : t.t === 'forest' ? 1.25 : 1) * (t.river ? 1.25 : 1);
}

/** A unit's defence where it stands: ground, fortified (in a city a unit is always ready), and walls. */
export function defenseOf(s: GameState, d: Unit): number {
  let v = UNITS[d.kind].defense * groundBonus(s, d.at) * (has(d, 'steady') ? STEADY : 1);
  const c = cityOn(s, d.at);
  if (d.fortified || c) v *= 1.5;
  if (c?.blds.includes('walls')) v *= 2;
  return v;
}

const water = (s: GameState, i: number): boolean => ['coast', 'ocean'].includes(s.tiles[i].t);

/** The unit that defends a tile against a people: its best fighter, or none (at sea only a fighting boat defends;
 * beans riding in boats do not). */
export function defenderAt(s: GameState, at: number, against: number): Unit | undefined {
  const here = s.units.filter((u) => u.at === at && u.owner !== against && isFighter(u) && u.aboard < 0);
  return here.sort((a, b) => defenseOf(s, b) * b.hp - defenseOf(s, a) * a.hp || a.id - b.id)[0];
}

/**
 * Can this unit fight something on tile `at` from where it stands? Next to it, or two away for a thrower. Beans
 * cannot fight boats at sea except by throwing; a boat fights boats, and fires at the shore.
 */
export function inRange(s: GameState, u: Unit, at: number): boolean {
  if (!isFighter(u)) return false;
  const d = tileDist(u.at, at, s.w);
  if (d === 2 && UNITS[u.kind].range === 2) return true;
  if (d !== 1) return false;
  return isBoat(u) || !water(s, at);
}

/** A throw (it cannot be lost: three rounds that only hurt): from two tiles away, or a boat firing at the shore. */
export const isThrow = (s: GameState, u: Unit, at: number): boolean =>
  (UNITS[u.kind].range === 2 && tileDist(u.at, at, s.w) === 2) || (isBoat(u) && !water(s, at));

const choose = (n: number, k: number): number => {
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return r;
};

/** The chance the attacker wins against the defender of tile `at` (beats it; for a throw, knocks it out). */
export function winChance(s: GameState, a: Unit, at: number): number {
  const d = defenderAt(s, at, a.owner);
  if (!d) return 1;
  const A = attackOf(a), D = defenseOf(s, d);
  const p = A / (A + D);
  const need = Math.ceil(d.hp / DAMAGE);
  if (isThrow(s, a, at)) {
    // at least `need` round wins out of three
    let w = 0;
    for (let k = need; k <= RANGED_ROUNDS; k++) w += choose(RANGED_ROUNDS, k) * p ** k * (1 - p) ** (RANGED_ROUNDS - k);
    return w;
  }
  const lives = Math.ceil(a.hp / DAMAGE);
  // `need` round wins before `lives` round losses
  let w = 0;
  for (let k = 0; k < lives; k++) w += choose(need - 1 + k, k) * p ** need * (1 - p) ** k;
  return w;
}

export type Odds = 'likely win' | 'risky' | 'likely loss';
export const oddsOf = (p: number): Odds => (p >= 0.7 ? 'likely win' : p >= 0.35 ? 'risky' : 'likely loss');

export interface Fight {
  at: number;
  from: number;
  attacker: { id: number; owner: number; kind: UnitKind; hp: number };
  defender: { id: number; owner: number; kind: UnitKind; hp: number };
  /** The attacker won (for a throw: the defender is out). */
  won: boolean;
  thrown: boolean;
  /** The unit that earned a star by it (vets.ts). */
  star?: number;
}

/**
 * The attacker fights the best defender on tile `at`. The loser is gone; the winner keeps what health it has left.
 * Attacking uses up the attacker's moves. Returns null when there is nobody to fight, it is out of range, or the two
 * peoples are at peace.
 */
export function fight(s: GameState, a: Unit, at: number): Fight | null {
  const d = defenderAt(s, at, a.owner);
  if (!d || !inRange(s, a, at) || a.moves <= 1e-6 || !atWar(s, a.owner, d.owner)) return null;
  const A = attackOf(a), D = defenseOf(s, d);
  const p = A / (A + D);
  const thrown = isThrow(s, a, at);
  if (thrown) {
    for (let k = 0; k < RANGED_ROUNDS && d.hp > 0; k++) if (roll(s) < p) d.hp -= DAMAGE;
  } else {
    while (a.hp > 0 && d.hp > 0) {
      if (roll(s) < p) d.hp -= DAMAGE;
      else a.hp -= DAMAGE;
    }
  }
  const won = d.hp <= 0;
  a.hp = Math.max(1, a.hp);
  d.hp = Math.max(won ? 0 : 1, d.hp);
  const out: Fight = {
    at, from: a.at, thrown, won,
    attacker: { id: a.id, owner: a.owner, kind: a.kind, hp: a.hp },
    defender: { id: d.id, owner: d.owner, kind: d.kind, hp: d.hp },
  };
  // whoever sent the other home has won a fight (a throw that only hurt is no win for anybody)
  const best = won ? a : thrown ? null : d;
  if (best && noteWin(s, best)) out.star = best.id;
  if (won) sink(s, d);
  else if (!thrown) sink(s, a);
  a.moves = 0;
  a.fortified = false;
  a.goal = -1;
  a.job = null;
  return out;
}

/** A beaten unit is gone; the beans in a beaten boat swim home. */
function sink(s: GameState, u: Unit): void {
  for (const p of s.units.filter((o) => o.aboard === u.id)) sendHome(s, p);
  s.units = s.units.filter((o) => o !== u);
}

/** Sends a unit to its people's nearest city (not `except`; a boat only to a city by the water, with the beans in
 * it); with no city to go to, it is gone. */
export function sendHome(s: GameState, u: Unit, except = -1): boolean {
  const harbour = (at: number) => !isBoat(u) || neighbors(at, s.w, s.h).some((j) => water(s, j));
  const home = s.cities.filter((c) => c.owner === u.owner && c.id !== except && harbour(c.at))
    .sort((a, b) => tileDist(a.at, u.at, s.w) - tileDist(b.at, u.at, s.w))[0];
  if (!home) {
    for (const p of s.units.filter((o) => o.aboard === u.id)) sendHome(s, p, except);
    s.units = s.units.filter((o) => o !== u);
    return false;
  }
  for (const p of s.units.filter((o) => o.aboard === u.id)) {
    p.at = home.at;
    p.aboard = -1;
    p.goal = -1;
    p.moves = 0;
  }
  u.aboard = -1;
  if (!home) {
    s.units = s.units.filter((o) => o !== u);
    return false;
  }
  u.at = home.at;
  u.goal = -1;
  u.job = null;
  u.moves = 0;
  return true;
}
