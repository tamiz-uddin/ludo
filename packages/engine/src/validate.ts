import { ALL_COLORS, BOARDS, YARD } from './board.ts';
import type { BoardSize, Color } from './board.ts';
import { DEFAULT_RULES, FINISHES, RuleError } from './types.ts';
import type { GameState } from './types.ts';

const BOOLEAN_RULES = [
  'teams',
  'blocks',
  'threeSixesForfeit',
  'bonusOnCapture',
  'bonusOnHome',
  'playForPlaces',
  'livelyDice',
  'captureToGoHome',
  'headStart',
  'oneHomeWins',
] as const;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isColor = (value: unknown): value is Color =>
  typeof value === 'string' && (ALL_COLORS as readonly string[]).includes(value);

/**
 * Problems with a set of rules, as a list of plain sentences. An empty list means
 * the rules can be played. Unknown keys are reported too, so a misspelled rule
 * is not silently ignored. `board` and `players` are only needed to check that
 * team games fit the board; pass them when they are known.
 */
export function validateRules(
  rules: unknown,
  board?: BoardSize,
  players?: readonly Color[],
): string[] {
  if (!isRecord(rules)) return ['rules must be an object'];
  const problems: string[] = [];
  for (const key of Object.keys(rules)) {
    if (!(key in DEFAULT_RULES)) problems.push(`unknown rule: ${key}`);
  }
  if ('tokensToFinish' in rules && !(FINISHES as readonly unknown[]).includes(rules.tokensToFinish)) {
    problems.push(`tokensToFinish must be ${FINISHES.join(' or ')}, got ${String(rules.tokensToFinish)}`);
  }
  for (const key of BOOLEAN_RULES) {
    if (key in rules && typeof rules[key] !== 'boolean') {
      problems.push(`${key} must be true or false, got ${String(rules[key])}`);
    }
  }
  if (rules.teams === true) {
    if (board !== undefined && board !== 4) problems.push('a team game needs the board for 4');
    if (players !== undefined && players.length !== 4) {
      problems.push('a team game needs every colour of the board for 4');
    }
  }
  return problems;
}

const COUNTERS = ['sinceSix', 'captures', 'lost', 'rolls', 'sixes'] as const;

/**
 * Problems with a game state, as a list of plain sentences. An empty list means
 * the state is one the engine could have produced, so it is safe to restore and
 * play on from. Accepts unknown input (parsed JSON, say) and reports what is
 * wrong instead of throwing. It checks shape and consistency, not that a move
 * is available: a 'move' phase with no legal move is for legalMoves to show.
 */
export function validateGameState(state: unknown): string[] {
  if (!isRecord(state)) return ['game state must be an object'];
  const problems: string[] = [];

  const board = state.board;
  if (board !== 4 && board !== 6) {
    problems.push(`board must be 4 or 6, got ${String(board)}`);
    return problems;
  }
  const { colors, home } = BOARDS[board];

  const rules = isRecord(state.rules) ? state.rules : null;
  if (!rules) problems.push('rules must be an object');
  else {
    for (const key of Object.keys(DEFAULT_RULES)) {
      if (!(key in rules)) problems.push(`rules.${key} is missing`);
    }
    problems.push(...validateRules(rules, board));
  }
  const tokensToFinish =
    rules && (FINISHES as readonly unknown[]).includes(rules.tokensToFinish)
      ? (rules.tokensToFinish as number)
      : null;

  const players: Color[] = [];
  if (!Array.isArray(state.players)) problems.push('players must be a list of colours');
  else {
    for (const player of state.players) {
      if (!isColor(player)) problems.push(`unknown player colour: ${String(player)}`);
      else if (!colors.includes(player)) problems.push(`${player} is not on the board for ${board}`);
      else if (players.includes(player)) problems.push(`${player} is playing twice`);
      else players.push(player);
    }
    if (players.length < 2) problems.push(`a game needs at least 2 players, got ${players.length}`);
    if (rules?.teams === true && players.length !== 4) {
      problems.push('a team game needs every colour of the board for 4');
    }
  }

  const tokens = isRecord(state.tokens) ? state.tokens : null;
  if (!tokens) problems.push('tokens must be an object keyed by colour');
  else {
    for (const color of ALL_COLORS) {
      const list = tokens[color];
      if (!Array.isArray(list)) {
        problems.push(`tokens.${color} must be a list`);
        continue;
      }
      const wanted = players.includes(color) ? tokensToFinish : 0;
      if (wanted !== null && list.length !== wanted) {
        problems.push(`tokens.${color} has ${list.length} tokens, expected ${wanted}`);
      }
      for (const progress of list) {
        if (!Number.isInteger(progress) || (progress as number) < YARD || (progress as number) > home) {
          problems.push(`tokens.${color} has a token at ${String(progress)}, outside ${YARD} to ${home}`);
        }
      }
    }
  }
  const finished = (color: Color) =>
    tokens !== null &&
    Array.isArray(tokens[color]) &&
    (tokens[color] as unknown[]).length > 0 &&
    (rules?.oneHomeWins === true
      ? (tokens[color] as unknown[]).includes(home)
      : (tokens[color] as unknown[]).every((p) => p === home));

  if (!isColor(state.current) || !players.includes(state.current)) {
    problems.push(`current must be one of the players, got ${String(state.current)}`);
  }
  const phase = state.phase;
  if (phase !== 'roll' && phase !== 'move' && phase !== 'over') {
    problems.push(`phase must be roll, move or over, got ${String(phase)}`);
  } else if (phase === 'move') {
    if (!Number.isInteger(state.die) || (state.die as number) < 1 || (state.die as number) > 6) {
      problems.push(`die must be a whole number from 1 to 6 while moving, got ${String(state.die)}`);
    }
  } else if (state.die !== null) {
    problems.push(`die must be null outside the move phase, got ${String(state.die)}`);
  }
  if (!Number.isInteger(state.consecutiveSixes) || (state.consecutiveSixes as number) < 0) {
    problems.push(`consecutiveSixes must be a whole number from 0, got ${String(state.consecutiveSixes)}`);
  } else if (rules?.threeSixesForfeit === true && (state.consecutiveSixes as number) >= 3) {
    problems.push('consecutiveSixes cannot reach 3 when the third six forfeits');
  }

  for (const counter of COUNTERS) {
    const values = isRecord(state[counter]) ? state[counter] : null;
    if (!values) {
      problems.push(`${counter} must be an object keyed by colour`);
      continue;
    }
    for (const color of ALL_COLORS) {
      const value = values[color];
      if (!Number.isInteger(value) || (value as number) < 0) {
        problems.push(`${counter}.${color} must be a whole number from 0, got ${String(value)}`);
      } else if (!players.includes(color) && value !== 0) {
        problems.push(`${counter}.${color} is ${value} but ${color} is not playing`);
      }
    }
  }
  if (isRecord(state.rolls) && isRecord(state.sixes) && isRecord(state.sinceSix)) {
    for (const color of players) {
      const rolls = state.rolls[color] as number;
      if (Number.isInteger(rolls) && Number.isInteger(state.sixes[color]) && (state.sixes[color] as number) > rolls) {
        problems.push(`${color} has more sixes than rolls`);
      }
      if (Number.isInteger(rolls) && Number.isInteger(state.sinceSix[color]) && (state.sinceSix[color] as number) > rolls) {
        problems.push(`${color} has waited longer since a six than it has rolled`);
      }
    }
  }

  const ranking: Color[] = [];
  if (!Array.isArray(state.ranking)) problems.push('ranking must be a list of colours');
  else {
    for (const color of state.ranking) {
      if (!isColor(color) || !players.includes(color)) {
        problems.push(`ranking holds ${String(color)}, who is not playing`);
      } else if (ranking.includes(color)) problems.push(`${color} is ranked twice`);
      else ranking.push(color);
    }
  }
  if (phase === 'over') {
    if (ranking.length === 0) problems.push('a finished game needs a ranking');
    // The winner (both winners, in a team game) brought home what the rules ask. Later
    // places may simply have been left standing when the game ended.
    const winners = rules?.teams === true ? ranking.slice(0, 2) : ranking.slice(0, 1);
    for (const color of winners) {
      if (!finished(color)) problems.push(`${color} is ranked as a winner but has not finished`);
    }
  } else if (phase === 'roll' || phase === 'move') {
    for (const color of ranking) {
      if (!finished(color)) problems.push(`${color} is ranked but has not finished`);
    }
    for (const color of players) {
      if (finished(color) && !ranking.includes(color)) {
        problems.push(`${color} has finished but is not ranked`);
      }
    }
    if (
      rules?.teams !== true &&
      isColor(state.current) &&
      ranking.includes(state.current)
    ) {
      problems.push(`${state.current} has finished but has the turn`);
    }
  }

  return problems;
}

/** Throw a RuleError listing every problem, unless the state is valid. */
export function assertValidGameState(state: unknown): asserts state is GameState {
  const problems = validateGameState(state);
  if (problems.length > 0) {
    throw new RuleError('INVALID_STATE', `Invalid game state: ${problems.join('; ')}`);
  }
}
