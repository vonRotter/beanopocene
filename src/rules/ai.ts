// The rivals' thinking (docs/design.md, "Diplomacy (simple)"). Each rival, every turn: what it thinks of you (peace,
// war, offers), what its cities build, and what its units do. Lady Lima's people are builders, slow to war; Old Fava's
// people spread fast and take chances. The rivals see only what they have seen, and they keep the peace with each
// other. They have the same rules as you, except for the level (newGame's RIVAL_PACE): easy rivals make three
// quarters of the work and ideas and never start a war (they fight back), hard ones make a quarter more and start
// with some ideas and work. Each researches by its own liking (LIKES), and now and then asks you for something
// (asks.ts).

import { landOwners } from './borders';
import { checkPromise, makeAsk, type Sense } from './asks';
import type { BuildingKind } from './buildings';
import { defenderAt, fight, inRange, isFighter, isThrow, winChance } from './combat';
import { addMood, atWar, declareWar, power, remember, stance } from './diplomacy';
import {
  boatAt, buildOptions, byWater, canEnter, canStand, cityAt, cityWork, CITY_GAP, endTurn, findPath, foundCity, isUnit, isWater, jobProblem, met,
  maxMoves, moveCost, passengers, retireFactory, reveal, sight, startJob, step, turnsToBuild, upgrade, vision, walkOn, walkToGoal, type TurnEvent, type Walk,
} from './game';
import { findAt, findWay } from './finds';
import type { ProjectKind } from './projects';
import { neighbors, tileDist, within } from './hex';
import { roll } from './rng';
import { heightOf, stalkOf } from './stalk';
import { harbourFor, hasRoom, openRoute, openSea, routeHome, routeProblem, seaWorld, waterOf, type Cargo } from './sea';
import type { BuildId, City, GameState, ThreatWhy } from './state';
import { available, jobUnlocked, TECH_IDS, TECHS, type Job, type TechId } from './techs';
import { PLACE, tileYield } from './terrain';
import { isBoat, UNITS, type Unit, type UnitKind } from './units';
import { ISLES_MEET, worldOf } from './worlds';
import { CARE_HEALTH, holds, isWonder, type WonderKind } from './wonders';

interface Mind {
  /** How many cities it wants. */
  cities: number;
  /** It declares war when its mood toward you falls this low. */
  warMood: number;
  /** Each turn, when much stronger than you after turn 40, the chance it starts a war anyway. */
  bold: number;
  /** The least chance of winning it attacks with. */
  odds: number;
  /** Each turn of a long war, the chance it offers peace even when it is not losing. */
  peace: number;
  /** Buildings, wonders, and planet projects, most wanted first. */
  builds: (BuildingKind | WonderKind | ProjectKind | 'stalk')[];
  /** Cares for the planet: plants forests, offers a Green Pact, retires a Factory while its World Garden waits. */
  green: boolean;
  /** What its sea routes carry. */
  cargo: Cargo;
}

const MINDS: Record<number, Mind> = {
  1: { cities: 5, warMood: -6, bold: 0, odds: 0.6, peace: 0.15, green: true, cargo: 'ideas',
    builds: ['granary', 'library', 'storytree', 'park', 'workshop', 'walls', 'vault', 'riverclean', 'windsun', 'seeddrones', 'sunroofs', 'recycler',
      'smokecatch', 'garden', 'factory', 'stalk'] },
  2: { cities: 6, warMood: -4, bold: 0.03, odds: 0.4, peace: 0.06, green: false, cargo: 'work',
    builds: ['workshop', 'walls', 'pod', 'factory', 'clockwork', 'granary', 'library', 'lantern', 'windsun', 'park', 'recycler', 'riverclean', 'stalk'] },
};
const mind = (r: number): Mind => MINDS[r] ?? MINDS[2];

/** One whole turn: the end of your turn (yourTurnEnds), then the rivals act and the world moves on (worldTurn). */
export function playTurn(s: GameState): TurnEvent[] {
  const ev: TurnEvent[] = [];
  for (const p of s.players) if (p.human && p.alive) ev.push(...yourTurnEnds(s, p.id).ev);
  ev.push(...worldTurn(s));
  return ev;
}

/** After you press End turn, before the rivals move: your beans on the way somewhere walk on, your Scouts that explore
 * explore, and your Gardeners that keep working pick their next job. Returns what happened and who walked where. */
export function yourTurnEnds(s: GameState, owner = 0): { ev: TurnEvent[]; walks: Walk[] } {
  const ev: TurnEvent[] = [];
  const walks = walkOn(s, owner, ev);
  walks.push(...explore(s, owner, ev));
  const before = new Map(s.units.filter((u) => u.owner === owner && u.kind === 'gardener').map((u) => [u, u.at]));
  ev.push(...keepWorking(s, owner));
  for (const [u, from] of before) if (u.at !== from && s.units.includes(u)) walks.push({ unit: u, from, steps: [u.at] });
  return { ev, walks };
}

/** The rivals act, then the world moves on (cities, research, work). */
export function worldTurn(s: GameState): TurnEvent[] {
  const ev = rivalsAct(s);
  ev.push(...endTurn(s));
  return ev;
}

export function rivalsAct(s: GameState): TurnEvent[] {
  const ev: TurnEvent[] = [];
  for (const p of s.players) {
    if (p.human || !p.alive) continue;
    introduce(s, p.id);
    think(s, p.id, ev);
    if (!p.research) p.research = chooseResearch(s, p.id);
    plans.set(p.id, planWar(s, p.id));
    upgradeGuards(s, p.id);
    for (const c of s.cities.filter((x) => x.owner === p.id)) {
      if (retires(s, c)) {
        retireFactory(c);
        ev.push({ kind: 'retired', city: c.id, owner: p.id });
      }
      // (a city that feeds the beanstalk looks every turn for something it needs more)
      if (!c.build || c.build === 'stalk') {
        c.build = chooseBuild(s, c);
        // everyone hears when a rival starts a wonder (the World Garden can win the game; the others can be raced for)
        if (c.build && isWonder(c.build)) ev.push({ kind: 'wonderStarted', city: c.id, owner: p.id, wonder: c.build });
      }
      if (!c.build) c.work = Math.min(c.work, 60);
    }
    // boats first, so beans can step into a boat that just came in
    const order = s.units.filter((x) => x.owner === p.id).sort((a, b) => Number(isBoat(b)) - Number(isBoat(a)));
    for (const u of order) {
      if (!s.units.includes(u) || u.moves <= 1e-6 || u.job) continue;
      if (isBoat(u)) actBoat(s, u, ev);
      else if (u.aboard >= 0) continue; // riding: the boat takes it where it goes
      else if (u.kind === 'seeder') actSeeder(s, u, ev);
      else if (u.kind === 'scout') actScout(s, u, ev);
      else if (u.kind === 'gardener') actGardener(s, u, ev);
      else if (isFighter(u)) actFighter(s, u, ev);
    }
  }
  return ev;
}

// ---------------------------------------------------------------- war over the water

/** Fighters on land (boats do not guard cities or march). */
const landFighter = (u: Unit): boolean => isFighter(u) && !isBoat(u);

interface WarPlan {
  /** Your city it wants (the nearest one it has seen), or null. */
  target: City | null;
  /** Can its beans walk there? */
  byLand: boolean;
  /** Its harbour where an army gathers for a boat, or null. */
  pickup: City | null;
  /** The land the target stands on (beans there march on it). */
  area: Uint8Array | null;
}
const plans = new Map<number, WarPlan>();

/** Land tiles a bean can walk to from `from` (any people's units ignored). */
function landArea(s: GameState, from: number): Uint8Array {
  const seen = new Uint8Array(s.w * s.h);
  const queue = [from];
  seen[from] = 1;
  while (queue.length) {
    const cur = queue.pop()!;
    for (const j of neighbors(cur, s.w, s.h)) {
      if (seen[j] || !canStand(s, j)) continue;
      seen[j] = 1;
      queue.push(j);
    }
  }
  return seen;
}

function planWar(s: GameState, r: number): WarPlan {
  const own = s.cities.filter((c) => c.owner === r);
  const home = own.find((c) => c.capital && c.orig === r) ?? own[0];
  if (!home || !atWar(s, r, 0)) return { target: null, byLand: true, pickup: null, area: null };
  const seen = s.players[r].seen;
  // the city with your beanstalk first (everyone can see where it stands), then the nearest
  const tall = stalkOf(s, 0), high = (c: City) => Number(!!tall && heightOf(tall.grown) >= 2 && tall.city === c.id);
  const target = s.cities.filter((c) => c.owner === 0 && seen[c.at]).sort((a, b) => high(b) - high(a) || tileDist(a.at, home.at, s.w) - tileDist(b.at, home.at, s.w))[0] ?? null;
  if (!target) return { target: null, byLand: true, pickup: null, area: null };
  const area = landArea(s, target.at);
  if (area[home.at]) return { target, byLand: true, pickup: null, area };
  const mine = landArea(s, home.at);
  const pickup = own.filter((c) => byWater(s, c.at) && mine[c.at]).sort((a, b) => tileDist(a.at, target.at, s.w) - tileDist(b.at, target.at, s.w))[0] ?? null;
  return { target, byLand: false, pickup, area };
}

/** The best transport its people can build: a Steam boat if it knows how, else a Canoe. */
function transportFor(opts: BuildId[]): UnitKind | null {
  return opts.includes('steamer') ? 'steamer' : opts.includes('canoe') ? 'canoe' : null;
}

/** Guards in cities with work to spare become the newest of their line. */
function upgradeGuards(s: GameState, r: number): void {
  for (const u of s.units.filter((x) => x.owner === r && landFighter(x) && x.fortified)) {
    const c = cityAt(s, u.at);
    if (!c || c.owner !== r || (c.build && isWonder(c.build))) continue;
    if (upgrade(s, u)) u.fortified = true;
  }
}

/** Water tiles next to the target's land, nearest to the target first (the army walks the rest). */
function landings(s: GameState, target: number, area: Uint8Array): number[] {
  return within(target, 9, s.w, s.h)
    .filter((j) => isWater(s, j) && neighbors(j, s.w, s.h).some((k) => area[k]))
    .sort((a, b) => tileDist(a, target, s.w) - tileDist(b, target, s.w) || a - b)
    .slice(0, 8);
}

function actBoat(s: GameState, b: Unit, ev: TurnEvent[]): void {
  const r = b.owner, plan = plans.get(r);
  const riders = passengers(s, b);
  // a fighting boat hits enemy boats in reach when the odds are good
  if (isFighter(b) && atWar(s, r, 0)) {
    const prey = within(b.at, 1, s.w, s.h).filter((j) => isWater(s, j) && defenderAt(s, j, r)?.owner === 0 && inRange(s, b, j))
      .map((j) => ({ j, p: winChance(s, b, j) })).sort((x, y) => y.p - x.p)[0];
    if (prey && prey.p >= mind(r).odds) {
      const f = fight(s, b, prey.j);
      if (f) ev.push({ kind: 'fight', city: -1, owner: r, at: prey.j, fight: f });
      return;
    }
  }
  const harbour = () => s.cities.filter((c) => c.owner === r && byWater(s, c.at)).sort((x, y) => tileDist(x.at, b.at, s.w) - tileDist(y.at, b.at, s.w))[0];
  if (!plan?.target || plan.byLand) {
    if (actSea(s, b, ev)) return;
    // nothing to carry: home to the nearest harbour (the beans step off there)
    const h = harbour();
    if (h && b.at !== h.at) {
      b.goal = h.at;
      walkToGoal(s, b, ev);
    }
    return;
  }
  const target = plan.target.at;
  const army = s.units.filter((o) => o.owner === r && landFighter(o) && o.aboard < 0 && !o.fortified).length;
  if (riders.length && (riders.length >= (UNITS[b.kind].carries ?? 1) || riders.length >= 2 || army === 0)) {
    // sail to a landing next to your city, then put the beans ashore
    const spot = landings(s, target, plan.area!).find((j) => j === b.at || (!s.units.some((o) => o.at === j && o.owner !== r) && findPath(s, b, j)));
    if (spot === undefined) return;
    if (b.at !== spot) {
      b.goal = spot;
      walkToGoal(s, b, ev);
    }
    if (b.at === spot) {
      for (const p of riders) {
        const shore = neighbors(b.at, s.w, s.h).filter((k) => plan.area![k] && canEnter(s, p, k))
          .sort((x, y) => tileDist(x, target, s.w) - tileDist(y, target, s.w))[0];
        if (shore !== undefined && p.moves > 1e-6) step(s, p, shore, ev);
      }
    }
    return;
  }
  // wait by the harbour where the army gathers
  const pickup = plan.pickup;
  if (!pickup) return;
  const wait = neighbors(pickup.at, s.w, s.h).filter((j) => isWater(s, j) && (j === b.at || canEnter(s, b, j)))
    .sort((x, y) => tileDist(x, target, s.w) - tileDist(y, target, s.w))[0];
  if (wait !== undefined && b.at !== wait) {
    b.goal = wait;
    walkToGoal(s, b, ev);
  }
}

// ---------------------------------------------------------------- the sea of the Isles, in peace

/** Water a people's boats go to: before the peoples meet (ISLES_MEET), a rival stays in its own part of the sea. */
const mayGo = (s: GameState, r: number, i: number): boolean => s.players[r].human || s.turn >= ISLES_MEET || waterOf(s, i) === r;

/** Sea places it knows of that nobody has used yet. */
const seaPlaces = (s: GameState, r: number): number[] =>
  (s.sea ?? []).filter((p) => p.by < 0 && !p.left && s.players[r].seen[p.at] && mayGo(s, r, p.at)).map((p) => p.at);

/** Harbours it knows of that it could open a sea route to: another people's first, then its own on another island. */
function routeGoals(s: GameState, r: number): City[] {
  const seen = s.players[r].seen;
  return s.cities.filter((c) => seen[c.at] && (c.owner === r || s.players[r].human || c.owner === 0) && !routeProblem(s, r, c))
    .map((c) => ({ c, d: (c.owner === r ? 100 : 0) + routeHome(s, r, c)!.way.length }))
    .sort((x, y) => x.d - y.d || x.c.id - y.c.id).map((o) => o.c);
}

/** The best place for a new city that a boat can bring a Seeder to, and the water beside it to land from, or null. */
function overSea(s: GameState, r: number, from: number, b?: Unit, least = 7): { site: number; water: number } | null {
  const land = landOwners(s), seen = s.players[r].seen, sea = openSea(s);
  const list = seen.map((v, j) => (v && siteOk(s, r, j, land) ? { j, v: siteValue(s, j) - 0.4 * tileDist(from, j, s.w) } : null))
    .filter((o): o is { j: number; v: number } => !!o && o.v > least).sort((x, y) => y.v - x.v || x.j - y.j).slice(0, 12);
  for (const { j } of list) {
    const area = landArea(s, j);
    const water = within(j, 4, s.w, s.h).filter((k) => sea[k] && neighbors(k, s.w, s.h).some((n) => area[n]) && !s.units.some((o) => o.at === k && o.owner !== r))
      .sort((x, y) => tileDist(x, j, s.w) - tileDist(y, j, s.w) || x - y).slice(0, 5).find((k) => !b || b.at === k || findPath(s, b, k));
    if (water !== undefined) return { site: j, water };
  }
  return null;
}

/** The way for a boat to the nearest water it has seen that would show it something new (a sea place first), or null. */
function seaExploreWay(s: GameState, b: Unit, ok: (i: number) => boolean): number[] | null {
  const seen = s.players[b.owner].seen, from = new Map<number, number>([[b.at, b.at]]);
  const queue = [b.at];
  for (let k = 0; k < queue.length; k++) {
    const cur = queue[k];
    if (cur !== b.at && isWater(s, cur) && within(cur, sight(s, b), s.w, s.h).some((j) => !seen[j] && ok(j))) {
      const way = [cur];
      while (from.get(way[0]) !== b.at) way.unshift(from.get(way[0])!);
      return way;
    }
    for (const j of neighbors(cur, s.w, s.h)) {
      if (from.has(j) || !seen[j] || !ok(j) || !isWater(s, j) || !canEnter(s, b, j)) continue;
      from.set(j, cur);
      queue.push(j);
    }
  }
  return null;
}

/** Is there anything at sea to build a boat for? */
function seaCalls(s: GameState, r: number, home: City): boolean {
  if (seaPlaces(s, r).length || routeGoals(s, r).length) return true;
  const seen = s.players[r].seen;
  return s.tiles.some((_, i) => !seen[i] && mayGo(s, r, i) && isWater(s, i) && neighbors(i, s.w, s.h).some((j) => seen[j] && isWater(s, j))) &&
    neighbors(home.at, s.w, s.h).some((j) => isWater(s, j));
}

const boatsOf = (s: GameState, r: number): number =>
  s.units.filter((u) => u.owner === r && isBoat(u)).length + s.cities.filter((c) => c.owner === r && c.build && isUnit(c.build) && UNITS[c.build].sea).length;

/** A boat in peace: brings a Seeder over the water, looks at a sea place, opens a sea route, explores. False when there
 * is nothing for it to do. */
function actSea(s: GameState, b: Unit, ev: TurnEvent[]): boolean {
  if (!seaWorld(s)) return false;
  const r = b.owner, riders = passengers(s, b);
  const go = (to: number): void => { if (b.at !== to) { b.goal = to; walkToGoal(s, b, ev); } };
  const seeder = riders.find((o) => o.kind === 'seeder');
  if (seeder) {
    // (a place that was worth setting out for is worth going on to)
    const to = overSea(s, r, b.at, b, 5);
    if (!to) return false;
    go(to.water);
    if (b.at === to.water && seeder.moves > 1e-6) {
      const shore = neighbors(b.at, s.w, s.h).filter((k) => canStand(s, k) && canEnter(s, seeder, k)).sort((x, y) => tileDist(x, to.site, s.w) - tileDist(y, to.site, s.w))[0];
      if (shore !== undefined) {
        step(s, seeder, shore, ev);
        seeder.goal = to.site;
      }
    }
    return true;
  }
  if (riders.length) return false;
  // a Seeder waits by the water
  const waits = hasRoom(s, b) ? s.units.find((o) => o.owner === r && o.kind === 'seeder' && o.aboard < 0 && o.goal < 0 && byWater(s, o.at)) : undefined;
  if (waits && siteFor(s, r, waits.at) < 0 && overSea(s, r, waits.at, b)) {
    const w = neighbors(waits.at, s.w, s.h).filter((j) => isWater(s, j) && (j === b.at || findPath(s, b, j)))[0];
    if (w !== undefined) { go(w); return true; }
  }
  const place = seaPlaces(s, r).map((i) => ({ i, way: i === b.at ? [] : findPath(s, b, i) })).filter((o) => o.way).sort((x, y) => x.way!.length - y.way!.length)[0];
  if (place?.way!.length) { go(place.i); return true; }
  for (const c of routeGoals(s, r)) {
    if (harbourFor(s, b) === c) {
      const route = openRoute(s, b, c, mind(r).cargo);
      if (route) ev.push({ kind: 'route', city: c.id, owner: r, other: c.owner });
      return true;
    }
    const w = neighbors(c.at, s.w, s.h).filter((j) => isWater(s, j)).map((j) => ({ j, way: findPath(s, b, j) })).filter((o) => o.way).sort((x, y) => x.way!.length - y.way!.length)[0];
    if (w) {
      go(w.j);
      return true;
    }
  }
  let way = seaExploreWay(s, b, (i) => mayGo(s, r, i));
  if (!way) return false;
  // step by step, as far as it can today: every step may show it something better
  while (way && b.moves > 1e-6 && step(s, b, way[0], ev)) {
    if (ev.some((e) => e.kind === 'sea' && e.who === b.id) || seaPlaces(s, r).length) break;
    way = seaExploreWay(s, b, (i) => mayGo(s, r, i));
  }
  return true;
}

// ---------------------------------------------------------------- what it thinks of you

/** Peoples that have met know where each other's capital is (both ways, the same for you and the rivals). */
export function introduce(s: GameState, r: number): void {
  const byBoat = worldOf(s) === 'islands' && s.turn >= ISLES_MEET + 8 * r && s.players[r].known.includes('boats');
  if (!byBoat && !met(s, r).includes(0) && !met(s, 0).includes(r)) return;
  for (const [who, of] of [[r, 0], [0, r]]) {
    const cap = s.cities.find((c) => c.owner === of && c.capital && c.orig === of) ?? s.cities.find((c) => c.owner === of);
    if (cap) reveal(s, who, cap.at, 1);
  }
}

/** Its fighters' strength: the attack and defence of each. */
export function army(s: GameState, r: number): number {
  let n = 0;
  for (const u of s.units) if (u.owner === r && isFighter(u)) n += UNITS[u.kind].attack + UNITS[u.kind].defense;
  return n;
}

/** Your cities this close to one of its cities are "near its border". */
export const BORDER = 5;

/** It knows no place left to settle (and no Seeder of its is on the way to one). */
export function hungry(s: GameState, r: number): boolean {
  const own = s.cities.filter((c) => c.owner === r);
  if (!own.length || s.units.some((u) => u.owner === r && u.kind === 'seeder' && u.goal >= 0)) return false;
  return own.every((c) => siteFor(s, r, c.at) < 0);
}

/** What a rival makes of you: its army, your guard near its border, and whether it has land left. */
export function sense(s: GameState, r: number): Sense {
  const own = s.cities.filter((c) => c.owner === r);
  const near = s.cities.filter((c) => c.owner === 0 && own.some((o) => tileDist(o.at, c.at, s.w) <= BORDER));
  let guard: number | null = null;
  if (near.length) {
    guard = 2 * near.length;
    for (const u of s.units) {
      if (u.owner === 0 && landFighter(u) && near.some((c) => tileDist(c.at, u.at, s.w) <= 2)) guard += UNITS[u.kind].attack + UNITS[u.kind].defense;
    }
  }
  const up = stalkOf(s, 0), own2 = stalkOf(s, r);
  const stalk = mind(r).bold > 0 && !!up && heightOf(up.grown) >= 2 && up.grown > (own2?.grown ?? 0);
  return { army: army(s, r), guard, stalk, hungry: mind(r).bold > 0 && s.turn >= 30 && hungry(s, r) };
}

/** How much stronger than your guard near its border its army must be, for each reason to threaten (and then to go
 * to war): half again for "you look weak", a quarter when it has no land or you said no to it. */
export const THREAT_EDGE: Record<ThreatWhy, number> = { weak: 1.5, land: 1.25, no: 1.25, stalk: 1.1 };
/** Each turn the reason holds, the chance it threatens: its boldness, twice over. */
const threatChance = (m: Mind): number => 2 * m.bold;

/** Does the reason for a threat hold now? */
export function threatHolds(k: Sense, why: ThreatWhy): boolean {
  if (k.guard === null || k.army < THREAT_EDGE[why] * k.guard) return false;
  return why === 'land' ? k.hungry : why === 'stalk' ? !!k.stalk : true;
}

function think(s: GameState, r: number, ev: TurnEvent[]): void {
  const d = stance(s, r), m = mind(r);
  if (!s.players[0].alive || !met(s, r).includes(0)) return;
  // an ask you never answered (the game was closed) is let go
  if (d.open && s.turn - d.open.turn >= 2) d.open = null;
  const done = checkPromise(s, r);
  if (done) ev.push({ kind: 'askDone', city: -1, owner: r, ask: done.id, kept: done.how === 'void' ? undefined : done.how === 'kept' });
  if (!d.war) {
    const land = landOwners(s);
    const soldiers = s.units.some((u) => u.owner === 0 && isFighter(u) && land[u.at] === r);
    if (soldiers) {
      if (s.turn - d.warned >= 10) {
        d.warned = s.turn;
        remember(s, r, 'inLand');
        addMood(s, r, -1);
        ev.push({ kind: 'warn', city: -1, owner: r });
      } else if (s.turn % 4 === 0) addMood(s, r, -1);
    } else if (s.turn > d.since && (s.turn - d.since) % 10 === 0) {
      // quiet years mend things, and a deal keeps them warm
      if (d.mood < (d.deal ? 4 : 2)) addMood(s, r, 1);
    }
    // A war comes with a threat first, and only if the reason still holds 8 to 20 turns later: it is much stronger
    // than your fighters near its border, it has no land left and your cities stand in the way, or you said no to
    // one of its asks. A Green Pact holds that back (only real anger breaks it), and so does a gift it asked for.
    // Easy rivals never threaten or start a war: they grumble, but only you can begin one.
    const k = sense(s, r);
    const mayStart = s.level !== 'easy';
    if (mayStart && !d.threat && !d.pact && s.turn >= 40 && s.turn >= d.calm && m.bold > 0) {
      const why: ThreatWhy | null = threatHolds(k, 'stalk') ? 'stalk' : threatHolds(k, 'land') ? 'land' : threatHolds(k, 'weak') ? 'weak' : null;
      if (why && roll(s) < threatChance(m)) {
        d.threat = { turn: s.turn, why };
        remember(s, r, why === 'stalk' ? 'threatStalk' : why === 'land' ? 'threatLand' : 'threat');
        ev.push({ kind: 'threat', city: -1, owner: r, why });
      }
    }
    const due = !!d.threat && s.turn - d.threat.turn >= 8 && !d.pact && threatHolds(k, d.threat.why);
    if (mayStart && (d.mood <= m.warMood || due) && s.turn - d.since >= 10) {
      const why = due ? d.threat!.why : undefined;
      d.threat = null;
      declareWar(s, r, false);
      ev.push({ kind: 'war', city: -1, owner: r, why });
      return;
    }
    if (d.threat && s.turn - d.threat.turn > 20) {
      // you stood firm (or it changed its mind): it backs down
      d.threat = null;
      ev.push({ kind: 'backDown', city: -1, owner: r });
    }
    if (!d.pact && s.turn - d.asked >= 25 && s.turn >= 30 && d.notes.filter((n) => n.key === 'pactNo').length < 2) {
      // a Green Pact: the Lima League offers one to a friend once the planet starts to suffer; the Fava Folk only
      // when the haze is plain to see. Told no twice, it stops asking (you can still ask).
      const willing = m.green ? d.mood >= 1 && s.health < 95 : s.health < 50 && d.mood >= 0;
      if (willing) {
        d.asked = s.turn;
        ev.push({ kind: 'pactOffer', city: -1, owner: r });
        return;
      }
    }
    // an ask, on a turn it has nothing else to say
    if (!ev.some((e) => e.owner === r)) {
      const a = makeAsk(s, r, k);
      if (a) ev.push({ kind: 'ask', city: -1, owner: r, ask: a.id });
    }
  } else if (s.turn - d.since >= 8 && s.turn - d.asked >= 10) {
    const losing = power(s, r) < 0.8 * power(s, 0) || !s.cities.some((c) => c.owner === r && c.orig === r && c.capital);
    if (losing || roll(s) < m.peace) {
      d.asked = s.turn;
      ev.push({ kind: 'peaceOffer', city: -1, owner: r });
    }
  }
}

// ---------------------------------------------------------------- research

/** What each rival likes to learn (more is liked more): Lady Lima books, medicine, and clean power; Old Fava bronze,
 * steam, and Factories, and anything else that makes work. A step on the way to a liked tech is liked a little too. */
export const LIKES: Record<number, Partial<Record<TechId, number>>> = {
  1: { farming: 1, letters: 3, press: 1, medicine: 3, windsun: 3, recycling: 1, living: 2 },
  2: { stone: 1, bronze: 3, iron: 1, steam: 3, factories: 2, rails: 1, windsun: 3, moonbean: 2 },
};
/** Now and then a rival follows its curiosity: the cheapest tech, whatever it likes. */
export const CURIOUS = 0.15;

/** How much a rival likes a tech: its own liking, or most of the liking of something it leads to. */
function liking(r: number, id: TechId, memo = new Map<TechId, number>()): number {
  const known = memo.get(id);
  if (known !== undefined) return known;
  let v = LIKES[r]?.[id] ?? 0;
  for (const t of TECH_IDS) if (TECHS[t].needs.includes(id)) v = Math.max(v, 0.6 * liking(r, t, memo));
  memo.set(id, v);
  return v;
}

/** The rival's next research: cheap and liked techs first, with a little chance (seeded), so games differ. */
export function chooseResearch(s: GameState, r: number): TechId | null {
  const open = available(s.players[r].known);
  if (!open.length) return null;
  const curious = roll(s) < CURIOUS, memo = new Map<TechId, number>();
  return open.map((t) => ({ t, v: (TECHS[t].cost * (0.6 + 0.8 * roll(s))) / (curious ? 1 : 1 + liking(r, t, memo)) }))
    .sort((a, b) => a.v - b.v)[0].t;
}

// ---------------------------------------------------------------- cities

function bestFighter(opts: BuildId[], role: 'attack' | 'defense'): UnitKind | null {
  const k = opts.filter((o): o is UnitKind => isUnit(o) && !UNITS[o].civil && !UNITS[o].sea)
    .sort((a, b) => UNITS[b][role] - UNITS[a][role] || UNITS[a].cost - UNITS[b].cost)[0];
  return k ?? null;
}

/** Fighters a city wants inside it. */
const guardsFor = (c: City): number => 1 + (c.size >= 6 ? 1 : 0);

/** Fighters a people keeps at most: its guards, and at war a small army (about one for every two cities). */
function fighterCap(s: GameState, r: number): number {
  const own = s.cities.filter((c) => c.owner === r);
  return own.reduce((n, c) => n + guardsFor(c), 0) + (atWar(s, r, 0) ? Math.ceil(own.length / 2) + 1 : 0);
}

function chooseBuild(s: GameState, c: City): BuildId | null {
  const r = c.owner, m = mind(r);
  const mine = s.units.filter((u) => u.owner === r);
  // fighters it has, and fighters its cities are already making
  const fighters = [...mine.filter(landFighter), ...s.cities.filter((x) => x.owner === r && x.build && isUnit(x.build) && !UNITS[x.build].civil && !UNITS[x.build].sea)];
  const n = s.cities.filter((x) => x.owner === r).length;
  const war = atWar(s, r, 0);
  // never more fighters than it needs: no crowds
  const cap = fighterCap(s, r);
  const opts = buildOptions(s, c);
  const here = fighters.filter((u) => u.at === c.at).length;
  if (here < guardsFor(c) && fighters.length < cap) return bestFighter(opts, 'defense');
  // an army over the water needs a boat, built in the harbour where the army gathers
  const plan = plans.get(r);
  if (war && plan && !plan.byLand && plan.pickup === c) {
    const boats = mine.filter(isBoat).length + s.cities.filter((x) => x.owner === r && x.build && isUnit(x.build) && UNITS[x.build].sea).length;
    const ship = transportFor(opts);
    if (!boats && ship) return ship;
  }
  if (war && fighters.length < cap) return bestFighter(opts, 'attack');
  const seeders = mine.filter((u) => u.kind === 'seeder').length;
  if (c.size >= 2 && seeders === 0 && n < m.cities && siteFor(s, r, c.at) >= 0) return 'seeder';
  const gardeners = mine.filter((u) => u.kind === 'gardener').length;
  if (opts.includes('gardener') && gardeners < Math.ceil(n / 2)) return 'gardener';
  // the sea of the Isles: one boat at a time, while there is something to do with it, and a Seeder for it to carry when
  // the home island is full
  if (seaWorld(s) && opts.includes('canoe') && !war) {
    const boats = boatsOf(s, r);
    if (c.size >= 2 && boats && seeders === 0 && n < m.cities && overSea(s, r, c.at, s.units.find((o) => o.owner === r && isBoat(o)))) return 'seeder';
    if (!boats && seaCalls(s, r, c)) return 'canoe';
  }
  // a Green Pact means no new Factories
  const pact = stance(s, r).pact;
  for (const b of m.builds) {
    if (!opts.includes(b) || (b === 'factory' && pact)) continue;
    // a wonder: one city at a time, and only a city that can finish it in time
    if (isWonder(b) && (s.cities.some((x) => x.owner === r && x.build === b) || turnsToBuild(s, c, b) > 40)) continue;
    return b;
  }
  return null;
}

/** A people that cares retires a Factory while its own World Garden waits for the planet, or when the planet is very
 * sick. The other never does. */
function retires(s: GameState, c: City): boolean {
  if (!mind(c.owner).green || !c.blds.includes('factory')) return false;
  return (holds(s, c.owner, 'garden') && s.health < CARE_HEALTH) || s.health < 30;
}

// ---------------------------------------------------------------- seeders

function siteValue(s: GameState, j: number): number {
  let v = 0;
  for (const k of within(j, 1, s.w, s.h)) {
    const y = tileYield(s.tiles[k]), g = s.tiles[k].place;
    v += y.food * 1.5 + y.work + y.ideas * 0.5;
    if (g) v += (PLACE[g].food + PLACE[g].work + PLACE[g].ideas) * 1.2;
  }
  return v + (s.tiles[j].river ? 1.5 : 0);
}

function siteOk(s: GameState, r: number, j: number, land: Int32Array): boolean {
  if (!canStand(s, j) || s.tiles[j].t === 'marsh' || s.tiles[j].place || findAt(s, j)?.kind === 'den') return false;
  if (s.cities.some((c) => tileDist(c.at, j, s.w) < CITY_GAP)) return false;
  if (land[j] >= 0 && land[j] !== r) return false;
  return !s.units.some((u) => u.at === j && u.owner !== r);
}

/** Good places it knows for a new city near `from`, best first. */
function sites(s: GameState, r: number, from: number): number[] {
  const land = landOwners(s), seen = s.players[r].seen;
  return within(from, 7, s.w, s.h)
    .filter((j) => seen[j] && siteOk(s, r, j, land))
    .map((j) => ({ j, v: siteValue(s, j) - 1.2 * tileDist(from, j, s.w) }))
    .filter((o) => o.v > 7)
    .sort((a, b) => b.v - a.v || a.j - b.j)
    .map((o) => o.j);
}

/** The best place it knows for a new city near `from`, or -1. */
export const siteFor = (s: GameState, r: number, from: number): number => sites(s, r, from)[0] ?? -1;

function actSeeder(s: GameState, u: Unit, ev: TurnEvent[]): void {
  const land = landOwners(s);
  if (u.goal < 0 || !siteOk(s, u.owner, u.goal, land)) {
    // the best place it can walk to
    u.goal = sites(s, u.owner, u.at).slice(0, 6).find((j) => j === u.at || findPath(s, u, j)) ?? -1;
  }
  if (u.goal < 0 && seaWorld(s) && boatsOf(s, u.owner) && overSea(s, u.owner, u.at, s.units.find((o) => o.owner === u.owner && isBoat(o)))) {
    // no room left on this island: into the boat, or to the harbour to wait for it
    const boat = neighbors(u.at, s.w, s.h).find((j) => isWater(s, j) && boatAt(s, u.owner, j));
    if (boat !== undefined) { step(s, u, boat, ev); return; }
    const port = s.cities.filter((c) => c.owner === u.owner && byWater(s, c.at) && (c.at === u.at || findPath(s, u, c.at)))
      .sort((a, b) => tileDist(a.at, u.at, s.w) - tileDist(b.at, u.at, s.w))[0];
    if (port) {
      if (port.at !== u.at) {
        u.goal = port.at;
        walkToGoal(s, u, ev);
        u.goal = -1;
      }
      return;
    }
  }
  if (u.goal < 0) {
    // nowhere left to settle: go home and join the city again
    const home = s.cities.filter((c) => c.owner === u.owner).sort((a, b) => tileDist(a.at, u.at, s.w) - tileDist(b.at, u.at, s.w))[0];
    if (!home) return;
    if (home.at !== u.at && findPath(s, u, home.at)) {
      u.goal = home.at;
      walkToGoal(s, u, ev);
      u.goal = -1;
    }
    if (u.at === home.at) {
      home.size++;
      s.units = s.units.filter((o) => o !== u);
    }
    return;
  }
  const target = u.goal;
  if (u.at !== target) walkToGoal(s, u, ev);
  if (u.at === target) {
    const c = foundCity(s, u);
    if (c) ev.push({ kind: 'founded', city: c.id, owner: c.owner, at: c.at });
    else u.goal = -1;
  }
}

// ---------------------------------------------------------------- scouts

/** Walks toward the nearest edge of what its people have seen; with nothing left to see nearby, it goes home. */
function actScout(s: GameState, u: Unit, ev: TurnEvent[]): void {
  const seen = s.players[u.owner].seen;
  // an old place it knows of comes first
  const way = findWay(s, u);
  if (way) {
    u.goal = way[way.length - 1];
    walkToGoal(s, u, ev);
    return;
  }
  if (u.goal >= 0 && seen[u.goal] && !neighbors(u.goal, s.w, s.h).some((j) => !seen[j])) u.goal = -1;
  if (u.goal < 0) {
    const edge = within(u.at, 9, s.w, s.h)
      .filter((j) => seen[j] && j !== u.at && canStand(s, j) && neighbors(j, s.w, s.h).some((k) => !seen[k]))
      .sort((a, b) => tileDist(u.at, a, s.w) - tileDist(u.at, b, s.w));
    u.goal = edge.slice(0, 6).find((j) => findPath(s, u, j)) ?? -1;
  }
  if (u.goal < 0) {
    const home = s.cities.filter((c) => c.owner === u.owner).sort((a, b) => tileDist(a.at, u.at, s.w) - tileDist(b.at, u.at, s.w))[0];
    if (home && home.at !== u.at) u.goal = home.at;
    else return;
  }
  walkToGoal(s, u, ev);
}

// ---------------------------------------------------------------- gardeners

type Work = 'farm' | 'mine';

/** The work a Gardener would do on tile j (without going there), or null. */
function workAt(s: GameState, u: Unit, j: number): Work | null {
  const was = u.at;
  u.at = j;
  const mine = s.tiles[j].t === 'hills' && !jobProblem(s, u, 'mine');
  const farm = !mine && !jobProblem(s, u, 'farm');
  u.at = was;
  return mine ? 'mine' : farm ? 'farm' : null;
}

/** Tiles for roads between a people's cities: along a walk from each city to its nearest neighbour (within 6 steps)
 * over open land of its own or nobody's, where there is no road yet. */
function roadSpots(s: GameState, r: number, land: Int32Array): number[] {
  const own = s.cities.filter((c) => c.owner === r);
  const out = new Set<number>();
  for (const c of own) {
    const o = own.filter((x) => x !== c).sort((a, b) => tileDist(a.at, c.at, s.w) - tileDist(b.at, c.at, s.w) || a.id - b.id)[0];
    if (!o || tileDist(o.at, c.at, s.w) > 6) continue;
    // the shortest walk (breadth first, fixed order: the same roads every time)
    const from = new Int32Array(s.w * s.h).fill(-1);
    from[c.at] = c.at;
    const queue = [c.at];
    while (queue.length && from[o.at] < 0) {
      const cur = queue.shift()!;
      for (const j of neighbors(cur, s.w, s.h)) {
        if (from[j] >= 0 || !canStand(s, j) || (land[j] >= 0 && land[j] !== r)) continue;
        from[j] = cur;
        queue.push(j);
      }
    }
    if (from[o.at] < 0) continue;
    for (let j = from[o.at]; j !== c.at; j = from[j]) if (!s.tiles[j].road && !cityAt(s, j)) out.add(j);
  }
  return [...out];
}

/** Sends a Gardener to tile j and starts the job there when it arrives. */
function goWork(s: GameState, u: Unit, j: number, job: Job, ev: TurnEvent[]): void {
  if (u.at !== j) {
    u.goal = j;
    walkToGoal(s, u, ev);
  }
  if (u.at === j) startJob(s, u, job);
}

/** How far a Gardener goes for its next job, in steps from where it stands: it works near home, never across the map. */
export const GARDENER_REACH = 4;

/**
 * The job a Gardener would pick now, near where it stands (at most GARDENER_REACH steps away, the nearest first): a farm
 * or a mine on a tile its cities work. Then, for you (a Gardener that keeps working), a road between your cities. Then,
 * for you or a rival that cares while the planet is not fresh, a forest on its own land that no city works (yours: not
 * right next to a city, its future fields). Never clearing a forest. Null when there is nothing useful nearby: it waits.
 */
export function gardenerJob(s: GameState, u: Unit): { at: number; job: Job } | null {
  const r = u.owner, human = s.players[r].human;
  const busy = new Set(s.units.filter((o) => o !== u && o.kind === 'gardener').flatMap((o) => [o.at, o.goal]));
  const land = landOwners(s);
  // the nearest free tile in reach that it can walk to
  const nearest = (tiles: Iterable<number>): number | undefined => [...tiles]
    .filter((j) => !busy.has(j) && tileDist(u.at, j, s.w) <= GARDENER_REACH)
    .sort((a, b) => tileDist(u.at, a, s.w) - tileDist(u.at, b, s.w) || a - b)
    .find((j) => j === u.at || findPath(s, u, j));
  const worked = new Set(s.cities.filter((c) => c.owner === r).flatMap((c) => cityWork(s, c, land).tiles));
  const field = nearest([...worked].filter((j) => workAt(s, u, j)));
  if (field !== undefined) return { at: field, job: workAt(s, u, field)! };
  if (human && jobUnlocked(s.players[r].known, 'road')) {
    // nothing to farm or mine: a road between your cities
    const road = nearest(roadSpots(s, r, land));
    if (road !== undefined) return { at: road, job: 'road' };
  }
  if ((human || mind(r).green) && s.health < 90) {
    // nothing to farm or mine: plant a forest on land no city works
    const all = new Set(s.cities.flatMap((c) => [c.at, ...cityWork(s, c, land).tiles]));
    const byCity = (j: number) => s.cities.some((c) => c.owner === r && tileDist(c.at, j, s.w) <= 1);
    const spot = nearest(within(u.at, GARDENER_REACH, s.w, s.h)
      .filter((j) => land[j] === r && !all.has(j) && (s.tiles[j].t === 'meadow' || s.tiles[j].t === 'plains') && !(human && byCity(j))));
    if (spot !== undefined) return { at: spot, job: 'plant' };
  }
  return null;
}

/** A Gardener goes to its next job nearby (gardenerJob). With nothing useful nearby it waits: where it is on its own
 * land, else in the nearest of its cities. */
function actGardener(s: GameState, u: Unit, ev: TurnEvent[]): void {
  const plan = gardenerJob(s, u);
  if (plan) return goWork(s, u, plan.at, plan.job, ev);
  u.goal = -1;
  if (landOwners(s)[u.at] === u.owner) return;
  const home = s.cities.filter((c) => c.owner === u.owner).sort((a, b) => tileDist(a.at, u.at, s.w) - tileDist(b.at, u.at, s.w))[0];
  if (home && home.at !== u.at) {
    u.goal = home.at;
    walkToGoal(s, u, ev);
  }
}

/** Your Gardeners that keep working: at the end of your turn, each one you gave nothing to do (no job, not walking, not
 * fortified or told to wait) picks its next job by itself, the way the rivals' Gardeners do. */
export function keepWorking(s: GameState, owner = 0): TurnEvent[] {
  const ev: TurnEvent[] = [];
  for (const u of s.units.filter((x) => x.owner === owner && x.kind === 'gardener' && x.keep)) {
    if (u.job || u.goal >= 0 || u.moves <= 1e-6 || u.aboard >= 0 || u.fortified || u.skip) continue;
    actGardener(s, u, ev);
  }
  return ev;
}

// ---------------------------------------------------------------- your Scouts that explore

/** Tiles a Scout that explores keeps away from: the land of a people at war with its own, and tiles a fighter of that
 * people (one it can see) could reach in one turn. */
export function danger(s: GameState, owner: number): Uint8Array {
  const out = new Uint8Array(s.w * s.h);
  const land = landOwners(s), see = vision(s, owner);
  for (let i = 0; i < out.length; i++) if (land[i] >= 0 && atWar(s, owner, land[i])) out[i] = 1;
  for (const o of s.units) {
    if (!see[o.at] || !isFighter(o) || !atWar(s, owner, o.owner)) continue;
    for (const j of within(o.at, maxMoves(s, o) + (UNITS[o.kind].range ? 1 : 0), s.w, s.h)) out[j] = 1;
  }
  return out;
}

/** The next tiles a Scout walks to explore: the way to the nearest land its people has seen at the edge of what is not
 * seen yet (the most still hidden around it, among the nearest), over land it can walk on, away from danger. Null when
 * there is no such place it can reach safely. */
export function exploreWay(s: GameState, u: Unit, risky = danger(s, u.owner)): number[] | null {
  // an old place it has seen, and that nobody has opened, is worth a detour
  const find = findWay(s, u, risky);
  if (find) return find;
  const seen = s.players[u.owner].seen, n = s.w * s.h;
  const cost = new Float64Array(n).fill(Infinity), from = new Int32Array(n).fill(-1);
  const open = [u.at];
  cost[u.at] = 0;
  let best = -1, bestCost = Infinity, bestHidden = 0;
  while (open.length) {
    let bi = 0;
    for (let k = 1; k < open.length; k++) if (cost[open[k]] < cost[open[bi]]) bi = k;
    const cur = open.splice(bi, 1)[0];
    // a little further is fine for a much better view, never more than one turn's walk further
    if (cost[cur] > bestCost + 1) break;
    if (cur !== u.at) {
      const hidden = within(cur, sight(s, u), s.w, s.h).filter((j) => !seen[j]).length;
      if (hidden && hidden > bestHidden + (best < 0 ? 0 : 2 * (cost[cur] - bestCost))) {
        if (best < 0) bestCost = cost[cur];
        best = cur;
        bestHidden = hidden;
      }
    }
    for (const j of neighbors(cur, s.w, s.h)) {
      if (!seen[j] || risky[j] || isWater(s, j) || !canEnter(s, u, j)) continue;
      const c = cost[cur] + moveCost(s, cur, j, u);
      if (c < cost[j]) {
        cost[j] = c;
        from[j] = cur;
        if (!open.includes(j)) open.push(j);
      }
    }
  }
  if (best < 0) return null;
  const way = [best];
  while (from[way[0]] !== u.at) way.unshift(from[way[0]]);
  return way;
}

/** The way of a boat that explores: to a sea place it knows of that nobody has used, or to where it sees new things. */
export function boatExploreWay(s: GameState, b: Unit): number[] | null {
  const place = seaPlaces(s, b.owner).map((i) => (i === b.at ? null : findPath(s, b, i))).filter((w): w is number[] => !!w?.length).sort((x, y) => x.length - y.length)[0];
  return place ?? seaExploreWay(s, b, () => true);
}

/** Your Scouts that explore (and boats with nobody in them, when you ask them to): at the end of your turn each one with moves left and no walk you gave it explores, a step
 * at a time. It stops exploring (and asks for orders again) when there is nothing left it can safely reach, or when
 * it meets a people you had not met. */
export function explore(s: GameState, owner = 0, ev: TurnEvent[] = []): Walk[] {
  const out: Walk[] = [];
  const nextWay = (u: Unit): number[] | null => (isBoat(u) ? boatExploreWay(s, u) : exploreWay(s, u));
  for (const u of s.units.filter((x) => x.owner === owner && (x.kind === 'scout' || (isBoat(x) && !passengers(s, x).length)) && x.explore)) {
    if (u.goal >= 0 || u.moves <= 1e-6 || u.aboard >= 0 || u.fortified || u.skip) continue;
    const known = met(s, owner), from = u.at, steps: number[] = [];
    let stop: 'done' | 'met' | null = null, other: number | undefined;
    while (u.moves > 1e-6 && s.units.includes(u)) {
      const way = nextWay(u);
      if (!way) { stop = 'done'; break; }
      if (!step(s, u, way[0], ev)) break;
      steps.push(u.at);
      // it waits there for you to choose, and explores on next turn
      if (ev.some((e) => (e.kind === 'find' || e.kind === 'sea') && e.who === u.id)) break;
      other = met(s, owner).find((p) => !known.includes(p));
      if (other !== undefined) { stop = 'met'; break; }
    }
    // nothing more to see this turn: next turn might still have some (it only stops when there is none at all)
    if (!stop && u.moves <= 1e-6 && !nextWay(u)) stop = 'done';
    if (steps.length) out.push({ unit: u, from, steps });
    if (stop) {
      u.explore = false;
      ev.push({ kind: 'explored', city: -1, owner, unit: u.kind, at: u.at, stop, other });
    }
  }
  return out;
}

// ---------------------------------------------------------------- fighters

function actFighter(s: GameState, u: Unit, ev: TurnEvent[]): void {
  const r = u.owner, m = mind(r);
  const own = s.cities.filter((c) => c.owner === r);
  const guards = (c: City) => s.units.filter((o) => o.owner === r && landFighter(o) && o.at === c.at).length;
  const war = atWar(s, r, 0);
  const here = cityAt(s, u.at);

  // at war: hit what is in reach when the odds are good, or when friends stand by to finish the job (each try wears
  // the defender down); a Slinger's throw risks nothing, so it always throws
  if (war) {
    const reach = within(u.at, 2, s.w, s.h).filter((j) => inRange(s, u, j) && defenderAt(s, j, r)?.owner === 0);
    const friends = (j: number) => s.units.filter((o) => o.owner === r && isFighter(o) && tileDist(o.at, j, s.w) === 1).length;
    const target = reach.map((j) => ({ j, p: winChance(s, u, j) })).sort((a, b) => b.p - a.p)[0];
    if (target && (target.p >= m.odds || isThrow(s, u, target.j) || (friends(target.j) >= 2 && target.p >= 0.15))) {
      const f = fight(s, u, target.j);
      if (f) ev.push({ kind: 'fight', city: -1, owner: r, at: target.j, fight: f });
      return;
    }
  }
  // guard duty first: its own city if that city needs it, else the nearest city short of guards
  if (here?.owner === r && guards(here) <= guardsFor(here)) {
    u.fortified = true;
    u.goal = -1;
    return;
  }
  const short = own.filter((c) => guards(c) < guardsFor(c)).sort((a, b) => tileDist(a.at, u.at, s.w) - tileDist(b.at, u.at, s.w))[0];
  if (short) {
    u.goal = short.at;
    walkToGoal(s, u, ev);
    if (u.at === short.at) u.fortified = true;
    return;
  }
  const plan = plans.get(r);
  if (war && plan && !plan.byLand && !plan.area?.[u.at]) {
    // your cities are over the water: gather at the harbour and step into a boat
    if (!plan.pickup) { u.fortified = true; return; }
    const boat = neighbors(u.at, s.w, s.h).find((j) => isWater(s, j) && boatAt(s, r, j));
    if (boat !== undefined) { step(s, u, boat, ev); return; }
    if (u.at !== plan.pickup.at) {
      u.goal = plan.pickup.at;
      walkToGoal(s, u, ev);
    }
    return;
  }
  if (war) {
    // march on the nearest of your cities it knows of: into it when it is empty, else next to it
    const seen = s.players[r].seen;
    const targets = s.cities.filter((c) => c.owner === 0 && seen[c.at]).sort((a, b) => tileDist(a.at, u.at, s.w) - tileDist(b.at, u.at, s.w));
    const c = targets[0];
    if (c) {
      if (!defenderAt(s, c.at, r)) {
        u.goal = c.at;
        walkToGoal(s, u, ev);
        return;
      }
      if (tileDist(u.at, c.at, s.w) > 1) {
        const spots = neighbors(c.at, s.w, s.h).filter((j) => canStand(s, j) && !s.units.some((o) => o.at === j && o.owner !== r));
        const ground = (j: number) => (s.tiles[j].t === 'hills' ? 2 : s.tiles[j].t === 'forest' ? 1 : 0);
        const spot = spots.sort((a, b) => tileDist(a, u.at, s.w) - ground(a) - (tileDist(b, u.at, s.w) - ground(b)))[0];
        if (spot !== undefined && findPath(s, u, spot)) {
          u.goal = spot;
          walkToGoal(s, u, ev);
          return;
        }
      }
      // next to a guarded city with poor odds: dig in and wait for help
      u.fortified = true;
      return;
    }
  }
  // peace, and every city guarded: stay ready where it is (in a city, or go to the nearest)
  if (!here || here.owner !== r) {
    const home = own.sort((a, b) => tileDist(a.at, u.at, s.w) - tileDist(b.at, u.at, s.w))[0];
    if (home) {
      u.goal = home.at;
      walkToGoal(s, u, ev);
    }
  }
  if (cityAt(s, u.at)?.owner === r) u.fortified = true;
}
