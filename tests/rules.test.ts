import { describe, expect, it } from 'vitest';
import { center, dist, neighbors, tileAt, tileDist, within } from '../src/rules/hex';
import { generate } from '../src/rules/mapgen';
import { TERRAIN } from '../src/rules/terrain';
import {
  CITY_GAP, cityWork, endTurn, findPath, foundCity, foundProblem, growNeed, newGame, pathTurns, reachable, step, surplus, waiting,
} from '../src/rules/game';
import { UNITS } from '../src/rules/units';

describe('hexes', () => {
  it('neighbours are one step away and come back', () => {
    const w = 10, h = 8;
    for (let i = 0; i < w * h; i++) {
      for (const j of neighbors(i, w, h)) {
        expect(tileDist(i, j, w)).toBe(1);
        expect(neighbors(j, w, h)).toContain(i);
      }
    }
    expect(neighbors(4 * w + 4, w, h)).toHaveLength(6);
  });
  it('within counts rings (1, 7, 19)', () => {
    expect(within(44, 0, 10, 10)).toHaveLength(1);
    expect(within(44, 1, 10, 10)).toHaveLength(7);
    expect(within(44, 2, 10, 10)).toHaveLength(19);
  });
  it('picking a board point finds its tile', () => {
    for (const i of [0, 5, 13, 77, 119]) {
      const p = center(i, 12);
      expect(tileAt(p.x + 0.3, p.z - 0.3, 12, 10)).toBe(i);
    }
    expect(tileAt(-5, -5, 12, 10)).toBe(-1);
  });
  it('distance is symmetric', () => {
    expect(dist(0, 0, 3, 4)).toBe(dist(3, 4, 0, 0));
  });
});

describe('world', () => {
  it('is the same for the same seed', () => {
    expect(generate(42)).toEqual(generate(42));
  });
  it('has land and sea, and starts on good ground far apart', () => {
    for (const seed of [1, 2, 3, 99, 2026]) {
      const wd = generate(seed);
      const land = wd.tiles.filter((t) => TERRAIN[t.t].land).length / wd.tiles.length;
      expect(land).toBeGreaterThan(0.3);
      expect(land).toBeLessThan(0.55);
      expect(wd.starts).toHaveLength(3);
      for (const s of wd.starts) expect(['meadow', 'plains', 'forest', 'hills']).toContain(wd.tiles[s].t);
      for (let a = 0; a < 3; a++) for (let b = a + 1; b < 3; b++) expect(tileDist(wd.starts[a], wd.starts[b], wd.w)).toBeGreaterThanOrEqual(8);
    }
  });
  it('rivers flow to water or another river', () => {
    const wd = generate(7);
    for (const t of wd.tiles) {
      if (!t.river) continue;
      expect(t.down).toBeGreaterThanOrEqual(0);
      const d = wd.tiles[t.down];
      expect(d.river || !TERRAIN[d.t].land).toBe(true);
    }
  });
});

describe('a game', () => {
  const fresh = () => newGame(5, { leader: 'Test', color: 0xff5d73 });

  it('starts with three units for you and a city for each rival', () => {
    const s = fresh();
    expect(s.units.filter((u) => u.owner === 0).map((u) => u.kind).sort()).toEqual(['scout', 'seeder', 'stick']);
    expect(s.cities.map((c) => c.owner)).toEqual([1, 2]);
    expect(s.players[0].seen.some((x) => x)).toBe(true);
  });

  it('founds a city and keeps the next one at a distance', () => {
    const s = fresh();
    const seeder = s.units.find((u) => u.kind === 'seeder')!;
    expect(foundProblem(s, seeder)).toBeNull();
    const c = foundCity(s, seeder)!;
    expect(c.capital).toBe(true);
    expect(s.units.includes(seeder)).toBe(false);
    const other = { ...seeder, id: 999, at: neighbors(c.at, s.w, s.h)[0] };
    expect(foundProblem(s, other)).toBe('tooClose');
    expect(CITY_GAP).toBe(3);
  });

  it('a city grows and builds', () => {
    const s = fresh();
    const c = foundCity(s, s.units.find((u) => u.kind === 'seeder')!)!;
    expect(surplus(s, c)).toBeGreaterThan(0);
    c.build = 'scout';
    const before = s.units.length;
    let grew = false;
    for (let t = 0; t < 40; t++) for (const e of endTurn(s)) if (e.kind === 'grew' && e.city === c.id) grew = true;
    expect(grew).toBe(true);
    expect(s.units.length).toBeGreaterThan(before);
    expect(c.size).toBeGreaterThan(1);
  });

  it('a seeder waits for size 2 and takes a person', () => {
    const s = fresh();
    const c = foundCity(s, s.units.find((u) => u.kind === 'seeder')!)!;
    c.build = 'seeder';
    c.work = UNITS.seeder.cost;
    c.food = 0;
    const ev = endTurn(s);
    expect(ev.some((e) => e.kind === 'needSize')).toBe(true);
    c.size = 3;
    c.food = 0;
    endTurn(s);
    expect(c.size).toBe(2);
    expect(s.units.filter((u) => u.kind === 'seeder')).toHaveLength(1);
  });

  it('works tiles up to its size and never shares one', () => {
    const s = fresh();
    const c = foundCity(s, s.units.find((u) => u.kind === 'seeder')!)!;
    c.size = 3;
    expect(cityWork(s, c).tiles).toHaveLength(3);
    expect(growNeed(1)).toBe(15);
  });

  it('paths go around water and moves run out', () => {
    const s = fresh();
    const scout = s.units.find((u) => u.kind === 'scout')!;
    const r = reachable(s, scout);
    expect(r.length).toBeGreaterThan(3);
    const far = r[r.length - 1];
    const path = findPath(s, scout, far)!;
    expect(path.at(-1)).toBe(far);
    for (const i of path) expect(TERRAIN[s.tiles[i].t].land).toBe(true);
    expect(pathTurns(s, scout, path).every((t) => t === 1)).toBe(true);
    for (const i of path) expect(step(s, scout, i)).toBe(true);
    expect(scout.at).toBe(far);
    expect(waiting(s).includes(scout)).toBe(scout.moves > 0);
  });

  it('round-trips through JSON', () => {
    const s = fresh();
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
  });
});
