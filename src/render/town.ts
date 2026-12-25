// A city on the board. It starts as three houses around a hall and grows with everything that happens to it: every size
// adds houses and builds the oldest ones higher, and every building and wonder is there to see. Where things stand is
// in townplan.ts; a big town covers its tile and spills over onto the land around it.

import * as THREE from 'three';
import type { City, GameState } from '../rules/state';
import { bake, moving, unbake } from './bake';
import type { Board } from './board';
import { geo, mesh, shade, toon, toonRamp } from './look';
import { groundKey, housesOf, LOTS, storeys, townGround, type LotKind, type Plot, type TownGround } from './townplan';

/** What a city shows besides its buildings and wonders: its people's planet projects, and whether a World Garden here
 * is in bloom (the planet is well) or still waits in bud. */
export interface CityLook {
  roofs?: boolean;
  catchers?: boolean;
  bloom?: boolean;
}

const box = (w: number, h: number, d: number): THREE.BufferGeometry => geo(`tb${w}|${h}|${d}`, () => new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0));
const cyl = (a: number, b: number, h: number, n = 8): THREE.BufferGeometry => geo(`tc${a}|${b}|${h}|${n}`, () => new THREE.CylinderGeometry(a, b, h, n).translate(0, h / 2, 0));
const cone = (r: number, h: number, n = 8): THREE.BufferGeometry => geo(`tk${r}|${h}|${n}`, () => new THREE.ConeGeometry(r, h, n).translate(0, h / 2, 0));
const ball = (r: number, sy = 1): THREE.BufferGeometry => geo(`ts${r}|${sy}`, () => new THREE.SphereGeometry(r, 10, 8).scale(1, sy, 1));
/** Half a ball, standing on its flat side. */
const dome = (r: number, sy = 1): THREE.BufferGeometry => geo(`td${r}|${sy}`, () => new THREE.SphereGeometry(r, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, sy, 1));
/** A four-sided roof over a square house. */
const hip = (w: number, h: number): THREE.BufferGeometry => geo(`th${w}|${h}`, () => new THREE.ConeGeometry(w * 0.8, h, 4).rotateY(Math.PI / 4).translate(0, h / 2, 0));
/** A ridged roof, along x. */
const ridge = (w: number, h: number, d: number): THREE.BufferGeometry => geo(`tr${w}|${h}|${d}`, () => {
  const s = new THREE.Shape([new THREE.Vector2(-d / 2, 0), new THREE.Vector2(d / 2, 0), new THREE.Vector2(0, h)]);
  return new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: false }).translate(0, 0, -w / 2).rotateY(Math.PI / 2);
});

const put = (g: THREE.Object3D, geom: THREE.BufferGeometry, color: number, x = 0, y = 0, z = 0, ry = 0): THREE.Mesh => {
  const m = mesh(geom, toon(color), x, y, z);
  m.rotation.y = ry;
  g.add(m);
  return m;
};

const WALLS = [0xfaf3e3, 0xf3e4c6, 0xf7ead6, 0xe9dcc4], DOOR = 0x7a5536, STONE = 0xc4b8a4, DARK = 0x9a8f80, WINDOW = 0x5b7f9c, PAVED = 0xd8cbb0, PLANK = 0xa9794a;

const dice = (p: Plot, k: number): number => {
  const v = Math.sin((Math.round(p.x * 50) * 13 + Math.round(p.z * 50) * 57 + k) * 12.9898) * 43758.5453;
  return v - Math.floor(v);
};

/** What moves in a town. */
interface Works {
  smoke: { m: THREE.Mesh; x: number; y: number; z: number; lift: number }[];
  spin: { o: THREE.Object3D; v: number }[];
}

/** A house: `high` storeys, in one of three shapes, so that no two streets look the same. */
function house(p: Plot, roofColor: number, high: number, panels: boolean): THREE.Group {
  const g = new THREE.Group(), kind = Math.floor(dice(p, 1) * 5), wall = WALLS[Math.floor(dice(p, 2) * WALLS.length)];
  const roof = shade(roofColor, 0.72 + dice(p, 3) * 0.3);
  if (high === 3) {
    // a town house: narrow, tall, with a chimney
    put(g, box(0.19, 0.4, 0.17), wall);
    put(g, box(0.205, 0.02, 0.185), roof, 0, 0.17, 0);
    put(g, ridge(0.21, 0.13, 0.2), roof, 0, 0.4, 0);
    put(g, box(0.035, 0.12, 0.035), 0x9b5a45, 0.055, 0.44, -0.04);
    for (const y of [0.23, 0.32]) for (const x of [-0.045, 0.045]) put(g, box(0.035, 0.045, 0.006), WINDOW, x, y, 0.086);
    put(g, box(0.05, 0.09, 0.008), DOOR, 0, 0, 0.086);
    put(g, box(0.17, 0.012, 0.05), 0xffe9a8, 0, 0.115, 0.1);
    if (panels) solar(g, 0.445, 0.06, 0.1);
  } else if (kind === 0 && high === 1) {
    // a round hut
    put(g, cyl(0.095, 0.1, 0.13, 10), wall);
    put(g, cone(0.14, 0.15, 10), roof, 0, 0.13, 0);
    put(g, box(0.05, 0.08, 0.02), DOOR, 0, 0, 0.092);
    if (panels) solar(g, 0.19, 0.075, 0.07);
  } else if (kind <= 2) {
    // a long house
    const top = high === 2 ? 0.25 : 0.14;
    put(g, box(0.22, top, 0.16), wall);
    put(g, ridge(0.25, 0.11, 0.2), roof, 0, top, 0);
    put(g, box(0.05, 0.085, 0.008), DOOR, -0.05, 0, 0.081);
    put(g, box(0.04, 0.04, 0.006), WINDOW, 0.05, 0.05, 0.081);
    if (high === 2) for (const x of [-0.05, 0.05]) put(g, box(0.04, 0.045, 0.006), WINDOW, x, 0.165, 0.081);
    if (panels) solar(g, top + 0.045, 0.062, 0.12);
  } else {
    const top = high === 2 ? 0.27 : 0.16;
    put(g, box(0.18, top, 0.18), wall);
    put(g, hip(0.19, 0.14), roof, 0, top, 0);
    put(g, box(0.055, 0.09, 0.008), DOOR, 0, 0, 0.09);
    if (high === 2) {
      put(g, box(0.195, 0.014, 0.195), roof, 0, 0.135, 0);
      for (const x of [-0.045, 0.045]) put(g, box(0.035, 0.045, 0.006), WINDOW, x, 0.18, 0.09);
    }
    if (panels) solar(g, top + 0.055, 0.075, 0.09);
  }
  g.rotation.y = Math.atan2(p.x, p.z) * 0.35 + (dice(p, 4) - 0.5) * 0.5;
  return g;
}

/** Sun panels on the front of a roof (Sun Roofs). */
function solar(g: THREE.Object3D, y: number, z: number, w: number): void {
  put(g, geo(`solar${w}`, () => new THREE.BoxGeometry(w, 0.01, 0.075).rotateX(0.83)), 0x2f4f8f, 0, y + 0.012, z);
}

function smoking(g: THREE.Group, works: Works, x: number, y: number, z: number, n: number, color: number, size: number): void {
  const mat = new THREE.MeshToonMaterial({ color, gradientMap: toonRamp(), transparent: true, opacity: 0.8, depthWrite: false });
  for (let k = 0; k < n; k++) {
    const m = moving(new THREE.Mesh(geo('smoke', () => new THREE.IcosahedronGeometry(0.05, 0)), mat.clone()));
    m.scale.setScalar(size);
    g.add(m);
    works.smoke.push({ m, x, y, z, lift: k / n });
  }
  mat.dispose();
}

/** A building or wonder, on its lot. */
function building(kind: LotKind, works: Works, look: CityLook, retired: boolean): THREE.Group {
  const g = new THREE.Group();
  switch (kind) {
    case 'granary':
      // two round stores with straw hats, and sacks at the door
      put(g, cyl(0.1, 0.095, 0.24, 12), 0xe8c98a, -0.05, 0.03, -0.03);
      put(g, cyl(0.105, 0.105, 0.02, 12), 0xb98a4a, -0.05, 0.14, -0.03);
      put(g, cone(0.14, 0.13, 12), 0xd9a441, -0.05, 0.27, -0.03);
      put(g, cyl(0.065, 0.06, 0.15, 10), 0xe8c98a, 0.1, 0.03, 0.04);
      put(g, cone(0.095, 0.1, 10), 0xd9a441, 0.1, 0.18, 0.04);
      put(g, box(0.3, 0.03, 0.24), PLANK);
      put(g, box(0.05, 0.08, 0.02), DOOR, -0.05, 0.03, 0.065);
      put(g, ball(0.028, 1.2), 0xf0e2c0, 0.02, 0.055, 0.09);
      put(g, ball(0.028, 1.2), 0xe6d3a6, -0.11, 0.055, 0.09);
      break;
    case 'workshop': {
      // a shed with an open front, a sign with a hammer, and a pile of planks
      put(g, box(0.26, 0.16, 0.17), 0xb98556, 0, 0, -0.03);
      put(g, box(0.15, 0.11, 0.02), 0x4a3526, -0.03, 0, 0.05);
      put(g, ridge(0.3, 0.1, 0.23), 0x8a4f36, 0, 0.16, -0.03);
      put(g, box(0.05, 0.22, 0.05), 0x9b5a45, 0.09, 0.12, -0.06);
      for (let k = 0; k < 3; k++) put(g, box(0.13, 0.02, 0.035), k % 2 ? 0xd9ae72 : 0xc99657, 0.09, k * 0.02, 0.11, 0.1 * k);
      put(g, box(0.05, 0.035, 0.03), 0x5f6670, -0.08, 0.05, 0.1);
      put(g, box(0.025, 0.05, 0.025), 0x5f6670, -0.08, 0, 0.1);
      smoking(g, works, 0.09, 0.34, -0.06, 1, 0xe4e0da, 0.5);
      break;
    }
    case 'library': {
      // columns, a dome, and an open book over the door
      put(g, box(0.34, 0.03, 0.26), STONE);
      put(g, box(0.3, 0.02, 0.22), 0xd8cdb9, 0, 0.03, 0);
      put(g, box(0.26, 0.15, 0.14), 0xf3ead6, 0, 0.05, -0.03);
      for (let k = 0; k < 4; k++) put(g, cyl(0.014, 0.016, 0.15, 7), 0xfffaf0, -0.105 + k * 0.07, 0.05, 0.08);
      put(g, ridge(0.29, 0.07, 0.24), 0x4f7fa8, 0, 0.2, 0);
      put(g, dome(0.075), 0x5f97c4, 0, 0.23, -0.03);
      const l = put(g, box(0.05, 0.008, 0.04), 0xffffff, -0.024, 0.3, -0.03), r = put(g, box(0.05, 0.008, 0.04), 0xffffff, 0.024, 0.3, -0.03);
      l.rotation.z = -0.35;
      r.rotation.z = 0.35;
      break;
    }
    case 'factory': {
      put(g, box(0.3, 0.17, 0.21), retired ? 0xa39b92 : 0x8a7f78);
      // a saw-tooth roof
      for (let k = 0; k < 3; k++) put(g, geo('tooth', () => new THREE.CylinderGeometry(0.05, 0.05, 0.2, 3).rotateX(Math.PI / 2).translate(0, 0.19, 0)), 0x5e5650, -0.09 + k * 0.09);
      for (let k = 0; k < 3; k++) put(g, box(0.05, 0.05, 0.006), retired ? 0x6f7f80 : 0xffd97a, -0.09 + k * 0.09, 0.07, 0.106);
      put(g, cyl(0.035, 0.045, 0.5), 0x9b5a45, 0.08, 0, -0.05);
      if (retired) {
        // ivy climbs the cold chimney, and a little tree grows from its top
        for (const [y, r] of [[0.1, 0.05], [0.24, 0.042], [0.38, 0.036]]) put(g, geo(`ivy${r}`, () => new THREE.IcosahedronGeometry(r, 0)), 0x4fae4a, 0.08 + r * 0.5, y, -0.05 + r * 0.4);
        put(g, ball(0.05), 0x3fae55, 0.08, 0.54, -0.05);
      } else {
        // Smoke Catchers: a white filter on the chimney top, and less, paler smoke
        if (look.catchers) put(g, cyl(0.05, 0.05, 0.05, 10), 0xeef6f8, 0.08, 0.48, -0.05);
        smoking(g, works, 0.08, 0.42, -0.05, look.catchers ? 2 : 4, look.catchers ? 0xd9dcda : 0x8d8a86, 1);
      }
      break;
    }
    case 'windsun': {
      put(g, cyl(0.014, 0.022, 0.62, 6), 0xf4f4f0, 0.02, 0, -0.06);
      const hub = moving(new THREE.Group());
      hub.position.set(0.02, 0.62, -0.03);
      for (let k = 0; k < 3; k++) {
        const b = put(hub, box(0.03, 0.24, 0.01), 0xffffff);
        b.rotation.z = (k * Math.PI * 2) / 3;
      }
      put(hub, ball(0.03), 0xffd23f);
      g.add(hub);
      works.spin.push({ o: hub, v: 1.6 });
      for (const x of [-0.09, 0.1]) {
        const p = put(g, box(0.16, 0.012, 0.11), 0x2f4f8f, x, 0.07, 0.08);
        p.rotation.x = 0.5;
        put(g, box(0.02, 0.06, 0.02), 0xb8bcc0, x, 0, 0.07);
      }
      break;
    }
    case 'park':
      put(g, cyl(0.19, 0.19, 0.025, 12), 0x6fcf5d);
      put(g, cyl(0.065, 0.065, 0.03, 12), 0x5ec8ea, 0.06, 0, 0.07);
      for (const [x, z, k] of [[-0.08, -0.06, 1.15], [0.07, -0.07, 0.95], [-0.08, 0.08, 0.7]]) {
        put(g, cyl(0.012, 0.016, 0.1, 5), DOOR, x, 0.02, z);
        const top = put(g, ball(0.065), 0x3fae55, x, 0.1 * k + 0.05, z);
        top.scale.setScalar(k);
      }
      for (let k = 0; k < 7; k++) put(g, geo('parkFlower', () => new THREE.SphereGeometry(0.014, 6, 4)), [0xff7eb6, 0xffd23f, 0xffffff][k % 3], Math.cos(k * 0.9) * 0.165, 0.04, Math.sin(k * 0.9) * 0.165);
      break;
    case 'recycler': {
      // a green hall with a belt, and a bin of each colour
      put(g, box(0.18, 0.13, 0.13), 0x3ddc97, -0.04, 0, -0.05);
      put(g, dome(0.09, 0.8), 0x1f9e68, -0.04, 0.12, -0.05);
      [0xffc93c, 0x4cc9f0, 0xff7a59].forEach((c, k) => {
        put(g, cyl(0.035, 0.03, 0.07, 8), c, -0.1 + k * 0.09, 0, 0.09);
        put(g, cyl(0.037, 0.037, 0.012, 8), 0xffffff, -0.1 + k * 0.09, 0.07, 0.09);
      });
      const ring = moving(new THREE.Group());
      ring.position.set(-0.04, 0.27, -0.05);
      put(ring, geo('loop', () => new THREE.TorusGeometry(0.05, 0.013, 6, 14, Math.PI * 1.6)), 0xffffff);
      g.add(ring);
      works.spin.push({ o: ring, v: -0.7 });
      break;
    }
    case 'pod':
      // a stepped stone pod, with a green bean on top
      for (let k = 0; k < 4; k++) put(g, box(0.36 - k * 0.08, 0.085, 0.36 - k * 0.08), k % 2 ? 0xe3cf9c : 0xd6bf86, 0, k * 0.085, 0);
      put(g, geo('podBean', () => new THREE.CapsuleGeometry(0.045, 0.08, 4, 8).rotateZ(Math.PI / 2)), 0x7cc95a, 0, 0.385, 0);
      break;
    case 'lantern':
      put(g, cyl(0.08, 0.12, 0.58), 0xf4ede0);
      put(g, cyl(0.093, 0.1, 0.06), 0xd9534f, 0, 0.18, 0);
      put(g, cyl(0.086, 0.092, 0.06), 0xd9534f, 0, 0.4, 0);
      put(g, cyl(0.1, 0.1, 0.02), DARK, 0, 0.57, 0);
      g.add(moving(mesh(ball(0.065), toon(0xffe27a, { emissive: 0xc89a10 }), 0, 0.65, 0)));
      put(g, cone(0.095, 0.09), 0xd9534f, 0, 0.7, 0);
      break;
    case 'storytree':
      put(g, cyl(0.045, 0.075, 0.36, 7), DOOR);
      for (const [x, y, z, r] of [[0, 0.47, 0, 0.19], [-0.13, 0.38, 0.05, 0.12], [0.13, 0.4, -0.02, 0.13]]) put(g, geo(`stTop${r}`, () => new THREE.IcosahedronGeometry(r, 1)), 0xf2b632, x, y, z);
      // a ring of seats around it
      for (let k = 0; k < 5; k++) put(g, cyl(0.025, 0.025, 0.035, 7), 0xb98556, Math.sin(k * 0.7 - 1.4) * 0.17, 0, Math.cos(k * 0.7 - 1.4) * 0.17);
      break;
    case 'clockwork': {
      put(g, box(0.32, 0.2, 0.2), 0xb07a4a, 0, 0, -0.03);
      put(g, ridge(0.35, 0.09, 0.24), 0x7c4f2e, 0, 0.2, -0.03);
      const gear = (x: number, y: number, k: number, v: number): void => {
        const o = moving(new THREE.Group());
        o.position.set(x, y, 0.1);
        o.scale.setScalar(k);
        put(o, geo('gear', () => new THREE.TorusGeometry(0.07, 0.022, 6, 12)), 0xd8a640);
        for (let j = 0; j < 8; j++) {
          const a = (j / 8) * Math.PI * 2, t = put(o, geo('gearTooth', () => new THREE.BoxGeometry(0.03, 0.03, 0.03)), 0xd8a640, Math.cos(a) * 0.1, Math.sin(a) * 0.1, 0);
          t.rotation.z = a;
        }
        g.add(o);
        works.spin.push({ o, v });
      };
      gear(-0.06, 0.13, 1, -0.8);
      gear(0.09, 0.1, 0.65, 1.25);
      break;
    }
    case 'vault':
      put(g, dome(0.18, 0.9), 0x9aa5ad);
      put(g, box(0.11, 0.11, 0.05), 0xb8c4cc, 0, 0, 0.15);
      put(g, box(0.07, 0.08, 0.02), 0x5fb3d9, 0, 0, 0.172);
      put(g, cone(0.035, 0.11, 6), 0x3fae55, 0, 0.15, 0);
      break;
  }
  return g;
}

/** Corner of the wall, from the middle. */
const WALL_R = 0.93;

export class CityView {
  readonly group = new THREE.Group();
  private readonly flag: THREE.Mesh;
  private readonly hall = new THREE.Group();
  /** Everything built, as one mesh, and what moves in it. */
  private town = new THREE.Group();
  private works: Works = { smoke: [], spin: [] };
  private ground: TownGround | null = null;
  private groundKey = '';
  private key = '';
  /** What stands now (to tell what is new), and new things on their way up. */
  private stood: Set<string> | null = null;
  private rising: { g: THREE.Group; t: number; works: Works }[] = [];
  /** The land the town covers: nothing else grows there. */
  spots: { x: number; z: number; r: number }[] = [];

  constructor(readonly id: number, private readonly color: number, capital: boolean) {
    put(this.hall, dome(0.22, 1.15), capital ? 0xfff1cf : 0xf2e6cc);
    put(this.hall, box(0.08, 0.12, 0.02), DOOR, 0, 0, 0.22);
    put(this.hall, ball(0.045), color, 0, 0.27, 0);
    // a little crown of stars on the hall for the first city
    if (capital) for (let k = 0; k < 3; k++) put(this.hall, geo('crownStar', () => new THREE.OctahedronGeometry(0.035)), 0xffd23f, -0.06 + k * 0.06, 0.32, 0);
    put(this.hall, cyl(0.012, 0.012, 0.5, 5), 0x6b4a2e, 0.12, 0.14, -0.1);
    this.flag = moving(mesh(geo('flag', () => new THREE.PlaneGeometry(0.2, 0.12).translate(0.1, 0, 0)), toon(color, { side: THREE.DoubleSide }), 0.12, 0.57, -0.1));
    this.hall.add(this.flag);
    this.hall.position.set(0, 0.06, -0.06);
    bake(this.hall);
    this.group.add(this.hall, this.town);
  }

  /** Shows the city as it is now. What is new since the last time rises out of the ground; true if anything did. */
  show(s: GameState, c: City, board: Board, look: CityLook): boolean {
    const land = groundKey(s, c);
    if (land !== this.groundKey) {
      this.groundKey = land;
      this.ground = townGround(s, c);
      this.key = '';
    }
    const key = [c.size, c.blds, c.wonders, c.retired, look.roofs, look.catchers, look.bloom].join('|');
    if (key === this.key) return false;
    this.key = key;
    return this.build(s, c, board, look);
  }

  private build(s: GameState, c: City, board: Board, look: CityLook): boolean {
    const plan = this.ground!, home = board.top(c.at), had = this.stood;
    const built = LOTS.filter((k) => (c.blds as string[]).includes(k) || (c.wonders as string[]).includes(k) || (k === 'factory' && c.retired));
    // (new things from last time that were still rising just stand there now)
    for (const r of this.rising) this.drop(r.g);
    this.rising = [];
    this.drop(this.town);
    this.town = new THREE.Group();
    this.works = { smoke: [], spin: [] };
    this.stood = new Set();
    this.spots = [{ x: 0, z: 0, r: 0.62 }];
    let news = false;

    const place = (id: string, p: Plot, make: (works: Works) => THREE.Group): void => {
      const fresh = !!had && !had.has(id), works: Works = fresh ? { smoke: [], spin: [] } : this.works;
      this.stood!.add(id);
      this.spots.push({ x: p.x, z: p.z, r: p.r });
      const y = board.groundAt(p.tile, home.x + p.x, home.z + p.z) - home.y, flat = board.top(p.tile).y - home.y;
      const g = new THREE.Group(), what = make(works);
      g.position.set(p.x, y, p.z);
      if (p.wet) {
        // over the water: a deck on stilts
        put(g, box(p.r * 2.1, 0.02, p.r * 2.1), PLANK, 0, 0.09, 0);
        for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) put(g, cyl(0.014, 0.014, 0.3, 5), 0x6b4a2e, a * p.r * 0.85, -0.2, b * p.r * 0.85);
        what.position.y = 0.11;
      } else if (y - flat < 0.02) put(g, cyl(p.r + 0.07, p.r + 0.09, 0.018, 9), PAVED);
      g.add(what);
      if (!fresh) { this.town.add(g); return; }
      news = true;
      bake(g);
      g.scale.setScalar(0.01);
      this.group.add(g);
      this.rising.push({ g, t: -this.rising.length * 0.12, works });
    };

    // the square in front of the hall, wider in a bigger town
    const wide = Math.min(1.36, 1 + c.size * 0.06);
    const square = put(this.town, geo('plaza', () => new THREE.CylinderGeometry(0.62, 0.64, 0.05, 6).translate(0, 0.012, 0)), PAVED);
    square.scale.set(wide, 1, wide);
    const tall = Math.min(1.45, 1 + (c.size - 1) * 0.05);
    this.hall.scale.setScalar(tall);
    if (c.size >= 3) {
      // a well, and later a fountain
      const g = new THREE.Group();
      g.position.set(0.25, 0.035, 0.3);
      if (c.size < 8) {
        put(g, cyl(0.045, 0.05, 0.05, 9), STONE);
        for (const x of [-0.042, 0.042]) put(g, box(0.01, 0.13, 0.01), PLANK, x, 0, 0);
        put(g, ridge(0.12, 0.04, 0.09), shade(this.color, 0.85), 0, 0.12, 0);
      } else {
        put(g, cyl(0.09, 0.1, 0.04, 12), STONE);
        put(g, cyl(0.078, 0.078, 0.045, 12), 0x5ec8ea);
        put(g, cyl(0.02, 0.028, 0.13, 8), STONE);
        put(g, ball(0.035), 0xbdeeff, 0, 0.15, 0);
      }
      this.town.add(g);
    }
    if (c.size >= 5) {
      // market stalls
      for (const [x, stripe] of [[-0.27, 0xff7a59], ...(c.size >= 7 ? [[-0.42, 0x4cc9f0]] : [])]) {
        const g = new THREE.Group();
        g.position.set(x, 0.035, x === -0.27 ? 0.3 : 0.19);
        put(g, box(0.1, 0.045, 0.05), PLANK);
        for (const k of [-1, 1]) put(g, box(0.008, 0.1, 0.008), PLANK, k * 0.05, 0, 0);
        for (let k = 0; k < 4; k++) put(g, box(0.03, 0.012, 0.08), k % 2 ? 0xffffff : stripe, -0.045 + k * 0.03, 0.1, 0);
        for (let k = 0; k < 3; k++) put(g, ball(0.013), [0xffc93c, 0x7cc95a, 0xe0304a][k], -0.03 + k * 0.03, 0.053, 0.01);
        this.town.add(g);
      }
    }

    for (const kind of built) place(kind, plan.lots[kind], (works) => {
      const g = building(kind, works, look, c.retired && !c.blds.includes('factory'));
      g.scale.setScalar(plan.lots[kind].r / 0.19);
      return g;
    });
    const houses = housesOf(plan, c.size, built);
    houses.forEach((p, k) => {
      const high = p.wet ? 1 : storeys(c.size, k);
      place(`h${p.x.toFixed(2)},${p.z.toFixed(2)},${high}`, p, () => house(p, this.color, high, !!look.roofs));
    });
    if (c.blds.includes('walls')) {
      if (had && !had.has('walls')) news = true;
      this.stood.add('walls');
      const gates = new Set(plan.open);
      this.wall(s, c, gates);
    }
    if (c.wonders.includes('garden')) this.garden(look.bloom !== false);
    bake(this.town);
    this.group.add(this.town);
    return news;
  }

  /** A wall along the edge of the city's own tile, with a tower at each corner and a gate toward each open side. The
   * houses outside it are the newer part of the town. */
  private wall(s: GameState, c: City, open: Set<number>): void {
    const g = this.town, w = s.w, col = c.at % w, row = (c.at - col) / w, odd = row & 1;
    // the tiles beyond the six sides, from east, against the clock
    const beyond = [[row, col + 1], [row - 1, col + odd], [row - 1, col - 1 + odd], [row, col - 1], [row + 1, col - 1 + odd], [row + 1, col + odd]]
      .map(([r, q]) => (r < 0 || r >= s.h || q < 0 || q >= w ? -1 : r * w + q));
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3, side = new THREE.Group(), gate = open.has(beyond[k]);
      side.position.set(Math.cos(a) * WALL_R * 0.866, 0, -Math.sin(a) * WALL_R * 0.866);
      side.rotation.y = a + Math.PI / 2;
      const part = (x: number, len: number): void => {
        put(side, box(len, 0.13, 0.05), STONE, x, 0, 0);
        const n = Math.round(len / 0.08);
        for (let j = 0; j < n; j++) put(side, box(0.04, 0.035, 0.05), STONE, x - len / 2 + (j + 0.5) * (len / n), 0.13, 0);
      };
      if (gate) {
        part(-WALL_R / 4 - 0.055, WALL_R / 2 - 0.11);
        part(WALL_R / 4 + 0.055, WALL_R / 2 - 0.11);
        for (const x of [-0.12, 0.12]) put(side, box(0.05, 0.21, 0.075), DARK, x, 0, 0);
        put(side, box(0.29, 0.035, 0.06), DARK, 0, 0.2, 0);
      } else part(0, WALL_R);
      g.add(side);
      const b = a + Math.PI / 6, x = Math.cos(b) * WALL_R, z = -Math.sin(b) * WALL_R;
      put(g, cyl(0.06, 0.068, 0.23, 9), STONE, x, 0, z);
      put(g, cone(0.085, 0.11, 9), shade(this.color, 0.85), x, 0.23, z);
    }
  }

  /** The World Garden: flowers around the square, and up the hall; while the planet is not well, closed green buds. */
  private garden(bloom: boolean): void {
    const colors = bloom ? [0xff7eb6, 0xffd23f, 0xb48cff, 0xff8c42, 0x7ad3ff] : [0x7cc95a, 0x6fbf5a];
    const flower = geo(bloom ? 'gFlower' : 'gBud', () => new THREE.SphereGeometry(bloom ? 0.035 : 0.022, 7, 5));
    for (let k = 0; k < 30; k++) {
      const far = k % 3 !== 0, a = (k / 30) * Math.PI * 2 + 0.1, r = far ? 0.77 : 0.36;
      const x = Math.cos(a) * r, z = Math.sin(a) * r * (far ? 1 : 0.9) - (far ? 0 : 0.04);
      put(this.town, flower, colors[k % colors.length], x, bloom ? 0.1 : 0.085, z);
      put(this.town, cyl(0.006, 0.006, 0.07, 4), 0x3fae55, x, 0.02, z);
    }
  }

  /** Takes away a group, with the meshes and smoke made for it. */
  private drop(g: THREE.Group): void {
    unbake(g);
    g.traverse((o) => { if (o instanceof THREE.Mesh && (o.material as THREE.Material).transparent) (o.material as THREE.Material).dispose(); });
    g.removeFromParent();
  }

  dispose(): void {
    for (const r of this.rising) this.drop(r.g);
    this.drop(this.town);
    unbake(this.hall);
  }

  update(time: number, dt = 0): void {
    this.flag.rotation.y = Math.sin(time * 2.2 + this.id) * 0.25;
    this.run(this.works, time);
    for (const r of this.rising) {
      r.t = Math.min(1, r.t + dt / 0.55);
      // up, a little too far, and back
      const k = Math.max(0, r.t), up = 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2;
      r.g.scale.set(Math.max(0.01, 0.6 + 0.4 * up) * (k > 0 ? 1 : 0.01), Math.max(0.01, up), Math.max(0.01, 0.6 + 0.4 * up) * (k > 0 ? 1 : 0.01));
      this.run(r.works, time);
    }
  }

  private run(w: Works, time: number): void {
    for (const s of w.spin) s.o.rotation.z = time * s.v + this.id;
    // smoke puffs rise, grow, and fade, one after another
    for (const p of w.smoke) {
      const f = (time * 0.35 + p.lift + this.id * 0.13) % 1;
      p.m.position.set(p.x + f * 0.12, p.y + f * 0.42, p.z - f * 0.05);
      p.m.scale.setScalar(0.7 + f * 1.6);
      (p.m.material as THREE.MeshToonMaterial).opacity = 0.75 * (1 - f);
    }
  }
}
