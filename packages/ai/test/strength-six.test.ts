import { describe, expect, it } from 'vitest';
import { winRate } from '../scripts/play.ts';
import { bot, judge } from './bots.ts';

// Three seats each, so equal bots would win half. A short game has a lot of luck in it, which leaves
// even the best bots little above that.
describe('strength with six players', () => {
  it('medium beats easy', { timeout: 120_000 }, () => {
    expect(winRate(judge('medium'), bot('easy'), { from: 1, count: 200 }, 6)).toBeGreaterThan(0.7);
  });

  // This looks one roll ahead, where hard and expert are the same.
  it('hard and expert beat medium', { timeout: 270_000 }, () => {
    expect(winRate(bot('expert'), bot('medium'), { from: 1, count: 150 }, 6)).toBeGreaterThan(0.52);
  });
});
