// Life over and in the sea while the planet is well, dirty air over the cities that make it, and what a dry year, a
// rising sea, a storm, or healing land looks like on its tile. All of it only for the eye.

import * as THREE from 'three';
import { center, neighbors } from '../rules/hex';
import type { GameState } from '../rules/state';
import type { Board } from './board';
import { geo, ownToon, toon } from './look';

/** A bird from above: two wings and a small body, facing +x. */
const BIRD = () => geo('bird', () => {
  const g = new THREE.BufferGeometry();
  const v = [0.1, 0, 0, -0.06, 0, 0, -0.05, 0.05, 0.2, 0.1, 0, 0, -0.05, 0.05, -0.2, -0.06, 0, 0, 0.14, 0, 0, -0.12, 0, 0.03, -0.12, 0, -0.03];
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  return g;
});
const PUFF = () => geo('smogPuff', () => new THREE.SphereGeometry(0.42, 10, 7).scale(1, 0.55, 1));
const DROP = () => geo('fxDrop', () => new THREE.SphereGeometry(0.05, 6, 5));
const RAIN = () => geo('fxRain', () => new THREE.BoxGeometry(0.016, 0.22, 0.016));

const PER_FLOCK = 5, FLOCKS = 3;
interface Flock { x: number; z: number; a: number; y: number; wait: number; beat: number }

/** How many flocks fly at this health: three over a well planet, none over a sick one. */
export const flocksAt = (health: number): number => (health >= 85 ? 3 : health >= 70 ? 2 : health >= 55 ? 1 : 0);
/** Whales come up while the sea is clean enough. */
export const whalesAt = (health: number): boolean => health >= 65;

export type LandEvent = 'dry' | 'flood' | 'storm' | 'green';

export class Life {
  readonly group = new THREE.Group();
  private readonly birds: THREE.InstancedMesh;
  private readonly flocks: Flock[] = [];
  private readonly whale = new THREE.Group();
  private readonly spout: THREE.InstancedMesh;
  private whaleT = -6;
  private readonly smog: THREE.InstancedMesh;
  private readonly smogMat: THREE.MeshToonMaterial;
  private readonly fx: LandFx[] = [];
  private board: Board | null = null;
  private s: GameState | null = null;
  /** How many birds are in the air now (for tests). */
  flying = 0;

  constructor() {
    this.birds = new THREE.InstancedMesh(BIRD(), toon(0xffffff, { side: THREE.DoubleSide }), PER_FLOCK * FLOCKS);
    this.birds.frustumCulled = false;
    const body = ownToon(0x3f6f9c);
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.3, 14, 10).scale(1.7, 0.85, 1), body);
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.27, 12, 8).scale(1.6, 0.7, 0.95), toon(0xeaf4fb));
    belly.position.set(0.05, -0.09, 0);
    const tail = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6).scale(0.8, 0.25, 2), body);
    tail.position.set(-0.6, 0.06, 0);
    this.whale.add(b, belly, tail);
    for (const z of [-0.24, 0.24]) {
      const eye = new THREE.Mesh(geo('whaleEye', () => new THREE.SphereGeometry(0.035, 6, 5)), toon(0x241f33));
      eye.position.set(0.32, 0.05, z);
      this.whale.add(eye);
    }
    this.whale.visible = false;
    this.spout = new THREE.InstancedMesh(DROP(), toon(0xe8f8ff), 9);
    this.spout.visible = false;
    this.smogMat = ownToon(0x6b6470, { transparent: true, opacity: 0.5, depthWrite: false });
    this.smog = new THREE.InstancedMesh(PUFF(), this.smogMat, 60);
    this.smog.count = 0;
    this.smog.frustumCulled = this.spout.frustumCulled = false;
    this.group.add(this.birds, this.whale, this.spout, this.smog);
  }

  /** A new board (or the same world redrawn). */
  show(s: GameState, board: Board): void {
    if (s !== this.s) {
      this.flocks.length = 0;
      for (let k = 0; k < FLOCKS; k++) this.flocks.push({ x: 0, z: 0, a: 0, y: 2.7 + k * 0.25, wait: 1 + k * 5, beat: k * 2 });
      this.whaleT = -6;
      this.whale.visible = this.spout.visible = false;
      for (const f of this.fx.splice(0)) this.drop(f);
    }
    this.s = s;
    this.board = board;
  }

  /** Something happened to the land at tile `at`. */
  event(kind: LandEvent, at: number): void {
    const f = new LandFx(kind, this.board!.top(at));
    this.fx.push(f);
    this.group.add(f.group);
  }

  /** Where the whale is up, and where a flock flies, or null (for tests). */
  sights(): { whale: { x: number; z: number } | null; flock: { x: number; z: number } | null } {
    const f = this.flying ? this.flocks.find((o) => o.wait <= 0) : undefined;
    return { whale: this.whale.visible ? { x: this.whale.position.x, z: this.whale.position.z } : null, flock: f ? { x: f.x, z: f.z } : null };
  }

  private drop(f: LandFx): void {
    this.group.remove(f.group);
    f.dispose();
  }

  update(dt: number, time: number, seen: number[]): void {
    const s = this.s, b = this.board;
    if (!s || !b) return;
    this.updateBirds(dt, time, s, b);
    this.updateWhale(dt, s, seen);
    this.updateSmog(time, s, b, seen);
    for (let k = this.fx.length - 1; k >= 0; k--) {
      this.fx[k].update(dt);
      if (!this.fx[k].alive) this.drop(this.fx.splice(k, 1)[0]);
    }
  }

  private updateBirds(dt: number, time: number, s: GameState, b: Board): void {
    const want = flocksAt(s.health);
    let n = 0;
    this.flocks.forEach((f, k) => {
      const out = f.x < -4 || f.z < -4 || f.x > b.width + 4 || f.z > b.depth + 4;
      if (f.wait > 0 || out) {
        // a flock that has crossed the map rests a while, then comes in from another side
        f.wait = f.wait > 0 ? f.wait - dt : 6 + Math.random() * 14;
        if (f.wait <= 0) {
          if (k >= want) {
            f.wait = 3;
            return;
          }
          const left = Math.random() < 0.5;
          f.x = left ? -3 : b.width + 3;
          f.z = b.depth * (0.15 + Math.random() * 0.7);
          f.a = (left ? 0 : Math.PI) + (Math.random() - 0.5) * 0.7;
        }
        return;
      }
      f.a += Math.sin(time * 0.3 + k * 2) * dt * 0.08;
      const cx = Math.cos(f.a), cz = Math.sin(f.a);
      f.x += cx * dt * 1.5;
      f.z += cz * dt * 1.5;
      for (let i = 0; i < PER_FLOCK; i++) {
        const row = Math.ceil(i / 2), side = i % 2 ? 1 : -1;
        const bx = f.x - cx * row * 0.36 - cz * side * row * 0.32, bz = f.z - cz * row * 0.36 + cx * side * row * 0.32;
        // a few beats, then a glide
        const glide = Math.sin(time * 0.7 + f.beat) > 0.35;
        P.set(bx, f.y + Math.sin(time * 1.3 + i) * 0.05, bz);
        Q.setFromAxisAngle(UP, -f.a);
        V.set(1.25, glide ? 1.4 : Math.sin(time * 9 + i * 0.7) * 3, 1.25);
        this.birds.setMatrixAt(n++, M.compose(P, Q, V));
      }
    });
    this.flying = n;
    this.birds.count = n;
    this.birds.instanceMatrix.needsUpdate = true;
  }

  private updateWhale(dt: number, s: GameState, seen: number[]): void {
    this.whaleT += dt;
    if (this.whaleT < 0) return;
    if (!this.whale.visible) {
      // open sea you know, away from the shore
      const open = whalesAt(s.health) ? s.tiles.map((t, i) => (t.t === 'ocean' && seen[i] && neighbors(i, s.w, s.h).every((j) => s.tiles[j].t === 'ocean') ? i : -1)).filter((i) => i >= 0) : [];
      const i = open[Math.floor(Math.random() * open.length)];
      if (i === undefined) {
        this.whaleT = -5;
        return;
      }
      const p = center(i, s.w);
      this.whale.position.set(p.x, -1, p.z);
      this.whale.rotation.y = Math.random() * Math.PI * 2;
      this.whale.visible = true;
      this.whaleT = 0;
    }
    const T = 4.6, k = this.whaleT / T, up = Math.sin(Math.min(1, k) * Math.PI);
    this.whale.position.y = -0.62 + up * 0.7;
    this.whale.rotation.z = (0.5 - k) * 0.9;
    this.whale.position.x += Math.cos(this.whale.rotation.y) * dt * 0.3;
    this.whale.position.z -= Math.sin(this.whale.rotation.y) * dt * 0.3;
    const sp = (this.whaleT - 1.6) / 1.7;
    this.spout.visible = sp > 0 && sp < 1;
    if (this.spout.visible) {
      for (let i = 0; i < 9; i++) {
        const f = Math.min(1, Math.max(0, sp * 1.4 - (i % 3) * 0.14)), a = i * 2.4;
        P.set(this.whale.position.x + Math.cos(a) * f * 0.22, 0.25 + Math.sin(f * Math.PI) * (0.55 + (i % 3) * 0.12), this.whale.position.z + Math.sin(a) * f * 0.22);
        this.spout.setMatrixAt(i, M.compose(P, Q.identity(), V.setScalar(f > 0 && f < 1 ? 1.1 : 0.0001)));
      }
      this.spout.instanceMatrix.needsUpdate = true;
    }
    if (k >= 1) {
      this.whale.visible = this.spout.visible = false;
      this.whaleT = -(14 + Math.random() * 16);
    }
  }

  /** Brown haze that hangs round a city with dirty air (over its roofs and the land beside it, never over the beans). */
  private updateSmog(time: number, s: GameState, b: Board, seen: number[]): void {
    let n = 0;
    for (const [id, d] of b.smog) {
      const c = s.cities.find((x) => x.id === id);
      if (!c || !seen[c.at]) continue;
      const p = b.top(c.at), many = Math.round(3 + d * 4);
      for (let k = 0; k < many && n < 60; k++) {
        const a = (k / many) * Math.PI * 2 + time * 0.05 + id, r = 0.5 + (k % 3) * 0.32;
        P.set(p.x + Math.cos(a) * r, 0.95 + (k % 2) * 0.16 + Math.sin(time * 0.6 + k) * 0.03, p.z - 0.2 + Math.sin(a) * r * 0.75);
        this.smog.setMatrixAt(n++, M.compose(P, Q.identity(), V.setScalar(0.7 + d * 0.45 + (k % 3) * 0.12)));
      }
    }
    this.smog.count = n;
    this.smog.instanceMatrix.needsUpdate = true;
  }
}

const M = new THREE.Matrix4(), P = new THREE.Vector3(), V = new THREE.Vector3(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);

const FX: Record<LandEvent, { n: number; color: number; time: number }> = {
  dry: { n: 14, color: 0xe6c98a, time: 2.6 },
  flood: { n: 16, color: 0x9fe0f5, time: 2.4 },
  storm: { n: 26, color: 0xbfd8ea, time: 3.6 },
  green: { n: 16, color: 0x8fe06a, time: 2.6 },
};

/** Dust that blows off a drying tile, water that splashes in, a small storm cloud with rain, or green sparks that rise. */
class LandFx {
  readonly group = new THREE.Group();
  private t = 0;
  private readonly bits: THREE.InstancedMesh;
  private readonly mat: THREE.MeshToonMaterial;
  private readonly cloud: THREE.Mesh[] = [];
  private readonly cloudMat = ownToon(0x59606f, { transparent: true });

  constructor(private readonly kind: LandEvent, at: THREE.Vector3) {
    this.group.position.copy(at);
    this.mat = ownToon(FX[kind].color, { transparent: true });
    this.bits = new THREE.InstancedMesh(kind === 'storm' ? RAIN() : DROP(), this.mat, FX[kind].n);
    this.bits.frustumCulled = false;
    this.group.add(this.bits);
    if (kind === 'storm') {
      for (let k = 0; k < 5; k++) {
        const m = new THREE.Mesh(PUFF(), this.cloudMat);
        m.position.set((k - 2) * 0.3, 1.5 + (k % 2) * 0.14, (k % 3) * 0.16 - 0.16);
        m.castShadow = true;
        this.cloud.push(m);
        this.group.add(m);
      }
    }
    this.update(0);
  }

  get alive(): boolean {
    return this.t < FX[this.kind].time;
  }

  update(dt: number): void {
    this.t += dt;
    const { n, time } = FX[this.kind], k = Math.min(1, this.t / time), fade = Math.min(1, k * 6, (1 - k) * 3);
    this.mat.opacity = Math.max(0, fade);
    this.cloudMat.opacity = Math.max(0, fade) * 0.92;
    for (let i = 0; i < n; i++) {
      const a = i * 2.4, r = 0.2 + ((i * 7) % 10) * 0.06, f = (k * 1.6 + i / n) % 1;
      let sc = 1;
      if (this.kind === 'dry') P.set(Math.cos(a) * r + f * 0.9 - 0.3, 0.06 + f * 0.35, Math.sin(a) * r);
      else if (this.kind === 'flood') {
        P.set(Math.cos(a) * (0.25 + f * 0.65), 0.05 + Math.sin(f * Math.PI) * 0.32, Math.sin(a) * (0.25 + f * 0.65));
        sc = 1.2 - f * 0.5;
      } else if (this.kind === 'storm') P.set(Math.cos(a) * r * 1.1, 1.4 - ((k * 6 + i / n) % 1) * 1.35, Math.sin(a) * r * 0.8);
      else {
        P.set(Math.cos(a) * r, 0.05 + f * 0.8, Math.sin(a) * r);
        sc = 0.4 + Math.sin(f * Math.PI) * 0.9;
      }
      this.bits.setMatrixAt(i, M.compose(P, Q.identity(), V.setScalar(this.kind === 'dry' ? 0.8 + f * 1.6 : sc)));
    }
    this.bits.instanceMatrix.needsUpdate = true;
    this.cloud.forEach((m, i) => m.scale.setScalar((0.9 + (i === 2 ? 0.35 : 0)) * Math.min(1, k * 7)));
  }

  dispose(): void {
    this.bits.dispose();
    this.mat.dispose();
    this.cloudMat.dispose();
  }
}
