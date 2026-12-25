// What there is to find, on the board: the old beans' places (a library with its books, a seed store, a watchtower, a
// camp, a beetle meadow), the giant asleep on its hoard, and the great places of nature. A place nobody has opened
// glitters, so it can be seen from afar; an opened one stands on as a quiet ruin.

import * as THREE from 'three';
import type { FindKind } from '../rules/finds';
import type { GameState } from '../rules/state';
import { PLACE_HEALTH, type PlaceId } from '../rules/terrain';
import type { Board } from './board';
import { geo, mesh, ownToon, toon } from './look';

const box = (w: number, h: number, d: number): THREE.BufferGeometry => geo(`fb${w}|${h}|${d}`, () => new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0));
const cyl = (a: number, b: number, h: number, n = 8): THREE.BufferGeometry => geo(`fc${a}|${b}|${h}|${n}`, () => new THREE.CylinderGeometry(a, b, h, n).translate(0, h / 2, 0));
const ball = (r: number, sx = 1, sy = 1, sz = 1): THREE.BufferGeometry => geo(`fs${r}|${sx}|${sy}|${sz}`, () => new THREE.SphereGeometry(r, 14, 10).scale(sx, sy, sz));
const cone = (r: number, h: number, n = 8): THREE.BufferGeometry => geo(`fk${r}|${h}|${n}`, () => new THREE.ConeGeometry(r, h, n).translate(0, h / 2, 0));
const rock = (r: number): THREE.BufferGeometry => geo(`fr${r}`, () => new THREE.DodecahedronGeometry(r, 0));

const STONE = 0xc9bfae, DARK = 0x9d9284, MOSS = 0x7fae4f, WOOD = 0x8a5a32, CLAY = 0xd98f5c;

/** One thing on the board, and what moves in it. */
interface Model {
  g: THREE.Group;
  move?: (time: number, dt: number) => void;
  /** Materials of its own that fade when the planet is sick. */
  life?: { m: THREE.MeshToonMaterial; well: THREE.Color }[];
}

const put = (g: THREE.Object3D, geom: THREE.BufferGeometry, color: number, x: number, y: number, z: number, ry = 0, rz = 0, rx = 0): THREE.Mesh => {
  const m = mesh(geom, toon(color), x, y, z);
  m.rotation.set(rx, ry, rz);
  g.add(m);
  return m;
};

/** Everything in these moves, or changes its colour, by itself. */
const moving = <T extends THREE.Object3D>(o: T): T => {
  o.userData.moving = true;
  return o;
};

const PAINTED = toon(0xffffff).clone();
PAINTED.vertexColors = true;

/** Makes one mesh of all the still parts of a model (its colours go into the corners), and one of each part that moves
 * as a whole: a place is then drawn in a few strokes instead of thirty. */
function bake(root: THREE.Object3D): void {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert(), m4 = new THREE.Matrix4(), v = new THREE.Vector3(), nm = new THREE.Matrix3();
  const pos: number[] = [], nor: number[] = [], col: number[] = [], old: THREE.Mesh[] = [], groups: THREE.Object3D[] = [];
  const walk = (o: THREE.Object3D): void => {
    for (const c of o.children) {
      if (c.userData.moving) {
        if (!(c instanceof THREE.Mesh)) groups.push(c);
        continue;
      }
      if (c instanceof THREE.Mesh) {
        const g = (c.geometry as THREE.BufferGeometry).index ? (c.geometry as THREE.BufferGeometry).toNonIndexed() : (c.geometry as THREE.BufferGeometry);
        const p = g.getAttribute('position'), n = g.getAttribute('normal'), k = (c.material as THREE.MeshToonMaterial).color;
        m4.multiplyMatrices(inv, c.matrixWorld);
        nm.getNormalMatrix(m4);
        for (let i = 0; i < p.count; i++) {
          v.fromBufferAttribute(p, i).applyMatrix4(m4);
          pos.push(v.x, v.y, v.z);
          v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize();
          nor.push(v.x, v.y, v.z);
          col.push(k.r, k.g, k.b);
        }
        old.push(c);
      }
      walk(c);
    }
  };
  walk(root);
  for (const o of old) o.removeFromParent();
  if (pos.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const m = mesh(g, PAINTED);
    m.receiveShadow = true;
    m.userData.baked = true;
    root.add(m);
  }
  groups.forEach(bake);
}

function library(opened: boolean): Model {
  const g = new THREE.Group();
  put(g, box(1.02, 0.06, 0.8), DARK, 0, 0, -0.05);
  put(g, box(0.9, 0.05, 0.68), STONE, 0, 0.06, -0.05);
  // the back wall, broken off at a slant, with shelves of books still in it
  put(g, box(0.3, 0.52, 0.09), STONE, -0.3, 0.1, -0.32);
  put(g, box(0.3, 0.4, 0.09), STONE, 0, 0.1, -0.32);
  put(g, box(0.28, 0.24, 0.09), STONE, 0.29, 0.1, -0.32);
  put(g, box(0.56, 0.03, 0.12), WOOD, -0.15, 0.24, -0.24);
  const books = [0xd9534f, 0x3f8fd0, 0xf0b429, 0x6aa84f, 0x9b5de5, 0xd9534f, 0x3f8fd0];
  books.forEach((c, k) => { if (!opened || k % 3 === 0) put(g, box(0.05, 0.1 + (k % 3) * 0.02, 0.08), c, -0.37 + k * 0.065, 0.27, -0.23, 0, k === 5 ? 0.25 : 0); });
  // four columns: two whole with their beam, one broken, one fallen
  for (const [x, h] of [[-0.38, 0.5], [-0.13, 0.5], [0.14, 0.24]]) {
    put(g, cyl(0.05, 0.055, h, 10), 0xe0d8c8, x, 0.1, 0.2);
    put(g, box(0.14, 0.04, 0.14), STONE, x, 0.1, 0.2);
    if (h > 0.4) put(g, box(0.14, 0.04, 0.14), STONE, x, 0.58, 0.2);
  }
  put(g, box(0.42, 0.07, 0.15), STONE, -0.255, 0.62, 0.2);
  put(g, cyl(0.05, 0.055, 0.36, 10), 0xe0d8c8, 0.5, 0.15, 0.3, 0.5, 1.5);
  put(g, ball(0.09, 1.5, 0.5, 1), MOSS, -0.32, 0.7, 0.2);
  put(g, ball(0.08, 1.4, 0.5, 1), MOSS, 0.1, 0.5, -0.32);
  // an open book on a stand
  put(g, cyl(0.025, 0.04, 0.16), WOOD, 0.26, 0.11, -0.02);
  if (!opened) for (const k of [-1, 1]) put(g, box(0.11, 0.015, 0.14), 0xfff8e6, 0.26 + k * 0.05, 0.28, -0.02, 0, k * 0.22, 0.35);
  return { g };
}

function store(opened: boolean): Model {
  const g = new THREE.Group();
  // three clay jars as big as houses, half sunk in the ground
  const jar = (x: number, z: number, s: number, tilt: number) => {
    const j = new THREE.Group();
    put(j, ball(0.24, 1, 1.15, 1), CLAY, 0, 0.2, 0);
    put(j, cyl(0.12, 0.14, 0.1, 12), 0xb86f40, 0, 0.42, 0);
    put(j, geo('jarBand', () => new THREE.TorusGeometry(0.235, 0.018, 6, 20).rotateX(Math.PI / 2)), 0xf3e0b5, 0, 0.26, 0);
    if (!opened) put(j, cyl(0.15, 0.15, 0.04, 12), WOOD, 0, 0.52, 0);
    j.position.set(x, 0, z);
    j.scale.setScalar(s);
    j.rotation.z = tilt;
    g.add(j);
  };
  jar(-0.24, -0.12, 1.1, 0.06);
  jar(0.28, -0.22, 0.85, -0.12);
  jar(0.12, 0.24, 0.62, -0.5);
  for (let k = 0; k < 9; k++) put(g, ball(0.028, 1.4, 1, 1), [0xf0d060, 0xe0a040, 0xc7e08a][k % 3], 0.34 + (k % 3) * 0.06, 0.02, 0.24 + Math.floor(k / 3) * 0.055);
  // the first seeds have sprouted by themselves
  for (const [x, z] of [[-0.45, 0.28], [-0.3, 0.36], [0.52, 0.02]]) {
    put(g, cyl(0.008, 0.012, 0.12, 5), 0x4f9f48, x, 0, z);
    for (const k of [-1, 1]) put(g, ball(0.045, 1.5, 0.35, 0.9), 0x7bd35f, x + k * 0.05, 0.13, z, 0, k * 0.5);
  }
  return { g };
}

function tower(opened: boolean): Model {
  const g = new THREE.Group();
  put(g, cyl(0.24, 0.29, 0.1, 10), DARK, 0, 0, -0.08);
  put(g, cyl(0.19, 0.23, 0.56, 10), STONE, 0, 0.08, -0.08);
  put(g, cyl(0.25, 0.19, 0.08, 10), DARK, 0, 0.62, -0.08);
  for (let k = 0; k < 8; k++) {
    if (k === 2 || k === 3) continue; // (some of its teeth are gone)
    const a = (k / 8) * Math.PI * 2;
    put(g, box(0.09, 0.11, 0.06), STONE, Math.sin(a) * 0.21, 0.7, -0.08 + Math.cos(a) * 0.21, a);
  }
  put(g, box(0.11, 0.18, 0.05), 0x3b3140, 0, 0.08, 0.13);
  for (const y of [0.32, 0.48]) put(g, box(0.045, 0.09, 0.05), 0x3b3140, 0.05, y, 0.1);
  put(g, rock(0.1), STONE, 0.36, 0.05, 0.16);
  put(g, rock(0.07), DARK, 0.46, 0.04, 0.02);
  put(g, rock(0.08), STONE, -0.36, 0.04, 0.2);
  // ivy up one side
  for (const [a, y, s] of [[-0.9, 0.15, 1.1], [-1.05, 0.3, 0.9], [-0.8, 0.42, 0.7]]) put(g, ball(0.09, 1, 1, 0.5), MOSS, Math.sin(a) * 0.2 * s, y, -0.08 + Math.cos(a) * 0.2, a);
  put(g, cyl(0.01, 0.01, 0.3, 4), WOOD, 0, 0.68, -0.08);
  const flag = mesh(geo('oldFlag', () => new THREE.PlaneGeometry(0.2, 0.11, 6, 1).translate(0.1, 0, 0)), toon(opened ? 0xb8b0a4 : 0xe0564b, { side: THREE.DoubleSide }), 0, 0.92, -0.08);
  g.add(moving(flag));
  return { g, move: (time) => { flag.rotation.y = Math.sin(time * 1.7) * 0.4; } };
}

/** A small bean of the old kind: pale, with a leaf cloak. */
function hermit(x: number, z: number, turn: number, s = 1): THREE.Group {
  const b = new THREE.Group();
  put(b, geo('hermit', () => new THREE.CapsuleGeometry(0.1, 0.12, 5, 12).translate(0, 0.17, 0)), 0xe9dcc0, 0, 0, 0);
  put(b, geo('cloak', () => new THREE.ConeGeometry(0.14, 0.2, 10, 1, true).translate(0, 0.13, 0)), MOSS, 0, 0, -0.015);
  for (const k of [-1, 1]) put(b, ball(0.018), 0x2b2440, k * 0.037, 0.235, 0.092);
  b.position.set(x, 0, z);
  b.rotation.y = turn;
  b.scale.setScalar(s);
  return b;
}

function camp(opened: boolean): Model {
  const g = new THREE.Group();
  const tent = (x: number, z: number, turn: number, color: number) => {
    const t = new THREE.Group();
    put(t, geo('tent', () => new THREE.ConeGeometry(0.27, 0.42, 6).translate(0, 0.21, 0)), color, 0, 0, 0);
    put(t, geo('tentDoor', () => new THREE.ConeGeometry(0.085, 0.22, 3).translate(0, 0.11, 0)), 0x4a3a34, 0, 0, 0.2);
    for (const k of [-1, 1]) put(t, cyl(0.008, 0.008, 0.12, 4), WOOD, k * 0.02, 0.38, 0, 0, k * 0.3);
    t.position.set(x, 0, z);
    t.rotation.y = turn;
    g.add(t);
  };
  tent(-0.32, -0.18, 0.5, 0xd9a05a);
  tent(0.34, -0.26, -0.5, 0xb9744a);
  for (let k = 0; k < 7; k++) put(g, rock(0.035), DARK, Math.cos(k * 0.9) * 0.12, 0.02, 0.18 + Math.sin(k * 0.9) * 0.12);
  for (const a of [0, 1, 2]) put(g, cyl(0.014, 0.014, 0.16, 5), WOOD, 0, 0.02, 0.18, a * 2.1, 0, 1.2);
  if (opened) return { g };
  const flame = mesh(cone(0.055, 0.17, 6), toon(0xff9a2e, { emissive: 0xa04000 }), 0, 0.03, 0.18);
  const core = mesh(cone(0.03, 0.1, 6), toon(0xffe07a, { emissive: 0xb08000 }), 0, 0.03, 0.2);
  const beans = [hermit(-0.24, 0.26, 1.3), hermit(0.24, 0.3, -1.2, 0.85)];
  g.add(...[flame, core, ...beans].map(moving));
  return { g, move: (time) => {
    flame.scale.set(1, 1 + Math.sin(time * 11) * 0.16, 1);
    core.scale.set(1, 1 + Math.sin(time * 13 + 1) * 0.2, 1);
    beans.forEach((b, k) => { b.position.y = Math.abs(Math.sin(time * 1.6 + k * 1.9)) * 0.025; });
  } };
}

function beetle(color: number): THREE.Group {
  const b = new THREE.Group();
  put(b, ball(0.13, 1, 0.75, 1.25), color, 0, 0.12, 0);
  put(b, box(0.008, 0.005, 0.26), 0x2b2440, 0, 0.215, -0.01);
  put(b, ball(0.07, 1, 0.85, 0.9), 0x3b3140, 0, 0.1, 0.17);
  for (const k of [-1, 1]) {
    put(b, ball(0.02), 0xffffff, k * 0.035, 0.13, 0.22);
    put(b, cyl(0.006, 0.008, 0.1, 4), 0x3b3140, k * 0.03, 0.14, 0.2, 0, -k * 0.4, 0.9);
    for (const z of [-0.09, 0.01, 0.1]) put(b, cyl(0.01, 0.012, 0.12, 4), 0x3b3140, k * 0.13, 0, z, 0, k * 0.5);
  }
  return b;
}

function beetles(opened: boolean): Model {
  const g = new THREE.Group();
  for (let k = 0; k < 16; k++) {
    const a = k * 2.4, d = 0.15 + ((k * 7) % 10) * 0.045;
    put(g, geo('longGrass', () => new THREE.ConeGeometry(0.03, 0.24, 4).translate(0, 0.12, 0)), k % 3 ? 0x8fce5a : 0xb7d84a, Math.cos(a) * d, 0, Math.sin(a) * d, a, (k % 5 - 2) * 0.08);
  }
  put(g, cyl(0.12, 0.14, 0.1, 10), WOOD, -0.38, 0, -0.3);
  put(g, geo('stumpTop', () => new THREE.CylinderGeometry(0.115, 0.115, 0.01, 10)), 0xe0b98a, -0.38, 0.105, -0.3);
  if (opened) return { g };
  const herd = [beetle(0x2e9e8f), beetle(0xd9534f), beetle(0x7a5cc8)];
  herd.forEach((b, k) => { b.scale.setScalar(1 - k * 0.2); g.add(moving(b)); });
  return { g, move: (time) => herd.forEach((b, k) => {
    const a = time * (0.22 + k * 0.05) + k * 2.1, d = 0.36 - k * 0.05;
    b.position.set(Math.cos(a) * d, Math.abs(Math.sin(time * 7 + k)) * 0.008, Math.sin(a) * d * 0.8);
    b.rotation.y = -a;
  }) };
}

/** The giant: a snail as big as a hill, moss on its shell, asleep on what the old beans left behind. */
function giant(opened: boolean): Model {
  const g = new THREE.Group();
  const gold = [0xf0b429, 0xffd75e, 0xd98a1e];
  for (let k = 0; k < (opened ? 4 : 14); k++) {
    const a = k * 2.4, d = 0.42 + ((k * 5) % 7) * 0.025;
    put(g, k % 4 === 0 ? box(0.1, 0.08, 0.08) : cyl(0.035, 0.035, 0.015, 10), k % 4 === 0 ? 0x3f8fd0 : gold[k % 3], Math.cos(a) * d, 0.01, Math.sin(a) * d * 0.85 + 0.05, a, k % 4 === 0 ? 0 : 0.2);
  }
  if (opened) {
    // the hollow where it slept
    put(g, geo('hollow', () => new THREE.TorusGeometry(0.34, 0.06, 6, 20).rotateX(Math.PI / 2)), 0xa08a5a, 0, 0.0, 0);
    return { g };
  }
  const body = new THREE.Group();
  g.add(body);
  const skin = 0xc9b28a;
  put(body, ball(0.2, 2.1, 0.5, 1), skin, 0.06, 0.07, 0.05);
  put(body, ball(0.15, 1.15, 0.85, 1), skin, 0.44, 0.13, 0.1);
  // eyes shut on their stalks, hanging down
  for (const k of [-1, 1]) {
    put(body, cyl(0.02, 0.026, 0.14, 6), skin, 0.5, 0.2, 0.1 + k * 0.07, 0, -0.7);
    put(body, ball(0.036), 0xe6d5b0, 0.6, 0.3, 0.1 + k * 0.07);
    put(body, box(0.01, 0.006, 0.05), 0x4a3a34, 0.634, 0.297, 0.1 + k * 0.07);
  }
  const shell = moving(new THREE.Group());
  shell.position.set(-0.1, 0.36, 0);
  body.add(shell);
  put(shell, ball(0.36, 1, 1, 0.62), 0xa86f4a, 0, 0, 0);
  [[0.29, 0.085, 0], [0.18, 0.07, 0.07], [0.08, 0.055, 0.12]].forEach(([r, w, z], k) => {
    for (const side of [1, -1]) put(shell, geo(`coil${k}`, () => new THREE.TorusGeometry(r, w, 8, 26)), k % 2 ? 0xe0a46a : 0xc98552, 0.03 * k, 0, side * (0.1 + z));
  });
  put(shell, ball(0.2, 1.4, 0.35, 1), MOSS, -0.03, 0.32, 0);
  for (const [x, z] of [[-0.12, 0.05], [0.1, -0.06]]) {
    put(shell, cyl(0.012, 0.018, 0.12, 5), WOOD, x, 0.36, z);
    put(shell, ball(0.07), 0x4f9f48, x, 0.5, z);
  }
  // it snores: rings of breath
  const snore = [0, 1, 2].map(() => {
    const m = mesh(ball(0.05), ownToon(0xffffff, { transparent: true, opacity: 0.7 }));
    m.castShadow = false;
    g.add(moving(m));
    return m;
  });
  return { g, move: (time) => {
    const b = Math.sin(time * 1.3);
    shell.scale.set(1 + b * 0.02, 1 + b * 0.035, 1 + b * 0.02);
    snore.forEach((m, k) => {
      const f = (time * 0.28 + k / 3) % 1;
      m.position.set(0.66 + f * 0.16, 0.22 + f * 0.55, 0.12);
      m.scale.setScalar(0.4 + f * 1.2);
      (m.material as THREE.MeshToonMaterial).opacity = 0.75 * (1 - f);
    });
  } };
}

const FINDS: Record<FindKind, (opened: boolean) => Model> = { library, store, tower, camp, beetles, den: giant };

// ---------------------------------------------------------------- the great places

function great(id: PlaceId): Model {
  const g = new THREE.Group(), life: Model['life'] = [];
  /** A part that is bright while the planet is well. */
  const live = (geom: THREE.BufferGeometry, color: number, x: number, y: number, z: number, opts: THREE.MeshToonMaterialParameters = {}): THREE.Mesh => {
    const m = ownToon(color, opts);
    life.push({ m, well: new THREE.Color(color) });
    const o = moving(mesh(geom, m, x, y, z));
    g.add(o);
    return o;
  };
  switch (id) {
    case 'oldtree': {
      put(g, cyl(0.13, 0.24, 0.5, 9), 0x7a5536, 0, 0, 0);
      for (let k = 0; k < 6; k++) put(g, geo('root', () => new THREE.ConeGeometry(0.06, 0.4, 5).rotateZ(-Math.PI / 2).translate(0.3, 0.03, 0)), 0x6b4a2e, 0, 0, 0, k * 1.05 + 0.3);
      for (const [a, t] of [[0.4, 0.8], [2.5, 0.9], [4.4, 0.7]]) put(g, cyl(0.03, 0.07, 0.42, 6), 0x7a5536, Math.cos(a) * 0.05, 0.38, Math.sin(a) * 0.05, a, 0, t);
      const crown = [[0, 0.92, 0, 0.34], [-0.34, 0.74, 0.08, 0.27], [0.34, 0.76, 0.04, 0.28], [0.05, 0.72, 0.32, 0.25], [-0.05, 0.76, -0.3, 0.27], [-0.2, 0.98, 0.16, 0.2], [0.22, 1.0, -0.08, 0.2]];
      const parts = crown.map(([x, y, z, r], k) => live(ball(r, 1, 0.8, 1), [0x5fb54a, 0x4f9f48, 0x74c95a][k % 3], x, y, z));
      // lights among the leaves
      const lights = Array.from({ length: 10 }, (_, k) => live(ball(0.026), 0xffe07a, Math.cos(k * 2.4) * (0.3 + (k % 3) * 0.09), 0.66 + (k % 5) * 0.09, Math.sin(k * 2.4) * (0.3 + (k % 3) * 0.09), { emissive: 0x806000 }));
      return { g, life, move: (time) => {
        parts.forEach((p, k) => { p.position.x = crown[k][0] + Math.sin(time * 0.8 + k) * 0.012; });
        lights.forEach((l, k) => l.scale.setScalar(0.7 + Math.max(0, Math.sin(time * 1.5 + k * 1.7)) * 0.8));
      } };
    }
    case 'springs': {
      // terraces of warm water, one spilling into the next
      const steps = [[-0.12, 0.34, -0.26, 0.3], [0.2, 0.2, -0.04, 0.27], [-0.16, 0.1, 0.24, 0.3]];
      for (const [x, y, z, r] of steps) {
        put(g, cyl(r, r + 0.07, y, 16), 0xf3e9da, x, 0, z);
        put(g, geo(`rim${r}`, () => new THREE.TorusGeometry(r - 0.015, 0.028, 6, 24).rotateX(Math.PI / 2)), 0xffffff, x, y, z);
        const w = live(geo(`pool${r}`, () => new THREE.CylinderGeometry(r - 0.02, r - 0.02, 0.012, 20)), 0x35c4c9, x, y + 0.006, z, { emissive: 0x0a4a50 });
        w.castShadow = false;
      }
      const steam = Array.from({ length: 6 }, (_, k) => {
        const m = mesh(ball(0.07), ownToon(0xffffff, { transparent: true, opacity: 0.5 }));
        m.castShadow = false;
        g.add(moving(m));
        return { m, s: steps[k % 3], off: k / 6 };
      });
      return { g, life, move: (time) => steam.forEach(({ m, s, off }, k) => {
        const f = (time * 0.18 + off) % 1;
        m.position.set(s[0] + Math.sin(time * 0.7 + k) * 0.08, s[1] + 0.05 + f * 0.6, s[2]);
        m.scale.setScalar(0.5 + f * 1.4);
        (m.material as THREE.MeshToonMaterial).opacity = 0.5 * Math.sin(f * Math.PI);
      }) };
    }
    case 'crystals': {
      const all: THREE.Mesh[] = [];
      const spike = geo('spike', () => {
        const s = new THREE.CylinderGeometry(0.09, 0.11, 0.7, 6).translate(0, 0.35, 0).toNonIndexed();
        const t = new THREE.ConeGeometry(0.09, 0.2, 6).translate(0, 0.8, 0).toNonIndexed();
        const out = new THREE.BufferGeometry();
        for (const n of ['position', 'normal']) out.setAttribute(n, new THREE.Float32BufferAttribute([...s.getAttribute(n).array, ...t.getAttribute(n).array], 3));
        return out;
      });
      for (const [x, z, s, rx, rz, c] of [
        [0, -0.05, 1, 0, 0.05, 0x9b7bf0], [-0.24, 0.02, 0.72, 0, 0.42, 0x6fb7ff], [0.24, 0, 0.78, 0, -0.38, 0xc58bff],
        [0.05, 0.24, 0.5, 0.5, -0.1, 0x8fd8ff], [-0.12, -0.28, 0.6, -0.4, 0.2, 0xb79bff], [0.36, 0.24, 0.34, 0.3, -0.5, 0x6fb7ff], [-0.4, 0.24, 0.36, 0.3, 0.5, 0xc58bff],
      ]) {
        const m = live(spike, c, x, 0, z, { emissive: new THREE.Color(c).multiplyScalar(0.25) });
        m.scale.set(s * 1.05, s, s * 1.05);
        m.rotation.set(rx, 0, rz);
        all.push(m);
      }
      for (const [x, z] of [[-0.3, -0.2], [0.42, -0.14], [0.14, 0.42]]) put(g, rock(0.09), 0x7a7288, x, 0.03, z);
      return { g, life, move: (time) => all.forEach((m, k) => (m.material as THREE.MeshToonMaterial).emissiveIntensity = 0.8 + Math.sin(time * 1.4 + k * 1.3) * 0.7) };
    }
    case 'stones': {
      put(g, geo('ringGround', () => new THREE.CylinderGeometry(0.62, 0.64, 0.02, 24)), 0x9bbf6a, 0, 0, 0);
      const marks: THREE.Mesh[] = [];
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * Math.PI * 2 + 0.2, h = 0.42 + ((k * 3) % 4) * 0.07;
        const s = new THREE.Group();
        s.position.set(Math.cos(a) * 0.48, 0, Math.sin(a) * 0.48);
        s.rotation.set(0, -a + Math.PI / 2, (k % 3 - 1) * 0.06);
        put(s, box(0.17, h, 0.1), k % 2 ? STONE : DARK, 0, 0, 0);
        put(s, ball(0.09, 1, 0.35, 0.6), MOSS, 0, h, 0);
        g.add(s);
        // a carved ring on the side you see, which lights up when it sings
        const m = live(geo('mark', () => new THREE.TorusGeometry(0.04, 0.013, 6, 14)), 0x4ff0d0, Math.cos(a) * 0.48, h * 0.62, Math.sin(a) * 0.48 + 0.075, { emissive: 0x1a7060 });
        marks.push(m);
      }
      put(g, cyl(0.16, 0.19, 0.1, 10), STONE, 0, 0, 0);
      return { g, life, move: (time) => marks.forEach((m, k) => {
        const on = Math.max(0, Math.sin(time * 1.2 - k * 0.9));
        (m.material as THREE.MeshToonMaterial).emissiveIntensity = 0.3 + on * 1.6;
        m.scale.setScalar(1 + on * 0.25);
      }) };
    }
    case 'arch': {
      // a red bridge of rock the wind has cut, with bands of colour
      const N = 11, cols = [0xd9774a, 0xe89a62, 0xc9603a, 0xf0b57c];
      for (let k = 0; k < N; k++) {
        const a = (k / (N - 1)) * Math.PI, thick = 0.13 + Math.abs(Math.cos(a)) * 0.07;
        const m = live(rock(0.16), cols[k % 4], -Math.cos(a) * 0.46, 0.04 + Math.sin(a) * 0.68, 0);
        m.scale.set(thick * 7, thick * 6.4, thick * 8);
        m.rotation.set(k, k * 0.7, k * 0.4);
      }
      put(g, rock(0.12), 0xc9603a, 0.3, 0.05, 0.36);
      put(g, rock(0.09), 0xe89a62, -0.28, 0.04, 0.34);
      put(g, geo('archTuft', () => new THREE.ConeGeometry(0.03, 0.14, 5).translate(0, 0.07, 0)), 0x8fce5a, 0.1, 0, 0.2);
      return { g, life };
    }
  }
}

/** They are drawn a little bigger than their model, and at the back of their tile (beans stand in front). */
const SCALE = 1.25, BACK = new THREE.Vector3(0, 0, -0.12);
const GREY = new THREE.Color(0x9a958c), C = new THREE.Color();
const GLINT = (): THREE.BufferGeometry => geo('glint', () => new THREE.OctahedronGeometry(0.07, 0).scale(0.7, 1.25, 0.7));

/** Everything there is to find on this map. */
export class Finds {
  readonly group = new THREE.Group();
  private s: GameState | null = null;
  private readonly shown = new Map<number, { key: string; m: Model; glint: THREE.Mesh | null }>();
  private sick = 0;

  /** Brings the models up to date with the game: new ones, opened ones, and only those on land you have seen. */
  show(s: GameState, board: Board): void {
    if (this.s !== s) this.clear();
    this.s = s;
    const seen = s.players[0].seen, towns = new Set(s.cities.map((c) => c.at));
    const want = new Map<number, { key: string; make: () => Model; fresh: boolean }>();
    for (const f of s.finds ?? []) {
      const opened = f.by >= 0;
      want.set(f.at, { key: `${f.kind}${opened}`, make: () => FINDS[f.kind](opened), fresh: !opened });
    }
    for (const g of s.sights ?? []) want.set(g.at, { key: g.id, make: () => great(g.id), fresh: false });
    for (const [at, w] of want) {
      const old = this.shown.get(at);
      if (old && old.key !== w.key) this.drop(at);
      if (!this.shown.has(at) && seen[at]) {
        const m = w.make();
        bake(m.g);
        let glint: THREE.Mesh | null = null;
        if (w.fresh) {
          glint = mesh(GLINT(), toon(0xffe07a, { emissive: 0xa07800 }), 0.42, 0.9, 0);
          glint.castShadow = false;
          m.g.add(glint);
        }
        this.group.add(m.g);
        this.shown.set(at, { key: w.key, m, glint });
      }
      const now = this.shown.get(at);
      if (now) {
        now.m.g.position.copy(board.top(at)).add(BACK);
        now.m.g.scale.setScalar(SCALE);
        // a city that grew up on an old ruin has built over it
        now.m.g.visible = !!seen[at] && !towns.has(at);
      }
    }
    for (const at of [...this.shown.keys()]) if (!want.has(at)) this.drop(at);
  }

  private drop(at: number): void {
    const o = this.shown.get(at);
    if (!o) return;
    this.group.remove(o.m.g);
    // (shapes and shared colours are kept; only a model's own materials go)
    for (const l of o.m.life ?? []) l.m.dispose();
    o.m.g.traverse((x) => { if (x.userData.baked) (x as THREE.Mesh).geometry.dispose(); });
    this.shown.delete(at);
  }

  private clear(): void {
    for (const at of [...this.shown.keys()]) this.drop(at);
  }

  /** How many models stand on the board, and how many of them still glitter (for tests). */
  get counts(): { all: number; fresh: number } {
    const l = [...this.shown.values()];
    return { all: l.length, fresh: l.filter((o) => o.glint).length };
  }

  update(dt: number, time: number): void {
    const s = this.s;
    if (!s) return;
    // great places lose their colour together with their gift
    const to = s.health >= PLACE_HEALTH ? 0 : 0.75;
    this.sick += (to - this.sick) * Math.min(1, dt * 0.8);
    for (const o of this.shown.values()) {
      o.m.move?.(time, dt);
      for (const l of o.m.life ?? []) l.m.color.copy(C.copy(l.well).lerp(GREY, this.sick));
      if (o.glint) {
        o.glint.rotation.y = time * 2.2;
        o.glint.position.y = 0.92 + Math.sin(time * 2.4) * 0.05;
      }
    }
  }
}

