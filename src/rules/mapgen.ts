// The world from a seed: landmasses from layered noise, ground by height, wetness and latitude, rivers that run
// downhill to the sea, a few bonuses, and start tiles for each people, far apart on good ground.

import { neighbors, tileDist, within } from './hex';
import { rng, pickInt } from './rng';
import { freeze, isleShape, LAND, SNOW_FROM, wearOut, type WorldId } from './worlds';
import { TERRAIN, tileYield, type Bonus, type Terrain, type Tile } from './terrain';

export interface World {
  w: number;
  h: number;
  tiles: Tile[];
  starts: number[];
}

/** Smooth value noise on a lattice, from a seeded random source. */
function noise(r: () => number): (x: number, y: number) => number {
  const N = 64;
  const g = Array.from({ length: N * N }, () => r());
  const at = (x: number, y: number) => g[(((y % N) + N) % N) * N + (((x % N) + N) % N)];
  const s = (t: number) => t * t * (3 - 2 * t);
  return (x, y) => {
    const x0 = Math.floor(x), y0 = Math.floor(y);
    const fx = s(x - x0), fy = s(y - y0);
    const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * fx;
    const b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * fx;
    return a + (b - a) * fy;
  };
}

function fbm(n: (x: number, y: number) => number, x: number, y: number): number {
  return (n(x, y) * 4 + n(x * 2.1 + 17, y * 2.1 + 9) * 2 + n(x * 4.3 + 31, y * 4.3 + 5)) / 7;
}

export function generate(seed: number, w = 30, h = 20, peoples = 3, kind: WorldId = 'garden'): World {
  // a seed whose start tiles do not work out tries the next one (rare)
  for (let k = 0; k < 40; k++) {
    const world = attempt(seed + k * 7919, w, h, peoples, kind);
    if (world) return world;
  }
  throw new Error('no world with room for every people');
}

function attempt(seed: number, w: number, h: number, peoples: number, kind: WorldId): World | null {
  const { share, grain } = LAND[kind];
  const r = rng(seed);
  const nE = noise(r), nM = noise(r);
  const n = w * h;
  const isles = kind === 'islands' ? isleShape(r, w, h) : null;
  const elev = new Float32Array(n), wet = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const c = i % w, rr = (i - c) / w;
    const x = c + 0.5 * (rr & 1), y = rr * 0.87;
    // edges sink into the sea, so the map ends in water
    const ex = Math.min(x, w - 1 - x) / 3.5, ey = Math.min(rr, h - 1 - rr) / 2.5;
    const edge = Math.min(1, Math.min(ex, ey));
    elev[i] = fbm(nE, x * grain, y * grain) * (0.35 + 0.65 * edge) - (1 - edge) * 0.25;
    if (isles) elev[i] = elev[i] * 0.55 + isles(x, y);
    wet[i] = fbm(nM, x * 0.2 + 40, y * 0.2 + 40);
  }
  const sorted = Array.from(elev).sort((a, b) => b - a);
  const sea = sorted[Math.floor(n * share)];
  const landSorted = sorted.slice(0, Math.floor(n * share));
  const peak = landSorted[Math.floor(landSorted.length * 0.06)];
  const hill = landSorted[Math.floor(landSorted.length * 0.22)];
  const wetSorted = Array.from(wet).sort((a, b) => a - b);
  const dry = wetSorted[Math.floor(n * 0.22)], soggy = wetSorted[Math.floor(n * 0.66)], swamp = wetSorted[Math.floor(n * 0.9)];

  const tiles: Tile[] = [];
  for (let i = 0; i < n; i++) {
    const rr = Math.floor(i / w);
    const lat = Math.abs(rr / (h - 1) - 0.5) * 2; // 0 at the middle row, 1 at the top and bottom
    const e = elev[i], m = wet[i];
    let t: Terrain;
    if (e < sea) t = 'ocean';
    else if (e > peak) t = 'mountains';
    else if (lat > SNOW_FROM) t = 'snow';
    else if (e > hill) t = 'hills';
    else if (m > swamp && e < sea + (hill - sea) * 0.3) t = 'marsh';
    else if (m > soggy) t = 'forest';
    else if (m < dry && lat < 0.7) t = 'desert';
    else t = m > (dry + soggy) / 2 ? 'meadow' : 'plains';
    tiles.push({ t, river: false, down: -1, bonus: null, imp: null, road: false, elev: Math.max(0, Math.min(1, (e - sea) / Math.max(0.001, sorted[0] - sea))) });
  }
  // water next to land is coast
  for (let i = 0; i < n; i++) {
    if (tiles[i].t === 'ocean' && neighbors(i, w, h).some((j) => TERRAIN[tiles[j].t].land)) tiles[i].t = 'coast';
  }
  // lone land tiles in the sea become shallows; that keeps the coastline readable
  for (let i = 0; i < n; i++) {
    if (TERRAIN[tiles[i].t].land && !neighbors(i, w, h).some((j) => TERRAIN[tiles[j].t].land)) tiles[i].t = 'coast';
  }

  rivers(tiles, elev, wet, w, h, r);
  bonuses(tiles, w, h, r);
  if (kind === 'ice') freeze(tiles, w, h);
  const starts = pickStarts(tiles, w, h, peoples, r, !!isles);
  // the land round the first cities is spared, so nobody starts in a desert
  if (kind === 'worn' && starts) wearOut(tiles, new Set(starts.flatMap((i) => within(i, 1, w, h))), r);
  return starts ? { w, h, tiles, starts } : null;
}

/** Rivers start in wet ground below the hills and run to the lowest neighbour until they reach water. */
function rivers(tiles: Tile[], elev: Float32Array, wet: Float32Array, w: number, h: number, r: () => number): void {
  const n = tiles.length;
  const sources = [];
  for (let i = 0; i < n; i++) {
    const t = tiles[i].t;
    if ((t === 'hills' || t === 'forest' || t === 'meadow') && neighbors(i, w, h).some((j) => tiles[j].t === 'mountains' || tiles[j].t === 'hills')) sources.push(i);
  }
  sources.sort((a, b) => wet[b] - wet[a] + (r() - 0.5) * 0.1);
  let made = 0;
  for (const s of sources) {
    if (made >= 6) break;
    if (tiles[s].river || neighbors(s, w, h).some((j) => tiles[j].river)) continue;
    const path = [s];
    let cur = s, ok = false;
    for (let step = 0; step < 30; step++) {
      const next = neighbors(cur, w, h)
        .filter((j) => !path.includes(j) && tiles[j].t !== 'mountains')
        .sort((a, b) => elev[a] - elev[b])[0];
      if (next === undefined) break;
      if (!TERRAIN[tiles[next].t].land || tiles[next].river) {
        tiles[cur].down = next;
        ok = true;
        break;
      }
      tiles[cur].down = next;
      path.push(next);
      cur = next;
    }
    if (ok && path.length >= 3) {
      for (const i of path) tiles[i].river = true;
      made++;
    } else {
      for (const i of path) if (!tiles[i].river) tiles[i].down = -1;
    }
  }
}

function bonuses(tiles: Tile[], w: number, h: number, r: () => number): void {
  const fits: Partial<Record<Terrain, Bonus[]>> = {
    meadow: ['berries'], forest: ['berries'], plains: ['clay'], marsh: ['clay'], hills: ['stone'], desert: ['stone'], coast: ['fish'],
  };
  for (let i = 0; i < tiles.length; i++) {
    const opts = fits[tiles[i].t];
    if (!opts || r() > (tiles[i].t === 'coast' ? 0.1 : 0.08)) continue;
    // never two bonuses side by side
    if (neighbors(i, w, h).some((j) => tiles[j].bonus)) continue;
    tiles[i].bonus = opts[pickInt(r, opts.length)];
  }
}

/** On the Isles every people starts on an island of its own with at least this much land. */
const OWN_LAND = 48;

const GOOD_START: Terrain[] = ['meadow', 'plains', 'forest', 'hills'];

/** How good a place is to start: what the ground within two steps gives, and how much land there is around. */
export function startScore(tiles: Tile[], i: number, w: number, h: number): number {
  let s = 0, land = 0;
  for (const j of within(i, 2, w, h)) {
    const y = tileYield(tiles[j]);
    s += y.food * 1.5 + y.work + y.ideas * 0.5;
    if (TERRAIN[tiles[j].t].land && tiles[j].t !== 'mountains') land++;
  }
  for (const j of within(i, 3, w, h)) if (TERRAIN[tiles[j].t].land && tiles[j].t !== 'mountains') land++;
  return land < 16 ? -1 : s + land * 0.5;
}

/** Which piece of land each tile belongs to (mountains join no land), or -1. */
export function landMasses(tiles: Tile[], w: number, h: number): Int32Array {
  const mass = new Int32Array(tiles.length).fill(-1);
  const walk = (i: number) => TERRAIN[tiles[i].t].land && tiles[i].t !== 'mountains';
  let k = 0;
  for (let i = 0; i < tiles.length; i++) {
    if (mass[i] >= 0 || !walk(i)) continue;
    const queue = [i];
    mass[i] = k;
    while (queue.length) for (const j of neighbors(queue.pop()!, w, h)) if (mass[j] < 0 && walk(j)) { mass[j] = k; queue.push(j); }
    k++;
  }
  return mass;
}

function pickStarts(tiles: Tile[], w: number, h: number, peoples: number, r: () => number, ownLand = false): number[] | null {
  const mass = ownLand ? landMasses(tiles, w, h) : null;
  const size: number[] = [];
  mass?.forEach((k) => { if (k >= 0) size[k] = (size[k] ?? 0) + 1; });
  const cands: { i: number; s: number }[] = [];
  for (let i = 0; i < tiles.length; i++) {
    if (!GOOD_START.includes(tiles[i].t) || (mass && size[mass[i]] < OWN_LAND)) continue;
    const s = startScore(tiles, i, w, h);
    if (s > 0) cands.push({ i, s: s + r() * 3 });
  }
  cands.sort((a, b) => b.s - a.s);
  for (const gap of [11, 10, 9, 8]) {
    const out: number[] = [];
    for (const c of cands) {
      if (out.every((o) => tileDist(o, c.i, w) >= gap && (!mass || mass[o] !== mass[c.i]))) out.push(c.i);
      if (out.length === peoples) return out;
    }
  }
  return null;
}
