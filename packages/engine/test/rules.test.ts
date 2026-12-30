import { describe, expect, it } from 'vitest';
import {
  BOARDS,
  COLORS,
  MODES,
  RuleError,
  SIX_PLAYER_RULES,
  applyKnownMove,
  applyMove,
  applyRoll,
  assertValidGameState,
  canGoHome,
  createGame,
  hasFinished,
  legalMoves,
  modeOf,
  moverOf,
  dieChances,
  dieChancesFor,
  partnerOf,
  ringIndex,
  rollOutcome,
  stepsOf,
  validateGameState,
} from '../src/index.ts';
import type { GameState, RuleErrorCode } from '../src/index.ts';
import { setup } from './helpers.ts';

const roll = (state: GameState, value: number) => applyRoll(state, value).state;
const play = (state: GameState, value: number, token: number) =>
  applyMove(roll(state, value), token).state;
const movable = (state: GameState, value: number) =>
  legalMoves(roll(state, value)).map((m) => m.token);

function expectError(code: RuleErrorCode, run: () => unknown) {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(RuleError);
    expect((error as RuleError).code).toBe(code);
    return;
  }
  throw new Error(`Expected ${code}`);
}

describe('setup', () => {
  it('puts players in clockwise order with all tokens in the yard', () => {
    const game = createGame(['blue', 'red', 'green']);
    expect(game.players).toEqual(['red', 'green', 'blue']);
    expect(game.tokens.red).toEqual([-1, -1, -1, -1]);
    expect(game.tokens.yellow).toEqual([]);
    expect(game.phase).toBe('roll');
  });

  it('rejects too few or repeated colours', () => {
    expectError('INVALID_PLAYERS', () => createGame(['red']));
    expectError('INVALID_PLAYERS', () => createGame(['red', 'red']));
  });

  it('wraps each path around the ring', () => {
    expect(ringIndex(BOARDS[4], 'red', 50)).toBe(50);
    expect(ringIndex(BOARDS[4], 'blue', 0)).toBe(39);
    expect(ringIndex(BOARDS[4], 'blue', 13)).toBe(0);
    expect(ringIndex(BOARDS[4], 'blue', 51)).toBeNull();
    expect(ringIndex(BOARDS[4], 'red', -1)).toBeNull();
  });
});

describe('leaving the yard', () => {
  it('passes the turn when nothing can move', () => {
    const result = applyRoll(createGame(['red', 'yellow']), 5);
    expect(result.events.map((e) => e.type)).toEqual(['rolled', 'noMove', 'turn']);
    expect(result.state.current).toBe('yellow');
  });

  it('releases a token on a six and rolls again', () => {
    const state = play(createGame(['red', 'yellow']), 6, 2);
    expect(state.tokens.red).toEqual([-1, -1, 0, -1]);
    expect(state).toMatchObject({ current: 'red', phase: 'roll' });
  });
});

describe('sixes', () => {
  it('forfeits the turn on the third in a row, keeping earlier moves', () => {
    let state = setup({ red: [0, -1, -1, -1] });
    state = play(state, 6, 0);
    state = play(state, 6, 0);
    const result = applyRoll(state, 6);
    expect(result.events.map((e) => e.type)).toEqual(['rolled', 'forfeited', 'turn']);
    expect(result.state).toMatchObject({ current: 'yellow', consecutiveSixes: 0 });
    expect(result.state.tokens.red[0]).toBe(12);
  });

  it('resets the count after another value', () => {
    // 6, 6, then a 2 that captures (yellow 40 is ring 14), then a third six.
    let state = setup({ red: [0, -1, -1, -1], yellow: [40, -1, -1, -1] });
    state = play(play(state, 6, 0), 6, 0);
    state = play(state, 2, 0);
    expect(state).toMatchObject({ current: 'red', consecutiveSixes: 0 });
    expect(roll(state, 6).phase).toBe('move');
  });

  it('rolls again even when a six cannot be played', () => {
    const state = roll(setup({ red: [55, 56, 56, 56] }), 6);
    expect(state).toMatchObject({ current: 'red', phase: 'roll', consecutiveSixes: 1 });
  });

  it('counts every roll and six, also the ones that cannot be played', () => {
    let state = setup({ red: [0, -1, -1, -1] });
    state = roll(play(play(state, 6, 0), 6, 0), 6); // Forfeited.
    expect(state).toMatchObject({ rolls: { red: 3, yellow: 0 }, sixes: { red: 3, yellow: 0 } });
    state = roll(state, 2); // Yellow has no token out.
    expect(state).toMatchObject({ rolls: { red: 3, yellow: 1 }, sixes: { red: 3, yellow: 0 } });
  });

  it('can be allowed without limit', () => {
    let state = setup({ red: [0, -1, -1, -1] }, { rules: { threeSixesForfeit: false } });
    state = play(play(state, 6, 0), 6, 0);
    expect(roll(state, 6)).toMatchObject({ current: 'red', phase: 'move' });
  });
});

describe('captures', () => {
  it('sends an opponent to the yard and rolls again', () => {
    // Yellow progress 29 is ring (26 + 29) % 52 = 3.
    const result = applyMove(roll(setup({ red: [1, -1, -1, -1], yellow: [29, 5, -1, -1] }), 2), 0);
    expect(result.state.tokens.yellow).toEqual([-1, 5, -1, -1]);
    expect(result.state.current).toBe('red');
    expect(result.events[0]).toMatchObject({
      type: 'moved',
      move: { captures: [{ color: 'yellow', token: 0 }] },
    });
    expect(result.state.captures).toMatchObject({ red: 1, green: 0, yellow: 0, blue: 0 });
    expect(result.state.lost).toMatchObject({ red: 0, green: 0, yellow: 1, blue: 0 });
  });

  it('cannot touch a pair without blocks, but can pass it', () => {
    // A pair on ring 3.
    const state = setup({ red: [1, -1, -1, -1], yellow: [29, 29, -1, -1] }, { rules: { blocks: false } });
    expect(movable(state, 1)).toEqual([0]);
    expect(movable(state, 2)).toEqual([]);
    expect(movable(state, 4)).toEqual([0]);
    expect(play(state, 4, 0).tokens.yellow).toEqual([29, 29, -1, -1]);
  });

  it('can take a token once its pair has split', () => {
    const state = play(setup({ red: [1, -1, -1, -1], yellow: [29, 30, -1, -1] }), 2, 0);
    expect(state.tokens.yellow).toEqual([-1, 30, -1, -1]);
  });

  it('does not capture on a safe square', () => {
    // Yellow progress 34 is ring 8, a star.
    const state = play(setup({ red: [6, -1, -1, -1], yellow: [34, -1, -1, -1] }), 2, 0);
    expect(state.tokens.yellow[0]).toBe(34);
    expect(state.tokens.red[0]).toBe(8);
    expect(state.current).toBe('yellow');
  });

  it('never reaches into a home column', () => {
    const state = play(setup({ red: [50, -1, -1, -1], yellow: [51, -1, -1, -1] }), 1, 0);
    expect(state.tokens.yellow[0]).toBe(51);
  });

  it('gives no extra roll when that bonus is off', () => {
    const start = setup(
      { red: [1, -1, -1, -1], yellow: [29, -1, -1, -1] },
      { rules: { bonusOnCapture: false } },
    );
    expect(play(start, 2, 0).current).toBe('yellow');
  });
});

describe('blocks', () => {
  // Yellow 29 is ring 3, and yellow 34 is ring 8, a star.
  const lone = { red: [1, -1, -1, -1], yellow: [29, 29, -1, -1] };

  it('stop opponents passing a pair', () => {
    const state = setup(lone);
    expect(movable(state, 1)).toEqual([0]);
    expect(movable(state, 3)).toEqual([]);
    expect(movable(state, 4)).toEqual([]);
  });

  it('let a lone token land on a pair, where nothing happens', () => {
    const state = play(setup(lone), 2, 0);
    expect(state.tokens).toMatchObject({ red: [3, -1, -1, -1], yellow: [29, 29, -1, -1] });
    expect(state).toMatchObject({ current: 'yellow', captures: { red: 0 }, lost: { yellow: 0 } });
  });

  it('hold a lone token on the square until the pair has gone', () => {
    const held = setup({ red: [3, -1, -1, -1], yellow: [29, 29, -1, -1] });
    for (const die of [1, 2, 3, 4, 5]) expect(movable(held, die)).toEqual([]);
    const gone = play({ ...held, current: 'yellow' }, 2, 0);
    expect(gone.tokens).toMatchObject({ red: [3, -1, -1, -1], yellow: [30, 30, -1, -1] });
    expect(movable(gone, 1)).toEqual([0]);
  });

  it('move a pair together, by half of an even roll', () => {
    const state = setup({ red: [10, 10, -1, -1] });
    for (const die of [1, 3, 5]) expect(movable(state, die)).toEqual([]);
    for (const [die, to] of [[2, 11], [4, 12]] as const) {
      expect(play(state, die, 0).tokens.red).toEqual([to, to, -1, -1]);
      expect(play(state, die, 1).tokens.red).toEqual([to, to, -1, -1]);
    }
    // A six still releases a token, and still rolls again.
    expect(movable(state, 6)).toEqual([0, 1, 2, 3]);
    expect(play(state, 6, 0)).toMatchObject({ current: 'red', tokens: { red: [13, 13, -1, -1] } });
  });

  it('let a pair split only on a safe square', () => {
    const star = play(setup({ red: [7, 7, -1, -1] }), 2, 0);
    expect(star.tokens.red).toEqual([8, 8, -1, -1]);
    expect(play({ ...star, current: 'red' }, 3, 0).tokens.red).toEqual([11, 8, -1, -1]);
  });

  it('let a pair into the home column, where each token goes on alone', () => {
    const state = play(setup({ red: [49, 49, -1, -1] }), 4, 0);
    expect(state.tokens.red).toEqual([51, 51, -1, -1]);
    expect(play({ ...state, current: 'red' }, 5, 1).tokens.red).toEqual([51, 56, -1, -1]);
  });

  it('let a pair capture a pair, and lone tokens too', () => {
    const pair = play(setup({ red: [1, 1, -1, -1], yellow: [29, 29, -1, -1] }), 4, 0);
    expect(pair.tokens).toMatchObject({ red: [3, 3, -1, -1], yellow: [-1, -1, -1, -1] });
    expect(pair).toMatchObject({ current: 'red', captures: { red: 1 }, lost: { yellow: 2 } });
    const single = play(setup({ red: [1, 1, -1, -1], yellow: [29, -1, -1, -1] }), 4, 0);
    expect(single.tokens.yellow).toEqual([-1, -1, -1, -1]);
  });

  it('let a second token capture a pair by joining one that waits there', () => {
    // Red waits on yellow's pair on ring 3, and another red token is two behind.
    const waiting = setup({ red: [3, 1, -1, -1], yellow: [29, 29, -1, -1] });
    const result = applyMove(roll(waiting, 2), 1);
    expect(result.state.tokens).toMatchObject({ red: [3, 3, -1, -1], yellow: [-1, -1, -1, -1] });
    expect(result.state).toMatchObject({ current: 'red', captures: { red: 1 }, lost: { yellow: 2 } });
  });

  it('are not captured by joining on a safe square', () => {
    // Yellow 34 is ring 8, a star.
    const state = play(setup({ red: [8, 6, -1, -1], yellow: [34, 34, -1, -1] }), 2, 1);
    expect(state.tokens).toMatchObject({ red: [8, 8, -1, -1], yellow: [34, 34, -1, -1] });
  });

  it('let partners capture a pair by making one together', () => {
    // Red waits on green's pair: green 42 is ring 3. Yellow 27 is ring 1.
    const all = { players: [...COLORS], rules: { teams: true }, current: 'yellow' as const };
    const start = setup({ red: [3, -1, -1, -1], green: [42, 42, -1, -1], yellow: [27, -1, -1, -1] }, all);
    const state = play(start, 2, 0);
    expect(state.tokens).toMatchObject({ red: [3, -1, -1, -1], green: [-1, -1, -1, -1], yellow: [29, -1, -1, -1] });
    expect(state.current).toBe('yellow');
  });

  it('stop a pair passing a pair', () => {
    const state = setup({ red: [1, 1, -1, -1], yellow: [28, 28, -1, -1] }); // On ring 2.
    expect(movable(state, 2)).toEqual([0, 1]);
    expect(movable(state, 4)).toEqual([]);
  });

  it('leave the third token on a square free to go', () => {
    const state = setup({ red: [10, 10, 10, -1] });
    expect(movable(state, 3)).toEqual([2]);
    expect(play(state, 4, 2).tokens.red).toEqual([10, 10, 14, -1]);
    expect(play(state, 4, 0).tokens.red).toEqual([12, 12, 10, -1]);
  });

  it('do not stop the colour that made the pair', () => {
    expect(movable(setup({ red: [1, 3, 3, -1] }), 4)).toContain(0);
  });

  it('have no effect on safe squares', () => {
    const state = setup({ red: [6, -1, -1, -1], yellow: [34, 34, -1, -1] });
    expect(movable(state, 2)).toEqual([0]);
    expect(movable(state, 3)).toEqual([0]);
  });

  it('do not hold two pairs that share a square', () => {
    const state = setup({ red: [3, 3, -1, -1], yellow: [29, 29, -1, -1] });
    expect(movable(state, 2)).toEqual([0, 1]);
    expect(movable({ ...state, current: 'yellow' }, 2)).toEqual([0, 1]);
  });

  it('do not lock partners together, though they are still a pair to others', () => {
    const all = { players: [...COLORS], rules: { teams: true } };
    const state = setup({ red: [3, -1, -1, -1], yellow: [29, -1, -1, -1], blue: [14, -1, -1, -1] }, all);
    expect(movable(state, 3)).toEqual([0]);
    const blue = { ...state, current: 'blue' as const }; // On ring 1, two behind them.
    expect(movable(blue, 3)).toEqual([]);
    expect(play(blue, 2, 0).tokens).toMatchObject({ red: [3, -1, -1, -1], yellow: [29, -1, -1, -1] });
  });
});

describe('home', () => {
  it('needs an exact roll', () => {
    const state = setup({ red: [53, -1, -1, -1] });
    expect(movable(state, 4)).toEqual([]);
    expect(movable(state, 3)).toEqual([0]);
  });

  it('grants another roll, unless that bonus is off', () => {
    expect(play(setup({ red: [53, 4, -1, -1] }), 3, 0).current).toBe('red');
    const off = setup({ red: [53, 4, -1, -1] }, { rules: { bonusOnHome: false } });
    expect(play(off, 3, 0).current).toBe('yellow');
  });
});

describe('finishing', () => {
  it('ranks both players when a two-player game ends', () => {
    const result = applyMove(roll(setup({ red: [53, 56, 56, 56] }), 3), 0);
    expect(result.state).toMatchObject({ phase: 'over', die: null, ranking: ['red', 'yellow'] });
    expect(result.events.map((e) => e.type)).toEqual(['moved', 'finished', 'gameOver']);
  });

  it('plays on for places and skips finished players', () => {
    let state = setup({ red: [53, 56, 56, 56] }, { players: ['red', 'green', 'yellow'] });
    state = play(state, 3, 0);
    expect(state).toMatchObject({ phase: 'roll', current: 'green', ranking: ['red'] });
    state = roll(roll(state, 1), 1);
    expect(state.current).toBe('green');
  });

  it('can stop at the first winner', () => {
    const start = setup(
      { red: [53, 56, 56, 56] },
      { players: ['red', 'green', 'yellow'], rules: { playForPlaces: false } },
    );
    expect(play(start, 3, 0)).toMatchObject({ phase: 'over', ranking: ['red'] });
  });
});

describe('shorter games', () => {
  const rules = { tokensToFinish: 2 } as const;

  it('give everyone two tokens', () => {
    const game = createGame(['red', 'yellow'], rules);
    expect(game.tokens).toMatchObject({ red: [-1, -1], green: [], yellow: [-1, -1] });
    expect(movable(game, 6)).toEqual([0, 1]);
  });

  it('end once both are home', () => {
    const start = setup({ red: [53, 20], yellow: [10, -1] }, { rules });
    expect(play(start, 3, 0)).toMatchObject({ phase: 'roll', current: 'red', ranking: [] });
    const end = play(setup({ red: [53, 56], yellow: [10, -1] }, { rules }), 3, 0);
    expect(end).toMatchObject({ phase: 'over', ranking: ['red', 'yellow'] });
  });
});

describe('the board for six', () => {
  const board = BOARDS[6];
  const options = { board: 6 as const, players: [...board.colors] };

  it('has its own colours, and seats two to six', () => {
    expect(createGame(['purple', 'red', 'pink'], {}, 6).players).toEqual(['red', 'pink', 'purple']);
    expect(createGame([...board.colors], {}, 6).players).toHaveLength(6);
    expectError('INVALID_PLAYERS', () => createGame(['red', 'pink']));
    expectError('INVALID_PLAYERS', () => createGame([...COLORS], { teams: true }, 6));
  });

  it('starts everyone 13 squares apart on a ring of 78', () => {
    expect(board).toMatchObject({ ringSize: 78, lastRing: 76, home: 82 });
    expect(board.colors.map((c) => ringIndex(board, c, 0))).toEqual([0, 13, 26, 39, 52, 65]);
    expect(ringIndex(board, 'purple', 13)).toBe(0);
    expect(ringIndex(board, 'red', 76)).toBe(76);
    expect(ringIndex(board, 'red', 77)).toBeNull();
  });

  it('has two safe squares to a stretch', () => {
    expect(board.safe.size).toBe(12);
    // Green 8 is its star, on ring 21. Green 4, on ring 17, is an ordinary square.
    const star = play(setup({ red: [19, -1, -1, -1], green: [8, -1, -1, -1] }, options), 2, 0);
    expect(star.tokens).toMatchObject({ red: [21, -1, -1, -1], green: [8, -1, -1, -1] });
    const plain = play(setup({ red: [15, -1, -1, -1], green: [4, -1, -1, -1] }, options), 2, 0);
    expect(plain.tokens).toMatchObject({ red: [17, -1, -1, -1], green: [-1, -1, -1, -1] });
  });

  it('allows captures past the end of the shorter ring', () => {
    // Purple 1 is ring 66, two ahead of red.
    const state = play(setup({ red: [64, -1, -1, -1], purple: [1, -1, -1, -1] }, options), 2, 0);
    expect(state.tokens.purple).toEqual([-1, -1, -1, -1]);
    expect(state.captures.red).toBe(1);
  });

  it('is won by bringing two tokens home by exact roll', () => {
    const start = setup({ red: [80, 82] }, { ...options, rules: SIX_PLAYER_RULES });
    expect(roll(start, 3)).toMatchObject({ phase: 'roll', current: 'green' });
    expect(play(start, 2, 0)).toMatchObject({ phase: 'over', ranking: ['red'] });
  });
});

describe('team games', () => {
  const all = { players: [...COLORS], rules: { teams: true } };

  it('need all four colours', () => {
    expectError('INVALID_PLAYERS', () => createGame(['red', 'yellow'], { teams: true }));
    expectError('INVALID_PLAYERS', () => createGame(['red', 'green', 'blue'], { teams: true }));
  });

  it('let partners share a square, where together they are a pair', () => {
    // Yellow 29 is ring 3.
    const state = play(setup({ red: [1, -1, -1, -1], yellow: [29, -1, -1, -1] }, all), 2, 0);
    expect(state.tokens).toMatchObject({ red: [3, -1, -1, -1], yellow: [29, -1, -1, -1] });
    expect(state.current).toBe('green');
    // Blue 14 is ring 1, two behind them.
    const blue = { ...state, current: 'blue' as const, tokens: { ...state.tokens, blue: [14, -1, -1, -1] } };
    expect(play(blue, 2, 0).tokens).toMatchObject({ red: [3, -1, -1, -1], yellow: [29, -1, -1, -1] });
    expect(movable(blue, 3)).toEqual([]);
  });

  it('still let opponents capture a lone token', () => {
    // Green 42 is ring 3.
    const state = play(setup({ red: [1, -1, -1, -1], green: [42, -1, -1, -1] }, all), 2, 0);
    expect(state.tokens.green[0]).toBe(-1);
  });

  it('go on until both partners are home, moving the partner once finished', () => {
    let state = setup({ red: [53, 56, 56, 56], yellow: [53, 56, 56, 56] }, all);
    const finish = applyMove(roll(state, 3), 0);
    expect(finish.events.map((e) => e.type)).toEqual(['moved', 'finished', 'turn']);
    state = finish.state;
    expect(state).toMatchObject({ current: 'red', phase: 'roll', ranking: ['red'] });
    expect(moverOf(state)).toBe('yellow');
    const end = applyMove(roll(state, 3), 0);
    expect(end.events.map((e) => e.type)).toEqual(['moved', 'finished', 'gameOver']);
    expect(end.state).toMatchObject({ phase: 'over', ranking: ['red', 'yellow', 'green', 'blue'] });
  });

  it('put the winning pair first even if an opponent finished before them', () => {
    const state = {
      ...setup({ red: [53, 56, 56, 56], green: [56, 56, 56, 56], yellow: [56, 56, 56, 56] }, all),
      ranking: ['green', 'yellow'] as const,
    };
    expect(play(state, 3, 0).ranking).toEqual(['yellow', 'red', 'green', 'blue']);
  });

  it('do not skip a finished player, who can release the partner from the yard', () => {
    const start = setup({ red: [1, -1, -1, -1], green: [56, 56, 56, 56] }, all);
    let state: GameState = { ...start, ranking: ['green'] };
    state = play(state, 1, 0);
    expect(state.current).toBe('green');
    state = play(state, 6, 2);
    expect(state.tokens.blue).toEqual([-1, -1, 0, -1]);
    expect(state.current).toBe('green');
  });
});

describe('needing a capture to go home', () => {
  const rules = MODES.master;
  const captured = (state: GameState, color: 'red' | 'yellow'): GameState => ({
    ...state,
    captures: { ...state.captures, [color]: 1 },
  });

  it('sends a token round again until its player has captured', () => {
    const state = setup({ red: [48, -1, -1, -1] }, { rules });
    expect(canGoHome(state, 'red')).toBe(false);
    // Four on is ring 52, which is red's own start.
    expect(play(state, 4, 0).tokens.red).toEqual([0, -1, -1, -1]);
    expect(play(state, 5, 0).tokens.red).toEqual([1, -1, -1, -1]);
    expect(play(captured(state, 'red'), 4, 0).tokens.red).toEqual([52, -1, -1, -1]);
    // Someone else's capture does not help.
    expect(play(captured(state, 'yellow'), 4, 0).tokens.red).toEqual([0, -1, -1, -1]);
  });

  it('never leaves a token on the square before its own start', () => {
    const state = setup({ red: [48, -1, -1, -1] }, { rules });
    expect(movable(state, 3)).toEqual([]);
    expect(movable(state, 2)).toEqual([0]);
  });

  it('opens the column with the very first capture', () => {
    // Yellow 29 is ring 3.
    const state = play(setup({ red: [1, 48, -1, -1], yellow: [29, -1, -1, -1] }, { rules }), 2, 0);
    expect(canGoHome(state, 'red')).toBe(true);
    expect(play(state, 4, 1).tokens.red).toEqual([3, 52, -1, -1]);
  });

  it('captures on the way round, and moves pairs round together', () => {
    // Yellow 28 is ring 2.
    const hit = play(setup({ red: [49, -1, -1, -1], yellow: [28, -1, -1, -1] }, { rules }), 5, 0);
    expect(hit.tokens).toMatchObject({ red: [2, -1, -1, -1], yellow: [-1, -1, -1, -1] });
    expect(play(setup({ red: [50, 50, -1, -1] }, { rules }), 4, 0).tokens.red).toEqual([0, 0, -1, -1]);
    expect(movable(setup({ red: [50, 50, -1, -1] }, { rules }), 2)).toEqual([]);
  });

  it('lets a pair block the way round, also on the square before the start', () => {
    // Yellow 25 is ring 51, between red's last square and its start.
    const state = setup({ red: [49, -1, -1, -1], yellow: [25, 25, -1, -1] }, { rules });
    expect(movable(state, 1)).toEqual([0]);
    expect(movable(state, 4)).toEqual([]);
    // With the column open red turns off before the pair.
    expect(movable(captured(state, 'red'), 4)).toEqual([0]);
  });

  it('works on the board for six', () => {
    const state = setup({ red: [75, -1] }, { rules: { ...SIX_PLAYER_RULES, ...rules }, board: 6, players: ['red', 'blue'] });
    expect(play(state, 5, 0).tokens.red).toEqual([2, -1]);
    expect(movable(state, 2)).toEqual([]);
  });

  it('is shared by partners', () => {
    const all = { players: [...COLORS], rules: { ...rules, teams: true } };
    const state = captured(setup({ red: [48, -1, -1, -1] }, all), 'yellow');
    expect(canGoHome(state, 'red')).toBe(true);
    expect(canGoHome(state, 'green')).toBe(false);
  });

  it('counts the squares of a move that goes round', () => {
    expect(stepsOf(BOARDS[4], { from: 48, to: 1 })).toBe(5);
    expect(stepsOf(BOARDS[4], { from: 3, to: 7 })).toBe(4);
    expect(stepsOf(BOARDS[4], { from: -1, to: 0 })).toBe(1);
  });
});

describe('quick games', () => {
  const rules = MODES.quick;

  it('start with half the tokens out, where they are free to go alone', () => {
    const game = createGame(['red', 'yellow'], rules);
    expect(game.tokens).toMatchObject({ red: [0, 0, -1, -1], yellow: [0, 0, -1, -1], green: [] });
    expect(movable(game, 3)).toEqual([0, 1]);
    expect(createGame(['red', 'blue'], { ...SIX_PLAYER_RULES, ...rules }, 6).tokens.red).toEqual([0, -1]);
  });

  it('end with the first token home, without playing for places', () => {
    const start = setup({ red: [53, 4, -1, -1] }, { players: ['red', 'green', 'yellow'], rules });
    const end = play({ ...start, captures: { ...start.captures, red: 1 } }, 3, 0);
    expect(end).toMatchObject({ phase: 'over', ranking: ['red'], tokens: { red: [56, 4, -1, -1] } });
    expect(validateGameState(end)).toEqual([]);
  });

  it('need one home from each partner, and clear the rest of the first to finish', () => {
    const all = { players: [...COLORS], rules: { ...rules, teams: true } };
    const start = setup({ red: [53, 4, 4, -1], yellow: [53, 0, -1, -1] }, all);
    let state = play({ ...start, captures: { ...start.captures, red: 1 } }, 3, 0);
    expect(state).toMatchObject({ phase: 'roll', current: 'red', ranking: ['red'] });
    expect(state.tokens.red).toEqual([56, -1, -1, -1]);
    expect(validateGameState(state)).toEqual([]);
    expect(moverOf(state)).toBe('yellow');
    state = play(state, 3, 0);
    expect(state).toMatchObject({ phase: 'over', ranking: ['red', 'yellow', 'green', 'blue'] });
    expect(validateGameState(state)).toEqual([]);
  });
});

describe('modes', () => {
  it('are recognised from their rules', () => {
    for (const mode of ['classic', 'master', 'quick'] as const) {
      expect(modeOf(createGame(['red', 'yellow'], MODES[mode]).rules)).toBe(mode);
    }
    expect(modeOf(SIX_PLAYER_RULES)).toBe('classic');
  });
});

describe('invalid requests', () => {
  it('rejects actions in the wrong phase', () => {
    const game = createGame(['red', 'yellow']);
    expectError('WRONG_PHASE', () => applyMove(game, 0));
    expectError('WRONG_PHASE', () => applyRoll(roll(game, 6), 6));
    const over = play(setup({ red: [53, 56, 56, 56] }), 3, 0);
    expectError('WRONG_PHASE', () => applyRoll(over, 1));
  });

  it('rejects impossible dice', () => {
    for (const value of [0, 7, 2.5, Number.NaN]) {
      expectError('INVALID_DIE', () => applyRoll(createGame(['red', 'yellow']), value));
    }
  });

  it('rejects tokens that cannot move', () => {
    const state = roll(setup({ red: [4, -1, -1, -1] }), 3);
    for (const token of [1, 4, -1, 0.5]) expectError('ILLEGAL_MOVE', () => applyMove(state, token));
  });
});

describe('validating setup and restored states', () => {
  it('rejects rules that are not rules', () => {
    expectError('INVALID_RULES', () => createGame(['red', 'yellow'], { tokensToFinish: 3 as never }));
    expectError('INVALID_RULES', () => createGame(['red', 'yellow'], { blocks: 'yes' as never }));
    expectError('INVALID_RULES', () => createGame(['red', 'yellow'], { livelyDice: 1 as never }));
    expectError('INVALID_RULES', () =>
      createGame(['red', 'yellow'], { turbo: true } as never),
    );
    expectError('INVALID_RULES', () => createGame(['red', 'yellow'], null as never));
    expectError('INVALID_RULES', () => createGame(['red', 'yellow'], {}, 5 as never));
    expectError('INVALID_PLAYERS', () => createGame(['red', 'orange' as never]));
    expectError('INVALID_PLAYERS', () => createGame(['red', 'yellow'], { teams: true }, 6));
  });

  it('lets the caller choose who starts, and nobody else', () => {
    expect(createGame(['red', 'yellow']).current).toBe('red');
    expect(createGame(['red', 'yellow'], {}, 4, { start: 'yellow' }).current).toBe('yellow');
    expectError('INVALID_PLAYERS', () =>
      createGame(['red', 'yellow'], {}, 4, { start: 'green' }),
    );
  });

  it('accepts states the engine produces, including after JSON', () => {
    const game = play(setup({ red: [1, -1, -1, -1], yellow: [29, -1, -1, -1] }), 2, 0);
    expect(validateGameState(game)).toEqual([]);
    expect(validateGameState(JSON.parse(JSON.stringify(game)))).toEqual([]);
    expect(() => assertValidGameState(game)).not.toThrow();
    const over = play(setup({ red: [53, 56, 56, 56] }), 3, 0);
    expect(validateGameState(over)).toEqual([]);
  });

  it('lists what is wrong with a restored state instead of throwing', () => {
    const game = createGame(['red', 'yellow']);
    expect(validateGameState(null)).not.toEqual([]);
    expect(validateGameState({ ...game, board: 5 }).join(' ')).toMatch(/board/);
    expect(validateGameState({ ...game, current: 'green' }).join(' ')).toMatch(/current/);
    expect(validateGameState({ ...game, phase: 'move', die: null }).join(' ')).toMatch(/die/);
    expect(validateGameState({ ...game, die: 3 }).join(' ')).toMatch(/die/);
    expect(
      validateGameState({ ...game, tokens: { ...game.tokens, red: [99, -1, -1, -1] } }).join(' '),
    ).toMatch(/tokens\.red/);
    expect(
      validateGameState({ ...game, tokens: { ...game.tokens, green: [-1] } }).join(' '),
    ).toMatch(/tokens\.green/);
    expect(validateGameState({ ...game, players: ['red', 'red'] }).join(' ')).toMatch(/twice/);
    expect(
      validateGameState({ ...game, rules: { ...game.rules, tokensToFinish: 3 } }).join(' '),
    ).toMatch(/tokensToFinish/);
    expect(
      validateGameState({ ...game, ranking: ['red'] }).join(' '),
    ).toMatch(/ranked but has not finished/);
    expect(() => assertValidGameState({ ...game, current: 'green' })).toThrow(RuleError);
  });

  it('guards partnerOf to the board for four, and hasFinished to players', () => {
    expect(partnerOf('red')).toBe('yellow');
    expect(() => partnerOf('purple')).toThrow(RangeError);
    expect(() => partnerOf('pink')).toThrow(RangeError);
    const game = createGame(['red', 'yellow']);
    expect(hasFinished(game, 'green')).toBe(false);
    expect(hasFinished(setup({ red: [56, 56, 56, 56] }), 'red')).toBe(true);
    expect(hasFinished(game, 'red')).toBe(false);
  });
});

describe('pairs against three or more, and held tokens', () => {
  // Yellow 29 is ring 3.
  it('a pair landing on three opponents captures all three', () => {
    const state = play(
      setup({ red: [1, 1, -1, -1], yellow: [29, 29, 29, -1] }),
      4,
      0,
    );
    expect(state.tokens).toMatchObject({ red: [3, 3, -1, -1], yellow: [-1, -1, -1, -1] });
    // Captures count moves, lost counts tokens: one move, three tokens lost.
    expect(state).toMatchObject({ captures: { red: 1 }, lost: { yellow: 3 } });
  });

  it('a lone token landing on three opponents captures none and is held', () => {
    const state = play(
      setup({ red: [1, -1, -1, -1], yellow: [29, 29, 29, -1] }),
      2,
      0,
    );
    expect(state.tokens).toMatchObject({ red: [3, -1, -1, -1], yellow: [29, 29, 29, -1] });
    expect(state).toMatchObject({ captures: { red: 0 }, lost: { yellow: 0 } });
    // Held: it cannot leave while the pair stands there.
    const held = { ...state, current: 'red' as const };
    for (const die of [1, 2, 3, 4, 5]) expect(movable(held, die)).toEqual([]);
  });

  it('a third party landing on a held token captures it, but spares the pair holding it', () => {
    // Red is held on yellow's pair at ring 3. Green 40 is ring 1, two behind.
    const state = setup(
      { red: [3, -1, -1, -1], green: [40, -1, -1, -1], yellow: [29, 29, -1, -1] },
      { players: ['red', 'green', 'yellow'], current: 'green' },
    );
    const after = play(state, 2, 0);
    expect(after.tokens).toMatchObject({
      red: [-1, -1, -1, -1],
      green: [42, -1, -1, -1],
      yellow: [29, 29, -1, -1],
    });
    expect(after).toMatchObject({ captures: { green: 1 }, lost: { red: 1, yellow: 0 } });
  });
});

describe('bonus rolls do not stack', () => {
  it('a six that captures earns one more roll, not two', () => {
    // Yellow 33 is ring 7, six ahead of red.
    let state = play(setup({ red: [1, 20, -1, -1], yellow: [33, -1, -1, -1] }), 6, 0);
    expect(state).toMatchObject({ current: 'red', phase: 'roll', consecutiveSixes: 1 });
    expect(state.tokens.yellow[0]).toBe(-1);
    state = play(state, 1, 1);
    expect(state.current).toBe('yellow');
  });

  it('a six that brings a token home earns one more roll, not two', () => {
    let state = play(setup({ red: [50, 20, -1, -1] }), 6, 0);
    expect(state).toMatchObject({ current: 'red', phase: 'roll', consecutiveSixes: 1 });
    expect(state.tokens.red[0]).toBe(56);
    state = play(state, 1, 1);
    expect(state.current).toBe('yellow');
  });

  it('a capture earns the capture bonus once', () => {
    // Red 44 capturing on ring 46 (yellow 20), then a plain move passes the turn.
    let state = play(setup({ red: [44, 20, -1, -1], yellow: [20, -1, -1, -1] }), 2, 0);
    expect(state).toMatchObject({ current: 'red', phase: 'roll' });
    state = play(state, 1, 1);
    expect(state.current).toBe('yellow');
  });
});

describe('search fast paths agree with the plain ones', () => {
  it('rollOutcome returns the same state and moves as applyRoll + legalMoves', () => {
    const state = setup({ red: [1, 20, -1, -1], yellow: [29, 5, -1, -1] });
    for (let die = 1; die <= 6; die++) {
      const outcome = rollOutcome(state, die);
      expect(outcome.state).toEqual(applyRoll(state, die).state);
      expect(outcome.events).toEqual(applyRoll(state, die).events);
      expect(outcome.moves).toEqual(
        outcome.state.phase === 'move' ? legalMoves(outcome.state) : [],
      );
    }
  });

  it('applyKnownMove matches applyMove for every legal move', () => {
    const state = roll(setup({ red: [1, 1, 20, -1], yellow: [29, 29, -1, -1] }), 2);
    for (const move of legalMoves(state)) {
      expect(applyKnownMove(state, move)).toEqual(applyMove(state, move.token));
    }
  });

  it('dieChancesFor matches dieChances given the same capture flags', () => {
    const state = setup({ red: [1, 20, -1, -1], yellow: [29, 5, -1, -1] });
    const outcomes = [1, 2, 3, 4, 5, 6].map((die) => rollOutcome(state, die));
    const chances = dieChancesFor(
      state,
      outcomes.map((o) => o.moves.some((m) => m.captures.length > 0)),
      outcomes[5]!.moves.length > 0,
    );
    expect(chances).toEqual(dieChances(state));
  });
});
