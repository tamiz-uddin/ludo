import { applyMove, applyRoll, boardOf, dieChances, legalMoves } from '@ludo/engine';
import type { GameState, Move } from '@ludo/engine';
import type { Scores } from './evaluate.ts';

export interface SearchLimits {
  /** Most future rolls to look ahead. */
  maxDepth: number;
  /** Stop after this long and use the deepest finished search. */
  timeMs: number;
}

/** Judges a position without looking ahead. */
export type Judge = (state: GameState) => Scores;

class OutOfTime extends Error {}

/**
 * Tokens on the same square have the same moves, so keep one of each. A third token there can also
 * move without the pair, and then it goes further.
 */
export function distinctMoves(state: GameState): Move[] {
  const seen = new Set<number>();
  return legalMoves(state).filter(({ from, to }) => {
    const key = from * 100 + to;
    return !seen.has(key) && seen.add(key);
  });
}

/**
 * Expectiminimax: average over the six dice results by how likely each is, and let whoever is moving
 * pick what is best for them. With more than 2 players this is the max-n variant.
 */
export function search(state: GameState, judge: Judge, limits: SearchLimits): number {
  const moves = distinctMoves(state);
  if (moves.length === 1) return moves[0]!.token;

  const deadline = performance.now() + limits.timeMs;
  let visits = 0;
  const { colors } = boardOf(state);

  function afterRoll(position: GameState, depth: number): Scores {
    if (depth === 0 || position.phase === 'over') return judge(position);
    if ((++visits & 7) === 0 && performance.now() > deadline) throw new OutOfTime();
    const total: Scores = colors.map(() => 0);
    const chances = dieChances(position);
    for (let die = 1; die <= 6; die++) {
      const rolled = applyRoll(position, die).state;
      const scores =
        rolled.phase === 'move' ? bestReply(rolled, depth - 1) : afterRoll(rolled, depth - 1);
      for (let i = 0; i < total.length; i++) total[i]! += scores[i]! * chances[die - 1]!;
    }
    return total;
  }

  function bestReply(position: GameState, depth: number): Scores {
    const me = colors.indexOf(position.current);
    let best: Scores | null = null;
    for (const move of distinctMoves(position)) {
      const scores = afterRoll(applyMove(position, move.token).state, depth);
      if (best === null || scores[me]! > best[me]!) best = scores;
    }
    return best!;
  }

  const me = colors.indexOf(state.current);
  const after = moves.map((m) => applyMove(state, m.token).state);
  let choice = moves[0]!.token;
  try {
    for (let depth = 0; depth <= limits.maxDepth; depth++) {
      const scores = after.map((position) => afterRoll(position, depth)[me]!);
      choice = moves[scores.indexOf(Math.max(...scores))]!.token;
    }
  } catch (error) {
    if (!(error instanceof OutOfTime)) throw error;
  }
  return choice;
}
