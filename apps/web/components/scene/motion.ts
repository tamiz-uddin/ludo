/** Seconds each animation takes. All zero when the player prefers reduced motion. */
export interface Timing {
  readonly roll: number;
  /** Pause on a roll that cannot be played, long enough to read it. */
  readonly hold: number;
  readonly hop: number;
}

const FULL: Timing = { roll: 0.9, hold: 1.1, hop: 0.19 };
const NONE: Timing = { roll: 0, hold: 0, hop: 0 };

let query: MediaQueryList | undefined;

export function timing(): Timing {
  query ??= window.matchMedia('(prefers-reduced-motion: reduce)');
  return query.matches ? NONE : FULL;
}

/** Longest step an animation takes in one frame, so a stalled tab does not skip it. */
export const MAX_DELTA = 0.05;
