import { describe, expect, it } from 'vitest';
import { playTurn } from '../src/rules/ai';
import { buildOptions, cityWork, endTurn, foundCity, newGame, takeCity } from '../src/rules/game';
import { footprint } from '../src/rules/planet';
import type { GameState } from '../src/rules/state';
import { capitalsHeld, holds, LAST_TURN, scoreOf, winner, WONDERS, wondersOpen } from '../src/rules/wonders';

function fresh(seed = 2026): { s: GameState; c: NonNullable<ReturnType<typeof foundCity>> } {
  const s = newGame(seed, { leader: 'T', color: 0x4cc9f0 });
  const c = foundCity(s, s.units.find((u) => u.owner === 0 && u.kind === 'seeder')!)!;
  return { s, c };
}

describe('wonders', () => {
  it('research opens them, and only one people can finish each', () => {
    const { s, c } = fresh();
    expect(wondersOpen(s, 0)).toEqual([]);
    s.players[0].known.push('fire', 'stone', 'wheel', 'bronze');
    expect(buildOptions(s, c)).toContain('pod');
    const lima = s.cities.find((x) => x.owner === 1)!;
    s.players[1].known.push('fire', 'stone', 'wheel', 'bronze');
    lima.build = 'pod';
    lima.work = 50;
    c.build = 'pod';
    c.work = WONDERS.pod.cost;
    const ev = endTurn(s);
    expect(c.wonders).toEqual(['pod']);
    expect(ev.some((e) => e.kind === 'wonder' && e.wonder === 'pod' && e.owner === 0)).toBe(true);
    // the Lima League's city stops, keeping its work for something else
    expect(lima.build).toBeNull();
    expect(lima.work).toBeGreaterThanOrEqual(50);
    expect(ev.some((e) => e.kind === 'wonderLost' && e.city === lima.id)).toBe(true);
    expect(buildOptions(s, lima)).not.toContain('pod');
  });

  it('the Great Pod adds work; the Story Tree ideas and a tech; the Seed Vault heals the planet', () => {
    const { s, c } = fresh();
    c.size = 4;
    const before = cityWork(s, c).total;
    c.wonders.push('pod', 'storytree');
    const after = cityWork(s, c).total;
    expect(after.work).toBeGreaterThan(before.work);
    expect(after.ideas).toBe(before.ideas + 2);
    const heal = footprint(s).heal[0];
    c.wonders.push('vault');
    expect(footprint(s).heal[0]).toBeGreaterThan(heal);

    const g = fresh(7);
    g.s.players[0].known.push('fire', 'clay', 'letters');
    g.s.players[0].research = 'farming';
    g.c.build = 'storytree';
    g.c.work = WONDERS.storytree.cost;
    const known = g.s.players[0].known.length;
    endTurn(g.s);
    expect(g.s.players[0].known).toContain('farming');
    expect(g.s.players[0].known.length).toBe(known + 1);
  });

  it('a wonder goes with its city', () => {
    const { s, c } = fresh();
    c.wonders.push('lantern');
    takeCity(s, c, 2);
    expect(holds(s, 2, 'lantern')).toBe(true);
    expect(holds(s, 0, 'lantern')).toBe(false);
  });
});

describe('winning', () => {
  it('by care: the World Garden while the planet is well', () => {
    const { s, c } = fresh();
    c.wonders.push('garden');
    s.health = 60;
    expect(winner(s)).toBeNull();
    s.health = 80;
    expect(winner(s)).toEqual({ player: 0, how: 'care' });
    const ev = endTurn(s);
    expect(ev.some((e) => e.kind === 'victory' && e.how === 'care')).toBe(true);
    expect(s.over?.player).toBe(0);
    // it is told once; the game can go on
    expect(endTurn(s).some((e) => e.kind === 'victory')).toBe(false);
  });

  it('by conquest: every rival capital', () => {
    const { s } = fresh();
    expect(capitalsHeld(s, 0)).toEqual({ held: 0, of: 2 });
    for (const r of [1, 2]) takeCity(s, s.cities.find((c) => c.orig === r && c.capital)!, 0);
    expect(winner(s)).toEqual({ player: 0, how: 'conquest' });
  });

  it('by score after the last turn', () => {
    const { s, c } = fresh();
    c.size = 12;
    s.turn = LAST_TURN;
    const w = winner(s)!;
    expect(w.how).toBe('score');
    expect(w.player).toBe(0);
    expect(scoreOf(s, 0).total).toBeGreaterThan(scoreOf(s, 1).total);
  });

  it('rivals build wonders over a long game, one city at a time, and the game ends by turn 200', () => {
    const { s } = fresh(42);
    let over = false;
    for (let t = 0; t < 205 && !over; t++) {
      for (const e of playTurn(s)) if (e.kind === 'victory') over = true;
      for (const r of [1, 2]) {
        const building = s.cities.filter((c) => c.owner === r && c.build && WONDERS[c.build as keyof typeof WONDERS]);
        const kinds = building.map((c) => c.build);
        expect(new Set(kinds).size).toBe(kinds.length);
      }
    }
    expect(over).toBe(true);
    expect(s.cities.some((c) => c.owner !== 0 && c.wonders.length > 0)).toBe(true);
  });
});
