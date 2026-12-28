// The Great Beanstalk (src/rules/stalk.ts): planting, feeding, light, the choices, storms, taking it, and winning.
import { describe, expect, it } from 'vitest';
import { rivalsAct, sense, threatHolds } from '../src/rules/ai';
import { declareWar } from '../src/rules/diplomacy';
import { buildOptions, cityWork, endTurn, foundCity, migrate, newGame, takeCity } from '../src/rules/game';
import {
  GUESTS, growthFrom, guests, HEIGHTS, heightOf, LEAVES, lightAt, MOON, OWN_WORK, pickDue, pickStalk, SNEEZE, SOUP, STALK_PICKS, stalkOf, STORM_BREAK, TAKEN_LEFT, TIPTOE_UP,
  type Stalk,
} from '../src/rules/stalk';
import type { City, GameState } from '../src/rules/state';
import { TECHS } from '../src/rules/techs';
import { winner } from '../src/rules/wonders';

function fresh(seed = 2026): { s: GameState; c: City } {
  const s = newGame(seed, { leader: 'T', color: 0x4cc9f0 });
  const c = foundCity(s, s.units.find((u) => u.owner === 0 && u.kind === 'seeder')!)!;
  s.players[0].known.push('moonbean');
  return { s, c };
}
/** Your beanstalk in this city, this tall. */
function stalk(s: GameState, c: City, grown: number, picks: Stalk['picks'] = []): Stalk {
  const k: Stalk = { owner: c.owner, city: c.id, grown, planted: 1, picks };
  (s.stalks ??= []).push(k);
  return k;
}

describe('the Great Beanstalk', () => {
  it('the Moon Bean comes after Spark and opens it; the first city that picks it plants it, and all can feed it', () => {
    const { s, c } = fresh();
    expect(TECHS.moonbean.needs).toEqual(['spark']);
    expect(buildOptions(s, c)).toContain('stalk');
    expect(buildOptions(s, s.cities.find((x) => x.owner === 1)!)).not.toContain('stalk');
    c.build = 'stalk';
    c.work = 7;
    const work = cityWork(s, c).total.work;
    const ev = endTurn(s), k = stalkOf(s, 0)!;
    expect(ev.some((e) => e.kind === 'stalkPlanted' && e.city === c.id && e.owner === 0)).toBe(true);
    expect(k).toMatchObject({ owner: 0, city: c.id, grown: work, picks: [] });
    // what the city had stored it keeps, and it goes on feeding without being asked again
    expect(c.work).toBe(7);
    expect(c.build).toBe('stalk');
    const next = cityWork(s, c).total.work;
    const again = endTurn(s);
    expect(again.some((e) => e.kind === 'stalkPlanted' || (e.kind === 'idle' && e.city === c.id))).toBe(false);
    expect(k.grown).toBe(work + next);
  });

  it('a city that stops feeding builds as before; a stalk nobody feeds stands still', () => {
    const { s, c } = fresh();
    const k = stalk(s, c, 300);
    c.build = 'walls';
    endTurn(s);
    expect(k.grown).toBe(300);
  });

  it('its leaves need light: a sick planet slows it down', () => {
    const { s, c } = fresh();
    const k = stalk(s, c, 100);
    expect([100, 70, 69, 50, 49, 30, 29, 0].map(lightAt)).toEqual([1, 1, 0.75, 0.75, 0.5, 0.5, 0.25, 0.25]);
    s.health = 90;
    expect(growthFrom(s, k, 100)).toBe(100);
    s.health = 40;
    expect(growthFrom(s, k, 100)).toBe(50);
  });

  it('at each height its people choose once, and each choice does what its card says', () => {
    const { s, c } = fresh();
    const k = stalk(s, c, HEIGHTS[0] - 1);
    expect(pickDue(k)).toBe(0);
    k.grown = HEIGHTS[0];
    expect(pickDue(k)).toBe(1);
    expect(pickStalk(s, k, 'soup')).toBe(null); // (not at this height)
    pickStalk(s, k, 'leaves');
    expect(pickDue(k)).toBe(0);
    expect(growthFrom(s, k, 100)).toBe(Math.round(100 * LEAVES));
    k.grown = HEIGHTS[1];
    const before = cityWork(s, c).total.work;
    pickStalk(s, k, 'own');
    expect(cityWork(s, c).total.work).toBe(before + OWN_WORK);
    k.grown = HEIGHTS[2];
    c.food = 5;
    pickStalk(s, k, 'soup');
    expect(k.grown).toBe(HEIGHTS[2] + SOUP);
    expect(c.food).toBe(0);
    expect(k.picks).toEqual(['leaves', 'own', 'soup']);
  });

  it('open to everybody: the peoples at peace with you help, one at war does not', () => {
    const { s, c } = fresh();
    const k = stalk(s, c, HEIGHTS[1], ['roots', 'open']);
    expect(guests(s, k)).toBe(2);
    expect(growthFrom(s, k, 0)).toBe(2 * GUESTS);
    declareWar(s, 2, true);
    expect(guests(s, k)).toBe(1);
  });

  it('tiptoe past the giant: he sleeps on or sneezes, and the height is not asked about again', () => {
    const seen = new Set<number>();
    for (let seed = 1; seed < 30; seed++) {
      const { s, c } = fresh();
      s.rng = seed * 7919;
      const k = stalk(s, c, HEIGHTS[2] + 10, ['roots', 'own']);
      const slept = pickStalk(s, k, 'tiptoe');
      expect(k.grown).toBe(HEIGHTS[2] + 10 + (slept ? TIPTOE_UP : -SNEEZE));
      seen.add(Number(slept));
      expect(pickDue(k)).toBe(0);
      c.build = 'stalk';
      k.grown = HEIGHTS[2] - 1;
      expect(endTurn(s).some((e) => e.kind === 'stalkUp')).toBe(false);
    }
    expect(seen.size).toBe(2);
  });

  it('storms break off a piece when the planet is sick, but not with deep roots', () => {
    const storms = (picks: Stalk['picks'], health: number) => {
      const { s, c } = fresh();
      const k = stalk(s, c, 1000, picks);
      c.build = 'walls';
      let n = 0;
      for (let t = 0; t < 40; t++) {
        s.health = health;
        k.grown = 1000;
        if (endTurn(s).some((e) => e.kind === 'stalkStorm')) {
          n++;
          expect(k.grown).toBe(1000 - STORM_BREAK);
        }
      }
      return n;
    };
    expect(storms(['leaves'], 40)).toBeGreaterThan(0);
    expect(storms(['roots'], 40)).toBe(0);
    expect(storms(['leaves'], 80)).toBe(0);
  });

  it('whoever takes the city takes the beanstalk, a little shorter, and keeps only the taller of two', () => {
    const { s, c } = fresh();
    stalk(s, c, 2000, ['roots', 'open']);
    const theirs = s.cities.find((x) => x.owner === 2)!;
    stalk(s, theirs, 600, ['leaves']);
    const ev: Parameters<typeof takeCity>[3] = [];
    takeCity(s, c, 2, ev);
    expect(ev.some((e) => e.kind === 'stalkTaken' && e.owner === 2 && e.other === 0)).toBe(true);
    expect(stalkOf(s, 0)).toBeUndefined();
    expect(s.stalks).toHaveLength(1);
    expect(stalkOf(s, 2)).toMatchObject({ city: c.id, grown: Math.round(2000 * TAKEN_LEFT) });
  });

  it('from the clouds on everyone has seen the place where it stands', () => {
    const { s, c } = fresh();
    stalk(s, c, HEIGHTS[1] - 1, ['roots']);
    for (const p of s.players) if (p.id) p.seen[c.at] = 0;
    c.build = 'stalk';
    const ev = endTurn(s);
    expect(ev.some((e) => e.kind === 'stalkUp' && e.n === 2)).toBe(true);
    expect(s.players.every((p) => p.seen[c.at] === 1)).toBe(true);
  });

  it('the first people on the moon wins', () => {
    const { s, c } = fresh();
    const k = stalk(s, c, MOON - 1, ['roots', 'own', 'soup']);
    expect(winner(s)).toBe(null);
    c.build = 'stalk';
    const ev = endTurn(s);
    expect(k.grown).toBe(MOON);
    expect(s.over).toEqual({ player: 0, how: 'climb' });
    expect(ev.some((e) => e.kind === 'victory' && e.how === 'climb')).toBe(true);
    // nothing more to feed
    expect(buildOptions(s, c)).not.toContain('stalk');
  });

  it('the rivals grow their own: they choose by themselves, and a feeding city still builds what it needs first', () => {
    const { s } = fresh();
    const p = s.players[2], c = s.cities.find((x) => x.owner === 2)!;
    p.known.push('spark', 'moonbean');
    Object.assign(c, { size: 8, build: 'stalk' });
    const k = stalk(s, c, HEIGHTS[0] - 1);
    endTurn(s);
    expect(k.picks).toEqual([STALK_PICKS[0][1]]);
    expect(heightOf(k.grown)).toBe(1);
    // an empty city wants a guard more than a beanstalk
    s.units = s.units.filter((u) => u.owner !== 2);
    rivalsAct(s);
    expect(c.build).not.toBe('stalk');
  });

  it('Old Fava minds a beanstalk taller than his own, once it is in the clouds', () => {
    const { s, c } = fresh();
    const k = stalk(s, c, HEIGHTS[1] - 5, ['roots']);
    expect(sense(s, 2).stalk).toBe(false);
    k.grown = HEIGHTS[1];
    expect(sense(s, 2).stalk).toBe(true);
    expect(sense(s, 1).stalk).toBe(false); // (Lady Lima never does)
    expect(threatHolds({ army: 50, guard: 10, hungry: false, stalk: true }, 'stalk')).toBe(true);
    expect(threatHolds({ army: 10, guard: 10, hungry: false, stalk: true }, 'stalk')).toBe(false);
    expect(threatHolds({ army: 50, guard: 10, hungry: false, stalk: false }, 'stalk')).toBe(false);
  });

  it('a saved game keeps its beanstalks, and an older save has none', () => {
    const { s, c } = fresh();
    stalk(s, c, 700, ['leaves']);
    expect(migrate(JSON.parse(JSON.stringify(s)))!.stalks).toEqual(s.stalks);
    const old = JSON.parse(JSON.stringify(newGame(5, { leader: 'T', color: 1 })));
    expect(migrate(old)!.stalks).toBeUndefined();
    expect(() => endTurn(old)).not.toThrow();
  });
});
