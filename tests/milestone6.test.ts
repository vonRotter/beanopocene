import { describe, expect, it } from 'vitest';
import { rivalsAct } from '../src/rules/ai';
import { endTurn, foundCity, HARD_START, migrate, newGame, RIVAL_PACE, setResearch } from '../src/rules/game';
import type { GameState, Level } from '../src/rules/state';
import { HELP, helpDid, helpNext, helpNow, helpOn } from '../src/help';

const game = (level: Level, help = false, seed = 2026): GameState => newGame(seed, { leader: 'T', color: 0x4cc9f0 }, level, help);
const seeder = (s: GameState) => s.units.find((u) => u.owner === 0 && u.kind === 'seeder')!;
const scout = (s: GameState) => s.units.find((u) => u.owner === 0 && u.kind === 'scout')!;

/** You and every rival have met, and everyone sees everyone. */
function meetAll(s: GameState): void {
  for (const p of s.players) p.seen.fill(1);
}

describe('levels', () => {
  it('easy rivals make less work and ideas, hard ones more, and you always the same', () => {
    const out = (['easy', 'normal', 'hard'] as Level[]).map((l) => {
      const s = game(l);
      foundCity(s, seeder(s));
      for (const c of s.cities) c.build = null;
      // no head start here (the next test has it): only one turn's pace is compared
      for (const p of s.players) p.ideas = 0;
      // work by people (each has one city)
      const workOf = () => s.players.map((p) => s.cities.find((c) => c.owner === p.id)!.work);
      const ideas0 = s.players.map((p) => p.ideas), work0 = workOf();
      endTurn(s);
      const work1 = workOf();
      return { ideas: s.players.map((p, k) => p.ideas - ideas0[k]), work: work1.map((w, k) => w - work0[k]) };
    });
    const [easy, normal, hard] = out;
    expect(easy.work[0]).toBe(normal.work[0]);
    expect(hard.ideas[0]).toBe(normal.ideas[0]);
    for (const k of [1, 2]) {
      expect(easy.work[k]).toBeLessThan(normal.work[k]);
      expect(hard.work[k]).toBeGreaterThan(normal.work[k]);
      expect(easy.ideas[k]).toBeLessThanOrEqual(normal.ideas[k]);
      expect(hard.ideas[k]).toBeGreaterThanOrEqual(normal.ideas[k]);
    }
    expect(RIVAL_PACE.easy).toBeLessThan(1);
  });

  it('hard rivals start with a head start; others start even', () => {
    const hard = game('hard'), normal = game('normal');
    for (const k of [1, 2]) {
      expect(hard.players[k].ideas).toBe(HARD_START.ideas);
      expect(hard.cities.find((c) => c.owner === k)!.work).toBe(HARD_START.work);
      expect(normal.players[k].ideas).toBe(0);
    }
    expect(hard.players[0].ideas).toBe(0);
  });

  it('easy rivals never start a war, however angry; normal ones do', () => {
    const wars = (l: Level) => {
      const s = game(l);
      foundCity(s, seeder(s));
      meetAll(s);
      s.turn = 60;
      let n = 0;
      for (let k = 0; k < 30; k++) {
        for (const p of s.players) if (p.dip) { p.dip.mood = -10; p.dip.since = 0; }
        n += rivalsAct(s).filter((e) => e.kind === 'war' || e.kind === 'threat').length;
        s.turn++;
      }
      return { n, war: s.players.some((p) => p.dip?.war) };
    };
    expect(wars('easy')).toEqual({ n: 0, war: false });
    expect(wars('normal').war).toBe(true);
  });

  it('old saves load as normal games without help', () => {
    const s = game('hard', true);
    const old = JSON.parse(JSON.stringify(s));
    old.v = 6;
    delete old.level;
    delete old.help;
    const m = migrate(old)!;
    expect(m.v).toBe(7);
    expect(m.level).toBe('normal');
    expect(m.help).toBe(-1);
  });
});

describe("Sprout's help", () => {
  it('is off unless asked for', () => {
    expect(game('normal').help).toBe(-1);
    expect(helpNow(game('normal'))).toBeNull();
    expect(game('normal', true).help).toBe(0);
  });

  it('each step waits for its own action, in order', () => {
    const s = game('normal', true);
    expect(helpNow(s)?.id).toBe('move');
    // founding a city is not what Sprout asked for yet
    expect(helpDid(s, 'found')).toBe(false);
    expect(helpDid(s, 'move')).toBe(true);
    expect(helpNow(s)?.id).toBe('found');
    foundCity(s, seeder(s));
    expect(helpDid(s, 'found')).toBe(true);
    expect(helpNow(s)?.id).toBe('build');
    expect(helpDid(s, 'build')).toBe(true);
    expect(helpNow(s)?.id).toBe('research');
    setResearch(s, 0, 'fire');
    expect(helpDid(s, 'research')).toBe(true);
    expect(helpNow(s)?.id).toBe('end');
    expect(helpDid(s, 'end')).toBe(true);
    endTurn(s);
    expect(helpNow(s)?.id).toBe('explore');
    helpNext(s);
    // the next tips wait, hidden, until the game gets there
    expect(HELP[s.help].id).toBe('met');
    expect(helpNow(s)).toBeNull();
    meetAll(s);
    expect(helpNow(s)?.id).toBe('met');
  });

  it('skips steps the player already did on their own', () => {
    const s = game('normal', true);
    foundCity(s, seeder(s));
    // a city exists: moving and founding are passed, the city's build is next
    expect(helpNow(s)?.id).toBe('build');
    setResearch(s, 0, 'fire');
    helpDid(s, 'build');
    expect(helpNow(s)?.id).toBe('end');
  });

  it('finishes after the last tip, and can be turned on again', () => {
    const s = game('normal', true);
    s.turn = 30;
    s.health = 90;
    foundCity(s, seeder(s));
    setResearch(s, 0, 'fire');
    meetAll(s);
    // everything early is passed; the tips are due
    expect(helpNow(s)?.id).toBe('met');
    helpNext(s);
    expect(helpNow(s)?.id).toBe('planet');
    helpNext(s);
    expect(helpNow(s)?.id).toBe('win');
    helpNext(s);
    expect(s.help).toBe(-1);
    helpOn(s);
    expect(helpNow(s)?.id).toBe('met');
    expect(scout(s)).toBeTruthy();
  });
});
