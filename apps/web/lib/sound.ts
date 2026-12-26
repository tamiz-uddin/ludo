import { YARD, boardOf, ringIndex, sideOf } from '@ludo/engine';
import type { Color, GameState, Move, Result } from '@ludo/engine';
import { isFunny, playFunny } from './funny.ts';
import type { Funny } from './funny.ts';
import { useSettings } from './settings.ts';

/** Recordings, and the silence to skip at the start of each, in seconds. */
const CLIPS = {
  cry: { url: '/sounds/cry.mp3', skip: 0.2 },
  manushPannai: { url: '/sounds/manush-pannai.mp3', skip: 0 },
  /** For the first player to bring every token home. */
  turban: { url: '/sounds/turban.mp3', skip: 0 },
};
type Clip = keyof typeof CLIPS;

/** Everything but the recordings is made in code, so there is nothing to download. */
export type Sound = 'roll' | 'hop' | 'home' | 'win' | 'turn' | Clip | Funny;

/**
 * The sound for a player who has now been captured this many times. After two captures, then after
 * three more, and so on, it is the long one.
 */
export function captureSound(times: number): Clip {
  return times % 5 === 2 || times % 5 === 0 ? 'manushPannai' : 'cry';
}

/**
 * What to play when the die stops, if anything. Early on most rolls cannot be played, so that is only
 * funny with a token out on the board. `luck` is from 0 up to but not including 1, for variety.
 */
export function rollSound(before: GameState, { events }: Result, luck: number): Funny | null {
  if (events.some((e) => e.type === 'forfeited')) return 'raspberry';
  if (events.some((e) => e.type === 'noMove')) {
    const { home } = boardOf(before);
    const isOut = before.tokens[before.current].some((p) => p !== YARD && p !== home);
    return isOut ? (luck < 0.5 ? 'womp' : 'raspberry') : null;
  }
  const rolled = events.find((e) => e.type === 'rolled');
  return rolled?.value === 6 ? (luck < 0.5 ? 'boing' : 'whistle') : null;
}

/** What to play for a move without a capture, by what is on the square it ends on. */
export function moveSound(after: GameState, { color, token, from, to, pairedWith }: Move): Funny | null {
  if (from === YARD) return 'pop';
  const board = boardOf(after);
  const square = ringIndex(board, color, to);
  if (square === null || board.safe.has(square) || pairedWith !== null) return null;
  const isThere = (other: Color) =>
    after.tokens[other].some((p, i) => (other !== color || i !== token) && ringIndex(board, other, p) === square);
  const side = sideOf(after, color);
  // A new pair, or running into someone else's.
  if (side.some(isThere)) return 'quack';
  return after.players.some((other) => !side.includes(other) && isThere(other)) ? 'bonk' : null;
}

let context: AudioContext | null = null;
/** Everything plays through this, then a limiter, so stacked sounds cannot clip or blare. */
let master: GainNode | null = null;
let noise: AudioBuffer | null = null;
const recordings = new Map<Clip, AudioBuffer>();
const loading = new Map<Clip, Promise<void>>();
let playing: { clip: Clip; source: AudioBufferSourceNode; gain: GainNode } | null = null;
/** Every scheduled source, so muting can stop sounds that have not happened yet too. */
const sources = new Set<AudioScheduledSourceNode>();

function track(source: AudioScheduledSourceNode) {
  sources.add(source);
  const ended = source.onended;
  source.onended = (event) => {
    sources.delete(source);
    ended?.call(source, event);
  };
}

function applyVolume() {
  if (!master || !context) return;
  const { sound, volume } = useSettings.getState();
  master.gain.setTargetAtTime(sound ? volume : 0, context.currentTime, 0.02);
}

/** Stop every sound, including ones scheduled for a moment from now. */
export function stopAllSounds() {
  for (const source of [...sources]) {
    try {
      source.stop();
    } catch {
      // Already stopped.
    }
  }
  sources.clear();
  playing = null;
}

// Muting or turning the volume down takes effect at once, not at the next sound.
useSettings.subscribe(({ sound, volume }, before) => {
  if (sound === before.sound && volume === before.volume) return;
  applyVolume();
  if (!sound || volume === 0) stopAllSounds();
});

function resume() {
  if (!context || context.state === 'running') return;
  if (typeof document !== 'undefined' && document.hidden) return;
  if (!useSettings.getState().sound) return;
  void context.resume().catch(() => {});
}

/** Browsers only allow sound after a tap or key press, so call this from one. */
export function unlockSound() {
  if (!useSettings.getState().sound) return;
  if (!context) {
    context = new AudioContext();
    master = context.createGain();
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -18;
    limiter.knee.value = 18;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.24;
    master.connect(limiter).connect(context.destination);
    applyVolume();
    // Phones suspend audio when the tab hides or a call comes in; pick it back up on return.
    context.addEventListener('statechange', resume);
    document.addEventListener('visibilitychange', resume);
    // Recordings load lazily, on first need, not all at unlock.
  }
  resume();
}

/** Fetch and decode one recording, retrying once; a later need retries again after a failure. */
function load(ctx: AudioContext, clip: Clip): Promise<void> {
  const underway = loading.get(clip);
  if (underway) return underway;
  const attempt = (async () => {
    for (let tries = 0; tries < 2; tries++) {
      try {
        const response = await fetch(CLIPS[clip].url);
        if (!response.ok) throw new Error(`No recording at ${CLIPS[clip].url}`);
        recordings.set(clip, await ctx.decodeAudioData(await response.arrayBuffer()));
        return;
      } catch {
        if (tries === 0) await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    }
    // Offline or unreadable. `play` uses a plain sound instead, and tries loading again next time.
  })();
  loading.set(clip, attempt);
  void attempt.finally(() => {
    if (loading.get(clip) === attempt) loading.delete(clip);
  });
  return attempt;
}

/** Cut off a recording that is still playing. */
export function stopClip() {
  if (!playing || !context) return;
  const { source, gain } = playing;
  playing = null;
  // A short fade avoids a click.
  gain.gain.setTargetAtTime(0, context.currentTime, 0.03);
  try {
    source.stop(context.currentTime + 0.2);
  } catch {
    // Already stopped.
  }
}

/** Play a recording in place of any other. Returns false if it cannot be played now. */
function playClip(ctx: AudioContext, clip: Clip): boolean {
  const buffer = recordings.get(clip);
  if (!buffer) {
    void load(ctx, clip); // Ready for next time.
    return false;
  }
  // The first finish happens once a game, so captures do not cut its song short.
  if (playing?.clip === 'turban') return false;
  stopClip();
  const gain = ctx.createGain();
  gain.gain.value = 0.7;
  gain.connect(master ?? ctx.destination);
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.connect(gain);
  track(source);
  source.start(0, CLIPS[clip].skip);
  playing = { clip, source, gain };
  const ended = source.onended;
  source.onended = (event) => {
    if (playing?.source === source) playing = null;
    ended?.call(source, event);
  };
  return true;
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
  gain.connect(master ?? ctx.destination);
  return [gain, start];
}

function tone(ctx: AudioContext, from: number, to: number, shape: Shape, type: OscillatorType) {
  const [gain, start] = envelope(ctx, shape);
  const source = ctx.createOscillator();
  source.type = type;
  source.frequency.setValueAtTime(from, start);
  source.frequency.exponentialRampToValueAtTime(to, start + shape.length);
  source.connect(gain);
  track(source);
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
  track(source);
  source.start(start);
  source.stop(start + shape.length);
}

export function play(sound: Sound) {
  const ctx = context;
  const { sound: on, volume } = useSettings.getState();
  if (!ctx || ctx.state !== 'running' || !on || volume === 0) return;
  applyVolume();
  const tune = (notes: number[], gap: number, level: number) =>
    notes.forEach((note, i) =>
      tone(ctx, note, note, { at: i * gap, length: 0.28, volume: level }, 'triangle'),
    );
  if (isFunny(sound)) {
    playFunny(ctx, sound, master ?? ctx.destination, track);
    return;
  }
  switch (sound) {
    case 'roll':
      // Timed to the bounces of the die.
      [0.4, 0.65, 0.81].forEach((at, i) =>
        knock(ctx, 1500 - i * 250, { at, length: 0.07, volume: 0.9 - i * 0.2 }),
      );
      break;
    case 'hop':
      knock(ctx, 850, { length: 0.05, volume: 0.6 });
      break;
    case 'cry':
    case 'manushPannai':
      if (!playClip(ctx, sound)) {
        tone(ctx, 520, 110, { length: 0.35, volume: 0.2 }, 'sawtooth');
      }
      break;
    case 'home':
      tune([523, 659, 784], 0.09, 0.2);
      break;
    case 'turban':
      if (!playClip(ctx, sound)) play('win');
      break;
    case 'win':
      stopClip();
      tune([523, 659, 784, 1047, 784, 1047], 0.13, 0.22);
      break;
    case 'turn':
      tune([659, 880], 0.1, 0.12);
      break;
  }
}
