// Where a town's houses and buildings stand. A town starts around its hall, fills its own tile, and then spills over
// the edges onto the land around it: along its roads, up the hills, and out over the shallows on stilts. No drawing
// here, only places, all measured from the middle of the city's tile.
//
// Every building has a lot of its own from the first day, so a town never moves about as it grows: houses stand on a
// lot until its building is built, and then move to the edge of the town.

import { center, neighbors } from '../rules/hex';
import type { City, GameState } from '../rules/state';

export interface Plot {
  x: number;
  z: number;
  /** The tile it stands on. */
  tile: number;
  /** Over water, on stilts. */
  wet: boolean;
  /** How much room it takes around it. */
  r: number;
}

/** What stands on a lot of its own (walls run around the tile, and the World Garden around the hall). */
export const LOTS = ['granary', 'library', 'workshop', 'pod', 'vault', 'factory', 'windsun', 'park', 'recycler', 'lantern', 'storytree', 'clockwork'] as const;
export type LotKind = (typeof LOTS)[number];

export interface TownGround {
  lots: Record<LotKind, Plot>;
  /** Places for houses, in the order the town takes them. */
  houses: Plot[];
  /** Tiles next to the town that it can grow onto. */
  open: number[];
}

export const HOUSE_R = 0.115, LOT_R = 0.19;
/** Middle to edge of a tile. */
const IN = 0.866;
/** Houses in a city of this size: more with every size (a great city also builds higher, so it needs fewer new ones). */
export const houseCount = (size: number): number => 3 * Math.min(size, 10) + 2 * Math.max(0, size - 10);

/** How far a point lies from a tile's middle, measured toward its nearest edge (the edge is at IN). */
const toEdge = (x: number, z: number): number => Math.max(Math.abs(x), Math.abs(x * 0.5 + z * IN), Math.abs(x * 0.5 - z * IN));

type Line = [number, number, number, number];
const toLine = (x: number, z: number, [ax, az, bx, bz]: Line): number => {
  const dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz;
  const k = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l)) : 0;
  return Math.hypot(x - ax - dx * k, z - az - dz * k);
};

const dice = (n: number): number => {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};

/** What of the land decides a town's plan: when this is the same, so is the plan. */
export function groundKey(s: GameState, c: City): string {
  const near = neighbors(c.at, s.w, s.h);
  const one = (i: number) => {
    const t = s.tiles[i];
    return `${t.t}${t.imp ?? ''}${t.bonus ?? ''}${t.road ? 'r' : ''}${t.river ? `~${t.down}` : ''}${t.place ?? ''}`;
  };
  return [c.at, ...near].map(one).join() + s.cities.filter((o) => o !== c && near.some((i) => i === o.at || neighbors(i, s.w, s.h).includes(o.at))).map((o) => o.at).join();
}

export function townGround(s: GameState, c: City): TownGround {
  const { w, h, tiles } = s, mid = center(c.at, w), near = neighbors(c.at, w, h);
  const rel = (i: number) => { const p = center(i, w); return { x: p.x - mid.x, z: p.z - mid.z }; };
  const taken = new Set([...s.cities.map((o) => o.at), ...(s.finds ?? []).map((f) => f.at), ...(s.sights ?? []).map((g) => g.at)]);
  const open = near.filter((i) => tiles[i].t !== 'ocean' && !taken.has(i));

  // rivers and roads stay free: they become the town's canals and streets
  const lines: Line[] = [];
  const isRoad = (i: number) => tiles[i].road || s.cities.some((o) => o.at === i);
  const half = (a: number, b: number): void => {
    const p = rel(a), q = rel(b);
    lines.push([p.x, p.z, (p.x + q.x) / 2, (p.z + q.z) / 2]);
  };
  for (const i of [c.at, ...open]) for (const j of neighbors(i, w, h)) {
    if (isRoad(i) && isRoad(j)) half(i, j);
    if (tiles[i].river && (tiles[i].down === j || (tiles[j].river && tiles[j].down === i))) half(i, j);
  }
  const others = s.cities.filter((o) => o !== c).map((o) => rel(o.at)).filter((p) => Math.hypot(p.x, p.z) < 4.5);

  /** Can something of this size stand here? */
  const fits = (x: number, z: number, tile: number, r: number): boolean => {
    const m = rel(tile), dx = x - m.x, dz = z - m.z, t = tiles[tile];
    if (toEdge(dx, dz) > IN - r * 0.75) return false;
    if (lines.some((l) => toLine(x, z, l) < r * 0.8 + 0.1)) return false;
    if (tile === c.at) return true;
    // the middle of a tile belongs to whoever stands there, to its mountain, its mine, and what it is known for
    const d = Math.hypot(dx, dz);
    if (d < (t.t === 'mountains' ? 0.6 : t.imp || t.bonus ? 0.52 : 0.44)) return false;
    if (t.imp === 'mine' && Math.hypot(dx - 0.2, dz - 0.12) < 0.3 + r) return false;
    return others.every((o) => Math.hypot(x - o.x, z - o.z) > Math.hypot(x, z));
  };
  const plot = (x: number, z: number, tile: number, r: number): Plot => ({ x, z, tile, wet: tiles[tile].t === 'coast', r });

  // the lots: five around the hall, the others on the land around
  const polar = (r: number, deg: number): [number, number] => [Math.cos((deg * Math.PI) / 180) * r, -Math.sin((deg * Math.PI) / 180) * r];
  const homeLots = [4, 47, 133, 90, 176].map((a) => plot(...polar(0.57, a), c.at, LOT_R)).filter((p) => fits(p.x, p.z, c.at, LOT_R));
  const outer: { p: Plot; cost: number }[] = [];
  for (const i of open) {
    const m = rel(i), l = Math.hypot(m.x, m.z), ux = m.x / l, uz = m.z / l;
    for (const [d, t] of [[1.13, 0.31], [1.13, -0.31], [1.13, 0], [1.32, 0.52], [1.32, -0.52]]) {
      const x = ux * d - uz * t, z = uz * d + ux * t;
      if (fits(x, z, i, LOT_R)) outer.push({ p: plot(x, z, i, LOT_R), cost: d + (tiles[i].t === 'coast' ? 0.6 : 0) + (tiles[i].t === 'mountains' ? 0.2 : 0) + dice(i * 7 + t * 10 + d) * 0.1 });
    }
  }
  const lots = {} as Record<LotKind, Plot>;
  const used: Plot[] = [];
  const clear = (p: Plot, gap: number) => used.every((o) => Math.hypot(o.x - p.x, o.z - p.z) >= gap);
  LOTS.forEach((kind, k) => {
    let best: Plot | undefined = homeLots[k];
    if (!best) {
      // tall things stand behind the town, so they hide nothing
      const lean = kind === 'factory' || kind === 'windsun' || kind === 'lantern' ? 0.25 : kind === 'park' || kind === 'recycler' ? -0.15 : 0;
      for (const gap of [0.42, 0.3]) {
        const free = outer.filter((o) => clear(o.p, gap));
        if (!free.length) continue;
        best = free.reduce((a, b) => (b.cost + b.p.z * lean < a.cost + a.p.z * lean ? b : a)).p;
        break;
      }
      // nowhere around the town (cliffs and deep sea on all sides): a smaller one squeezes in at home
      if (!best) {
        const small = [24, 68, 112, 156, 90, 4, 176].map((a) => plot(...polar(0.69, a), c.at, 0.12)).filter((p) => clear(p, 0.2));
        best = small[0] ?? plot(...polar(0.4, 40 + k * 9), c.at, 0.1);
      }
    }
    lots[kind] = best;
    used.push(best);
  });

  // the houses: rings around the hall, then row after row on the land around
  const cand: { p: Plot; cost: number }[] = [];
  const add = (x: number, z: number, tile: number, extra: number): void => {
    const n = tile * 31 + Math.round(x * 100) * 7 + Math.round(z * 100) * 13;
    const px = x + (dice(n) - 0.5) * 0.05, pz = z + (dice(n + 1) - 0.5) * 0.05;
    if (!fits(px, pz, tile, HOUSE_R)) return;
    const byRoad = lines.some((l) => toLine(px, pz, l) < 0.32) ? 0.12 : 0;
    cand.push({ p: plot(px, pz, tile, HOUSE_R), cost: Math.hypot(px, pz) + extra - byRoad + dice(n + 2) * 0.16 });
  };
  for (const a of [14, 52, 90, 128, 166]) add(...polar(0.42, a), c.at, 0);
  for (const a of [2, 25, 47, 69, 90, 111, 133, 155, 178]) add(...polar(0.69, a), c.at, 0);
  const cost: Partial<Record<string, number>> = { coast: 0.45, mountains: 0.3, hills: 0.1, forest: 0.08, marsh: 0.2, snow: 0.1 };
  for (const i of open) {
    const m = rel(i), l = Math.hypot(m.x, m.z), ux = m.x / l, uz = m.z / l, extra = (cost[tiles[i].t] ?? 0) + (tiles[i].imp ? 0.12 : 0);
    for (const [d, ts] of [[1.02, [0, 0.27, 0.52]], [1.28, [0.14, 0.41, 0.66]], [1.55, [0.52, 0.74]], [1.81, [0.6]]] as [number, number[]][]) {
      for (const t of ts.flatMap((v) => (v ? [v, -v] : [0]))) add(ux * d - uz * t, uz * d + ux * t, i, extra);
    }
  }
  const houses: Plot[] = [];
  for (const { p } of cand.sort((a, b) => a.cost - b.cost)) {
    if (houses.every((o) => Math.hypot(o.x - p.x, o.z - p.z) >= 0.225)) houses.push(p);
  }
  return { lots, houses, open };
}

/** The places the houses of a city take: the first ones that none of its buildings stands on. */
export function housesOf(g: TownGround, size: number, built: readonly string[]): Plot[] {
  const lots = LOTS.filter((k) => built.includes(k)).map((k) => g.lots[k]);
  return g.houses.filter((p) => lots.every((l) => Math.hypot(l.x - p.x, l.z - p.z) >= l.r + 0.09)).slice(0, houseCount(size));
}

/** Two storeys, then town houses: the oldest houses are built higher as the city grows. */
export const storeys = (size: number, k: number): number => (k < (size - 7) * 2 ? 3 : k < (size - 3) * 2 ? 2 : 1);
