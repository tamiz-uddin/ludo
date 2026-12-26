import { ANIMATION_MS } from '@ludo/protocol';
import { reducedMotion } from '../../lib/settings.ts';

/** Seconds each animation takes. All zero when the player prefers reduced motion. */
export interface Timing {
  readonly roll: number;
  /** Pause on a roll that cannot be played, long enough to read it. */
  readonly hold: number;
  readonly hop: number;
}

const FULL: Timing = {
  roll: ANIMATION_MS.roll / 1000,
  hold: ANIMATION_MS.hold / 1000,
  hop: ANIMATION_MS.hop / 1000,
};
const NONE: Timing = { roll: 0, hold: 0, hop: 0 };

export function timing(): Timing {
  // The player's motion setting wins; 'auto' follows the device. See `reducedMotion`.
  return reducedMotion() ? NONE : FULL;
}

/** Longest step an animation takes in one frame, so a stalled tab does not skip it. */
export const MAX_DELTA = 0.05;

/** Points in a roll, from 0 to 1, where the die strikes the board. */
export const STRIKES = [0.45, 0.72, 0.9];
const PEAKS = [0.8, 0.28, 0.07];

/** Height of a thrown die: up, down, then smaller and smaller bounces. */
export function throwHeight(t: number): number {
  const TOP_AT = 0.2;
  if (t <= 0 || t >= 1) return 0;
  if (t < TOP_AT) return 2.8 * (1 - (1 - t / TOP_AT) ** 2);
  if (t < STRIKES[0]!) return 2.8 * (1 - ((t - TOP_AT) / (STRIKES[0]! - TOP_AT)) ** 2);
  const bounce = STRIKES.findLastIndex((strike) => t >= strike);
  const from = STRIKES[bounce]!;
  const p = (t - from) / ((STRIKES[bounce + 1] ?? 1) - from);
  return PEAKS[bounce]! * 4 * p * (1 - p);
}

export const easeInOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);
export const easeOut = (t: number) => 1 - (1 - t) ** 3;

/** Fall to 0 from 1, bouncing at the end. */
export function drop(t: number): number {
  if (t >= 1) return 0;
  const FLOOR = 0.6;
  if (t < FLOOR) return 1 - (t / FLOOR) ** 2;
  const p = (t - FLOOR) / (1 - FLOOR);
  return 0.09 * 4 * p * (1 - p);
}

/** How long a landing keeps wobbling, in seconds. */
export const WOBBLE_SECONDS = 0.6;

/** Height of a soft body after landing: squashed, then settling at 1. */
export function wobble(seconds: number): number {
  if (seconds >= WOBBLE_SECONDS) return 1;
  return 1 - 0.24 * Math.exp(-8 * seconds) * Math.cos(24 * seconds);
}
