import { ANIMATION_MS } from '@ludo/protocol';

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

let query: MediaQueryList | undefined;

export function timing(): Timing {
  query ??= window.matchMedia('(prefers-reduced-motion: reduce)');
  return query.matches ? NONE : FULL;
}

/** Longest step an animation takes in one frame, so a stalled tab does not skip it. */
export const MAX_DELTA = 0.05;
