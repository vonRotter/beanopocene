// The rivals' thinking (docs/design.md, "Diplomacy (simple)"). Each rival, every turn: what it thinks of you (peace,
// war, offers), what its cities build, and what its units do. Lady Lima's people are builders, slow to war; Old Fava's
// people spread fast and take chances. The rivals see only what they have seen, and they keep the peace with each
// other. They have the same rules as you: no extra work, ideas, or units.

import { landOwners } from './borders';
import type { BuildingKind } from './buildings';
import { defenderAt, fight, inRange, isFighter, isThrow, winChance } from './combat';
import { addMood, atWar, declareWar, power, remember, stance } from './diplomacy';
import {
  buildOptions, canStand, cityAt, cityWork, CITY_GAP, endTurn, findPath, foundCity, isUnit, turnsToBuild, jobProblem, met, reveal, startJob, walkToGoal,
  type TurnEvent,
} from './game';
import { neighbors, tileDist, within } from './hex';
import { roll } from './rng';
import type { BuildId, City, GameState } from './state';
import { tileYield } from './terrain';
import { UNITS, type Unit, type UnitKind } from './units';
import { isWonder, type WonderKind } from './wonders';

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
  /** Buildings and wonders, most wanted first. */
  builds: (BuildingKind | WonderKind)[];
  /** Cares for the planet: plants forests, offers a Green Pact. */
  green: boolean;
}

const MINDS: Record<number, Mind> = {
  1: { cities: 5, warMood: -6, bold: 0, odds: 0.6, peace: 0.15, green: true,
    builds: ['granary', 'library', 'storytree', 'park', 'workshop', 'walls', 'vault', 'windsun', 'recycler', 'garden', 'factory'] },
  2: { cities: 6, warMood: -4, bold: 0.03, odds: 0.4, peace: 0.06, green: false,
    builds: ['workshop', 'walls', 'pod', 'factory', 'clockwork', 'granary', 'library', 'lantern', 'windsun', 'park', 'recycler'] },
};
const mind = (r: number): Mind => MINDS[r] ?? MINDS[2];

/** One whole turn: the rivals act, then the world moves on (cities, research, work). */
export function playTurn(s: GameState): TurnEvent[] {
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
    for (const c of s.cities.filter((x) => x.owner === p.id)) {
      if (!c.build) {
        c.build = chooseBuild(s, c);
        // everyone hears when someone starts the World Garden: it can win the game
        if (c.build === 'garden') ev.push({ kind: 'wonderStarted', city: c.id, owner: p.id, wonder: 'garden' });
      }
      if (!c.build) c.work = Math.min(c.work, 60);
    }
    for (const u of s.units.filter((x) => x.owner === p.id)) {
      if (!s.units.includes(u) || u.moves <= 1e-6 || u.job) continue;
      if (u.kind === 'seeder') actSeeder(s, u, ev);
      else if (u.kind === 'scout') actScout(s, u, ev);
      else if (u.kind === 'gardener') actGardener(s, u, ev);
      else if (isFighter(u)) actFighter(s, u, ev);
    }
  }
  return ev;
}

// ---------------------------------------------------------------- what it thinks of you

/** Peoples that have met know where each other's capital is (both ways, the same for you and the rivals). */
export function introduce(s: GameState, r: number): void {
  if (!met(s, r).includes(0) && !met(s, 0).includes(r)) return;
  for (const [who, of] of [[r, 0], [0, r]]) {
    const cap = s.cities.find((c) => c.owner === of && c.capital && c.orig === of) ?? s.cities.find((c) => c.owner === of);
    if (cap) reveal(s, who, cap.at, 1);
  }
}

function think(s: GameState, r: number, ev: TurnEvent[]): void {
  const d = stance(s, r), m = mind(r);
  if (!s.players[0].alive || !met(s, r).includes(0)) return;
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
    // a war for being stronger comes with a threat first, and only if it is still stronger some turns later.
    // A Green Pact holds that back: only real anger breaks it.
    const stronger = !d.pact && s.turn >= 40 && power(s, r) >= 1.5 * power(s, 0);
    const threatened = d.notes.some((n) => n.key === 'threat' && s.turn - n.turn >= 8 && s.turn - n.turn <= 20);
    if (stronger && !threatened && !d.notes.some((n) => n.key === 'threat' && s.turn - n.turn <= 20) && roll(s) < m.bold) {
      remember(s, r, 'threat');
      ev.push({ kind: 'threat', city: -1, owner: r });
    }
    if ((d.mood <= m.warMood || (stronger && threatened)) && s.turn - d.since >= 10) {
      declareWar(s, r, false);
      ev.push({ kind: 'war', city: -1, owner: r });
    } else if (!d.pact && s.turn - d.asked >= 25 && s.turn >= 30 && d.notes.filter((n) => n.key === 'pactNo').length < 2) {
      // a Green Pact: the Lima League offers one to a friend once the planet starts to suffer; the Fava Folk only
      // when the haze is plain to see. Told no twice, it stops asking (you can still ask).
      const willing = m.green ? d.mood >= 1 && s.health < 95 : s.health < 50 && d.mood >= 0;
      if (willing) {
        d.asked = s.turn;
        ev.push({ kind: 'pactOffer', city: -1, owner: r });
      }
    }
  } else if (s.turn - d.since >= 8 && s.turn - d.asked >= 10) {
    const losing = power(s, r) < 0.8 * power(s, 0) || !s.cities.some((c) => c.owner === r && c.orig === r && c.capital);
    if (losing || roll(s) < m.peace) {
      d.asked = s.turn;
      ev.push({ kind: 'peaceOffer', city: -1, owner: r });
    }
  }
}

// ---------------------------------------------------------------- cities

function bestFighter(opts: BuildId[], role: 'attack' | 'defense'): UnitKind | null {
  const k = opts.filter((o): o is UnitKind => isUnit(o) && !UNITS[o].civil)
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
  const fighters = [...mine.filter(isFighter), ...s.cities.filter((x) => x.owner === r && x.build && isUnit(x.build) && !UNITS[x.build].civil)];
  const n = s.cities.filter((x) => x.owner === r).length;
  const war = atWar(s, r, 0);
  // never more fighters than it needs: no crowds
  const cap = fighterCap(s, r);
  const opts = buildOptions(s, c);
  const here = fighters.filter((u) => u.at === c.at).length;
  if (here < guardsFor(c) && fighters.length < cap) return bestFighter(opts, 'defense');
  if (war && fighters.length < cap) return bestFighter(opts, 'attack');
  const seeders = mine.filter((u) => u.kind === 'seeder').length;
  if (c.size >= 2 && seeders === 0 && n < m.cities && siteFor(s, r, c.at) >= 0) return 'seeder';
  const gardeners = mine.filter((u) => u.kind === 'gardener').length;
  if (opts.includes('gardener') && gardeners < Math.ceil(n / 2)) return 'gardener';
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

// ---------------------------------------------------------------- seeders

function siteValue(s: GameState, j: number): number {
  let v = 0;
  for (const k of within(j, 1, s.w, s.h)) {
    const y = tileYield(s.tiles[k]);
    v += y.food * 1.5 + y.work + y.ideas * 0.5;
  }
  return v + (s.tiles[j].river ? 1.5 : 0);
}

function siteOk(s: GameState, r: number, j: number, land: Int32Array): boolean {
  if (!canStand(s, j) || s.tiles[j].t === 'marsh') return false;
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

function actGardener(s: GameState, u: Unit, ev: TurnEvent[]): void {
  const r = u.owner;
  const busy = new Set(s.units.filter((o) => o !== u && o.kind === 'gardener').flatMap((o) => [o.at, o.goal]));
  const land = landOwners(s);
  let best = -1, bd = Infinity;
  for (const c of s.cities.filter((x) => x.owner === r)) {
    for (const j of cityWork(s, c, land).tiles) {
      if (busy.has(j) || !workAt(s, u, j)) continue;
      const d = tileDist(u.at, j, s.w);
      if (d < bd) {
        bd = d;
        best = j;
      }
    }
  }
  if (best < 0 && mind(r).green && s.health < 90) {
    // nothing to farm or mine: plant a forest on land no city works
    const worked = new Set(s.cities.flatMap((c) => [c.at, ...cityWork(s, c, land).tiles]));
    const spot = within(u.at, 6, s.w, s.h)
      .filter((j) => land[j] === r && !worked.has(j) && !busy.has(j) && (s.tiles[j].t === 'meadow' || s.tiles[j].t === 'plains'))
      .sort((a, b) => tileDist(u.at, a, s.w) - tileDist(u.at, b, s.w))[0];
    if (spot !== undefined) {
      if (u.at !== spot) {
        u.goal = spot;
        walkToGoal(s, u, ev);
      }
      if (u.at === spot) startJob(s, u, 'plant');
      return;
    }
  }
  if (best < 0) {
    // nothing to do: wait at home
    const home = s.cities.filter((c) => c.owner === r).sort((a, b) => tileDist(a.at, u.at, s.w) - tileDist(b.at, u.at, s.w))[0];
    if (home && home.at !== u.at) {
      u.goal = home.at;
      walkToGoal(s, u, ev);
    }
    return;
  }
  if (u.at !== best) {
    u.goal = best;
    walkToGoal(s, u, ev);
  }
  if (u.at === best) {
    const w = workAt(s, u, best);
    if (w) startJob(s, u, w);
  }
}

// ---------------------------------------------------------------- fighters

function actFighter(s: GameState, u: Unit, ev: TurnEvent[]): void {
  const r = u.owner, m = mind(r);
  const own = s.cities.filter((c) => c.owner === r);
  const guards = (c: City) => s.units.filter((o) => o.owner === r && isFighter(o) && o.at === c.at).length;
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
