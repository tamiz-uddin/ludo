import { BOARDS, MODES, SIX_PLAYER_RULES, applyRoll, createGame } from '@ludo/engine';
import type { Color, GameState, Rules } from '@ludo/engine';
import { describe, expect, it } from 'vitest';
import { LEVELS, chooseMove, winChances } from '../src/index.ts';
import type { Level } from '../src/index.ts';
import { seededRandom } from '../scripts/play.ts';

const { home: HOME } = BOARDS[4];
const limits = { maxDepth: 1, timeMs: Infinity };

function position(
  tokens: Partial<Record<Color, number[]>>,
  die: number,
  rules: Partial<Rules> = {},
): GameState {
  const game = createGame(['red', 'yellow'], rules);
  return applyRoll({ ...game, tokens: { ...game.tokens, ...tokens } }, die).state;
}

const bot = (level: Level, seed = 1) => {
  const random = seededRandom(seed);
  return (state: GameState) => chooseMove(state, level, { random, limits });
};

describe.each(['medium', 'hard', 'expert'] as const)('%s bot', (level) => {
  const choose = bot(level);

  it('takes a capture over an ordinary move', () => {
    // Yellow 29 is ring 3, two ahead of red's first token.
    expect(choose(position({ red: [1, 20, -1, -1], yellow: [29, -1, -1, -1] }, 2))).toBe(0);
  });

  it('brings out a new token on a six', () => {
    expect(choose(position({ red: [15, -1, -1, -1] }, 6))).not.toBe(0);
  });

  it('captures with the tokens of its partner once its own are home', () => {
    const game = createGame(['red', 'green', 'yellow', 'blue'], { teams: true });
    const home = [HOME, HOME, HOME, HOME];
    // Green 16 is ring 29, two ahead of yellow's third token.
    const tokens = { ...game.tokens, red: home, yellow: [20, -1, 1, -1], green: [16, -1, -1, -1] };
    expect(choose(applyRoll({ ...game, tokens, ranking: ['red'] }, 2).state)).toBe(2);
  });

  it('wins when it can', () => {
    expect(choose(position({ red: [HOME, HOME, HOME, 53] }, 3))).toBe(3);
  });
});

describe.each(['hard', 'expert'] as const)('%s bot', (level) => {
  it('returns a legal move when it has no time to think', () => {
    const state = position({ red: [1, 20, 30, -1], yellow: [29, 5, 40, -1] }, 2);
    const token = chooseMove(state, level, { limits: { maxDepth: 50, timeMs: 0 } });
    expect([0, 1, 2]).toContain(token);
  });

  it('keeps to its time limit', () => {
    const state = position({ red: [1, 20, 30, -1], yellow: [29, 5, 40, -1] }, 2);
    const started = performance.now();
    chooseMove(state, level, { limits: { maxDepth: 50, timeMs: 100 } });
    expect(performance.now() - started).toBeLessThan(400);
  });
});

it.each(['medium', 'hard', 'expert'] as const)('%s bot captures on the board for six', (level) => {
  const game = createGame(BOARDS[6].colors, SIX_PLAYER_RULES, 6);
  // Purple 1 is ring 66, two ahead of red's first token.
  const tokens = { ...game.tokens, red: [64, 20], purple: [1, -1] };
  expect(bot(level)(applyRoll({ ...game, tokens }, 2).state)).toBe(0);
});

it.each(LEVELS)('%s bot refuses a state with nothing to choose', (level) => {
  expect(() => chooseMove(createGame(['red', 'yellow']), level)).toThrow();
});

describe('chances of winning', () => {
  const total = (chances: object) => Object.values(chances).reduce((a, b) => a + b, 0);

  it('add up to one, and favour whoever is ahead', () => {
    const chances = winChances(position({ red: [HOME, HOME, HOME, 50], yellow: [-1, -1, -1, 3] }, 1))!;
    expect(Object.keys(chances)).toEqual(['red', 'yellow']);
    expect(total(chances)).toBeCloseTo(1);
    expect(chances.red).toBeGreaterThan(0.9);
  });

  it('leave out someone who has finished, and stop when the game does', () => {
    const game = createGame(['red', 'green', 'yellow']);
    const chances = winChances({ ...game, ranking: ['red'], current: 'green' })!;
    expect(Object.keys(chances)).toEqual(['green', 'yellow']);
    expect(total(chances)).toBeCloseTo(1);
    expect(winChances({ ...game, phase: 'over' })).toBeNull();
  });

  it('are the same for partners', () => {
    const chances = winChances(createGame(['red', 'green', 'yellow', 'blue'], { teams: true }))!;
    expect(chances.red).toBe(chances.yellow);
    expect(chances.red! + chances.green!).toBeCloseTo(1);
  });
});

describe.each(['medium', 'hard', 'expert'] as const)('%s bot in a quick game', (level) => {
  const choose = bot(level);
  const quick = (tokens: Partial<Record<Color, number[]>>, die: number) => {
    const game = createGame(['red', 'yellow'], MODES.quick);
    const captures = { ...game.captures, red: 1 };
    return applyRoll({ ...game, captures, tokens: { ...game.tokens, ...tokens } }, die).state;
  };

  it('wins with one token rather than capturing with another', () => {
    // Yellow 29 is ring 3, two ahead of red's second token.
    expect(choose(quick({ red: [54, 1, -1, -1], yellow: [29, 0, -1, -1] }, 2))).toBe(0);
  });
});

it('gives chances in a master game, but not in a quick one, which no expert has learned', () => {
  expect(winChances(createGame(['red', 'yellow'], MODES.master))).not.toBeNull();
  expect(winChances(createGame(['red', 'yellow'], MODES.quick))).toBeNull();
});

describe('medium bot tactics', () => {
  const medium = bot('medium');

  it('forms a pair instead of moving a lone token further', () => {
    // Token 0 joins token 1 on ring 3; token 1 alone would reach ring 5.
    expect(medium(position({ red: [1, 3, -1, -1] }, 2))).toBe(0);
  });

  it('keeps a token on a safe square when another move is as good', () => {
    // Token 0 stands on the star at ring 8; token 1 moves just as far.
    expect(medium(position({ red: [8, 20, -1, -1] }, 2))).toBe(1);
  });

  it('joins its partner to make a pair in a team game', () => {
    const game = createGame(['red', 'green', 'yellow', 'blue'], { teams: true });
    // Yellow 29 is ring 3, where red's first token can land with a two.
    const tokens = { ...game.tokens, red: [1, 20, -1, -1], yellow: [29, -1, -1, -1] };
    expect(medium(applyRoll({ ...game, tokens }, 2).state)).toBe(0);
  });

  it('falls back to the medium move when search has no time at all', () => {
    // The capture is token 1, not the first legal move.
    const state = position({ red: [20, 1, -1, -1], yellow: [29, -1, -1, -1] }, 2);
    for (const level of ['hard', 'expert'] as const) {
      expect(chooseMove(state, level, { limits: { maxDepth: 5, timeMs: 0 } })).toBe(1);
    }
  });
});
