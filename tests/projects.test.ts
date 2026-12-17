// Planet projects, retiring a Factory, the World Garden waiting for the planet, and Gardeners that keep working.
import { describe, expect, it } from 'vitest';
import { keepWorking, playTurn, rivalsAct } from '../src/rules/ai';
import {
  addUnit, buildOptions, cityWork, droneTiles, endTurn, foundCity, gardenWaiting, migrate, newGame, retireFactory, retireProblem, waiting,
} from '../src/rules/game';
import { neighbors, tileDist } from '../src/rules/hex';
import { cityFootprint, FACTORY_HARM, footprint, PLANT_HEAL } from '../src/rules/planet';
import { DRONE_FORESTS, PROJECTS, RIVER_ONCE, SUNROOF_HEAL } from '../src/rules/projects';
import type { City, GameState } from '../src/rules/state';
import { PROJECT_POINTS, scoreOf, winner } from '../src/rules/wonders';

function fresh(seed = 2026): { s: GameState; c: City } {
  const s = newGame(seed, { leader: 'T', color: 0x4cc9f0 });
  const c = foundCity(s, s.units.find((u) => u.owner === 0 && u.kind === 'seeder')!)!;
  return { s, c };
}

/** Finishes a project in a city at the end of the turn. */
function finish(s: GameState, c: City, k: keyof typeof PROJECTS) {
  c.build = k;
  c.work = PROJECTS[k].cost;
  return endTurn(s);
}

describe('planet projects', () => {
  it('research opens them; each people builds each one once, in one city at a time', () => {
    const { s, c } = fresh();
    expect(buildOptions(s, c)).not.toContain('riverclean');
    s.players[0].known.push('medicine');
    expect(buildOptions(s, c)).toContain('riverclean');
    // a second city does not see a project the first one is building
    const far = s.tiles.findIndex((t, i) => tileDist(i, c.at, s.w) >= 4 && tileDist(i, s.cities[1].at, s.w) >= 4 && tileDist(i, s.cities[2].at, s.w) >= 4 &&
      ['meadow', 'plains'].includes(t.t));
    const c2 = foundCity(s, addUnit(s, 0, 'seeder', far))!;
    c.build = 'riverclean';
    expect(buildOptions(s, c2)).not.toContain('riverclean');
    const ev = finish(s, c, 'riverclean');
    expect(ev.some((e) => e.kind === 'built' && e.project === 'riverclean' && e.city === c.id)).toBe(true);
    expect(ev.some((e) => e.kind === 'idle' && e.city === c.id)).toBe(true);
    expect(s.players[0].projects).toEqual(['riverclean']);
    // done: no city of this people offers it again (nothing repeats), but another people still can build its own
    expect(buildOptions(s, c)).not.toContain('riverclean');
    expect(buildOptions(s, c2)).not.toContain('riverclean');
    s.players[1].known.push('medicine');
    expect(buildOptions(s, s.cities.find((x) => x.owner === 1)!)).toContain('riverclean');
  });

  it('River Clean-up turns changed land back in your land and heals the planet at once', () => {
    const { s, c } = fresh();
    s.players[0].known.push('medicine');
    const j = neighbors(c.at, s.w, s.h).find((i) => !['coast', 'ocean', 'mountains', 'marsh'].includes(s.tiles[i].t))!;
    s.tiles[j].t = 'plains';
    const was = s.tiles[j].t;
    s.tiles[j].was = was;
    s.tiles[j].t = 'desert';
    s.health = 50;
    const before = s.health + footprint(s).total;
    const ev = finish(s, c, 'riverclean');
    expect(s.tiles[j].t).toBe(was);
    expect(s.tiles[j].was).toBeUndefined();
    expect(ev.find((e) => e.project === 'riverclean')?.tiles).toContain(j);
    expect(s.health).toBeGreaterThan(before + RIVER_ONCE - 0.5);
  });

  it('Seed Drones plant forests on open land in your land, never on fields a city works', () => {
    const { s, c } = fresh();
    s.players[0].known.push('spark');
    c.size = 3; // a little land
    const worked = new Set(cityWork(s, c).tiles);
    const spots = droneTiles(s, c);
    expect(spots.length).toBeGreaterThan(0);
    expect(spots.length).toBeLessThanOrEqual(DRONE_FORESTS);
    for (const j of spots) expect(worked.has(j) || s.tiles[j].imp).toBeFalsy();
    s.health = 50;
    const forests = s.tiles.filter((t) => t.t === 'forest').length;
    const before = s.health + footprint(s).total;
    const ev = finish(s, c, 'seeddrones');
    const done = ev.find((e) => e.project === 'seeddrones')!;
    expect(done.n).toBe(spots.length);
    for (const j of spots) expect(s.tiles[j].t).toBe('forest');
    expect(s.tiles.filter((t) => t.t === 'forest').length).toBe(forests + spots.length);
    expect(s.health).toBeGreaterThan(before + spots.length * PLANT_HEAL - 0.5);
  });

  it('Sun Roofs heal a little in every city; Smoke Catchers halve Factory smoke', () => {
    const { s, c } = fresh();
    c.size = 8;
    c.blds.push('factory');
    const f0 = cityFootprint(s, c);
    s.players[0].projects.push('sunroofs');
    expect(cityFootprint(s, c).heal).toBeCloseTo(f0.heal + SUNROOF_HEAL);
    s.players[0].projects.push('smokecatch');
    expect(cityFootprint(s, c).harm).toBeCloseTo(f0.harm - FACTORY_HARM / 2);
    // only for the people that built them
    const lima = s.cities.find((x) => x.owner === 1)!;
    lima.blds.push('factory');
    expect(cityFootprint(s, lima).harm).toBeGreaterThanOrEqual(FACTORY_HARM);
  });

  it('count for the score: points for each project, on top of the shared planet', () => {
    const { s } = fresh();
    const before = scoreOf(s, 0);
    s.players[0].projects.push('riverclean', 'sunroofs');
    const after = scoreOf(s, 0);
    expect(after.projects).toBe(2 * PROJECT_POINTS);
    expect(after.total).toBe(before.total + 2 * PROJECT_POINTS);
    expect(after.planet).toBe(before.planet);
  });
});

describe('the rivals and the projects', () => {
  it('Lady Lima builds every project before her Factory; Old Fava builds only the River Clean-up, last', () => {
    const { s } = fresh();
    const all = ['fire', 'farming', 'clay', 'stone', 'boats', 'letters', 'wheel', 'bronze', 'iron', 'steam', 'press', 'medicine', 'factories', 'rails',
      'rifles', 'spark', 'windsun', 'recycling', 'cleaner'] as const;
    const chosen: Record<number, string[]> = { 1: [], 2: [] };
    for (const r of [1, 2]) {
      s.players[r].known.push(...all);
      const c = s.cities.find((x) => x.owner === r)!;
      c.size = 1; // too small to send Seeders
      // its guard and Gardeners are there; it has its other buildings
      addUnit(s, r, 'gardener', c.at);
      c.blds.push('granary', 'workshop', 'library', 'walls', 'park', 'windsun', 'recycler');
      c.wonders.push(r === 1 ? 'storytree' : 'pod');
    }
    // the wonders are taken by others, so only buildings and projects are left
    s.cities[0].wonders.push('vault', 'lantern', 'clockwork');
    for (let k = 0; k < 8; k++) {
      for (const r of [1, 2]) {
        const c = s.cities.find((x) => x.owner === r)!;
        c.build = null;
        rivalsAct(s);
        if (c.build) {
          chosen[r].push(c.build);
          if (c.build === 'factory') c.blds.push('factory');
          else if (['riverclean', 'seeddrones', 'sunroofs', 'smokecatch'].includes(c.build)) s.players[r].projects.push(c.build as never);
        }
        c.build = null;
      }
    }
    expect(chosen[1].slice(0, 5)).toEqual(['riverclean', 'seeddrones', 'sunroofs', 'smokecatch', 'factory']);
    expect(chosen[2]).toContain('riverclean');
    expect(chosen[2].indexOf('factory')).toBeLessThan(chosen[2].indexOf('riverclean'));
    expect(chosen[2]).not.toContain('sunroofs');
    expect(chosen[2]).not.toContain('seeddrones');
  });
});

describe('retiring a Factory', () => {
  it('stops the smoke and the extra work, for good', () => {
    const { s, c } = fresh();
    s.players[0].known.push('factories');
    c.size = 6;
    expect(retireProblem(c)).toBe('noFactory');
    expect(retireFactory(c)).toBe(false);
    c.blds.push('factory');
    const work = cityWork(s, c).total.work, harm = cityFootprint(s, c).harm;
    expect(retireFactory(c)).toBe(true);
    expect(c.blds).not.toContain('factory');
    expect(c.retired).toBe(true);
    expect(cityWork(s, c).total.work).toBeLessThan(work);
    expect(cityFootprint(s, c).harm).toBeCloseTo(harm - FACTORY_HARM);
    // it does not start again in this city
    expect(buildOptions(s, c)).not.toContain('factory');
  });

  it('the Lima League retires one while its World Garden waits; the Fava Folk never do', () => {
    const { s } = fresh();
    const lima = s.cities.find((x) => x.owner === 1)!, fava = s.cities.find((x) => x.owner === 2)!;
    lima.blds.push('factory');
    fava.blds.push('factory');
    s.health = 60;
    let ev = rivalsAct(s);
    expect(lima.blds).toContain('factory');
    lima.wonders.push('garden');
    fava.wonders.push('vault');
    ev = rivalsAct(s);
    expect(lima.retired).toBe(true);
    expect(ev.some((e) => e.kind === 'retired' && e.city === lima.id)).toBe(true);
    // Fava keeps its Factory even when the planet is sick
    s.health = 20;
    rivalsAct(s);
    expect(fava.blds).toContain('factory');
  });
});

describe('the World Garden waits for the planet', () => {
  it('finished while the planet is sick, it says what it waits for, and blooms (wins) at 75', () => {
    const { s, c } = fresh();
    s.players[0].known.push('living');
    s.health = 60;
    c.build = 'garden';
    c.work = 600;
    const ev = endTurn(s);
    expect(c.wonders).toContain('garden');
    expect(ev.some((e) => e.kind === 'victory')).toBe(false);
    expect(ev.find((e) => e.kind === 'gardenWaits')).toMatchObject({ city: c.id, owner: 0 });
    expect(gardenWaiting(s)).toBe(c);
    expect(winner(s)).toBeNull();
    s.health = 75;
    const won = endTurn(s);
    expect(won.some((e) => e.kind === 'victory' && e.how === 'care' && e.owner === 0)).toBe(true);
    expect(gardenWaiting(s)).toBeUndefined();
  });

  it('finished while the planet is well, it blooms at once with no waiting', () => {
    const { s, c } = fresh();
    s.players[0].known.push('living');
    s.health = 90;
    c.build = 'garden';
    c.work = 600;
    const ev = endTurn(s);
    expect(ev.some((e) => e.kind === 'gardenWaits')).toBe(false);
    expect(ev.some((e) => e.kind === 'victory' && e.how === 'care')).toBe(true);
  });
});

describe('Gardeners that keep working', () => {
  it('are on for new Gardeners, never ask for orders, and pick a farm by themselves at the end of the turn', () => {
    const { s, c } = fresh();
    s.players[0].known.push('farming');
    c.size = 3;
    for (const j of neighbors(c.at, s.w, s.h)) s.tiles[j] = { ...s.tiles[j], t: 'meadow', imp: null };
    const g = addUnit(s, 0, 'gardener', c.at);
    expect(g.keep).toBe(true);
    expect(waiting(s)).not.toContain(g);
    const ev = playTurn(s);
    expect(g.job?.kind === 'farm' || g.goal >= 0).toBe(true);
    for (let k = 0; k < 12 && !ev.some((e) => e.kind === 'jobDone'); k++) ev.push(...playTurn(s));
    const done = ev.find((e) => e.kind === 'jobDone' && e.owner === 0)!;
    expect(done.job).toBe('farm');
    // nobody needs to be told
    expect(done.auto).toBe(true);
  });

  it('turned off, it waits for orders as before', () => {
    const { s, c } = fresh();
    s.players[0].known.push('farming');
    const g = addUnit(s, 0, 'gardener', c.at);
    g.keep = false;
    expect(waiting(s)).toContain(g);
    playTurn(s);
    expect(g.job).toBeNull();
    expect(g.at).toBe(c.at);
  });

  it('leaves alone a Gardener you gave orders to', () => {
    const { s, c } = fresh();
    s.players[0].known.push('farming');
    const g = addUnit(s, 0, 'gardener', c.at);
    g.fortified = true;
    expect(keepWorking(s)).toEqual([]);
    expect(g.job).toBeNull();
    g.fortified = false;
    g.goal = neighbors(c.at, s.w, s.h)[0];
    keepWorking(s);
    expect(g.job).toBeNull();
  });

  it('never clears a forest; with every field done it builds roads between cities and plants forests', () => {
    const { s, c } = fresh(11);
    s.players[0].known.push('farming', 'fire', 'stone', 'wheel');
    s.health = 80;
    const far = s.tiles.findIndex((t, i) => tileDist(i, c.at, s.w) === 4 && ['meadow', 'plains'].includes(t.t) &&
      s.cities.every((o) => o === c || tileDist(o.at, i, s.w) >= 4));
    expect(far).toBeGreaterThanOrEqual(0);
    foundCity(s, addUnit(s, 0, 'seeder', far));
    // every worked field already has its farm
    for (const x of s.cities.filter((o) => o.owner === 0)) for (const j of cityWork(s, x).tiles) if (s.tiles[j].t !== 'forest') s.tiles[j].imp = 'farm';
    const forests = s.tiles.filter((t) => t.t === 'forest').length;
    const g = addUnit(s, 0, 'gardener', c.at);
    const jobs: string[] = [];
    for (let k = 0; k < 40; k++) for (const e of playTurn(s)) if (e.kind === 'jobDone' && e.owner === 0) jobs.push(e.job!);
    expect(jobs).not.toContain('clear');
    expect(jobs).toContain('road');
    expect(s.units.includes(g)).toBe(true);
    expect(s.tiles.filter((t) => t.t === 'forest').length).toBeGreaterThanOrEqual(forests);
  });
});

describe('older saves', () => {
  it('load with no projects, no retired Factories, and their Gardeners waiting for orders', () => {
    const { s, c } = fresh();
    s.players[0].known.push('farming');
    const g = addUnit(s, 0, 'gardener', c.at);
    const old = JSON.parse(JSON.stringify(s));
    for (const p of old.players) delete p.projects;
    for (const x of old.cities) delete x.retired;
    for (const u of old.units) delete u.keep;
    const m = migrate(old)!;
    expect(m.v).toBe(7);
    expect(m.players.every((p) => Array.isArray(p.projects) && p.projects.length === 0)).toBe(true);
    expect(m.cities.every((x) => x.retired === false)).toBe(true);
    expect(m.units.find((u) => u.id === g.id)!.keep).toBe(false);
    expect(waiting(m).some((u) => u.id === g.id)).toBe(true);
    expect(buildOptions(m, m.cities[0]).length).toBeGreaterThan(0);
    expect(scoreOf(m, 0).projects).toBe(0);
    expect(playTurn(m)).toBeTruthy();
  });
});
