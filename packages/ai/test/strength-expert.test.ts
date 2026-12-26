import { describe, expect, it } from 'vitest';
import { winRate } from '../scripts/play.ts';
import { judge } from './bots.ts';

// Seeds are fixed, so these always play the same games. The arena script runs larger samples. Each
// file runs on its own thread, so the slow ones are kept apart.
describe('strength', () => {
  it('expert beats hard', { timeout: 180_000 }, () => {
    const rate = winRate(
      judge('expert'),
      judge('hard'),
      { from: 1, count: 1000 },
    );
    expect(rate).toBeGreaterThan(0.6);
  });
});
