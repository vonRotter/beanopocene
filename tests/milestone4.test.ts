import { describe, expect, it } from 'vitest';
import { playTurn } from '../src/rules/ai';
import { breakPacts, makePact, pactAnswer, stance } from '../src/rules/diplomacy';
import { addUnit, endTurn, foundCity, newGame, startJob } from '../src/rules/game';
import { neighbors } from '../src/rules/hex';
import { cityFootprint, FACTORY_HARM, footprint, planetTurn, stageOf } from '../src/rules/planet';
import type { GameState } from '../src/rules/state';

function fresh(seed = 2026): { s: GameState; c: ReturnType<typeof foundCity> & object } {
  const s = newGame(seed, { leader: 'T', color: 0x4cc9f0 });
  const c = foundCity(s, s.units.find((u) => u.owner === 0 && u.kind === 'seeder')!)!;
  return { s, c };
}

describe('the planet', () => {
  it('starts fresh; a small world barely moves it', () => {
    const { s } = fresh();
    expect(s.health).toBe(100);
    expect(footprint(s).total).toBeGreaterThan(0); // forests breathe, nothing harms yet
  });

  it('big cities and factories harm it; a Wind and Sun Farm takes most of the smoke; green buildings heal', () => {
    const { s, c } = fresh();
    c.size = 10;
    const big = cityFootprint(s, c).harm;
    expect(big).toBeGreaterThan(0);
    c.blds.push('factory');
    expect(cityFootprint(s, c).harm).toBeCloseTo(big + FACTORY_HARM);
    c.blds.push('windsun');
    expect(cityFootprint(s, c).harm).toBeLessThan(big + FACTORY_HARM / 2);
    c.blds.push('park', 'recycler');
    const f = cityFootprint(s, c);
    expect(f.heal).toBeGreaterThan(0);
    s.players[0].known.push('cleaner');
    expect(cityFootprint(s, c).harm).toBeLessThan(f.harm);
  });

  it('clearing a forest hurts it once; planting one helps', () => {
    const { s, c } = fresh();
    s.players[0].known.push('farming', 'fire', 'stone');
    const spot = neighbors(c.at, s.w, s.h).find((j) => ['meadow', 'plains', 'forest'].includes(s.tiles[j].t))!;
    s.tiles[spot].t = 'forest';
    s.health = 90;
    const g = addUnit(s, 0, 'gardener', spot);
    expect(startJob(s, g, 'clear')).toBe(true);
    for (let k = 0; k < 3; k++) endTurn(s);
    expect(s.tiles[spot].t).toBe('plains');
    const after = s.health;
    expect(after).toBeLessThan(90 + 3 * footprint(s).total);
    expect(startJob(s, g, 'plant')).toBe(true);
    for (let k = 0; k < 5; k++) endTurn(s);
    expect(s.tiles[spot].t).toBe('forest');
    expect(s.health).toBeGreaterThan(after);
  });

  it('a sick planet dries land and raises the sea; a healthy one turns it back', () => {
    const { s, c } = fresh();
    c.size = 8;
    s.health = 35;
    s.stage = stageOf(35);
    let dry = 0, flood = 0;
    for (let k = 0; k < 80; k++) for (const e of planetTurn(s)) { if (e.kind === 'dry') dry++; if (e.kind === 'flood') flood++; }
    expect(dry + flood).toBeGreaterThan(0);
    const changed = s.tiles.filter((t) => t.was).length;
    expect(changed).toBeGreaterThan(0);
    s.health = 100;
    let green = 0;
    for (let k = 0; k < 200; k++) for (const e of planetTurn(s)) if (e.kind === 'green') green++;
    expect(green).toBeGreaterThan(0);
    expect(s.tiles.filter((t) => t.was).length).toBeLessThan(changed);
  });

  it('stages are announced once, with no flicker on the way back up', () => {
    const { s } = fresh();
    s.health = 69;
    const down = planetTurn(s).filter((e) => e.kind === 'stage');
    expect(down).toHaveLength(1);
    expect(s.stage).toBe(1);
    s.health = 71;
    expect(planetTurn(s).filter((e) => e.kind === 'stage')).toHaveLength(0);
    s.health = 74;
    expect(planetTurn(s).filter((e) => e.kind === 'stage')).toHaveLength(1);
    expect(s.stage).toBe(0);
  });
});

describe('the Green Pact', () => {
  it('the Lima League signs; the Fava Folk only once the haze is plain', () => {
    const { s } = fresh();
    expect(pactAnswer(s, 1)).toBeNull();
    expect(pactAnswer(s, 2)).toBe('noPact');
    s.health = 45;
    expect(pactAnswer(s, 2)).toBeNull();
  });

  it('a Factory of yours under a pact breaks it, and everyone remembers', () => {
    const { s, c } = fresh();
    makePact(s, 1);
    const before = stance(s, 2).mood;
    s.players[0].known.push('fire', 'stone', 'wheel', 'bronze', 'iron', 'steam', 'factories');
    c.build = 'factory';
    c.work = 200;
    const ev = endTurn(s);
    expect(ev.some((e) => e.kind === 'pactBroken')).toBe(true);
    expect(stance(s, 1).pact).toBe(false);
    expect(stance(s, 2).mood).toBeLessThan(before);
    expect(breakPacts(s)).toBe(false);
  });

  it('rivals under a pact build no Factories, and do not ask over and over', () => {
    const { s } = fresh(2026);
    makePact(s, 1);
    makePact(s, 2);
    let offers = 0;
    for (let t = 0; t < 160; t++) for (const e of playTurn(s)) if (e.kind === 'pactOffer') offers++;
    for (const c of s.cities.filter((x) => x.owner !== 0)) expect(c.blds).not.toContain('factory');
    expect(offers).toBe(0);
  });
});

describe('pact offers', () => {
  it('stop after two refusals', async () => {
    const { declinePact } = await import('../src/rules/diplomacy');
    const { s } = fresh(2026);
    s.health = 40;
    let offers = 0;
    for (let t = 0; t < 200 && s.players[0].alive; t++) {
      for (const e of playTurn(s)) if (e.kind === 'pactOffer') { offers++; declinePact(s, e.owner!); }
      s.health = 40;
    }
    expect(offers).toBeGreaterThan(0);
    expect(offers).toBeLessThanOrEqual(4);
  });
});
