/** Colours in clockwise board order, which is also turn order. */
export const COLORS = ['red', 'green', 'yellow', 'blue'] as const;
export type Color = (typeof COLORS)[number];

export const TOKENS_PER_PLAYER = 4;

/** Squares on the shared outer track. */
export const RING_SIZE = 52;

/**
 * A token's position is its progress along its own path:
 *   -1      in the yard
 *   0..50   on the shared ring (0 is the colour's start square)
 *   51..55  in the colour's private home column
 *   56      home
 */
export const YARD = -1;
export const LAST_RING_PROGRESS = 50;
export const HOME = 56;

const START: Readonly<Record<Color, number>> = { red: 0, green: 13, yellow: 26, blue: 39 };

/** Ring indices where captures cannot happen: four starts and four stars. */
export const SAFE_SQUARES: ReadonlySet<number> = new Set([0, 8, 13, 21, 26, 34, 39, 47]);

/** Shared ring index for a token, or null when it is not on the ring. */
export function ringIndex(color: Color, progress: number): number | null {
  if (progress < 0 || progress > LAST_RING_PROGRESS) return null;
  return (START[color] + progress) % RING_SIZE;
}
