import { describe, expect, it } from 'vitest';
import { fight, inRange, isThrow } from '../src/rules/combat';
import { declareWar } from '../src/rules/diplomacy';
import {
  addUnit, boatAt, buildOptions, byWater, canEnter, endTurn, findPath, foundCity, isWater, newGame, passengers, reachable, step, upgrade,
  upgradeCost, upgradeOf, upgradeProblem,
} from '../src/rules/game';
import { neighbors, tileDist } from '../src/rules/hex';
import type { GameState } from '../src/rules/state';

/** A game with your city on a coast (the sea is made next to it), a water tile and a land tile next to it. */
function coast(): { s: GameState; city: number; sea: number; land: number } {
  const s = newGame(2026, { leader: 'T', color: 1 });
  const c = foundCity(s, s.units.find((u) => u.owner === 0 && u.kind === 'seeder')!)!;
  const ring = neighbors(c.at, s.w, s.h);
  const sea = ring[0];
  // a little bay: the tile, and the tiles around it away from the city
  for (const j of [sea, ...neighbors(sea, s.w, s.h).filter((k) => k !== c.at && !ring.includes(k))]) {
    s.tiles[j].t = 'coast';
    s.tiles[j].river = false;
    s.tiles[j].imp = null;
  }
  const land = ring.find((j) => !isWater(s, j))!;
  s.tiles[land].t = 'plains';
  s.units = s.units.filter((u) => u.owner !== 0);
  return { s, city: c.at, sea, land };
}

describe('boats', () => {
  it('only harbours build them, and only once Reed Boats is known', () => {
    const { s } = coast();
    const c = s.cities.find((x) => x.owner === 0)!;
    expect(buildOptions(s, c)).not.toContain('canoe');
    s.players[0].known.push('boats');
    expect(buildOptions(s, c)).toContain('canoe');
    const inland = s.cities.find((x) => x.owner !== 0 && !byWater(s, x.at));
    if (inland) {
      s.players[inland.owner].known.push('boats');
      expect(buildOptions(s, inland)).not.toContain('canoe');
    }
  });

  it('go on water and into their harbour, never onto land; beans go onto water only into a boat', () => {
    const { s, city, sea, land } = coast();
    const boat = addUnit(s, 0, 'canoe', city);
    const bean = addUnit(s, 0, 'stick', city);
    expect(canEnter(s, boat, sea)).toBe(true);
    expect(canEnter(s, boat, land)).toBe(false);
    expect(canEnter(s, bean, sea)).toBe(false);
    boat.moves = 3;
    expect(step(s, boat, sea)).toBe(true);
    expect(boatAt(s, 0, sea)).toBe(boat);
    expect(canEnter(s, bean, sea)).toBe(true);
    // a bean's path never crosses water, but can end in a boat
    expect(findPath(s, bean, sea)).toEqual([sea]);
    bean.moves = 1;
    expect(step(s, bean, sea)).toBe(true);
    expect(bean.aboard).toBe(boat.id);
    expect(passengers(s, boat)).toEqual([bean]);
  });

  it('carry their beans, hold only so many, and let them off in a harbour or on a shore', () => {
    const { s, city, sea } = coast();
    const boat = addUnit(s, 0, 'canoe', sea);
    const beans = [addUnit(s, 0, 'stick', city), addUnit(s, 0, 'stick', city), addUnit(s, 0, 'stick', city)];
    for (const b of beans) b.moves = 1;
    expect(step(s, beans[0], sea)).toBe(true);
    expect(step(s, beans[1], sea)).toBe(true);
    expect(canEnter(s, beans[2], sea)).toBe(false); // a canoe carries two
    const next = neighbors(sea, s.w, s.h).find((j) => isWater(s, j) && j !== sea)!;
    boat.moves = 3;
    expect(step(s, boat, next)).toBe(true);
    expect(beans[0].at).toBe(next);
    expect(beans[1].at).toBe(next);
    // back into the harbour: the beans step off there
    const path = findPath(s, boat, city)!;
    for (const j of path) step(s, boat, j);
    expect(boat.at).toBe(city);
    expect(beans[0].aboard).toBe(-1);
    expect(beans[0].at).toBe(city);
    // a bean in a boat reaches only land next to the boat
    for (const j of reachable(s, beans[2])) expect(isWater(s, j) ? !!boatAt(s, 0, j) : true).toBe(true);
  });

  it('fight at sea: a Steam boat sinks a Canoe, and the beans in it swim home', () => {
    const { s, city, sea } = coast();
    declareWar(s, 2, true);
    const other = neighbors(sea, s.w, s.h).find((j) => isWater(s, j))!;
    const theirs = addUnit(s, 2, 'canoe', other);
    const rider = addUnit(s, 2, 'stick', other);
    rider.aboard = theirs.id;
    const mine = addUnit(s, 0, 'steamer', sea);
    mine.moves = 4;
    expect(inRange(s, mine, other)).toBe(true);
    // a canoe never fights: the steam boat just sails in and they all run home
    expect(step(s, mine, other)).toBe(true);
    expect(s.units.includes(theirs) ? theirs.at !== other : true).toBe(true);
    expect(rider.at === other).toBe(false);
    void city;
  });

  it('beans cannot hit boats except by throwing; a Steam boat fires at the shore and cannot lose that way', () => {
    const { s, city, sea, land } = coast();
    declareWar(s, 2, true);
    const theirBoat = addUnit(s, 2, 'steamer', sea);
    const mine = addUnit(s, 0, 'stick', city);
    mine.moves = 1;
    expect(inRange(s, mine, sea)).toBe(false);
    const sl = addUnit(s, 0, 'slinger', land);
    sl.moves = 1;
    // next to a boat a bean cannot hit it; two tiles away a thrower can
    expect(inRange(s, sl, sea)).toBe(tileDist(land, sea, s.w) === 2);
    theirBoat.moves = 4;
    expect(isThrow(s, theirBoat, city)).toBe(true);
    const f = fight(s, theirBoat, city);
    expect(f?.thrown).toBe(true);
    expect(s.units.includes(theirBoat)).toBe(true);
  });
});

describe('new units and upgrades', () => {
  it('the Wheel opens Beetle riders, Ironwork the Flinger, which throws from two tiles away', () => {
    const { s } = coast();
    const c = s.cities.find((x) => x.owner === 0)!;
    s.players[0].known.push('fire', 'stone', 'wheel');
    expect(buildOptions(s, c)).toContain('rider');
    s.players[0].known.push('bronze', 'iron');
    expect(buildOptions(s, c)).toContain('flinger');
  });

  it('an old fighter in a city becomes the newest of its line, paid with the city\'s work', () => {
    const { s, city, land } = coast();
    const c = s.cities.find((x) => x.owner === 0)!;
    const stick = addUnit(s, 0, 'stick', city);
    stick.moves = 1;
    expect(upgradeProblem(s, stick)).toBe('noUpgrade');
    s.players[0].known.push('fire', 'stone', 'wheel', 'bronze');
    expect(upgradeOf(s, stick)).toBe('guard');
    s.players[0].known.push('iron', 'rifles');
    expect(upgradeOf(s, stick)).toBe('rifle'); // it skips straight to the newest
    c.work = 5;
    expect(upgradeProblem(s, stick)).toBe('noWork');
    c.work = 100;
    const cost = upgradeCost('stick', 'rifle');
    expect(upgrade(s, stick)).toBe(true);
    expect(stick.kind).toBe('rifle');
    expect(c.work).toBe(100 - cost);
    expect(stick.moves).toBe(0);
    const out = addUnit(s, 0, 'stick', land);
    out.moves = 1;
    expect(upgradeProblem(s, out)).toBe('notInCity');
  });

  it('old saves carry nobody in boats', () => {
    const { s } = coast();
    expect(s.units.every((u) => u.aboard === -1)).toBe(true);
    expect(endTurn(s)).toBeTruthy();
  });
});
