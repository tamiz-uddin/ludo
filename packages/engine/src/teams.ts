import { COLORS, boardOf } from './board.ts';
import type { Color } from './board.ts';
import type { GameState } from './types.ts';

/** The colour on the opposite side of the board for four. In a team game that is the partner. */
export function partnerOf(color: Color): Color {
  const index = COLORS.indexOf(color);
  if (index < 0) {
    throw new RangeError(`${color} is not on the board for four, so it has no partner`);
  }
  return COLORS[(index + 2) % COLORS.length]!;
}

/** The colours that win together with this one, itself included. */
export function sideOf(state: Pick<GameState, 'rules'>, color: Color): readonly Color[] {
  return state.rules.teams ? [color, partnerOf(color)] : [color];
}

/** Whether a colour in play has brought home all its tokens, or the one that oneHomeWins asks for. */
export function hasFinished(
  state: Pick<GameState, 'board' | 'rules' | 'tokens' | 'players'>,
  color: Color,
): boolean {
  if (!state.players.includes(color)) return false;
  const { home } = boardOf(state);
  const tokens = state.tokens[color];
  if (state.rules.oneHomeWins) return tokens.includes(home);
  return tokens.length > 0 && tokens.every((p) => p === home);
}

/** Whether a colour's home column is open to it. See captureToGoHome. */
export function canGoHome(state: Pick<GameState, 'rules' | 'captures'>, color: Color): boolean {
  return !state.rules.captureToGoHome || sideOf(state, color).some((c) => state.captures[c] > 0);
}

/** Whose tokens the current player moves: their own, or their partner's once they have finished. */
export function moverOf(state: GameState): Color {
  const { current, rules } = state;
  return rules.teams && hasFinished(state, current) ? partnerOf(current) : current;
}
