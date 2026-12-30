export type BoardSize = 4 | 6;

/** Every colour there is. Each board uses its own, in its own order. */
export const ALL_COLORS = ['red', 'green', 'yellow', 'blue', 'purple', 'pink'] as const;
export type Color = (typeof ALL_COLORS)[number];

/** A value for every colour, including those not on the board. */
export function perColor<T>(value: (color: Color) => T): Record<Color, T> {
  return Object.fromEntries(ALL_COLORS.map((c) => [c, value(c)])) as Record<Color, T>;
}

/** Shared squares from one colour's start to the next. */
export const SQUARES_PER_COLOR = 13;
const HOME_COLUMN = 5;

/**
 * A token's position is its progress along its own path. On the board for four:
 *   -1      in the yard
 *   0..50   on the shared ring (0 is the colour's start square)
 *   51..55  in the colour's private home column
 *   56      home
 * On the board for six the ring is longer, so its last square is 76 and home is 82.
 */
export const YARD = -1;

export interface Board {
  readonly size: BoardSize;
  /** Clockwise, which is also turn order. */
  readonly colors: readonly Color[];
  /** Squares on the shared ring. */
  readonly ringSize: number;
  /** Progress on the last shared square before the home column. */
  readonly lastRing: number;
  /** Progress of a token that is home. */
  readonly home: number;
  /** Ring index where each colour starts. */
  readonly start: Readonly<Partial<Record<Color, number>>>;
  /** Ring indices where captures cannot happen. */
  readonly safe: ReadonlySet<number>;
}

/** The safe squares of each colour's stretch: its start, and a star eight squares on. */
const SAFE = [0, 8];

function createBoard(size: BoardSize, colors: readonly Color[]): Board {
  const ringSize = size * SQUARES_PER_COLOR;
  // A token turns off one square short of its own start, and never stands on that square.
  const lastRing = ringSize - 2;
  const starts = colors.map((_, i) => i * SQUARES_PER_COLOR);
  return {
    size,
    colors,
    ringSize,
    lastRing,
    home: lastRing + HOME_COLUMN + 1,
    start: Object.fromEntries(colors.map((color, i) => [color, starts[i]!])),
    safe: new Set(starts.flatMap((start) => SAFE.map((square) => start + square))),
  };
}

export const BOARDS: Readonly<Record<BoardSize, Board>> = {
  4: createBoard(4, ['red', 'green', 'yellow', 'blue']),
  // Similar colours sit apart.
  6: createBoard(6, ['red', 'green', 'pink', 'blue', 'yellow', 'purple']),
};

/** The colours on the board for four. */
export const COLORS = BOARDS[4].colors;

export function boardOf({ board }: { readonly board: BoardSize }): Board {
  return BOARDS[board];
}

/** How many squares a move covers, also when the token passes its own start and goes round again. */
export function stepsOf(board: Board, { from, to }: { readonly from: number; readonly to: number }): number {
  return to > from ? to - from : to - from + board.ringSize;
}

/** Shared ring index for a token, or null when it is not on the ring. */
export function ringIndex(board: Board, color: Color, progress: number): number | null {
  if (progress < 0 || progress > board.lastRing) return null;
  return (board.start[color]! + progress) % board.ringSize;
}
