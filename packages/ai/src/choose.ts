import { legalMoves } from '@ludo/engine';
import type { GameState } from '@ludo/engine';
import { evaluate } from './evaluate.ts';
import type { Weights } from './evaluate.ts';
import { unpackWeights } from './expert.ts';
import type { Level } from './levels.ts';
import { Network } from './network.ts';
import { search } from './search.ts';
import type { SearchLimits } from './search.ts';
import { easy, medium } from './simple.ts';

/** Chosen by playing about 90 random sets of weights against each other. */
export const HARD_WEIGHTS: Readonly<Weights> = {
  yard: 35,
  safe: 0,
  danger: 0.3,
  column: 0,
  home: 4,
  tempo: 6,
};

/** For the bots that look ahead. */
export const DEFAULT_LIMITS: Readonly<SearchLimits> = { maxDepth: 5, timeMs: 300 };

const experts: { solo?: Network; team?: Network } = {};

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

  const limits = options.limits ?? DEFAULT_LIMITS;
  // The expert has only learned full games on the board for four.
  const known = state.board === 4 && state.rules.tokensToFinish === 4;
  if (level === 'hard' || !known) return search(state, (s) => evaluate(s, HARD_WEIGHTS), limits);
  const { teams } = state.rules;
  const network = (experts[teams ? 'team' : 'solo'] ??= new Network(unpackWeights(teams)));
  return search(state, (s) => network.scores(s), limits);
}
