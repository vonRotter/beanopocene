// What the Couch island hears (src/island.ts): written once, filled in from an old save, nothing without a profile.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { endTurn, foundCity, newGame } from '../src/rules/game';
import type { GameState } from '../src/rules/state';
import { WONDERS } from '../src/rules/wonders';

const KEY = 'p.kid.island.from.beanopocene';

class Store {
  m = new Map<string, string>();
  writes = 0;
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) { this.writes++; this.m.set(k, v); }
  removeItem(k: string) { this.m.delete(k); }
}

/** The page as the game sees it: opened from the island (search with a profile) or on its own (''). */
async function open(search: string, local = new Store()) {
  vi.resetModules();
  vi.stubGlobal('location', { search, hostname: 'localhost', pathname: '/', hash: '' });
  vi.stubGlobal('history', { replaceState() {} });
  vi.stubGlobal('localStorage', local);
  vi.stubGlobal('sessionStorage', new Store());
  return { local, ...(await import('../src/island')) };
}
function fresh(): { s: GameState; c: NonNullable<ReturnType<typeof foundCity>> } {
  const s = newGame(2026, { leader: 'T', color: 0x4cc9f0 });
  return { s, c: foundCity(s, s.units.find((u) => u.owner === 0 && u.kind === 'seeder')!)! };
}

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('what the island hears', () => {
  it('hears of your own wonder and your own victories', async () => {
    const { doneIn } = await open('');
    const { s, c } = fresh();
    expect(doneIn(s)).toEqual([]);
    s.players[0].known.push('fire', 'stone', 'wheel', 'bronze');
    c.build = 'pod';
    c.work = WONDERS.pod.cost;
    endTurn(s);
    expect(doneIn(s)).toEqual(['wonder']);
    c.wonders.length = 0;
    s.cities.find((x) => x.owner === 1)!.wonders.push('pod');
    expect(doneIn(s)).toEqual([]);
    s.over = { player: 1, how: 'care' };
    expect(doneIn(s)).toEqual([]);
    s.over = { player: 0, how: 'score' };
    expect(doneIn(s)).toEqual(['win']);
    s.over = { player: 0, how: 'care' };
    expect(doneIn(s)).toEqual(['win', 'winCare']);
  });

  it('writes each thing once, with the time of the first one, and keeps what is there', async () => {
    vi.useFakeTimers({ now: 1000 });
    const a = await open('?profile=kid');
    a.tellIsland(['wonder']);
    expect(JSON.parse(a.local.getItem(KEY)!)).toEqual({ v: 1, done: { wonder: 1000 } });
    vi.setSystemTime(2000);
    a.tellIsland(['wonder', 'win']);
    expect(JSON.parse(a.local.getItem(KEY)!)).toEqual({ v: 1, done: { wonder: 1000, win: 2000 } });
    // a reload, and a new game that has done nothing yet: nothing changes or goes away
    vi.setSystemTime(3000);
    const n = a.local.writes;
    const b = await open('?profile=kid', a.local);
    b.tellIsland(b.doneIn(fresh().s));
    b.tellIsland(['win']);
    expect(a.local.writes).toBe(n);
  });

  it('survives an unreadable list, and writes nothing when played on its own', async () => {
    for (const junk of ['{oops', '7', 'null', '{"v":1,"done":[1]}']) {
      const local = new Store();
      local.m.set(KEY, junk);
      const a = await open('?profile=kid', local);
      a.tellIsland(['win']);
      expect(Object.keys(JSON.parse(local.getItem(KEY)!).done)).toEqual(['win']);
    }
    const alone = await open('');
    alone.tellIsland(['win', 'wonder']);
    expect(alone.local.m.size).toBe(0);
  });
});
