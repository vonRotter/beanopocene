// Music and the sounds of the planet, made in the browser (no sound files). compose.ts writes the pieces; here they
// are played, softly, with quiet minutes between them. Under them lie wind and, near the shore, waves; birds sing
// while the planet is well, and when it is sick there is only a lower, stronger wind.

import { storeGet, storeSet } from '../couch';
import { rng } from '../rules/rng';
import { compose, natureAt, restAfter, type Mood, type Note, type Piece, type Place } from './compose';
import { audioBus, soundOn } from './sound';

const KEY = 'beanopocene.music';
let on = storeGet(KEY) !== 'off';
export const musicOn = (): boolean => on;

/** The music's loudness beside the small sounds (measured: its peaks lie at a click's, its mean well under). */
const LEVEL = 1;

/** The graph for one context: a bus for the music (with a small echo) and one for nature. */
interface Rig {
  ctx: BaseAudioContext;
  music: GainNode;
  nature: GainNode;
  wind: GainNode;
  windTone: BiquadFilterNode;
  waves: GainNode;
  noise: AudioBuffer;
}

export function makeRig(ctx: BaseAudioContext, out: AudioNode): Rig {
  const gain = (v: number, to: AudioNode) => {
    const g = ctx.createGain();
    g.gain.value = v;
    g.connect(to);
    return g;
  };
  const music = gain(LEVEL, out), nature = gain(1.6, out);
  // an echo, so the notes stand in a wide place
  const echo = ctx.createDelay(1), back = gain(0.3, echo), wet = gain(0.22, out), dull = ctx.createBiquadFilter();
  echo.delayTime.value = 0.37;
  dull.type = 'lowpass';
  dull.frequency.value = 1800;
  music.connect(echo);
  echo.connect(dull);
  dull.connect(back);
  dull.connect(wet);
  // noise that turns round without a seam: its end is blended into its start
  const n = ctx.sampleRate * 7, m = ctx.sampleRate, noise = ctx.createBuffer(1, n, ctx.sampleRate), d = noise.getChannelData(0), r = rng(77);
  const raw = Float32Array.from({ length: n + m }, () => r() * 2 - 1);
  for (let i = 0; i < n; i++) d[i] = i < m ? raw[i] * Math.sqrt(i / m) + raw[n + i] * Math.sqrt(1 - i / m) : raw[i];
  const bed = (type: BiquadFilterType, freq: number, q: number) => {
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = gain(0, nature);
    src.buffer = noise;
    src.loop = true;
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    src.connect(f).connect(g);
    src.start();
    return { f, g };
  };
  const wind = bed('bandpass', 420, 0.6), sea = bed('lowpass', 700, 0.2);
  return { ctx, music, nature, wind: wind.g, windTone: wind.f, waves: sea.g, noise };
}

const hz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

/** Plays one note of a piece at the context's time `t`. */
export function playNote(k: Rig, n: Note, t: number): void {
  const { ctx } = k;
  const tone = (freq: number, type: OscillatorType, vol: number, rise: number, len: number, hold: boolean, cut = 0) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + rise);
    if (hold) g.gain.setValueAtTime(vol, t + Math.max(rise, len * 0.65));
    g.gain.exponentialRampToValueAtTime(0.0002, t + len);
    g.gain.linearRampToValueAtTime(0, t + len + 0.02);
    if (cut) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = cut;
      o.connect(f).connect(g).connect(k.music);
    } else o.connect(g).connect(k.music);
    o.start(t);
    o.stop(t + len + 0.05);
    return o;
  };
  const f = hz(n.pitch), v = n.vol;
  switch (n.voice) {
    case 'kalimba':
      tone(f, 'sine', v * 0.3, 0.006, Math.max(0.5, n.len), false);
      tone(f * 2, 'sine', v * 0.06, 0.004, 0.35, false);
      tone(f * 5.4, 'sine', v * 0.035, 0.002, 0.09, false);
      break;
    case 'bell':
      tone(f, 'sine', v * 0.24, 0.008, n.len + 0.7, false);
      tone(f * 3, 'sine', v * 0.045, 0.004, n.len * 0.7, false);
      tone(f * 4.2, 'sine', v * 0.02, 0.003, 0.4, false);
      break;
    case 'reed':
      tone(f, 'triangle', v * 0.2, 0.05, n.len, true, 1900);
      tone(f * 1.004, 'sawtooth', v * 0.05, 0.07, n.len, true, 1300);
      break;
    case 'pad':
      tone(f, 'triangle', v * 0.075, n.len * 0.3, n.len * 1.15, true, 900);
      tone(f * 1.003, 'sine', v * 0.06, n.len * 0.35, n.len * 1.15, true);
      break;
    case 'bass':
      tone(f, 'sine', v * 0.3, 0.02, n.len, false);
      tone(f * 2, 'triangle', v * 0.05, 0.02, n.len * 0.6, false, 700);
      break;
    case 'tap':
    case 'drum': {
      const src = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain(), drum = n.voice === 'drum';
      src.buffer = k.noise;
      fl.type = drum ? 'lowpass' : 'bandpass';
      fl.frequency.value = drum ? 260 : 1500;
      g.gain.setValueAtTime(v * (drum ? 0.5 : 0.22), t);
      g.gain.exponentialRampToValueAtTime(0.0003, t + (drum ? 0.3 : 0.06));
      src.connect(fl).connect(g).connect(k.music);
      src.start(t, (n.at * 1.7) % 5, 0.35);
      if (drum) tone(72, 'sine', v * 0.4, 0.004, 0.32, false).frequency.exponentialRampToValueAtTime(46, t + 0.2);
      break;
    }
  }
}

/** A bird's call: a few quick whistles, one kind of bird or another. */
export function birdCall(k: Rig, t: number, kind: number, vol: number): void {
  const { ctx } = k, calls = [[[0, 3100, 1.25, 0.09], [0.13, 3500, 0.85, 0.1], [0.27, 3100, 1.3, 0.12]], [[0, 2300, 1.02, 0.22], [0.3, 1900, 1, 0.3]], [[0, 4100, 0.8, 0.06], [0.09, 4100, 0.8, 0.06], [0.18, 4100, 0.8, 0.06], [0.27, 4100, 0.8, 0.06]]];
  for (const [d, f, bend, len] of calls[kind % calls.length]) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(f, t + d);
    o.frequency.exponentialRampToValueAtTime(f * bend, t + d + len);
    g.gain.setValueAtTime(0, t + d);
    g.gain.linearRampToValueAtTime(vol, t + d + len * 0.3);
    g.gain.linearRampToValueAtTime(0, t + d + len);
    o.connect(g).connect(k.nature);
    o.start(t + d);
    o.stop(t + d + len + 0.02);
  }
}

const AHEAD = 0.6;

class Player {
  private rig: Rig | null = null;
  private piece: Piece | null = null;
  private start = 0;
  private next = 0;
  /** Context time when the next piece may begin. */
  private restUntil = -1;
  private birdAt = 0;
  private fade: GainNode | null = null;
  private key = '';

  /** Called a few times a second with what the game is like now; `mood` null: no music (nature only). */
  update(mood: Mood | null, place: Place): void {
    const bus = audioBus();
    if (!bus) return;
    const { ctx, out } = bus;
    if (!this.rig) {
      this.rig = makeRig(ctx, out);
      this.fade = this.rig.music;
      this.restUntil = ctx.currentTime + 2.5;
    }
    const k = this.rig, now = ctx.currentTime, a = natureAt(place);
    const live = soundOn() ? 1 : 0;
    k.wind.gain.setTargetAtTime(live * a.wind * (0.75 + 0.25 * Math.sin(now * 0.23) + 0.15 * Math.sin(now * 0.61)), now, 0.8);
    k.windTone.frequency.setTargetAtTime(a.windTone * (1 + 0.2 * Math.sin(now * 0.17)), now, 0.8);
    k.waves.gain.setTargetAtTime(live * a.waves * (0.45 + 0.55 * Math.max(0, Math.sin(now * 0.72)) ** 2), now, 0.35);
    if (!live) {
      this.stop();
      return;
    }
    if (a.birds > 0 && now > this.birdAt) {
      if (this.birdAt > 0) birdCall(k, now + 0.05, Math.floor(Math.random() * 3), 0.02 + Math.random() * 0.03);
      this.birdAt = now + (3 + Math.random() * 9) / a.birds;
    }
    if (!on || !mood) {
      this.stop();
      return;
    }
    // war coming or ending changes the music at once; health and age show from the next piece on
    const key = mood.war ? 'war' : 'peace';
    if (this.piece && key !== this.key) {
      this.stop();
      this.restUntil = now + 1.6;
    }
    if (!this.piece && now >= this.restUntil) {
      this.piece = compose(Math.floor(Math.random() * 1e9), mood);
      this.key = key;
      this.start = now + 0.15;
      this.next = 0;
      this.fade!.gain.cancelScheduledValues(now);
      this.fade!.gain.setValueAtTime(LEVEL, now);
    }
    const p = this.piece;
    if (!p) return;
    while (this.next < p.notes.length && this.start + p.notes[this.next].at < now + AHEAD) {
      const n = p.notes[this.next++], t = this.start + n.at;
      if (t > now - 0.05) playNote(k, n, Math.max(now, t)); // late ones (the page was asleep) are left out
    }
    if (now > this.start + p.length) {
      this.piece = null;
      this.restUntil = now + restAfter(Math.random);
    }
  }

  /** Fades out what plays now. */
  stop(): void {
    if (!this.piece || !this.rig) return;
    this.piece = null;
    const g = this.fade!.gain, now = this.rig.ctx.currentTime;
    g.cancelScheduledValues(now);
    g.setTargetAtTime(0, now, 0.35);
    this.restUntil = now + 1.6;
  }

  get playing(): boolean {
    return !!this.piece;
  }
}

export const player = new Player();

export function setMusic(v: boolean): void {
  on = v;
  storeSet(KEY, v ? 'on' : 'off');
}
