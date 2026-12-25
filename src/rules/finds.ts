// What there is to find (docs/design.md, "Old places and great places"). Old places: what the beans who lived here
// long ago left behind. Each holds one thing, for whoever comes first, and lets them choose between two uses of it.
// A giant sleeps on the best of them: only a fighter can wake it. Great places: three wonders of nature, no two alike,
// that make the land round them worth settling, and that fade when the planet is sick.

import { sendHome } from './combat';
import { addUnit, canStand, cityAt, findPath, isWater, reveal, type TurnEvent } from './game';
import { tileDist, within } from './hex';
import { addHealth } from './planet';
import { pickInt, rng, roll } from './rng';
import type { City, GameState } from './state';
import type { PlaceId, Terrain } from './terrain';
import { isBoat, UNITS, type Unit } from './units';
import { attackOf, noteWin } from './vets';

export type FindKind = 'library' | 'store' | 'tower' | 'camp' | 'beetles' | 'den';

export interface Find {
  at: number;
  kind: FindKind;
  /** The people that opened it, or -1. */
  by: number;
  /** You looked and left it for later (it does not ask again by itself). */
  left?: boolean;
  /** A giant's health (dens only): 10 is well rested. */
  hp?: number;
}

/** A great place, and who saw it first (-1: nobody yet). */
export interface Sight {
  at: number;
  id: PlaceId;
  by: number;
  /** You have seen it. */
  known: boolean;
}

/** The two uses of each old place (a giant's den has only one: its hoard). */
export type Choice = 'a' | 'b';

export const FIND_IDEAS = 25;
export const FIND_WORK = 25;
/** Beans that stayed behind know the land: ideas for listening to them. */
export const CAMP_IDEAS = 30;
/** Forests from an old seed store, and the planet's health from each use that is kind to it. */
export const STORE_FORESTS = 4;
export const KIND_HEAL = 2;
export const TOWER_SIGHT = 5;
/** Ideas for the people that sees a great place first. */
export const SIGHT_IDEAS = 15;

/** The giant: how hard it is to push over (as a defender's strength), and what lies under it. */
export const GIANT = 3;
export const HOARD = { ideas: 35, work: 35 };

/** Old places on a map (giants not counted), giants, and great places. */
export const FINDS = 9;
export const DENS = 2;
export const PLACES = 3;

const NEAR_START = 4;
const DEN_FROM_START = 6;
const GAP = 4;

/** Which ground a great place can stand on. */
const PLACE_GROUND: Record<PlaceId, Terrain[]> = {
  oldtree: ['meadow', 'forest', 'plains'],
  springs: ['hills', 'snow', 'meadow'],
  crystals: ['desert', 'hills', 'snow', 'plains'],
  stones: ['meadow', 'plains', 'marsh', 'snow'],
  arch: ['desert', 'plains', 'hills'],
};

/** Puts the old places, the giants, and the great places on a new map. They have dice of their own, so the land of a
 * seed is the same as before they came. */
export function placeFinds(s: GameState): void {
  const r = rng((s.seed ^ 0x2f6e2b1) >>> 0);
  const finds: Find[] = (s.finds = []), sights: Sight[] = (s.sights = []);
  const far = (i: number) => Math.min(...s.starts.map((o) => tileDist(o, i, s.w)));
  const region = (i: number) => s.starts.map((o, k) => ({ k, d: tileDist(o, i, s.w) })).sort((a, b) => a.d - b.d || a.k - b.k)[0].k;
  const near = (i: number, gap: number) => [...finds, ...sights].some((o) => tileDist(o.at, i, s.w) < gap);
  const free = s.tiles.map((_, i) => i).filter((i) => canStand(s, i) && !s.tiles[i].river && !s.tiles[i].bonus && far(i) >= NEAR_START);
  const pick = (ok: (i: number) => boolean): number => {
    // (on a small island they may stand a little closer)
    for (const gap of [GAP, GAP - 1]) {
      const c = free.filter((i) => !near(i, gap) && ok(i));
      if (c.length) return c[pickInt(r, c.length)];
    }
    return -1;
  };

  // the great places first: they need their own ground, and each in another people's part of the world
  const ids = Object.keys(PLACE_GROUND) as PlaceId[];
  for (let k = ids.length - 1; k > 0; k--) {
    const j = pickInt(r, k + 1);
    [ids[k], ids[j]] = [ids[j], ids[k]];
  }
  const parts = [0, 1, 2].map((k) => (k + pickInt(r, 3)) % 3);
  for (const id of ids) {
    if (sights.length >= PLACES) break;
    const fits = (i: number) => PLACE_GROUND[id].includes(s.tiles[i].t);
    let at = pick((i) => fits(i) && region(i) === parts[sights.length] && !sights.some((o) => region(o.at) === region(i)));
    if (at < 0) at = pick(fits);
    if (at < 0) continue;
    s.tiles[at].place = id;
    sights.push({ at, id, by: -1, known: false });
  }

  // giants lie far from every start, between the peoples
  for (let k = 0; k < DENS; k++) {
    const at = pick((i) => far(i) >= DEN_FROM_START);
    if (at >= 0) finds.push({ at, kind: 'den', by: -1, hp: 10 });
  }

  // the rest are shared out: as many in every people's part of the world, no part with two of a kind
  const kinds: FindKind[][] = s.starts.map(() => {
    const l: FindKind[] = ['library', 'store', 'tower', 'camp', 'beetles'];
    for (let k = l.length - 1; k > 0; k--) {
      const j = pickInt(r, k + 1);
      [l[k], l[j]] = [l[j], l[k]];
    }
    return l;
  });
  for (let k = 0; k < FINDS; k++) {
    const part = k % s.starts.length;
    // (the ruins stand clear of the trees)
    const at = pick((i) => region(i) === part && s.tiles[i].t !== 'forest' && s.tiles[i].t !== 'marsh');
    if (at >= 0) finds.push({ at, kind: kinds[part][Math.floor(k / s.starts.length)], by: -1 });
  }
}

/** The old place on this tile that nobody has opened yet, if any. */
export const findAt = (s: GameState, i: number): Find | undefined => s.finds?.find((f) => f.at === i && f.by < 0);

/** The city of a people that gets what is found at `at` (the nearest one), if it has any. */
export function nearestCity(s: GameState, owner: number, at: number): City | undefined {
  return s.cities.filter((c) => c.owner === owner).sort((a, b) => tileDist(a.at, at, s.w) - tileDist(b.at, at, s.w) || a.id - b.id)[0];
}

/** Whether this bean can open it now: anyone can, but only a fighter can wake a giant (and it must still have moves). */
export function openProblem(u: Unit, f: Find): string | null {
  if (u.at !== f.at || f.by >= 0) return 'nothing';
  if (f.kind !== 'den') return null;
  if (UNITS[u.kind].civil || isBoat(u)) return 'needFighter';
  return u.moves <= 1e-6 ? 'noMoves' : null;
}

/** Uses that need a city to bring things home to. */
const HOME: Partial<Record<FindKind, Choice>> = { library: 'b', store: 'a' };
export const needsCity = (s: GameState, owner: number, f: Find, pick: Choice): boolean => HOME[f.kind] === pick && !nearestCity(s, owner, f.at);

/** Meadows and plains round a place where nothing stands: an old seed store turns them into forest. */
export const seedSpots = (s: GameState, at: number): number[] =>
  within(at, 2, s.w, s.h).filter((i) => i !== at && ['meadow', 'plains'].includes(s.tiles[i].t) && !s.tiles[i].imp && !s.tiles[i].place && !cityAt(s, i) && !s.finds?.some((f) => f.at === i))
    .sort((a, b) => tileDist(a, at, s.w) - tileDist(b, at, s.w) || a - b).slice(0, STORE_FORESTS);

/** Old places nobody has opened that this people has not seen, nearest to `at` first (an old map shows two). */
export const unseenFinds = (s: GameState, owner: number, at: number): number[] =>
  (s.finds ?? []).filter((f) => f.by < 0 && !s.players[owner].seen[f.at]).map((f) => f.at)
    .sort((a, b) => tileDist(a, at, s.w) - tileDist(b, at, s.w) || a - b).slice(0, 2);

const giveWork = (s: GameState, owner: number, at: number, n: number): void => {
  const c = nearestCity(s, owner, at);
  if (c) c.work += n;
};

/** Opens an old place (not a giant's den) and uses what is in it. Returns the tiles that changed. */
export function openFind(s: GameState, u: Unit, f: Find, pick: Choice, ev: TurnEvent[] = []): number[] {
  if (f.kind === 'den' || openProblem(u, f) || needsCity(s, u.owner, f, pick)) return [];
  const me = s.players[u.owner];
  f.by = u.owner;
  const tiles: number[] = [];
  switch (`${f.kind}.${pick}`) {
    case 'library.a': me.ideas += FIND_IDEAS; break;
    case 'library.b': giveWork(s, u.owner, f.at, FIND_WORK); break;
    case 'store.a': {
      const c = nearestCity(s, u.owner, f.at);
      if (c) c.size++;
      break;
    }
    case 'store.b':
      for (const i of seedSpots(s, f.at)) {
        s.tiles[i].t = 'forest';
        delete s.tiles[i].was;
        tiles.push(i);
      }
      addHealth(s, KIND_HEAL);
      break;
    case 'tower.a': reveal(s, u.owner, f.at, TOWER_SIGHT); break;
    case 'tower.b': for (const i of unseenFinds(s, u.owner, f.at)) reveal(s, u.owner, i, 1); break;
    case 'camp.a': addUnit(s, u.owner, 'seeder', f.at); break;
    case 'camp.b': me.ideas += CAMP_IDEAS; break;
    case 'beetles.a': addUnit(s, u.owner, 'rider', f.at); break;
    case 'beetles.b': addHealth(s, KIND_HEAL); me.ideas += Math.round(FIND_IDEAS / 2); break;
  }
  noteSights(s, u.owner, ev);
  return tiles;
}

/** The chance a fighter pushes the giant over as it is now (rounds, as in any fight). */
export function giantChance(u: Unit, f: Find): number {
  const p = attackOf(u) / (attackOf(u) + GIANT);
  const need = Math.ceil((f.hp ?? 10) / 3), lives = Math.ceil(u.hp / 3);
  let w = 0, c = 1;
  for (let k = 0; k < lives; k++) {
    w += c * p ** need * (1 - p) ** k;
    c = (c * (need + k)) / (k + 1);
  }
  return w;
}

/**
 * A fighter wakes the giant. Win: the giant shuffles off to sleep somewhere quieter, and its hoard is yours. Lose: the
 * bean runs all the way home (nobody is hurt), and the giant lies down again, more tired than before: it gets one
 * health back each turn, so a friend who comes soon has it easier.
 */
export function wakeGiant(s: GameState, u: Unit, f: Find): boolean | null {
  if (f.kind !== 'den' || openProblem(u, f)) return null;
  const p = attackOf(u) / (attackOf(u) + GIANT);
  let hp = f.hp ?? 10;
  while (hp > 0 && u.hp > 0) {
    if (roll(s) < p) hp -= 3;
    else u.hp -= 3;
  }
  u.hp = Math.max(1, u.hp);
  u.moves = 0;
  u.goal = -1;
  u.fortified = false;
  f.hp = Math.max(1, hp);
  if (hp > 0) {
    sendHome(s, u);
    return false;
  }
  f.by = u.owner;
  noteWin(s, u);
  s.players[u.owner].ideas += HOARD.ideas;
  giveWork(s, u.owner, f.at, HOARD.work);
  return true;
}

/** Giants sleep themselves well again. */
export function restGiants(s: GameState): void {
  for (const f of s.finds ?? []) if (f.kind === 'den' && f.by < 0) f.hp = Math.min(10, (f.hp ?? 10) + 1);
}

/** What a rival does with an old place: Lady Lima shares and plants, Old Fava takes what can be carried. */
export function rivalPick(s: GameState, u: Unit, f: Find): Choice {
  const lima = u.owner === 1;
  switch (f.kind) {
    case 'library': return lima ? 'a' : 'b';
    case 'store': return lima && seedSpots(s, f.at).length >= 3 ? 'b' : 'a';
    case 'tower': return 'a';
    case 'camp': return 'a';
    default: return lima ? 'b' : 'a';
  }
}

/** Great places a people sees for the first time. The first people in the world to see one gets ideas from it. */
export function noteSights(s: GameState, owner: number, ev: TurnEvent[] = []): void {
  const me = s.players[owner];
  for (const g of s.sights ?? []) {
    if (!me.seen[g.at] || (g.by >= 0 && (!me.human || g.known))) continue;
    const first = g.by < 0;
    if (first) {
      g.by = owner;
      me.ideas += SIGHT_IDEAS;
    }
    if (me.human) {
      g.known = true;
      ev.push({ kind: 'sight', city: -1, owner, at: g.at, other: first ? owner : g.by });
    }
  }
}

/** The way to an old place this people knows of and nobody has opened, near enough for a small detour, or null (a
 * Scout that explores goes there first). */
export function findWay(s: GameState, u: Unit, risky: Uint8Array | null = null): number[] | null {
  const seen = s.players[u.owner].seen;
  let best: number[] | null = null;
  for (const f of s.finds ?? []) {
    if (f.by >= 0 || f.kind === 'den' || f.left || !seen[f.at] || f.at === u.at || tileDist(f.at, u.at, s.w) > 6) continue;
    const way = findPath(s, u, f.at);
    if (!way || way.length > 9 || (best && way.length >= best.length)) continue;
    if (way.some((i) => risky?.[i] || isWater(s, i))) continue;
    best = way;
  }
  return best;
}
