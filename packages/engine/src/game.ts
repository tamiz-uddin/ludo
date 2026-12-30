import { BOARDS, YARD, boardOf, perColor, ringIndex } from './board.ts';
import type { BoardSize, Color } from './board.ts';
import { canGoHome, hasFinished, moverOf, partnerOf, sideOf } from './teams.ts';
import { DEFAULT_RULES, RuleError } from './types.ts';
import { validateRules } from './validate.ts';
import type { GameEvent, GameState, Move, Result, Rules, TokenRef } from './types.ts';

export interface CreateGameOptions {
  /**
   * Who rolls first. Defaults to the first player in board order. Passing a
   * starting colour lets callers rotate the first turn between games instead
   * of always favouring the same seat.
   */
  start?: Color;
}

export function createGame(
  colors: readonly Color[],
  rules: Partial<Rules> = {},
  board: BoardSize = 4,
  options: CreateGameOptions = {},
): GameState {
  if (board !== 4 && board !== 6) {
    throw new RuleError('INVALID_RULES', `A board is for 4 or 6 players, got ${String(board)}`);
  }
  if (!Array.isArray(colors)) {
    throw new RuleError('INVALID_PLAYERS', 'Players must be a list of colours');
  }
  const players = BOARDS[board].colors.filter((c) => colors.includes(c));
  if (players.length !== colors.length || players.length < 2) {
    throw new RuleError('INVALID_PLAYERS', `A game needs 2 to ${board} of its board's colours`);
  }
  const problems = validateRules(rules, board, players);
  if (problems.length > 0) {
    throw new RuleError(
      problems.some((problem) => problem.startsWith('a team game')) ? 'INVALID_PLAYERS' : 'INVALID_RULES',
      `Invalid rules: ${problems.join('; ')}`,
    );
  }
  if (!options || typeof options !== 'object') {
    throw new RuleError('INVALID_PLAYERS', 'Options must be an object');
  }
  if (options.start !== undefined && !players.includes(options.start)) {
    throw new RuleError('INVALID_PLAYERS', `${String(options.start)} is not playing, so cannot start`);
  }
  const allRules = { ...DEFAULT_RULES, ...rules };
  return {
    board,
    rules: allRules,
    players,
    tokens: perColor((c) => {
      if (!players.includes(c)) return [];
      const out = allRules.headStart ? allRules.tokensToFinish / 2 : 0;
      return Array.from({ length: allRules.tokensToFinish }, (_, i) => (i < out ? 0 : YARD));
    }),
    current: options.start ?? players[0]!,
    phase: 'roll',
    die: null,
    consecutiveSixes: 0,
    sinceSix: perColor(() => 0),
    captures: perColor(() => 0),
    lost: perColor(() => 0),
    rolls: perColor(() => 0),
    sixes: perColor(() => 0),
    ranking: [],
  };
}

/**
 * The token locked in a pair with this one, or null if it moves alone. Partners' tokens are never
 * locked together, because neither player could move them both. With three on a square the last one
 * is free, since it leaves a pair behind.
 */
export function pairedToken(state: GameState, color: Color, token: number): number | null {
  if (!state.rules.blocks) return null;
  const board = boardOf(state);
  const at = state.tokens[color][token]!;
  const square = ringIndex(board, color, at);
  if (square === null || board.safe.has(square)) return null;
  const here = state.tokens[color].flatMap((p, i) => (p === at ? [i] : []));
  return here[here.indexOf(token) ^ 1] ?? null;
}

/**
 * Moves available for the pending roll. Empty outside the 'move' phase.
 *
 * This runs inside bot search thousands of times per move, so the board is
 * indexed once per call (opponents by square, squares holding an opposing
 * pair, own-side counts) instead of rescanning every token for every token.
 */
export function legalMoves(state: GameState): Move[] {
  const { die } = state;
  if (state.phase !== 'move' || die === null) return [];
  const color = moverOf(state);
  const board = boardOf(state);
  const { teams, blocks } = state.rules;
  const side = sideOf(state, color);
  const sameSide = (a: Color, b: Color) => a === b || (teams && partnerOf(a) === b);

  const opponents = new Map<number, TokenRef[]>();
  for (const other of state.players) {
    if (side.includes(other)) continue;
    const tokens = state.tokens[other];
    for (let token = 0; token < tokens.length; token++) {
      const square = ringIndex(board, other, tokens[token]!);
      if (square === null) continue;
      const list = opponents.get(square);
      if (list) list.push({ color: other, token });
      else opponents.set(square, [{ color: other, token }]);
    }
  }
  // Squares where an opposing pair stands. Pairs on safe squares never block or spare.
  const pairSquares = new Set<number>();
  for (const [square, list] of opponents) {
    if (list.length < 2 || board.safe.has(square)) continue;
    outer: for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        if (sameSide(list[i]!.color, list[j]!.color)) {
          pairSquares.add(square);
          break outer;
        }
      }
    }
  }
  const ownCounts = new Map<number, number>();
  for (const own of side) {
    for (const progress of state.tokens[own]) {
      const square = ringIndex(board, own, progress);
      if (square !== null) ownCounts.set(square, (ownCounts.get(square) ?? 0) + 1);
    }
  }
  const goesHome = canGoHome(state, color);
  const pairAt = (progress: number) => {
    // Past the turn to a home column that is still shut, the ring goes on.
    const square =
      goesHome || progress <= board.lastRing
        ? ringIndex(board, color, progress)
        : (board.start[color]! + progress) % board.ringSize;
    return square !== null && pairSquares.has(square);
  };
  /** `to` counts on past the end of the ring for a token that goes round again. */
  const isBlocked = (from: number, to: number) => {
    if (!blocks) return pairAt(to);
    for (let p = from + 1; p < to; p++) if (pairAt(p)) return true;
    // Leaving a pair's square would pass it. Two together may, or two pairs could hold each other forever.
    if (!pairAt(from)) return false;
    return (ownCounts.get(ringIndex(board, color, from)!) ?? 0) < 2;
  };

  const mine = state.tokens[color];
  const moves: Move[] = [];
  for (let token = 0; token < mine.length; token++) {
    const from = mine[token]!;
    if (from === YARD && die !== 6) continue;
    let pairedWith: number | null = null;
    if (blocks) {
      const square = ringIndex(board, color, from);
      if (square !== null && !board.safe.has(square)) {
        const here: number[] = [];
        for (let i = 0; i < mine.length; i++) if (mine[i] === from) here.push(i);
        pairedWith = here[here.indexOf(token) ^ 1] ?? null;
      }
    }
    if (pairedWith !== null && die % 2 !== 0) continue;
    const reach = from === YARD ? 0 : from + (pairedWith === null ? die : die / 2);
    if (reach > board.home) continue;
    if (isBlocked(from, reach)) continue;
    const to = goesHome || reach <= board.lastRing ? reach : reach - board.ringSize;
    // No token ever stands on the square before its own start, so that roll cannot be played.
    if (reach > 0 && to < 0) continue;

    const square = ringIndex(board, color, to);
    const there = square === null || board.safe.has(square) ? [] : (opponents.get(square) ?? []);
    // Only a pair captures a pair: one that lands together, or one this token completes by
    // joining another of its side. With three or more opponents on the square the same rule
    // decides it: a pair captures every one of them, while a lone token captures none and is
    // held on the square (see isBlocked).
    const makesPair = pairedWith !== null || (square !== null && ownCounts.has(square));
    const captures =
      makesPair
        ? [...there]
        : there.filter(
            (t) => there.filter((o) => sameSide(o.color, t.color)).length < 2,
          );
    moves.push({ color, token, from, to, pairedWith, captures });
  }
  return moves;
}

function passTurn(state: GameState): Result {
  const { players, ranking, rules } = state;
  let i = players.indexOf(state.current);
  do i = (i + 1) % players.length;
  while (!rules.teams && ranking.includes(players[i]!));
  const current = players[i]!;
  return {
    state: { ...state, current, phase: 'roll', die: null, consecutiveSixes: 0 },
    events: [{ type: 'turn', color: current, bonus: false }],
  };
}

function rollAgain(state: GameState): Result {
  return {
    state: { ...state, phase: 'roll', die: null },
    events: [{ type: 'turn', color: state.current, bonus: true }],
  };
}

/** The order to end on if the game is over now that `color` has finished, or null to play on. */
function finalRanking({ rules, players, ranking }: GameState, color: Color): Color[] | null {
  const remaining = players.filter((c) => !ranking.includes(c));
  if (rules.teams) {
    const winners = sideOf({ rules }, color);
    if (!winners.every((c) => ranking.includes(c))) return null;
    const order = [...ranking, ...remaining];
    return [...order.filter((c) => winners.includes(c)), ...order.filter((c) => !winners.includes(c))];
  }
  if (!rules.playForPlaces || rules.oneHomeWins) return [...ranking];
  return remaining.length > 1 ? null : [...ranking, ...remaining];
}

/** Prepend events to a result. */
function after(events: readonly GameEvent[], result: Result): Result {
  return { state: result.state, events: [...events, ...result.events] };
}

/** A roll applied, with the moves it allows (empty when the turn passes on). */
export interface RollOutcome extends Result {
  readonly moves: Move[];
}

/**
 * Apply a die value for the current player. The caller supplies the value, so
 * online games can roll on the server with a secure source.
 */
export function applyRoll(state: GameState, value: number): Result {
  return rollOutcome(state, value);
}

/**
 * As applyRoll, but also returns the legal moves for the roll, so callers that
 * need them (bot search, for every dice face) do not work them out a second time.
 */
export function rollOutcome(state: GameState, value: number): RollOutcome {
  if (state.phase !== 'roll') throw new RuleError('WRONG_PHASE', 'It is not time to roll');
  if (!Number.isInteger(value) || value < 1 || value > 6) {
    throw new RuleError('INVALID_DIE', 'A die value must be a whole number from 1 to 6');
  }

  const color = state.current;
  const events: GameEvent[] = [{ type: 'rolled', color, value }];
  const consecutiveSixes = value === 6 ? state.consecutiveSixes + 1 : 0;

  const counts = {
    sinceSix: { ...state.sinceSix, [color]: value === 6 ? 0 : state.sinceSix[color] + 1 },
    rolls: { ...state.rolls, [color]: state.rolls[color] + 1 },
    sixes: value === 6 ? { ...state.sixes, [color]: state.sixes[color] + 1 } : state.sixes,
  };

  if (state.rules.threeSixesForfeit && consecutiveSixes === 3) {
    events.push({ type: 'forfeited', color });
    return { ...after(events, passTurn({ ...state, ...counts })), moves: [] };
  }

  const rolled: GameState = { ...state, phase: 'move', die: value, consecutiveSixes, ...counts };
  const moves = legalMoves(rolled);
  if (moves.length > 0) return { state: rolled, events, moves };

  events.push({ type: 'noMove', color });
  return { ...after(events, value === 6 ? rollAgain(rolled) : passTurn(rolled)), moves: [] };
}

/** Play the pending roll with one of the current player's tokens (0 to 3). */
export function applyMove(state: GameState, token: number): Result {
  if (state.phase !== 'move') throw new RuleError('WRONG_PHASE', 'There is no roll to play');
  const move = legalMoves(state).find((m) => m.token === token);
  if (!move) throw new RuleError('ILLEGAL_MOVE', 'That token cannot move');
  return applyKnownMove(state, move);
}

/**
 * Play a move already known to be legal (from legalMoves or rollOutcome),
 * without working the legal moves out again. Bot search does this per node.
 * The caller is trusted: an illegal move here is not checked.
 */
export function applyKnownMove(state: GameState, move: Move): Result {
  const { token } = move;

  const { rules, current } = state;
  const { color } = move;
  const { home } = boardOf(state);
  const tokens: Record<Color, readonly number[]> = { ...state.tokens };
  tokens[color] = tokens[color].map((p, i) => (i === token || i === move.pairedWith ? move.to : p));
  const lost: Record<Color, number> = { ...state.lost };
  for (const hit of move.captures) {
    tokens[hit.color] = tokens[hit.color].with(hit.token, YARD);
    lost[hit.color]++;
  }

  const events: GameEvent[] = [{ type: 'moved', move }];
  const captures =
    move.captures.length > 0
      ? { ...state.captures, [current]: state.captures[current] + 1 }
      : state.captures;
  let moved: GameState = { ...state, tokens, captures, lost };

  if (hasFinished(moved, color)) {
    const ranking = [...state.ranking, color];
    events.push({ type: 'finished', color, place: ranking.length });
    moved = { ...moved, ranking };
    const final = finalRanking(moved, color);
    if (final) {
      events.push({ type: 'gameOver', ranking: final });
      return { state: { ...moved, ranking: final, phase: 'over', die: null }, events };
    }
    // In a team game the turn goes on as usual, now with the partner's tokens.
    if (!rules.teams) return after(events, passTurn(moved));
    // Any others are out of the game. Left standing, nobody could move them, and a pair of them
    // would block the ring for good.
    if (rules.oneHomeWins) {
      const cleared = moved.tokens[color].map((p) => (p === home ? home : YARD));
      moved = { ...moved, tokens: { ...moved.tokens, [color]: cleared } };
    }
  }

  const bonus =
    state.die === 6 ||
    (rules.bonusOnCapture && move.captures.length > 0) ||
    (rules.bonusOnHome && move.to === home);
  return after(events, bonus ? rollAgain(moved) : passTurn(moved));
}
