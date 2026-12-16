// Pointy-top hexes in "odd-r" offset rows: tile (c, r) sits in column c of row r, and odd rows are pushed half a
// tile to the right. Tiles are stored in one array, index = r * w + c. Distances use axial coordinates.

export const SQRT3 = Math.sqrt(3);

/** Axial q for an offset tile (axial r is the row). */
export const axialQ = (c: number, r: number): number => c - (r - (r & 1)) / 2;

/** Steps between two tiles. */
export function dist(c1: number, r1: number, c2: number, r2: number): number {
  const q1 = axialQ(c1, r1), q2 = axialQ(c2, r2);
  const dq = q1 - q2, dr = r1 - r2;
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
}

// the six neighbours in axial steps, clockwise from east
const AX = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]] as const;

/** Neighbouring tile indices (only those on the map), in a fixed order. */
export function neighbors(i: number, w: number, h: number): number[] {
  const c = i % w, r = (i - c) / w;
  const q = axialQ(c, r);
  const out: number[] = [];
  for (const [dq, dr] of AX) {
    const nr = r + dr;
    if (nr < 0 || nr >= h) continue;
    const nc = q + dq + (nr - (nr & 1)) / 2;
    if (nc < 0 || nc >= w) continue;
    out.push(nr * w + nc);
  }
  return out;
}

/** Tile indices within `radius` steps of tile i (i itself included). */
export function within(i: number, radius: number, w: number, h: number): number[] {
  const c = i % w, r = (i - c) / w;
  const out: number[] = [];
  for (let rr = Math.max(0, r - radius); rr <= Math.min(h - 1, r + radius); rr++) {
    for (let cc = Math.max(0, c - radius - 1); cc <= Math.min(w - 1, c + radius + 1); cc++) {
      if (dist(c, r, cc, rr) <= radius) out.push(rr * w + cc);
    }
  }
  return out;
}

export const tileDist = (a: number, b: number, w: number): number => dist(a % w, Math.floor(a / w), b % w, Math.floor(b / w));

/** The middle of a tile on the board (tile size 1 = centre to corner). */
export function center(i: number, w: number): { x: number; z: number } {
  const c = i % w, r = (i - c) / w;
  return { x: SQRT3 * (c + 0.5 * (r & 1)), z: 1.5 * r };
}

/** The tile under a board point, or -1 off the map. */
export function tileAt(x: number, z: number, w: number, h: number): number {
  // to fractional axial, then round in cube coordinates
  const q = (SQRT3 / 3) * x - z / 3;
  const r = (2 / 3) * z;
  const s = -q - r;
  let rq = Math.round(q), rr = Math.round(r);
  const rs = Math.round(s);
  const dq = Math.abs(rq - q), dr = Math.abs(rr - r), ds = Math.abs(rs - s);
  if (dq > dr && dq > ds) rq = -rr - rs;
  else if (dr > ds) rr = -rq - rs;
  const c = rq + (rr - (rr & 1)) / 2;
  if (rr < 0 || rr >= h || c < 0 || c >= w) return -1;
  return rr * w + c;
}
