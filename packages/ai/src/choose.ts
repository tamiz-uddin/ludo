import { boardOf, legalMoves } from '@ludo/engine';
import type { Color, GameState } from '@ludo/engine';
import { evaluate } from './evaluate.ts';
import type { Weights } from './evaluate.ts';
import { EXPERTS, unpackWeights } from './expert.ts';
import type { Expertise } from './expert.ts';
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

const experts: Partial<Record<Expertise, Network>> = {};

/** The expert for this kind of game, or null if none has learned it. */
function expertFor({ board, rules }: GameState): Network | null {
  if (board === 4 && rules.tokensToFinish !== 4) return null;
  const kind = board === 6 ? 'six' : rules.teams ? 'team' : 'solo';
  return (experts[kind] ??= new Network(unpackWeights(kind), EXPERTS[kind].board));
}

/** From 0 to 1. Players who have finished are left out. */
export type Chances = Partial<Record<Color, number>>;

/**
 * Each player's chance of being the next to finish, which is to win while nobody has. Partners share
 * theirs. Null once the game is over, or for a kind of game no expert has learned.
 */
export function winChances(state: GameState): Chances | null {
  const network = state.phase === 'over' ? null : expertFor(state);
  if (!network) return null;
  const chances = network.chances(state);
  const { colors } = boardOf(state);
  const playing = state.players.filter((c) => state.rules.teams || !state.ranking.includes(c));
  return Object.fromEntries(playing.map((c) => [c, chances[colors.indexOf(c)]!]));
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
  if (level === 'easy') return easy(state, moves, options.random ?? Math.random);
  if (level === 'medium') return medium(state, moves);

  const limits = options.limits ?? DEFAULT_LIMITS;
  // With six players the formula is no better than the medium bot, whatever its weights. There, hard
  // is the expert looking less far ahead.
  const six = state.board === 6;
  const network = level === 'expert' || six ? expertFor(state) : null;
  if (!network) return search(state, (s) => evaluate(s, HARD_WEIGHTS), limits);
  const maxDepth = level === 'expert' ? limits.maxDepth : Math.min(limits.maxDepth, 1);
  return search(state, (s) => network.scores(s), { ...limits, maxDepth });
}
