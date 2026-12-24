import { YARD, applyMove, boardOf, legalMoves, ringIndex } from '@ludo/engine';
import type { GameState, Move } from '@ludo/engine';
import { captureRisk } from './evaluate.ts';

/**
 * How often the easy bot plays the medium bot's move. On the board for four, a bot that only moves
 * at random loses nearly every game to medium. With this, medium wins about four in five. Six
 * players have more luck in their game, so there random moves are close enough.
 */
const GOOD_MOVES = { 4: 0.7, 6: 0 } as const;

/** Often plays well. Otherwise moves at random, but takes about half of its chances to capture. */
export function easy(state: GameState, moves: readonly Move[], random: () => number): number {
  if (random() < GOOD_MOVES[state.board]) return medium(state, moves);
  const captures = moves.filter((m) => m.captures.length > 0);
  const options = captures.length > 0 && random() < 0.5 ? captures : moves;
  return options[Math.floor(random() * options.length)]!.token;
}

/** Judges each move on its own, without considering replies. */
export function medium(state: GameState, moves: readonly Move[]): number {
  const board = boardOf(state);
  const scores = moves.map(({ color, token, from, to, captures }) => {
    const next = applyMove(state, token).state;
    const fromSquare = ringIndex(board, color, from);
    const toSquare = ringIndex(board, color, to);
    let score = to / 10;
    if (from === YARD) score += 12;
    if (to === board.home) score += 15;
    for (const hit of captures) score += 10 + state.tokens[hit.color][hit.token]! / 2;
    if (toSquare !== null && board.safe.has(toSquare)) score += 6;
    if (fromSquare !== null) score += captureRisk(state, color, fromSquare) * from;
    if (toSquare !== null) score -= captureRisk(next, color, toSquare) * to;
    return score;
  });
  return moves[scores.indexOf(Math.max(...scores))]!.token;
}

/** A sensible move at once, for when a stronger bot cannot run in the background. */
export function chooseQuickMove(state: GameState): number {
  return medium(state, legalMoves(state));
}
