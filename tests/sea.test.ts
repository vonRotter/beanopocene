// The sea of the Scattered Isles (src/rules/sea.ts): places a boat finds, and sea routes between harbours.
import { describe, expect, it } from 'vitest';
import { boatExploreWay, playTurn, yourTurnEnds } from '../src/rules/ai';
import { declareWar, makePeace } from '../src/rules/diplomacy';
import { addUnit, canStand, cityWork, foundCity, foundProblem, isWater, migrate, newGame, passengers, step, waiting, type TurnEvent } from '../src/rules/game';
import { neighbors, tileDist, within } from '../src/rules/hex';
import { generate, landMasses } from '../src/rules/mapgen';
import {
  CARGOES, endRoutes, harbourFor, NETS_GROW, NETS_HARM, openRoute, openSea, RAFT_IDEAS, REEF_HEAL, ROUTE_FAR, ROUTE_NEAR, routeProblem, routeStopped,
  SEA_EACH, seaAt, seaProblem, SHOAL_FISH, shoalSpots, useSea, waterOf, WRECK_WORK, type SeaKind, type SeaPlace,
} from '../src/rules/sea';
import type { City, GameState } from '../src/rules/state';
import { TERRAIN } from '../src/rules/terrain';
import type { Unit } from '../src/rules/units';

const SEEDS = Array.from({ length: 40 }, (_, k) => k + 1);
const isles = (seed = 5): GameState => newGame(seed, { leader: 'T', color: 1 }, 'normal', false, 'islands');

/** A harbour for a people: a city on its home island, by the open sea. */
function harbour(s: GameState, owner: number, from = s.starts[owner]): City {
  const mass = landMasses(s.tiles, s.w, s.h), sea = openSea(s);
  const at = s.tiles.map((_, i) => i).filter((i) => mass[i] === mass[from] && canStand(s, i) && neighbors(i, s.w, s.h).some((j) => sea[j]) && s.cities.every((c) => tileDist(c.at, i, s.w) >= 3))
    .sort((a, b) => tileDist(a, from, s.w) - tileDist(b, from, s.w) || a - b);
  const u = addUnit(s, owner, 'seeder', at[0]);
  u.at = at.find((i) => !foundProblem(s, Object.assign(u, { at: i })))!;
  return foundCity(s, u)!;
}
/** Your canoe on open water next to a city (or on it, for one of your own). */
const canoeAt = (s: GameState, at: number, owner = 0): Unit => {
  const sea = openSea(s);
  return addUnit(s, owner, 'canoe', isWater(s, at) ? at : neighbors(at, s.w, s.h).find((j) => sea[j])!);
};
const placeOf = (s: GameState, kind: SeaKind): SeaPlace => {
  const p = s.sea!.find((x) => x.kind === kind);
  if (p) return p;
  Object.assign(s.sea![0], { kind });
  return s.sea![0];
};
const total = (s: GameState, c: City) => cityWork(s, c).total;

describe('places at sea', () => {
  it('are on the Isles only, two in every people\'s part of the open sea, off the shore and apart', () => {
    expect(newGame(5, { leader: 'T', color: 1 }).sea).toBeUndefined();
    for (const seed of SEEDS) {
      const s = isles(seed), sea = openSea(s), all = s.sea!;
      expect(all.length).toBe(SEA_EACH * 3);
      const count = [0, 0, 0];
      for (const p of all) {
        expect(sea[p.at]).toBe(1);
        expect(neighbors(p.at, s.w, s.h).every((j) => !TERRAIN[s.tiles[j].t].land)).toBe(true);
        count[waterOf(s, p.at)]++;
        for (const o of all) if (o !== p) expect(tileDist(o.at, p.at, s.w)).toBeGreaterThanOrEqual(3);
      }
      expect(count).toEqual([SEA_EACH, SEA_EACH, SEA_EACH]);
      for (let k = 0; k < 3; k++) expect(new Set(all.filter((p) => waterOf(s, p.at) === k).map((p) => p.kind)).size).toBe(SEA_EACH);
    }
  });

  it('leave the land and the old places of a seed as they were', () => {
    const s = isles(42), land = generate(42, 30, 20, 3, 'islands').tiles;
    s.tiles.forEach((t, i) => expect(t.t).toBe(land[i].t));
  });

  it('wait for you to choose; one left for later is only sailed past', () => {
    const s = isles(), p = s.sea![0], u = canoeAt(s, neighbors(p.at, s.w, s.h)[0]);
    const from = u.at, ev: TurnEvent[] = [];
    expect(step(s, u, p.at, ev)).toBe(true);
    expect(ev).toContainEqual(expect.objectContaining({ kind: 'sea', at: p.at, who: u.id, sea: p.kind }));
    expect(seaAt(s, p.at)).toBe(p);
    p.left = true;
    Object.assign(u, { at: from, moves: 3 });
    const again: TurnEvent[] = [];
    step(s, u, p.at, again);
    expect(again.some((e) => e.kind === 'sea')).toBe(false);
  });

  it('are used at once by a rival, and then they are gone', () => {
    const s = isles(), p = s.sea![0], u = canoeAt(s, neighbors(p.at, s.w, s.h)[0], 1), ev: TurnEvent[] = [];
    step(s, u, p.at, ev);
    expect(ev).toContainEqual(expect.objectContaining({ kind: 'seaTaken', owner: 1, at: p.at }));
    expect(p.by).toBe(1);
    expect(seaAt(s, p.at)).toBeUndefined();
  });

  it('a wreck: work now, or a reef for good', () => {
    const s = isles(), p = placeOf(s, 'wreck'), u = canoeAt(s, p.at);
    expect(seaProblem(s, u, p, 'a')).toBe('needsCity');
    expect(useSea(s, u, p, 'a')).toEqual([]);
    expect(p.by).toBe(-1);
    const c = harbour(s, 0), work = c.work;
    useSea(s, u, p, 'a');
    expect(c.work).toBe(work + WRECK_WORK);
    useSea(s, u, p, 'a');
    expect(c.work).toBe(work + WRECK_WORK); // once
    Object.assign(p, { by: -1 });
    s.health = 90;
    expect(useSea(s, u, p, 'b')).toEqual([p.at]);
    expect(s.tiles[p.at].bonus).toBe('fish');
    expect(s.health).toBe(90 + REEF_HEAL);
  });

  it('a shoal: beans now and a sadder planet, or fishing grounds for good', () => {
    const s = isles(), p = placeOf(s, 'shoal'), u = canoeAt(s, p.at), c = harbour(s, 0), size = c.size;
    s.health = 90;
    useSea(s, u, p, 'a');
    expect(c.size).toBe(size + NETS_GROW);
    expect(s.health).toBe(90 - NETS_HARM);
    Object.assign(p, { by: -1 });
    const spots = shoalSpots(s, p.at);
    expect(useSea(s, u, p, 'b')).toEqual(spots);
    expect(spots.length).toBe(SHOAL_FISH);
    for (const i of spots) expect(isWater(s, i) && s.tiles[i].bonus === 'fish' && tileDist(i, p.at, s.w) <= 2).toBe(true);
  });

  it('a raft: a Seeder in the boat if there is room, or what the beans know', () => {
    const s = isles(), p = placeOf(s, 'raft'), u = canoeAt(s, p.at);
    const riders = [0, 1].map(() => Object.assign(addUnit(s, 0, 'stick', p.at), { aboard: u.id }));
    expect(seaProblem(s, u, p, 'a')).toBe('full');
    s.units = s.units.filter((x) => x !== riders[0]);
    useSea(s, u, p, 'a');
    expect(passengers(s, u).map((x) => x.kind).sort()).toEqual(['seeder', 'stick']);
    Object.assign(p, { by: -1 });
    const ideas = s.players[0].ideas;
    useSea(s, u, p, 'b');
    expect(s.players[0].ideas).toBe(ideas + RAFT_IDEAS);
  });
});

describe('sea routes', () => {
  const two = (seed = 5) => {
    const s = isles(seed), a = harbour(s, 0), b = harbour(s, 1);
    return { s, a, b, u: canoeAt(s, b.at) };
  };

  it('bring both harbours something every turn, the one that opened it more; the boat stays on it', () => {
    for (const cargo of CARGOES) {
      const { s, a, b, u } = two(), a0 = total(s, a), b0 = total(s, b);
      expect(harbourFor(s, u)).toBe(b);
      const r = openRoute(s, u, b, cargo)!;
      expect(s.units).not.toContain(u);
      expect(total(s, a)[cargo]).toBe(a0[cargo] + ROUTE_NEAR);
      expect(total(s, b)[cargo]).toBe(b0[cargo] + ROUTE_FAR);
      // over the water, all the way, from one to the other
      expect(r.way.every((i) => isWater(s, i))).toBe(true);
      expect(tileDist(r.way[0], a.at, s.w)).toBe(1);
      expect(tileDist(r.way[r.way.length - 1], b.at, s.w)).toBe(1);
      for (let k = 1; k < r.way.length; k++) expect(tileDist(r.way[k], r.way[k - 1], s.w)).toBe(1);
    }
  });

  it('are one with each people, whoever opens it, from an empty boat that is there', () => {
    const { s, a, b, u } = two();
    const rider = Object.assign(addUnit(s, 0, 'stick', u.at), { aboard: u.id });
    expect(openRoute(s, u, b, 'food')).toBeNull();
    s.units = s.units.filter((x) => x !== rider);
    const at = u.at;
    u.at = neighbors(a.at, s.w, s.h).find((j) => isWater(s, j))!;
    expect(openRoute(s, u, b, 'food')).toBeNull();
    u.at = at;
    expect(openRoute(s, u, b, 'food')).not.toBeNull();
    expect(routeProblem(s, 0, b)).toBe('routeAlready');
    expect(routeProblem(s, 1, a)).toBe('routeAlready');
  });

  it('between your own cities go only from one island to another', () => {
    const s = isles(), a = harbour(s, 0), near = harbour(s, 0);
    expect(routeProblem(s, 0, near)).toBe('routeNoHome');
    const mass = landMasses(s.tiles, s.w, s.h), own = s.starts.map((i) => mass[i]);
    const isle = s.tiles.findIndex((_, i) => canStand(s, i) && !own.includes(mass[i]) && mass.filter((k) => k === mass[i]).length >= 8);
    const far = harbour(s, 0, isle), u = canoeAt(s, far.at);
    expect(openRoute(s, u, far, 'work')).not.toBeNull();
    expect(total(s, far).work).toBeGreaterThanOrEqual(ROUTE_FAR);
  });

  it('end with a war, or when a harbour changes hands; a new one can be opened in peace', () => {
    const { s, a, b, u } = two();
    openRoute(s, u, b, 'food');
    const with0 = total(s, a).food;
    declareWar(s, 1, true);
    expect(total(s, a).food).toBe(with0 - ROUTE_NEAR);
    const ev: TurnEvent[] = [];
    endRoutes(s, ev);
    expect(s.routes).toEqual([]);
    expect(ev).toEqual([expect.objectContaining({ kind: 'routeLost', owner: 0, other: 1 })]);
    expect(routeProblem(s, 0, b)).toBe('war');
    makePeace(s, 1);
    openRoute(s, canoeAt(s, b.at), b, 'food');
    b.owner = 2;
    endRoutes(s);
    expect(s.routes).toEqual([]);
  });

  it('stop while an enemy\'s fighting boat lies in the way, and go on when it is gone', () => {
    const { s, a, b, u } = two();
    const r = openRoute(s, u, b, 'food')!, with0 = total(s, a).food;
    const foe = addUnit(s, 2, 'steamer', r.way[Math.floor(r.way.length / 2)]);
    expect(routeStopped(s, r)).toBe(-1); // in peace it is only passing
    declareWar(s, 2, true);
    expect(routeStopped(s, r)).toBe(2);
    expect(total(s, a).food).toBe(with0 - ROUTE_NEAR);
    s.units = s.units.filter((x) => x !== foe);
    expect(routeStopped(s, r)).toBe(-1);
    expect(total(s, a).food).toBe(with0);
  });

  it('are not on the other worlds', () => {
    const { s, b, u } = two();
    s.world = 'garden';
    expect(routeProblem(s, 0, b)).toBe('noHarbour');
    expect(harbourFor(s, u)).toBeNull();
  });
});

describe('boats that explore, and the rivals\' boats', () => {
  it('a boat with nobody in it explores the sea by itself, and stops where there is something to choose', () => {
    const s = isles(), c = harbour(s, 0), u = canoeAt(s, c.at);
    for (const i of within(u.at, 2, s.w, s.h)) s.players[0].seen[i] = 1;
    u.explore = true;
    expect(waiting(s)).not.toContain(u);
    // with a bean in it, it asks for orders
    const rider = Object.assign(addUnit(s, 0, 'stick', u.at), { aboard: u.id });
    expect(waiting(s)).toContain(u);
    s.units = s.units.filter((x) => x !== rider);
    const seen = () => s.players[0].seen.reduce((n, v) => n + v, 0), n0 = seen();
    let found: TurnEvent | undefined;
    for (let k = 0; k < 40 && !found && u.explore; k++) {
      u.moves = 3;
      found = yourTurnEnds(s, 0).ev.find((e) => e.kind === 'sea');
    }
    expect(seen()).toBeGreaterThan(n0);
    expect(found?.who).toBe(u.id);
    expect(seaAt(s, u.at)).toBeDefined();
    // left for later, it does not sail back to it
    seaAt(s, u.at)!.left = true;
    expect(boatExploreWay(s, u)?.at(-1)).not.toBe(u.at);
  });

  it('the rivals use the sea too: places, and routes, never more than one with each people', () => {
    let taken = 0, routes = 0;
    for (const seed of [3, 4, 5]) {
      const s = isles(seed);
      harbour(s, 0);
      while (s.turn < 90 && !s.over) {
        const ev = playTurn(s);
        routes += ev.filter((e) => e.kind === 'route' && e.owner !== 0).length;
        const pairs = (s.routes ?? []).map((r) => [r.owner, r.other].sort().join());
        expect(new Set(pairs).size).toBe(pairs.length);
      }
      taken += s.sea!.filter((p) => p.by > 0).length;
      // and the save comes back as it was
      const save = JSON.parse(JSON.stringify(s)) as GameState;
      expect(migrate(JSON.parse(JSON.stringify(s)))).toEqual(save);
    }
    expect(taken).toBeGreaterThanOrEqual(6);
    expect(routes).toBeGreaterThanOrEqual(2);
  }, 30000);

  it('a save of the Isles from before goes on without places, and with routes', () => {
    const s = isles(4);
    foundCity(s, s.units.find((u) => u.owner === 0 && u.kind === 'seeder')!);
    delete s.sea;
    delete s.routes;
    const back = migrate(JSON.parse(JSON.stringify(s)))!;
    while (back.turn < 60) playTurn(back);
    expect(back.sea).toBeUndefined();
  }, 20000);
});
