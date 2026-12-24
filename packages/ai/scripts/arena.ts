/**
 * Measure one bot level against another.
 *   pnpm --filter @ludo/ai arena hard medium [pairs] [players] [firstSeed] [depth]
 * With "teams" for players, each bot plays both partners of one pair. Six players have their own
 * board and the short game, and "6long" is the full one.
 * The hard bot uses a fixed depth here, so results do not depend on machine speed.
 */
import { LEVELS, chooseMove } from '../src/index.ts';
import type { Level } from '../src/index.ts';
import { seededRandom, winRate } from './play.ts';

const [a = 'hard', b = 'medium', pairs = '200', players = '2', from = '1', depth = '2'] =
  process.argv.slice(2);
if (![a, b].every((level) => LEVELS.includes(level as Level)) || !['2', '4', '6', '6long', 'teams'].includes(players)) {
  throw new Error('Usage: arena <level> <level> [pairs] [2|4|6|6long|teams] [firstSeed] [depth]');
}

const random = seededRandom(Number(from));
const limits = { maxDepth: Number(depth), timeMs: Infinity };
const bot = (level: string) => (state: Parameters<typeof chooseMove>[0]) =>
  chooseMove(state, level as Level, { random, limits });

const started = performance.now();
const count = Number(pairs);
const rate = winRate(bot(a), bot(b), { from: Number(from), count }, players === '2' ? 2 : players.startsWith('6') ? 6 : 4, {
  teams: players === 'teams',
  ...(players === '6long' ? { tokensToFinish: 4 as const } : {}),
});
const margin = 1.96 * Math.sqrt((rate * (1 - rate)) / (count * 2));
const seconds = (performance.now() - started) / 1000;
console.log(
  `${a} beat ${b} in ${(rate * 100).toFixed(1)}% of ${count * 2} games ` +
    `(±${(margin * 100).toFixed(1)}), ${players === 'teams' ? 'teams' : `${players} players`}, ${seconds.toFixed(1)} s`,
);
