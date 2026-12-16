// Shared materials and helpers for the toon look: three light steps, cached materials and geometries.

import * as THREE from 'three';

let ramp: THREE.DataTexture | null = null;
/** The three-step light ramp every toon material uses. */
export function toonRamp(): THREE.DataTexture {
  if (ramp) return ramp;
  const d = new Uint8Array([120, 120, 120, 255, 200, 200, 200, 255, 255, 255, 255, 255]);
  ramp = new THREE.DataTexture(d, 3, 1, THREE.RGBAFormat);
  ramp.minFilter = ramp.magFilter = THREE.NearestFilter;
  ramp.generateMipmaps = false;
  ramp.needsUpdate = true;
  return ramp;
}

const mats = new Map<string, THREE.MeshToonMaterial>();
/** A cached toon material in one colour (do not change it: it is shared). */
export function toon(color: number, opts: { transparent?: boolean; opacity?: number; emissive?: number; side?: THREE.Side } = {}): THREE.MeshToonMaterial {
  const key = `${color}|${opts.transparent ?? false}|${opts.opacity ?? 1}|${opts.emissive ?? 0}|${opts.side ?? 0}`;
  let m = mats.get(key);
  if (!m) {
    m = new THREE.MeshToonMaterial({
      color, gradientMap: toonRamp(), transparent: opts.transparent ?? false, opacity: opts.opacity ?? 1,
      emissive: opts.emissive ?? 0, side: opts.side ?? THREE.FrontSide,
    });
    mats.set(key, m);
  }
  return m;
}

/** A toon material of its own (one that will be recoloured or faded). */
export const ownToon = (color: number, opts: THREE.MeshToonMaterialParameters = {}): THREE.MeshToonMaterial =>
  new THREE.MeshToonMaterial({ color, gradientMap: toonRamp(), ...opts });

const geos = new Map<string, THREE.BufferGeometry>();
/** A cached geometry. */
export function geo<T extends THREE.BufferGeometry>(key: string, make: () => T): T {
  let g = geos.get(key);
  if (!g) {
    g = make();
    geos.set(key, g);
  }
  return g as T;
}

export function mesh(g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  o.castShadow = true;
  return o;
}

/** A pointy-top hexagon shape (corner radius r). */
export function hexShape(r: number): THREE.Shape {
  const s = new THREE.Shape();
  for (let k = 0; k < 6; k++) {
    const a = Math.PI / 2 + (k * Math.PI) / 3;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    if (k === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  }
  s.closePath();
  return s;
}

export function shade(hex: number, f: number): number {
  return new THREE.Color(hex).multiplyScalar(f).getHex();
}
