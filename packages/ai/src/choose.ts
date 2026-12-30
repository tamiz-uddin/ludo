import { boardOf, legalMoves } from '@ludo/engine';
import type { BoardSize, Color, GameState } from '@ludo/engine';
import { evaluate } from './evaluate.ts';
import type { Weights } from './evaluate.ts';
import { EXPERTS, unpackWeights } from './expert.ts';
import type { Expertise } from './expert.ts';
import type { Level } from './levels.ts';
import { Network } from './network.ts';
import { search } from './search.ts';
import type { SearchLimits, SearchStats } from './search.ts';
import { easy, medium } from './simple.ts';

/** Chosen by playing about 90 random sets of weights against each other. */
export const HARD_WEIGHTS: Readonly<Weights> = {
  yard: 35,
  safe: 0,
  danger: 0.3,
  column: 0,
  home: 4,
  tempo: 6,
  spare: 0.2,
};

/** For the bots that look ahead. */
export const DEFAULT_LIMITS: Readonly<SearchLimits> = { maxDepth: 5, timeMs: 300 };

const experts: Partial<Record<Expertise, Network>> = {};

/** The expert for this kind of game, or null if none has learned it. */
function expertFor({ board, rules }: GameState): Network | null {
  if (board === 4 && rules.tokensToFinish !== 4) return null;
  // They learned that every token has to get home, so they lose nine games in ten to the formula
  // when one is enough. Hard and expert both use the formula there and are about as strong, until
  // an expert is trained for it. Needing a capture first changes little: with every token to bring
  // home the experts still win three in four, though they do not know that their column is shut.
  if (rules.oneHomeWins) return null;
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
  /** Filled in with what the search did, for hard and expert. */
  stats?: SearchStats;
}

/**
 * The limits a level actually searches with on a board, given the caller's
 * budget. On the board for six, hard and expert share the expert network, so
 * depth is what separates them — and deeper is not better there: in the
 * 2026-12-26 benchmark a depth-2 network bot beat medium 61% (500 games),
 * while searching deeper than that lost to the depth-2 bot (expert at local
 * limits won 40% of 30, at server limits 34% of 50, fixed depth 3 won 40% of
 * 20). The six-player network was trained by judging positions, and deep
 * max-n search amplifies its errors against five opponents. So expert is
 * capped at the depth that measured strongest, hard one roll behind it, and
 * the ladder stays apart in both regimes. Retraining the six-player network
 * is the fix that could lift this cap.
 */
export function effectiveLimits(
  level: Level,
  board: BoardSize,
  limits: SearchLimits,
): SearchLimits {
  if (board !== 6) return limits;
  if (level === 'hard') return { ...limits, maxDepth: Math.min(limits.maxDepth, 1) };
  if (level === 'expert') return { ...limits, maxDepth: Math.min(limits.maxDepth, 2) };
  return limits;
}

/**
 * Search budget for bots in online rooms, where every room shares one thread.
 * Board-6 levels get their effective depths (hard 1, expert 2) inside the
 * same 25 ms; everything else searches depth 2.
 */
export function onlineBotLimits(level: Level, board: BoardSize): SearchLimits {
  if (board === 6 && level === 'hard') return { maxDepth: 1, timeMs: 25 };
  return { maxDepth: 2, timeMs: 25 };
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

  const limits = effectiveLimits(level, state.board, options.limits ?? DEFAULT_LIMITS);
  // With six players the formula is no better than the medium bot, whatever its weights. There, hard
  // is the expert looking less far ahead.
  const six = state.board === 6;
  const network = level === 'expert' || six ? expertFor(state) : null;
  if (!network) return search(state, (s) => evaluate(s, HARD_WEIGHTS), limits, options.stats);
  return search(state, (s) => network.scores(s), limits, options.stats);
}
