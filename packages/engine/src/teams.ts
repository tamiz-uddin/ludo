import { COLORS, boardOf } from './board.ts';
import type { Color } from './board.ts';
import type { GameState } from './types.ts';

/** The colour on the opposite side of the board for four. In a team game that is the partner. */
export function partnerOf(color: Color): Color {
  return COLORS[(COLORS.indexOf(color) + 2) % COLORS.length]!;
}

/** The colours that win together with this one, itself included. */
export function sideOf(state: Pick<GameState, 'rules'>, color: Color): readonly Color[] {
  return state.rules.teams ? [color, partnerOf(color)] : [color];
}

/** Whether a colour has brought home as many tokens as this game asks for. */
export function hasFinished(
  state: Pick<GameState, 'board' | 'rules' | 'tokens'>,
  color: Color,
): boolean {
  const { home } = boardOf(state);
  return state.tokens[color].filter((p) => p === home).length >= state.rules.tokensToFinish;
}

/** Whose tokens the current player moves: their own, or their partner's once they have finished. */
export function moverOf(state: GameState): Color {
  const { current, rules } = state;
  return rules.teams && hasFinished(state, current) ? partnerOf(current) : current;
}
