// A small picture of a kind of world, for the page where you choose one: a real map from the generator, seen from above.

import { FRESH } from '../render/board';
import { generate } from '../rules/mapgen';
import type { WorldId } from '../rules/worlds';
import { css } from './hud';

const W = 30, H = 20;

/** Draws an example of this kind of world (always the same one) with a dot where each people starts. */
export function drawWorld(cv: HTMLCanvasElement, kind: WorldId, colors: number[], seed = 7): void {
  const world = generate(seed, W, H, 3, kind);
  const k = 7 * Math.min(2, devicePixelRatio || 1), up = k * 0.87;
  cv.width = Math.round((W + 0.5) * k);
  cv.height = Math.round((H + 0.3) * up);
  const g = cv.getContext('2d')!;
  g.fillStyle = css(FRESH.ocean);
  g.fillRect(0, 0, cv.width, cv.height);
  world.tiles.forEach((t, i) => {
    if (t.t === 'ocean') return;
    const c = i % W, r = Math.floor(i / W);
    g.fillStyle = css(FRESH[t.t]);
    g.fillRect(Math.round((c + 0.5 * (r & 1)) * k), Math.round(r * up), Math.ceil(k), Math.ceil(up) + 1);
  });
  world.starts.forEach((i, p) => {
    const c = i % W, r = Math.floor(i / W);
    g.beginPath();
    g.arc((c + 0.5 + 0.5 * (r & 1)) * k, (r + 0.5) * up, k * 0.95, 0, Math.PI * 2);
    g.fillStyle = css(colors[p]);
    g.fill();
    g.lineWidth = k * 0.3;
    g.strokeStyle = '#2b2440';
    g.stroke();
  });
}
