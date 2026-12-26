// The sea of the Scattered Isles (docs/design.md, "The sea of the Isles"). Two things to do with a boat besides carrying
// beans. Sea places: a wreck, a silver shoal, beans adrift on a raft; the first boat to come chooses between two uses.
// Sea routes: a boat that comes to a harbour on another island can stay and sail between the two for good, and both
// harbours live better by it, for as long as the peoples keep the peace. The rivals do both, too (ai.ts).

import { atWar, addMood, remember } from './diplomacy';
import { addUnit, byWater, cityAt, isWater, passengers, type TurnEvent } from './game';
import { neighbors, tileDist, within } from './hex';
import { landMasses } from './mapgen';
import { addHealth } from './planet';
import { pickInt, rng } from './rng';
import type { City, GameState } from './state';
import { TERRAIN, type Yield } from './terrain';
import { isBoat, UNITS, type Unit } from './units';
import { worldOf } from './worlds';

/** The worlds whose sea has places and routes. */
export const seaWorld = (s: GameState): boolean => worldOf(s) === 'islands';

// ---------------------------------------------------------------- sea places

export type SeaKind = 'wreck' | 'shoal' | 'raft';
export type SeaUse = 'a' | 'b';

export interface SeaPlace {
  at: number;
  kind: SeaKind;
  /** The people whose boat used it, or -1. */
  by: number;
  /** What it was used for (a wreck left to the fish is a reef for ever). */
  use?: SeaUse;
  /** You looked and left it for later (it does not ask again by itself). */
  left?: boolean;
}

/** Sea places near each people's start. */
export const SEA_EACH = 2;
export const WRECK_WORK = 30;
export const RAFT_IDEAS = 30;
/** Big nets: how much the nearest city grows, and what the planet loses. */
export const NETS_GROW = 2;
export const NETS_HARM = 2;
/** Sparing the young fish: new fishing grounds round the shoal. */
export const SHOAL_FISH = 3;
export const REEF_HEAL = 2;

/** Every tile of the open sea (lakes are not part of it). */
export function openSea(s: GameState): Uint8Array {
  const out = new Uint8Array(s.tiles.length);
  let best: number[] = [];
  const done = new Uint8Array(s.tiles.length);
  for (let i = 0; i < s.tiles.length; i++) {
    if (done[i] || !isWater(s, i)) continue;
    const all = [i];
    done[i] = 1;
    for (let k = 0; k < all.length; k++) for (const j of neighbors(all[k], s.w, s.h)) if (!done[j] && isWater(s, j)) { done[j] = 1; all.push(j); }
    if (all.length > best.length) best = all;
  }
  for (const i of best) out[i] = 1;
  return out;
}

/** The people whose first city is nearest: whose part of the sea this is. */
export const waterOf = (s: GameState, i: number): number =>
  s.starts.map((o, k) => ({ k, d: tileDist(o, i, s.w) })).sort((a, b) => a.d - b.d || a.k - b.k)[0].k;

/** Puts the sea places on a new map: as many in every people's part of the sea, no part with two of a kind. They have
 * dice of their own, so the land and the old places of a seed stay as they are. */
export function placeSea(s: GameState): void {
  if (!seaWorld(s)) return;
  const r = rng((s.seed ^ 0x51a7e55) >>> 0), sea = openSea(s);
  const out: SeaPlace[] = (s.sea = []);
  const n = s.starts.length;
  const kinds: SeaKind[] = ['wreck', 'shoal', 'raft'];
  const turn = pickInt(r, 3);
  for (let k = 0; k < SEA_EACH * n; k++) {
    const part = k % n, kind = kinds[(turn + part + Math.floor(k / n)) % 3];
    // two or three steps off the shore, where a boat has to go and look; free of the map's own edge
    const spots = (gap: number) => s.tiles.map((_, i) => i).filter((i) => {
      if (!sea[i] || s.tiles[i].bonus || waterOf(s, i) !== part || out.some((o) => tileDist(o.at, i, s.w) < gap)) return false;
      if (neighbors(i, s.w, s.h).length < 6 || tileDist(s.starts[part], i, s.w) < 5) return false;
      const shore = within(i, 3, s.w, s.h).filter((j) => TERRAIN[s.tiles[j].t].land).map((j) => tileDist(i, j, s.w));
      return shore.length > 0 && Math.min(...shore) >= 2;
    });
    const c = [5, 4, 3].map(spots).find((l) => l.length);
    if (c) out.push({ at: c[pickInt(r, c.length)], kind, by: -1 });
  }
}

/** The sea place on this tile that nobody has used yet, if any. */
export const seaAt = (s: GameState, i: number): SeaPlace | undefined => s.sea?.find((p) => p.at === i && p.by < 0);

/** What stands on this tile of the sea for all to see: a place nobody has used, or the reef a wreck turned into. */
export const seaMark = (s: GameState, i: number): SeaPlace | undefined =>
  s.sea?.find((p) => p.at === i && (p.by < 0 || (p.kind === 'wreck' && p.use === 'b')));

/** The city of a people that gets what is brought home from `at`. */
export const seaHome = (s: GameState, owner: number, at: number): City | undefined =>
  s.cities.filter((c) => c.owner === owner).sort((a, b) => tileDist(a.at, at, s.w) - tileDist(b.at, at, s.w) || a.id - b.id)[0];

/** Where the shoal spreads when its young are spared: the nearest free water round it. */
export const shoalSpots = (s: GameState, at: number): number[] =>
  within(at, 2, s.w, s.h).filter((i) => i !== at && isWater(s, i) && !s.tiles[i].bonus && !s.sea?.some((p) => p.at === i))
    // toward land first: that is where cities can fish
    .map((i) => ({ i, d: Math.min(9, ...within(i, 3, s.w, s.h).filter((j) => TERRAIN[s.tiles[j].t].land).map((j) => tileDist(i, j, s.w))) }))
    .sort((a, b) => a.d - b.d || a.i - b.i).map((o) => o.i).slice(0, SHOAL_FISH);

/** Room for one more bean in this boat. */
export const hasRoom = (s: GameState, b: Unit): boolean => passengers(s, b).length < (UNITS[b.kind].carries ?? 0);

/** Why this use is not possible now, or null. */
export function seaProblem(s: GameState, b: Unit, p: SeaPlace, use: SeaUse): string | null {
  if (!isBoat(b) || b.at !== p.at || p.by >= 0) return 'nothing';
  if (use === 'a' && p.kind !== 'raft' && !seaHome(s, b.owner, p.at)) return 'needsCity';
  if (use === 'a' && p.kind === 'raft' && !hasRoom(s, b)) return 'full';
  return null;
}

/** A boat uses a sea place. Returns the tiles that changed. */
export function useSea(s: GameState, b: Unit, p: SeaPlace, use: SeaUse): number[] {
  if (seaProblem(s, b, p, use)) return [];
  p.by = b.owner;
  p.use = use;
  const home = seaHome(s, b.owner, p.at);
  switch (`${p.kind}.${use}`) {
    case 'wreck.a': home!.work += WRECK_WORK; return [];
    case 'wreck.b':
      s.tiles[p.at].bonus = 'fish';
      addHealth(s, REEF_HEAL);
      return [p.at];
    case 'shoal.a':
      home!.size += NETS_GROW;
      addHealth(s, -NETS_HARM);
      return [];
    case 'shoal.b': {
      const spots = shoalSpots(s, p.at);
      for (const i of spots) s.tiles[i].bonus = 'fish';
      return spots;
    }
    case 'raft.a': {
      const u = addUnit(s, b.owner, 'seeder', b.at);
      u.aboard = b.id;
      u.moves = 0;
      return [];
    }
    default: s.players[b.owner].ideas += RAFT_IDEAS; return [];
  }
}

/** What a rival does: Lady Lima leaves the wreck to the fish, spares the young ones, and listens; Old Fava takes. */
export function rivalUse(s: GameState, b: Unit, p: SeaPlace): SeaUse {
  const lima = b.owner === 1;
  const use: SeaUse = lima ? 'b' : 'a';
  return seaProblem(s, b, p, use) ? 'b' : use;
}

// ---------------------------------------------------------------- sea routes

export type Cargo = 'food' | 'work' | 'ideas';
export const CARGOES: Cargo[] = ['food', 'work', 'ideas'];

export interface Route {
  id: number;
  /** The harbour whose people opened it (it gets the most), and the one it goes to. */
  a: number;
  b: number;
  /** The peoples of the two harbours when it was opened: it ends when one of them changes hands. */
  owner: number;
  other: number;
  /** What the boat carries (the opener chooses, and may change it). */
  cargo: Cargo;
  /** The water tiles it sails, from a to b. */
  way: number[];
}

/** What a route brings the harbour that opened it, and the harbour it goes to, each turn. */
export const ROUTE_NEAR = 4;
export const ROUTE_FAR = 2;

const cityOf = (s: GameState, id: number): City | undefined => s.cities.find((c) => c.id === id);

/** The shortest way over water between two harbours (the water tiles only), or null. */
export function seaWay(s: GameState, a: number, b: number): number[] | null {
  const from = new Int32Array(s.tiles.length).fill(-1);
  const queue = [a];
  from[a] = a;
  for (let k = 0; k < queue.length; k++) {
    const cur = queue[k];
    for (const j of neighbors(cur, s.w, s.h)) {
      if (j === b && cur !== a) {
        const way = [cur];
        while (from[way[0]] !== a) way.unshift(from[way[0]]);
        return way;
      }
      if (from[j] >= 0 || !isWater(s, j)) continue;
      from[j] = cur;
      queue.push(j);
    }
  }
  return null;
}

/** The route between two peoples (or a people's own, from island to island), if there is one. */
export const routeWith = (s: GameState, p: number, q: number): Route | undefined =>
  s.routes?.find((r) => (r.owner === p && r.other === q) || (r.owner === q && r.other === p));

/** Your harbour a route to city `b` would start from: the one with the shortest way to it that starts none yet. */
export function routeHome(s: GameState, owner: number, b: City): { city: City; way: number[] } | null {
  const mass = b.owner === owner ? landMasses(s.tiles, s.w, s.h) : null;
  let best: { city: City; way: number[] } | null = null;
  for (const c of s.cities) {
    if (c.owner !== owner || c === b || !byWater(s, c.at) || s.routes?.some((r) => r.a === c.id)) continue;
    // (between your own cities only from one island to another: on land you have roads)
    if (mass && mass[c.at] === mass[b.at]) continue;
    const way = seaWay(s, c.at, b.at);
    if (way && (!best || way.length < best.way.length)) best = { city: c, way };
  }
  return best;
}

/** Why this people cannot open a route to that harbour, or null. */
export function routeProblem(s: GameState, owner: number, b: City): string | null {
  if (!seaWorld(s) || !byWater(s, b.at)) return 'noHarbour';
  if (b.owner !== owner && atWar(s, owner, b.owner)) return 'war';
  if (routeWith(s, owner, b.owner)) return 'routeAlready';
  return routeHome(s, owner, b) ? null : 'routeNoHome';
}

/** The harbour this boat stands at (in it, or on the water next to it) that it could open a route to, or null. */
export function harbourFor(s: GameState, u: Unit): City | null {
  if (!isBoat(u) || !seaWorld(s)) return null;
  const near = [u.at, ...neighbors(u.at, s.w, s.h)].map((i) => cityAt(s, i)).filter((c): c is City => !!c);
  return near.sort((a, b) => Number(a.owner === u.owner) - Number(b.owner === u.owner)).find((c) => !routeProblem(s, u.owner, c)) ?? null;
}

/** The boat stays and sails between the two harbours from now on (it is no longer yours to send about). */
export function openRoute(s: GameState, u: Unit, b: City, cargo: Cargo): Route | null {
  if (!isBoat(u) || passengers(s, u).length || routeProblem(s, u.owner, b) || tileDist(u.at, b.at, s.w) > 1) return null;
  const home = routeHome(s, u.owner, b)!;
  const r: Route = { id: s.nextId++, a: home.city.id, b: b.id, owner: u.owner, other: b.owner, cargo, way: home.way };
  (s.routes ??= []).push(r);
  s.units = s.units.filter((o) => o !== u);
  // a people you trade with likes you a little more
  const rival = u.owner === 0 ? b.owner : b.owner === 0 ? u.owner : 0;
  if (rival > 0) {
    addMood(s, rival, 1);
    remember(s, rival, 'route');
  }
  return r;
}

/** A route goes on while both harbours are in the same hands and their peoples keep the peace. */
export const routeLives = (s: GameState, r: Route): boolean =>
  cityOf(s, r.a)?.owner === r.owner && cityOf(s, r.b)?.owner === r.other && (r.owner === r.other || !atWar(s, r.owner, r.other));

/** The people whose fighting boat stands in the way of a route (it brings nothing meanwhile), or -1. */
export function routeStopped(s: GameState, r: Route): number {
  const u = s.units.find((o) => !UNITS[o.kind].civil && isBoat(o) && r.way.includes(o.at) && (atWar(s, o.owner, r.owner) || atWar(s, o.owner, r.other)));
  return u ? u.owner : -1;
}

/** What the sea routes bring a city each turn. */
export function routeYield(s: GameState, c: City): Yield {
  const y: Yield = { food: 0, work: 0, ideas: 0 };
  for (const r of s.routes ?? []) {
    if ((r.a !== c.id && r.b !== c.id) || !routeLives(s, r) || routeStopped(s, r) >= 0) continue;
    y[r.cargo] += r.a === c.id ? ROUTE_NEAR : ROUTE_FAR;
  }
  return y;
}

/** Routes that end (a war, or a harbour in other hands) are taken off the map, and everyone hears. */
export function endRoutes(s: GameState, ev: TurnEvent[] = []): void {
  if (!s.routes?.length) return;
  for (const r of s.routes.filter((x) => !routeLives(s, x))) ev.push({ kind: 'routeLost', city: -1, owner: r.owner, other: r.other });
  s.routes = s.routes.filter((r) => routeLives(s, r));
}
