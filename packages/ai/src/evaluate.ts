import { YARD, boardOf, ringIndex, sideOf } from '@ludo/engine';
import type { Color, GameState } from '@ludo/engine';

/** Everything is measured in steps along the path. */
export interface Weights {
  /** Cost of a token still in the yard. */
  yard: number;
  /** Bonus for standing on a safe square. */
  safe: number;
  /** How much of a likely capture's loss to count. */
  danger: number;
  /** Bonus for a token in the home column, where it cannot be captured. */
  column: number;
  /** Bonus for a token that is home. */
  home: number;
  /** Value of being the next to roll. */
  tempo: number;
}

/** Score for each colour, in the order of the board's colours. Higher is better for that colour. */
export type Scores = number[];

const PLACE_BONUS = 100;

/** Rough chance that an opponent captures a token on this square on their next turn. */
export function captureRisk(state: GameState, color: Color, square: number): number {
  const board = boardOf(state);
  if (board.safe.has(square)) return 0;
  const side = sideOf(state, color);
  // Another pair can capture a pair, but so rarely that counting it does not make the bots stronger.
  let here = 0;
  for (const c of side) for (const p of state.tokens[c]) if (ringIndex(board, c, p) === square) here++;
  if (here >= 2) return 0;
  let risk = 0;
  for (const other of state.players) {
    if (side.includes(other)) continue;
    for (const progress of state.tokens[other]) {
      if (progress > board.lastRing) continue;
      // A token in the yard needs a six first, which puts it on its start square.
      const from = progress === YARD ? 0 : progress;
      const distance = (square - ringIndex(board, other, from)! + board.ringSize) % board.ringSize;
      if (distance === 0 || from + distance > board.lastRing) continue;
      if (distance <= 6) risk += progress === YARD ? 1 / 36 : 1 / 6;
      else if (distance <= 12 && progress !== YARD) risk += 1 / 36;
    }
  }
  return Math.min(risk, 1);
}

function strength(state: GameState, color: Color, w: Weights): number {
  const board = boardOf(state);
  let total = state.phase !== 'over' && state.current === color ? w.tempo : 0;
  const worth = (progress: number) => {
    if (progress === YARD) return -w.yard;
    if (progress === board.home) return board.home + w.home;
    if (progress > board.lastRing) return progress + w.column;
    const square = ringIndex(board, color, progress)!;
    if (board.safe.has(square)) return progress + w.safe;
    return progress - w.danger * captureRisk(state, color, square) * (progress + w.yard);
  };
  for (const progress of state.tokens[color]) total += worth(progress);
  const place = state.ranking.indexOf(color);
  if (state.rules.teams) {
    // Only the pair's win counts, not who finishes first.
    if (state.phase === 'over' && place < 2) total += PLACE_BONUS;
  } else if (place >= 0) total += PLACE_BONUS * (state.players.length - place);
  return total;
}

/** Each side's strength per player, compared with the average of its opponents. */
export function evaluate(state: GameState, weights: Weights): Scores {
  const own = boardOf(state).colors.map((c) =>
    state.players.includes(c) ? strength(state, c, weights) : 0,
  );
  if (state.rules.teams) {
    const lead = (own[0]! + own[2]! - own[1]! - own[3]!) / 2;
    return [lead, -lead, lead, -lead];
  }
  const sum = own.reduce((a, b) => a + b, 0);
  const opponents = state.players.length - 1;
  return own.map((value) => value - (sum - value) / opponents);
}
