// Worlds and peoples (src/rules/worlds.ts): what each world does to the map and the years, and what each people is good
// and bad at. The Garden with the Bean Folk has to stay the game it always was.
import { describe, expect, it, vi } from 'vitest';
import { playTurn } from '../src/rules/ai';
import {
  addUnit, buildOptions, cityTileYield, cityWork, costFor, endTurn, foundCity, jobProblem, jobTurns, maxMoves, met, migrate, needFor, newGame,
} from '../src/rules/game';
import { tileDist, within } from '../src/rules/hex';
import { generate, landMasses } from '../src/rules/mapgen';
import { cityFootprint, footprint } from '../src/rules/planet';
import type { City, GameState } from '../src/rules/state';
import { TERRAIN } from '../src/rules/terrain';
import { UNITS } from '../src/rules/units';
import { FOLKS, iceLeft, THAW_TURN, WORLDS, WORN_HEALTH, type FolkId, type WorldId } from '../src/rules/worlds';

const start = (kind: WorldId = 'garden', folk: FolkId = 'bean', seed = 5): GameState => newGame(seed, { leader: 'T', color: 1 }, 'normal', false, kind, folk);
const settle = (s: GameState): City => foundCity(s, s.units.find((u) => u.owner === 0 && u.kind === 'seeder')!)!;
const SEEDS = Array.from({ length: 60 }, (_, k) => k + 1);

describe('worlds', () => {
  it('leaves the Garden as it was, and an older save is a Garden with the Bean Folk', () => {
    expect(generate(42)).toEqual(generate(42, 30, 20, 3, 'garden'));
    const s = start();
    delete s.world;
    delete s.folk;
    const old = migrate(JSON.parse(JSON.stringify(s)))!;
    settle(old);
    const now = start();
    settle(now);
    for (let k = 0; k < 40; k++) { playTurn(old); playTurn(now); }
    expect({ ...old, world: 'garden', folk: 'bean' }).toEqual(now);
  });

  it('makes a map for every seed, with room round every start', () => {
    for (const kind of WORLDS) for (const seed of SEEDS) {
      const m = generate(seed, 30, 20, 3, kind);
      expect(m.starts.length).toBe(3);
      for (const i of m.starts) expect(['meadow', 'plains', 'forest', 'hills']).toContain(m.tiles[i].t);
    }
  });

  it('the Isles: an island for each people, and small ones nobody lives on', () => {
    for (const seed of SEEDS) {
      const m = generate(seed, 30, 20, 3, 'islands'), mass = landMasses(m.tiles, 30, 20);
      const homes = m.starts.map((i) => mass[i]);
      expect(new Set(homes).size).toBe(3);
      for (const h of homes) expect(mass.filter((k) => k === h).length).toBeGreaterThanOrEqual(48);
      expect(new Set([...mass].filter((k) => k >= 0)).size).toBeGreaterThan(3);
    }
  });

  it('the Isles: the peoples meet by boat, though nobody can walk there', () => {
    const s = start('islands');
    settle(s);
    for (const p of s.players) p.known.push('boats');
    while (s.turn < 44) playTurn(s);
    expect(met(s)).toEqual([]);
    while (s.turn < 65) playTurn(s);
    expect(met(s)).toEqual([1, 2]);
  });

  it('the Long Winter: the ice goes back a tile a turn, twice as fast on a sick planet, and gives back the ground', () => {
    const s = start('ice');
    const under = s.tiles.map((t) => t.ice ?? t.t), n = iceLeft(s);
    expect(n).toBeGreaterThan(60);
    s.tiles.filter((t) => t.ice).forEach((t) => expect(t.t).toBe('snow'));
    while (s.turn < THAW_TURN) expect(endTurn(s).some((e) => e.kind === 'thaw')).toBe(false);
    expect(iceLeft(s)).toBe(n);
    s.health = 100;
    const first = endTurn(s).filter((e) => e.kind === 'thaw');
    expect(first.length).toBe(1);
    // the first to go is near the middle of the world
    expect(Math.abs(Math.floor(first[0].at! / s.w) - 9.5)).toBeLessThan(6);
    s.health = 40;
    expect(endTurn(s).filter((e) => e.kind === 'thaw').length).toBe(2);
    for (let k = 0; k < 200; k++) { s.health = 90; endTurn(s); }
    expect(iceLeft(s)).toBe(0);
    s.tiles.forEach((t, i) => { if (!t.was) expect(t.t).toBe(under[i]); });
  });

  it('After the Smoke: worn land from the first turn, spared round the starts, and it heals as the planet does', () => {
    const s = start('worn');
    expect(s.health).toBe(WORN_HEALTH);
    const worn = () => s.tiles.filter((t) => t.was).length, n = worn();
    expect(n).toBeGreaterThan(50);
    for (const st of s.starts) for (const i of within(st, 1, s.w, s.h)) expect(s.tiles[i].was).toBeUndefined();
    expect(endTurn(s).some((e) => e.kind === 'stage')).toBe(false); // told on the way in, not as news
    const after = (h: number) => { const a = worn(); s.health = h; endTurn(s); return a - worn(); };
    expect([after(62), after(72), after(85)]).toEqual([1, 2, 3]);
  });
});

describe('peoples', () => {
  it('the rivals never have a people\'s gift', () => {
    for (const f of FOLKS) {
      const s = start('garden', f);
      expect(maxMoves(s, addUnit(s, 1, 'seeder', s.starts[1]))).toBe(1);
      expect(costFor(s, 1, 'stick')).toBe(UNITS.stick.cost);
      expect(s.players[1].known).toEqual(['gathering']);
    }
  });

  it('Wayfarers walk further and settle cheaper, and their cities grow slower', () => {
    const s = start('garden', 'wayfarers'), b = start();
    expect([maxMoves(s, s.units[0]), maxMoves(s, s.units[1]), maxMoves(s, s.units[2])]).toEqual([2, 4, 1]);
    expect(costFor(s, 0, 'seeder')).toBe(20);
    expect(needFor(s, settle(s))).toBe(19);
    expect(needFor(b, settle(b))).toBe(15);
  });

  it('Kiln Folk: better mines, and more smoke', () => {
    const both = (['kiln', 'bean'] as FolkId[]).map((f) => {
      const s = start('garden', f), c = settle(s);
      const at = within(c.at, 1, s.w, s.h).find((i) => i !== c.at)!;
      Object.assign(s.tiles[at], { t: 'hills', imp: 'mine', bonus: null, river: false });
      c.blds.push('factory');
      return { work: cityTileYield(s, 0, at).work, city: cityFootprint(s, c).harm, all: footprint(s).harm[0] };
    });
    expect(both[0].work).toBe(both[1].work + 1);
    expect(both[0].city).toBeCloseTo(both[1].city * 1.5);
    expect(both[0].all).toBeCloseTo(both[1].all * 1.5);
  });

  it('Story Tellers: one more idea in a city, and dearer fighters (only fighters)', () => {
    const s = start('garden', 'tellers'), b = start();
    expect(cityWork(s, settle(s)).total.ideas).toBe(cityWork(b, settle(b)).total.ideas + 1);
    expect([costFor(s, 0, 'stick'), costFor(s, 0, 'guard'), costFor(s, 0, 'seeder'), costFor(s, 0, 'granary')]).toEqual([20, 36, 30, 30]);
  });

  it('Story Tellers pay the price they are shown', () => {
    const s = start('garden', 'tellers'), c = settle(s);
    c.build = 'stick';
    c.work = 0;
    const n = () => s.units.filter((u) => u.owner === 0 && u.kind === 'stick').length, had = n();
    while (n() === had) { expect(c.work).toBeLessThan(20); endTurn(s); }
    expect(c.build).toBeNull();
  });

  it('Grove Keepers: live off the forest, work fast, and never farm or build a Factory', () => {
    const s = start('garden', 'grove'), c = settle(s);
    const at = within(c.at, 2, s.w, s.h).find((i) => i !== c.at)!;
    Object.assign(s.tiles[at], { t: 'forest', imp: null, bonus: null, river: false });
    expect(cityTileYield(s, 0, at)).toEqual({ food: 2, work: 1, ideas: 0 });
    expect(cityTileYield(s, 1, at)).toEqual({ food: 1, work: 2, ideas: 0 });
    expect([jobTurns(s, 0, 'plant'), jobTurns(s, 1, 'plant'), jobTurns(s, 0, 'road')]).toEqual([3, 5, 1]);
    s.players[0].known.push('stone', 'factories');
    expect(buildOptions(s, c)).not.toContain('factory');
    Object.assign(s.tiles[at], { t: 'meadow' });
    const g = addUnit(s, 0, 'gardener', at);
    expect(jobProblem(s, g, 'farm')).toBe('cannotFarm');
    expect(jobProblem(s, g, 'plant')).toBeNull();
  });

  it('every people on every world plays 60 turns, and the save comes back as it was', () => {
    for (const w of WORLDS) for (const f of FOLKS) {
      const s = start(w, f, 11);
      settle(s);
      for (let k = 0; k < 60; k++) playTurn(s);
      expect(migrate(JSON.parse(JSON.stringify(s)))).toEqual(JSON.parse(JSON.stringify(s)));
      for (const u of s.units) if (u.aboard < 0 && !UNITS[u.kind].sea) expect(TERRAIN[s.tiles[u.at].t].land).toBe(true);
      for (const a of s.cities) for (const b of s.cities) if (a !== b) expect(tileDist(a.at, b.at, s.w)).toBeGreaterThanOrEqual(3);
    }
  }, 60000);
});

describe('the record of wins', () => {
  it('keeps the hardest win, only of games you won, and survives a broken record', async () => {
    vi.stubGlobal('location', { search: '', hostname: 'localhost' });
    const { readWins, withWin } = await import('../src/record');
    const s = start('ice', 'kiln');
    const none = readWins(null);
    expect(withWin(none, s)).toBe(none);
    s.over = { player: 1, how: 'care' };
    expect(withWin(none, s)).toBe(none);
    s.over = { player: 0, how: 'care' };
    const one = withWin(none, s);
    expect(one).toEqual({ worlds: { ice: 'normal' }, folks: { kiln: 'normal' } });
    s.level = 'easy';
    expect(withWin(one, s)).toBe(one);
    s.level = 'hard';
    s.folk = 'grove';
    expect(withWin(one, s)).toEqual({ worlds: { ice: 'hard' }, folks: { kiln: 'normal', grove: 'hard' } });
    expect(readWins('{"worlds":{"ice":"mad","moon":"easy","worn":"easy"},"folks":3}')).toEqual({ worlds: { worn: 'easy' }, folks: {} });
    expect(readWins('nonsense')).toEqual({ worlds: {}, folks: {} });
  });
});
