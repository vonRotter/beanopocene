// Many small parts become one mesh, so a model made of thirty pieces is drawn in a stroke or two.

import * as THREE from 'three';
import { mesh, toon } from './look';

/** Marks what moves, or changes its colour, by itself: it is left out of the one mesh. */
export const moving = <T extends THREE.Object3D>(o: T): T => {
  o.userData.moving = true;
  return o;
};

const PAINTED = toon(0xffffff).clone();
PAINTED.vertexColors = true;

/** Makes one mesh of all the still parts of a model (its colours go into the corners), and one of each part that moves
 * as a whole. */
export function bake(root: THREE.Object3D): void {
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
        const g = c.geometry as THREE.BufferGeometry, p = g.getAttribute('position'), n = g.getAttribute('normal'), ix = g.getIndex();
        const k = (c.material as THREE.MeshToonMaterial).color;
        m4.multiplyMatrices(inv, c.matrixWorld);
        nm.getNormalMatrix(m4);
        for (let e = 0, len = ix ? ix.count : p.count; e < len; e++) {
          const i = ix ? ix.getX(e) : e;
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

/** Frees the meshes `bake` made in here. */
export function unbake(root: THREE.Object3D): void {
  root.traverse((x) => { if (x.userData.baked) (x as THREE.Mesh).geometry.dispose(); });
}
