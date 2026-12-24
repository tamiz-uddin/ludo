import type { GameState } from '@ludo/engine';
import { describe, expect, it } from 'vitest';
import { chooseMove } from '../src/index.ts';
import type { Level } from '../src/index.ts';
import { seededRandom, winRate } from '../scripts/play.ts';

const limits = { maxDepth: 1, timeMs: Infinity };

const bot = (level: Level, seed = 1) => {
  const random = seededRandom(seed);
  return (state: GameState) => chooseMove(state, level, { random, limits });
};

// Seeds are fixed, so these always play the same games. The arena script runs larger samples.
describe('strength', () => {
  it('medium beats easy', () => {
    expect(winRate(bot('medium'), bot('easy'), { from: 1, count: 100 })).toBeGreaterThan(0.8);
  });

  // Hard wins about 59% here, so this needs hundreds of games to tell from luck.
  it('hard beats medium', { timeout: 90_000 }, () => {
    expect(winRate(bot('hard'), bot('medium'), { from: 1, count: 400 })).toBeGreaterThan(0.53);
  });

  // Neither looks ahead here, to keep it quick. That compares how well they judge a position.
  it('expert beats hard', { timeout: 60_000 }, () => {
    const now = { maxDepth: 0, timeMs: Infinity };
    const rate = winRate(
      (state) => chooseMove(state, 'expert', { limits: now }),
      (state) => chooseMove(state, 'hard', { limits: now }),
      { from: 1, count: 1000 },
    );
    expect(rate).toBeGreaterThan(0.6);
  });

  it('expert beats hard as a team', { timeout: 60_000 }, () => {
    const now = { maxDepth: 0, timeMs: Infinity };
    const rate = winRate(
      (state) => chooseMove(state, 'expert', { limits: now }),
      (state) => chooseMove(state, 'hard', { limits: now }),
      { from: 1, count: 300 },
      4,
      { teams: true },
    );
    expect(rate).toBeGreaterThan(0.53);
  });

  it('hard beats easy with blocks on', { timeout: 30_000 }, () => {
    const rate = winRate(bot('hard'), bot('easy'), { from: 1, count: 50 }, 2, { blocks: true });
    expect(rate).toBeGreaterThan(0.8);
  });
});
