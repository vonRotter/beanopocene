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
  passengers, retireFactory, reveal, startJob, step, turnsToBuild, upgrade, walkToGoal, type TurnEvent,
} from './game';
import type { ProjectKind } from './projects';
import { neighbors, tileDist, within } from './hex';
import { roll } from './rng';
import type { BuildId, City, GameState, ThreatWhy } from './state';
import { available, jobUnlocked, TECH_IDS, TECHS, type Job, type TechId } from './techs';
import { tileYield } from './terrain';
import { isBoat, UNITS, type Unit, type UnitKind } from './units';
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
  builds: (BuildingKind | WonderKind | ProjectKind)[];
  /** Cares for the planet: plants forests, offers a Green Pact, retires a Factory while its World Garden waits. */
  green: boolean;
}

const MINDS: Record<number, Mind> = {
  1: { cities: 5, warMood: -6, bold: 0, odds: 0.6, peace: 0.15, green: true,
    builds: ['granary', 'library', 'storytree', 'park', 'workshop', 'walls', 'vault', 'riverclean', 'windsun', 'seeddrones', 'sunroofs', 'recycler',
      'smokecatch', 'garden', 'factory'] },
  2: { cities: 6, warMood: -4, bold: 0.03, odds: 0.4, peace: 0.06, green: false,
    builds: ['workshop', 'walls', 'pod', 'factory', 'clockwork', 'granary', 'library', 'lantern', 'windsun', 'park', 'recycler', 'riverclean'] },
};
const mind = (r: number): Mind => MINDS[r] ?? MINDS[2];

/** One whole turn: the rivals act, your Gardeners that keep working pick their next job, then the world moves on
 * (cities, research, work). */
export function playTurn(s: GameState): TurnEvent[] {
  const ev = rivalsAct(s);
  for (const p of s.players) if (p.human && p.alive) ev.push(...keepWorking(s, p.id));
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
      if (!c.build) {
        c.build = chooseBuild(s, c);
        // everyone hears when someone starts the World Garden: it can win the game
        if (c.build === 'garden') ev.push({ kind: 'wonderStarted', city: c.id, owner: p.id, wonder: 'garden' });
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
  const target = s.cities.filter((c) => c.owner === 0 && seen[c.at]).sort((a, b) => tileDist(a.at, home.at, s.w) - tileDist(b.at, home.at, s.w))[0] ?? null;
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

// ---------------------------------------------------------------- what it thinks of you

/** Peoples that have met know where each other's capital is (both ways, the same for you and the rivals). */
export function introduce(s: GameState, r: number): void {
  if (!met(s, r).includes(0) && !met(s, 0).includes(r)) return;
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
  return { army: army(s, r), guard, hungry: mind(r).bold > 0 && s.turn >= 30 && hungry(s, r) };
}

/** How much stronger than your guard near its border its army must be, for each reason to threaten (and then to go
 * to war): half again for "you look weak", a quarter when it has no land or you said no to it. */
export const THREAT_EDGE: Record<ThreatWhy, number> = { weak: 1.5, land: 1.25, no: 1.25 };
/** Each turn the reason holds, the chance it threatens: its boldness, twice over. */
const threatChance = (m: Mind): number => 2 * m.bold;

/** Does the reason for a threat hold now? */
export function threatHolds(k: Sense, why: ThreatWhy): boolean {
  if (k.guard === null || k.army < THREAT_EDGE[why] * k.guard) return false;
  return why !== 'land' || k.hungry;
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
      const why: ThreatWhy | null = threatHolds(k, 'land') ? 'land' : threatHolds(k, 'weak') ? 'weak' : null;
      if (why && roll(s) < threatChance(m)) {
        d.threat = { turn: s.turn, why };
        remember(s, r, why === 'land' ? 'threatLand' : 'threat');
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
  2: { stone: 1, bronze: 3, iron: 1, steam: 3, factories: 2, rails: 1, windsun: 3 },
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

/**
 * A Gardener's next job: a farm or a mine on a tile its cities work (nearest first). Then, for a rival that cares while
 * the planet is not fresh, a forest on land no city works. Your Gardeners that keep working (keepWorking) also build
 * roads between your cities and plant forests a step away from your cities; they never clear a forest.
 */
function actGardener(s: GameState, u: Unit, ev: TurnEvent[]): void {
  const r = u.owner, human = s.players[r].human;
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
  if (best < 0 && human && jobUnlocked(s.players[r].known, 'road')) {
    // nothing to farm or mine: a road between your cities
    const road = roadSpots(s, r, land).filter((j) => !busy.has(j)).sort((a, b) => tileDist(u.at, a, s.w) - tileDist(u.at, b, s.w) || a - b)
      .find((j) => j === u.at || findPath(s, u, j));
    if (road !== undefined) return goWork(s, u, road, 'road', ev);
  }
  if (best < 0 && (human || mind(r).green) && s.health < 90) {
    // nothing to farm or mine: plant a forest on land no city works (yours: not right next to a city, its future fields)
    const worked = new Set(s.cities.flatMap((c) => [c.at, ...cityWork(s, c, land).tiles]));
    const near = (j: number) => s.cities.some((c) => c.owner === r && tileDist(c.at, j, s.w) <= 1);
    const spot = within(u.at, 6, s.w, s.h)
      .filter((j) => land[j] === r && !worked.has(j) && !busy.has(j) && (s.tiles[j].t === 'meadow' || s.tiles[j].t === 'plains') && !(human && near(j)))
      .sort((a, b) => tileDist(u.at, a, s.w) - tileDist(u.at, b, s.w))[0];
    if (spot !== undefined) return goWork(s, u, spot, 'plant', ev);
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
