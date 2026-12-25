// The board: bevelled hex tiles at their heights, the sea, rivers, what grows and stands on each tile, clouds over
// what nobody has seen yet, and the markers for picking and moving. Tiles and decorations are instanced, so the
// whole map costs a few dozen draw calls.

import * as THREE from 'three';
import { center, neighbors, SQRT3 } from '../rules/hex';
import { rng } from '../rules/rng';
import type { GameState } from '../rules/state';
import type { Terrain } from '../rules/terrain';
import { geo, hexShape, ownToon, toon } from './look';
import { landWear, sickness, type Wear } from './wear';

/** The colour of each kind of ground on a fresh planet. */
export const FRESH: Record<Terrain, number> = {
  meadow: 0x8fd16a, plains: 0xd9cf7c, forest: 0x6cb85c, hills: 0xa6c66e, mountains: 0x9c928a,
  desert: 0xf1d690, snow: 0xf2f6fb, marsh: 0x7fae8c, coast: 0x7fd8dc, ocean: 0x2d7fb8,
};

/** The same ground when the planet is very sick: dull and dry, but the kinds of land can still be told apart. */
const WORN: Record<Terrain, number> = {
  meadow: 0xa9a860, plains: 0xc4ad72, forest: 0x7f8450, hills: 0x9c8f5e, mountains: 0x82786f,
  desert: 0xd9bb8c, snow: 0xb4b19c, marsh: 0x74785a, coast: 0x7f9f86, ocean: 0x3b5f63,
};
const SEA = new THREE.Color(0x3aa6e0), SEA_WORN = new THREE.Color(0x5f7d6a), DEEP = new THREE.Color(0x1f5f94), DEEP_WORN = new THREE.Color(0x33504c);
/** How far the sea stands higher when the planet is very sick (low coasts look half drowned). */
const SEA_RISE = 0.07;

/** How a decoration shows its tile's wear (see wear.ts). */
interface Living {
  /** Its colour when the land is very worn. */
  sick?: number;
  /** It withers away (shrinks to nothing) when its tile's wear passes `at`; or with `up`, it stands there only then. */
  at?: number;
  up?: boolean;
  /** It shows only while its tile blooms more than this. */
  bloom?: number;
}

/** The height of a tile's top (the sea is at 0). */
export function tileTop(t: Terrain, elev: number): number {
  switch (t) {
    case 'ocean': return -0.42;
    case 'coast': return -0.2;
    case 'marsh': return 0.07;
    case 'hills': return 0.3 + elev * 0.08;
    case 'mountains': return 0.38 + elev * 0.08;
    default: return 0.12 + elev * 0.08;
  }
}

/** Gathers placements for one shape and builds them as a single instanced mesh. */
class Scatter {
  private readonly mats: THREE.Matrix4[] = [];
  private readonly cols: THREE.Color[] = [];
  private readonly tiles: number[] = [];
  private readonly live: (Living | null)[] = [];
  /** Taken away for now: a town stands there. */
  private gone: Uint8Array | null = null;
  private mesh: THREE.InstancedMesh | null = null;
  /** `off`: tiles where nothing of this stands. */
  constructor(private readonly g: THREE.BufferGeometry, private readonly color: number, private readonly off: Set<number> | null = null) {}
  add(tile: number, x: number, y: number, z: number, s: THREE.Vector3 | number = 1, rotY = 0, color?: number, tilt = 0, live: Living | null = null): void {
    if (this.off?.has(tile)) return;
    const sc = typeof s === 'number' ? new THREE.Vector3(s, s, s) : s;
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, rotY, 0));
    this.mats.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, sc));
    this.cols.push(new THREE.Color(color ?? this.color));
    this.tiles.push(tile);
    this.live.push(live);
  }
  build(parent: THREE.Object3D, shadow = true): THREE.InstancedMesh | null {
    if (!this.mats.length) return null;
    const m = new THREE.InstancedMesh(this.g, toon(0xffffff), this.mats.length);
    this.mats.forEach((mx, k) => {
      m.setMatrixAt(k, mx);
      m.setColorAt(k, this.cols[k]);
    });
    m.castShadow = shadow;
    m.receiveShadow = true;
    parent.add(m);
    this.mesh = m;
    return m;
  }
  /** Takes away what stands closer to a town's houses than `room`, and gives back what no longer does. True if anything
   * changed (then what grows must be painted again). */
  clear(spots: { x: number; z: number; r: number }[], room: number): boolean {
    const m = this.mesh;
    if (!m) return false;
    let any = false;
    const gone = this.gone ?? (this.gone = new Uint8Array(this.mats.length));
    this.mats.forEach((mx, k) => {
      const x = mx.elements[12], z = mx.elements[14];
      const g = spots.some((p) => Math.abs(p.x - x) < p.r + room && Math.abs(p.z - z) < p.r + room && Math.hypot(p.x - x, p.z - z) < p.r + room) ? 1 : 0;
      if (g === gone[k]) return;
      gone[k] = g;
      m.setMatrixAt(k, g ? M1.makeScale(0, 0, 0) : mx);
      any = true;
    });
    if (any) m.instanceMatrix.needsUpdate = true;
    return any;
  }
  /** How high this shape (half a ball of radius 0.4) rises at a point of a tile, or -1. */
  rise(tile: number, x: number, z: number): number {
    let top = -1;
    this.mats.forEach((mx, k) => {
      if (this.tiles[k] !== tile) return;
      const p = V1.set(x, mx.elements[13], z).applyMatrix4(M1.copy(mx).invert()), d = 0.16 - p.x * p.x - p.z * p.z;
      if (d > 0) top = Math.max(top, V1.set(p.x, Math.sqrt(d), p.z).applyMatrix4(mx).y);
    });
    return top;
  }
  /** Shows the wear of the tiles in `moved` on what grows there. */
  paint(wear: Float32Array, bloom: Float32Array, moved: Uint8Array): void {
    const m = this.mesh;
    if (!m) return;
    let col = false, size = false;
    this.live.forEach((l, k) => {
      const i = this.tiles[k];
      if (!l || !moved[i]) return;
      if (l.sick !== undefined) {
        m.setColorAt(k, C1.copy(this.cols[k]).lerp(C2.setHex(l.sick), Math.min(1, wear[i] * 1.15)));
        col = true;
      }
      let f = 1;
      if (l.at !== undefined) f = Math.max(0, Math.min(1, (l.at - wear[i]) / 0.1));
      if (l.up) f = 1 - f;
      if (l.bloom !== undefined) f = Math.min(f, Math.max(0, Math.min(1, (bloom[i] - l.bloom) / 0.08)));
      if (l.at !== undefined || l.bloom !== undefined) {
        m.setMatrixAt(k, this.gone?.[k] ? M1.makeScale(0, 0, 0) : M1.copy(this.mats[k]).scale(V1.setScalar(Math.max(0.0001, f))));
        size = true;
      }
    });
    if (col && m.instanceColor) m.instanceColor.needsUpdate = true;
    if (size) m.instanceMatrix.needsUpdate = true;
  }
}
const C1 = new THREE.Color(), C2 = new THREE.Color(), M1 = new THREE.Matrix4(), V1 = new THREE.Vector3();

/** A sheet of sea in many pieces: as two huge triangles, its depth went wrong now and then and it covered land. */
const seaSheet = (w: number, d: number): THREE.BufferGeometry => new THREE.PlaneGeometry(w, d, 32, 24).rotateX(-Math.PI / 2);
/** One geometry from several (positions and normals; no extra imports). */
function merged(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const pos: number[] = [], nor: number[] = [], idx: number[] = [];
  let off = 0;
  for (const p of parts) {
    const pa = p.getAttribute('position'), na = p.getAttribute('normal'), ia = p.getIndex()!;
    for (let k = 0; k < pa.count; k++) {
      pos.push(pa.getX(k), pa.getY(k), pa.getZ(k));
      nor.push(na.getX(k), na.getY(k), na.getZ(k));
    }
    for (let k = 0; k < ia.count; k++) idx.push(ia.getX(k) + off);
    off += pa.count;
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

const TREE_CROWN = () => geo('treeCrown', () => new THREE.SphereGeometry(0.2, 10, 8));
const TREE_TRUNK = () => geo('treeTrunk', () => new THREE.CylinderGeometry(0.035, 0.05, 0.22, 6).translate(0, 0.11, 0));
/** A tree that lost its leaves: a trunk with three bare branches. */
const BARE = () => geo('bareTree', () => {
  const parts = [new THREE.CylinderGeometry(0.02, 0.05, 0.42, 5).translate(0, 0.21, 0)];
  for (let k = 0; k < 3; k++) parts.push(new THREE.CylinderGeometry(0.008, 0.02, 0.24, 4).translate(0, 0.12, 0).rotateZ(0.75).rotateY(k * 2.1).translate(0, 0.2 + k * 0.06, 0));
  return merged(parts);
});
const PINE = () => geo('pine', () => new THREE.ConeGeometry(0.17, 0.46, 8).translate(0, 0.33, 0));
const PEAK = () => geo('peak', () => new THREE.ConeGeometry(0.5, 0.95, 7).translate(0, 0.47, 0));
const CAP = () => geo('cap', () => new THREE.ConeGeometry(0.225, 0.405, 7).translate(0, -0.18, 0));
const BUMP = () => geo('bump', () => new THREE.SphereGeometry(0.4, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2));
const TUFT = () => geo('tuft', () => new THREE.ConeGeometry(0.035, 0.16, 5).translate(0, 0.08, 0));
const FLOWER = () => geo('flower', () => new THREE.SphereGeometry(0.04, 6, 5));
const REED = () => geo('reed', () => new THREE.CylinderGeometry(0.012, 0.016, 0.3, 4).translate(0, 0.15, 0));
const PUDDLE = () => geo('puddle', () => new THREE.CircleGeometry(0.16, 12).rotateX(-Math.PI / 2));
const ROCK = () => geo('rock', () => new THREE.DodecahedronGeometry(0.1, 0));
const CACTUS = () => geo('cactus', () => new THREE.CapsuleGeometry(0.045, 0.2, 4, 8).translate(0, 0.14, 0));
const FISH = () => geo('fish', () => new THREE.SphereGeometry(0.07, 8, 6).scale(1.8, 0.7, 0.8));
const RIVER = () => geo('riverBox', () => new THREE.BoxGeometry(1, 0.03, 1));
const ROW = () => geo('cropRow', () => new THREE.BoxGeometry(0.95, 0.07, 0.11));
const MOUND = () => geo('mound', () => new THREE.SphereGeometry(0.26, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2));
const ADIT = () => geo('adit', () => new THREE.BoxGeometry(0.16, 0.16, 0.05));
const BEAM = () => geo('beam', () => new THREE.BoxGeometry(0.035, 0.2, 0.035));
const RIVER_JOINT = () => geo('riverJoint', () => new THREE.CylinderGeometry(0.5, 0.5, 0.03, 12));
const CLOUD = () => geo('cloud', () => {
  const parts = [
    new THREE.SphereGeometry(0.55, 10, 7).translate(0, 0, 0),
    new THREE.SphereGeometry(0.42, 10, 7).translate(0.45, -0.08, 0.15),
    new THREE.SphereGeometry(0.4, 10, 7).translate(-0.42, -0.1, -0.12),
    new THREE.SphereGeometry(0.36, 10, 7).translate(0.05, -0.05, 0.45),
  ];
  return merged(parts);
});

export class Board {
  readonly group = new THREE.Group();
  readonly tops: number[] = [];
  private clouds!: THREE.InstancedMesh;
  private readonly cloudFade: Float32Array;
  private readonly cloudBase: { x: number; y: number; z: number; s: number; r: number }[] = [];
  private readonly water: THREE.Mesh;
  private readonly floor: THREE.Mesh;
  private readonly tileMesh: THREE.InstancedMesh;
  private readonly ground: THREE.Color[] = [];
  /** Everything that shows the land's wear. */
  private readonly living: Scatter[] = [];
  /** The wear on show, and the wear it is on its way to (a changed planet fades in, it does not jump). */
  readonly shown: { wear: Float32Array; bloom: Float32Array };
  private want: Wear;
  private paintIn = 0;
  /** 0 to 1: how sick the whole planet looks now (the sea, and the life in the sky). */
  sick = 0;
  private readonly reach: THREE.InstancedMesh;
  private readonly pathDots: THREE.InstancedMesh;
  private readonly hover: THREE.Mesh;
  private readonly select: THREE.Mesh;
  private readonly cityRange: THREE.InstancedMesh;
  private readonly target: THREE.Mesh;
  private borders: THREE.Mesh | null = null;
  private bordersKey = '';
  /** What grows or lies about, and how much room it needs from a house. */
  private readonly loose: [Scatter, number][] = [];
  private bumps!: Scatter;
  private townsKey = '';
  readonly width: number;
  readonly depth: number;

  /** `from`: the board this one takes over from (its look fades on from there). */
  constructor(private readonly s: GameState, from: Board | null = null) {
    const { w, h, tiles } = s;
    this.width = SQRT3 * (w + 0.5);
    this.depth = 1.5 * (h - 1) + 2;
    for (const t of tiles) this.tops.push(tileTop(t.t, t.elev));

    // tiles: one bevelled hex, placed and tinted per tile
    const hexGeo = geo('tileHex', () => {
      const g = new THREE.ExtrudeGeometry(hexShape(0.9), { depth: 1.2, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.07, bevelSegments: 2, curveSegments: 1 });
      g.rotateX(-Math.PI / 2);
      g.translate(0, -1.27, 0);
      return g;
    });
    const tileMesh = (this.tileMesh = new THREE.InstancedMesh(hexGeo, toon(0xffffff), tiles.length));
    const r = rng(s.seed * 31 + 7);
    const m4 = new THREE.Matrix4(), col = new THREE.Color();
    tiles.forEach((t, i) => {
      const p = center(i, w);
      m4.makeTranslation(p.x, this.tops[i], p.z);
      tileMesh.setMatrixAt(i, m4);
      col.setHex(FRESH[t.t]).multiplyScalar(0.94 + r() * 0.1);
      tileMesh.setColorAt(i, col);
      this.ground.push(col.clone());
    });
    tileMesh.receiveShadow = true;
    this.group.add(tileMesh);

    this.decorate(r);
    this.rivers();
    this.roads();

    // the sea: see-through, so the shallows show their lighter floor
    this.water = new THREE.Mesh(seaSheet(this.width + 80, this.depth + 80), ownToon(0x3aa6e0, { transparent: true, opacity: 0.6 }));
    this.water.position.set(this.width / 2 - 0.9, -0.02, this.depth / 2 - 1);
    this.water.receiveShadow = true;
    this.group.add(this.water);
    this.floor = new THREE.Mesh(seaSheet(this.width + 80, this.depth + 80), ownToon(0x1f5f94));
    this.floor.position.set(this.width / 2 - 0.9, -0.6, this.depth / 2 - 1);
    this.group.add(this.floor);

    // clouds over the unknown
    this.cloudFade = new Float32Array(tiles.length).fill(1);
    this.clouds = new THREE.InstancedMesh(CLOUD(), toon(0xf6f9ff), tiles.length);
    tiles.forEach((_, i) => {
      const p = center(i, w);
      this.cloudBase.push({ x: p.x + (r() - 0.5) * 0.3, y: 1.0 + r() * 0.25, z: p.z + (r() - 0.5) * 0.3, s: 1.05 + r() * 0.3, r: r() * Math.PI * 2 });
    });
    this.clouds.castShadow = false;
    this.group.add(this.clouds);

    // picking and moving markers
    const flat = geo('flatHex', () => new THREE.ShapeGeometry(hexShape(0.78)).rotateX(-Math.PI / 2));
    this.reach = new THREE.InstancedMesh(flat, toon(0xffffff, { transparent: true, opacity: 0.38 }), 64);
    this.reach.count = 0;
    this.group.add(this.reach);
    this.cityRange = new THREE.InstancedMesh(flat, toon(0xffe9a8, { transparent: true, opacity: 0.32 }), 32);
    this.cityRange.count = 0;
    this.group.add(this.cityRange);
    this.pathDots = new THREE.InstancedMesh(geo('dot', () => new THREE.SphereGeometry(0.07, 8, 6)), toon(0xffffff), 64);
    this.pathDots.count = 0;
    this.group.add(this.pathDots);
    const ring = geo('ring', () => new THREE.RingGeometry(0.74, 0.9, 6, 1, Math.PI / 6).rotateX(-Math.PI / 2));
    this.hover = new THREE.Mesh(ring, toon(0xffffff, { transparent: true, opacity: 0.8 }));
    this.select = new THREE.Mesh(ring, toon(0xffd23f, { emissive: 0x6a5000 }));
    this.hover.visible = this.select.visible = false;
    this.target = new THREE.Mesh(ring, toon(0xff4d4d, { emissive: 0x601010 }));
    this.target.visible = false;
    this.group.add(this.hover, this.select, this.target);

    this.want = landWear(s);
    const same = from && from.shown.wear.length === tiles.length;
    this.shown = same
      ? { wear: from.shown.wear.slice(), bloom: from.shown.bloom.slice() }
      : { wear: this.want.wear.slice(), bloom: this.want.bloom.slice() };
    this.sick = same ? from.sick : sickness(s.health);
    this.paint(new Uint8Array(tiles.length).fill(1));
  }

  /** The planet or a city changed: the land's look sets off toward its new wear. */
  setWear(): void {
    this.want = landWear(this.s);
  }

  /** By city id: how dirty its air is. */
  get smog(): Map<number, number> {
    return this.want.smog;
  }

  private paint(moved: Uint8Array): void {
    const { wear, bloom } = this.shown;
    this.ground.forEach((c, i) => {
      if (moved[i]) this.tileMesh.setColorAt(i, C1.copy(c).lerp(C2.setHex(WORN[this.s.tiles[i].t]), wear[i]));
    });
    if (this.tileMesh.instanceColor) this.tileMesh.instanceColor.needsUpdate = true;
    for (const l of this.living) l.paint(wear, bloom, moved);
    (this.water.material as THREE.MeshToonMaterial).color.copy(SEA).lerp(SEA_WORN, this.sick);
    (this.floor.material as THREE.MeshToonMaterial).color.copy(DEEP).lerp(DEEP_WORN, this.sick);
  }

  /** Moves the look toward the real wear, a few times a second, and only where it still differs. */
  private fade(dt: number): void {
    this.paintIn -= dt;
    if (this.paintIn > 0) return;
    this.paintIn = 0.1;
    const { wear, bloom } = this.shown, w = this.want, moved = new Uint8Array(wear.length);
    const goal = sickness(this.s.health);
    let any = Math.abs(goal - this.sick) > 0.002;
    this.sick += Math.max(-0.03, Math.min(0.03, goal - this.sick));
    const to = (a: Float32Array, b: Float32Array, i: number) => {
      const d = b[i] - a[i];
      if (Math.abs(d) < 0.002) return;
      a[i] += Math.max(-0.04, Math.min(0.04, d));
      moved[i] = 1;
      any = true;
    };
    for (let i = 0; i < wear.length; i++) {
      to(wear, w.wear, i);
      to(bloom, w.bloom, i);
    }
    if (any) this.paint(moved);
  }

  /**
   * Borders: a band in each people's colour along the inside of the edges of its land, on tiles you have seen.
   * `owners` gives each tile's people (or -1); rebuilt only when something changed.
   */
  setBorders(owners: Int32Array, colors: number[], seen: number[]): void {
    const key = owners.join(',') + '|' + seen.reduce((n, v, i) => (v && owners[i] >= 0 ? n + i : n), 0);
    if (key === this.bordersKey) return;
    this.bordersKey = key;
    if (this.borders) {
      this.group.remove(this.borders);
      this.borders.geometry.dispose();
      (this.borders.material as THREE.Material).dispose();
    }
    const pos: number[] = [], col: number[] = [], c = new THREE.Color();
    const { w, h } = this.s;
    const R = 0.97, OUT = R * 0.866, IN = OUT - 0.13;
    for (let i = 0; i < owners.length; i++) {
      const o = owners[i];
      if (o < 0 || !seen[i]) continue;
      const ci = center(i, w), y = this.top(i).y + 0.045;
      c.setHex(colors[o] ?? 0xffffff);
      for (const j of neighbors(i, w, h)) {
        if (owners[j] === o) continue;
        const cj = center(j, w);
        let dx = cj.x - ci.x, dz = cj.z - ci.z;
        const len = Math.hypot(dx, dz);
        dx /= len;
        dz /= len;
        // along the edge
        const tx = -dz, tz = dx;
        const a = [ci.x + dx * OUT + tx * R * 0.5, ci.z + dz * OUT + tz * R * 0.5];
        const b = [ci.x + dx * OUT - tx * R * 0.5, ci.z + dz * OUT - tz * R * 0.5];
        const a2 = [ci.x + dx * IN + tx * (R * 0.5 - 0.075), ci.z + dz * IN + tz * (R * 0.5 - 0.075)];
        const b2 = [ci.x + dx * IN - tx * (R * 0.5 - 0.075), ci.z + dz * IN - tz * (R * 0.5 - 0.075)];
        for (const [x, z] of [a, b, b2, a, b2, a2]) {
          pos.push(x, y, z);
          col.push(c.r, c.g, c.b);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    this.borders = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: 0.85, depthWrite: false }));
    this.borders.renderOrder = 2;
    this.group.add(this.borders);
  }

  /** A red ring on a tile to attack (or none). */
  setTarget(i: number): void {
    this.target.visible = i >= 0;
    if (i >= 0) this.target.position.copy(this.top(i)).setY(this.top(i).y + 0.04);
  }

  /**
   * Frees what this board put on the graphics card (instance buffers, its own planes, and the borders). Shared
   * geometries and materials stay cached for the next board.
   */
  dispose(): void {
    this.group.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) o.dispose();
    });
    for (const m of [this.water, this.floor]) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
    if (this.borders) {
      this.borders.geometry.dispose();
      (this.borders.material as THREE.Material).dispose();
    }
  }

  /** The ground at a point of a tile: its top, or higher up a hill or a dune. */
  groundAt(i: number, x: number, z: number): number {
    return Math.max(this.top(i).y, this.bumps.rise(i, x, z) - 0.015);
  }

  /** Nothing grows where the towns stand (places on the board, and how much room each takes). */
  setTowns(spots: { x: number; z: number; r: number }[]): void {
    const key = spots.map((p) => `${p.x.toFixed(2)},${p.z.toFixed(2)}`).join();
    if (key === this.townsKey) return;
    this.townsKey = key;
    let any = false;
    for (const [sc, room] of this.loose) any = sc.clear(spots, room) || any;
    if (any) this.paint(new Uint8Array(this.s.tiles.length).fill(1));
  }

  /** Where a tile's top is on the board. */
  top(i: number): THREE.Vector3 {
    const p = center(i, this.s.w);
    return new THREE.Vector3(p.x, Math.max(0, this.tops[i]), p.z);
  }

  private decorate(r: () => number): void {
    const { w, tiles } = this.s;
    // a city clears its own tile: no trees, hills, or reeds through its houses
    // (and so does an old place or a great one: finds.ts)
    const town = new Set([...this.s.cities.map((c) => c.at), ...(this.s.finds ?? []).map((f) => f.at), ...(this.s.sights ?? []).map((g) => g.at)]);
    const crowns = new Scatter(TREE_CROWN(), 0x4f9f48, town), trunks = new Scatter(TREE_TRUNK(), 0x7a5536, town), pines = new Scatter(PINE(), 0x3f8a5a, town);
    const peaks = new Scatter(PEAK(), 0x948a82), caps = new Scatter(CAP(), 0xffffff), bumps = new Scatter(BUMP(), 0x9cbf63, town);
    const tufts = new Scatter(TUFT(), 0x6fbf4f), flowers = new Scatter(FLOWER(), 0xffffff), reeds = new Scatter(REED(), 0x8a9f4a, town);
    const puddles = new Scatter(PUDDLE(), 0x5ab8d8), rocks = new Scatter(ROCK(), 0x8f8a86, town), cacti = new Scatter(CACTUS(), 0x5d9e4a, town);
    const fish = new Scatter(FISH(), 0xff8c42), bare = new Scatter(BARE(), 0x8a7462, town);
    // its own dice for what withers and blooms, so the rest of the world looks as it always did
    const r2 = rng(this.s.seed * 17 + 3);
    const rows = new Scatter(ROW(), 0xb7d84a), mounds = new Scatter(MOUND(), 0x8a7a66), adits = new Scatter(ADIT(), 0x2b2430), beams = new Scatter(BEAM(), 0x8a5a32);
    const FLOWERS = [0xff5d73, 0xffc93c, 0xffffff, 0x9b5de5, 0x4cc9f0];
    const jitter = (k = 0.5) => [(r() - 0.5) * 2 * k, (r() - 0.5) * 2 * k] as const;

    tiles.forEach((t, i) => {
      const p = center(i, w), y = this.tops[i];
      const spot = (k = 0.5) => {
        const [dx, dz] = jitter(k);
        return [p.x + dx, p.z + dz] as const;
      };
      if (t.imp === 'farm') {
        // crop rows across the tile, in alternating greens and golds
        const rot = (i % 3) * (Math.PI / 3);
        for (let k = -2; k <= 2; k++) {
          const ox = Math.cos(rot) * 0, oz = k * 0.22;
          const x = p.x + ox * Math.cos(rot) - oz * Math.sin(rot), z = p.z + ox * Math.sin(rot) + oz * Math.cos(rot);
          rows.add(i, x, y + 0.035, z, new THREE.Vector3(Math.abs(k) === 2 ? 0.6 : 1, 1, 1), -rot, k % 2 ? 0xe0c24a : 0x9ccf4a);
        }
      } else switch (t.t) {
        case 'forest': {
          const n = 4 + Math.floor(r() * 3);
          for (let k = 0; k < n; k++) {
            const [x, z] = spot(0.55), s = 0.8 + r() * 0.45;
            const at = 0.34 + r2() * 0.85; // some trees give up early, a few never do
            trunks.add(i, x, y, z, s);
            crowns.add(i, x, y + 0.28 * s, z, new THREE.Vector3(s, s * (1 + r() * 0.3), s), 0, new THREE.Color(0x4f9f48).offsetHSL((r() - 0.5) * 0.04, 0, (r() - 0.5) * 0.08).getHex(), 0, { sick: r2() < 0.5 ? 0xb0803a : 0x9a8a3f, at });
            bare.add(i, x, y, z, s * 1.1, r2() * 6, undefined, 0, { at, up: true });
          }
          break;
        }
        case 'hills': {
          bumps.add(i, p.x - 0.22, y - 0.05, p.z + 0.1, new THREE.Vector3(1, 0.5, 0.9), r() * 3, 0x9cbf63, 0, { sick: 0x9a8a5a });
          bumps.add(i, p.x + 0.28, y - 0.05, p.z - 0.18, new THREE.Vector3(0.8, 0.42, 0.75), r() * 3, 0x93b85c, 0, { sick: 0x91825a });
          if (r() < 0.5) pines.add(i, ...withY(spot(0.5), y + 0.05), 0.8, 0, undefined, 0, { sick: 0x8f7a48 });
          break;
        }
        case 'mountains': {
          const tall = 1 + r() * 0.25, turn = r() * 3;
          peaks.add(i, p.x, y - 0.05, p.z, new THREE.Vector3(1, tall, 1), turn);
          r();
          r();
          // the snow on top fits the peak, and melts from one mountain after another
          caps.add(i, p.x, y - 0.05 + tall * 0.955, p.z, new THREE.Vector3(1, tall, 1), turn, undefined, 0, { at: 0.25 + r2() * 0.6 });
          const [x, z] = spot(0.45);
          peaks.add(i, x, y - 0.05, z, 0.55, r() * 3, 0x8a8078);
          break;
        }
        case 'meadow': {
          for (let k = 0; k < 4; k++) tufts.add(i, ...withY(spot(0.6), y), 0.9 + r() * 0.4, 0, undefined, 0, { sick: 0xb39a4e });
          for (let k = 0; k < 3; k++) flowers.add(i, ...withY(spot(0.6), y + 0.06), 1, 0, FLOWERS[Math.floor(r() * FLOWERS.length)], 0, { bloom: r2() * 0.6 });
          // more of them, in one colour, where a city heals the land around it
          const own = FLOWERS[Math.floor(r2() * FLOWERS.length)];
          for (let k = 0; k < 5; k++) flowers.add(i, p.x + (r2() - 0.5) * 1.2, y + 0.06, p.z + (r2() - 0.5) * 1.2, 1.1, 0, own, 0, { bloom: 0.76 + r2() * 0.18 });
          if (r() < 0.3) {
            const [x, z] = spot(0.5);
            const at = 0.4 + r2() * 0.8;
            trunks.add(i, x, y, z, 0.9);
            crowns.add(i, x, y + 0.26, z, 0.9, 0, undefined, 0, { sick: 0xb0803a, at });
            bare.add(i, x, y, z, 1, r2() * 6, undefined, 0, { at, up: true });
          }
          break;
        }
        case 'plains': {
          for (let k = 0; k < 6; k++) tufts.add(i, ...withY(spot(0.6), y), 1, 0, 0xd8b84c);
          break;
        }
        case 'desert': {
          bumps.add(i, p.x + 0.1, y - 0.06, p.z, new THREE.Vector3(1.1, 0.25, 0.7), r() * 3, 0xe9c97c);
          if (r() < 0.45) cacti.add(i, ...withY(spot(0.5), y), 1);
          if (r() < 0.5) rocks.add(i, ...withY(spot(0.5), y + 0.03), 0.8, r() * 3, 0xc9a86a);
          break;
        }
        case 'snow': {
          bumps.add(i, p.x, y - 0.05, p.z, new THREE.Vector3(0.9, 0.3, 0.8), r() * 3, 0xe6f0fb, 0, { sick: 0xc9c6b2, at: 0.45 + r2() * 0.7 });
          if (r() < 0.6) pines.add(i, ...withY(spot(0.5), y), 0.85, 0, 0x5c8f7a, 0, { sick: 0x8f7a48 });
          break;
        }
        case 'marsh': {
          for (let k = 0; k < 2; k++) puddles.add(i, ...withY(spot(0.4), y + 0.012), 1 + r() * 0.5, 0, undefined, 0, { sick: 0x6f7d58 });
          for (let k = 0; k < 7; k++) reeds.add(i, ...withY(spot(0.6), y), 1 + r() * 0.5);
          break;
        }
        default:
          break;
      }
      if (t.imp === 'mine') {
        // a little spoil heap with a timbered way in
        mounds.add(i, p.x + 0.2, y - 0.02, p.z + 0.12, new THREE.Vector3(1, 0.8, 0.9));
        adits.add(i, p.x + 0.2, y + 0.08, p.z + 0.36);
        beams.add(i, p.x + 0.1, y + 0.1, p.z + 0.37);
        beams.add(i, p.x + 0.3, y + 0.1, p.z + 0.37);
        beams.add(i, p.x + 0.2, y + 0.2, p.z + 0.37, new THREE.Vector3(1, 1.3, 1), 0, undefined, Math.PI / 2);
      }
      // bonuses, so they can be spotted from afar
      if (t.bonus === 'berries') {
        const [x, z] = spot(0.35);
        crowns.add(i, x, y + 0.12, z, 0.75, 0, 0x3f8f3f);
        for (let k = 0; k < 5; k++) flowers.add(i, x + (r() - 0.5) * 0.28, y + 0.14 + r() * 0.14, z + 0.08 + r() * 0.1, 1.1, 0, 0xe0304a);
      } else if (t.bonus === 'stone') {
        for (let k = 0; k < 3; k++) rocks.add(i, ...withY(spot(0.35), y + 0.05), 1.2 + r() * 0.6, r() * 3, 0xa9a39d);
      } else if (t.bonus === 'clay') {
        bumps.add(i, ...withY(spot(0.3), y - 0.02), new THREE.Vector3(0.45, 0.35, 0.45), 0, 0xc96f3f);
      } else if (t.bonus === 'fish') {
        for (let k = 0; k < 2; k++) fish.add(i, ...withY(spot(0.35), 0.02), 1, r() * 6, undefined, 0, { sick: 0xa88a68 });
      }
    });
    for (const sc of [crowns, trunks, pines, peaks, caps, bumps, tufts, flowers, reeds, cacti, rocks, fish, mounds, adits, beams]) sc.build(this.group);
    bare.build(this.group);
    this.loose.push([crowns, 0.12], [trunks, 0.12], [bare, 0.12], [pines, 0.1], [tufts, 0.02], [flowers, 0.02], [reeds, 0.02], [cacti, 0.05], [rocks, 0.06], [puddles, 0.1], [peaks, 0.2]);
    this.bumps = bumps;
    this.living.push(crowns, bare, pines, caps, bumps, tufts, flowers, puddles, fish);
    rows.build(this.group, false);
    puddles.build(this.group, false);
  }

  /** Blue ribbons from each river tile's middle to the edge it flows over, and in from the tiles above it. */
  private rivers(): void {
    const { w, h, tiles } = this.s;
    const segs = new Scatter(RIVER(), 0x4cc3f0), joints = new Scatter(RIVER_JOINT(), 0x4cc3f0);
    const half = (a: number, b: number) => {
      const pa = center(a, w), pb = center(b, w);
      return { x: (pa.x + pb.x) / 2, z: (pa.z + pb.z) / 2 };
    };
    tiles.forEach((t, i) => {
      if (!t.river) return;
      const p = center(i, w), y = this.tops[i] + 0.012;
      joints.add(i, p.x, y, p.z, new THREE.Vector3(0.24, 1, 0.24), 0, undefined, 0, { sick: 0x86805a });
      const ends = [] as { x: number; z: number }[];
      if (t.down >= 0) ends.push(half(i, t.down));
      for (const j of neighbors(i, w, h)) if (tiles[j].river && tiles[j].down === i) ends.push(half(i, j));
      for (const e of ends) {
        const dx = e.x - p.x, dz = e.z - p.z, len = Math.hypot(dx, dz);
        segs.add(i, (p.x + e.x) / 2, y, (p.z + e.z) / 2, new THREE.Vector3(0.22, 1, len + 0.04), Math.atan2(dx, dz), undefined, 0, { sick: 0x86805a });
      }
    });
    segs.build(this.group, false);
    joints.build(this.group, false);
    this.living.push(segs, joints);
  }

  /** Dirt roads: from each road tile (or city) half-way to every neighbour that has one too. */
  private roads(): void {
    const { w, h, tiles } = this.s;
    const road = (i: number) => tiles[i].road || this.s.cities.some((c) => c.at === i);
    const segs = new Scatter(RIVER(), 0xc9a46a), joints = new Scatter(RIVER_JOINT(), 0xc9a46a);
    tiles.forEach((t, i) => {
      if (!road(i)) return;
      const p = center(i, w), y = this.tops[i] + 0.008;
      if (t.road) joints.add(i, p.x, y, p.z, new THREE.Vector3(0.2, 1, 0.2));
      for (const j of neighbors(i, w, h)) {
        if (!road(j)) continue;
        const q = center(j, w), ex = (p.x + q.x) / 2, ez = (p.z + q.z) / 2;
        const dx = ex - p.x, dz = ez - p.z, len = Math.hypot(dx, dz);
        segs.add(i, (p.x + ex) / 2, y, (p.z + ez) / 2, new THREE.Vector3(0.17, 1, len + 0.03), Math.atan2(dx, dz));
      }
    });
    segs.build(this.group, false);
    joints.build(this.group, false);
  }

  /** Clouds lift from tiles a people has seen (animated in update). */
  setSeen(seen: number[], instant = false): void {
    seen.forEach((v, i) => {
      if (v && instant) this.cloudFade[i] = 0;
    });
    this.seen = seen;
  }
  private seen: number[] = [];

  showReach(tiles: number[]): void {
    const m = new THREE.Matrix4();
    this.reach.count = Math.min(tiles.length, 64);
    tiles.slice(0, 64).forEach((i, k) => {
      const p = this.top(i);
      this.reach.setMatrixAt(k, m.makeTranslation(p.x, p.y + 0.02, p.z));
    });
    this.reach.instanceMatrix.needsUpdate = true;
  }

  showCityRange(tiles: number[]): void {
    const m = new THREE.Matrix4();
    this.cityRange.count = Math.min(tiles.length, 32);
    tiles.slice(0, 32).forEach((i, k) => {
      const p = this.top(i);
      this.cityRange.setMatrixAt(k, m.makeTranslation(p.x, p.y + 0.025, p.z));
    });
    this.cityRange.instanceMatrix.needsUpdate = true;
  }

  /** Dots along a path; tiles reached in a later turn get a smaller, darker dot. */
  showPath(path: number[], turns: number[] = []): void {
    const m = new THREE.Matrix4(), c = new THREE.Color();
    this.pathDots.count = Math.min(path.length, 64);
    path.slice(0, 64).forEach((i, k) => {
      const p = this.top(i);
      const later = (turns[k] ?? 1) > 1;
      const s = k === path.length - 1 ? 1.8 : later ? 0.8 : 1.1;
      m.compose(new THREE.Vector3(p.x, p.y + 0.12, p.z), new THREE.Quaternion(), new THREE.Vector3(s, s, s));
      this.pathDots.setMatrixAt(k, m);
      this.pathDots.setColorAt(k, c.setHex(later ? 0xa8c8e8 : 0xffffff));
    });
    this.pathDots.instanceMatrix.needsUpdate = true;
    if (this.pathDots.instanceColor) this.pathDots.instanceColor.needsUpdate = true;
  }

  setHover(i: number): void {
    this.hover.visible = i >= 0;
    if (i >= 0) this.hover.position.copy(this.top(i)).setY(this.top(i).y + 0.03);
  }

  setSelect(i: number): void {
    this.select.visible = i >= 0;
    if (i >= 0) this.select.position.copy(this.top(i)).setY(this.top(i).y + 0.035);
  }

  update(dt: number, time: number): void {
    // clouds drift a little and shrink away from seen tiles
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3();
    for (let i = 0; i < this.cloudFade.length; i++) {
      if (this.seen[i] && this.cloudFade[i] > 0) this.cloudFade[i] = Math.max(0, this.cloudFade[i] - dt * 1.6);
      const f = this.cloudFade[i], b = this.cloudBase[i];
      const k = f <= 0 ? 0 : b.s * (0.3 + 0.7 * f);
      v.set(b.x + Math.sin(time * 0.3 + b.r) * 0.06, b.y + (1 - f) * 0.6 + Math.sin(time * 0.5 + b.r * 2) * 0.03, b.z);
      q.setFromAxisAngle(UP, b.r);
      sc.set(k, k * 0.7, k);
      m.compose(v, q, sc);
      this.clouds.setMatrixAt(i, m);
    }
    this.clouds.instanceMatrix.needsUpdate = true;
    this.fade(dt);
    this.water.position.y = -0.02 + this.sick * SEA_RISE + Math.sin(time * 0.8) * 0.012;
    if (this.select.visible) this.select.scale.setScalar(1 + Math.sin(time * 5) * 0.04);
  }
}

const UP = new THREE.Vector3(0, 1, 0);
const withY = (xz: readonly [number, number], y: number): [number, number, number] => [xz[0], y, xz[1]];
