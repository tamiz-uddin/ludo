import { createGame } from '../src/index.ts';
import type { BoardSize, Color, GameState, Rules } from '../src/index.ts';

/** A game with tokens placed by hand. Unlisted colours stay in the yard. */
export function setup(
  tokens: Partial<Record<Color, number[]>>,
  options: { players?: Color[]; rules?: Partial<Rules>; current?: Color; board?: BoardSize } = {},
): GameState {
  const game = createGame(options.players ?? ['red', 'yellow'], options.rules, options.board);
  return {
    ...game,
    tokens: { ...game.tokens, ...tokens },
    current: options.current ?? game.current,
  };
}

/** Repeatable random numbers for tests (mulberry32). Not for real dice. */
export function seededRandom(seed: number): (max: number) => number {
  let a = seed;
  return (max) => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 2 ** 32) * max);
  };
}
