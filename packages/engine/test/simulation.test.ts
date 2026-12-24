import { describe, expect, it } from 'vitest';
import {
  COLORS,
  HOME,
  SAFE_SQUARES,
  YARD,
  applyMove,
  applyRoll,
  createGame,
  legalMoves,
  partnerOf,
  ringIndex,
  sideOf,
} from '../src/index.ts';
import type { Color, GameState } from '../src/index.ts';
import { seededRandom } from './helpers.ts';

const GAMES_PER_SETUP = 500;
const MAX_STEPS = 50_000;

/** Returns a description of the first broken invariant, or null. */
function problem(state: GameState): string | null {
  const owner = new Map<number, Color>();
  for (const color of state.players) {
    if (state.tokens[color].length !== 4) return `${color} does not have 4 tokens`;
    for (const progress of state.tokens[color]) {
      if (!Number.isInteger(progress) || progress < YARD || progress > HOME) {
        return `${color} has a token at ${progress}`;
      }
      const square = ringIndex(color, progress);
      if (square === null || SAFE_SQUARES.has(square)) continue;
      if (!sideOf(state, color).includes(owner.get(square) ?? color)) {
        return `opponents share square ${square}`;
      }
      owner.set(square, color);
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
  blocks: boolean,
  seed: number,
  teams = false,
): GameState {
  const random = seededRandom(seed);
  let state = createGame(players, { blocks, teams });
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

describe('random full games', () => {
  const setups: Color[][] = [['red', 'yellow'], ['red', 'green', 'blue'], [...COLORS]];
  for (const players of setups) {
    for (const blocks of [false, true]) {
      it(`${players.length} players, blocks ${blocks ? 'on' : 'off'}`, { timeout: 60_000 }, () => {
        for (let seed = 1; seed <= GAMES_PER_SETUP; seed++) {
          const end = simulate(players, blocks, seed);
          expect([...end.ranking].sort()).toEqual([...players].sort());
          for (const color of end.ranking.slice(0, -1)) {
            expect(end.tokens[color]).toEqual([HOME, HOME, HOME, HOME]);
          }
        }
      });
    }
  }

  it('end with a winning pair in team games', { timeout: 60_000 }, () => {
    for (let seed = 1; seed <= GAMES_PER_SETUP; seed++) {
      const { ranking, tokens } = simulate(COLORS, seed % 2 === 0, seed, true);
      expect([...ranking].sort()).toEqual([...COLORS].sort());
      expect(partnerOf(ranking[0]!)).toBe(ranking[1]);
      for (const color of ranking.slice(0, 2)) expect(tokens[color]).toEqual([HOME, HOME, HOME, HOME]);
    }
  });

  it('replays identically from the same seed, and survives JSON', () => {
    const end = simulate(COLORS, true, 42);
    expect(simulate(COLORS, true, 42)).toEqual(end);
    expect(JSON.parse(JSON.stringify(end))).toEqual(end);
  });
});
