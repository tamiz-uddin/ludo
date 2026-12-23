import { useSettings } from './settings.ts';

/** Short sounds made in code, so there is nothing to download. */
export type Sound = 'roll' | 'hop' | 'capture' | 'home' | 'win' | 'turn';

let context: AudioContext | null = null;
let noise: AudioBuffer | null = null;

/** Browsers only allow sound after a tap or key press, so call this from one. */
export function unlockSound() {
  if (!useSettings.getState().sound) return;
  context ??= new AudioContext();
  if (context.state !== 'running') void context.resume().catch(() => {});
}

interface Shape {
  /** Seconds from now. */
  at?: number;
  length: number;
  volume: number;
}

/** Fade in fast and out smoothly, which avoids clicks. */
function envelope(ctx: AudioContext, { at = 0, length, volume }: Shape): [GainNode, number] {
  const start = ctx.currentTime + at;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
  gain.connect(ctx.destination);
  return [gain, start];
}

function tone(ctx: AudioContext, from: number, to: number, shape: Shape, type: OscillatorType) {
  const [gain, start] = envelope(ctx, shape);
  const source = ctx.createOscillator();
  source.type = type;
  source.frequency.setValueAtTime(from, start);
  source.frequency.exponentialRampToValueAtTime(to, start + shape.length);
  source.connect(gain);
  source.start(start);
  source.stop(start + shape.length);
}

/** A knock, like something small hitting wood. */
function knock(ctx: AudioContext, frequency: number, shape: Shape) {
  if (!noise) {
    noise = ctx.createBuffer(1, ctx.sampleRate / 4, ctx.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  }
  const [gain, start] = envelope(ctx, shape);
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = frequency;
  filter.Q.value = 3;
  const source = ctx.createBufferSource();
  source.buffer = noise;
  source.connect(filter).connect(gain);
  source.start(start);
  source.stop(start + shape.length);
}

export function play(sound: Sound) {
  const ctx = context;
  if (!ctx || ctx.state !== 'running' || !useSettings.getState().sound) return;
  const tune = (notes: number[], gap: number, volume: number) =>
    notes.forEach((note, i) =>
      tone(ctx, note, note, { at: i * gap, length: 0.28, volume }, 'triangle'),
    );
  switch (sound) {
    case 'roll':
      // Timed to the bounces of the die.
      [0.18, 0.54, 0.86].forEach((at, i) =>
        knock(ctx, 1500 - i * 250, { at, length: 0.07, volume: 0.9 - i * 0.2 }),
      );
      break;
    case 'hop':
      knock(ctx, 850, { length: 0.05, volume: 0.6 });
      break;
    case 'capture':
      tone(ctx, 520, 110, { length: 0.35, volume: 0.2 }, 'sawtooth');
      break;
    case 'home':
      tune([523, 659, 784], 0.09, 0.2);
      break;
    case 'win':
      tune([523, 659, 784, 1047, 784, 1047], 0.13, 0.22);
      break;
    case 'turn':
      tune([659, 880], 0.1, 0.12);
      break;
  }
}
