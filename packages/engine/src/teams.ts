import { COLORS, HOME } from './board.ts';
import type { Color } from './board.ts';
import type { GameState } from './types.ts';

/** The colour on the opposite side of the board. In a team game that is the partner. */
export function partnerOf(color: Color): Color {
  return COLORS[(COLORS.indexOf(color) + 2) % COLORS.length]!;
}

/** The colours that win together with this one, itself included. */
export function sideOf(state: Pick<GameState, 'rules'>, color: Color): readonly Color[] {
  return state.rules.teams ? [color, partnerOf(color)] : [color];
}

/** Whose tokens the current player moves: their own, or their partner's once theirs are home. */
export function moverOf(state: GameState): Color {
  const { current, rules, tokens } = state;
  return rules.teams && tokens[current].every((p) => p === HOME) ? partnerOf(current) : current;
}
