import { describe, expect, it } from 'vitest';
import {
  BOARDS,
  COLORS,
  MODES,
  SIX_PLAYER_RULES,
  YARD,
  applyMove,
  applyRoll,
  boardOf,
  canGoHome,
  createGame,
  legalMoves,
  partnerOf,
  ringIndex,
  sideOf,
} from '../src/index.ts';
import type { BoardSize, Color, GameState, Rules } from '../src/index.ts';
import { seededRandom } from './helpers.ts';

const GAMES_PER_SETUP = 500;
const MAX_STEPS = 50_000;

/** Returns a description of the first broken invariant, or null. */
function problem(state: GameState): string | null {
  const owner = new Map<number, Color>();
  const board = boardOf(state);
  for (const color of state.players) {
    if (state.tokens[color].length !== state.rules.tokensToFinish) return `${color} has the wrong number of tokens`;
    for (const progress of state.tokens[color]) {
      if (!Number.isInteger(progress) || progress < YARD || progress > board.home) {
        return `${color} has a token at ${progress}`;
      }
      const square = ringIndex(board, color, progress);
      // With blocks, a lone token can wait on a pair's square.
      if (state.rules.blocks || square === null || board.safe.has(square)) continue;
      if (!sideOf(state, color).includes(owner.get(square) ?? color)) {
        return `opponents share square ${square}`;
      }
      owner.set(square, color);
    }
  }
  for (const color of state.players) {
    if (!canGoHome(state, color) && state.tokens[color].some((p) => p > board.lastRing)) {
      return `${color} is past a home column that is shut`;
    }
  }
  if ((state.phase === 'move') !== (state.die !== null)) return 'die does not match phase';
  if (state.phase === 'move' && legalMoves(state).length === 0) return 'stuck without a move';
  if (!state.rules.teams && state.phase !== 'over' && state.ranking.includes(state.current)) {
    return 'a finished player has the turn';
  }
  return null;
}

function simulate(
  players: readonly Color[],
  rules: Partial<Rules>,
  seed: number,
  board: BoardSize = 4,
): GameState {
  const random = seededRandom(seed);
  let state = createGame(players, rules, board);
  for (let step = 0; step < MAX_STEPS; step++) {
    if (state.phase === 'over') return state;
    if (state.phase === 'roll') {
      state = applyRoll(state, random(6) + 1).state;
    } else {
      const moves = legalMoves(state);
      state = applyMove(state, moves[random(moves.length)]!.token).state;
    }
    const broken = problem(state);
    if (broken) throw new Error(`Seed ${seed}, step ${step}: ${broken}`);
  }
  throw new Error(`Seed ${seed}: game did not finish`);
}

const { home: HOME } = BOARDS[4];

describe('random full games', () => {
  const setups: Color[][] = [['red', 'yellow'], ['red', 'green', 'blue'], [...COLORS]];
  for (const players of setups) {
    for (const blocks of [false, true]) {
      it(`${players.length} players, blocks ${blocks ? 'on' : 'off'}`, { timeout: 60_000 }, () => {
        for (let seed = 1; seed <= GAMES_PER_SETUP; seed++) {
          const end = simulate(players, { blocks }, seed);
          expect([...end.ranking].sort()).toEqual([...players].sort());
          for (const color of end.ranking.slice(0, -1)) {
            expect(end.tokens[color]).toEqual([HOME, HOME, HOME, HOME]);
          }
        }
      });
    }
  }

  it.each([2, 3, 5, 6])('on the board for six, %i players', { timeout: 60_000 }, (count) => {
    const players = BOARDS[6].colors.slice(0, count);
    for (let seed = 1; seed <= 100; seed++) {
      const blocks = seed % 2 === 0;
      const quick = simulate(players, { ...SIX_PLAYER_RULES, blocks }, seed, 6);
      expect(quick.ranking).toHaveLength(1);
      expect(quick.tokens[quick.ranking[0]!]).toEqual([BOARDS[6].home, BOARDS[6].home]);
      const places = simulate(players, { tokensToFinish: 2, blocks }, seed, 6);
      expect([...places.ranking].sort()).toEqual([...players].sort());
    }
  });

  it('end with a winning pair in team games', { timeout: 60_000 }, () => {
    for (let seed = 1; seed <= GAMES_PER_SETUP; seed++) {
      const { ranking, tokens } = simulate(COLORS, { blocks: seed % 2 === 0, teams: true }, seed);
      expect([...ranking].sort()).toEqual([...COLORS].sort());
      expect(partnerOf(ranking[0]!)).toBe(ranking[1]);
      for (const color of ranking.slice(0, 2)) expect(tokens[color]).toEqual([HOME, HOME, HOME, HOME]);
    }
  });

  // Random players keep going round without capturing for longer than any real ones would.
  for (const mode of ['master', 'quick'] as const) {
    it.each([
      ['two players', ['red', 'yellow'], {}, 4],
      ['four players', COLORS, {}, 4],
      ['teams', COLORS, { teams: true }, 4],
      ['six players', BOARDS[6].colors, SIX_PLAYER_RULES, 6],
    ] as const)(`always finish in ${mode} mode, with %s`, { timeout: 60_000 }, (_, players, rules, board) => {
      for (let seed = 1; seed <= 200; seed++) {
        const end = simulate(players, { ...rules, ...MODES[mode], blocks: seed % 2 === 0 }, seed, board);
        const winner = end.ranking[0]!;
        const home = end.tokens[winner].filter((p) => p === boardOf(end).home).length;
        expect(home).toBe(mode === 'quick' ? 1 : end.rules.tokensToFinish);
        expect(canGoHome(end, winner)).toBe(true);
      }
    });
  }

  it('replays identically from the same seed, and survives JSON', () => {
    const end = simulate(COLORS, { blocks: true }, 42);
    expect(simulate(COLORS, { blocks: true }, 42)).toEqual(end);
    expect(JSON.parse(JSON.stringify(end))).toEqual(end);
  });
});
