import { BOARDS, YARD, boardOf, perColor, ringIndex } from './board.ts';
import type { BoardSize, Color } from './board.ts';
import { hasFinished, moverOf, sideOf } from './teams.ts';
import { DEFAULT_RULES, RuleError } from './types.ts';
import type { GameEvent, GameState, Move, Result, Rules, TokenRef } from './types.ts';

export function createGame(
  colors: readonly Color[],
  rules: Partial<Rules> = {},
  board: BoardSize = 4,
): GameState {
  const players = BOARDS[board].colors.filter((c) => colors.includes(c));
  if (players.length !== colors.length || players.length < 2) {
    throw new RuleError('INVALID_PLAYERS', `A game needs 2 to ${board} of its board's colours`);
  }
  if (rules.teams && (board !== 4 || players.length !== 4)) {
    throw new RuleError('INVALID_PLAYERS', 'A team game needs the board for 4, with every colour');
  }
  const allRules = { ...DEFAULT_RULES, ...rules };
  return {
    board,
    rules: allRules,
    players,
    tokens: perColor((c) =>
      players.includes(c) ? Array<number>(allRules.tokensToFinish).fill(YARD) : [],
    ),
    current: players[0]!,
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

/**
 * Whether a pair of opponents stands in the way. Only one side can occupy an unsafe square, so any
 * two opponents there are a pair. Nobody can land on one, and with `blocks` nobody can pass one.
 */
function isBlocked(state: GameState, color: Color, from: number, to: number): boolean {
  const board = boardOf(state);
  for (let p = state.rules.blocks ? from + 1 : to; p <= Math.min(to, board.lastRing); p++) {
    const square = ringIndex(board, color, p)!;
    if (!board.safe.has(square) && opponentsAt(state, color, square).length >= 2) return true;
  }
  return false;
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
    const to = from === YARD ? 0 : from + die;
    if (to > board.home) return;
    if (isBlocked(state, color, from, to)) return;

    const square = ringIndex(board, color, to);
    const captures =
      square === null || board.safe.has(square) ? [] : opponentsAt(state, color, square);
    moves.push({ color, token, from, to, captures });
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
  tokens[color] = tokens[color].with(token, move.to);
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
