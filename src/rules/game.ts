// The rules of a turn: moving, seeing, founding cities, growing, building, research, Gardener work, and taking
// cities. No graphics here. The rivals' thinking is in ai.ts; fights in combat.ts; peace and war in diplomacy.ts.

import { generate } from './mapgen';
import { neighbors, tileDist, within } from './hex';
import { landOwners } from './borders';
import { BUILDINGS, BUILDING_KINDS, type BuildingKind } from './buildings';
import { isFighter, sendHome, type Fight } from './combat';
import { askFields, atWar, breakPacts, deals, newStance } from './diplomacy';
import { addHealth, CLEAR_HARM, PLANT_HEAL, planetTurn, stageOf } from './planet';
import { changedLand, droneSpots, DRONE_FORESTS, isProject, PROJECT_KINDS, PROJECTS, RIVER_ONCE, type ProjectKind } from './projects';
import { CARE_HEALTH, holds, isWonder, POD_WORK, STORY_IDEAS, winner, WONDERS, wondersOpen, type Victory, type WonderKind } from './wonders';
import type { AskId, BuildId, City, GameState, Level, Player, ThreatWhy } from './state';
import { available, buildingUnlocked, jobUnlocked, projectUnlocked, TECHS, unitUnlocked, type Job, type TechId } from './techs';
import { canFarm, canMine, PLACE, PLACE_HEALTH, TERRAIN, tileYield, type Yield } from './terrain';
import { findAt, noteSights, openFind, placeFinds, restGiants, rivalPick, type FindKind } from './finds';
import { endRoutes, placeSea, rivalUse, routeYield, seaAt, useSea, type SeaKind } from './sea';
import { MOON, OWN_WORK, stalkOf, stalksGrow, takeStalk } from './stalk';
import { has, HEAL } from './vets';
import { folkOf, thaw, unitCost, WAY_GROW, WORN_HEALTH, type FolkId, type WorldId } from './worlds';
import { isBoat, UNIT_ORDER, UNITS, type Unit, type UnitKind } from './units';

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

/** How fast the rivals make work and ideas, by level (you always make the full amount). */
export const RIVAL_PACE: Record<Level, number> = { easy: 0.75, normal: 1, hard: 1.25 };
/** Hard rivals' head start: ideas toward their first research and work in their first city. */
export const HARD_START = { ideas: 30, work: 15 };

/** A people's pace: the share of its work and ideas it really gets. */
export const paceOf = (s: GameState, owner: number): number => (s.players[owner]?.human ? 1 : RIVAL_PACE[s.level] ?? 1);

/** Your people's name, and what it knows from the start. */
export const FOLK_NAMES: Record<FolkId, string> = {
  bean: 'The Bean Folk', wayfarers: 'The Wayfarers', kiln: 'The Kiln Folk', tellers: 'The Story Tellers', grove: 'The Grove Keepers',
};
export const FOLK_KNOWS: Record<FolkId, TechId[]> = { bean: [], wayfarers: ['boats'], kiln: ['fire'], tellers: ['fire'], grove: ['farming'] };

export function newGame(seed: number, me: { leader: string; color: number }, level: Level = 'normal', help = false, kind: WorldId = 'garden', folk: FolkId = 'bean'): GameState {
  const world = generate(seed, undefined, undefined, undefined, kind);
  const s: GameState = {
    v: 7, level, help: help ? 0 : -1, over: null, health: 100, stage: 0, rng: (seed ^ 0x5bd1e995) >>> 0, seed, w: world.w, h: world.h, turn: 1, tiles: world.tiles, players: [], units: [], cities: [], nextId: 1, starts: world.starts,
  };
  s.world = kind;
  s.folk = folk;
  if (kind === 'worn') {
    s.health = WORN_HEALTH;
    s.stage = stageOf(WORN_HEALTH);
  }
  const n = world.w * world.h;
  const player = (id: number, people: string, leader: string, color: number, human: boolean): Player =>
    ({ id, people, leader, color, human, seen: new Array(n).fill(0), nextName: 0, alive: true, known: ['gathering'], research: null, ideas: 0, projects: [] });
  s.players.push(player(0, FOLK_NAMES[folk], me.leader || 'You', me.color, true));
  s.players[0].known.push(...FOLK_KNOWS[folk]);
  RIVALS.forEach((rv, k) => s.players.push({ ...player(k + 1, rv.people, rv.leader, rv.color, false), dip: newStance(1) }));

  // you start with a seeder, a scout and a stick-bean; the rivals start with their first city, a stick-bean
  // guarding it, and a scout
  const home = world.starts[0];
  addUnit(s, 0, 'seeder', home);
  const near = neighbors(home, s.w, s.h).filter((j) => canStand(s, j));
  addUnit(s, 0, 'scout', near[0] ?? home);
  addUnit(s, 0, 'stick', home);
  for (let k = 1; k < s.players.length; k++) {
    foundCityAt(s, k, world.starts[k]);
    addUnit(s, k, 'stick', world.starts[k]).fortified = true;
    const out = neighbors(world.starts[k], s.w, s.h).filter((j) => canStand(s, j));
    addUnit(s, k, 'scout', out[0] ?? world.starts[k]);
    if (level === 'hard') {
      s.players[k].ideas = HARD_START.ideas;
      s.cities[s.cities.length - 1].work = HARD_START.work;
    }
  }
  placeFinds(s);
  placeSea(s);
  for (const u of s.units) reveal(s, u.owner, u.at, UNITS[u.kind].sight + 1);
  return s;
}

export function addUnit(s: GameState, owner: number, kind: UnitKind, at: number): Unit {
  const u: Unit = { id: s.nextId++, owner, kind, at, moves: 0, hp: 10, fortified: false, skip: false, goal: -1, job: null, aboard: -1 };
  if (kind === 'gardener') u.keep = true;
  u.moves = maxMoves(s, u);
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

export const isWater = (s: GameState, i: number): boolean => !TERRAIN[s.tiles[i].t].land;

/** A city with water next to it (a harbour: it builds boats, and boats come in). */
export const byWater = (s: GameState, at: number): boolean => neighbors(at, s.w, s.h).some((j) => isWater(s, j));

/** Beans riding in a boat. */
export const passengers = (s: GameState, boat: Unit): Unit[] => s.units.filter((o) => o.aboard === boat.id);

/** A boat of this people on tile i with room for one more bean, if any. */
export function boatAt(s: GameState, owner: number, i: number): Unit | undefined {
  return s.units.find((b) => b.at === i && b.owner === owner && isBoat(b) && passengers(s, b).length < (UNITS[b.kind].carries ?? 0));
}

/**
 * Can this unit step into tile i (ignoring moves left)? Not onto another people's fighters (that is a fight), and
 * not into another people's city, except a fighter at war: onto units that never fight (they run home) and into
 * an empty city (it is taken). Boats go on water and into their own harbours; beans go onto water only into one of
 * their own boats with room. Beans riding in a boat do not fight at sea.
 */
export function canEnter(s: GameState, u: Unit, i: number): boolean {
  const c = cityAt(s, i);
  if (isBoat(u)) {
    if (!isWater(s, i) && !(c && c.owner === u.owner && byWater(s, i))) return false;
  } else if (isWater(s, i)) {
    if (!boatAt(s, u.owner, i) || s.units.some((o) => o.at === i && o.owner !== u.owner)) return false;
    return true;
  } else if (!canStand(s, i)) return false;
  const others = s.units.filter((o) => o.at === i && o.owner !== u.owner);
  if (!others.length && (!c || c.owner === u.owner)) return true;
  const owner = others[0]?.owner ?? c!.owner;
  if (!isFighter(u) || !atWar(s, u.owner, owner)) return false;
  if (isBoat(u) && c) return false; // boats never take cities
  return others.every((o) => !isFighter(o) || o.aboard >= 0);
}

/** A road, or a city (cities count as roads). */
export const hasRoad = (s: GameState, i: number): boolean => s.tiles[i].road || !!cityAt(s, i);

/** Moves it costs to step from one tile to the next: a third of a move along a road, else the ground's cost. Water
 * (and a boat's step into its harbour, and a bean's step into a boat) costs one. */
export function moveCost(s: GameState, from: number, to: number, u?: Unit): number {
  if ((u && isBoat(u)) || isWater(s, to)) return 1;
  return hasRoad(s, from) && hasRoad(s, to) ? 1 / 3 : TERRAIN[s.tiles[to].t].move;
}

/** A unit's moves each turn (Rails: one more on land; Wayfarers that never fight: one more). */
export function maxMoves(s: GameState, u: Unit): number {
  return UNITS[u.kind].moves + (!isBoat(u) && s.players[u.owner]?.known.includes('rails') ? 1 : 0) +
    (!isBoat(u) && UNITS[u.kind].civil && folkOf(s, u.owner) === 'wayfarers' ? 1 : 0) + (has(u, 'quick') ? 1 : 0);
}

/** Beans walk over water only by stepping into a boat at the end of a path, never through boats. */
const through = (s: GameState, u: Unit, j: number, to: number): boolean => isBoat(u) || j === to || !isWater(s, j);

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
      if (!through(s, u, j, to) || !canEnter(s, u, j)) continue;
      const c = cost[cur] + moveCost(s, cur, j, u);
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
  const full = maxMoves(s, u);
  let left = u.moves, turn = 1, prev = u.at;
  return path.map((i) => {
    if (left <= 1e-6) { turn++; left = full; }
    left -= moveCost(s, prev, i, u);
    prev = i;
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
    if (left <= 1e-6) continue;
    // a bean that stepped into a boat stops there
    if (cur !== u.at && !isBoat(u) && isWater(s, cur)) continue;
    for (const j of neighbors(cur, s.w, s.h)) {
      if (!canEnter(s, u, j)) continue;
      const after = left - moveCost(s, cur, j, u);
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

/**
 * One step to a neighbouring tile. Returns false when it cannot go. Units that never fight run home from a fighter at
 * war, and an empty city at war is taken (events go to `ev`).
 */
export function step(s: GameState, u: Unit, to: number, ev: TurnEvent[] = []): boolean {
  if (u.moves <= 1e-6 || !neighbors(u.at, s.w, s.h).includes(to) || !canEnter(s, u, to)) return false;
  const cost = moveCost(s, u.at, to, u);
  for (const o of s.units.filter((x) => x.at === to && x.owner !== u.owner)) {
    if (!s.units.includes(o)) continue;
    const home = sendHome(s, o, cityAt(s, to)?.id ?? -1);
    ev.push({ kind: 'sentHome', city: -1, owner: o.owner, unit: o.kind, at: to, other: u.owner, gone: !home });
  }
  const c = cityAt(s, to);
  if (c && c.owner !== u.owner) takeCity(s, c, u.owner, ev);
  if (isBoat(u)) {
    // the beans in it come along; in a harbour they step off
    for (const p of passengers(s, u)) {
      p.at = to;
      p.fortified = false;
      if (!isWater(s, to)) p.aboard = -1;
    }
  } else u.aboard = isWater(s, to) ? boatAt(s, u.owner, to)!.id : -1;
  u.at = to;
  u.moves = Math.max(0, u.moves - cost);
  if (u.moves < 1e-6) u.moves = 0;
  u.fortified = false;
  u.job = null;
  reveal(s, u.owner, to, sight(s, u));
  noteSights(s, u.owner, ev);
  const f = findAt(s, to);
  if (f && !isBoat(u)) {
    if (s.players[u.owner].human) {
      // you choose what to do with it: the walk stops here (a place left for later is only walked past, unless you sent the bean to it)
      if (!f.left || u.goal === to) {
        u.goal = -1;
        ev.push({ kind: 'find', city: -1, owner: u.owner, at: to, who: u.id, find: f.kind });
      }
    } else if (f.kind !== 'den') {
      const tiles = openFind(s, u, f, rivalPick(s, u, f), ev);
      ev.push({ kind: 'findTaken', city: -1, owner: u.owner, at: to, find: f.kind, tiles });
    }
  }
  // a boat comes to a place at sea: the same
  const p = isBoat(u) ? seaAt(s, to) : undefined;
  if (p) {
    if (s.players[u.owner].human) {
      if (!p.left || u.goal === to) {
        u.goal = -1;
        ev.push({ kind: 'sea', city: -1, owner: u.owner, at: to, who: u.id, sea: p.kind });
      }
    } else ev.push({ kind: 'seaTaken', city: -1, owner: u.owner, at: to, sea: p.kind, tiles: useSea(s, u, p, rivalUse(s, u, p)) });
  }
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

/** Tiles a people sees right now: around its units (their sight) and its cities (two rings). */
export function vision(s: GameState, p: number): Uint8Array {
  const out = new Uint8Array(s.w * s.h);
  for (const u of s.units) if (u.owner === p) for (const j of within(u.at, sight(s, u), s.w, s.h)) out[j] = 1;
  for (const c of s.cities) if (c.owner === p) for (const j of within(c.at, 2, s.w, s.h)) out[j] = 1;
  return out;
}

/** Why a seeder cannot found a city here, or null when it can. */
export function foundProblem(s: GameState, u: Unit): string | null {
  if (u.kind !== 'seeder') return 'notSeeder';
  if (!canStand(s, u.at)) return 'badGround';
  if (s.tiles[u.at].place) return 'onPlace';
  if (findAt(s, u.at)) return 'onFind';
  if (s.cities.some((c) => tileDist(c.at, u.at, s.w) < CITY_GAP)) return 'tooClose';
  const land = landOwners(s)[u.at];
  if (land >= 0 && land !== u.owner) return 'theirLand';
  return null;
}

/** A city changes hands: it loses one person (not below 1), its walls, and what it was building. */
export function takeCity(s: GameState, c: City, by: number, ev: TurnEvent[] = []): void {
  const from = c.owner;
  c.owner = by;
  c.size = Math.max(1, c.size - 1);
  c.food = 0;
  c.work = 0;
  c.build = null;
  c.blds = c.blds.filter((b) => b !== 'walls');
  reveal(s, by, c.at, 2);
  takeStalk(s, c, by, ev);
  ev.push({ kind: 'captured', city: c.id, owner: by, other: from });
  updateAlive(s, ev);
}

/** Peoples with no city and no seeder are out of the game. */
export function updateAlive(s: GameState, ev: TurnEvent[] = []): void {
  for (const p of s.players) {
    const alive = s.cities.some((c) => c.owner === p.id) || s.units.some((u) => u.owner === p.id && u.kind === 'seeder');
    if (p.alive && !alive) {
      // its last units go with it
      s.units = s.units.filter((u) => u.owner !== p.id);
      if (p.dip) p.dip.war = false;
      ev.push({ kind: 'gone', city: -1, owner: p.id });
    }
    p.alive = alive;
  }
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
    build: owner === 0 ? 'stick' : null, founded: s.turn, capital: !s.cities.some((c) => c.orig === owner), blds: [], wonders: [], orig: owner, retired: false,
  };
  s.cities.push(city);
  reveal(s, owner, at, 2);
  return city;
}

/** Tiles a city can work: one ring around it, two from size 4. */
export const cityRadius = (size: number): number => (size >= 4 ? 2 : 1);

/** Food a city of this size needs stored to grow (without Medicine). */
export const growNeed = (size: number): number => 10 + 5 * size;

/** Food this city needs stored to grow (Medicine: a fifth less; Wayfarers: a quarter more). */
export function needFor(s: GameState, c: City): number {
  const n = growNeed(c.size) * (folkOf(s, c.owner) === 'wayfarers' ? WAY_GROW : 1);
  return s.players[c.owner].known.includes('medicine') ? Math.round(n * 0.8) : Math.round(n);
}

/** What a tile gives to a people's city (Reed Boats: +1 food at sea; the Clockwork Hall and the Kiln Folk: +1 work
 * on mines; the Grove Keepers: +1 food and -1 work in forests). */
export function cityTileYield(s: GameState, owner: number, i: number): Yield {
  const tile = s.tiles[i];
  const y = tileYield(tile);
  if (!TERRAIN[tile.t].land && s.players[owner].known.includes('boats')) y.food += 1;
  if (tile.imp === 'mine' && holds(s, owner, 'clockwork')) y.work += 1;
  if (tile.place) {
    const g = PLACE[tile.place], k = s.health >= PLACE_HEALTH ? 1 : 0.5;
    y.food += g.food * k;
    y.work += g.work * k;
    y.ideas += g.ideas * k;
  }
  const folk = folkOf(s, owner);
  if (folk === 'kiln' && tile.imp === 'mine') y.work += 1;
  if (folk === 'grove' && tile.t === 'forest') {
    // they gather in the forest instead of cutting it
    y.food += 1;
    y.work -= 1;
  }
  return y;
}


/**
 * What the city's own tile gives: its ground plus 1 food, 1 work and 1 idea (at least 2 food and 1 work), and one more
 * idea for every two people (people think).
 */
function centerYield(s: GameState, c: City): Yield {
  const y = cityTileYield(s, c.owner, c.at);
  return { food: Math.max(2, y.food + 1), work: Math.max(1, y.work + 1), ideas: y.ideas + 1 + Math.floor(c.size / 2) + (folkOf(s, c.owner) === 'tellers' ? 1 : 0) };
}

/**
 * The tiles a city works (its people pick the best free ones: food first) and what the city makes in all, with its
 * buildings. A tile is free when no other city works it; cities founded earlier pick first.
 */
export function cityWork(s: GameState, c: City, land = landOwners(s)): { tiles: number[]; total: Yield } {
  const taken = new Set<number>();
  for (const o of s.cities) {
    if (o === c) continue;
    taken.add(o.at);
    if (o.founded < c.founded || (o.founded === c.founded && o.id < c.id)) for (const t of pickTiles(s, o, taken, land)) taken.add(t);
  }
  const tiles = pickTiles(s, c, taken, land);
  const total = centerYield(s, c);
  total.ideas += tradeIdeas(s, c);
  for (const t of tiles) {
    const y = cityTileYield(s, c.owner, t);
    total.food += y.food;
    total.work += y.work;
    total.ideas += y.ideas;
  }
  let workPct = 0, ideasPct = 0, ideasFlat = 0;
  for (const b of c.blds) {
    const d = BUILDINGS[b];
    workPct += d.workPct ?? 0;
    ideasPct += d.ideasPct ?? 0;
    ideasFlat += d.ideasFlat ?? 0;
  }
  if (c.blds.includes('library') && s.players[c.owner].known.includes('press')) ideasFlat += 1;
  if (c.wonders.includes('pod')) workPct += POD_WORK;
  if (c.wonders.includes('storytree')) ideasFlat += STORY_IDEAS;
  // the Lantern Tower: ships come to every city of its people by the water
  if (byWater(s, c.at) && holds(s, c.owner, 'lantern')) ideasFlat += 1;
  total.work = Math.floor(total.work * (1 + workPct) + 0.5);
  total.ideas = Math.floor(total.ideas * (1 + ideasPct) + 0.5) + ideasFlat;
  if (s.routes?.length) {
    const sea = routeYield(s, c);
    total.food += sea.food;
    total.work += sea.work;
    total.ideas += sea.ideas;
  }
  if (stalkOf(s, c.owner)?.picks.includes('own')) total.work += OWN_WORK;
  return { tiles, total };
}

/** Ideas a city gets from trade deals: one per deal, for a city by the water or with a road next to it. */
export function tradeIdeas(s: GameState, c: City): number {
  const n = deals(s, c.owner);
  if (!n) return 0;
  const open = neighbors(c.at, s.w, s.h).some((j) => !TERRAIN[s.tiles[j].t].land || s.tiles[j].road);
  return open ? n : 0;
}

function pickTiles(s: GameState, c: City, taken: Set<number>, land: Int32Array): number[] {
  const cands = within(c.at, cityRadius(c.size), s.w, s.h)
    .filter((t) => t !== c.at && !taken.has(t) && !cityAt(s, t) && (land[t] < 0 || land[t] === c.owner));
  const score = (t: number) => {
    const y = cityTileYield(s, c.owner, t);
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
  return f > 0 ? Math.max(1, Math.ceil((needFor(s, c) - c.food) / f)) : Infinity;
}

/** Feeding the Great Beanstalk (stalk.ts): not a thing a city finishes, but work it gives every turn. */
export const isStalk = (id: BuildId): id is 'stalk' => id === 'stalk';
export const isUnit = (id: BuildId): id is UnitKind => id in UNITS;
export const buildCost = (id: BuildId): number =>
  isUnit(id) ? UNITS[id].cost : isWonder(id) ? WONDERS[id].cost : isProject(id) ? PROJECTS[id].cost : isStalk(id) ? MOON : BUILDINGS[id as BuildingKind].cost;

/** What it costs this people (some peoples pay more or less for some units, worlds.ts). */
export const costFor = (s: GameState, owner: number, id: BuildId): number =>
  isUnit(id) ? unitCost(folkOf(s, owner), id, UNITS[id].cost) : buildCost(id);

/** Turns until a build is done (the current one by default). */
export function turnsToBuild(s: GameState, c: City, id: BuildId | null = c.build): number {
  if (!id || isStalk(id)) return Infinity;
  const w = cityWork(s, c).total.work;
  return w > 0 ? Math.max(1, Math.ceil((costFor(s, c.owner, id) - c.work) / w)) : Infinity;
}

/** What a city can build now: units its people know, buildings it does not have yet (a retired Factory does not
 * start again), wonders nobody has, and planet projects its people has not done and no other of its cities is
 * building. */
export function buildOptions(s: GameState, c: City): BuildId[] {
  const known = s.players[c.owner].known;
  return [
    ...UNIT_ORDER.filter((k) => unitUnlocked(known, k) && (!UNITS[k].sea || byWater(s, c.at))),
    ...BUILDING_KINDS.filter((b) => buildingUnlocked(known, b) && !c.blds.includes(b) && !(b === 'factory' && (c.retired || folkOf(s, c.owner) === 'grove'))),
    ...wondersOpen(s, c.owner),
    ...projectsOpen(s, c),
    ...(known.includes('moonbean') && !(stalkOf(s, c.owner) && stalkOf(s, c.owner)!.grown >= MOON) ? ['stalk' as const] : []),
  ];
}

/** Planet projects this city can start: known, not done by its people, and not being built in another of its cities. */
export function projectsOpen(s: GameState, c: City): ProjectKind[] {
  const p = s.players[c.owner];
  return PROJECT_KINDS.filter((k) => projectUnlocked(p.known, k) && !p.projects?.includes(k) &&
    !s.cities.some((o) => o !== c && o.owner === c.owner && o.build === k));
}

// ---------------------------------------------------------------- planet projects and the Factory

/** Tiles the people's cities work now (their fields stay fields). */
function workedBy(s: GameState, owner: number): Set<number> {
  const land = landOwners(s);
  return new Set(s.cities.filter((c) => c.owner === owner).flatMap((c) => [c.at, ...cityWork(s, c, land).tiles]));
}

/** Seed Drones: the open land they would plant now from this city (at most DRONE_FORESTS tiles). */
export const droneTiles = (s: GameState, c: City): number[] => droneSpots(s, c.owner, c.at, workedBy(s, c.owner)).slice(0, DRONE_FORESTS);

/** A city finishes a project: its people has it now, and what it does at once happens (forests planted, land turned
 * back, health). Returns the tiles it changed. */
export function finishProject(s: GameState, c: City, k: ProjectKind): number[] {
  const p = s.players[c.owner];
  p.projects ??= [];
  if (p.projects.includes(k)) return [];
  const changed: number[] = [];
  if (k === 'riverclean') {
    for (const i of changedLand(s, c.owner)) {
      const t = s.tiles[i];
      t.t = t.was!;
      delete t.was;
      changed.push(i);
    }
    addHealth(s, RIVER_ONCE);
  } else if (k === 'seeddrones') {
    for (const i of droneTiles(s, c)) {
      const t = s.tiles[i];
      t.t = 'forest';
      t.imp = null;
      delete t.was;
      addHealth(s, PLANT_HEAL);
      changed.push(i);
    }
  }
  p.projects.push(k);
  return changed;
}

/** Why this city cannot retire a Factory, or null. */
export const retireProblem = (c: City): string | null => (c.blds.includes('factory') ? null : 'noFactory');

/** Retires a city's Factory for good: no more smoke, and no more extra work. Its building stays, quiet. */
export function retireFactory(c: City): boolean {
  if (retireProblem(c)) return false;
  c.blds = c.blds.filter((b) => b !== 'factory');
  c.retired = true;
  if (c.build === 'factory') c.build = null;
  return true;
}

/** The World Garden, when it is finished but the planet is not well enough yet for it to bloom (and win). */
export function gardenWaiting(s: GameState): City | undefined {
  const c = s.cities.find((x) => x.wonders.includes('garden'));
  return c && !s.over && s.health < CARE_HEALTH ? c : undefined;
}

// ---------------------------------------------------------------- research

/** Ideas a people makes each turn. */
export function ideasPerTurn(s: GameState, player: number): number {
  const land = landOwners(s);
  return s.cities.filter((c) => c.owner === player).reduce((n, c) => n + cityWork(s, c, land).total.ideas, 0);
}

/** Turns until the current research is done. */
export function turnsToLearn(s: GameState, player: number, id: TechId | null = s.players[player].research): number {
  if (!id) return Infinity;
  const p = s.players[player], per = ideasPerTurn(s, player);
  return per > 0 ? Math.max(1, Math.ceil((TECHS[id].cost - (id === p.research ? p.ideas : 0)) / per)) : Infinity;
}

export function setResearch(s: GameState, player: number, id: TechId): boolean {
  const p = s.players[player];
  if (!available(p.known).includes(id)) return false;
  // ideas already gathered carry over to the new choice
  p.research = id;
  return true;
}

// ---------------------------------------------------------------- Gardener work

/** Turns each kind of work takes. */
export const JOB_TURNS: Record<Job, number> = { farm: 4, mine: 5, road: 2, clear: 3, plant: 5 };
/** Turns this people's Gardeners need (Grove Keepers: half, rounded up). */
export const jobTurns = (s: GameState, owner: number, job: Job): number => (folkOf(s, owner) === 'grove' ? Math.ceil(JOB_TURNS[job] / 2) : JOB_TURNS[job]);
/** Work a cleared forest gives the nearest city of its people (within 3 steps). */
export const CLEAR_WORK = 10;

/** Why a Gardener cannot do this work here, or null when it can. */
export function jobProblem(s: GameState, u: Unit, job: Job): string | null {
  if (u.kind !== 'gardener') return 'notGardener';
  if (!jobUnlocked(s.players[u.owner].known, job)) return 'notKnown';
  const tile = s.tiles[u.at];
  const city = cityAt(s, u.at);
  // a great place stays as it is (a road may lead there)
  if (tile.place && job !== 'road') return 'onPlace';
  switch (job) {
    // (the Grove Keepers live off the forest and never farm)
    case 'farm': return city || !canFarm(tile) || folkOf(s, u.owner) === 'grove' ? 'cannotFarm' : tile.imp === 'farm' ? 'already' : null;
    case 'mine': return city || !canMine(tile) ? 'cannotMine' : tile.imp === 'mine' ? 'already' : null;
    case 'road': return hasRoad(s, u.at) ? 'already' : null;
    case 'clear': return tile.t !== 'forest' ? 'notForest' : null;
    case 'plant': return city || !(tile.t === 'meadow' || tile.t === 'plains') ? 'cannotPlant' : null;
  }
}

export function startJob(s: GameState, u: Unit, job: Job): boolean {
  if (jobProblem(s, u, job)) return false;
  u.job = { kind: job, left: jobTurns(s, u.owner, job) };
  u.moves = 0;
  u.goal = -1;
  u.fortified = false;
  return true;
}

function finishJob(s: GameState, u: Unit, job: Job): TurnEvent {
  const tile = s.tiles[u.at];
  const ev: TurnEvent = { kind: 'jobDone', city: -1, at: u.at, job, owner: u.owner };
  // a Gardener that keeps working goes on by itself: nobody needs to be told
  if (u.keep) ev.auto = true;
  if (job === 'farm') tile.imp = 'farm';
  else if (job === 'mine') tile.imp = 'mine';
  else if (job === 'road') tile.road = true;
  else if (job === 'clear') {
    tile.t = 'plains';
    tile.imp = null;
    delete tile.was;
    addHealth(s, -CLEAR_HARM);
    const near = s.cities.filter((c) => c.owner === u.owner && tileDist(c.at, u.at, s.w) <= 3).sort((a, b) => tileDist(a.at, u.at, s.w) - tileDist(b.at, u.at, s.w))[0];
    if (near) {
      near.work += CLEAR_WORK;
      ev.city = near.id;
    }
  } else if (job === 'plant') {
    tile.t = 'forest';
    tile.imp = null;
    delete tile.was;
    addHealth(s, PLANT_HEAL);
  }
  return ev;
}

// ---------------------------------------------------------------- the turn

export interface TurnEvent {
  kind:
    | 'grew' | 'starved' | 'built' | 'needSize' | 'learned' | 'jobDone' | 'idle'
    | 'fight' | 'captured' | 'founded' | 'sentHome' | 'gone' | 'war' | 'peaceOffer' | 'warn' | 'threat'
    | 'dry' | 'flood' | 'storm' | 'green' | 'stage' | 'pactOffer' | 'pactBroken'
    | 'wonder' | 'wonderLost' | 'wonderStarted' | 'victory' | 'gardenWaits' | 'retired'
    | 'ask' | 'askDone' | 'backDown' | 'explored' | 'thaw' | 'find' | 'findTaken' | 'sight'
    | 'sea' | 'seaTaken' | 'route' | 'routeLost'
    | 'stalkPlanted' | 'stalkUp' | 'stalkStorm' | 'stalkTaken';
  city: number;
  unit?: UnitKind;
  building?: BuildingKind;
  tech?: TechId;
  owner?: number;
  at?: number;
  job?: Job;
  /** The other people involved (who took a city, who chased a unit home, who declared war). */
  other?: number;
  fight?: Fight;
  /** A unit sent home had no home to go to. */
  gone?: boolean;
  wonder?: WonderKind;
  how?: Victory;
  /** A planet project finished ('built'). */
  project?: ProjectKind;
  /** How many tiles it changed (forests planted, land turned back). */
  n?: number;
  /** Tiles it changed. */
  tiles?: number[];
  /** A job done by a Gardener that keeps working (no need to tell the player). */
  auto?: boolean;
  /** A rival's ask (asks.ts): made ('ask'), or a promise kept or broken ('askDone'). */
  ask?: AskId;
  /** For 'askDone': the promise was kept (or the race won); false: broken (or lost); undefined: it came to nothing. */
  kept?: boolean;
  /** Why a rival threatens or goes to war. */
  why?: ThreatWhy;
  /** Why a Scout that explored by itself stopped ('explored'): nothing left it can safely reach, or it met a people. */
  stop?: 'done' | 'met';
  /** One of your units came to an old place ('find'), or a rival opened one ('findTaken'). */
  find?: FindKind;
  who?: number;
  /** One of your boats came to a place at sea ('sea'), or a rival's boat used one ('seaTaken'). */
  sea?: SeaKind;
  /** For 'wonder': the cities (of any people) that were building it too and stopped. */
  lost?: number[];
}

/** Ends the turn for everyone: work goes on, cities grow and build, research moves, units get their moves back. */
export function endTurn(s: GameState): TurnEvent[] {
  const ev: TurnEvent[] = [];
  endRoutes(s, ev);
  // Gardeners' work first (a cleared forest's work counts this turn)
  for (const u of s.units) {
    if (!u.job) continue;
    u.job.left--;
    if (u.job.left <= 0) {
      ev.push(finishJob(s, u, u.job.kind));
      u.job = null;
    }
  }
  const ideas = new Map<number, number>();
  const fed = new Map<number, { work: number; first: City }>();
  const land = landOwners(s);
  for (const c of [...s.cities]) {
    const { total } = cityWork(s, c, land);
    const pace = paceOf(s, c.owner);
    ideas.set(c.owner, (ideas.get(c.owner) ?? 0) + Math.round(total.ideas * pace));
    c.food += total.food - c.size * EAT;
    const need = needFor(s, c);
    if (c.food >= need) {
      c.food -= need;
      if (c.blds.includes('granary')) c.food += Math.floor(need * (BUILDINGS.granary.keepFood ?? 0));
      c.size++;
      ev.push({ kind: 'grew', city: c.id });
    } else if (c.food < 0) {
      if (c.size > 1) {
        c.size--;
        ev.push({ kind: 'starved', city: c.id });
      }
      c.food = 0;
    }
    if (c.build === 'stalk') {
      // it gives this turn's work to the beanstalk (what it had stored it keeps)
      const f = fed.get(c.owner) ?? { work: 0, first: c };
      f.work += Math.round(total.work * pace);
      fed.set(c.owner, f);
      continue;
    }
    c.work += Math.round(total.work * pace);
    if (!c.build) continue;
    const cost = costFor(s, c.owner, c.build);
    if (c.work < cost) continue;
    if (isUnit(c.build)) {
      const def = UNITS[c.build];
      if (c.size < def.minSize) {
        c.work = cost; // waits, full, until the city is big enough
        ev.push({ kind: 'needSize', city: c.id, unit: c.build });
        continue;
      }
      c.work -= cost;
      if (def.minSize > 1) c.size--;
      addUnit(s, c.owner, c.build, c.at);
      ev.push({ kind: 'built', city: c.id, unit: c.build });
    } else if (isWonder(c.build)) {
      finishWonder(s, c, c.build, ev);
    } else if (isProject(c.build)) {
      c.work -= cost;
      const tiles = finishProject(s, c, c.build);
      ev.push({ kind: 'built', city: c.id, owner: c.owner, project: c.build, n: tiles.length, tiles });
    } else {
      c.work -= cost;
      c.blds.push(c.build);
      ev.push({ kind: 'built', city: c.id, building: c.build });
      // your Factory under a Green Pact breaks it
      if (c.build === 'factory' && c.owner === 0 && breakPacts(s)) ev.push({ kind: 'pactBroken', city: c.id, owner: 0 });
    }
    // a finished build never repeats on its own (no crowds of units nobody asked for): the city waits for a choice
    c.build = null;
    ev.push({ kind: 'idle', city: c.id });
  }
  stalksGrow(s, fed, ev);
  for (const p of s.players) {
    p.ideas += ideas.get(p.id) ?? 0;
    // the rivals choose their research by their own minds when they act (ai.ts); a rival that has not acted this
    // turn (the rules on their own, as in tests) takes the cheapest tech it can
    if (!p.human && !p.research) p.research = available(p.known).sort((a, b) => TECHS[a].cost - TECHS[b].cost)[0] ?? null;
    if (p.research && p.ideas >= TECHS[p.research].cost) {
      p.ideas -= TECHS[p.research].cost;
      p.known.push(p.research);
      ev.push({ kind: 'learned', city: -1, tech: p.research, owner: p.id });
      p.research = null;
    }
  }
  for (const u of s.units) {
    u.moves = u.job ? 0 : maxMoves(s, u);
    u.skip = false;
    // healing: fastest at home
    const home = cityAt(s, u.at)?.owner === u.owner;
    if (u.hp < 10) u.hp = Math.min(10, u.hp + (home ? 3 : u.fortified ? 2 : 1));
  }
  // healers look after whoever stands by them
  for (const h of s.units.filter((u) => has(u, 'healer'))) {
    for (const u of s.units) if (u.owner === h.owner && u.hp < 10 && tileDist(u.at, h.at, s.w) <= 1) u.hp = Math.min(10, u.hp + HEAL);
  }
  restGiants(s);
  for (const p of s.players) noteSights(s, p.id, ev);
  updateAlive(s, ev);
  for (const e of planetTurn(s)) ev.push({ kind: e.kind, city: -1, at: e.at, other: e.stage, job: e.imp });
  // the Long Winter's ice goes back a little every turn
  for (const at of thaw(s)) ev.push({ kind: 'thaw', city: -1, at });
  if (!s.over) {
    const w = winner(s);
    if (w) {
      s.over = w;
      ev.push({ kind: 'victory', city: -1, owner: w.player, how: w.how });
    }
  }
  // a World Garden finished this turn while the planet is not well enough: it waits, and everyone is told for what
  const garden = ev.find((e) => e.kind === 'wonder' && e.wonder === 'garden');
  const waits = gardenWaiting(s);
  if (garden && waits) ev.push({ kind: 'gardenWaits', city: waits.id, owner: waits.owner, wonder: 'garden' });
  s.turn++;
  return ev;
}

// ---------------------------------------------------------------- upgrades

/** What an old fighter can become: the furthest unit along its line that its people know, or null. */
export function upgradeOf(s: GameState, u: Unit): UnitKind | null {
  const known = s.players[u.owner].known;
  let best: UnitKind | null = null;
  for (let k = UNITS[u.kind].next; k; k = UNITS[k].next) if (unitUnlocked(known, k)) best = k;
  return best;
}

/** Work it takes from the city: the new unit's cost, less half of the old one's. */
export const upgradeCost = (from: UnitKind, to: UnitKind): number => UNITS[to].cost - Math.floor(UNITS[from].cost / 2);

/** Why it cannot be upgraded now, or null. */
export function upgradeProblem(s: GameState, u: Unit): string | null {
  const to = upgradeOf(s, u);
  if (!to) return 'noUpgrade';
  const c = cityAt(s, u.at);
  if (!c || c.owner !== u.owner) return 'notInCity';
  if (u.moves <= 1e-6) return 'noMoves';
  if (c.work < upgradeCost(u.kind, to)) return 'noWork';
  return null;
}

/** Turns an old fighter into the newest of its line, with work from the city it stands in (it uses its turn). */
export function upgrade(s: GameState, u: Unit): boolean {
  if (upgradeProblem(s, u)) return false;
  const to = upgradeOf(s, u)!, c = cityAt(s, u.at)!;
  c.work -= upgradeCost(u.kind, to);
  u.kind = to;
  u.moves = 0;
  u.fortified = false;
  return true;
}

/** A city finishes a wonder: it is its people's now, every other city building it stops (keeping its work), and the
 * Story Tree gives a tech. */
function finishWonder(s: GameState, c: City, w: WonderKind, ev: TurnEvent[]): void {
  c.work -= WONDERS[w].cost;
  c.wonders.push(w);
  const done: TurnEvent = { kind: 'wonder', city: c.id, owner: c.owner, wonder: w, lost: [] };
  ev.push(done);
  for (const o of s.cities) {
    if (o === c || o.build !== w) continue;
    o.build = null;
    done.lost!.push(o.id);
    ev.push({ kind: 'wonderLost', city: o.id, owner: o.owner, wonder: w, other: c.owner });
  }
  if (w === 'storytree') {
    const p = s.players[c.owner];
    const tech = p.research ?? available(p.known).sort((a, b) => TECHS[a].cost - TECHS[b].cost)[0];
    if (tech) {
      p.known.push(tech);
      if (p.research === tech) p.research = null;
      ev.push({ kind: 'learned', city: -1, tech, owner: p.id });
    }
  }
}

/** The player's units that still want orders this turn (not working, fortified, waiting, or on the way somewhere, and
 * with moves left). A Gardener that keeps working and a Scout that explores never ask: they go on by themselves at the
 * end of the turn. */
export function waiting(s: GameState, player = 0): Unit[] {
  return s.units.filter((u) => u.owner === player && u.moves > 1e-6 && !u.fortified && !u.skip && !u.job && u.goal < 0 &&
    !(u.kind === 'gardener' && u.keep) && !((u.kind === 'scout' || (isBoat(u) && !passengers(s, u).length)) && u.explore));
}

/** The player's cities with nothing to build. */
export function idleCities(s: GameState, player = 0): City[] {
  return s.cities.filter((c) => c.owner === player && !c.build);
}

/** Walks a unit toward its goal as far as its moves go. Returns the tiles stepped on. */
export function walkToGoal(s: GameState, u: Unit, ev: TurnEvent[] = []): number[] {
  const out: number[] = [];
  while (u.goal >= 0 && u.moves > 1e-6) {
    if (u.at === u.goal) { u.goal = -1; break; }
    const path = findPath(s, u, u.goal);
    if (!path) { u.goal = -1; break; }
    if (!step(s, u, path[0], ev)) break;
    out.push(u.at);
  }
  if (u.at === u.goal) u.goal = -1;
  return out;
}

/** A unit's walk at the end of a turn: where it was, and the tiles it stepped on. */
export interface Walk {
  unit: Unit;
  from: number;
  steps: number[];
}

/**
 * The end of a people's turn: its units on the way somewhere walk on, as far as their moves go. A walk over several
 * turns takes each turn's steps at the end of that turn, so at the start of a turn you see where each bean is and can
 * still change or stop its walk. A unit that already walked this turn has no moves left, so it never walks twice.
 */
export function walkOn(s: GameState, owner: number, ev: TurnEvent[] = []): Walk[] {
  const out: Walk[] = [];
  for (const u of s.units.filter((x) => x.owner === owner && x.goal >= 0)) {
    if (!s.units.includes(u) || u.job) continue;
    const from = u.at;
    const steps = walkToGoal(s, u, ev);
    if (steps.length) out.push({ unit: u, from, steps });
  }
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

/** Brings an older save up to date (the early build's saves are version 1), or returns null if it cannot be read. */
export function migrate(raw: unknown): GameState | null {
  const s = raw as GameState;
  if (!s || !Array.isArray(s.tiles) || !Array.isArray(s.players)) return null;
  if ((s.v as number) === 1) {
    for (const t of s.tiles) {
      t.imp ??= null;
      t.road ??= false;
    }
    for (const p of s.players) {
      p.known ??= ['gathering'];
      p.research ??= null;
      p.ideas ??= 0;
    }
    for (const c of s.cities) c.blds ??= [];
    for (const u of s.units) u.job ??= null;
    (s as { v: number }).v = 2;
  }
  if ((s.v as number) === 2) {
    s.rng = (s.seed ^ 0x5bd1e995) >>> 0;
    for (const c of s.cities) c.orig ??= c.owner;
    for (const p of s.players) if (!p.human) p.dip ??= newStance(s.turn);
    (s as { v: number }).v = 3;
  }
  if ((s.v as number) === 3) {
    s.health ??= 100;
    s.stage ??= 0;
    for (const p of s.players) if (p.dip) p.dip.pact ??= false;
    (s as { v: number }).v = 4;
  }
  if ((s.v as number) === 4) {
    for (const c of s.cities) c.wonders ??= [];
    s.over ??= null;
    (s as { v: number }).v = 5;
  }
  if ((s.v as number) === 5) {
    for (const u of s.units) u.aboard ??= -1;
    (s as { v: number }).v = 6;
  }
  if ((s.v as number) === 6) {
    // games from before the levels were normal ones, and their players are past the first steps
    s.level ??= 'normal';
    s.help ??= -1;
    (s as { v: number }).v = 7;
  }
  if (s.v !== 7) return null;
  // added within version 7 (planet projects, retired Factories, Gardeners that keep working): plain defaults. Gardeners
  // in an older game keep waiting for orders, as their player knows them.
  for (const p of s.players) p.projects ??= [];
  for (const c of s.cities) c.retired ??= false;
  for (const u of s.units) if (u.kind === 'gardener') u.keep ??= false;
  // the rivals' asks and threats came within version 7 too: fill them in for any save without them (a threat it made
  // before is kept, as a threat for being stronger)
  for (const p of s.players) {
    const d = p.dip;
    if (!d || (d as Partial<typeof d>).asks) continue;
    const threat = [...d.notes].reverse().find((n) => n.key === 'threat');
    Object.assign(d, askFields(), { threat: threat && !d.war && s.turn - threat.turn <= 20 ? { turn: threat.turn, why: 'weak' } : null });
  }
  return s;
}
