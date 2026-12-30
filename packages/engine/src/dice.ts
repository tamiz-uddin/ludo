import { YARD, boardOf } from './board.ts';
import type { Color } from './board.ts';
import { legalMoves } from './game.ts';
import { hasFinished, moverOf, sideOf } from './teams.ts';
import type { GameState } from './types.ts';

const EVEN = [1, 1, 1, 1, 1, 1].map((w) => w / 6);

/**
 * No single face of the lively die is ever likelier than this, however many boosts
 * stack on it (a capture by six for a player far behind, say). Excess probability
 * is shared between the other faces in proportion to their chances. Even dice
 * (1/6 each) are far below the cap and unchanged. Exported so clients can show
 * the same bound the engine enforces.
 */
export const MAX_DIE_PROBABILITY = 0.45;

/** Cap every face at MAX_DIE_PROBABILITY, redistributing the excess proportionally. */
function capChances(chances: readonly number[]): readonly number[] {
  const capped = [...chances];
  // Each pass fixes at least one more face at the cap, so this ends within six passes.
  for (let pass = 0; pass < capped.length; pass++) {
    const excess = capped.reduce((sum, p) => sum + Math.max(p - MAX_DIE_PROBABILITY, 0), 0);
    if (excess <= 0) break;
    const free = capped.reduce((sum, p) => sum + (p < MAX_DIE_PROBABILITY ? p : 0), 0);
    for (let i = 0; i < capped.length; i++) {
      capped[i] =
        capped[i]! >= MAX_DIE_PROBABILITY
          ? MAX_DIE_PROBABILITY
          : capped[i]! + (free > 0 ? excess * (capped[i]! / free) : excess / capped.length);
    }
  }
  return capped;
}

/**
 * How the lively dice lean. Each number adds to a weight that is 1 for a plain result, so an even
 * die has a total of 6. All of it follows from the game so far, which everyone can see.
 */
const SIX = {
  perYardToken: 0.1,
  /** For each turn without a six, squared. A short wait changes little and a long one a lot. */
  perWaitSquared: 0.022,
  longestWait: 9,
  /** For a player who has had fewer sixes than an even die gives. With more than that, it is taken away. */
  owed: 0.3,
  owedFor: 3,
  /** Each six in a row makes the next one this much less likely, so turns still end. */
  afterAnother: 0.4,
};
/**
 * Shared between the numbers that capture, so having more of them does not make a capture certain. A
 * single one comes up about 30% of the time, and from 15 to 45% depending on the game; the cap in
 * capChances keeps even a capture by six, where this and the six boosts stack, at 45%. With an
 * even die that is 17%.
 */
const CAPTURE = {
  usual: 0.8,
  /** For a player who is far behind. */
  behind: 1.6,
  /** For one who has lost more tokens than they captured. After capturing more, it is taken away. */
  unlucky: 0.7,
  unluckyFor: 4,
};

const clamp = (value: number, from: number, to: number) => Math.min(Math.max(value, from), to);

/** The average over a colour's side. */
function perPlayer(state: GameState, color: Color, value: (color: Color) => number): number {
  const side = sideOf(state, color);
  return side.reduce((sum, c) => sum + value(c), 0) / side.length;
}

/** How far this colour's side has come, per player. */
function distance(state: GameState, color: Color): number {
  const { home } = boardOf(state);
  // Whoever has finished has come all the way, even if one token was enough.
  return perPlayer(state, color, (c) =>
    hasFinished(state, c)
      ? state.tokens[c].length * home
      : state.tokens[c].reduce((sum, p) => sum + Math.max(p, 0), 0),
  );
}

/** The weight to add for a six, if it can be played. */
function sixLuck(state: GameState): number {
  const color = state.current;
  const waiting = state.tokens[moverOf(state)].filter((p) => p === YARD).length;
  const wait = Math.min(state.sinceSix[color], SIX.longestWait);
  const owed = clamp((state.rolls[color] / 6 - state.sixes[color]) / SIX.owedFor, -1, 1);
  return SIX.perYardToken * waiting + SIX.perWaitSquared * wait ** 2 + SIX.owed * owed;
}

/** The weight to share between the numbers that capture. */
function captureLuck(state: GameState): number {
  const color = state.current;
  const others = state.players.filter(
    (c) => !sideOf(state, color).includes(c) && !state.ranking.includes(c),
  );
  const lead = Math.max(...others.map((c) => distance(state, c))) - distance(state, color);
  const behind = clamp(lead / (2 * boardOf(state).home), 0, 1);
  const losses = perPlayer(state, color, (c) => state.lost[c] - state.captures[c]);
  const unlucky = clamp(losses / CAPTURE.unluckyFor, -1, 1);
  return CAPTURE.usual + CAPTURE.behind * behind + CAPTURE.unlucky * unlucky;
}

/**
 * The chance of rolling 1 to 6 for the current player, in order.
 *
 * With lively dice these follow the game. A six is likelier with tokens in the yard, after a long
 * wait, and for a player who has had few. A number that captures is a little likelier too, more so
 * for whoever is behind or has lost the most tokens, but it stays a gamble. The same rule applies to
 * every player, whether a person or a bot.
 */
export function dieChances(state: GameState): readonly number[] {
  if (!state.rules.livelyDice || state.phase !== 'roll') return EVEN;
  const moves = [1, 2, 3, 4, 5, 6].map((die) => legalMoves({ ...state, phase: 'move', die }));
  return dieChancesFor(
    state,
    moves.map((options) => options.some((m) => m.captures.length > 0)),
    moves[5]!.length > 0,
  );
}

/**
 * dieChances for a caller that has already worked out, for each face 1 to 6,
 * whether it can capture, and whether a six can be played at all. Bot search
 * knows both from the roll outcomes it is averaging over, so it need not pay
 * for legalMoves six more times per node.
 */
export function dieChancesFor(
  state: GameState,
  captures: readonly boolean[],
  sixPlayable: boolean,
): readonly number[] {
  if (!state.rules.livelyDice || state.phase !== 'roll') return EVEN;
  const ways = captures.filter(Boolean).length;
  const perWay = ways > 0 ? captureLuck(state) / ways : 0;

  const weights = captures.map((capturesFace, i) => {
    const weight = 1 + (capturesFace ? perWay : 0);
    if (i !== 5) return weight;
    const luck = sixPlayable ? sixLuck(state) : 0;
    return (weight + luck) * SIX.afterAnother ** state.consecutiveSixes;
  });
  const sum = weights.reduce((a, b) => a + b, 0);
  return capChances(weights.map((w) => w / sum));
}

/** Turn a random number, from 0 up to but not including 1, into a roll for the current player. */
export function rollFrom(state: GameState, random: number): number {
  if (!Number.isFinite(random) || random < 0 || random >= 1) {
    throw new RangeError(`A random number for a roll must be from 0 up to but not including 1, got ${random}`);
  }
  const chances = dieChances(state);
  let left = random;
  for (let i = 0; i < 5; i++) {
    left -= chances[i]!;
    if (left < 0) return i + 1;
  }
  return 6;
}
