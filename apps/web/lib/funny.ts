import type { Reaction } from '@ludo/protocol';

/** Cartoon sounds, made in code like the plain ones in `sound.ts`. */
export type Funny =
  | 'boing'
  | 'whistle'
  | 'womp'
  | 'raspberry'
  | 'pop'
  | 'quack'
  | 'bonk'
  | 'giggle'
  | 'wolfWhistle'
  | 'gasp'
  | 'whimper'
  | 'growl'
  | 'whoosh'
  | 'claps'
  | 'ding';

export const REACTION_SOUND: Readonly<Record<Reaction, Funny>> = {
  '👍': 'ding',
  '😂': 'giggle',
  '😍': 'wolfWhistle',
  '😮': 'gasp',
  '😢': 'whimper',
  '😡': 'growl',
  '🔥': 'whoosh',
  '👏': 'claps',
};

interface Voice {
  /** Seconds from now. */
  at?: number;
  length: number;
  volume: number;
  type?: OscillatorType;
  /** Shakes the pitch: how many times a second, and by how many hertz. */
  wobble?: [rate: number, depth: number];
  /** Lets through mostly this frequency, like the shape of a mouth. */
  mouth?: number;
}

/** Hold a steady volume with soft ends. */
function shape(ctx: BaseAudioContext, { at = 0, length, volume }: Voice): [GainNode, number] {
  const start = ctx.currentTime + at;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(volume, start + 0.012);
  gain.gain.setValueAtTime(volume, start + length * 0.6);
  gain.gain.linearRampToValueAtTime(0, start + length);
  gain.connect(ctx.destination);
  return [gain, start];
}

function mouthOf(ctx: BaseAudioContext, frequency: number, out: AudioNode): AudioNode {
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = frequency;
  filter.Q.value = 2;
  filter.connect(out);
  return filter;
}

/** A pitch that slides evenly through these frequencies. */
function slide(ctx: BaseAudioContext, pitches: readonly number[], voice: Voice) {
  const [gain, start] = shape(ctx, voice);
  const { length, type = 'sine', wobble, mouth } = voice;
  const source = ctx.createOscillator();
  source.type = type;
  source.frequency.setValueAtTime(pitches[0]!, start);
  pitches.slice(1).forEach((pitch, i) => {
    source.frequency.exponentialRampToValueAtTime(pitch, start + (length * (i + 1)) / (pitches.length - 1));
  });
  if (wobble) {
    const shake = ctx.createOscillator();
    const depth = ctx.createGain();
    shake.frequency.value = wobble[0];
    depth.gain.value = wobble[1];
    shake.connect(depth).connect(source.frequency);
    shake.start(start);
    shake.stop(start + length);
  }
  source.connect(mouth ? mouthOf(ctx, mouth, gain) : gain);
  source.start(start);
  source.stop(start + length);
}

/** A rush of air, moving from one frequency to another. */
function air(ctx: BaseAudioContext, from: number, to: number, voice: Voice) {
  const [gain, start] = shape(ctx, voice);
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * voice.length), ctx.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.value = 1.2;
  filter.frequency.setValueAtTime(from, start);
  filter.frequency.exponentialRampToValueAtTime(to, start + voice.length);
  source.connect(filter).connect(gain);
  source.start(start);
}

const SOUNDS: Readonly<Record<Funny, (ctx: BaseAudioContext) => void>> = {
  /** A spring. */
  boing: (ctx) => slide(ctx, [150, 420, 260, 340], { length: 0.6, volume: 0.3, type: 'triangle', wobble: [24, 60] }),
  whistle: (ctx) => slide(ctx, [450, 1500, 1500, 1900], { length: 0.55, volume: 0.13, wobble: [9, 25] }),
  /** A trombone that is sorry for you. */
  womp: (ctx) => {
    [233, 220, 208].forEach((pitch, i) =>
      slide(ctx, [pitch, pitch * 0.97], { at: i * 0.26, length: 0.23, volume: 0.55, type: 'sawtooth', mouth: 620 }),
    );
    slide(ctx, [196, 165], { at: 0.78, length: 0.75, volume: 0.55, type: 'sawtooth', mouth: 580, wobble: [6, 9] });
  },
  raspberry: (ctx) =>
    slide(ctx, [105, 80, 95, 55], { length: 0.65, volume: 0.6, type: 'sawtooth', mouth: 550, wobble: [31, 38] }),
  /** A cork. */
  pop: (ctx) => slide(ctx, [260, 1150], { length: 0.09, volume: 0.35 }),
  quack: (ctx) => {
    for (const at of [0, 0.2]) {
      slide(ctx, [330, 390, 250], { at, length: 0.15, volume: 0.6, type: 'sawtooth', mouth: 1150 });
    }
  },
  /** A pan on a head. */
  bonk: (ctx) => {
    slide(ctx, [420, 130], { length: 0.16, volume: 0.4, type: 'triangle' });
    slide(ctx, [1270, 1240], { length: 0.4, volume: 0.06 });
  },
  giggle: (ctx) =>
    [430, 480, 440, 400, 360, 320].forEach((pitch, i) =>
      slide(ctx, [pitch * 1.25, pitch], { at: i * 0.12, length: 0.09, volume: 0.6, type: 'sawtooth', mouth: 950 }),
    ),
  wolfWhistle: (ctx) => {
    slide(ctx, [700, 1700], { length: 0.32, volume: 0.13 });
    slide(ctx, [700, 1450, 600], { at: 0.42, length: 0.5, volume: 0.13 });
  },
  gasp: (ctx) => {
    air(ctx, 700, 2600, { length: 0.28, volume: 0.2 });
    slide(ctx, [300, 820], { at: 0.05, length: 0.32, volume: 0.45, type: 'sawtooth', mouth: 800 });
  },
  whimper: (ctx) => slide(ctx, [720, 640, 680, 420], { length: 0.85, volume: 0.2, type: 'triangle', wobble: [7, 32] }),
  growl: (ctx) =>
    slide(ctx, [85, 125, 75], { length: 0.6, volume: 0.6, type: 'sawtooth', mouth: 420, wobble: [23, 22] }),
  whoosh: (ctx) => air(ctx, 280, 3200, { length: 0.55, volume: 0.45 }),
  claps: (ctx) =>
    [0, 0.13, 0.25, 0.39, 0.51].forEach((at) => air(ctx, 1700, 1100, { at, length: 0.05, volume: 0.6 })),
  ding: (ctx) => {
    slide(ctx, [880, 880], { length: 0.14, volume: 0.15, type: 'triangle' });
    slide(ctx, [1320, 1320], { at: 0.11, length: 0.35, volume: 0.15, type: 'triangle' });
  },
};

export const FUNNY = Object.keys(SOUNDS) as Funny[];

export const isFunny = (sound: string): sound is Funny => sound in SOUNDS;

export const playFunny = (ctx: BaseAudioContext, sound: Funny) => SOUNDS[sound](ctx);
