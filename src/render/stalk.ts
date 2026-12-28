// The Great Beanstalks on the board (rules/stalk.ts): three stems wound around each other, leaves, a curled tip, a ring
// of cloud it grows through, the giant asleep on his cloud, the moon, and beans that climb. The whole stalk is made
// once; how much of it is drawn follows how far it has grown.

import * as THREE from 'three';
import type { GameState } from '../rules/state';
import { heightOf, HEIGHTS, MOON, type Stalk } from '../rules/stalk';
import type { Board } from './board';
import { geo, mesh, ownToon, shade, toon } from './look';

/** How high the tip stands (board units) at each of the four heights. */
const TOPS = [1.7, 4.3, 6.9, 9.6];
/** The height of the tip for this much growth. */
export function tipAt(grown: number): number {
  let from = 0, y = 0.35;
  for (let k = 0; k < 4; k++) {
    if (grown < HEIGHTS[k]) return y + ((grown - from) / (HEIGHTS[k] - from)) * (TOPS[k] - y);
    from = HEIGHTS[k];
    y = TOPS[k];
  }
  return y;
}
const TALL = TOPS[3], SEG = 120, RAD = 6;
/** The middle of the stalk at height y: it sways a little to and fro on its way up. */
const spine = (y: number, out = new THREE.Vector3()): THREE.Vector3 =>
  out.set(Math.sin(y * 0.75) * 0.13 * Math.min(1, y / 2), y, Math.cos(y * 0.6) * 0.1 * Math.min(1, y / 2) - 0.1);
const thick = (f: number): number => 0.105 * (1 - 0.55 * f);

class Strand extends THREE.Curve<THREE.Vector3> {
  constructor(private readonly turn: number) { super(); }
  override getPoint(u: number, out = new THREE.Vector3()): THREE.Vector3 {
    const y = u * TALL, a = this.turn + y * 1.9, r = thick(u) * 0.95;
    spine(y, out);
    return out.set(out.x + Math.cos(a) * r, y, out.z + Math.sin(a) * r);
  }
}
/** One stem, thinner toward the top. */
function strand(turn: number): THREE.BufferGeometry {
  const path = new Strand(turn), g = new THREE.TubeGeometry(path, SEG, 1, RAD, false);
  const p = g.attributes.position as THREE.BufferAttribute, c = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i <= SEG; i++) {
    path.getPointAt(i / SEG, c);
    for (let j = 0; j <= RAD; j++) {
      const k = i * (RAD + 1) + j;
      v.fromBufferAttribute(p, k).sub(c).multiplyScalar(thick(i / SEG) * 0.72).add(c);
      p.setXYZ(k, v.x, v.y, v.z);
    }
  }
  return g;
}
const LEAF = (): THREE.BufferGeometry => geo('stalkLeaf', () => {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.bezierCurveTo(0.3, 0.1, 0.36, 0.42, 0, 0.72);
  s.bezierCurveTo(-0.36, 0.42, -0.3, 0.1, 0, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.02, bevelEnabled: false, curveSegments: 6 }).rotateX(-Math.PI / 2).rotateY(Math.PI);
  // folded a little along the middle, and hanging at the tip
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let k = 0; k < p.count; k++) p.setY(k, p.getY(k) + Math.abs(p.getX(k)) * 0.45 - p.getZ(k) ** 2 * 0.35);
  g.computeVertexNormals();
  return g;
});
const PUFF = (): THREE.BufferGeometry => geo('stalkPuff', () => new THREE.SphereGeometry(1, 14, 10));

interface View {
  key: string;
  g: THREE.Group;
  stems: THREE.Mesh[];
  leaves: THREE.InstancedMesh;
  tip: THREE.Group;
  ring: THREE.Group;
  giant: THREE.Group;
  zzz: THREE.Mesh[];
  moon: THREE.Group;
  climbers: THREE.Group[];
  /** The tip's height as it is shown, and where it goes. */
  y: number;
  to: number;
  many: boolean;
}
const LEAVES_N = 34;
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), S = new THREE.Vector3();

export class Stalks {
  readonly group = new THREE.Group();
  private readonly views = new Map<number, View>();
  /** The ring of cloud: thick when you look up at it, thin from above, so it does not hide the tiles behind it. */
  private readonly mist = ownToon(0xffffff, { transparent: true, opacity: 0.4 });
  private thickness = 0.4;
  /** The last climb: beans run up in a row (the player won). */
  party = false;

  show(s: GameState, board: Board, snap = false): void {
    const seen = s.players[0].seen;
    const want = new Map((s.stalks ?? []).filter((k) => seen[s.cities.find((c) => c.id === k.city)!.at]).map((k) => [k.city, k]));
    for (const [id, v] of [...this.views]) if (want.get(id) === undefined || this.keyOf(want.get(id)!) !== v.key) this.drop(id);
    for (const [id, k] of want) {
      let v = this.views.get(id);
      if (!v) {
        v = this.make(k, s.players[k.owner].color);
        v.g.position.copy(board.top(s.cities.find((c) => c.id === id)!.at));
        this.group.add(v.g);
        this.views.set(id, v);
        v.y = snap ? tipAt(k.grown) : 0.05;
      }
      v.to = tipAt(k.grown);
      if (snap) v.y = v.to;
      const h = heightOf(k.grown);
      v.ring.visible = h >= 1;
      v.giant.visible = h >= 2;
      v.moon.visible = h >= 3;
      v.many = k.picks.includes('leaves');
      v.climbers.forEach((c, n) => { c.visible = h >= 1 && n < (k.picks.includes('open') ? 4 : 2) + (k.grown >= MOON ? 1 : 0); });
    }
  }

  private keyOf(k: Stalk): string { return `${k.owner}`; }

  private make(k: Stalk, color: number): View {
    const g = new THREE.Group();
    const greens = [0x5fae45, 0x74c455, 0x4c9a3e];
    const stems = [0, 1, 2].map((i) => {
      const m = new THREE.Mesh(geo(`stalk${i}`, () => strand((i * Math.PI * 2) / 3)).clone(), toon(greens[i]));
      m.castShadow = true;
      m.frustumCulled = false;
      g.add(m);
      return m;
    });
    const leaves = new THREE.InstancedMesh(LEAF(), toon(0x7fd05a, { side: THREE.DoubleSide }), LEAVES_N);
    leaves.castShadow = true;
    leaves.frustumCulled = false;
    g.add(leaves);
    // the tip: two small leaves and a curl
    const tip = new THREE.Group();
    const curl = new THREE.CatmullRomCurve3([[0, 0, 0], [0.02, 0.2, 0], [0.13, 0.34, 0], [0.25, 0.27, 0], [0.22, 0.16, 0], [0.14, 0.2, 0]].map(([x, y, z]) => new THREE.Vector3(x, y, z)));
    tip.add(mesh(geo('stalkCurl', () => new THREE.TubeGeometry(curl, 20, 0.045, 6)), toon(0x8fdc66)));
    for (const a of [0.4, 2.9]) {
      const l = mesh(LEAF(), toon(0x8fdc66, { side: THREE.DoubleSide }));
      l.scale.setScalar(0.42);
      l.rotation.set(-0.5, a, 0);
      tip.add(l);
    }
    g.add(tip);
    // the ring of cloud it grows through
    const ring = new THREE.Group(), white = toon(0xffffff), mist = this.mist;
    for (let n = 0; n < 9; n++) {
      const a = (n / 9) * Math.PI * 2, r = 0.62 + (n % 3) * 0.13, sz = 0.3 + ((n * 7) % 4) * 0.055;
      const p = new THREE.Mesh(PUFF(), mist);
      p.position.set(Math.cos(a) * r, Math.sin(n * 2.3) * 0.07, Math.sin(a) * r);
      p.scale.set(sz, sz * 0.62, sz);
      ring.add(p);
    }
    ring.position.copy(spine(3.35)).setY(3.35);
    g.add(ring);
    // the giant, asleep on his own cloud beside the stalk
    const giant = new THREE.Group(), skin = toon(0xb9a4e6), cap = toon(0x7058b8);
    for (let n = 0; n < 7; n++) {
      const p = new THREE.Mesh(PUFF(), white);
      p.position.set(-0.55 + n * 0.19, -0.24 + Math.sin(n * 1.9) * 0.05, Math.cos(n * 2.1) * 0.2);
      p.scale.set(0.34, 0.2, 0.32);
      giant.add(p);
    }
    const body = mesh(PUFF(), skin, 0.12, 0.08, 0);
    body.scale.set(0.42, 0.26, 0.27);
    const head = mesh(PUFF(), skin, -0.42, 0.12, 0.04);
    head.scale.setScalar(0.22);
    const hat = mesh(geo('stalkCap', () => new THREE.ConeGeometry(0.2, 0.42, 12).translate(0, 0.2, 0)), cap, -0.52, 0.2, 0.02);
    hat.rotation.z = 0.95;
    const nose = mesh(PUFF(), toon(0xe59bc0), -0.42, 0.12, 0.27);
    nose.scale.setScalar(0.055);
    giant.add(body, head, hat, nose);
    for (const x of [-0.5, -0.33]) {
      const eye = mesh(geo('stalkLid', () => new THREE.TorusGeometry(0.035, 0.011, 5, 8, Math.PI).rotateZ(Math.PI)), toon(0x2b2440), x, 0.17, 0.245);
      giant.add(eye);
    }
    const zzz = [0, 1, 2].map((n) => {
      const z = mesh(geo('stalkZ', () => {
        const s = new THREE.Shape([[-1, 1], [1, 1], [1, 0.6], [-0.2, -0.6], [1, -0.6], [1, -1], [-1, -1], [-1, -0.6], [0.2, 0.6], [-1, 0.6]].map(([x, y]) => new THREE.Vector2(x * 0.07, y * 0.07)));
        return new THREE.ExtrudeGeometry(s, { depth: 0.02, bevelEnabled: false });
      }), toon(0xffffff), 0, 0, 0);
      z.userData.n = n;
      z.castShadow = false;
      giant.add(z);
      return z;
    });
    giant.position.set(1.15, 5.75, 0.15);
    g.add(giant);
    // the moon, with a face, and small craters
    const moon = new THREE.Group(), pale = ownToon(0xfff3c4, { emissive: 0x6a5a20 });
    const ball = new THREE.Mesh(geo('stalkMoon', () => new THREE.SphereGeometry(1, 36, 24)), pale);
    ball.scale.setScalar(0.85);
    moon.add(ball);
    for (const [x, y, r] of [[0.45, 0.35, 0.14], [-0.5, 0.42, 0.1], [0.5, -0.35, 0.09], [-0.2, 0.66, 0.08]]) {
      const c = mesh(PUFF(), toon(0xe8d490), x, y, Math.sqrt(0.72 - x * x - y * y) - 0.02);
      c.scale.set(r, r, 0.05);
      c.castShadow = false;
      moon.add(c);
    }
    for (const x of [-0.2, 0.2]) {
      const e = mesh(PUFF(), toon(0x2b2440), x, 0.08, 0.8);
      e.scale.set(0.06, 0.085, 0.04);
      moon.add(e);
    }
    moon.add(mesh(geo('stalkSmile', () => new THREE.TorusGeometry(0.17, 0.024, 6, 14, Math.PI * 0.8).rotateZ(Math.PI * 1.1)), toon(0x2b2440), 0, -0.06, 0.81));
    moon.position.copy(spine(TALL)).add(new THREE.Vector3(0.02, 0.78, 0));
    g.add(moon);
    // beans of the people on their way up
    const climbers = [0, 1, 2, 3, 4].map((n) => {
      const b = new THREE.Group();
      const m = mesh(geo('stalkBean', () => new THREE.SphereGeometry(0.1, 12, 10).scale(0.85, 1.2, 0.85)), toon(n % 2 ? shade(color, 0.85) : color));
      b.add(m);
      for (const x of [-0.032, 0.032]) {
        const e = mesh(PUFF(), toon(0x2b2440), x, 0.03, 0.08);
        e.scale.set(0.012, 0.02, 0.012);
        b.add(e);
      }
      g.add(b);
      return b;
    });
    return { key: this.keyOf(k), g, stems, leaves, tip, ring, giant, zzz, moon, climbers, y: 0.05, to: 0.05, many: false };
  }

  private drop(id: number): void {
    const v = this.views.get(id)!;
    this.group.remove(v.g);
    for (const m of v.stems) m.geometry.dispose();
    v.leaves.dispose();
    this.views.delete(id);
  }

  clear(): void {
    for (const id of [...this.views.keys()]) this.drop(id);
  }

  /** The tip's height shown now (tests, and the camera that follows it), or 0. */
  tipOf(city: number): number { return this.views.get(city)?.y ?? 0; }
  /** Where the camera looks on its way up: at the first bean of the last climb, else at the tip. */
  focusOf(city: number): number { return this.party ? 1.2 + this.climb(0) * (TALL + 0.2) : this.tipOf(city); }
  /** How far up a bean is in the last climb (0 to 1). */
  private climb(k: number): number {
    const p = Math.min(1, Math.max(0, (this.partyT - 0.8 - k * 0.45) / 6));
    return p * p * (3 - 2 * p);
  }
  get count(): number { return this.views.size; }

  /** `up`: 1 while the camera looks up along a stalk, 0 from above. */
  update(dt: number, time: number, up = 0): void {
    this.thickness = 0.4 + 0.55 * up;
    this.mist.opacity = this.thickness;
    for (const v of this.views.values()) {
      if (Math.abs(v.to - v.y) > 0.002) v.y += Math.sign(v.to - v.y) * Math.min(Math.abs(v.to - v.y), dt * Math.max(0.35, Math.abs(v.to - v.y) * 1.1));
      const f = v.y / TALL, sway = Math.sin(time * 0.7) * 0.012;
      v.g.rotation.z = sway;
      // a young stalk is thin: it fills out as it grows (around the middle, so the town around it keeps its room)
      const w = 0.62 + 0.55 * Math.min(1, f * 1.3);
      for (const m of v.stems) {
        m.geometry.setDrawRange(0, Math.max(1, Math.round(f * SEG)) * RAD * 6);
        m.scale.set(w, 1, w);
      }
      const n = v.many ? LEAVES_N : 20;
      for (let k = 0; k < LEAVES_N; k++) {
        const y = 0.5 + ((TALL - 0.9) * (k + 0.5)) / n, a = k * 2.4, open = k < n ? Math.max(0, Math.min(1, (v.y - y) / 0.7)) : 0;
        spine(y, P).multiply(S.set(w, 1, w));
        const r = thick(y / TALL) * w * 1.35, big = open * (0.95 - 0.35 * (y / TALL));
        P.x += Math.sin(a) * r;
        P.z += Math.cos(a) * r;
        Q.setFromEuler(E.set(-0.25 + Math.sin(time * 1.3 + k) * 0.06, a, 0, 'YXZ'));
        v.leaves.setMatrixAt(k, M.compose(P, Q, S.setScalar(Math.max(0.0001, big))));
      }
      v.leaves.instanceMatrix.needsUpdate = true;
      spine(v.y - 0.02, P);
      v.tip.position.set(P.x * w, P.y, P.z * w);
      v.tip.rotation.y = time * 0.25;
      v.tip.visible = v.y < TALL - 0.05;
      v.ring.rotation.y = time * 0.09;
      v.giant.position.y = 5.75 + Math.sin(time * 0.6) * 0.05;
      for (const z of v.zzz) {
        const p = (time * 0.35 + z.userData.n / 3) % 1;
        z.position.set(-0.3 + p * 0.25, 0.4 + p * 0.6, 0.1);
        z.scale.setScalar(0.5 + p * 0.9 - Math.max(0, p - 0.8) * 6 * p);
      }
      v.moon.position.y = TALL + 0.78 + Math.sin(time * 0.5) * 0.04;
      v.climbers.forEach((c, k) => {
        if (!c.visible) return;
        const hop = Math.abs(Math.sin(time * 7 + k)) * 0.03;
        let y: number;
        if (this.party) {
          // all the way up in a row, around the moon, and onto the top of it
          const all = TALL + 2.6, p = this.climb(k);
          y = 0.35 + p * (all - 0.35);
          if (y > TALL) {
            const end = Math.PI - (k - 2) * 0.27, th = ((y - TALL) / 2.6) * end, R = 0.95;
            const wave = p >= 1 ? Math.abs(Math.sin(time * 5 + k)) * 0.14 : hop;
            c.position.set(v.moon.position.x + Math.sin(th) * (R + wave), v.moon.position.y - Math.cos(th) * (R + wave), 0.12);
            c.rotation.set(0, 0, p >= 1 ? -(Math.PI - end) + Math.sin(time * 7 + k) * 0.12 : -(Math.PI - th) * 0.7);
            c.scale.setScalar(1.35);
            return;
          }
        } else {
          // up, a look around, and down again
          const top = Math.max(0.6, v.y - 0.35);
          y = 0.35 + (0.5 - 0.5 * Math.cos(time * (0.16 / Math.max(1, top / 3)) * (1 + k * 0.13) + k * 1.7)) * (top - 0.35);
        }
        // (at the party on the side you can see)
        const a = this.party ? Math.sin(y * 1.6 + k) * 0.9 : y * 1.9 + k * 1.3, r = 0.1 + thick(y / TALL) * w * 1.5;
        spine(y, P);
        c.position.set(P.x * w + Math.sin(a) * r, y + hop, P.z * w + Math.cos(a) * r);
        c.rotation.set(0, a, Math.sin(time * 7 + k) * 0.14);
        c.scale.setScalar(this.party ? 1.35 : 1);
      });
    }
    if (this.party) this.partyT += dt;
  }
  private partyT = 0;
  startParty(): void { this.party = true; this.partyT = 0; }
  endParty(): void { this.party = false; }
}
