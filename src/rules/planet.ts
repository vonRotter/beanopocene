// The planet's health (docs/design.md, "The footprint"): one meter for the whole planet, from 100 (fresh) to 0, that
// every people moves. Big cities, mines, factories, steam machines, and cleared forests lower it; standing and new
// forests, Parks, Wind and Sun Farms, Recyclers, and a people's Sun Roofs raise it (Smoke Catchers halve a Factory's
// smoke; the one-time planet projects are in projects.ts). When it falls, the land changes gently (dry years,
// rising seas, storms) and never makes anyone lose by itself; when it is above 70 again, the land slowly heals.

import { tileDist, within, neighbors } from './hex';
import { roll } from './rng';
import type { City, GameState } from './state';
import { TERRAIN } from './terrain';
import { CATCHER_SMOKE_LEFT, hasProject, SUNROOF_HEAL } from './projects';
import { folkOf, KILN_SMOKE, worldOf } from './worlds';
import { VAULT_HEAL } from './wonders';

/** Per turn: each person in a city above size 4 (Cleaner Cities and a Recycler each halve it). */
export const CITY_HARM = 0.012;
export const MINE_HARM = 0.01;
/** Per turn per Factory (a Wind and Sun Farm in the same city takes most of its smoke away). */
export const FACTORY_HARM = 0.3;
export const WINDSUN_SMOKE_LEFT = 0.25;
/** Per turn per Steam crawler. */
export const STEAM_HARM = 0.03;
/** Per turn per forest tile anywhere: forests breathe. */
export const FOREST_HEAL = 0.0025;
export const PARK_HEAL = 0.03;
export const WINDSUN_HEAL = 0.03;
export const RECYCLER_HEAL = 0.02;
/** Once, when a forest is cleared or planted. */
export const CLEAR_HARM = 0.8;
export const PLANT_HEAL = 0.4;

/** What each people does to the planet each turn (negative: harm), and what the forests give. */
export interface Footprint {
  /** By player id: net per turn. */
  people: number[];
  /** By player id: harm only (a positive number). */
  harm: number[];
  /** By player id: healing from its buildings. */
  heal: number[];
  forests: number;
  /** The whole planet, net per turn. */
  total: number;
}

/** One city's harm and healing per turn. */
export function cityFootprint(s: GameState, c: City): { harm: number; heal: number } {
  const known = s.players[c.owner].known;
  let size = Math.max(0, c.size - 4) * CITY_HARM;
  if (known.includes('cleaner')) size *= 0.5;
  let factory = c.blds.includes('factory') ? FACTORY_HARM * (c.blds.includes('windsun') ? WINDSUN_SMOKE_LEFT : 1) : 0;
  if (folkOf(s, c.owner) === 'kiln') factory *= KILN_SMOKE;
  if (hasProject(s, c.owner, 'smokecatch')) factory *= CATCHER_SMOKE_LEFT;
  if (c.blds.includes('recycler')) {
    size *= 0.5;
    factory *= 0.5;
  }
  const heal = (c.blds.includes('park') ? PARK_HEAL : 0) + (c.blds.includes('windsun') ? WINDSUN_HEAL : 0) + (c.blds.includes('recycler') ? RECYCLER_HEAL : 0) +
    (c.wonders.includes('vault') ? VAULT_HEAL : 0) + (hasProject(s, c.owner, 'sunroofs') ? SUNROOF_HEAL : 0);
  return { harm: size + factory, heal };
}

export function footprint(s: GameState): Footprint {
  const n = s.players.length;
  const harm = new Array(n).fill(0), heal = new Array(n).fill(0);
  for (const c of s.cities) {
    const f = cityFootprint(s, c);
    harm[c.owner] += f.harm;
    heal[c.owner] += f.heal;
  }
  // mines belong to the people whose city is nearest (within 3 steps), else to nobody
  for (let i = 0; i < s.tiles.length; i++) {
    if (s.tiles[i].imp !== 'mine') continue;
    const near = s.cities.filter((c) => tileDist(c.at, i, s.w) <= 3).sort((a, b) => tileDist(a.at, i, s.w) - tileDist(b.at, i, s.w))[0];
    if (near) harm[near.owner] += MINE_HARM * (folkOf(s, near.owner) === 'kiln' ? KILN_SMOKE : 1);
  }
  for (const u of s.units) if (u.kind === 'crawler') harm[u.owner] += STEAM_HARM;
  const forests = s.tiles.filter((t) => t.t === 'forest').length * FOREST_HEAL;
  const people = harm.map((h, k) => heal[k] - h);
  return { people, harm, heal, forests, total: forests + people.reduce((a, b) => a + b, 0) };
}

/** 0: fresh (70 and up); 1: dry years (below 70); 2: rising seas and storms (below 50); 3: everything faster (below 30). */
export function stageOf(h: number): number {
  return h >= 70 ? 0 : h >= 50 ? 1 : h >= 30 ? 2 : 3;
}

/** How the sky looks, in a word. */
export type Sky = 'clear' | 'hazy' | 'smoky' | 'dark';
export const skyOf = (h: number): Sky => (['clear', 'hazy', 'smoky', 'dark'] as Sky[])[stageOf(h)];

/** Changes the planet's health by `d` (kept between 0 and 100). */
export function addHealth(s: GameState, d: number): void {
  s.health = Math.max(0, Math.min(100, s.health + d));
}

export interface PlanetEvent {
  kind: 'dry' | 'flood' | 'storm' | 'green' | 'stage';
  at: number;
  /** For 'stage': the new stage. */
  stage?: number;
  /** For 'storm': what it wrecked. */
  imp?: 'farm' | 'mine';
}

const pick = <T>(s: GameState, list: T[]): T | undefined => list[Math.floor(roll(s) * list.length)];

/** The planet's turn: health moves by the footprint, then the land reacts (or heals). */
export function planetTurn(s: GameState): PlanetEvent[] {
  const ev: PlanetEvent[] = [];
  addHealth(s, footprint(s).total);
  const st = stageOf(s.health);
  // announce a new stage; going back up needs 3 points more, so it does not flicker
  if (st > s.stage || (st < s.stage && stageOf(s.health - 3) < s.stage)) {
    s.stage = st;
    ev.push({ kind: 'stage', at: -1, stage: st });
  }
  const fast = st >= 3 ? 2 : 1;
  const cityTile = new Set(s.cities.map((c) => c.at));
  if (st >= 1 && roll(s) < 0.25 * fast) {
    // a dry year near a busy city
    const busy = pick(s, s.cities.filter((c) => c.size >= 5));
    if (busy) {
      const cands = within(busy.at, 2, s.w, s.h).filter((i) => !cityTile.has(i) && !s.tiles[i].place && (s.tiles[i].t === 'meadow' || s.tiles[i].t === 'plains'));
      const i = pick(s, cands);
      if (i !== undefined) {
        const t = s.tiles[i];
        t.was ??= t.t;
        t.t = t.t === 'meadow' ? 'plains' : 'desert';
        ev.push({ kind: 'dry', at: i });
      }
    }
  }
  if (st >= 2 && roll(s) < 0.15 * fast) {
    // the sea rises over a low tile by the coast
    const low = s.tiles
      .map((t, i) => ({ t, i }))
      .filter(({ t, i }) => TERRAIN[t.t].land && t.t !== 'marsh' && t.t !== 'mountains' && !cityTile.has(i) && !t.place && t.elev < 0.25 &&
        neighbors(i, s.w, s.h).some((j) => !TERRAIN[s.tiles[j].t].land))
      .sort((a, b) => a.t.elev - b.t.elev || a.i - b.i)
      .slice(0, 12);
    const o = pick(s, low);
    if (o) {
      o.t.was ??= o.t.t;
      o.t.t = 'marsh';
      o.t.imp = null;
      ev.push({ kind: 'flood', at: o.i });
    }
  }
  if (st >= 2 && roll(s) < 0.12 * fast) {
    // a storm wrecks a farm or a mine
    const i = pick(s, s.tiles.map((t, k) => (t.imp ? k : -1)).filter((k) => k >= 0));
    if (i !== undefined) {
      const imp = s.tiles[i].imp as 'farm' | 'mine';
      s.tiles[i].imp = null;
      ev.push({ kind: 'storm', at: i, imp });
    }
  }
  // a very sick planet: every city loses a little food
  if (st >= 3) for (const c of s.cities) c.food = Math.max(0, c.food - 1);
  // a worn-out world has more to heal, and starts sooner: the land shows every step on the way back
  const worn = worldOf(s) === 'worn';
  const heals = worn ? (s.health >= 80 ? 3 : s.health >= 70 ? 2 : s.health >= 60 ? 1 : 0) : s.health >= 70 && roll(s) < 0.3 ? 1 : 0;
  for (let k = 0; k < heals; k++) {
    // the land heals: a changed tile turns back
    const i = pick(s, s.tiles.map((t, j) => (t.was ? j : -1)).filter((j) => j >= 0));
    if (i !== undefined) {
      const t = s.tiles[i];
      t.t = t.was!;
      delete t.was;
      ev.push({ kind: 'green', at: i });
    }
  }
  return ev;
}
