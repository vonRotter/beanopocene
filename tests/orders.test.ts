// Walks that take their steps at the end of your turn, Scouts that explore by themselves, the news of a rival's wonder,
// and Gardeners that work near home.
import { describe, expect, it } from 'vitest';
import { danger, explore, exploreWay, GARDENER_REACH, gardenerJob, keepWorking, playTurn, rivalsAct, worldTurn, yourTurnEnds } from '../src/rules/ai';
import { declareWar } from '../src/rules/diplomacy';
import {
  addUnit, canStand, cityWork, endTurn, findPath, foundCity, foundProblem, met, migrate, newGame, pathTurns, waiting, walkToGoal, type TurnEvent,
} from '../src/rules/game';
import { neighbors, tileDist, within } from '../src/rules/hex';
import type { City, GameState } from '../src/rules/state';
import type { Unit } from '../src/rules/units';
import { WONDERS } from '../src/rules/wonders';

function fresh(seed = 2026): { s: GameState; c: City } {
  const s = newGame(seed, { leader: 'T', color: 0x4cc9f0 });
  s.finds = []; // (a walk stops at an old place: finds.test.ts)
  const c = foundCity(s, s.units.find((u) => u.owner === 0 && u.kind === 'seeder')!)!;
  return { s, c };
}

const scoutOf = (s: GameState): Unit => s.units.find((u) => u.owner === 0 && u.kind === 'scout')!;

/** A land tile the unit can walk to that takes at least `turns` turns. */
function farTile(s: GameState, u: Unit, turns: number): number {
  const j = s.tiles.map((_, i) => i).filter((i) => canStand(s, i) && tileDist(u.at, i, s.w) >= 3 * turns && tileDist(u.at, i, s.w) <= 3 * turns + 3)
    .find((i) => { const p = findPath(s, u, i); return !!p && pathTurns(s, u, p).at(-1)! >= turns; });
  expect(j).toBeDefined();
  return j!;
}

describe('walks over several turns', () => {
  it('take their steps at the end of your turn, so at the start of a turn you can still change them', () => {
    const { s } = fresh();
    const u = scoutOf(s);
    const to = farTile(s, u, 3);
    // you send it: it walks this turn's steps at once
    u.goal = to;
    walkToGoal(s, u);
    expect(u.moves).toBe(0);
    const afterFirst = u.at;
    // the end of your turn: it has no moves left, so it does not walk twice
    expect(yourTurnEnds(s).walks).toEqual([]);
    expect(u.at).toBe(afterFirst);
    worldTurn(s);
    // the start of the next turn: it stands where it stopped, with its moves, still on the way, and asks for nothing
    expect(u.at).toBe(afterFirst);
    expect(u.moves).toBeGreaterThan(0);
    expect(u.goal).toBe(to);
    expect(waiting(s)).not.toContain(u);
    // the end of this turn: it takes this turn's steps
    const { walks } = yourTurnEnds(s);
    expect(walks.map((w) => w.unit)).toEqual([u]);
    expect(walks[0].from).toBe(afterFirst);
    expect(walks[0].steps.at(-1)).toBe(u.at);
    expect(u.at).not.toBe(afterFirst);
    expect(u.moves).toBe(0);
  });

  it('can be changed or stopped at the start of a turn before any step is taken', () => {
    const { s } = fresh();
    const u = scoutOf(s);
    const to = farTile(s, u, 3);
    u.goal = to;
    walkToGoal(s, u);
    worldTurn(s);
    const here = u.at;
    // a new way: the end of the turn walks toward the new tile, not the old one
    const other = neighbors(here, s.w, s.h).find((j) => canStand(s, j) && tileDist(j, to, s.w) > tileDist(here, to, s.w));
    expect(other).toBeDefined();
    u.goal = other!;
    yourTurnEnds(s);
    expect(u.at).toBe(other);
    expect(u.goal).toBe(-1);
    // stopped: it waits for orders, and the end of the turn leaves it where it is
    worldTurn(s);
    u.goal = to;
    // Stop walking
    u.goal = -1;
    expect(waiting(s)).toContain(u);
    yourTurnEnds(s);
    expect(u.at).toBe(other);
  });

  it('playTurn walks your beans on before the rivals move', () => {
    const { s } = fresh();
    const u = scoutOf(s);
    const to = farTile(s, u, 2);
    u.goal = to;
    const from = u.at;
    playTurn(s);
    expect(u.at).not.toBe(from);
    for (let k = 0; k < 6 && u.goal >= 0; k++) playTurn(s);
    expect(u.at).toBe(to);
  });
});

describe('Scouts that explore by themselves', () => {
  it('are off at first; turned on, they never ask for orders and see more every turn', () => {
    const { s } = fresh();
    const u = scoutOf(s);
    expect(u.explore).toBeFalsy();
    expect(waiting(s)).toContain(u);
    u.explore = true;
    expect(waiting(s)).not.toContain(u);
    const seen = () => s.players[0].seen.filter(Boolean).length;
    const before = seen();
    const ev: TurnEvent[] = [];
    const walks = explore(s, 0, ev);
    expect(walks.length).toBe(1);
    expect(seen()).toBeGreaterThan(before);
    for (let k = 0; k < 5; k++) playTurn(s);
    expect(seen()).toBeGreaterThan(before + 20);
  });

  it('leave a walk you gave them alone', () => {
    const { s } = fresh();
    const u = scoutOf(s);
    u.explore = true;
    u.goal = farTile(s, u, 2);
    expect(explore(s)).toEqual([]);
  });

  it('keep away from enemy fighters and the land of a people at war with you', () => {
    const { s } = fresh();
    const u = scoutOf(s);
    declareWar(s, 2, true);
    // a Fava fighter two steps away, in sight
    const spot = within(u.at, 2, s.w, s.h).find((j) => tileDist(j, u.at, s.w) === 2 && canStand(s, j) && !s.units.some((o) => o.at === j))!;
    expect(spot).toBeDefined();
    addUnit(s, 2, 'stick', spot);
    const risky = danger(s, 0);
    for (const j of within(spot, 1, s.w, s.h)) expect(risky[j]).toBe(1);
    const fava = s.cities.find((c) => c.owner === 2)!;
    expect(risky[fava.at]).toBe(1);
    const way = exploreWay(s, u, risky);
    if (way) for (const j of way) expect(risky[j]).toBe(0);
  });

  it('stop, and say so, when there is nothing left they can reach', () => {
    const { s } = fresh();
    const u = scoutOf(s);
    s.players[0].seen.fill(1);
    u.explore = true;
    const ev: TurnEvent[] = [];
    expect(explore(s, 0, ev)).toEqual([]);
    expect(u.explore).toBe(false);
    expect(ev).toEqual([expect.objectContaining({ kind: 'explored', owner: 0, stop: 'done' })]);
    // and now it asks for orders again
    expect(waiting(s)).toContain(u);
  });

  it('stop, and say so, when they meet a people', () => {
    // everything is seen but the land around the Lima League: the Scout heads there, meets them, and stops
    let found = false;
    for (const seed of [2026, 7, 11, 21, 33]) {
      const { s } = fresh(seed);
      const u = scoutOf(s);
      const lima = s.units.filter((o) => o.owner === 1).map((o) => o.at).concat(s.cities.filter((c) => c.owner === 1).map((c) => c.at));
      const hide = new Set(lima.flatMap((at) => within(at, 3, s.w, s.h)));
      s.players[0].seen = s.players[0].seen.map((_, i) => (hide.has(i) ? 0 : 1));
      if (met(s, 0).includes(1)) continue;
      u.explore = true;
      const ev: TurnEvent[] = [];
      for (let k = 0; k < 40 && u.explore; k++) {
        explore(s, 0, ev);
        endTurn(s);
      }
      const stop = ev.find((e) => e.kind === 'explored');
      if (stop?.stop !== 'met') continue;
      expect(stop.other).toBe(1);
      expect(met(s, 0)).toContain(1);
      expect(u.explore).toBe(false);
      found = true;
      break;
    }
    expect(found).toBe(true);
  });

  it('load from an older save with exploring off', () => {
    const { s } = fresh();
    const old = JSON.parse(JSON.stringify(s));
    for (const u of old.units) delete u.explore;
    const m = migrate(old)!;
    expect(m.units.find((u) => u.kind === 'scout')!.explore).toBeFalsy();
    expect(playTurn(m)).toBeTruthy();
  });
});

describe('a rival\'s wonder', () => {
  it('names your cities that were building it too', () => {
    const { s, c } = fresh();
    for (const p of s.players) p.known.push('fire', 'stone', 'wheel', 'bronze');
    const fava = s.cities.find((x) => x.owner === 2)!;
    c.build = 'pod';
    c.work = 40;
    fava.build = 'pod';
    fava.work = WONDERS.pod.cost;
    const ev = endTurn(s);
    const done = ev.find((e) => e.kind === 'wonder')!;
    expect(done).toMatchObject({ owner: 2, wonder: 'pod', city: fava.id, lost: [c.id] });
    expect(c.build).toBeNull();
    expect(c.work).toBeGreaterThanOrEqual(40);
  });

  it('is announced when a rival starts one, not only the World Garden', () => {
    const { s } = fresh();
    const started: TurnEvent[] = [];
    for (let k = 0; k < 120; k++) for (const e of playTurn(s)) if (e.kind === 'wonderStarted') started.push(e);
    expect(started.some((e) => e.wonder !== 'garden')).toBe(true);
    for (const e of started) expect(s.cities.some((c) => c.id === e.city)).toBe(true);
  });
});

describe('Gardeners work near home', () => {
  /** Two cities of yours far apart: every field of the first is farmed, the second has fields to farm. */
  function twoCities(): { s: GameState; c: City; far: City } {
    const { s, c } = fresh(11);
    s.players[0].known.push('farming');
    s.health = 100;
    const site = s.tiles.map((_, i) => i).filter((i) => tileDist(i, c.at, s.w) >= 9 && tileDist(i, c.at, s.w) <= 12)
      .find((i) => { const sd = addUnit(s, 0, 'seeder', i); const ok = !foundProblem(s, sd) && !!findPath(s, sd, c.at); s.units.pop(); return ok; });
    expect(site).toBeDefined();
    const far = foundCity(s, addUnit(s, 0, 'seeder', site!))!;
    far.size = 3;
    for (const j of cityWork(s, c).tiles) s.tiles[j].imp = 'farm';
    for (const j of cityWork(s, far).tiles) if (s.tiles[j].t !== 'forest' && s.tiles[j].t !== 'hills') { s.tiles[j].t = 'meadow'; s.tiles[j].imp = null; }
    return { s, c, far };
  }

  it('never walk across the map for a job: with nothing useful nearby they wait', () => {
    const { s, c } = twoCities();
    const g = addUnit(s, 0, 'gardener', c.at);
    expect(gardenerJob(s, g)).toBeNull();
    for (let k = 0; k < 5; k++) playTurn(s);
    expect(tileDist(g.at, c.at, s.w)).toBeLessThanOrEqual(1);
    expect(g.job).toBeNull();
    // still keeps working, and still asks for nothing
    expect(g.keep).toBe(true);
    expect(waiting(s)).not.toContain(g);
  });

  it('near the other city, they find its fields, the nearest first', () => {
    const { s, far } = twoCities();
    const g = addUnit(s, 0, 'gardener', far.at);
    const job = gardenerJob(s, g)!;
    expect(job).not.toBeNull();
    const fields = cityWork(s, far).tiles.filter((j) => s.tiles[j].t === 'meadow');
    expect(tileDist(job.at, g.at, s.w)).toBe(Math.min(...fields.map((j) => tileDist(j, g.at, s.w))));
    keepWorking(s);
    expect(g.job !== null || g.goal === job.at).toBe(true);
  });

  it('the rivals\' Gardeners too', () => {
    for (const seed of [2026, 11, 7]) {
      const s = newGame(seed, { leader: 'T', color: 0x4cc9f0 });
      foundCity(s, s.units.find((u) => u.owner === 0 && u.kind === 'seeder')!);
      for (const p of s.players) p.known.push('farming', 'fire', 'stone', 'wheel');
      const gs: { g: Unit; from: number }[] = [];
      for (let k = 0; k < 60; k++) {
        for (const g of s.units.filter((u) => u.kind === 'gardener' && u.owner > 0 && !u.job)) if (!gs.some((x) => x.g === g)) gs.push({ g, from: g.at });
        rivalsAct(s);
        for (const x of [...gs]) {
          if (!x.g.job) continue;
          // a job it chose is near where it was when it became free
          expect(tileDist(x.from, x.g.at, s.w)).toBeLessThanOrEqual(GARDENER_REACH + 2);
          gs.splice(gs.indexOf(x), 1);
        }
        endTurn(s);
      }
    }
  });
});
