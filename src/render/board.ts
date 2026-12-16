// The board: bevelled hex tiles at their heights, the sea, rivers, what grows and stands on each tile, clouds over
// what nobody has seen yet, and the markers for picking and moving. Tiles and decorations are instanced, so the
// whole map costs a few dozen draw calls.

import * as THREE from 'three';
import { center, neighbors, SQRT3 } from '../rules/hex';
import { rng } from '../rules/rng';
import type { GameState } from '../rules/state';
import type { Terrain } from '../rules/terrain';
import { geo, hexShape, toon } from './look';

const GROUND: Record<Terrain, number> = {
  meadow: 0x8fd16a, plains: 0xd9cf7c, forest: 0x6cb85c, hills: 0xa6c66e, mountains: 0x9c928a,
  desert: 0xf1d690, snow: 0xf2f6fb, marsh: 0x7fae8c, coast: 0x7fd8dc, ocean: 0x2d7fb8,
};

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
  constructor(private readonly g: THREE.BufferGeometry, private readonly color: number) {}
  add(tile: number, x: number, y: number, z: number, s: THREE.Vector3 | number = 1, rotY = 0, color?: number, tilt = 0): void {
    const sc = typeof s === 'number' ? new THREE.Vector3(s, s, s) : s;
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, rotY, 0));
    this.mats.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, sc));
    this.cols.push(new THREE.Color(color ?? this.color));
    this.tiles.push(tile);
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
    return m;
  }
}

const TREE_CROWN = () => geo('treeCrown', () => new THREE.SphereGeometry(0.2, 10, 8));
const TREE_TRUNK = () => geo('treeTrunk', () => new THREE.CylinderGeometry(0.035, 0.05, 0.22, 6).translate(0, 0.11, 0));
const PINE = () => geo('pine', () => new THREE.ConeGeometry(0.17, 0.46, 8).translate(0, 0.33, 0));
const PEAK = () => geo('peak', () => new THREE.ConeGeometry(0.5, 0.95, 7).translate(0, 0.47, 0));
const CAP = () => geo('cap', () => new THREE.ConeGeometry(0.2, 0.36, 7).translate(0, 0.79, 0));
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
  const g = new THREE.BufferGeometry();
  // merge by hand (no extra imports): concatenate positions and normals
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
});

export class Board {
  readonly group = new THREE.Group();
  readonly tops: number[] = [];
  private clouds!: THREE.InstancedMesh;
  private readonly cloudFade: Float32Array;
  private readonly cloudBase: { x: number; y: number; z: number; s: number; r: number }[] = [];
  private readonly water: THREE.Mesh;
  private readonly floor: THREE.Mesh;
  private readonly reach: THREE.InstancedMesh;
  private readonly pathDots: THREE.InstancedMesh;
  private readonly hover: THREE.Mesh;
  private readonly select: THREE.Mesh;
  private readonly cityRange: THREE.InstancedMesh;
  private readonly target: THREE.Mesh;
  private borders: THREE.Mesh | null = null;
  private bordersKey = '';
  readonly width: number;
  readonly depth: number;

  constructor(private readonly s: GameState) {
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
    const tileMesh = new THREE.InstancedMesh(hexGeo, toon(0xffffff), tiles.length);
    const r = rng(s.seed * 31 + 7);
    const m4 = new THREE.Matrix4(), col = new THREE.Color();
    tiles.forEach((t, i) => {
      const p = center(i, w);
      m4.makeTranslation(p.x, this.tops[i], p.z);
      tileMesh.setMatrixAt(i, m4);
      col.setHex(GROUND[t.t]).multiplyScalar(0.94 + r() * 0.1);
      tileMesh.setColorAt(i, col);
    });
    tileMesh.receiveShadow = true;
    this.group.add(tileMesh);

    this.decorate(r);
    this.rivers();
    this.roads();

    // the sea: see-through, so the shallows show their lighter floor
    this.water = new THREE.Mesh(new THREE.PlaneGeometry(this.width + 80, this.depth + 80).rotateX(-Math.PI / 2), toon(0x3aa6e0, { transparent: true, opacity: 0.6 }));
    this.water.position.set(this.width / 2 - 0.9, -0.02, this.depth / 2 - 1);
    this.water.receiveShadow = true;
    this.group.add(this.water);
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(this.width + 80, this.depth + 80).rotateX(-Math.PI / 2), toon(0x1f5f94));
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
    this.water.geometry.dispose();
    this.floor.geometry.dispose();
    if (this.borders) {
      this.borders.geometry.dispose();
      (this.borders.material as THREE.Material).dispose();
    }
  }

  /** Where a tile's top is on the board. */
  top(i: number): THREE.Vector3 {
    const p = center(i, this.s.w);
    return new THREE.Vector3(p.x, Math.max(0, this.tops[i]), p.z);
  }

  private decorate(r: () => number): void {
    const { w, tiles } = this.s;
    const crowns = new Scatter(TREE_CROWN(), 0x4f9f48), trunks = new Scatter(TREE_TRUNK(), 0x7a5536), pines = new Scatter(PINE(), 0x3f8a5a);
    const peaks = new Scatter(PEAK(), 0x948a82), caps = new Scatter(CAP(), 0xffffff), bumps = new Scatter(BUMP(), 0x9cbf63);
    const tufts = new Scatter(TUFT(), 0x6fbf4f), flowers = new Scatter(FLOWER(), 0xffffff), reeds = new Scatter(REED(), 0x8a9f4a);
    const puddles = new Scatter(PUDDLE(), 0x5ab8d8), rocks = new Scatter(ROCK(), 0x8f8a86), cacti = new Scatter(CACTUS(), 0x5d9e4a);
    const fish = new Scatter(FISH(), 0xff8c42);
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
            trunks.add(i, x, y, z, s);
            crowns.add(i, x, y + 0.28 * s, z, new THREE.Vector3(s, s * (1 + r() * 0.3), s), 0, new THREE.Color(0x4f9f48).offsetHSL((r() - 0.5) * 0.04, 0, (r() - 0.5) * 0.08).getHex());
          }
          break;
        }
        case 'hills': {
          bumps.add(i, p.x - 0.22, y - 0.05, p.z + 0.1, new THREE.Vector3(1, 0.5, 0.9), r() * 3, 0x9cbf63);
          bumps.add(i, p.x + 0.28, y - 0.05, p.z - 0.18, new THREE.Vector3(0.8, 0.42, 0.75), r() * 3, 0x93b85c);
          if (r() < 0.5) pines.add(i, ...withY(spot(0.5), y + 0.05), 0.8);
          break;
        }
        case 'mountains': {
          peaks.add(i, p.x, y - 0.05, p.z, new THREE.Vector3(1, 1 + r() * 0.25, 1), r() * 3);
          caps.add(i, p.x, y - 0.05, p.z, new THREE.Vector3(1, 1 + r() * 0.1, 1), r() * 3);
          const [x, z] = spot(0.45);
          peaks.add(i, x, y - 0.05, z, 0.55, r() * 3, 0x8a8078);
          break;
        }
        case 'meadow': {
          for (let k = 0; k < 4; k++) tufts.add(i, ...withY(spot(0.6), y), 0.9 + r() * 0.4);
          for (let k = 0; k < 3; k++) flowers.add(i, ...withY(spot(0.6), y + 0.06), 1, 0, FLOWERS[Math.floor(r() * FLOWERS.length)]);
          if (r() < 0.3) {
            const [x, z] = spot(0.5);
            trunks.add(i, x, y, z, 0.9);
            crowns.add(i, x, y + 0.26, z, 0.9);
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
          bumps.add(i, p.x, y - 0.05, p.z, new THREE.Vector3(0.9, 0.3, 0.8), r() * 3, 0xe6f0fb);
          if (r() < 0.6) pines.add(i, ...withY(spot(0.5), y), 0.85, 0, 0x5c8f7a);
          break;
        }
        case 'marsh': {
          for (let k = 0; k < 2; k++) puddles.add(i, ...withY(spot(0.4), y + 0.012), 1 + r() * 0.5);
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
        for (let k = 0; k < 2; k++) fish.add(i, ...withY(spot(0.35), 0.02), 1, r() * 6);
      }
    });
    for (const sc of [crowns, trunks, pines, peaks, caps, bumps, tufts, flowers, reeds, cacti, rocks, fish, mounds, adits, beams]) sc.build(this.group);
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
      joints.add(i, p.x, y, p.z, new THREE.Vector3(0.24, 1, 0.24));
      const ends = [] as { x: number; z: number }[];
      if (t.down >= 0) ends.push(half(i, t.down));
      for (const j of neighbors(i, w, h)) if (tiles[j].river && tiles[j].down === i) ends.push(half(i, j));
      for (const e of ends) {
        const dx = e.x - p.x, dz = e.z - p.z, len = Math.hypot(dx, dz);
        segs.add(i, (p.x + e.x) / 2, y, (p.z + e.z) / 2, new THREE.Vector3(0.22, 1, len + 0.04), Math.atan2(dx, dz));
      }
    });
    segs.build(this.group, false);
    joints.build(this.group, false);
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
    this.water.position.y = -0.02 + Math.sin(time * 0.8) * 0.012;
    if (this.select.visible) this.select.scale.setScalar(1 + Math.sin(time * 5) * 0.04);
  }
}

const UP = new THREE.Vector3(0, 1, 0);
const withY = (xz: readonly [number, number], y: number): [number, number, number] => [xz[0], y, xz[1]];
