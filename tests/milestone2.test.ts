import { describe, expect, it } from 'vitest';
import {
  buildOptions, cityWork, endTurn, findPath, foundCity, ideasPerTurn, jobProblem, maxMoves, migrate, moveCost, needFor, newGame,
  pathTurns, setResearch, startJob, turnsToLearn, addUnit, CLEAR_WORK,
} from '../src/rules/game';
import { neighbors } from '../src/rules/hex';
import { available, TECHS, TECH_IDS } from '../src/rules/techs';
import { UNITS } from '../src/rules/units';

const fresh = () => {
  const s = newGame(5, { leader: 'Test', color: 0xff5d73 });
  const c = foundCity(s, s.units.find((u) => u.kind === 'seeder')!)!;
  return { s, c };
};

describe('the tech tree', () => {
  it('every tech can be reached from Gathering, and the costs rise with the ages', () => {
    const known = ['gathering'] as typeof TECH_IDS;
    for (let k = 0; k < 40 && known.length < TECH_IDS.length; k++) known.push(...available(known).slice(0, 1));
    expect(new Set(known).size).toBe(TECH_IDS.length);
    const avg = (age: string) => TECH_IDS.filter((i) => TECHS[i].age === age && i !== 'gathering').reduce((n, i) => n + TECHS[i].cost, 0);
    expect(avg('steam') / 7).toBeGreaterThan(avg('sprout') / 8);
    expect(avg('spark') / 5).toBeGreaterThan(avg('steam') / 7);
  });
});

describe('research', () => {
  it('a city makes ideas and a chosen tech is learned in time', () => {
    const { s } = fresh();
    expect(ideasPerTurn(s, 0)).toBeGreaterThan(0);
    expect(setResearch(s, 0, 'clay')).toBe(false); // needs Fire Keeping first
    expect(setResearch(s, 0, 'fire')).toBe(true);
    const turns = turnsToLearn(s, 0);
    expect(turns).toBeLessThan(15);
    let learned = false;
    for (let t = 0; t < turns; t++) learned ||= endTurn(s).some((e) => e.kind === 'learned' && e.owner === 0 && e.tech === 'fire');
    expect(learned).toBe(true);
    expect(s.players[0].known).toContain('fire');
    expect(s.players[0].research).toBeNull();
  });
  it('rivals research on their own', () => {
    const { s } = fresh();
    for (let t = 0; t < 40; t++) endTurn(s);
    expect(s.players[1].known.length).toBeGreaterThan(1);
  });
});

describe('buildings', () => {
  it('open with research and change what a city makes', () => {
    const { s, c } = fresh();
    expect(buildOptions(s, c)).not.toContain('library');
    s.players[0].known.push('fire', 'clay', 'letters', 'stone');
    expect(buildOptions(s, c)).toEqual(expect.arrayContaining(['library', 'granary', 'workshop', 'slinger']));
    const before = cityWork(s, c).total;
    c.blds.push('library', 'workshop');
    const after = cityWork(s, c).total;
    expect(after.ideas).toBeGreaterThan(before.ideas);
    expect(after.work).toBeGreaterThanOrEqual(before.work);
    expect(buildOptions(s, c)).not.toContain('library');
  });
  it('a finished building leaves the city free to choose again', () => {
    const { s, c } = fresh();
    s.players[0].known.push('fire', 'clay');
    c.build = 'granary';
    c.work = 29;
    const ev = endTurn(s);
    expect(ev.some((e) => e.kind === 'built' && e.building === 'granary')).toBe(true);
    expect(c.blds).toContain('granary');
    expect(c.build).toBeNull();
  });
  it('a finished unit does not repeat: the city waits for a choice', () => {
    const { s, c } = fresh();
    c.build = 'scout';
    c.work = UNITS.scout.cost;
    const before = s.units.length;
    const ev = endTurn(s);
    expect(s.units.length).toBe(before + 1);
    expect(c.build).toBeNull();
    expect(ev.some((e) => e.kind === 'idle' && e.city === c.id)).toBe(true);
  });
  it('a granary keeps half the food when the city grows', () => {
    const { s, c } = fresh();
    c.blds.push('granary');
    c.food = needFor(s, c) - 1;
    endTurn(s);
    expect(c.size).toBe(2);
    expect(c.food).toBeGreaterThanOrEqual(Math.floor(15 / 2));
  });
  it('Medicine: a fifth less food to grow', () => {
    const { s, c } = fresh();
    const n = needFor(s, c);
    s.players[0].known.push('medicine');
    expect(needFor(s, c)).toBe(Math.round(n * 0.8));
  });
});

describe('Gardener work', () => {
  it('needs the right tech and ground', () => {
    const { s, c } = fresh();
    const g = addUnit(s, 0, 'gardener', c.at);
    expect(jobProblem(s, g, 'farm')).toBe('notKnown');
    s.players[0].known.push('farming');
    expect(jobProblem(s, g, 'farm')).toBe('cannotFarm'); // not on the city itself
    expect(jobProblem(s, g, 'road')).toBe('notKnown'); // roads need the Wheel
    s.players[0].known.push('wheel');
    expect(jobProblem(s, g, 'road')).toBe('already'); // a city is a road
  });
  it('a farm takes four turns and adds food; moving stops the work', () => {
    const { s, c } = fresh();
    s.players[0].known.push('farming');
    const spot = neighbors(c.at, s.w, s.h).find((j) => ['meadow', 'plains'].includes(s.tiles[j].t) && !s.tiles[j].bonus);
    if (spot === undefined) return;
    const g = addUnit(s, 0, 'gardener', spot);
    expect(startJob(s, g, 'farm')).toBe(true);
    for (let t = 0; t < 3; t++) endTurn(s);
    expect(s.tiles[spot].imp).toBeNull();
    expect(g.moves).toBe(0);
    endTurn(s);
    expect(s.tiles[spot].imp).toBe('farm');
    expect(g.job).toBeNull();
  });
  it('clearing a forest gives work to the nearest city; planting makes one', () => {
    const { s, c } = fresh();
    s.players[0].known.push('fire', 'stone', 'farming');
    const spot = neighbors(c.at, s.w, s.h)[0];
    s.tiles[spot].t = 'forest';
    s.tiles[spot].imp = null;
    const g = addUnit(s, 0, 'gardener', spot);
    c.build = null;
    const w0 = c.work;
    startJob(s, g, 'clear');
    for (let t = 0; t < 3; t++) endTurn(s);
    expect(s.tiles[spot].t).toBe('plains');
    expect(c.work).toBeGreaterThanOrEqual(w0 + CLEAR_WORK);
    g.moves = 1;
    startJob(s, g, 'plant');
    for (let t = 0; t < 5; t++) endTurn(s);
    expect(s.tiles[spot].t).toBe('forest');
  });
  it('roads make walking cheaper, and Rails adds a move', () => {
    const { s, c } = fresh();
    const a = neighbors(c.at, s.w, s.h).find((j) => s.tiles[j].t !== 'mountains' && s.tiles[j].t !== 'coast' && s.tiles[j].t !== 'ocean')!;
    expect(moveCost(s, c.at, a)).toBe(s.tiles[a].t === 'forest' || s.tiles[a].t === 'hills' || s.tiles[a].t === 'marsh' ? 2 : 1);
    s.tiles[a].road = true;
    expect(moveCost(s, c.at, a)).toBeCloseTo(1 / 3);
    const u = addUnit(s, 0, 'stick', c.at);
    expect(pathTurns(s, u, findPath(s, u, a)!)).toEqual([1]);
    expect(maxMoves(s, u)).toBe(1);
    s.players[0].known.push('rails');
    expect(maxMoves(s, u)).toBe(2);
  });
});

describe('saves', () => {
  it('an early-build save (version 1) loads', () => {
    const { s } = fresh();
    const old = JSON.parse(JSON.stringify(s));
    old.v = 1;
    delete old.rng;
    delete old.health;
    delete old.stage;
    delete old.over;
    delete old.level;
    delete old.help;
    for (const t of old.tiles) { delete t.imp; delete t.road; }
    for (const p of old.players) { delete p.known; delete p.research; delete p.ideas; delete p.dip; }
    for (const c of old.cities) { delete c.blds; delete c.orig; delete c.wonders; }
    for (const u of old.units) { delete u.job; delete u.aboard; }
    const m = migrate(old)!;
    expect(m.v).toBe(7);
    expect(m.level).toBe('normal');
    expect(m.help).toBe(-1);
    expect(m.units.every((u) => u.aboard === -1)).toBe(true);
    expect(m.over).toBeNull();
    expect(m.cities[0].wonders).toEqual([]);
    expect(m.health).toBe(100);
    expect(m.players[1].dip?.pact).toBe(false);
    expect(m.players[1].dip?.war).toBe(false);
    expect(m.cities.every((c) => c.orig === c.owner)).toBe(true);
    expect(m.players[0].known).toEqual(['gathering']);
    expect(m.cities[0].blds).toEqual([]);
    expect(endTurn(m)).toBeTruthy();
    expect(migrate({ nonsense: true })).toBeNull();
  });
});
