import { describe, expect, it } from 'vitest';
import { playTurn, rivalsAct, siteFor } from '../src/rules/ai';
import { landOwners } from '../src/rules/borders';
import { defenseOf, fight, winChance } from '../src/rules/combat';
import { dealAnswer, declareWar, makeDeal, makePeace, peaceAnswer, stance } from '../src/rules/diplomacy';
import { addUnit, canEnter, cityWork, foundCity, foundProblem, met, newGame, step, tradeIdeas, type TurnEvent } from '../src/rules/game';
import { neighbors, tileDist } from '../src/rules/hex';
import type { GameState } from '../src/rules/state';
import { UNITS } from '../src/rules/units';

/** A game with your first city founded. */
function fresh(seed = 2026): { s: GameState; home: number } {
  const s = newGame(seed, { leader: 'T', color: 0x4cc9f0 });
  const c = foundCity(s, s.units.find((u) => u.owner === 0 && u.kind === 'seeder')!)!;
  return { s, home: c.at };
}

/** Two open plains tiles side by side, far from every city, for a fight. */
function field(s: GameState): [number, number] {
  for (let i = 0; i < s.tiles.length; i++) {
    if (s.cities.some((c) => tileDist(c.at, i, s.w) < 5)) continue;
    const j = neighbors(i, s.w, s.h).find((k) => !s.cities.some((c) => tileDist(c.at, k, s.w) < 5));
    if (j === undefined || !['meadow', 'plains'].includes(s.tiles[i].t) || !['meadow', 'plains'].includes(s.tiles[j].t)) continue;
    for (const k of [i, j]) {
      s.tiles[k].t = 'plains';
      s.tiles[k].river = false;
    }
    return [i, j];
  }
  throw new Error('no field');
}

describe('combat', () => {
  it('equal fighters on open ground: even odds; ground and fortifying help the defender', () => {
    const { s } = fresh();
    const [a, b] = field(s);
    const me = addUnit(s, 0, 'stick', a), them = addUnit(s, 2, 'stick', b);
    expect(winChance(s, me, b)).toBeCloseTo(0.5, 5);
    them.fortified = true;
    expect(winChance(s, me, b)).toBeLessThan(0.5);
    them.fortified = false;
    s.tiles[b].t = 'hills';
    expect(defenseOf(s, them)).toBeCloseTo(UNITS.stick.defense * 1.5);
    expect(winChance(s, me, b)).toBeLessThan(0.5);
  });

  it('a fight needs a war, takes all moves, and the loser is gone', () => {
    const { s } = fresh();
    const [a, b] = field(s);
    const me = addUnit(s, 0, 'crawler', a);
    addUnit(s, 2, 'stick', b);
    expect(fight(s, me, b)).toBeNull();
    declareWar(s, 2, true);
    const before = s.units.length;
    const f = fight(s, me, b)!;
    expect(f).toBeTruthy();
    expect(s.units.length).toBe(before - 1);
    expect(me.moves).toBe(0);
    expect(s.units.some((u) => u.id === (f.won ? f.defender.id : f.attacker.id))).toBe(false);
  });

  it('the same saved game gives the same fight', () => {
    const { s } = fresh();
    const [a, b] = field(s);
    addUnit(s, 0, 'stick', a);
    addUnit(s, 2, 'stick', b);
    declareWar(s, 2, true);
    const copy: GameState = JSON.parse(JSON.stringify(s));
    const f1 = fight(s, s.units.at(-2)!, b)!;
    const f2 = fight(copy, copy.units.at(-2)!, b)!;
    expect(f2).toEqual(f1);
  });

  it('a Slinger throws from two tiles away and is never beaten by a throw', () => {
    const { s } = fresh();
    const [a, b] = field(s);
    const c = neighbors(b, s.w, s.h).find((k) => tileDist(k, a, s.w) === 2 && s.tiles[k].t !== 'ocean' && s.tiles[k].t !== 'coast')!;
    s.tiles[c].t = 'plains';
    const sl = addUnit(s, 0, 'slinger', c);
    addUnit(s, 2, 'guard', a);
    declareWar(s, 2, true);
    const f = fight(s, sl, a)!;
    expect(f.thrown).toBe(true);
    expect(s.units.includes(sl)).toBe(true);
  });
});

describe('taking cities', () => {
  it('beans that never fight run home; an empty city at war is taken', () => {
    const { s } = fresh();
    const rival = s.cities.find((c) => c.owner === 2)!;
    // the rival's own units leave; a scout of theirs stands next to the city
    s.units = s.units.filter((u) => u.owner !== 2);
    const out = neighbors(rival.at, s.w, s.h).filter((j) => canEnter(s, { ...s.units[0], owner: 0, kind: 'stick' }, j));
    const [x, y] = out;
    const scout = addUnit(s, 2, 'scout', x);
    const me = addUnit(s, 0, 'stick', y);
    expect(canEnter(s, me, rival.at)).toBe(false); // peace
    declareWar(s, 2, true);
    const ev: TurnEvent[] = [];
    // the scout runs home when the stick-bean steps onto it
    if (tileDist(y, x, s.w) === 1) {
      expect(step(s, me, x, ev)).toBe(true);
      expect(ev.some((e) => e.kind === 'sentHome')).toBe(true);
      expect(scout.at).toBe(rival.at);
      me.moves = 1;
    }
    // the city holds only a scout (it never fights): the stick-bean walks in and takes it
    expect(step(s, me, rival.at, ev)).toBe(true);
    expect(rival.owner).toBe(0);
    expect(ev.some((e) => e.kind === 'captured' && e.other === 2)).toBe(true);
    // Fava had one city and no seeder: they are out
    expect(s.players[2].alive).toBe(false);
    expect(ev.some((e) => e.kind === 'gone' && e.owner === 2)).toBe(true);
  });
});

describe('borders', () => {
  it('a city claims the land around it; nobody founds a city in another people\'s land', () => {
    const { s } = fresh();
    const rival = s.cities.find((c) => c.owner === 1)!;
    const land = landOwners(s);
    for (const j of neighbors(rival.at, s.w, s.h)) expect(land[j]).toBe(1);
    rival.size = 6;
    const far = landOwners(s);
    const edge = [...Array(s.tiles.length).keys()].find((i) => tileDist(i, rival.at, s.w) === 3 && far[i] === 1 && s.tiles[i].t === 'plains' || tileDist(i, rival.at, s.w) === 3 && far[i] === 1 && s.tiles[i].t === 'meadow');
    if (edge !== undefined && !s.cities.some((c) => c !== rival && tileDist(c.at, edge, s.w) < 3)) {
      const seeder = addUnit(s, 0, 'seeder', edge);
      expect(foundProblem(s, seeder)).toBe('theirLand');
    }
  });

  it('a city never works another people\'s land', () => {
    const { s } = fresh();
    const land = landOwners(s);
    for (const c of s.cities) for (const t of cityWork(s, c).tiles) expect(land[t] < 0 || land[t] === c.owner).toBe(true);
  });
});

describe('diplomacy', () => {
  it('starting a war makes every rival think less of you', () => {
    const { s } = fresh();
    declareWar(s, 2, true);
    expect(stance(s, 2).war).toBe(true);
    expect(stance(s, 2).mood).toBe(-4);
    expect(stance(s, 1).mood).toBe(-2);
    expect(stance(s, 1).notes.at(-1)?.key).toBe('youWarOther');
  });

  it('peace takes a few turns of war; then it is accepted', () => {
    const { s } = fresh();
    declareWar(s, 1, false);
    expect(peaceAnswer(s, 1)).toBe('tooSoon');
    s.turn += 5;
    expect(peaceAnswer(s, 1)).toBeNull();
    makePeace(s, 1);
    expect(stance(s, 1).war).toBe(false);
  });

  it('the Lima League trades with a stranger; the Fava Folk want a friend first', () => {
    const { s } = fresh();
    expect(dealAnswer(s, 1)).toBeNull();
    expect(dealAnswer(s, 2)).toBe('notFriends');
    makeDeal(s, 1);
    expect(dealAnswer(s, 1)).toBe('already');
    // a deal gives an idea to cities by the water or a road
    const mine = s.cities.find((c) => c.owner === 0)!;
    const open = neighbors(mine.at, s.w, s.h).some((j) => ['ocean', 'coast'].includes(s.tiles[j].t) || s.tiles[j].road);
    expect(tradeIdeas(s, mine)).toBe(open ? 1 : 0);
    declareWar(s, 1, true);
    expect(stance(s, 1).deal).toBe(false);
  });
});

describe('the rivals', () => {
  it('spread out, research, and work their land, with no crowds of fighters', () => {
    for (const seed of [42, 2026]) {
      const { s } = fresh(seed);
      for (let t = 0; t < 80; t++) playTurn(s);
      for (const r of [1, 2]) {
        const cities = s.cities.filter((c) => c.owner === r);
        expect(cities.length).toBeGreaterThanOrEqual(2);
        expect(s.players[r].known.length).toBeGreaterThan(5);
        const fighters = s.units.filter((u) => u.owner === r && !UNITS[u.kind].civil).length;
        // guards (two at most per city) and, at war, a small army
        const army = stance(s, r).war ? Math.ceil(cities.length / 2) + 1 : 0;
        expect(fighters).toBeLessThanOrEqual(cities.length * 2 + army);
      }
      expect(s.tiles.some((t) => t.imp)).toBe(true);
    }
  });

  it('a war for being stronger comes with a threat first', () => {
    const { s } = fresh(42);
    const seen: { kind: string; turn: number }[] = [];
    for (let t = 0; t < 150; t++) for (const e of playTurn(s)) if (e.owner === 2 && (e.kind === 'threat' || e.kind === 'war')) seen.push({ kind: e.kind, turn: s.turn });
    const war = seen.find((e) => e.kind === 'war');
    if (war) {
      const threat = seen.find((e) => e.kind === 'threat');
      expect(threat).toBeTruthy();
      expect(war.turn - threat!.turn).toBeGreaterThanOrEqual(8);
    }
  });

  it('at war, they march on an undefended city and take it', () => {
    const { s } = fresh(5);
    let taken = false;
    for (let t = 0; t < 150 && !taken; t++) {
      for (const r of [1, 2]) if (s.turn >= 30 && !stance(s, r).war && met(s, r).includes(0)) declareWar(s, r, false);
      // you keep no guards
      s.units = s.units.filter((u) => u.owner !== 0 || UNITS[u.kind].civil);
      taken = playTurn(s).some((e) => e.kind === 'captured');
    }
    expect(taken).toBe(true);
  });

  it('a seeder settles where its people have looked, not under the clouds', () => {
    const { s } = fresh();
    const r = 1, cap = s.cities.find((c) => c.owner === r)!;
    const site = siteFor(s, r, cap.at);
    if (site >= 0) expect(s.players[r].seen[site]).toBe(1);
  });

  it('meeting a people shows where its capital is', () => {
    const { s } = fresh();
    const rival = s.cities.find((c) => c.owner === 1)!;
    s.players[0].seen[rival.at] = 0;
    const mine = s.cities.find((c) => c.owner === 0)!;
    // a rival scout next to your city: you have met
    addUnit(s, 1, 'scout', neighbors(mine.at, s.w, s.h).find((j) => canEnter(s, s.units.find((u) => u.owner === 0)!, j))!);
    s.players[0].seen[s.units.at(-1)!.at] = 1;
    rivalsAct(s);
    expect(s.players[0].seen[rival.at]).toBe(1);
    expect(s.players[1].seen[mine.at]).toBe(1);
  });
});
