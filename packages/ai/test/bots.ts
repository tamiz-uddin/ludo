import type { GameState } from '@ludo/engine';
import { chooseMove } from '../src/index.ts';
import type { Level } from '../src/index.ts';
import { seededRandom } from '../scripts/play.ts';

/** A bot that looks one roll ahead. */
export function bot(level: Level, seed = 1) {
  const random = seededRandom(seed);
  const limits = { maxDepth: 1, timeMs: Infinity };
  return (state: GameState) => chooseMove(state, level, { random, limits });
}

/** One that does not look ahead. It is quick, and compares how well bots judge a position. */
export const judge = (level: Level) => (state: GameState) =>
  chooseMove(state, level, { limits: { maxDepth: 0, timeMs: Infinity } });
