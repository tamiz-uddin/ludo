import { describe, expect, it } from 'vitest';
import { MODES } from '@ludo/engine';
import { winRate } from '../scripts/play.ts';
import { bot } from './bots.ts';

// Seeds are fixed, so these always play the same games. The arena script runs larger samples. Each
// file runs on its own thread, so the slow ones are kept apart.
describe('strength', () => {
  // Easy should lose to medium, but not every time, or the step between them is too big.
  it.each([
    ['two players', 2, {}],
    ['four players', 4, {}],
    ['teams', 4, { teams: true }],
  ] as const)('medium beats easy, but not always, with %s', { timeout: 120_000 }, (_, players, rules) => {
    const rate = winRate(bot('medium'), bot('easy'), { from: 1, count: 200 }, players, rules);
    expect(rate).toBeGreaterThan(0.65);
    expect(rate).toBeLessThan(0.92);
  });

  // Hard wins about 59% here, so this needs hundreds of games to tell from luck.
  it('hard beats medium', { timeout: 270_000 }, () => {
    expect(winRate(bot('hard'), bot('medium'), { from: 1, count: 400 })).toBeGreaterThan(0.53);
  });

  // Without counting mostly the token in front, hard is no better than medium here.
  it('hard beats medium in quick games', { timeout: 120_000 }, () => {
    const seeds = { from: 1, count: 300 };
    expect(winRate(bot('hard'), bot('medium'), seeds, 2, MODES.quick)).toBeGreaterThan(0.53);
  });

  it('hard beats easy with blocks on', { timeout: 120_000 }, () => {
    const rate = winRate(bot('hard'), bot('easy'), { from: 1, count: 50 }, 2, { blocks: true });
    expect(rate).toBeGreaterThan(0.65);
  });
});
