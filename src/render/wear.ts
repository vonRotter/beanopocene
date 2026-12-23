// How worn or lush each tile looks: the planet's health everywhere, and more of it around whoever does the harm or
// the healing. Only for the eye: no rule reads this.

import { within, tileDist } from '../rules/hex';
import { cityFootprint } from '../rules/planet';
import type { GameState } from '../rules/state';

/** The planet's part, 0 (health 90 and up) to 1 (health 15 and below). */
export const sickness = (health: number): number => Math.max(0, Math.min(1, (90 - health) / 75));

/** How far a city's smoke or gardens show, in steps. */
const REACH = 4;
/** Net harm (or healing) per turn that shows at full strength in the city itself. */
const FULL_HARM = 0.3, FULL_HEAL = 0.09;

export interface Wear {
  /** 0 (fresh) to 1 (very worn), by tile. */
  wear: Float32Array;
  /** 0 to 1, by tile: how much flowers here, 1 where the planet is well or a city heals it. */
  bloom: Float32Array;
  /** By city id: how dirty the city's own air is, 0 to 1. */
  smog: Map<number, number>;
}

export function landWear(s: GameState): Wear {
  const n = s.tiles.length, g = sickness(s.health);
  const dirt = new Float32Array(n), green = new Float32Array(n), smog = new Map<number, number>();
  for (const c of s.cities) {
    const f = cityFootprint(s, c), net = f.harm - f.heal;
    const d = Math.min(1, Math.max(0, net / FULL_HARM)), h = Math.min(1, Math.max(0, -net / FULL_HEAL));
    if (d > 0.25) smog.set(c.id, d);
    if (!d && !h) continue;
    for (const i of within(c.at, REACH, s.w, s.h)) {
      const k = 1 - tileDist(c.at, i, s.w) / (REACH + 1);
      dirt[i] = Math.max(dirt[i], d * k);
      green[i] = Math.max(green[i], h * k);
    }
  }
  s.tiles.forEach((t, m) => {
    if (t.imp === 'mine') for (const i of within(m, 1, s.w, s.h)) dirt[i] = Math.max(dirt[i], i === m ? 0.4 : 0.15);
  });
  const wear = new Float32Array(n), bloom = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    wear[i] = Math.max(0, Math.min(1, g * (0.85 - green[i] * 0.3) + dirt[i] * 0.45));
    bloom[i] = Math.max(0, Math.min(1, 0.75 - wear[i] * 1.7 + green[i] * 0.45));
  }
  return { wear, bloom, smog };
}
