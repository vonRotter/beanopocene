// Old places, giants, great places (src/rules/finds.ts), and veterans (src/rules/vets.ts).
import { describe, expect, it } from 'vitest';
import { exploreWay, playTurn, yourTurnEnds } from '../src/rules/ai';
import { defenseOf, fight, winChance } from '../src/rules/combat';
import { declareWar } from '../src/rules/diplomacy';
import {
  FIND_IDEAS, FIND_WORK, findAt, giantChance, HOARD, needsCity, openFind, PLACES, SIGHT_IDEAS, STORE_FORESTS, unseenFinds, wakeGiant, type Find, type FindKind,
} from '../src/rules/finds';
import {
  addUnit, canStand, cityTileYield, endTurn, foundCity, foundProblem, jobProblem, maxMoves, migrate, newGame, step, upgrade, walkToGoal, type TurnEvent,
} from '../src/rules/game';
import { neighbors, tileDist } from '../src/rules/hex';
import { generate } from '../src/rules/mapgen';
import type { City, GameState } from '../src/rules/state';
import { PLACE } from '../src/rules/terrain';
import type { Unit } from '../src/rules/units';
import { attackOf, learnSkill, picksOf, starsOf } from '../src/rules/vets';
import { WORLDS } from '../src/rules/worlds';

const SEEDS = Array.from({ length: 60 }, (_, k) => k + 1);
const start = (seed = 5): { s: GameState; c: City } => {
  const s = newGame(seed, { leader: 'T', color: 1 });
  return { s, c: foundCity(s, s.units.find((u) => u.owner === 0 && u.kind === 'seeder')!)! };
};
const scout = (s: GameState): Unit => s.units.find((u) => u.owner === 0 && u.kind === 'scout')!;
/** An old place of this kind with your unit standing on it. */
const at = (s: GameState, kind: FindKind, u: Unit): Find => {
  let f = s.finds!.find((x) => x.kind === kind && x.by < 0);
  if (!f) { f = { ...s.finds!.find((x) => x.kind !== 'den')!, kind, by: -1 }; s.finds!.push(f); }
  u.at = f.at;
  s.players[u.owner].seen[f.at] = 1;
  u.moves = 3;
  return f;
};

describe('what a new map holds', () => {
  it('has old places in every part of the world, giants between the peoples, and three great places, all apart', () => {
    for (const world of WORLDS) for (const seed of SEEDS) {
      const s = newGame(seed, { leader: 'T', color: 1 }, 'normal', false, world);
      const all = [...s.finds!, ...s.sights!];
      const old = s.finds!.filter((f) => f.kind !== 'den');
      expect(old.length).toBeGreaterThanOrEqual(5);
      expect(s.sights!.length).toBe(PLACES);
      expect(new Set(s.sights!.map((g) => g.id)).size).toBe(PLACES);
      for (const o of all) {
        expect(canStand(s, o.at)).toBe(true);
        for (const h of s.starts) expect(tileDist(h, o.at, s.w)).toBeGreaterThanOrEqual(4);
        for (const p of all) if (p !== o) expect(tileDist(p.at, o.at, s.w)).toBeGreaterThanOrEqual(3);
      }
      for (const g of s.sights!) expect(s.tiles[g.at].place).toBe(g.id);
    }
  });

  it('gives every people about as much to find, over many maps', () => {
    const near = [0, 0, 0];
    for (const world of WORLDS) for (const seed of SEEDS) {
      const s = newGame(seed, { leader: 'T', color: 1 }, 'normal', false, world);
      for (const f of s.finds!.filter((x) => x.kind !== 'den')) {
        const d = s.starts.map((h) => tileDist(h, f.at, s.w));
        near[d.indexOf(Math.min(...d))]++;
      }
    }
    expect(Math.max(...near), near.join(' ')).toBeLessThan(Math.min(...near) * 1.2);
  });

  it('leaves the land of a seed as it was, and a save from before goes on without them', () => {
    const { s } = start(42);
    const land = generate(42).tiles;
    s.tiles.forEach((t, i) => expect(t.t).toBe(land[i].t));
    const old = JSON.parse(JSON.stringify(s)) as GameState;
    delete old.finds;
    delete old.sights;
    for (const t of old.tiles) delete t.place;
    const back = migrate(old)!;
    for (let k = 0; k < 30; k++) playTurn(back);
    expect(back.turn).toBe(31);
  });
});

describe('old places', () => {
  it('stop your walk and wait for you to choose; one left for later is only walked past', () => {
    const { s } = start();
    const u = scout(s), f = s.finds!.find((x) => x.kind !== 'den' && neighbors(x.at, s.w, s.h).filter((j) => canStand(s, j)).length >= 2)!;
    const [from, to] = neighbors(f.at, s.w, s.h).filter((j) => canStand(s, j));
    u.at = from;
    u.moves = 3;
    const ev: TurnEvent[] = [];
    expect(step(s, u, f.at, ev)).toBe(true);
    expect(ev).toContainEqual(expect.objectContaining({ kind: 'find', at: f.at, who: u.id, find: f.kind }));
    expect(f.by).toBe(-1);
    f.left = true;
    u.at = from;
    u.moves = 3;
    u.goal = to;
    const again: TurnEvent[] = [];
    step(s, u, f.at, again);
    expect(again.filter((e) => e.kind === 'find')).toEqual([]);
    expect(u.goal).toBe(to);
    // sent there on purpose, it asks again
    u.at = from;
    u.moves = 3;
    u.goal = f.at;
    walkToGoal(s, u, again);
    expect(again.some((e) => e.kind === 'find')).toBe(true);
  });

  it('give what each use says, once', () => {
    const { s, c } = start();
    const u = scout(s), me = s.players[0];
    let f = at(s, 'library', u);
    openFind(s, u, f, 'a');
    expect(me.ideas).toBe(FIND_IDEAS);
    expect(f.by).toBe(0);
    openFind(s, u, f, 'a');
    expect(me.ideas).toBe(FIND_IDEAS);
    f = at(s, 'library', u);
    f.by = -1;
    openFind(s, u, f, 'b');
    expect(c.work).toBe(FIND_WORK);
    openFind(s, u, at(s, 'store', u), 'a');
    expect(c.size).toBe(2);
    const forests = () => s.tiles.filter((t) => t.t === 'forest').length;
    const n = forests();
    s.health = 90;
    const spots = openFind(s, u, at(s, 'store', u), 'b');
    expect(forests()).toBe(n + spots.length);
    expect(spots.length).toBeLessThanOrEqual(STORE_FORESTS);
    expect(s.health).toBe(92);
    const next = unseenFinds(s, 0, at(s, 'tower', u).at);
    openFind(s, u, at(s, 'tower', u), 'b');
    for (const i of next) expect(me.seen[i]).toBe(1);
    openFind(s, u, at(s, 'camp', u), 'a');
    openFind(s, u, at(s, 'beetles', u), 'a');
    expect(s.units.filter((x) => x.owner === 0).map((x) => x.kind)).toEqual(expect.arrayContaining(['seeder', 'rider']));
  });

  it('cannot bring anything home while there is no home, and no city is founded on top of one', () => {
    const s = newGame(5, { leader: 'T', color: 1 });
    const f = at(s, 'library', scout(s));
    expect(needsCity(s, 0, f, 'b')).toBe(true);
    openFind(s, scout(s), f, 'b');
    expect(f.by).toBe(-1);
    const seeder = s.units.find((u) => u.owner === 0 && u.kind === 'seeder')!;
    seeder.at = f.at;
    expect(foundProblem(s, seeder)).toBe('onFind');
    seeder.at = s.sights![0].at;
    expect(foundProblem(s, seeder)).toBe('onPlace');
  });

  it('draw a Scout that explores, and the rivals open what they reach', () => {
    let drawn = 0, rivals = 0;
    for (const seed of SEEDS.slice(0, 20)) {
      const { s } = start(seed);
      const u = scout(s);
      u.explore = true;
      for (let k = 0; k < 25; k++) {
        const way = exploreWay(s, u);
        const known = s.finds!.filter((f) => f.by < 0 && !f.left && f.kind !== 'den' && s.players[0].seen[f.at]);
        if (way && known.some((f) => f.at === way.at(-1))) drawn++;
        const ev = yourTurnEnds(s).ev.find((e) => e.kind === 'find');
        if (ev) {
          expect(u.explore).toBe(true);
          const f = findAt(s, ev.at!)!;
          if (f.kind === 'den') f.left = true;
          else openFind(s, u, f, 'a');
        }
        endTurn(s);
      }
      const t = start(seed).s;
      for (let k = 0; k < 40; k++) playTurn(t);
      rivals += t.finds!.filter((f) => f.by > 0).length;
      expect(t.finds!.filter((f) => f.by > 0 && f.kind === 'den')).toEqual([]);
    }
    expect(drawn).toBeGreaterThan(10);
    expect(rivals).toBeGreaterThan(40);
  });
});

describe('giants', () => {
  it('wake only for fighters, and the odds shown are the odds', () => {
    const { s } = start();
    const f = at(s, 'den', scout(s));
    expect(wakeGiant(s, scout(s), f)).toBe(null);
    let won = 0, told = 0;
    for (let k = 0; k < 4000; k++) {
      const u = addUnit(s, 0, k % 2 ? 'slinger' : 'stick', f.at);
      f.by = -1;
      f.hp = 10;
      told += giantChance(u, f);
      if (wakeGiant(s, u, f)) won++;
      s.units = s.units.filter((x) => x !== u);
    }
    expect(Math.abs(won - told) / 4000).toBeLessThan(0.03);
    // a first Stick-bean can try its luck, but should think twice
    expect(giantChance(addUnit(s, 0, 'stick', f.at), { ...f, hp: 10 })).toBeLessThan(0.35);
  });

  it('send a loser home unhurt but tired, and are more tired themselves for a few turns', () => {
    const { s, c } = start();
    const f = s.finds!.find((x) => x.kind === 'den')!;
    let lost: Unit | null = null;
    while (!lost) {
      f.by = -1;
      f.hp = 10;
      const u = addUnit(s, 0, 'stick', f.at);
      if (wakeGiant(s, u, f) === false && f.hp! < 10) lost = u;
    }
    expect(lost.at).toBe(c.at);
    expect(lost.hp).toBe(1);
    const hp = f.hp!;
    endTurn(s);
    expect(f.hp).toBe(Math.min(10, hp + 1));
  });

  it('leave a hoard, and a star', () => {
    const { s, c } = start();
    const f = s.finds!.find((x) => x.kind === 'den')!, u = addUnit(s, 0, 'rover', f.at);
    f.hp = 1;
    const work = c.work, ideas = s.players[0].ideas;
    while (!wakeGiant(s, u, f)) Object.assign(u, { at: f.at, moves: 1, hp: 10 });
    expect(c.work).toBe(work + HOARD.work);
    expect(s.players[0].ideas).toBe(ideas + HOARD.ideas);
    expect(starsOf(u)).toBe(1);
    expect(u.name).toBeTruthy();
  });
});

describe('great places', () => {
  it('give ideas to the first people that sees them, and tell you once', () => {
    const { s } = start();
    const [g, h] = s.sights!;
    for (const p of s.players) { p.seen[g.at] = 0; p.seen[h.at] = 0; }
    g.by = h.by = -1;
    s.players[1].seen[h.at] = 1;
    endTurn(s);
    expect(h.by).toBe(1);
    const before = s.players[0].ideas;
    s.players[0].seen[g.at] = s.players[0].seen[h.at] = 1;
    s.cities = s.cities.filter((c) => c.owner !== 0); // (no ideas from the city this turn)
    addUnit(s, 0, 'seeder', scout(s).at);
    const ev = endTurn(s).filter((e) => e.kind === 'sight' && (e.at === g.at || e.at === h.at));
    expect(ev.map((e) => e.other).sort()).toEqual([0, 1]);
    expect(s.players[0].ideas).toBe(before + SIGHT_IDEAS);
    expect(endTurn(s).filter((e) => e.kind === 'sight')).toEqual([]);
  });

  it('give more to the city that works them, half on a sick planet, and nothing is built on them', () => {
    const { s } = start();
    const g = s.sights![0], gift = PLACE[g.id];
    const sum = (y: { food: number; work: number; ideas: number }) => y.food + y.work + y.ideas;
    const well = sum(cityTileYield(s, 0, g.at));
    s.health = 40;
    expect(well - sum(cityTileYield(s, 0, g.at))).toBe(sum(gift) / 2);
    s.players[0].known.push('farming', 'bronze', 'wheel');
    const u = addUnit(s, 0, 'gardener', g.at);
    for (const j of ['farm', 'mine', 'plant', 'clear'] as const) expect(['onPlace', 'notKnown']).toContain(jobProblem(s, u, j));
  });
});

describe('veterans', () => {
  /** A fight your unit is sure to win. */
  const win = (s: GameState, u: Unit): void => {
    const spot = s.tiles.findIndex((t, i) => t.t !== 'forest' && canStand(s, i) && neighbors(i, s.w, s.h).some((j) => canStand(s, j)) && !s.units.some((o) => o.at === i) && !s.cities.some((c) => tileDist(c.at, i, s.w) < 3));
    const to = neighbors(spot, s.w, s.h).find((j) => canStand(s, j))!;
    Object.assign(u, { at: spot, moves: 1, hp: 10 });
    const foe = addUnit(s, 2, 'stick', to);
    foe.hp = 1;
    let f = null;
    while (!f?.won) { Object.assign(u, { moves: 1, hp: 10 }); foe.hp = 1; f = fight(s, u, to); }
  };

  it('earn a star with the first win and the third, and choose something new each time', () => {
    const { s } = start();
    declareWar(s, 2, true);
    const u = addUnit(s, 0, 'rover', 0);
    win(s, u);
    expect([starsOf(u), picksOf(u)]).toEqual([1, 1]);
    expect(learnSkill(u, 'bold')).toBe(true);
    expect(learnSkill(u, 'steady')).toBe(false);
    win(s, u);
    expect(picksOf(u)).toBe(0);
    win(s, u);
    expect(learnSkill(u, 'bold')).toBe(false);
    expect(learnSkill(u, 'quick')).toBe(true);
    win(s, u);
    expect(picksOf(u)).toBe(0);
  });

  it('are better at it, in the odds you are shown too', () => {
    const { s } = start();
    declareWar(s, 2, true);
    const a = addUnit(s, 0, 'stick', 0), here = scout(s).at, to = neighbors(here, s.w, s.h).find((j) => canStand(s, j))!;
    a.at = here;
    const foe = addUnit(s, 2, 'stick', to), plain = winChance(s, a, to), guard = defenseOf(s, a), moves = maxMoves(s, a);
    a.wins = 3;
    learnSkill(a, 'bold');
    expect(attackOf(a)).toBe(2.5);
    expect(winChance(s, a, to)).toBeGreaterThan(plain);
    a.skills = ['steady', 'quick'];
    expect(defenseOf(s, a)).toBeCloseTo(guard * 1.25);
    expect(maxMoves(s, a)).toBe(moves + 1);
    s.units = s.units.filter((x) => x !== foe);
    // a healer looks after itself and its friends
    const friend = addUnit(s, 0, 'stick', here);
    a.skills = ['healer'];
    a.hp = friend.hp = 2;
    endTurn(s);
    expect([a.hp, friend.hp]).toEqual([5, 5]);
  });

  it('keep their name and their star when they are upgraded, and the rivals\' beans earn theirs too', () => {
    const { s, c } = start();
    declareWar(s, 2, true);
    const u = addUnit(s, 0, 'stick', c.at);
    Object.assign(u, { wins: 1, name: 'Moss', skills: ['steady'] });
    s.players[0].known.push('bronze', 'masonry', 'writing', 'farming', 'fire', 'steam', 'medicine');
    c.work = 200;
    if (upgrade(s, u)) expect(u.kind).not.toBe('stick');
    expect([u.name, starsOf(u)]).toEqual(['Moss', 1]);
    const foe = addUnit(s, 2, 'rover', 0);
    const spot = scout(s).at, to = neighbors(spot, s.w, s.h).find((j) => canStand(s, j) && j !== c.at)!;
    foe.at = to;
    const mine = addUnit(s, 0, 'stick', spot);
    mine.hp = 1;
    s.units = s.units.filter((x) => x.at !== spot || x === mine);
    let f = null;
    while (!f?.won) { Object.assign(foe, { moves: 1, hp: 10 }); mine.hp = 1; f = fight(s, foe, spot); if (!f) break; }
    expect(foe.skills).toEqual(['bold']);
  });
});
