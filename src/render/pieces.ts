// Beans on the board: each a little bean in its people's colour with the tool of its trade. (Towns: town.ts.)

import * as THREE from 'three';
import type { UnitKind } from '../rules/units';
import { geo, mesh, ownToon, shade, toon } from './look';

const HPBG = () => geo('hpBg', () => new THREE.BoxGeometry(0.36, 0.06, 0.01));
const HPFILL = () => geo('hpFill', () => new THREE.BoxGeometry(0.32, 0.035, 0.012));
const BODY = () => geo('beanBody', () => new THREE.CapsuleGeometry(0.13, 0.15, 6, 14));
const EYE = () => geo('eye', () => new THREE.SphereGeometry(0.038, 10, 8));
const PUPIL = () => geo('pupil', () => new THREE.SphereGeometry(0.021, 8, 6));
const FOOT = () => geo('foot', () => new THREE.SphereGeometry(0.05, 8, 6).scale(1, 0.6, 1.4));
const BASE = () => geo('base', () => new THREE.CylinderGeometry(0.2, 0.22, 0.04, 20));
const STICK = () => geo('stick', () => new THREE.CylinderGeometry(0.014, 0.018, 0.42, 6));
const LID = () => geo('lid', () => new THREE.CylinderGeometry(0.09, 0.09, 0.025, 16));
const SACK = () => geo('sack', () => new THREE.SphereGeometry(0.09, 10, 8).scale(1, 1.15, 0.9));
const LEAF = () => geo('leaf', () => new THREE.SphereGeometry(0.045, 8, 6).scale(1.6, 0.35, 0.9));
const BRIM = () => geo('brim', () => new THREE.CylinderGeometry(0.17, 0.17, 0.018, 18));
const STAR = () => geo('star', () => {
  const s = new THREE.Shape();
  for (let k = 0; k < 10; k++) {
    const a = Math.PI / 2 + (k * Math.PI) / 5, r = k % 2 ? 0.05 : 0.115;
    if (k) s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    else s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: 0.025, bevelEnabled: false });
});
const CROWN = () => geo('hatCrown', () => new THREE.CylinderGeometry(0.08, 0.1, 0.08, 14));

/** Beans are drawn this much bigger than their model, so they read well next to the tiles. */
const UNIT_SCALE = 1.4;

export class UnitView {
  readonly group = new THREE.Group();
  private readonly body = new THREE.Group();
  /** Hop animation along tiles. */
  private hops: { from: THREE.Vector3; to: THREE.Vector3; t: number }[] = [];
  private phase = Math.random() * 6;
  /** How high the bean sits (riding a machine). */
  private lift = 0;
  readonly base: THREE.Mesh;
  /** A health bar over the head, shown when the bean is hurt. */
  private readonly hpBar = new THREE.Group();
  private readonly hpFill: THREE.Mesh;
  /** The tile the bean was last placed on (to notice moves made elsewhere, such as the rivals'). */
  tile = -1;

  constructor(readonly id: number, readonly kind: UnitKind, color: number) {
    this.group.add(this.body);
    this.group.scale.setScalar(UNIT_SCALE);
    const skin = ownToon(color);
    this.base = mesh(BASE(), toon(shade(color, 0.8)), 0, 0.02, 0);
    this.base.castShadow = false;
    this.group.add(this.base);
    const b = mesh(BODY(), skin, 0, 0.06 + 0.13 + 0.075, 0);
    this.body.add(b);
    const bg = mesh(HPBG(), toon(0x2b2440), 0, 0, 0);
    this.hpFill = mesh(HPFILL(), toon(0x3ddc97, { emissive: 0x0a3a20 }), 0, 0, 0.004);
    bg.castShadow = this.hpFill.castShadow = false;
    this.hpBar.add(bg, this.hpFill);
    this.hpBar.position.set(0, 0.66, 0);
    this.hpBar.visible = false;
    this.group.add(this.hpBar);
    for (const s of [-1, 1]) {
      this.body.add(mesh(FOOT(), toon(shade(color, 0.6)), s * 0.06, 0.04, 0.02));
      const e = mesh(EYE(), toon(0xffffff), s * 0.05, 0.33, 0.105);
      this.body.add(e);
      this.body.add(mesh(PUPIL(), toon(0x222233), s * 0.05, 0.33, 0.135));
    }
    const wood = toon(0x8a5a32);
    if (kind === 'seeder') {
      // a seed sack on its back and a sprout on its head
      this.body.add(mesh(SACK(), toon(0xc9a66b), 0, 0.26, -0.14));
      this.body.add(mesh(geo('stalk', () => new THREE.CylinderGeometry(0.01, 0.012, 0.09, 5)), toon(0x4f9f48), 0, 0.46, 0));
      const l1 = mesh(LEAF(), toon(0x6cc04a), -0.04, 0.5, 0);
      l1.rotation.z = 0.5;
      const l2 = mesh(LEAF(), toon(0x6cc04a), 0.04, 0.5, 0);
      l2.rotation.z = -0.5;
      this.body.add(l1, l2);
    } else if (kind === 'scout') {
      // a wide hat and a walking stick
      this.body.add(mesh(BRIM(), toon(0xc8a060), 0, 0.42, 0));
      this.body.add(mesh(CROWN(), toon(0xb08850), 0, 0.46, 0));
      const s = mesh(STICK(), wood, 0.17, 0.22, 0.05);
      s.rotation.z = -0.15;
      this.body.add(s);
    } else if (kind === 'stick') {
      // a stick held up and a pot lid for a shield
      const s = mesh(STICK(), wood, 0.17, 0.27, 0.04);
      s.rotation.z = -0.35;
      this.body.add(s);
      const lid = mesh(LID(), toon(0xb8bcc4), -0.15, 0.2, 0.08);
      lid.rotation.set(Math.PI / 2, 0, 0.5);
      this.body.add(lid);
      this.body.add(mesh(geo('knob', () => new THREE.SphereGeometry(0.02, 6, 5)), toon(0x8a8e96), -0.16, 0.2, 0.1));
    } else if (kind === 'gardener') {
      // a straw hat and a hoe
      this.body.add(mesh(BRIM(), toon(0xe8cf7a), 0, 0.42, 0));
      this.body.add(mesh(geo('strawTop', () => new THREE.SphereGeometry(0.09, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2)), toon(0xe0c46a), 0, 0.43, 0));
      const s = mesh(STICK(), wood, 0.16, 0.24, 0.04);
      this.body.add(s);
      this.body.add(mesh(geo('hoe', () => new THREE.BoxGeometry(0.1, 0.02, 0.06)), toon(0x9aa0a8), 0.16, 0.45, 0.07));
    } else if (kind === 'slinger') {
      // a headband and a sling with a stone
      const band = mesh(geo('band', () => new THREE.TorusGeometry(0.135, 0.018, 6, 18)), toon(0xd94c3c), 0, 0.38, 0);
      band.rotation.x = Math.PI / 2;
      this.body.add(band);
      const sl = mesh(geo('sling', () => new THREE.CylinderGeometry(0.008, 0.008, 0.26, 4)), toon(0x8a6a4a), 0.17, 0.3, 0.05);
      sl.rotation.z = 0.6;
      this.body.add(sl, mesh(geo('pebble', () => new THREE.SphereGeometry(0.03, 6, 5)), toon(0x8f8a86), 0.25, 0.4, 0.05));
    } else if (kind === 'guard' || kind === 'rifle') {
      // a helmet (bronze, or a soft cap for the rifle bean), and a big shield or a long rifle
      const bronze = kind === 'guard';
      this.body.add(mesh(geo('helm', () => new THREE.SphereGeometry(0.145, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2.2)), toon(bronze ? 0xc8893a : 0x4f6a3a), 0, 0.37, 0));
      if (bronze) {
        this.body.add(mesh(geo('crest', () => new THREE.BoxGeometry(0.02, 0.07, 0.18)), toon(0xd94c3c), 0, 0.5, 0));
        const sh = mesh(geo('bigShield', () => new THREE.CylinderGeometry(0.12, 0.12, 0.03, 18)), toon(0xc8893a), -0.16, 0.22, 0.1);
        sh.rotation.set(Math.PI / 2, 0, 0.4);
        this.body.add(sh);
        const sp = mesh(geo('spear', () => new THREE.CylinderGeometry(0.012, 0.012, 0.6, 5)), wood, 0.17, 0.3, 0.04);
        this.body.add(sp, mesh(geo('spearTip', () => new THREE.ConeGeometry(0.03, 0.08, 6)), toon(0xc8893a), 0.17, 0.64, 0.04));
      } else {
        const r = mesh(geo('rifle', () => new THREE.CylinderGeometry(0.014, 0.018, 0.5, 6)), toon(0x5a4030), 0.15, 0.28, 0.08);
        r.rotation.z = -0.25;
        this.body.add(r);
      }
    } else if (kind === 'crawler' || kind === 'rover') {
      // the bean rides a machine: a smoky steam crawler on treads, or a sleek spark rover with a glowing light
      const steam = kind === 'crawler';
      const hull = mesh(geo(steam ? 'crawlHull' : 'roverHull', () => (steam ? new THREE.BoxGeometry(0.42, 0.14, 0.5) : new THREE.CapsuleGeometry(0.13, 0.28, 4, 12).rotateX(Math.PI / 2))), toon(steam ? 0x6a6a72 : 0xf2f4f8), 0, 0.1, 0);
      this.group.add(hull);
      for (const sx of [-1, 1]) {
        const tr = mesh(geo(steam ? 'tread' : 'wheel', () => (steam ? new THREE.CapsuleGeometry(0.06, 0.36, 4, 8).rotateX(Math.PI / 2) : new THREE.CylinderGeometry(0.07, 0.07, 0.05, 12).rotateZ(Math.PI / 2))), toon(0x2b2430), sx * 0.22, 0.06, 0);
        this.group.add(tr);
        if (!steam) this.group.add(mesh(geo('wheel', () => new THREE.CylinderGeometry(0.07, 0.07, 0.05, 12).rotateZ(Math.PI / 2)), toon(0x2b2430), sx * 0.2, 0.06, 0.2), mesh(geo('wheel', () => new THREE.CylinderGeometry(0.07, 0.07, 0.05, 12).rotateZ(Math.PI / 2)), toon(0x2b2430), sx * 0.2, 0.06, -0.2));
      }
      if (steam) this.group.add(mesh(geo('chimney', () => new THREE.CylinderGeometry(0.04, 0.05, 0.22, 8)), toon(0x3a3a40), 0.12, 0.28, -0.18));
      else this.group.add(mesh(geo('lamp', () => new THREE.SphereGeometry(0.04, 8, 6)), toon(0x7ae0ff, { emissive: 0x2a7090 }), 0, 0.14, 0.3));
      this.body.scale.setScalar(0.75);
      this.lift = 0.12;
    } else if (kind === 'rider') {
      // the bean rides a big shiny beetle
      const shell = toon(0x2f6b4f), dark = toon(0x1f3a30);
      this.group.add(mesh(geo('beetle', () => new THREE.SphereGeometry(0.2, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.7, 1.35)), shell, 0, 0.05, 0));
      this.group.add(mesh(geo('beetleLine', () => new THREE.BoxGeometry(0.012, 0.02, 0.5)), dark, 0, 0.19, 0));
      this.group.add(mesh(geo('beetleHead', () => new THREE.SphereGeometry(0.08, 10, 8)), dark, 0, 0.09, 0.27));
      for (const sx of [-1, 1]) {
        this.group.add(mesh(geo('antenna', () => new THREE.CylinderGeometry(0.006, 0.006, 0.14, 4).rotateX(-0.8)), dark, sx * 0.04, 0.17, 0.33));
        for (const z of [-0.14, 0, 0.14]) {
          const leg = mesh(geo('bLeg', () => new THREE.CylinderGeometry(0.01, 0.01, 0.12, 4).rotateZ(0.9)), dark, sx * 0.2, 0.04, z);
          leg.scale.x = sx;
          this.group.add(leg);
        }
      }
      // a little lance
      const l = mesh(geo('lance', () => new THREE.CylinderGeometry(0.01, 0.014, 0.5, 5)), wood, 0.13, 0.32, 0.1);
      l.rotation.x = 0.5;
      this.body.add(l);
      this.body.scale.setScalar(0.75);
      this.lift = 0.16;
    } else if (kind === 'flinger') {
      // a wooden catapult with a pea in its cup, and the bean beside it
      const f = new THREE.Group();
      f.position.set(-0.17, 0, 0.02);
      // side on to the camera, so the throwing arm reads
      f.rotation.y = Math.PI / 2;
      f.add(mesh(geo('catBase', () => new THREE.BoxGeometry(0.2, 0.05, 0.3).translate(0, 0.05, 0)), wood));
      for (const sx of [-1, 1]) {
        f.add(mesh(geo('catWheel', () => new THREE.CylinderGeometry(0.05, 0.05, 0.03, 10).rotateZ(Math.PI / 2)), toon(0x5a3a22), sx * 0.11, 0.05, 0.1));
        f.add(mesh(geo('catWheel', () => new THREE.CylinderGeometry(0.05, 0.05, 0.03, 10).rotateZ(Math.PI / 2)), toon(0x5a3a22), sx * 0.11, 0.05, -0.1));
      }
      // two posts and a crossbar, and the throwing arm leaning back with a pea in its cup
      for (const sx of [-1, 1]) f.add(mesh(geo('catPost', () => new THREE.BoxGeometry(0.03, 0.22, 0.03).translate(0, 0.11, 0)), wood, sx * 0.07, 0.06, 0.02));
      f.add(mesh(geo('catBar', () => new THREE.BoxGeometry(0.17, 0.03, 0.03)), toon(0x5a3a22), 0, 0.28, 0.02));
      const arm = mesh(geo('catArm', () => new THREE.BoxGeometry(0.045, 0.045, 0.36).translate(0, 0, -0.16)), wood, 0, 0.12, 0.1);
      arm.rotation.x = -0.75;
      f.add(arm);
      f.add(mesh(geo('catCup', () => new THREE.SphereGeometry(0.045, 8, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2)), toon(0x5a3a22), 0, 0.36, -0.13));
      f.add(mesh(geo('catPea', () => new THREE.SphereGeometry(0.04, 8, 6)), toon(0x7cc95a), 0, 0.38, -0.13));
      this.group.add(f);
      this.body.position.x = 0.12;
      this.body.scale.setScalar(0.85);
    } else if (kind === 'canoe' || kind === 'steamer') {
      // a boat on the water, with the bean at the back: paddling a canoe, or captain of a steam boat
      this.base.visible = false;
      const steam = kind === 'steamer';
      if (steam) {
        this.group.add(mesh(geo('stHull', () => new THREE.CapsuleGeometry(0.17, 0.5, 4, 12).rotateX(Math.PI / 2).scale(1, 0.55, 1)), toon(0x3a3a44), 0, 0.04, 0));
        this.group.add(mesh(geo('stDeck', () => new THREE.BoxGeometry(0.28, 0.03, 0.56)), toon(0xb07a4a), 0, 0.12, 0));
        this.group.add(mesh(geo('stStripe', () => new THREE.CapsuleGeometry(0.172, 0.5, 4, 12).rotateX(Math.PI / 2).scale(1, 0.12, 1)), toon(0xd9534f), 0, 0.08, 0));
        this.group.add(mesh(geo('stCabin', () => new THREE.BoxGeometry(0.18, 0.12, 0.16)), toon(0xf2eee4), 0, 0.19, -0.05));
        this.group.add(mesh(geo('stFunnel', () => new THREE.CylinderGeometry(0.04, 0.045, 0.2, 10)), toon(0xd9534f), 0, 0.33, 0.02));
        this.body.add(mesh(geo('capHat', () => new THREE.CylinderGeometry(0.11, 0.12, 0.06, 12)), toon(0x22314f), 0, 0.42, 0));
        this.body.position.z = -0.22;
        this.lift = 0.1;
      } else {
        this.group.add(mesh(geo('canoe', () => new THREE.CapsuleGeometry(0.1, 0.5, 4, 10).rotateX(Math.PI / 2).scale(1, 0.5, 1)), toon(0x9a6a3e), 0, 0.03, 0));
        this.group.add(mesh(geo('canoeIn', () => new THREE.CapsuleGeometry(0.08, 0.46, 4, 10).rotateX(Math.PI / 2).scale(1, 0.3, 1)), toon(0x6a4426), 0, 0.06, 0));
        const paddle = mesh(geo('paddle', () => new THREE.CylinderGeometry(0.01, 0.01, 0.36, 4)), wood, 0.13, 0.18, -0.2);
        paddle.rotation.x = 0.6;
        this.body.add(paddle);
        this.body.position.z = -0.2;
        this.lift = 0.02;
      }
      this.body.scale.setScalar(0.7);
    }
  }

  private readonly starRow = new THREE.Group();
  private starN = 0;
  /** A veteran's stars over its head (gold; one still to be spent blinks). */
  setStars(n: number, spare: boolean): void {
    if (n !== this.starN) {
      this.starN = n;
      this.starRow.clear();
      for (let k = 0; k < n; k++) {
        const m = mesh(STAR(), toon(0xffc93c, { emissive: 0x7a5200 }), (k - (n - 1) / 2) * 0.24, 0, 0);
        m.castShadow = false;
        this.starRow.add(m);
      }
      this.starRow.position.y = 0.84;
      this.starRow.rotation.x = -0.7; // (turned up toward the camera)
      if (!this.starRow.parent) this.group.add(this.starRow);
    }
    this.spare = spare;
  }
  private spare = false;

  /** Beans riding in a boat are drawn smaller, so they fit in it. */
  setRiding(on: boolean): void {
    this.group.scale.setScalar(on ? UNIT_SCALE * 0.6 : UNIT_SCALE);
    this.base.visible = !on && !(this.kind === 'canoe' || this.kind === 'steamer');
  }

  /** Puts the bean somewhere at once. */
  place(p: THREE.Vector3): void {
    this.hops = [];
    this.group.position.copy(p);
  }

  /** Hops through these points, one tile at a time. */
  hopTo(points: THREE.Vector3[]): void {
    let from = this.hops.length ? this.hops[this.hops.length - 1].to : this.group.position.clone();
    for (const to of points) {
      this.hops.push({ from: from.clone(), to: to.clone(), t: 0 });
      from = to;
    }
  }

  get moving(): boolean {
    return this.hops.length > 0;
  }

  /** A quick jump toward a tile and back (an attack). */
  lunge(toward: THREE.Vector3): void {
    const home = this.hops.length ? this.hops[this.hops.length - 1].to.clone() : this.group.position.clone();
    const mid = home.clone().lerp(toward, 0.45);
    this.hopTo([mid, home]);
  }

  /** Health out of 10: a bar over the head while hurt. */
  setHp(hp: number): void {
    this.hpBar.visible = hp < 10;
    const k = Math.max(0.05, hp / 10);
    this.hpFill.scale.x = k;
    this.hpFill.position.x = -0.16 * (1 - k);
    (this.hpFill.material as THREE.MeshToonMaterial).color.setHex(hp >= 7 ? 0x3ddc97 : hp >= 4 ? 0xffc93c : 0xff5d73);
  }

  update(dt: number, time: number, selected: boolean): void {
    const h = this.hops[0];
    if (h) {
      h.t = Math.min(1, h.t + dt / 0.24);
      this.group.position.lerpVectors(h.from, h.to, h.t);
      this.group.position.y += Math.sin(h.t * Math.PI) * 0.22;
      const dx = h.to.x - h.from.x, dz = h.to.z - h.from.z;
      if (Math.hypot(dx, dz) > 0.01) this.body.rotation.y = Math.atan2(dx, dz);
      if (h.t >= 1) this.hops.shift();
    } else {
      // turn back to face the camera, and bob (more when picked)
      this.body.rotation.y *= Math.max(0, 1 - dt * 6);
    }
    if (this.starN) this.starRow.scale.setScalar(this.spare ? 1.15 + Math.sin(time * 6) * 0.25 : 1);
    const bob = selected ? Math.abs(Math.sin(time * 6 + this.phase)) * 0.07 : Math.sin(time * 2 + this.phase) * 0.012;
    this.body.position.y = this.lift + (h ? 0 : bob);
    const k = this.lift ? 0.75 : 1;
    this.body.scale.set(k, k * (1 + (selected && !h ? Math.sin(time * 12) * 0.02 : 0)), k);
  }
}

const DUST = () => geo('dust', () => new THREE.IcosahedronGeometry(0.09, 0));

/** A puff of dust where a beaten bean ran off (it fades by itself; done when `alive` is false). */
export class Puff {
  readonly group = new THREE.Group();
  private t = 0;
  private readonly bits: { m: THREE.Mesh; v: THREE.Vector3 }[] = [];
  private readonly mat = new THREE.MeshToonMaterial({ color: 0xe8dcc0, transparent: true, opacity: 0.9 });

  constructor(at: THREE.Vector3) {
    this.group.position.copy(at);
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * Math.PI * 2;
      const m = new THREE.Mesh(DUST(), this.mat);
      m.position.set(Math.cos(a) * 0.08, 0.12 + (k % 3) * 0.06, Math.sin(a) * 0.08);
      this.bits.push({ m, v: new THREE.Vector3(Math.cos(a) * 0.9, 0.5 + (k % 3) * 0.25, Math.sin(a) * 0.9) });
      this.group.add(m);
    }
  }

  get alive(): boolean {
    return this.t < 0.9;
  }

  update(dt: number): void {
    this.t += dt;
    const k = this.t / 0.9;
    for (const b of this.bits) {
      b.m.position.addScaledVector(b.v, dt);
      b.v.multiplyScalar(1 - dt * 3);
      b.m.scale.setScalar(1 + k * 1.6);
    }
    this.mat.opacity = Math.max(0, 0.9 * (1 - k));
  }

  dispose(): void {
    this.mat.dispose();
  }
}
