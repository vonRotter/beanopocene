// Little sounds, made on the spot with Web Audio (no sound files): a hop when a bean walks, a chime for a new city,
// a knock for a finished build, a rising note for a new idea, a thump for a fight, a chord for a wonder. Off with M
// (or in the pause menu); the choice is kept per profile.

import { storeGet, storeSet } from '../couch';

export type Sfx = 'click' | 'hop' | 'found' | 'built' | 'learned' | 'hit' | 'won' | 'lost' | 'wonder' | 'turn' | 'war' | 'peace' | 'sprout' | 'victory' | 'dry' | 'flood' | 'storm' | 'green' | 'worse' | 'better' | 'place' | 'sight' | 'star' | 'giant';

const KEY = 'beanopocene.sound';
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let on = storeGet(KEY) !== 'off';

export const soundOn = (): boolean => on;

export function setSound(v: boolean): void {
  on = v;
  storeSet(KEY, v ? 'on' : 'off');
}

function audio(): AudioContext | null {
  if (!on) return null;
  try {
    if (!ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.32;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

let touched = false;
/** Browsers let a page make sound only after a click or a key. */
for (const e of ['pointerdown', 'keydown']) globalThis.addEventListener?.(e, () => { touched = true; }, { capture: true });
// a page in the background is quiet
globalThis.document?.addEventListener('visibilitychange', () => {
  if (!ctx) return;
  if (document.hidden) void ctx.suspend();
  else void ctx.resume();
});

/** Where the music and the sounds of the planet go: beside the small sounds, or null (sound never came on, or no click yet). */
export function audioBus(): { ctx: AudioContext; out: AudioNode } | null {
  if (!ctx && (!touched || !audio())) return null;
  return ctx && master && !globalThis.document?.hidden ? { ctx, out: master } : null;
}

/** One soft note: a sine (or other wave) with a quick rise and a gentle fall. */
function note(a: AudioContext, freq: number, at: number, len: number, vol = 0.5, type: OscillatorType = 'sine', slide = 0): void {
  const o = a.createOscillator(), g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, at);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), at + len);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(vol, at + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  o.connect(g).connect(master!);
  o.start(at);
  o.stop(at + len + 0.02);
}

/** A short burst of noise (a thump or a knock), through a low-pass filter. */
function noise(a: AudioContext, at: number, len: number, vol: number, cutoff: number): void {
  const n = Math.floor(a.sampleRate * len), buf = a.createBuffer(1, n, a.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2;
  const src = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
  src.buffer = buf;
  f.type = 'lowpass';
  f.frequency.value = cutoff;
  g.gain.value = vol;
  src.connect(f).connect(g).connect(master!);
  src.start(at);
}

// a major scale on C5, for the little tunes
const C = 523.25, E = 659.25, G = 783.99, A = 880, C6 = 1046.5, D = 587.33;

let lastHop = 0;

export function sfx(kind: Sfx): void {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + 0.01;
  switch (kind) {
    case 'click': note(a, 660, t, 0.06, 0.18, 'triangle'); break;
    case 'hop':
      // many beans hopping at once make one sound, not a crowd
      if (t - lastHop < 0.12) return;
      lastHop = t;
      note(a, 380, t, 0.11, 0.25, 'sine', 1.6);
      break;
    case 'found': [C, E, G, C6].forEach((f, k) => note(a, f, t + k * 0.09, 0.35, 0.3, 'triangle')); break;
    case 'built': noise(a, t, 0.08, 0.6, 900); note(a, 330, t, 0.12, 0.25, 'triangle'); noise(a, t + 0.13, 0.08, 0.5, 900); break;
    case 'learned': [G, C6].forEach((f, k) => note(a, f, t + k * 0.1, 0.4, 0.25, 'sine')); note(a, E * 2, t + 0.22, 0.5, 0.12, 'sine'); break;
    case 'hit': noise(a, t, 0.18, 0.9, 500); note(a, 140, t, 0.2, 0.4, 'sine', 0.5); break;
    case 'won': noise(a, t, 0.15, 0.7, 600); [E, G].forEach((f, k) => note(a, f, t + 0.12 + k * 0.08, 0.25, 0.22, 'triangle')); break;
    case 'lost': noise(a, t, 0.15, 0.7, 600); [G, D].forEach((f, k) => note(a, f / 2, t + 0.12 + k * 0.12, 0.3, 0.25, 'triangle')); break;
    case 'wonder': [C, E, G].forEach((f) => note(a, f, t, 1.4, 0.18, 'sine')); [C6, E * 2].forEach((f, k) => note(a, f, t + 0.25 + k * 0.2, 1.0, 0.12, 'sine')); break;
    case 'turn': note(a, 440, t, 0.12, 0.14, 'sine'); note(a, 587.33, t + 0.07, 0.16, 0.12, 'sine'); break;
    case 'war': [0, 0.22, 0.44].forEach((d) => { noise(a, t + d, 0.25, 0.9, 220); note(a, 90, t + d, 0.3, 0.45, 'sine', 0.7); }); break;
    case 'peace': [G, A, C6].forEach((f, k) => note(a, f, t + k * 0.14, 0.6, 0.2, 'sine')); break;
    case 'sprout': note(a, E, t, 0.12, 0.2, 'sine', 1.3); note(a, A, t + 0.1, 0.16, 0.18, 'sine', 1.2); break;
    // the land: dry wind, water coming in, a storm with far thunder, and small bells for land that heals
    case 'dry': noise(a, t, 0.9, 0.3, 1400); noise(a, t + 0.35, 0.8, 0.22, 2400); break;
    case 'flood': noise(a, t, 0.7, 0.5, 700); [420, 560, 380].forEach((f, k) => note(a, f, t + 0.1 + k * 0.13, 0.12, 0.12, 'sine', 1.7)); break;
    case 'storm': noise(a, t, 1.2, 0.25, 3000); noise(a, t + 0.25, 1.4, 1, 130); noise(a, t + 0.6, 1.1, 0.7, 90); break;
    case 'green': [G, C6, E * 2, G * 2].forEach((f, k) => note(a, f, t + k * 0.08, 0.5, 0.12, 'sine')); break;
    case 'worse': [E / 2, D / 2, C / 2].forEach((f, k) => note(a, f, t + k * 0.24, 0.7, 0.24, 'triangle')); break;
    case 'better': [C / 2, E / 2, G / 2, C].forEach((f, k) => note(a, f, t + k * 0.16, 0.7, 0.2, 'triangle')); break;
    // something old opens, a great place comes into view, a veteran's star, a giant turning over
    case 'place': noise(a, t, 0.5, 0.35, 500); [E / 2, G / 2, D, A].forEach((f, k) => note(a, f, t + 0.15 + k * 0.14, 0.7, 0.16, 'sine')); break;
    case 'sight': [C / 2, G / 2, C, E, G, C6].forEach((f, k) => note(a, f, t + k * 0.12, 1.3, 0.15, 'sine')); break;
    case 'star': [G, C6, E * 2].forEach((f, k) => note(a, f, t + k * 0.07, 0.3, 0.2, 'triangle')); break;
    case 'giant': noise(a, t, 0.9, 1, 160); note(a, 70, t, 0.8, 0.5, 'sine', 1.6); note(a, 110, t + 0.5, 0.6, 0.35, 'sine', 0.6); break;
    case 'victory': [C, E, G, C6, G, C6].forEach((f, k) => note(a, f, t + k * 0.13, k === 5 ? 1.2 : 0.3, 0.28, 'triangle')); break;
  }
}
