// The music, as notes on paper: short pieces made fresh each time from a few rules, so nothing loops. The age picks
// the instruments, the planet's health the scale and the pace, and war adds a drum. No sound here (see music.ts).

import { rng } from '../rules/rng';
import type { Age } from '../rules/techs';

export interface Mood {
  age: Age;
  /** The planet's health, 100 to 0. */
  health: number;
  war: boolean;
}

export type Voice = 'kalimba' | 'pad' | 'bass' | 'reed' | 'bell' | 'tap' | 'drum';

export interface Note {
  /** Seconds from the start of the piece. */
  at: number;
  len: number;
  /** MIDI note number (60 is middle C); for tap and drum the pitch is only a colour. */
  pitch: number;
  /** 0 to 1. */
  vol: number;
  voice: Voice;
}

export interface Piece {
  notes: Note[];
  /** Seconds until the last note has faded. */
  length: number;
  root: number;
  scale: number[];
}

/** Scales as steps above the root, and four-bar chord roads through them (as scale degrees of a seven-note scale). */
const MAJOR = [0, 2, 4, 5, 7, 9, 11], DORIAN = [0, 2, 3, 5, 7, 9, 10], MINOR = [0, 2, 3, 5, 7, 8, 10];
/** Degrees the tune may use (five notes: no two of them clash). */
const TUNE_MAJOR = [0, 1, 2, 4, 5], TUNE_MINOR = [0, 2, 3, 4, 6];
const ROADS = {
  bright: [[0, 5, 3, 4], [0, 3, 0, 4], [0, 4, 5, 3], [0, 2, 3, 4]],
  dim: [[0, 3, 0, 6], [0, 6, 3, 0], [0, 3, 4, 0]],
  dark: [[0, 5, 0, 4], [0, 3, 5, 4], [0, 6, 5, 0]],
};
/** Where the tune's notes fall in a bar (in beats), with a gap to breathe. */
const RHYTHMS = [[0, 1, 1.5, 2], [0, 1.5, 2, 3], [0, 0.5, 1, 2.5], [0, 2, 2.5, 3], [0.5, 1, 2, 3], [0, 1, 2]];

export function compose(seed: number, m: Mood): Piece {
  const r = rng(seed), pick = <T>(a: T[]): T => a[Math.floor(r() * a.length)];
  const light = m.health >= 70 && !m.war ? 'bright' : m.health >= 45 && !m.war ? 'dim' : 'dark';
  const scale = light === 'bright' ? MAJOR : light === 'dim' ? DORIAN : MINOR;
  const tuneSet = light === 'bright' ? TUNE_MAJOR : TUNE_MINOR;
  const root = 48 + pick([0, 2, 5, 7]); // C, D, F, or G
  const beat = 60 / (light === 'bright' ? 86 + r() * 10 : light === 'dim' ? 74 + r() * 6 : m.war ? 80 : 60 + r() * 6);
  const bar = beat * 4, notes: Note[] = [];
  const pitchOf = (degree: number, octave = 0): number => root + scale[((degree % 7) + 7) % 7] + 12 * (Math.floor(degree / 7) + octave);
  const add = (voice: Voice, at: number, len: number, pitch: number, vol: number) => notes.push({ voice, at: at + (voice === 'pad' ? 0 : r() * 0.012), len, pitch, vol });

  // two ideas, each two bars long: a shape through the tune's five notes, and a rhythm
  const idea = () => {
    let p = 2 + Math.floor(r() * 4);
    return [0, 1].map(() => pick(RHYTHMS).map((t) => {
      p += pick([-2, -1, -1, 1, 1, 2, 0]);
      p = Math.max(0, Math.min(8, p));
      return { t, p };
    }));
  };
  const A = idea(), B = idea();
  const step = (p: number): number => tuneSet[p % 5] + 7 * Math.floor(p / 5);
  const roadA = pick(ROADS[light]), roadB = pick(ROADS[light]);

  // the piece: A, A told again a little differently, B, and A coming home (four bars each), with a bar to open it
  const parts = [{ i: A, road: roadA, turn: 0 }, { i: A, road: roadA, turn: 1 }, { i: B, road: roadB, turn: 0 }, { i: A, road: roadA, turn: 2 }];
  const lead: Voice = m.age === 'sprout' ? 'kalimba' : m.age === 'steam' ? 'reed' : 'bell';
  const taps = pick([[0, 2.5], [1, 3], [0, 1.5, 3]]);
  let at = 0;
  const chord = (deg: number, t: number, vol: number) => [0, 2, 4].forEach((k) => add('pad', t, bar * 1.05, pitchOf(deg + k), vol));
  chord(0, at, 0.5);
  at += bar;
  parts.forEach((part, n) => {
    for (let b = 0; b < 4; b++) {
      const last = n === parts.length - 1 && b === 3, deg = last ? 0 : part.road[b], t0 = at + b * bar;
      chord(deg, t0, 0.42 + (n === 2 ? 0.12 : 0));
      if (m.age !== 'sprout' || n > 0) {
        add('bass', t0, beat * 1.6, pitchOf(deg, -1), 0.6);
        if (m.age !== 'sprout' && !last) add('bass', t0 + beat * 2, beat * 1.2, pitchOf(deg + 4, -1), 0.45);
      }
      // the tune: a bar in every four is left empty, so it breathes
      if (last) add(lead, t0, bar * 1.4, pitchOf(0, 1), 0.7);
      else if (b !== 3 || part.turn === 1) {
        for (const { t, p } of part.i[b % 2]) {
          const q = part.turn === 1 && b > 1 ? Math.min(8, p + 1) : p;
          add(lead, t0 + t * beat, beat * (lead === 'reed' ? 0.95 : 1.8), pitchOf(step(q), 1), 0.55 + (t === 0 ? 0.2 : 0) + r() * 0.1);
        }
      }
      // from the Steam Age on, the kalimba of the first camp answers under the new tune; the Spark Age ripples
      if (m.age !== 'sprout' && n % 2 === 1 && !last) for (const k of [0.5, 1.5, 3.5]) add('kalimba', t0 + k * beat, beat, pitchOf(deg + pick([0, 2, 4]), 1), 0.26);
      if (m.age === 'spark' && n >= 1 && !last) for (let k = 0; k < 8; k++) add('kalimba', t0 + (k * beat) / 2, beat * 0.8, pitchOf(deg + [0, 2, 4, 7][k % 4], 1), 0.15);
      if (n > 0 && !last && !m.war) for (const k of taps) add('tap', t0 + k * beat, 0.08, 70, 0.32);
      if (m.war && !last) for (const [k, v] of [[0, 0.9], [1.5, 0.45], [2, 0.75], [3.5, 0.4]]) add('drum', t0 + k * beat, 0.35, 36, v);
    }
    at += bar * 4;
  });
  notes.sort((a, b) => a.at - b.at);
  return { notes, root, scale, length: Math.max(...notes.map((n) => n.at + n.len)) + 1.5 };
}

/** Seconds of only wind, waves, and birds between two pieces. */
export const restAfter = (r: () => number): number => 35 + r() * 45;

export interface Place {
  /** 0 to 1: how much sea there is in view. */
  sea: number;
  health: number;
}

/** How strong wind, waves, and birdsong are at a place (also what the tests check). */
export function natureAt(p: Place): { wind: number; waves: number; birds: number; windTone: number } {
  const ill = Math.max(0, Math.min(1, (80 - p.health) / 60));
  return { wind: 0.05 + ill * 0.13, waves: 0.16 * p.sea, birds: p.health >= 55 ? (p.health - 50) / 50 : 0, windTone: 440 - ill * 220 };
}
