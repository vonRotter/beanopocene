// The rules of a turn: moving, seeing, founding cities, growing, and building. No graphics here.

import { generate } from './mapgen';
import { neighbors, tileDist, within } from './hex';
import type { City, GameState, Player } from './state';
import { TERRAIN, tileYield, type Yield } from './terrain';
import { UNITS, type Unit, type UnitKind } from './units';

export const CITY_NAMES = [
  'Beanford', 'Podwick', 'Sprout Hollow', 'Lentil Rock', 'Greenpod', 'Chickpea Cross', 'Mungmoor', 'Pintopool',
  'Soyby', 'Edamame End', 'Kidney Cove', 'Runner Ridge', 'Butterbean Bay', 'Hullsbury', 'Vineyard Pod', 'Little Shoot',
];
export const RIVAL_CITY_NAMES: Record<string, string[]> = {
  lima: ['Lima Hall', 'Limewater', 'Lady\'s Rest', 'Paleford', 'Greenwick', 'Butterholm', 'Smoothstone', 'Mildmere'],
  fava: ['Fava Fort', 'Broadhill', 'Old Pod', 'Fava Falls', 'Thornbean', 'Bigpod', 'Stoutwick', 'Proudmoor'],
};

export interface Rival {
  key: 'lima' | 'fava';
  people: string;
  leader: string;
  color: number;
}
export const RIVALS: Rival[] = [
  { key: 'lima', people: 'The Lima League', leader: 'Lady Lima', color: 0xb5e48c },
  { key: 'fava', people: 'The Fava Folk', leader: 'Old Fava', color: 0xc8553d },
];

/** A city at least this many steps from any other. */
export const CITY_GAP = 3;
/** Food each person in a city eats per turn. */
export const EAT = 2;

export function newGame(seed: number, me: { leader: string; color: number }): GameState {
  const world = generate(seed);
  const s: GameState = {
    v: 1, seed, w: world.w, h: world.h, turn: 1, tiles: world.tiles, players: [], units: [], cities: [], nextId: 1, starts: world.starts,
  };
  const n = world.w * world.h;
  const player = (id: number, people: string, leader: string, color: number, human: boolean): Player =>
    ({ id, people, leader, color, human, seen: new Array(n).fill(0), nextName: 0, alive: true });
  s.players.push(player(0, 'The Bean Folk', me.leader || 'You', me.color, true));
  RIVALS.forEach((rv, k) => s.players.push(player(k + 1, rv.people, rv.leader, rv.color, false)));

  // you start with a seeder, a scout and a stick-bean; the rivals (no thinking yet in the early build) start
  // with their first city
  const home = world.starts[0];
  addUnit(s, 0, 'seeder', home);
  const near = neighbors(home, s.w, s.h).filter((j) => canStand(s, j));
  addUnit(s, 0, 'scout', near[0] ?? home);
  addUnit(s, 0, 'stick', home);
  for (let k = 1; k < s.players.length; k++) foundCityAt(s, k, world.starts[k]);
  for (const u of s.units) reveal(s, u.owner, u.at, UNITS[u.kind].sight + 1);
  return s;
}

export function addUnit(s: GameState, owner: number, kind: UnitKind, at: number): Unit {
  const u: Unit = { id: s.nextId++, owner, kind, at, moves: UNITS[kind].moves, hp: 10, fortified: false, skip: false, goal: -1 };
  s.units.push(u);
  return u;
}

export const cityAt = (s: GameState, i: number): City | undefined => s.cities.find((c) => c.at === i);
export const unitsAt = (s: GameState, i: number): Unit[] => s.units.filter((u) => u.at === i);

/** Can a land unit stand on this tile at all? */
export function canStand(s: GameState, i: number): boolean {
  const d = TERRAIN[s.tiles[i].t];
  return d.land && d.move > 0;
}

/** Can this unit step into tile i (ignoring moves left)? */
export function canEnter(s: GameState, u: Unit, i: number): boolean {
  if (!canStand(s, i)) return false;
  // not into another people's units or cities (no fighting in the early build)
  if (s.units.some((o) => o.at === i && o.owner !== u.owner)) return false;
  const c = cityAt(s, i);
  return !c || c.owner === u.owner;
}

export function moveCost(s: GameState, i: number): number {
  return TERRAIN[s.tiles[i].t].move;
}

/**
 * The cheapest path for a unit to tile `to` (tile indices after the start), or null. Steps that cost more than the
 * moves left still go: a unit with moves left can always take one more step (it then has none).
 */
export function findPath(s: GameState, u: Unit, to: number): number[] | null {
  if (to === u.at || !canEnter(s, u, to)) return null;
  const n = s.w * s.h;
  const cost = new Float64Array(n).fill(Infinity);
  const from = new Int32Array(n).fill(-1);
  const open: number[] = [u.at];
  cost[u.at] = 0;
  while (open.length) {
    // small maps: a linear search for the cheapest open tile is fast enough
    let bi = 0;
    for (let k = 1; k < open.length; k++) {
      if (cost[open[k]] + tileDist(open[k], to, s.w) < cost[open[bi]] + tileDist(open[bi], to, s.w)) bi = k;
    }
    const cur = open.splice(bi, 1)[0];
    if (cur === to) break;
    for (const j of neighbors(cur, s.w, s.h)) {
      if (!canEnter(s, u, j)) continue;
      const c = cost[cur] + moveCost(s, j);
      if (c < cost[j]) {
        cost[j] = c;
        from[j] = cur;
        if (!open.includes(j)) open.push(j);
      }
    }
  }
  if (from[to] < 0) return null;
  const path = [to];
  while (from[path[0]] !== u.at) path.unshift(from[path[0]]);
  return path;
}

/** Turns a path takes from now (1 = it ends this turn), following the "one more step" rule. */
export function pathTurns(s: GameState, u: Unit, path: number[]): number[] {
  const full = UNITS[u.kind].moves;
  let left = u.moves, turn = 1;
  return path.map((i) => {
    if (left <= 0) { turn++; left = full; }
    left -= moveCost(s, i);
    return turn;
  });
}

/** Tiles the unit can still reach this turn. */
export function reachable(s: GameState, u: Unit): number[] {
  const best = new Map<number, number>([[u.at, u.moves]]);
  const queue = [u.at];
  while (queue.length) {
    const cur = queue.shift()!;
    const left = best.get(cur)!;
    if (left <= 0) continue;
    for (const j of neighbors(cur, s.w, s.h)) {
      if (!canEnter(s, u, j)) continue;
      const after = left - moveCost(s, j);
      const lv = Math.max(0, after);
      if (!best.has(j) || best.get(j)! < lv) {
        best.set(j, lv);
        queue.push(j);
      }
    }
  }
  best.delete(u.at);
  return [...best.keys()];
}

/** One step to a neighbouring tile. Returns false when it cannot go. */
export function step(s: GameState, u: Unit, to: number): boolean {
  if (u.moves <= 0 || !neighbors(u.at, s.w, s.h).includes(to) || !canEnter(s, u, to)) return false;
  u.at = to;
  u.moves = Math.max(0, u.moves - moveCost(s, to));
  u.fortified = false;
  reveal(s, u.owner, to, sight(s, u));
  return true;
}

/** How far a unit sees: one more from hills. */
export function sight(s: GameState, u: Unit): number {
  return UNITS[u.kind].sight + (s.tiles[u.at].t === 'hills' ? 1 : 0);
}

/** Marks tiles as seen. Returns the tiles seen for the first time. */
export function reveal(s: GameState, player: number, at: number, radius: number): number[] {
  const seen = s.players[player].seen;
  const fresh: number[] = [];
  for (const j of within(at, radius, s.w, s.h)) {
    if (!seen[j]) {
      seen[j] = 1;
      fresh.push(j);
    }
  }
  return fresh;
}

/** Why a seeder cannot found a city here, or null when it can. */
export function foundProblem(s: GameState, u: Unit): string | null {
  if (u.kind !== 'seeder') return 'notSeeder';
  if (!canStand(s, u.at)) return 'badGround';
  if (s.cities.some((c) => tileDist(c.at, u.at, s.w) < CITY_GAP)) return 'tooClose';
  return null;
}

export function foundCity(s: GameState, u: Unit): City | null {
  if (foundProblem(s, u)) return null;
  s.units = s.units.filter((o) => o !== u);
  return foundCityAt(s, u.owner, u.at);
}

function foundCityAt(s: GameState, owner: number, at: number): City {
  const p = s.players[owner];
  const names = owner === 0 ? CITY_NAMES : RIVAL_CITY_NAMES[RIVALS[owner - 1].key];
  const name = names[p.nextName % names.length] + (p.nextName >= names.length ? ' ' + (Math.floor(p.nextName / names.length) + 1) : '');
  p.nextName++;
  const city: City = {
    id: s.nextId++, owner, name, at, size: 1, food: 0, work: 0,
    build: owner === 0 ? 'stick' : null, founded: s.turn, capital: !s.cities.some((c) => c.owner === owner),
  };
  s.cities.push(city);
  reveal(s, owner, at, 2);
  return city;
}

/** Tiles a city can work: one ring around it, two from size 4. */
export const cityRadius = (size: number): number => (size >= 4 ? 2 : 1);

/** Food a city needs stored to grow from its size. */
export const growNeed = (size: number): number => 10 + 5 * size;

/** What the city's own tile gives: its ground plus 1 food and 1 work, and at least 2 food and 1 work. */
function centerYield(s: GameState, c: City): Yield {
  const y = tileYield(s.tiles[c.at]);
  return { food: Math.max(2, y.food + 1), work: Math.max(1, y.work + 1), ideas: y.ideas };
}

/**
 * The tiles a city works (its people pick the best free ones: food first while small) and what they give in all.
 * A tile is free when no other city works it.
 */
export function cityWork(s: GameState, c: City): { tiles: number[]; total: Yield } {
  const taken = new Set<number>();
  for (const o of s.cities) {
    if (o === c) continue;
    taken.add(o.at);
    // cities settled earlier pick first
    if (o.founded < c.founded || (o.founded === c.founded && o.id < c.id)) for (const t of pickTiles(s, o, taken)) taken.add(t);
  }
  const tiles = pickTiles(s, c, taken);
  const total = centerYield(s, c);
  for (const t of tiles) {
    const y = tileYield(s.tiles[t]);
    total.food += y.food;
    total.work += y.work;
    total.ideas += y.ideas;
  }
  return { tiles, total };
}

function pickTiles(s: GameState, c: City, taken: Set<number>): number[] {
  const cands = within(c.at, cityRadius(c.size), s.w, s.h).filter((t) => t !== c.at && !taken.has(t) && !cityAt(s, t));
  const score = (t: number) => {
    const y = tileYield(s.tiles[t]);
    return y.food * 3 + y.work * 2 + y.ideas * 2;
  };
  return cands.sort((a, b) => score(b) - score(a) || a - b).slice(0, c.size);
}

/** Food left over each turn (negative: the city goes hungry). */
export function surplus(s: GameState, c: City): number {
  return cityWork(s, c).total.food - c.size * EAT;
}

/** Turns until the city grows (Infinity when it is not growing). */
export function turnsToGrow(s: GameState, c: City): number {
  const f = surplus(s, c);
  return f > 0 ? Math.max(1, Math.ceil((growNeed(c.size) - c.food) / f)) : Infinity;
}

/** Turns until the current build is done. */
export function turnsToBuild(s: GameState, c: City, kind: UnitKind | null = c.build): number {
  if (!kind) return Infinity;
  const w = cityWork(s, c).total.work;
  return w > 0 ? Math.max(1, Math.ceil((UNITS[kind].cost - c.work) / w)) : Infinity;
}

export interface TurnEvent {
  kind: 'grew' | 'starved' | 'built' | 'needSize';
  city: number;
  unit?: UnitKind;
}

/** Ends the turn for everyone: cities grow and build, units get their moves back. */
export function endTurn(s: GameState): TurnEvent[] {
  const ev: TurnEvent[] = [];
  for (const c of [...s.cities]) {
    const { total } = cityWork(s, c);
    c.food += total.food - c.size * EAT;
    if (c.food >= growNeed(c.size)) {
      c.food -= growNeed(c.size);
      c.size++;
      ev.push({ kind: 'grew', city: c.id });
    } else if (c.food < 0) {
      if (c.size > 1) {
        c.size--;
        ev.push({ kind: 'starved', city: c.id });
      }
      c.food = 0;
    }
    if (c.build) {
      const def = UNITS[c.build];
      c.work += total.work;
      if (c.work >= def.cost) {
        if (c.size < def.minSize) {
          c.work = def.cost; // waits, full, until the city is big enough
          if (c.owner === 0) ev.push({ kind: 'needSize', city: c.id, unit: c.build });
        } else {
          c.work -= def.cost;
          if (def.minSize > 1) c.size--;
          addUnit(s, c.owner, c.build, c.at);
          ev.push({ kind: 'built', city: c.id, unit: c.build });
        }
      }
    }
  }
  for (const u of s.units) {
    u.moves = UNITS[u.kind].moves;
    u.skip = false;
    if (u.hp < 10) u.hp = Math.min(10, u.hp + (u.fortified ? 2 : 1));
  }
  for (const p of s.players) p.alive = s.cities.some((c) => c.owner === p.id) || s.units.some((u) => u.owner === p.id && u.kind === 'seeder');
  s.turn++;
  return ev;
}

/** The player's units that still want orders this turn (not fortified, not told to wait, moves left). */
export function waiting(s: GameState, player = 0): Unit[] {
  return s.units.filter((u) => u.owner === player && u.moves > 0 && !u.fortified && !u.skip);
}

/** Walks a unit toward its goal as far as its moves go. Returns the tiles stepped on. */
export function walkToGoal(s: GameState, u: Unit): number[] {
  const out: number[] = [];
  while (u.goal >= 0 && u.moves > 0) {
    if (u.at === u.goal) { u.goal = -1; break; }
    const path = findPath(s, u, u.goal);
    if (!path) { u.goal = -1; break; }
    if (!step(s, u, path[0])) break;
    out.push(u.at);
  }
  if (u.at === u.goal) u.goal = -1;
  return out;
}

/** Which peoples you have met (seen one of their cities or units). */
export function met(s: GameState, player = 0): number[] {
  const seen = s.players[player].seen;
  const out = new Set<number>();
  for (const c of s.cities) if (c.owner !== player && seen[c.at]) out.add(c.owner);
  for (const u of s.units) if (u.owner !== player && seen[u.at]) out.add(u.owner);
  return [...out].sort();
}
