// What the land shows (wear, bloom, smog, life) and the music on paper: only for eye and ear, no rule reads them.
import { describe, expect, it } from 'vitest';
import { flocksAt, whalesAt } from '../src/render/life';
import { landWear, sickness } from '../src/render/wear';
import { foundCity, newGame } from '../src/rules/game';
import { tileDist } from '../src/rules/hex';
import { compose, natureAt, restAfter, type Mood } from '../src/ui/compose';

const world = () => {
  const s = newGame(5, { leader: 'T', color: 0 });
  const c = foundCity(s, s.units.find((u) => u.owner === 0 && u.kind === 'seeder')!)!;
  return { s, c };
};

describe('the land shows the planet', () => {
  it('is fresh and in bloom at full health, and worn everywhere when very sick', () => {
    const { s } = world();
    let l = landWear(s);
    expect(Math.max(...l.wear)).toBe(0);
    expect(Math.min(...l.bloom)).toBeGreaterThan(0.7);
    s.health = 10;
    l = landWear(s);
    expect(Math.min(...l.wear)).toBeGreaterThan(0.8);
    expect(Math.max(...l.bloom)).toBe(0);
  });

  it('gets worse step by step with health, already before the first warning at 70', () => {
    const at = [100, 90, 75, 60, 45, 30, 15].map(sickness);
    expect(at[0]).toBe(0);
    expect(at[1]).toBe(0);
    for (let k = 2; k < at.length; k++) expect(at[k]).toBeGreaterThan(at[k - 1]);
  });

  it('is worst round a Factory, fades with distance, and clears when the Factory is cleaned up', () => {
    const { s, c } = world();
    s.health = 60;
    const far = s.tiles.findIndex((_, i) => tileDist(c.at, i, s.w) > 8), side = c.at + 2;
    const clean = landWear(s);
    c.blds.push('factory');
    c.size = 9;
    const dirty = landWear(s);
    expect(dirty.wear[c.at]).toBeGreaterThan(clean.wear[c.at] + 0.3);
    expect(dirty.wear[side]).toBeLessThan(dirty.wear[c.at]);
    expect(dirty.wear[side]).toBeGreaterThan(clean.wear[side]);
    expect(dirty.wear[far]).toBe(clean.wear[far]);
    expect(dirty.smog.has(c.id)).toBe(true);
    c.blds.push('windsun', 'park', 'recycler');
    c.size = 4;
    const healed = landWear(s);
    expect(healed.smog.has(c.id)).toBe(false);
    expect(healed.wear[c.at]).toBeLessThan(clean.wear[c.at]);
    expect(healed.bloom[c.at]).toBeGreaterThan(clean.bloom[c.at]);
  });

  it('birds and whales leave a sick planet and come back', () => {
    expect([100, 75, 60, 40].map(flocksAt)).toEqual([3, 2, 1, 0]);
    expect([100, 40].map(whalesAt)).toEqual([true, false]);
    expect(natureAt({ sea: 0, health: 100 }).birds).toBeGreaterThan(natureAt({ sea: 0, health: 60 }).birds);
    expect(natureAt({ sea: 0, health: 40 }).birds).toBe(0);
    expect(natureAt({ sea: 0, health: 20 }).wind).toBeGreaterThan(natureAt({ sea: 0, health: 100 }).wind * 2);
  });
});

describe('the music on paper', () => {
  const moods: Mood[] = (['sprout', 'steam', 'spark'] as const).flatMap((age) => [100, 60, 20].flatMap((health) => [false, true].map((war) => ({ age, health, war }))));
  it('stays in its scale and in range, comes home, and is neither too short nor too long', () => {
    for (const m of moods) for (let seed = 1; seed <= 30; seed++) {
      const p = compose(seed, m), tuned = p.notes.filter((n) => n.voice !== 'tap' && n.voice !== 'drum');
      for (const n of tuned) {
        expect(p.scale).toContain((((n.pitch - p.root) % 12) + 12) % 12);
        expect(n.pitch).toBeGreaterThanOrEqual(36);
        expect(n.pitch).toBeLessThanOrEqual(91);
        expect(n.len).toBeGreaterThan(0);
      }
      const lead = m.age === 'sprout' ? 'kalimba' : m.age === 'steam' ? 'reed' : 'bell';
      const tune = p.notes.filter((n) => n.voice === lead);
      expect((tune.at(-1)!.pitch - p.root) % 12).toBe(0);
      expect(p.length).toBeGreaterThan(35);
      expect(p.length).toBeLessThan(85);
    }
  });

  it('is a new piece each time, with a long rest between two', () => {
    const m: Mood = { age: 'sprout', health: 100, war: false };
    const tunes = new Set(Array.from({ length: 40 }, (_, k) => compose(k, m).notes.filter((n) => n.voice === 'kalimba').map((n) => n.pitch).join()));
    expect(tunes.size).toBe(40);
    expect(restAfter(() => 0)).toBeGreaterThanOrEqual(30);
  });

  it('war brings a drum, and each age its own instrument', () => {
    const has = (m: Mood, v: string) => compose(3, m).notes.some((n) => n.voice === v);
    expect(has({ age: 'sprout', health: 100, war: true }, 'drum')).toBe(true);
    expect(has({ age: 'sprout', health: 100, war: false }, 'drum')).toBe(false);
    expect(has({ age: 'steam', health: 100, war: false }, 'reed')).toBe(true);
    expect(has({ age: 'spark', health: 100, war: false }, 'bell')).toBe(true);
  });
});
