import { YARD, applyMove, boardOf, legalMoves, ringIndex, sideOf } from '@ludo/engine';
import type { GameState, Move } from '@ludo/engine';
import { captureRisk } from './evaluate.ts';

/**
 * How often the easy bot plays the medium bot's move. On the board for four, a bot that only moves
 * at random loses nearly every game to medium. With this, medium wins about four in five. Six
 * players have more luck in their game, so a third of good moves is enough there for a similar step.
 */
const GOOD_MOVES = { 4: 0.7, 6: 0.35 } as const;

/** Often plays well. Otherwise moves at random, but takes about half of its chances to capture. */
export function easy(state: GameState, moves: readonly Move[], random: () => number): number {
  if (random() < GOOD_MOVES[state.board]) return medium(state, moves);
  const captures = moves.filter((m) => m.captures.length > 0);
  const options = captures.length > 0 && random() < 0.5 ? captures : moves;
  return options[Math.floor(random() * options.length)]!.token;
}

/**
 * Judges each move on its own, without considering replies. Beyond progress,
 * captures and danger, it values forming a pair (which cannot be captured by a
 * lone token and blocks the square), landing that pair in front of opponents,
 * joining a partner in a team game, and keeping the turn with a bonus roll.
 * Leaving a safe square costs a little, so a token only gives one up for a
 * reason. When the mover has finished in a team game, the moves are its
 * partner's, and the same scoring helps the partner.
 */
export function medium(state: GameState, moves: readonly Move[]): number {
  const board = boardOf(state);
  const scores = moves.map(({ color, token, from, to, pairedWith, captures }) => {
    const next = applyMove(state, token).state;
    const fromSquare = ringIndex(board, color, from);
    const toSquare = ringIndex(board, color, to);
    let score = to / 10;
    // Only the token in front has to arrive.
    if (state.rules.oneHomeWins) score += to === board.home ? 1000 : to / 5;
    if (from === YARD) score += 12;
    if (to === board.home) score += 15;
    for (const hit of captures) score += 10 + state.tokens[hit.color][hit.token]! / 2;
    if (toSquare !== null && board.safe.has(toSquare)) score += 6;
    if (fromSquare !== null) score += captureRisk(state, color, fromSquare) * from;
    if (toSquare !== null) score -= captureRisk(next, color, toSquare) * to;

    // A bonus roll keeps the turn. On a six every move earns it, so this only
    // separates captures and homecomings from ordinary moves.
    if (next.phase === 'roll' && next.current === state.current) score += 4;
    // Giving up a safe square for an ordinary one.
    if (
      fromSquare !== null &&
      board.safe.has(fromSquare) &&
      toSquare !== null &&
      !board.safe.has(toSquare)
    ) {
      score -= 2;
    }

    if (toSquare !== null && !board.safe.has(toSquare)) {
      const side = sideOf(state, color);
      let own = 0;
      let partner = 0;
      for (const member of side) {
        for (const progress of next.tokens[member]) {
          if (ringIndex(board, member, progress) !== toSquare) continue;
          own++;
          if (member !== color) partner++;
        }
      }
      if (own >= 2) {
        // Forming a pair, rather than moving one that already stands. Joining
        // a partner counts for a little more: it helps them as well.
        if (pairedWith === null) score += 5 + (partner > 0 ? 2 : 0);
        // A pair in front of opponents blocks their path. Count the tokens
        // that would run into it within one roll, up to a point.
        if (state.rules.blocks) {
          let blocked = 0;
          for (const other of state.players) {
            if (side.includes(other)) continue;
            for (const progress of next.tokens[other]) {
              const at = ringIndex(board, other, progress);
              if (at === null) continue;
              const distance = (toSquare - at + board.ringSize) % board.ringSize;
              if (distance >= 1 && distance <= 6) blocked++;
            }
          }
          score += Math.min(blocked, 3) * 1.5;
        }
      }
    }
    return score;
  });
  return moves[scores.indexOf(Math.max(...scores))]!.token;
}

/** A sensible move at once, for when a stronger bot cannot run in the background. */
export function chooseQuickMove(state: GameState): number {
  return medium(state, legalMoves(state));
}
