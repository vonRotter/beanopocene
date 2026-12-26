// The sea of the Scattered Isles on the board (rules/sea.ts): a wreck, a silver shoal, beans adrift on a raft; the reef
// a wreck turns into; and the sea routes, as a line of buoys with a little sail boat going to and fro between two
// harbours. Only what lies on water you have seen is drawn.

import * as THREE from 'three';
import { center } from '../rules/hex';
import { routeStopped, seaMark, type Cargo, type Route, type SeaKind } from '../rules/sea';
import type { GameState } from '../rules/state';
import { bake, moving, unbake } from './bake';
import type { Board } from './board';
import { ball, box, cyl, GLINT, put, rock, type Model } from './finds';
import { geo, mesh, shade, toon } from './look';

const WOOD = 0x8a5a32, PLANK = 0xb07a4a, OLD = 0x6d5442, SILVER = 0xdfeaf4;

/** A ring of foam on the water. */
const foam = (g: THREE.Object3D, r: number, x = 0, z = 0): void => {
  const m = mesh(geo(`foam${r}`, () => new THREE.RingGeometry(r * 0.86, r, 26).rotateX(-Math.PI / 2)), toon(0xffffff, { transparent: true, opacity: 0.55 }), x, 0.012, z);
  m.castShadow = false;
  g.add(moving(m));
};

/** A fish, nose to +x. */
function fish(color: number, s = 1): THREE.Group {
  const f = new THREE.Group();
  put(f, ball(0.075, 1.7, 0.9, 0.6), color, 0, 0, 0);
  put(f, geo('fishTail', () => new THREE.ConeGeometry(0.065, 0.1, 4).scale(1, 1, 0.35).rotateZ(-Math.PI / 2)), color, -0.15, 0, 0);
  for (const k of [-1, 1]) put(f, ball(0.014), 0x2b2440, 0.08, 0.02, k * 0.036);
  f.scale.setScalar(s);
  return f;
}

/** The stern of a sailing boat sticks out of the water, with a broken mast and a rag of sail. */
function wreck(): Model {
  const g = new THREE.Group(), hull = new THREE.Group();
  hull.position.set(0.02, -0.1, 0);
  hull.rotation.set(0.12, 0.35, 0.34);
  g.add(hull);
  const half = geo('wreckHull', () => new THREE.SphereGeometry(0.34, 14, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(1.75, 1.05, 0.72));
  put(hull, half, WOOD, 0, 0.3, 0);
  put(hull, geo('wreckDeck', () => new THREE.CylinderGeometry(0.33, 0.33, 0.03, 16).scale(1.75, 1, 0.72)), PLANK, 0, 0.3, 0);
  put(hull, geo('wreckRail', () => new THREE.TorusGeometry(0.335, 0.025, 6, 24).rotateX(Math.PI / 2).scale(1.75, 1, 0.72)), OLD, 0, 0.33, 0);
  for (const x of [-0.3, 0, 0.26]) put(hull, box(0.05, 0.035, 0.44), OLD, x, 0.31, 0);
  // the cabin at the back, its door gone
  put(hull, box(0.24, 0.2, 0.3), PLANK, 0.36, 0.31, 0);
  put(hull, box(0.3, 0.035, 0.36), 0xb84c3c, 0.36, 0.51, 0);
  put(hull, box(0.02, 0.12, 0.1), 0x3b3140, 0.235, 0.32, 0);
  put(hull, cyl(0.028, 0.036, 0.72, 7), OLD, -0.06, 0.31, 0, 0, -0.08);
  put(hull, cyl(0.018, 0.018, 0.5, 6), OLD, -0.02, 0.84, -0.25, 0, 0, 1.45);
  const rag = mesh(geo('rag', () => {
    const s = new THREE.Shape();
    s.moveTo(-0.22, 0); s.lineTo(0.22, 0); s.lineTo(0.2, -0.3); s.lineTo(0.1, -0.2); s.lineTo(0.02, -0.38); s.lineTo(-0.09, -0.22); s.lineTo(-0.2, -0.3); s.closePath();
    return new THREE.ShapeGeometry(s).rotateY(Math.PI / 2);
  }), toon(0xf3ead6, { side: THREE.DoubleSide }), -0.02, 0.84, 0);
  hull.add(moving(rag));
  // planks and a barrel afloat
  put(g, box(0.3, 0.025, 0.07), PLANK, -0.42, 0, 0.36, 0.6);
  put(g, box(0.22, 0.025, 0.06), OLD, 0.5, 0, 0.34, -0.4);
  put(g, geo('barrel', () => new THREE.CylinderGeometry(0.07, 0.07, 0.18, 10).rotateZ(Math.PI / 2)), WOOD, 0.1, 0.03, 0.48, 0.5);
  foam(g, 0.66);
  return { g, move: (time) => { rag.rotation.y = Math.sin(time * 1.6) * 0.22; } };
}

/** What the wreck becomes when it is left alone: corals, and fish going round. */
function reef(): Model {
  const g = new THREE.Group();
  put(g, cyl(0.03, 0.036, 0.4, 7), OLD, -0.05, -0.05, 0, 0, 0.24);
  put(g, rock(0.17), 0x9d9284, -0.2, 0, -0.08);
  put(g, rock(0.13), 0xb3a797, 0.22, 0, 0.06);
  const branch = (x: number, z: number, color: number, s: number) => {
    for (const [a, h, t] of [[0, 0.3, 0.1], [2.1, 0.25, 0.4], [4.2, 0.22, 0.45]]) {
      put(g, cyl(0.024 * s, 0.036 * s, h * s, 6), color, x, 0, z, a, 0, t);
      put(g, ball(0.036 * s), color, x + Math.sin(a) * Math.sin(t) * h * s, Math.cos(t) * h * s, z + Math.cos(a) * Math.sin(t) * h * s);
    }
  };
  branch(-0.24, 0.16, 0xff7f6a, 1.1);
  branch(0.12, -0.16, 0xffb84d, 1);
  branch(0.32, 0.2, 0xe86fb0, 0.85);
  put(g, ball(0.1, 1, 0.7, 1), 0xc58bff, 0.02, 0.02, 0.24);
  foam(g, 0.56);
  const all = [0xff8c42, 0xffd75e, 0x4fc3e8].map((c) => fish(c, 0.95));
  all.forEach((f) => g.add(moving(f)));
  return { g, move: (time) => all.forEach((f, k) => {
    const a = time * 0.5 + k * 2.1;
    f.position.set(Math.cos(a) * 0.52, 0.035 + Math.max(0, Math.sin(a * 2 + k)) * 0.05, Math.sin(a) * 0.46);
    f.rotation.y = -a - Math.PI / 2;
  }) };
}

/** Silver fish leaping out of the water, one after another. */
function shoal(): Model {
  const g = new THREE.Group();
  foam(g, 0.6);
  foam(g, 0.34, 0.12, 0.08);
  // a dark shape under them: how many there are
  for (let k = 0; k < 14; k++) {
    const a = k * 2.4, d = 0.1 + ((k * 5) % 9) * 0.05;
    const m = mesh(geo('shoalBack', () => new THREE.SphereGeometry(0.06, 8, 5).scale(1.7, 0.3, 0.6)), toon(k % 3 ? SILVER : 0x9fc4dc), Math.cos(a) * d, 0.012, Math.sin(a) * d);
    m.rotation.y = 0.5;
    g.add(m);
  }
  const all = Array.from({ length: 6 }, (_, k) => {
    const f = fish(k % 3 === 1 ? 0xbcd6ea : SILVER, 1.25);
    g.add(moving(f));
    return f;
  });
  return { g, move: (time) => all.forEach((f, k) => {
    const v = (time * 0.42 + k / 6) % 1, a = k * 1.05, up = v < 0.55 ? v / 0.55 : -1;
    f.visible = up >= 0;
    if (up < 0) return;
    const d = (up - 0.5) * 0.5;
    f.position.set(Math.cos(a) * 0.26 + d, Math.sin(up * Math.PI) * 0.42 - 0.03, Math.sin(a) * 0.3);
    f.rotation.z = Math.cos(up * Math.PI) * 0.95;
  }) };
}

/** Beans on a raft of old doors, waving. */
function raft(): Model {
  const g = new THREE.Group(), all = moving(new THREE.Group());
  g.add(all);
  for (let k = 0; k < 5; k++) put(all, geo('log', () => new THREE.CylinderGeometry(0.06, 0.06, 0.86, 9).rotateZ(Math.PI / 2)), k % 2 ? WOOD : 0x9a6a3e, (k % 2) * 0.03, 0.03, -0.25 + k * 0.125);
  put(all, box(0.4, 0.03, 0.5), 0x4f93b8, 0.16, 0.085, 0);
  put(all, ball(0.02), 0xf0c84a, 0.3, 0.12, 0.14);
  for (const x of [-0.34, 0.38]) put(all, box(0.04, 0.03, 0.6), OLD, x, 0.085, 0);
  put(all, box(0.16, 0.15, 0.16), PLANK, 0.3, 0.11, -0.16, 0.2);
  put(all, box(0.17, 0.025, 0.03), OLD, 0.3, 0.18, -0.075, 0.2);
  put(all, cyl(0.018, 0.022, 0.72, 6), WOOD, -0.28, 0.08, -0.16);
  const flag = moving(mesh(geo('raftFlag', () => new THREE.PlaneGeometry(0.3, 0.2, 6, 1).translate(0.15, 0, 0)), toon(0xff7f50, { side: THREE.DoubleSide }), -0.28, 0.68, -0.16));
  all.add(flag);
  const beans = [[-0.12, 0.1, 0xc7e08a, 1.15], [0.12, 0.12, 0xf0b0a0, 0.95], [-0.02, -0.12, 0xe9dcc0, 0.8]].map(([x, z, c, s]) => {
    const b = moving(new THREE.Group());
    put(b, geo('raftBean', () => new THREE.CapsuleGeometry(0.1, 0.12, 5, 12).translate(0, 0.16, 0)), c, 0, 0, 0);
    for (const k of [-1, 1]) put(b, ball(0.018), 0x2b2440, k * 0.037, 0.225, 0.092);
    const arm = moving(new THREE.Group());
    put(arm, cyl(0.016, 0.016, 0.17, 5), c, 0, 0, 0);
    put(arm, ball(0.028), c, 0, 0.18, 0);
    arm.position.set(0.085, 0.17, 0);
    b.add(arm);
    b.position.set(x, 0.1, z);
    b.scale.setScalar(s);
    all.add(b);
    return { b, arm };
  });
  foam(g, 0.62);
  return { g, move: (time) => {
    all.rotation.set(Math.sin(time * 1.1) * 0.05, 0.3, Math.sin(time * 1.4 + 1) * 0.05);
    all.position.y = Math.sin(time * 1.5) * 0.02;
    flag.rotation.y = Math.sin(time * 2.1) * 0.4;
    beans.forEach(({ b, arm }, k) => {
      arm.rotation.z = -0.35 + Math.sin(time * 6 + k * 2) * 0.55;
      b.position.y = 0.1 + Math.max(0, Math.sin(time * 3 + k * 2)) * 0.03;
    });
  } };
}

const PLACES: Record<SeaKind, () => Model> = { wreck, shoal, raft };

/** The little sail boat of a route: its people's colour in the sail, and what it carries on deck. */
function trader(color: number, cargo: Cargo): THREE.Group {
  const g = new THREE.Group();
  put(g, geo('trHull', () => new THREE.SphereGeometry(0.17, 12, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(0.72, 0.8, 1.6)), 0x9a6a3e, 0, 0.12, 0);
  put(g, geo('trRim', () => new THREE.TorusGeometry(0.17, 0.018, 6, 20).rotateX(Math.PI / 2).scale(0.72, 1, 1.6)), 0xf3e0b5, 0, 0.125, 0);
  put(g, geo('trDeck', () => new THREE.CylinderGeometry(0.165, 0.165, 0.01, 14).scale(0.72, 1, 1.6)), PLANK, 0, 0.115, 0);
  put(g, cyl(0.012, 0.016, 0.52, 6), WOOD, 0, 0.12, 0.03);
  const sail = (k: number) => geo(`trSail${k}`, () => {
    const s = new THREE.Shape();
    if (k) { s.moveTo(0, 0); s.lineTo(0.24, 0); s.lineTo(0, 0.42); } else { s.moveTo(0, 0); s.lineTo(-0.16, 0.02); s.lineTo(0, 0.32); }
    s.closePath();
    // the shape's x runs backward along the boat
    return new THREE.ShapeGeometry(s).rotateY(Math.PI / 2);
  });
  for (const [k, c] of [[1, 0xfff8e6], [0, color]] as const) {
    const m = mesh(sail(k), toon(c, { side: THREE.DoubleSide }), 0, 0.2, k ? 0.01 : 0.05);
    m.rotation.y = 0.35;
    g.add(moving(m));
  }
  put(g, geo('trFlag', () => new THREE.BoxGeometry(0.01, 0.06, 0.12).translate(0, 0, -0.06)), color, 0, 0.62, 0.03);
  if (cargo === 'food') for (const [x, z] of [[-0.04, -0.14], [0.05, -0.12], [0, -0.19]]) put(g, ball(0.05), 0xf0c84a, x, 0.15, z);
  else if (cargo === 'work') { put(g, box(0.1, 0.09, 0.09), PLANK, -0.01, 0.12, -0.15, 0.3); put(g, box(0.06, 0.06, 0.06), WOOD, 0.01, 0.21, -0.15); }
  else for (const [y, c] of [[0.12, 0x3f8fd0], [0.15, 0xd9534f], [0.18, 0x9b5de5]]) put(g, box(0.1, 0.028, 0.08), c, 0, y, -0.15, y * 9);
  g.scale.setScalar(1.35);
  return g;
}

interface Line { key: string; g: THREE.Group; boat: THREE.Group; buoys: THREE.InstancedMesh; at: THREE.Vector3[]; way: THREE.CatmullRomCurve3; len: number; tiles: number[]; t: number; stopped: boolean }

/** They lie at the back of their tile, so a boat can lie in front. */
const BACK = new THREE.Vector3(0, 0, -0.26);
const M4 = new THREE.Matrix4(), V = new THREE.Vector3(), W = new THREE.Vector3();
/** How fast the little boats sail (board units a second), and how long they lie in a harbour. */
const SAIL = 0.85, REST = 2.5;

export class Sea {
  readonly group = new THREE.Group();
  private s: GameState | null = null;
  private readonly places = new Map<number, { key: string; m: Model; glint: THREE.Mesh | null }>();
  private readonly lines = new Map<number, Line>();

  show(s: GameState, board: Board): void {
    if (this.s !== s) this.clear();
    this.s = s;
    const seen = s.players[0].seen;
    const want = new Map<number, { key: string; make: () => Model; fresh: boolean }>();
    for (const p of s.sea ?? []) {
      if (!seen[p.at] || !seaMark(s, p.at)) continue;
      if (p.by < 0) want.set(p.at, { key: p.kind, make: PLACES[p.kind], fresh: true });
      else want.set(p.at, { key: 'reef', make: reef, fresh: false });
    }
    for (const [at, o] of [...this.places]) if (want.get(at)?.key !== o.key) this.dropPlace(at);
    for (const [at, w] of want) {
      if (this.places.has(at)) continue;
      const m = w.make();
      bake(m.g);
      let glint: THREE.Mesh | null = null;
      if (w.fresh) {
        glint = mesh(GLINT(), toon(0xffe07a, { emissive: 0xa07800 }), 0.42, 0.9, 0);
        glint.castShadow = false;
        m.g.add(glint);
      }
      m.g.position.copy(board.top(at)).add(BACK);
      m.g.scale.setScalar(1.15);
      this.group.add(m.g);
      this.places.set(at, { key: w.key, m, glint });
    }
    this.showRoutes(s);
  }

  private showRoutes(s: GameState): void {
    const seen = s.players[0].seen, routes = new Map((s.routes ?? []).map((r) => [r.id, r]));
    const keyOf = (r: Route) => `${r.cargo}|${r.way.map((i) => seen[i]).join('')}|${routeStopped(s, r) >= 0}`;
    for (const [id, l] of [...this.lines]) if (!routes.has(id) || keyOf(routes.get(id)!) !== l.key) this.dropLine(id);
    for (const r of routes.values()) {
      const a = s.cities.find((c) => c.id === r.a), b = s.cities.find((c) => c.id === r.b);
      if (!a || !b || this.lines.has(r.id) || !r.way.some((i) => seen[i])) continue;
      const pt = (i: number) => { const p = center(i, s.w); return new THREE.Vector3(p.x, 0, p.z); };
      const mid = r.way.map(pt);
      // from the shore of one harbour to the shore of the other
      const from = mid[0].clone().lerp(pt(a.at), 0.42), to = mid[mid.length - 1].clone().lerp(pt(b.at), 0.42);
      const way = new THREE.CatmullRomCurve3([from, ...mid, to], false, 'centripetal'), len = way.getLength();
      const color = s.players[r.owner].color, stopped = routeStopped(s, r) >= 0, g = new THREE.Group();
      const n = Math.max(2, Math.round(len / 0.75)), at: THREE.Vector3[] = [], tiles: number[] = [];
      for (let k = 1; k < n; k++) {
        const p = way.getPointAt(k / n), tile = this.tileOf(r.way, mid, p);
        // the boat keeps to one side of its buoys
        const d = way.getTangentAt(k / n);
        if (seen[tile]) at.push(new THREE.Vector3(p.x - d.z * 0.17, 0, p.z + d.x * 0.17));
      }
      for (let k = 0; k <= 40; k++) tiles.push(this.tileOf(r.way, mid, way.getPointAt(k / 40)));
      const buoys = new THREE.InstancedMesh(geo('buoy', () => new THREE.SphereGeometry(0.095, 12, 8)), toon(stopped ? 0x8d8794 : 0xffffff), Math.max(1, at.length));
      const caps = new THREE.InstancedMesh(geo('buoyCap', () => new THREE.ConeGeometry(0.075, 0.19, 10).translate(0, 0.14, 0)), toon(stopped ? 0x5f5a68 : shade(color, 0.78)), Math.max(1, at.length));
      buoys.count = caps.count = at.length;
      caps.instanceMatrix = buoys.instanceMatrix;
      buoys.frustumCulled = caps.frustumCulled = false;
      const boat = trader(color, r.cargo);
      bake(boat);
      g.add(buoys, caps, boat);
      this.group.add(g);
      this.lines.set(r.id, { key: keyOf(r), g, boat, buoys, at, way, len, tiles, t: ((r.id * 37) % 100) / 100, stopped });
    }
  }

  private tileOf(way: number[], mid: THREE.Vector3[], p: THREE.Vector3): number {
    let best = 0, d = Infinity;
    mid.forEach((m, k) => { const e = m.distanceToSquared(p); if (e < d) { d = e; best = k; } });
    return way[best];
  }

  private dropPlace(at: number): void {
    const o = this.places.get(at)!;
    this.group.remove(o.m.g);
    unbake(o.m.g);
    this.places.delete(at);
  }

  private dropLine(id: number): void {
    const l = this.lines.get(id)!;
    this.group.remove(l.g);
    for (const c of l.g.children) if (c instanceof THREE.InstancedMesh) c.dispose();
    unbake(l.boat);
    this.lines.delete(id);
  }

  private clear(): void {
    for (const at of [...this.places.keys()]) this.dropPlace(at);
    for (const id of [...this.lines.keys()]) this.dropLine(id);
  }

  /** How much is drawn (for tests). */
  get counts(): { places: number; fresh: number; routes: number } {
    const l = [...this.places.values()];
    return { places: l.length, fresh: l.filter((o) => o.glint).length, routes: this.lines.size };
  }

  update(dt: number, time: number): void {
    const seen = this.s?.players[0].seen;
    if (!seen) return;
    for (const o of this.places.values()) {
      o.m.move?.(time, dt);
      if (o.glint) {
        o.glint.rotation.y = time * 2.2;
        o.glint.position.y = 0.98 + Math.sin(time * 2.4) * 0.05;
      }
    }
    for (const l of this.lines.values()) {
      l.at.forEach((p, k) => l.buoys.setMatrixAt(k, M4.makeTranslation(p.x, 0.03 + Math.sin(time * 1.8 + k * 0.9) * 0.014, p.z)));
      l.buoys.instanceMatrix.needsUpdate = true;
      // there, a rest, back, a rest
      const sail = l.len / SAIL, all = 2 * (sail + REST);
      if (!l.stopped) l.t = (l.t + dt / all) % 1;
      const now = l.t * all, back = now >= sail + REST, part = Math.min(1, (back ? now - sail - REST : now) / sail);
      const e = part * part * (3 - 2 * part), f = back ? 1 - e : e;
      l.way.getPointAt(f, V);
      l.way.getTangentAt(f, W);
      if (back) W.negate();
      l.boat.position.set(V.x, 0.01 + Math.sin(time * 2 + l.t) * 0.012, V.z);
      l.boat.rotation.set(0, Math.atan2(W.x, W.z), Math.sin(time * 1.4) * 0.05);
      l.boat.visible = !!seen[l.tiles[Math.round(f * 40)]];
    }
  }
}
