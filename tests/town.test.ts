// How towns grow on the board (src/render/townplan.ts): out over the edge of their tile, without anything moving about.
import { describe, expect, it } from 'vitest';
import { HOUSE_R, houseCount, housesOf, LOTS, storeys, townGround, type Plot } from '../src/render/townplan';
import { canStand, newGame } from '../src/rules/game';
import { center, neighbors, tileAt } from '../src/rules/hex';
import type { City, GameState } from '../src/rules/state';
import { WORLDS } from '../src/rules/worlds';

const far = (a: Plot, b: Plot) => Math.hypot(a.x - b.x, a.z - b.z);
/** Towns all over many maps: at every start, and on land here and there. */
const towns: { s: GameState; c: City }[] = [];
for (const world of WORLDS) for (let seed = 1; seed <= 12; seed++) {
  const s = newGame(seed, { leader: 'T', color: 1 }, 'normal', false, world);
  const spots = [...s.starts, ...s.tiles.map((_, i) => i).filter((i) => i % 37 === seed && canStand(s, i) && !s.finds!.some((f) => f.at === i) && !s.tiles[i].place)];
  // (these towns are thought up: the rivals' first cities are not in their way)
  s.cities = [];
  for (const at of spots) towns.push({ s, c: { id: 1, owner: 0, at, size: 1, blds: [], wonders: [] } as unknown as City });
}

describe('a town', () => {
  it('has a lot for every building and wonder, and none of them stand in each other', () => {
    let small = 0;
    for (const { s, c } of towns) {
      const { lots } = townGround(s, c), all = LOTS.map((k) => lots[k]);
      for (const a of all) {
        if (a.r < 0.19) small++;
        for (const b of all) if (a !== b) expect(far(a, b)).toBeGreaterThanOrEqual(a.r < 0.19 || b.r < 0.19 ? 0.15 : 0.29);
      }
    }
    // squeezed in at home only where cliffs and deep sea leave no room
    expect(small / (towns.length * LOTS.length)).toBeLessThan(0.02);
  });

  it('gets more houses with every size, and those that stand stay where they are', () => {
    let full = 0;
    for (const { s, c } of towns) {
      const g = townGround(s, c);
      for (let size = 1; size < 20; size++) {
        const now = housesOf(g, size, []), next = housesOf(g, size + 1, []);
        expect(next.slice(0, now.length)).toEqual(now);
        if (next.length === houseCount(size + 1)) full++;
      }
      // a new building takes the room of a house or two, which move to the edge of the town; no other moves
      const before = housesOf(g, 6, []), after = housesOf(g, 6, ['granary']);
      expect(before.filter((p) => !after.includes(p)).length).toBeLessThanOrEqual(4);
      expect(after.every((p) => far(p, g.lots.granary) >= g.lots.granary.r + 0.09)).toBe(true);
    }
    expect(full / (towns.length * 19)).toBeGreaterThan(0.95);
  });

  it('spills over its tile when it grows, and only onto land and shallows that are free', () => {
    const out = (size: number) => {
      let n = 0;
      for (const { s, c } of towns) if (housesOf(townGround(s, c), size, ['granary', 'library']).some((p) => p.tile !== c.at)) n++;
      return n / towns.length;
    };
    expect(out(1)).toBeLessThan(0.03); // (a river through the middle of the tile leaves little room)
    expect(out(6)).toBeGreaterThan(0.95);
    for (const { s, c } of towns) {
      const g = townGround(s, c), m = center(c.at, s.w);
      for (const p of [...g.houses, ...LOTS.map((k) => g.lots[k])]) {
        expect(tileAt(m.x + p.x, m.z + p.z, s.w, s.h)).toBe(p.tile);
        expect(s.tiles[p.tile].t).not.toBe('ocean');
        expect(p.wet).toBe(s.tiles[p.tile].t === 'coast');
        if (p.tile === c.at) continue;
        expect(s.finds!.some((f) => f.at === p.tile) || !!s.tiles[p.tile].place).toBe(false);
        // whoever stands in the middle of the next tile still has room
        const o = center(p.tile, s.w);
        expect(Math.hypot(m.x + p.x - o.x, m.z + p.z - o.z)).toBeGreaterThan(0.43);
      }
    }
  });

  it('leaves roads and rivers open, and makes room for a neighbouring city', () => {
    for (const { s, c } of towns.filter((_, k) => k % 5 === 0)) {
      const near = neighbors(c.at, s.w, s.h).filter((i) => canStand(s, i));
      for (const i of near) s.tiles[i].road = true;
      s.cities = [c];
      const m = center(c.at, s.w), g = townGround(s, c);
      for (const p of g.houses) for (const i of near) {
        const q = center(i, s.w), dx = q.x - m.x, dz = q.z - m.z, k = Math.max(0, Math.min(1, (p.x * dx + p.z * dz) / (dx * dx + dz * dz)));
        expect(Math.hypot(p.x - dx * k, p.z - dz * k)).toBeGreaterThanOrEqual(HOUSE_R * 0.8 + 0.099);
      }
      for (const i of near) s.tiles[i].road = false;
      s.cities = [];
    }
    const { s, c } = towns[0], there = neighbors(neighbors(c.at, s.w, s.h)[0], s.w, s.h)[0];
    const o = { ...c, id: 2, at: there } as City;
    s.cities = [c, o];
    const a = townGround(s, c), b = townGround(s, o), m = center(c.at, s.w), n = center(there, s.w);
    for (const p of a.houses) for (const q of b.houses) expect(Math.hypot(m.x + p.x - n.x - q.x, m.z + p.z - n.z - q.z)).toBeGreaterThan(0.12);
    s.cities = [];
  });

  it('builds its oldest houses higher as it grows', () => {
    expect([storeys(3, 0), storeys(4, 0), storeys(4, 2), storeys(8, 0), storeys(8, 2)]).toEqual([1, 2, 1, 3, 2]);
  });
});
