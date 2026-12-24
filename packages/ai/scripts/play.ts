import { BOARDS, SIX_PLAYER_RULES, applyMove, applyRoll, createGame, rollFrom } from '@ludo/engine';
import type { BoardSize, Color, GameState, Rules } from '@ludo/engine';

export type Bot = (state: GameState) => number;

/** Repeatable random numbers (mulberry32), so a match can be replayed. */
export function seededRandom(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** Whether someone has won. A team game goes on until a pair has. */
export function isDecided({ rules, phase, ranking }: GameState): boolean {
  return rules.teams ? phase === 'over' : ranking.length > 0;
}

export function winners({ rules, ranking }: GameState): readonly Color[] {
  return ranking.slice(0, rules.teams ? 2 : 1);
}

/** Play until someone wins, and return their colour. */
export function playGame(
  bots: Partial<Record<Color, Bot>>,
  seed: number,
  rules: Partial<Rules> = {},
  board: BoardSize = 4,
): Color {
  const random = seededRandom(seed);
  let state = createGame(Object.keys(bots) as Color[], rules, board);
  while (!isDecided(state)) {
    state =
      state.phase === 'roll'
        ? applyRoll(state, rollFrom(state, random())).state
        : applyMove(state, bots[state.current]!(state)).state;
  }
  return state.ranking[0]!;
}

/**
 * Win rate of bot A over bot B. Each seed is played twice with seats swapped, so
 * neither gains from going first. With more players the bots take every other seat.
 * Six play the short game on their own board, unless the rules say otherwise.
 */
export function winRate(
  a: Bot,
  b: Bot,
  seeds: { from: number; count: number },
  players: 2 | 4 | 6 = 2,
  rules: Partial<Rules> = {},
): number {
  let wins = 0;
  for (let seed = seeds.from; seed < seeds.from + seeds.count; seed++) {
    for (const [first, second] of [[a, b], [b, a]] as const) {
      const board = players === 6 ? 6 : 4;
      const seats: readonly Color[] = players === 2 ? ['red', 'yellow'] : BOARDS[board].colors;
      const bots: Partial<Record<Color, Bot>> = Object.fromEntries(
        seats.map((color, i) => [color, i % 2 === 0 ? first : second]),
      );
      const all = players === 6 ? { ...SIX_PLAYER_RULES, ...rules } : rules;
      if (bots[playGame(bots, seed, all, board)] === a) wins++;
    }
  }
  return wins / (seeds.count * 2);
}
