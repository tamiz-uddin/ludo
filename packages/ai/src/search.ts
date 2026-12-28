import { applyKnownMove, boardOf, dieChancesFor, legalMoves, rollOutcome } from '@ludo/engine';
import type { GameState, Move } from '@ludo/engine';
import type { Scores } from './evaluate.ts';
import { medium } from './simple.ts';

export interface SearchLimits {
  /** Most future rolls to look ahead. */
  maxDepth: number;
  /** Stop after this long and use the deepest finished search. */
  timeMs: number;
}

/** What a search actually did, filled in when the caller passes one. */
export interface SearchStats {
  /** Chance nodes visited. */
  nodes: number;
  /** Positions judged at a leaf. */
  leaves: number;
  /** Nodes or leaves answered from the transposition cache. */
  cacheHits: number;
  /** Deepest iterative-deepening depth that finished (-1 if none did). */
  completedDepth: number;
  /** True when the search stopped because the next depth was predicted not to fit. */
  stoppedEarly: boolean;
}

export function newSearchStats(): SearchStats {
  return { nodes: 0, leaves: 0, cacheHits: 0, completedDepth: -1, stoppedEarly: false };
}

/** Judges a position without looking ahead. */
export type Judge = (state: GameState) => Scores;

class OutOfTime extends Error {}

/**
 * Tokens on the same square have the same moves, so keep one of each. A third token there can also
 * move without the pair, and then it goes further.
 */
export function distinctMoves(
  state: GameState,
  moves: readonly Move[] = legalMoves(state),
): Move[] {
  const seen = new Set<number>();
  return moves.filter(({ from, to }) => {
    const key = from * 100 + to;
    return !seen.has(key) && seen.add(key);
  });
}

/** Most transposition entries kept; past this the cache stops growing rather than eating memory. */
const MOST_CACHED = 100_000;

/**
 * Expectiminimax: average over the six dice results by how likely each is, and let whoever is moving
 * pick what is best for them. With more than 2 players this is the max-n variant.
 *
 * Iterative deepening from depth 0, keeping the deepest finished depth. Three
 * things keep the budget honest:
 * - a transposition cache (position + remaining depth, and judged leaves), so
 *   positions reached by different dice/move orders are not re-searched;
 * - a small reserve inside the deadline, and time checks in the reply loop as
 *   well as at chance nodes, so a move returns inside its limit instead of
 *   overshooting it while unwinding;
 * - a prediction before each deeper iteration: depths grow several-fold, so
 *   when the last depth's cost, scaled by the growth just seen, cannot fit in
 *   the time left, the search returns the finished depth at once instead of
 *   burning the whole cap on a depth it will throw away. The move is the same;
 *   only the wait (and the battery) is saved.
 */
export function search(
  state: GameState,
  judge: Judge,
  limits: SearchLimits,
  stats?: SearchStats,
): number {
  const moves = distinctMoves(state);
  if (moves.length === 1) {
    if (stats) stats.completedDepth = limits.maxDepth;
    return moves[0]!.token;
  }

  const started = performance.now();
  const reserve = Number.isFinite(limits.timeMs)
    ? Math.min(3, Math.max(0.5, limits.timeMs * 0.08))
    : 0;
  const deadline = started + limits.timeMs - reserve;
  const { colors } = boardOf(state);
  const cache = new Map<string, Scores>();
  let visits = 0;
  let workDone = 0;

  const checkTime = () => {
    if (performance.now() > deadline) throw new OutOfTime();
  };

  // Everything a score can depend on: tokens, turn, roll, and the counters the
  // lively dice and the judges read. Board, players and rules are fixed here.
  function keyOf(position: GameState, depth: number): string {
    let key = `${depth}|${position.current}|${position.phase}|${position.die ?? 0}|${position.consecutiveSixes}|${position.ranking.join(',')}`;
    for (const color of colors) {
      key += `|${position.tokens[color].join(',')};${position.sinceSix[color]};${position.captures[color]};${position.lost[color]};${position.rolls[color]};${position.sixes[color]}`;
    }
    return key;
  }

  function judged(position: GameState): Scores {
    const key = keyOf(position, -1);
    const known = cache.get(key);
    if (known) {
      if (stats) stats.cacheHits++;
      return known;
    }
    workDone++;
    if (stats) stats.leaves++;
    const scores = judge(position);
    if (cache.size < MOST_CACHED) cache.set(key, scores);
    return scores;
  }

  function afterRoll(position: GameState, depth: number): Scores {
    if (depth === 0 || position.phase === 'over') return judged(position);
    if ((++visits & 3) === 0) checkTime();
    const key = keyOf(position, depth);
    const known = cache.get(key);
    if (known) {
      if (stats) stats.cacheHits++;
      return known;
    }
    workDone++;
    if (stats) stats.nodes++;

    // Roll every face once: the outcomes give the capture flags the lively
    // dice need and the reply moves, so nothing is worked out twice.
    const outcomes = [1, 2, 3, 4, 5, 6].map((die) => rollOutcome(position, die));
    const chances = dieChancesFor(
      position,
      outcomes.map((outcome) => outcome.moves.some((m) => m.captures.length > 0)),
      outcomes[5]!.moves.length > 0,
    );
    const total: Scores = colors.map(() => 0);
    for (let die = 1; die <= 6; die++) {
      const outcome = outcomes[die - 1]!;
      const scores =
        outcome.state.phase === 'move'
          ? bestReply(outcome.state, depth - 1, outcome.moves)
          : afterRoll(outcome.state, depth - 1);
      const chance = chances[die - 1]!;
      for (let i = 0; i < total.length; i++) total[i]! += scores[i]! * chance;
    }
    if (cache.size < MOST_CACHED) cache.set(key, total);
    return total;
  }

  function bestReply(position: GameState, depth: number, moves: readonly Move[]): Scores {
    const me = colors.indexOf(position.current);
    let best: Scores | null = null;
    for (const move of distinctMoves(position, moves)) {
      if ((++visits & 3) === 0) checkTime();
      const scores = afterRoll(applyKnownMove(position, move).state, depth);
      if (best === null || scores[me]! > best[me]!) best = scores;
    }
    return best!;
  }

  const me = colors.indexOf(state.current);
  // Root moves in the order the last finished depth ranked them, so a depth
  // that does finish is judged best-first. Ties keep the original order.
  let order = moves.map((move, i) => ({ move, after: applyKnownMove(state, move).state, i }));
  // Null until a whole depth has finished. If time runs out before even depth
  // 0, fall back to the medium bot's heuristic move rather than the first
  // legal move, which could be anything.
  let choice: number | null = null;
  let lastMs = 0;
  let lastWork = 0;
  try {
    if (limits.timeMs <= 0) throw new OutOfTime();
    for (let depth = 0; depth <= limits.maxDepth; depth++) {
      if (depth > 0 && Number.isFinite(limits.timeMs)) {
        const work = workDone;
        const growth = lastWork > 0 ? Math.min(10, Math.max(3, work / lastWork)) : 5;
        if (lastMs * growth > deadline - performance.now()) {
          if (stats) stats.stoppedEarly = true;
          break;
        }
        lastWork = work;
      }
      const depthStarted = performance.now();
      const scored: { token: number; score: number; i: number }[] = [];
      for (const entry of order) {
        if (depth === 0) checkTime();
        scored.push({ token: entry.move.token, score: afterRoll(entry.after, depth)[me]!, i: entry.i });
      }
      scored.sort((a, b) => b.score - a.score || a.i - b.i);
      choice = scored[0]!.token;
      if (stats) stats.completedDepth = depth;
      const rank = new Map(scored.map((entry, place) => [entry.i, place]));
      order = [...order].sort((a, b) => rank.get(a.i)! - rank.get(b.i)!);
      lastMs = performance.now() - depthStarted;
    }
  } catch (error) {
    if (!(error instanceof OutOfTime)) throw error;
    choice ??= medium(state, moves);
  }
  return choice ?? medium(state, moves);
}
