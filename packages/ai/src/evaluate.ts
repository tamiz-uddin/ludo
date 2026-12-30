import {
  MAX_DIE_PROBABILITY,
  YARD,
  boardOf,
  canGoHome,
  hasFinished,
  partnerOf,
  ringIndex,
  sideOf,
} from '@ludo/engine';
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
  /** With oneHomeWins: the share every token but the best one is worth. */
  spare: number;
}

/** Score for each colour, in the order of the board's colours. Higher is better for that colour. */
export type Scores = number[];

const PLACE_BONUS = 100;

/**
 * Per-state working shared by every captureRisk call for that state. Scoring
 * asks about many squares of the same position, and search scores thousands of
 * positions, so distances and attacker chances are worked out once per state
 * instead of once per square. Keyed weakly: states are immutable snapshots.
 */
interface RiskContext {
  risks: Map<string, number>;
  distances: Map<Color, number>;
  chances: Map<string, number[]>;
}
const riskContexts = new WeakMap<GameState, RiskContext>();

function contextOf(state: GameState): RiskContext {
  let context = riskContexts.get(state);
  if (!context) {
    context = { risks: new Map(), distances: new Map(), chances: new Map() };
    riskContexts.set(state, context);
  }
  return context;
}

/** How far this colour's side has come, per player. */
function distanceOf(state: GameState, context: RiskContext, color: Color): number {
  const known = context.distances.get(color);
  if (known !== undefined) return known;
  const side = sideOf(state, color);
  let total = 0;
  for (const member of side) {
    if (hasFinished(state, member)) total += state.tokens[member].length * boardOf(state).home;
    else for (const progress of state.tokens[member]) total += Math.max(progress, 0);
  }
  const distance = total / side.length;
  context.distances.set(color, distance);
  return distance;
}

const EVEN_CHANCES = [1 / 6, 1 / 6, 1 / 6, 1 / 6, 1 / 6, 1 / 6];

/**
 * Rough chances of each face for one attacker, mirroring the lively dice in
 * the engine without paying for exact dieChances (which works out every legal
 * move) inside position scoring. Capture faces (a bitmask, bit die-1) share
 * the same boost the engine gives them, more for a player behind or who has
 * lost tokens; a six gets the yard/wait/owed boosts. The attacker's turn has
 * not started, so its exact state will differ anyway. No face passes the cap.
 */
function attackerChances(
  state: GameState,
  context: RiskContext,
  attacker: Color,
  captureMask: number,
): number[] {
  if (!state.rules.livelyDice) return EVEN_CHANCES;
  const key = `${attacker}:${captureMask}`;
  const known = context.chances.get(key);
  if (known) return known;

  const { teams } = state.rules;
  const partner = teams ? partnerOf(attacker) : null;
  let lead = 0;
  let anyOther = false;
  for (const other of state.players) {
    if (other === attacker || other === partner || state.ranking.includes(other)) continue;
    const gap = distanceOf(state, context, other) - distanceOf(state, context, attacker);
    if (!anyOther || gap > lead) lead = gap;
    anyOther = true;
  }
  if (!anyOther) lead = 0;
  const behind = Math.min(Math.max(lead / (2 * boardOf(state).home), 0), 1);
  const sideSize = partner === null ? 1 : 2;
  let losses = state.lost[attacker] - state.captures[attacker];
  if (partner !== null) losses += state.lost[partner] - state.captures[partner];
  const unlucky = Math.min(Math.max(losses / sideSize / 4, -1), 1);
  const captureBoost = 0.8 + 1.6 * behind + 0.7 * unlucky;
  let faceCount = 0;
  for (let die = 1; die <= 6; die++) if (captureMask & (1 << (die - 1))) faceCount++;
  const perFace = faceCount > 0 ? captureBoost / faceCount : 0;

  const mover =
    teams && state.ranking.includes(attacker) && partner !== null ? partner : attacker;
  let waiting = 0;
  for (const progress of state.tokens[mover]) if (progress === YARD) waiting++;
  const wait = Math.min(state.sinceSix[attacker], 9);
  const owed = Math.min(Math.max((state.rolls[attacker] / 6 - state.sixes[attacker]) / 3, -1), 1);
  const sixBoost = 0.1 * waiting + 0.022 * wait ** 2 + 0.3 * owed;
  const consecutive = attacker === state.current ? state.consecutiveSixes : 0;

  const weights = [0, 0, 0, 0, 0, 0];
  let sum = 0;
  for (let die = 1; die <= 6; die++) {
    let weight = 1 + (captureMask & (1 << (die - 1)) ? perFace : 0);
    if (die === 6) weight = (weight + sixBoost) * 0.4 ** consecutive;
    weights[die - 1] = weight;
    sum += weight;
  }
  const chances = weights.map((w) => Math.min(w / sum, MAX_DIE_PROBABILITY));
  context.chances.set(key, chances);
  return chances;
}

/**
 * Rough chance that an opponent captures a token on this square before its
 * owner's next turn. Every opponent gets a roll in between, so their chances
 * add up (capped at 1), but one opponent's tokens share that one roll: what
 * counts is the set of faces that capture, not how many tokens could.
 *
 * Pairs are counted as they move: a locked pair needs an even roll and goes
 * half as far, a third token on its square is free and moves alone, and a pair
 * of your own is not safe, because an opposing pair can capture it, landing
 * together or completed by a token joining one that waits there (any other lone
 * token cannot). A token in the yard can only join in by rolling a six to its
 * start square and then the exact bonus roll, once per colour however many
 * tokens are waiting. Faces past 6 need a bonus chain (a six first), which is
 * counted roughly. Blocking pairs in between and the attacker's choice of
 * move are ignored.
 */
export function captureRisk(state: GameState, color: Color, square: number): number {
  const context = contextOf(state);
  const key = `${color}:${square}`;
  const known = context.risks.get(key);
  if (known !== undefined) return known;
  const risk = captureRiskUncached(state, context, color, square);
  context.risks.set(key, risk);
  return risk;
}

function captureRiskUncached(
  state: GameState,
  context: RiskContext,
  color: Color,
  square: number,
): number {
  const board = boardOf(state);
  if (board.safe.has(square)) return 0;
  const { teams, blocks } = state.rules;
  const partner = teams ? partnerOf(color) : null;
  let here = 0;
  for (const p of state.tokens[color]) if (ringIndex(board, color, p) === square) here++;
  if (partner !== null) {
    for (const p of state.tokens[partner]) if (ringIndex(board, partner, p) === square) here++;
  }
  const ownPair = here >= 2;
  // Without blocks nobody may land on a pair at all.
  if (ownPair && !blocks) return 0;

  let risk = 0;
  for (const other of state.players) {
    if (other === color || other === partner) continue;
    if (!teams && state.ranking.includes(other)) continue;

    // Whose tokens this opponent moves on their turn: their own, or their
    // partner's once they have finished. Partners sharing a square are a pair
    // to defend with, but never move together, so only the mover's tokens
    // attack. Group them by square: with blocks, every two on a square are a
    // locked pair and an odd one out moves alone.
    const mover =
      teams && state.ranking.includes(other) ? partnerOf(other) : other;
    // At most four tokens, so small parallel arrays beat a Map here.
    const squares: number[] = [];
    const counts: number[] = [];
    const progresses: number[] = [];
    let inYard = false;
    for (const progress of state.tokens[mover]) {
      if (progress === YARD) {
        inYard = true;
        continue;
      }
      const at = ringIndex(board, mover, progress);
      if (at === null) continue;
      const group = squares.indexOf(at);
      if (group >= 0) counts[group]!++;
      else {
        squares.push(at);
        counts.push(1);
        progresses.push(progress);
      }
    }

    const goesHome = canGoHome(state, mover);
    // A token of theirs waiting on the square makes a pair with the next to land there.
    const canTake =
      !ownPair ||
      sideOf(state, mover).some((c) =>
        state.tokens[c].some((p) => ringIndex(board, c, p) === square),
      );
    let faces = 0;
    let bonusFaces = 0;
    for (let g = 0; g < squares.length; g++) {
      const at = squares[g]!;
      const count = counts[g]!;
      const progress = progresses[g]!;
      const distance = (square - at + board.ringSize) % board.ringSize;
      // Past the end of its path the token turns into its home column, so a
      // square just past its own start is out of reach however close it looks.
      // While its home column is shut it goes round again, and only that square is.
      if (distance === 0) continue;
      const reach = progress + distance;
      if (goesHome ? reach > board.lastRing : reach === board.ringSize - 1) continue;
      // A pair on a safe square is not locked: its tokens move alone.
      const locked = blocks && !board.safe.has(at);
      const pairs = locked ? Math.floor(count / 2) : 0;
      const lone = locked ? count % 2 : count;
      // A lone token captures a lone token; only a pair captures a pair.
      if (canTake && lone > 0) {
        if (distance <= 6) faces |= 1 << (distance - 1);
        else if (distance <= 12) bonusFaces |= 1 << (distance - 7);
      }
      if (pairs > 0 && distance <= 3) faces |= 1 << (distance * 2 - 1);
    }

    const chances = attackerChances(state, context, other, faces);
    for (let die = 1; die <= 6; die++) {
      if (faces & (1 << (die - 1))) risk += chances[die - 1]!;
    }
    // Two rolls in a row: a six to close in, then the capturing face.
    for (let die = 1; die <= 6; die++) {
      if (bonusFaces & (1 << (die - 1)) && !(faces & (1 << (die - 1)))) {
        risk += chances[5]! * chances[die - 1]!;
      }
    }
    // Out of the yard: a six to the start square, then the bonus roll. The
    // start square itself is safe, so distance 0 never reaches here.
    if (inYard && canTake) {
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
  if (state.rules.oneHomeWins) {
    // Only one token has to arrive. The others can still capture, and take over if it is lost.
    const worths = state.tokens[color].map(worth);
    const best = Math.max(...worths);
    total += best + w.spare * (worths.reduce((a, b) => a + b, 0) - best);
  } else for (const progress of state.tokens[color]) total += worth(progress);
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
