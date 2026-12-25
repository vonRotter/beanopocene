// Beans and towns on the board. A unit is a little bean in its people's colour with the tool of its trade; a city is a
// cluster of bean houses (more as it grows) around a hall, with a flag.

import * as THREE from 'three';
import type { UnitKind } from '../rules/units';
import { geo, mesh, ownToon, shade, toon, toonRamp } from './look';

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

const HOUSE = () => geo('house', () => new THREE.BoxGeometry(0.2, 0.17, 0.2).translate(0, 0.085, 0));
const ROOF = () => geo('roof', () => new THREE.ConeGeometry(0.17, 0.15, 4).rotateY(Math.PI / 4).translate(0, 0.245, 0));
const DOOR = () => geo('door', () => new THREE.BoxGeometry(0.06, 0.09, 0.01).translate(0, 0.045, 0));
const HALL = () => geo('hall', () => new THREE.SphereGeometry(0.22, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.15, 1));
const PLAZA = () => geo('plaza', () => new THREE.CylinderGeometry(0.62, 0.66, 0.06, 6).rotateY(Math.PI / 6));
const POLE = () => geo('pole', () => new THREE.CylinderGeometry(0.012, 0.012, 0.5, 5).translate(0, 0.25, 0));
const FLAG = () => geo('flag', () => new THREE.PlaneGeometry(0.2, 0.12).translate(0.1, 0, 0));
/** A sun panel lying on the front face of a house's roof (Sun Roofs). */
const SUN_PANEL = () => geo('sunPanel', () => new THREE.BoxGeometry(0.1, 0.008, 0.07).rotateX(0.89).translate(0, 0.25, 0.066));

/** What a city shows besides its buildings and wonders: its people's planet projects, a retired Factory, and whether
 * a World Garden here is in bloom (the planet is well) or still waits in bud. */
export interface CityLook {
  roofs?: boolean;
  catchers?: boolean;
  retired?: boolean;
  bloom?: boolean;
}

/** House spots that a city's big buildings take over (the index into SPOTS). */
const PROP_SPOTS: [string, number][] = [
  ['factory', 4], ['windsun', 3], ['park', 1], ['recycler', 6], ['pod', 7], ['lantern', 5], ['storytree', 8], ['clockwork', 2], ['vault', 0],
];

/** Spots for houses around the hall, nearest first. */
const SPOTS: [number, number][] = [
  [0.32, 0.2], [-0.33, 0.18], [0.02, 0.38], [0.35, -0.2], [-0.34, -0.2], [0.0, -0.36], [0.5, 0.0], [-0.5, 0.02], [0.2, 0.48],
];

export class CityView {
  readonly group = new THREE.Group();
  private readonly flag: THREE.Mesh;
  private shown = -1;
  private readonly houses = new THREE.Group();
  private readonly props = new THREE.Group();
  private readonly smoke: THREE.Mesh[] = [];
  private blades: THREE.Group | null = null;
  private gear: THREE.Group | null = null;
  private bldKey = '';
  private roofs = false;

  constructor(readonly id: number, private readonly color: number, capital: boolean) {
    const plaza = mesh(PLAZA(), toon(0xd8cbb0), 0, 0.03, 0);
    plaza.receiveShadow = true;
    plaza.castShadow = false;
    this.group.add(plaza, this.houses, this.props);
    const hall = mesh(HALL(), toon(capital ? 0xfff1cf : 0xf2e6cc), 0, 0.06, -0.02);
    this.group.add(hall);
    this.group.add(mesh(geo('hallDoor', () => new THREE.BoxGeometry(0.08, 0.12, 0.02).translate(0, 0.06, 0)), toon(0x7a5536), 0, 0.06, 0.2));
    this.group.add(mesh(geo('hallTop', () => new THREE.SphereGeometry(0.045, 8, 6)), toon(color), 0, 0.33, -0.02));
    const pole = mesh(POLE(), toon(0x6b4a2e), 0.12, 0.2, -0.12);
    this.flag = mesh(FLAG(), toon(color, { side: THREE.DoubleSide }), 0.12, 0.62, -0.12);
    this.group.add(pole, this.flag);
    if (capital) {
      // a little crown of stars on the hall for the first city
      for (let k = 0; k < 3; k++) this.group.add(mesh(geo('star', () => new THREE.OctahedronGeometry(0.035)), toon(0xffd23f, { emissive: 0x403000 }), -0.06 + k * 0.06, 0.38, -0.02));
    }
  }

  /** More houses as the city grows (on the spots its big buildings leave free). */
  setSize(size: number): void {
    const free = SPOTS.filter((_, k) => !PROP_SPOTS.some(([b, j]) => j === k && this.bldKey.split(',').includes(b)));
    const n = Math.min(free.length, 1 + size);
    const key = n * 100 + free.length + (this.roofs ? 10000 : 0);
    if (key === this.shown) return;
    this.shown = key;
    this.houses.clear();
    const wall = toon(0xfaf3e3), roof = toon(shade(this.color, 0.85)), door = toon(0x7a5536);
    for (let k = 0; k < n; k++) {
      const [x, z] = free[k];
      const g = new THREE.Group();
      g.position.set(x, 0.06, z);
      g.rotation.y = Math.atan2(x, z) + (k % 2 ? 0.2 : -0.2);
      g.add(mesh(HOUSE(), wall), mesh(ROOF(), roof), mesh(DOOR(), door, 0, 0, 0.101));
      if (this.roofs) g.add(mesh(SUN_PANEL(), toon(0x2f4f8f, { emissive: 0x0a1630 })));
      this.houses.add(g);
    }
  }

  /** Buildings you can see from afar: a smoking Factory, a turning wind wheel with a sun panel, Park trees, and a
   * Recycler. */
  setBlds(blds: readonly string[], size: number, wonders: readonly string[] = [], look: CityLook = {}): void {
    // a retired Factory still stands (quiet), so it keeps its spot
    const has = (b: string) => blds.includes(b) || wonders.includes(b) || (b === 'factory' && !!look.retired);
    const key = PROP_SPOTS.map(([b]) => b).filter(has).join(',') + (wonders.includes('garden') ? (look.bloom ? ',garden' : ',buds') : '') +
      (look.roofs ? ',roofs' : '') + (look.catchers ? ',catchers' : '') + (look.retired ? ',retired' : '');
    if (key === this.bldKey) return;
    this.bldKey = key;
    this.roofs = !!look.roofs;
    this.setSize(size);
    this.props.clear();
    this.smoke.length = 0;
    this.blades = null;
    this.gear = null;
    if (blds.includes('factory') || look.retired) {
      const quiet = !blds.includes('factory');
      const f = new THREE.Group();
      f.position.set(-0.36, 0.06, -0.24);
      f.rotation.y = 0.5;
      f.add(mesh(geo('factory', () => new THREE.BoxGeometry(0.28, 0.17, 0.2).translate(0, 0.085, 0)), toon(quiet ? 0xa39b92 : 0x8a7f78)));
      // a saw-tooth roof
      for (let k = 0; k < 3; k++) {
        const tooth = mesh(geo('tooth', () => new THREE.CylinderGeometry(0.05, 0.05, 0.2, 3).rotateX(Math.PI / 2).translate(0, 0.19, 0)), toon(0x5e5650), -0.09 + k * 0.09, 0, 0);
        f.add(tooth);
      }
      f.add(mesh(geo('chimney', () => new THREE.CylinderGeometry(0.035, 0.045, 0.46, 8).translate(0, 0.23, 0)), toon(0x9b5a45), 0.07, 0, -0.03));
      if (quiet) {
        // retired: ivy climbs the cold chimney, and a little tree grows from its top
        for (const [y, r] of [[0.1, 0.05], [0.22, 0.042], [0.34, 0.036]]) {
          const ivy = mesh(geo('ivy', () => new THREE.IcosahedronGeometry(1, 0)), toon(0x4fae4a), 0.07 + r * 0.5, y, -0.03 + r * 0.4);
          ivy.scale.setScalar(r);
          f.add(ivy);
        }
        f.add(mesh(geo('ivyTop', () => new THREE.SphereGeometry(0.05, 8, 6)), toon(0x3fae55), 0.07, 0.5, -0.03));
      } else {
        // Smoke Catchers: a white filter on the chimney top, and less, paler smoke
        if (look.catchers) f.add(mesh(geo('catcher', () => new THREE.CylinderGeometry(0.05, 0.05, 0.05, 10).translate(0, 0.45, 0)), toon(0xeef6f8), 0.07, 0, -0.03));
        const mat = new THREE.MeshToonMaterial({ color: look.catchers ? 0xd9dcda : 0x8d8a86, gradientMap: toonRamp(), transparent: true, opacity: 0.8, depthWrite: false });
        for (let k = 0; k < (look.catchers ? 2 : 4); k++) {
          const m = new THREE.Mesh(geo('smoke', () => new THREE.IcosahedronGeometry(0.05, 0)), mat.clone());
          m.position.set(0.07, 0.48, -0.03);
          f.add(m);
          this.smoke.push(m);
        }
      }
      this.props.add(f);
    }
    if (blds.includes('windsun')) {
      const w = new THREE.Group();
      w.position.set(0.36, 0.06, -0.22);
      w.add(mesh(geo('mast', () => new THREE.CylinderGeometry(0.014, 0.022, 0.6, 6).translate(0, 0.3, 0)), toon(0xf4f4f0)));
      const hub = new THREE.Group();
      hub.position.set(0, 0.6, 0.03);
      for (let k = 0; k < 3; k++) {
        const b = mesh(geo('blade', () => new THREE.BoxGeometry(0.03, 0.24, 0.01).translate(0, 0.12, 0)), toon(0xffffff));
        b.rotation.z = (k * Math.PI * 2) / 3;
        hub.add(b);
      }
      hub.add(mesh(geo('hub', () => new THREE.SphereGeometry(0.03, 8, 6)), toon(0xffd23f)));
      w.add(hub);
      this.blades = hub;
      const panel = mesh(geo('panel', () => new THREE.BoxGeometry(0.2, 0.012, 0.13)), toon(0x2f4f8f, { emissive: 0x0a1630 }), -0.02, 0.07, 0.13);
      panel.rotation.x = -0.5;
      w.add(panel);
      this.props.add(w);
    }
    if (blds.includes('park')) {
      const g = new THREE.Group();
      g.position.set(-0.34, 0.06, 0.2);
      g.add(mesh(geo('lawn', () => new THREE.CylinderGeometry(0.16, 0.16, 0.012, 10).translate(0, 0.006, 0)), toon(0x6fcf5d)));
      for (const [x, z, k] of [[-0.06, -0.04, 1], [0.07, 0.02, 0.8], [-0.01, 0.08, 0.65]]) {
        g.add(mesh(geo('ptrunk', () => new THREE.CylinderGeometry(0.012, 0.016, 0.08, 5).translate(0, 0.04, 0)), toon(0x7a5536), x, 0, z));
        const top = mesh(geo('ptop', () => new THREE.SphereGeometry(0.06, 8, 6)), toon(0x3fae55), x, 0.1 * k + 0.03, z);
        top.scale.setScalar(k);
        g.add(top);
      }
      this.props.add(g);
    }
    this.addWonders(wonders, look.bloom !== false);
    if (blds.includes('recycler')) {
      const r = new THREE.Group();
      r.position.set(0.48, 0.06, 0.02);
      r.add(mesh(geo('bin', () => new THREE.CylinderGeometry(0.07, 0.06, 0.12, 10).translate(0, 0.06, 0)), toon(0x3ddc97)));
      r.add(mesh(geo('binLid', () => new THREE.TorusGeometry(0.045, 0.012, 6, 12).rotateX(Math.PI / 2).translate(0, 0.13, 0)), toon(0x1f9e68)));
      this.props.add(r);
    }
  }

  /** The wonders: each one big and different, so a city with one stands out on the board. */
  private addWonders(wonders: readonly string[], bloom: boolean): void {
    const at = (x: number, z: number) => {
      const g = new THREE.Group();
      g.position.set(x, 0.06, z);
      this.props.add(g);
      return g;
    };
    if (wonders.includes('pod')) {
      // a stepped stone pod, with a green bean on top
      const g = at(-0.46, 0.02);
      for (let k = 0; k < 4; k++) {
        const w = 0.3 - k * 0.065;
        g.add(mesh(geo(`podStep${k}`, () => new THREE.BoxGeometry(w, 0.07, w).translate(0, 0.035 + k * 0.07, 0)), toon(k % 2 ? 0xe3cf9c : 0xd6bf86)));
      }
      const bean = mesh(geo('podBean', () => new THREE.CapsuleGeometry(0.035, 0.06, 4, 8).rotateZ(Math.PI / 2)), toon(0x7cc95a), 0, 0.31, 0);
      g.add(bean);
    }
    if (wonders.includes('lantern')) {
      const g = at(0.02, -0.42);
      g.add(mesh(geo('ltBase', () => new THREE.CylinderGeometry(0.07, 0.1, 0.5, 8).translate(0, 0.25, 0)), toon(0xf4ede0)));
      g.add(mesh(geo('ltBand', () => new THREE.CylinderGeometry(0.075, 0.075, 0.05, 8).translate(0, 0.32, 0)), toon(0xd9534f)));
      g.add(mesh(geo('ltLight', () => new THREE.SphereGeometry(0.06, 10, 8).translate(0, 0.56, 0)), toon(0xffe27a, { emissive: 0xc89a10 })));
      g.add(mesh(geo('ltCap', () => new THREE.ConeGeometry(0.075, 0.08, 8).translate(0, 0.65, 0)), toon(0xd9534f)));
    }
    if (wonders.includes('storytree')) {
      const g = at(0.22, 0.5);
      g.add(mesh(geo('stTrunk', () => new THREE.CylinderGeometry(0.035, 0.06, 0.3, 7).translate(0, 0.15, 0)), toon(0x7a5536)));
      for (const [x, y, z, r] of [[0, 0.38, 0, 0.16], [-0.1, 0.32, 0.04, 0.1], [0.1, 0.33, -0.02, 0.11]]) {
        const top = mesh(geo('stTop', () => new THREE.IcosahedronGeometry(1, 1)), toon(0xf2b632), x, y, z);
        top.scale.setScalar(r);
        g.add(top);
      }
    }
    if (wonders.includes('clockwork')) {
      const g = at(0.02, 0.42);
      g.add(mesh(geo('cwHall', () => new THREE.BoxGeometry(0.24, 0.16, 0.12).translate(0, 0.08, 0)), toon(0xb07a4a)));
      const gear = new THREE.Group();
      gear.position.set(0, 0.2, 0.07);
      gear.add(mesh(geo('gear', () => new THREE.TorusGeometry(0.07, 0.022, 6, 12)), toon(0xd8a640)));
      for (let k = 0; k < 8; k++) {
        const tooth = mesh(geo('gearTooth', () => new THREE.BoxGeometry(0.03, 0.03, 0.03)), toon(0xd8a640));
        const a = (k / 8) * Math.PI * 2;
        tooth.position.set(Math.cos(a) * 0.1, Math.sin(a) * 0.1, 0);
        tooth.rotation.z = a;
        gear.add(tooth);
      }
      g.add(gear);
      this.gear = gear;
    }
    if (wonders.includes('vault')) {
      const g = at(0.34, 0.22);
      g.add(mesh(geo('vaultMound', () => new THREE.SphereGeometry(0.14, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2)), toon(0x9aa5ad)));
      g.add(mesh(geo('vaultDoor', () => new THREE.BoxGeometry(0.07, 0.08, 0.02).translate(0, 0.04, 0)), toon(0x5fb3d9, { emissive: 0x0b3a50 }), 0, 0, 0.135));
      g.add(mesh(geo('vaultSprout', () => new THREE.ConeGeometry(0.03, 0.08, 6).translate(0, 0.18, 0)), toon(0x3fae55)));
    }
    if (wonders.includes('garden')) {
      // flowers all around the edge of the plaza; while the planet is not well enough, closed green buds
      const colors = bloom ? [0xff7eb6, 0xffd23f, 0xb48cff, 0xff8c42, 0x7ad3ff] : [0x7cc95a, 0x6fbf5a];
      for (let k = 0; k < 18; k++) {
        const a = (k / 18) * Math.PI * 2 + 0.1;
        const f = mesh(geo(bloom ? 'gFlower' : 'gBud', () => new THREE.SphereGeometry(bloom ? 0.035 : 0.022, 7, 5)), toon(colors[k % colors.length]), Math.cos(a) * 0.6, bloom ? 0.1 : 0.085, Math.sin(a) * 0.6);
        this.props.add(f);
        this.props.add(mesh(geo('gStem', () => new THREE.CylinderGeometry(0.006, 0.006, 0.06, 4).translate(0, 0.03, 0)), toon(0x3fae55), Math.cos(a) * 0.6, 0.04, Math.sin(a) * 0.6));
      }
    }
  }

  update(time: number): void {
    if (this.gear) this.gear.rotation.z = -time * 0.8;
    this.flag.rotation.y = Math.sin(time * 2.2 + this.id) * 0.25;
    if (this.blades) this.blades.rotation.z = time * 1.6 + this.id;
    // smoke puffs rise, grow, and fade, one after another
    this.smoke.forEach((m, k) => {
      const f = (time * 0.35 + k / this.smoke.length + this.id * 0.13) % 1;
      m.position.set(0.07 + f * 0.12, 0.34 + f * 0.42, -0.03 - f * 0.05);
      m.scale.setScalar(0.7 + f * 1.6);
      (m.material as THREE.MeshToonMaterial).opacity = 0.75 * (1 - f);
    });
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
