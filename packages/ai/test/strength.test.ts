import { describe, expect, it } from 'vitest';
import { winRate } from '../scripts/play.ts';
import { bot } from './bots.ts';

// Seeds are fixed, so these always play the same games. The arena script runs larger samples. Each
// file runs on its own thread, so the slow ones are kept apart.
describe('strength', () => {
  it('medium beats easy', () => {
    expect(winRate(bot('medium'), bot('easy'), { from: 1, count: 100 })).toBeGreaterThan(0.8);
  });

  // Hard wins about 59% here, so this needs hundreds of games to tell from luck.
  it('hard beats medium', { timeout: 90_000 }, () => {
    expect(winRate(bot('hard'), bot('medium'), { from: 1, count: 400 })).toBeGreaterThan(0.53);
  });

  it('hard beats easy with blocks on', { timeout: 30_000 }, () => {
    const rate = winRate(bot('hard'), bot('easy'), { from: 1, count: 50 }, 2, { blocks: true });
    expect(rate).toBeGreaterThan(0.8);
  });
});
