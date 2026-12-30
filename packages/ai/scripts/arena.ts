/**
 * Measure one bot level against another.
 *   pnpm --filter @ludo/ai arena hard medium [pairs] [players] [firstSeed] [depth] [mode]
 * With "teams" for players, each bot plays both partners of one pair. Six players have their own
 * board and the short game, and "6long" is the full one.
 * The mode is classic, master or quick.
 * The hard bot uses a fixed depth here, so results do not depend on machine speed.
 */
import { MODES } from '@ludo/engine';
import type { Mode } from '@ludo/engine';
import { LEVELS, chooseMove } from '../src/index.ts';
import type { Level } from '../src/index.ts';
import { seededRandom, winRate } from './play.ts';

const args = process.argv.slice(2);
const [a = 'hard', b = 'medium', pairs = '200', players = '2', from = '1', depth = '2', mode = 'classic'] = args;
const usage = 'Usage: arena <level> <level> [pairs] [2|4|6|6long|teams] [firstSeed] [depth] [classic|master|quick]';
if (
  args.length > 7 ||
  !Object.hasOwn(MODES, mode) ||
  ![a, b].every((level) => LEVELS.includes(level as Level)) ||
  !['2', '4', '6', '6long', 'teams'].includes(players)
) {
  throw new Error(usage);
}
const whole = (name: string, value: string, least: number) => {
  const number = Number(value);
  if (!Number.isInteger(number) || number < least) {
    throw new Error(`${name} must be a whole number of at least ${least}, got "${value}". ${usage}`);
  }
  return number;
};
const pairCount = whole('pairs', pairs, 1);
const firstSeed = whole('firstSeed', from, Number.MIN_SAFE_INTEGER);
const searchDepth = whole('depth', depth, 0);

const random = seededRandom(firstSeed);
const limits = { maxDepth: searchDepth, timeMs: Infinity };
const bot = (level: string) => (state: Parameters<typeof chooseMove>[0]) =>
  chooseMove(state, level as Level, { random, limits });

const started = performance.now();
const count = pairCount;
const rate = winRate(bot(a), bot(b), { from: firstSeed, count }, players === '2' ? 2 : players.startsWith('6') ? 6 : 4, {
  teams: players === 'teams',
  ...MODES[mode as Mode],
  ...(players === '6long' ? { tokensToFinish: 4 as const } : {}),
});
const margin = 1.96 * Math.sqrt((rate * (1 - rate)) / (count * 2));
const seconds = (performance.now() - started) / 1000;
console.log(
  `${a} beat ${b} in ${(rate * 100).toFixed(1)}% of ${count * 2} games ` +
    `(±${(margin * 100).toFixed(1)}), ${players === 'teams' ? 'teams' : `${players} players`}, ${mode}, ${seconds.toFixed(1)} s`,
);
