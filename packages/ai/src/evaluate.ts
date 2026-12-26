import { MAX_DIE_PROBABILITY, YARD, boardOf, ringIndex, sideOf } from '@ludo/engine';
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

/**
 * Rough chances of each face for one attacker, mirroring the lively dice in
 * the engine without paying for exact dieChances (which works out every legal
 * move) inside position scoring. Capture faces share the same boost the engine
 * gives them, more for a player behind or who has lost tokens; a six gets the
 * yard/wait/owed boosts. The attacker's turn has not started, so its exact
 * state will differ anyway. No face passes the engine's cap.
 */
function attackerChances(
  state: GameState,
  attacker: Color,
  captureFaces: ReadonlySet<number>,
  distanceOf: (color: Color) => number,
): number[] {
  if (!state.rules.livelyDice) return [1, 1, 1, 1, 1, 1].map(() => 1 / 6);
  const side = sideOf(state, attacker);
  const others = state.players.filter(
    (c) => !side.includes(c) && !state.ranking.includes(c),
  );
  const lead = others.length
    ? Math.max(...others.map(distanceOf)) - distanceOf(attacker)
    : 0;
  const behind = Math.min(Math.max(lead / (2 * boardOf(state).home), 0), 1);
  const losses =
    side.reduce((sum, c) => sum + state.lost[c] - state.captures[c], 0) / side.length;
  const unlucky = Math.min(Math.max(losses / 4, -1), 1);
  const captureBoost = 0.8 + 1.6 * behind + 0.7 * unlucky;
  const perFace = captureFaces.size > 0 ? captureBoost / captureFaces.size : 0;

  const mover = state.rules.teams && state.ranking.includes(attacker)
    ? side.find((c) => c !== attacker) ?? attacker
    : attacker;
  const waiting = state.tokens[mover].filter((progress) => progress === YARD).length;
  const wait = Math.min(state.sinceSix[attacker], 9);
  const owed = Math.min(
    Math.max((state.rolls[attacker] / 6 - state.sixes[attacker]) / 3, -1),
    1,
  );
  const sixBoost = 0.1 * waiting + 0.022 * wait ** 2 + 0.3 * owed;

  const weights = [1, 2, 3, 4, 5, 6].map((die) => {
    const weight = 1 + (captureFaces.has(die) ? perFace : 0);
    if (die !== 6) return weight;
    const consecutive = attacker === state.current ? state.consecutiveSixes : 0;
    return (weight + sixBoost) * 0.4 ** consecutive;
  });
  const sum = weights.reduce((a, b) => a + b, 0);
  return weights.map((w) => Math.min(w / sum, MAX_DIE_PROBABILITY));
}

/**
 * Rough chance that an opponent captures a token on this square before its
 * owner's next turn. Every opponent gets a roll in between, so their chances
 * add up (capped at 1), but one opponent's tokens share that one roll: what
 * counts is the set of faces that capture, not how many tokens could.
 *
 * Pairs are counted as they move: a locked pair needs an even roll and goes
 * half as far, a third token on its square is free and moves alone, and a pair
 * of your own is not safe, because an opposing pair can capture it (a lone
 * token cannot). A token in the yard can only join in by rolling a six to its
 * start square and then the exact bonus roll, once per colour however many
 * tokens are waiting. Faces past 6 need a bonus chain (a six first), which is
 * counted roughly. Blocking pairs in between and the attacker's choice of
 * move are ignored.
 */
/** Risks already worked out for a state, since scoring asks about the same squares repeatedly. */
const riskCache = new WeakMap<GameState, Map<string, number>>();

export function captureRisk(state: GameState, color: Color, square: number): number {
  let cached = riskCache.get(state);
  if (!cached) riskCache.set(state, (cached = new Map()));
  const key = `${color}:${square}`;
  const known = cached.get(key);
  if (known !== undefined) return known;
  const risk = captureRiskUncached(state, color, square);
  cached.set(key, risk);
  return risk;
}

function captureRiskUncached(state: GameState, color: Color, square: number): number {
  const board = boardOf(state);
  if (board.safe.has(square)) return 0;
  const side = sideOf(state, color);
  let here = 0;
  for (const c of side) for (const p of state.tokens[c]) if (ringIndex(board, c, p) === square) here++;
  const ownPair = here >= 2;
  // Without blocks nobody may land on a pair at all.
  if (ownPair && !state.rules.blocks) return 0;

  const distanceOf = (c: Color) => {
    const own = sideOf(state, c);
    return (
      own.reduce(
        (sum, member) =>
          sum + state.tokens[member].reduce((total, p) => total + Math.max(p, 0), 0),
        0,
      ) / own.length
    );
  };

  let risk = 0;
  for (const other of state.players) {
    if (side.includes(other)) continue;
    if (!state.rules.teams && state.ranking.includes(other)) continue;

    // Whose tokens this opponent moves on their turn: their own, or their
    // partner's once they have finished. Partners sharing a square are a pair
    // to defend with, but never move together, so only the mover's tokens
    // attack. Group them by square: with blocks, every two on a square are a
    // locked pair and an odd one out moves alone.
    const mover =
      state.rules.teams && state.ranking.includes(other)
        ? sideOf(state, other).find((c) => c !== other) ?? other
        : other;
    const bySquare = new Map<number, { count: number; progress: number }>();
    let inYard = false;
    for (const progress of state.tokens[mover]) {
      if (progress === YARD) {
        inYard = true;
        continue;
      }
      const at = ringIndex(board, mover, progress);
      if (at !== null) {
        const group = bySquare.get(at) ?? { count: 0, progress };
        group.count++;
        bySquare.set(at, group);
      }
    }

    const faces = new Set<number>();
    const bonusFaces = new Set<number>();
    for (const [at, { count, progress }] of bySquare) {
      const distance = (square - at + board.ringSize) % board.ringSize;
      // Past the end of its path the token turns into its home column, so a
      // square just past its own start is out of reach however close it looks.
      if (distance === 0 || progress + distance > board.lastRing) continue;
      // A pair on a safe square is not locked: its tokens move alone.
      const locked = state.rules.blocks && !board.safe.has(at);
      const pairs = locked ? Math.floor(count / 2) : 0;
      const lone = locked ? count % 2 : count;
      // A lone token captures a lone token; only a pair captures a pair.
      if (!ownPair && lone > 0) {
        if (distance <= 6) faces.add(distance);
        else if (distance <= 12) bonusFaces.add(distance - 6);
      }
      if (pairs > 0 && distance <= 3) faces.add(distance * 2);
    }

    const chances = attackerChances(state, other, faces, distanceOf);
    for (const die of faces) risk += chances[die - 1]!;
    // Two rolls in a row: a six to close in, then the capturing face.
    for (const die of bonusFaces) {
      if (!faces.has(die)) risk += chances[5]! * chances[die - 1]!;
    }
    // Out of the yard: a six to the start square, then the bonus roll. The
    // start square itself is safe, so distance 0 never reaches here.
    if (inYard && !ownPair) {
      const start = board.start[mover]!;
      const distance = (square - start + board.ringSize) % board.ringSize;
      if (distance >= 1 && distance <= 6) risk += chances[5]! * chances[distance - 1]!;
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
