import { YARD, boardOf } from './board.ts';
import type { Color } from './board.ts';
import { legalMoves } from './game.ts';
import { moverOf, sideOf } from './teams.ts';
import type { GameState } from './types.ts';

const EVEN = [1, 1, 1, 1, 1, 1].map((w) => w / 6);

/**
 * How the lively dice lean. Each number adds to a weight that is 1 for a plain result. Over whole
 * games about one roll in five is a six.
 */
const SIX = { perYardToken: 0.12, perTurnWithout: 0.15 };
const MOST_TURNS_WITHOUT = 8;
/** Each six in a row makes the next one this much less likely, so turns still end. */
const AFTER_A_SIX = 0.4;
/**
 * The weight a result gains when it captures, and the extra for a player who is far behind. It is
 * shared between the opponents, because with more of them there are more chances to capture.
 */
const CAPTURE = { always: 7, behind: 6 };

/** How far this colour's side has come, per player. */
function distance(state: GameState, color: Color): number {
  const side = sideOf(state, color);
  const steps = side.flatMap((c) => state.tokens[c]).reduce((sum, p) => sum + Math.max(p, 0), 0);
  return steps / side.length;
}

/**
 * The chance of rolling 1 to 6 for the current player, in order.
 *
 * With lively dice these follow the game. A six is likelier with tokens in the yard and the longer
 * a player waits for one. A number that captures is likelier too, most of all for whoever is
 * behind. The same rule applies to every player, whether a person or a bot.
 */
export function dieChances(state: GameState): readonly number[] {
  if (!state.rules.livelyDice || state.phase !== 'roll') return EVEN;
  const { current: color, consecutiveSixes } = state;
  const others = state.players.filter(
    (c) => !sideOf(state, color).includes(c) && !state.ranking.includes(c),
  );
  const lead = Math.max(...others.map((c) => distance(state, c))) - distance(state, color);
  const behind = Math.min(Math.max(lead / (2 * boardOf(state).home), 0), 1);

  const weights = [1, 2, 3, 4, 5, 6].map((die) => {
    const moves = legalMoves({ ...state, phase: 'move', die });
    let weight = 1;
    if (die === 6 && moves.length > 0) {
      const waiting = state.tokens[moverOf(state)].filter((p) => p === YARD).length;
      weight += SIX.perYardToken * waiting;
      weight += SIX.perTurnWithout * Math.min(state.sinceSix[color], MOST_TURNS_WITHOUT);
    }
    if (moves.some((m) => m.captures.length > 0)) {
      weight *= 1 + (CAPTURE.always + CAPTURE.behind * behind) / others.length;
    }
    return die === 6 ? weight * AFTER_A_SIX ** consecutiveSixes : weight;
  });
  const sum = weights.reduce((a, b) => a + b, 0);
  return weights.map((w) => w / sum);
}

/** Turn a random number, from 0 up to but not including 1, into a roll for the current player. */
export function rollFrom(state: GameState, random: number): number {
  const chances = dieChances(state);
  let left = random;
  for (let i = 0; i < 5; i++) {
    left -= chances[i]!;
    if (left < 0) return i + 1;
  }
  return 6;
}
