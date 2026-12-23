import { HOME, ringIndex, SAFE_SQUARES, YARD, applyMove, legalMoves } from '@ludo/engine';
import type { GameState, Move } from '@ludo/engine';
import { captureRisk } from './evaluate.ts';
import type { Weights } from './evaluate.ts';
import { search } from './search.ts';
import type { SearchLimits } from './search.ts';

export const LEVELS = ['easy', 'medium', 'hard'] as const;
export type Level = (typeof LEVELS)[number];

/** Chosen by playing about 90 random sets of weights against each other. */
export const HARD_WEIGHTS: Readonly<Weights> = {
  yard: 35,
  safe: 0,
  danger: 0.3,
  column: 0,
  home: 4,
  tempo: 6,
};

export const HARD_LIMITS: Readonly<SearchLimits> = { maxDepth: 5, timeMs: 300 };

function easy(moves: readonly Move[], random: () => number): number {
  const captures = moves.filter((m) => m.captures.length > 0);
  const options = captures.length > 0 && random() < 0.5 ? captures : moves;
  return options[Math.floor(random() * options.length)]!.token;
}

/** Judges each move on its own, without considering replies. */
function medium(state: GameState, moves: readonly Move[]): number {
  const scores = moves.map(({ color, token, from, to, captures }) => {
    const next = applyMove(state, token).state;
    const fromSquare = ringIndex(color, from);
    const toSquare = ringIndex(color, to);
    let score = to / 10;
    if (from === YARD) score += 12;
    if (to === HOME) score += 15;
    for (const hit of captures) score += 10 + state.tokens[hit.color][hit.token]! / 2;
    if (toSquare !== null && SAFE_SQUARES.has(toSquare)) score += 6;
    if (fromSquare !== null) score += captureRisk(state, color, fromSquare) * from;
    if (toSquare !== null) score -= captureRisk(next, color, toSquare) * to;
    return score;
  });
  return moves[scores.indexOf(Math.max(...scores))]!.token;
}

export interface BotOptions {
  /** Returns 0 up to but not including 1. Only affects the easy bot. */
  random?: () => number;
  limits?: SearchLimits;
}

/**
 * Choose a token for the player to move. Bots see only the current position and
 * roll, never future dice. The state must be in the 'move' phase.
 */
export function chooseMove(state: GameState, level: Level, options: BotOptions = {}): number {
  const moves = legalMoves(state);
  if (moves.length === 0) throw new Error('There is no move to choose');
  if (level === 'easy') return easy(moves, options.random ?? Math.random);
  if (level === 'medium') return medium(state, moves);
  return search(state, HARD_WEIGHTS, options.limits ?? HARD_LIMITS);
}
