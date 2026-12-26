import { BOARDS, YARD, boardOf, perColor, ringIndex } from './board.ts';
import type { BoardSize, Color } from './board.ts';
import { hasFinished, moverOf, sideOf } from './teams.ts';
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
    tokens: perColor((c) =>
      players.includes(c) ? Array<number>(allRules.tokensToFinish).fill(YARD) : [],
    ),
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

/** Opponent tokens standing on a ring square. */
function opponentsAt(state: GameState, color: Color, square: number): TokenRef[] {
  const found: TokenRef[] = [];
  const side = sideOf(state, color);
  const board = boardOf(state);
  for (const other of state.players) {
    if (side.includes(other)) continue;
    state.tokens[other].forEach((progress, token) => {
      if (ringIndex(board, other, progress) === square) found.push({ color: other, token });
    });
  }
  return found;
}

/** Those of these tokens that stand as a pair, with another token of their own side. */
function pairsAmong(state: GameState, tokens: readonly TokenRef[]): TokenRef[] {
  if (tokens.length < 2) return [];
  return tokens.filter(({ color }) => {
    const side = sideOf(state, color);
    return tokens.filter((t) => side.includes(t.color)).length >= 2;
  });
}

/** How many tokens this colour's side has on a ring square. */
function countAt(state: GameState, color: Color, square: number): number {
  const board = boardOf(state);
  let count = 0;
  for (const own of sideOf(state, color)) {
    for (const p of state.tokens[own]) if (ringIndex(board, own, p) === square) count++;
  }
  return count;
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

/** Whether a pair of opponents stands in the way. Pairs on safe squares never do. */
function isBlocked(state: GameState, color: Color, from: number, to: number): boolean {
  const board = boardOf(state);
  const isPairAt = (progress: number) => {
    const square = ringIndex(board, color, progress);
    if (square === null || board.safe.has(square)) return false;
    return pairsAmong(state, opponentsAt(state, color, square)).length > 0;
  };
  if (!state.rules.blocks) return isPairAt(to);
  for (let p = from + 1; p < to; p++) if (isPairAt(p)) return true;
  // Leaving a pair's square would pass it. Two together may, or two pairs could hold each other forever.
  return isPairAt(from) && countAt(state, color, ringIndex(board, color, from)!) < 2;
}

/** Moves available for the pending roll. Empty outside the 'move' phase. */
export function legalMoves(state: GameState): Move[] {
  const { die } = state;
  if (state.phase !== 'move' || die === null) return [];
  const color = moverOf(state);
  const board = boardOf(state);

  const moves: Move[] = [];
  state.tokens[color].forEach((from, token) => {
    if (from === YARD && die !== 6) return;
    const pairedWith = pairedToken(state, color, token);
    if (pairedWith !== null && die % 2 !== 0) return;
    const to = from === YARD ? 0 : from + (pairedWith === null ? die : die / 2);
    if (to > board.home) return;
    if (isBlocked(state, color, from, to)) return;

    const square = ringIndex(board, color, to);
    const there = square === null || board.safe.has(square) ? [] : opponentsAt(state, color, square);
    // Only a pair captures a pair. With three or more opponents on the square the
    // same rule decides it: a pair landing there captures every one of them,
    // while a lone token captures none and is held on the square (see isBlocked).
    const spared = pairedWith === null ? pairsAmong(state, there) : [];
    moves.push({ color, token, from, to, pairedWith, captures: there.filter((t) => !spared.includes(t)) });
  });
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
  if (!rules.playForPlaces) return [...ranking];
  return remaining.length > 1 ? null : [...ranking, ...remaining];
}

/** Prepend events to a result. */
function after(events: readonly GameEvent[], result: Result): Result {
  return { state: result.state, events: [...events, ...result.events] };
}

/**
 * Apply a die value for the current player. The caller supplies the value, so
 * online games can roll on the server with a secure source.
 */
export function applyRoll(state: GameState, value: number): Result {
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
    return after(events, passTurn({ ...state, ...counts }));
  }

  const rolled: GameState = { ...state, phase: 'move', die: value, consecutiveSixes, ...counts };
  if (legalMoves(rolled).length > 0) return { state: rolled, events };

  events.push({ type: 'noMove', color });
  return after(events, value === 6 ? rollAgain(rolled) : passTurn(rolled));
}

/** Play the pending roll with one of the current player's tokens (0 to 3). */
export function applyMove(state: GameState, token: number): Result {
  if (state.phase !== 'move') throw new RuleError('WRONG_PHASE', 'There is no roll to play');
  const move = legalMoves(state).find((m) => m.token === token);
  if (!move) throw new RuleError('ILLEGAL_MOVE', 'That token cannot move');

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
  }

  const bonus =
    state.die === 6 ||
    (rules.bonusOnCapture && move.captures.length > 0) ||
    (rules.bonusOnHome && move.to === home);
  return after(events, bonus ? rollAgain(moved) : passTurn(moved));
}
