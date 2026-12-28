import { BOARDS, SIX_PLAYER_RULES, applyRoll, createGame } from '@ludo/engine';
import type { Color, GameState } from '@ludo/engine';
import { describe, expect, it } from 'vitest';
import {
  chooseMove,
  effectiveLimits,
  newSearchStats,
  onlineBotLimits,
} from '../src/index.ts';

function position(
  tokens: Partial<Record<Color, number[]>>,
  die: number,
  board: 4 | 6 = 4,
): GameState {
  const game =
    board === 6
      ? createGame(BOARDS[6].colors, SIX_PLAYER_RULES, 6)
      : createGame(['red', 'yellow']);
  return applyRoll({ ...game, tokens: { ...game.tokens, ...tokens } }, die).state;
}

const busy = () =>
  position({ red: [1, 12, 24, 38], yellow: [5, 18, 29, 44] }, 3);

describe('search budget', () => {
  it('reports the depth it finished and reuses cached positions', () => {
    const stats = newSearchStats();
    const token = chooseMove(busy(), 'expert', {
      limits: { maxDepth: 2, timeMs: Infinity },
      stats,
    });
    expect([0, 1, 2, 3]).toContain(token);
    expect(stats.completedDepth).toBe(2);
    expect(stats.nodes).toBeGreaterThan(0);
    expect(stats.leaves).toBeGreaterThan(0);
    expect(stats.cacheHits).toBeGreaterThan(0);
  });

  it('is deterministic at a fixed depth', () => {
    const limits = { maxDepth: 2, timeMs: Infinity };
    const first = chooseMove(busy(), 'hard', { limits });
    for (let i = 0; i < 3; i++) {
      expect(chooseMove(busy(), 'hard', { limits })).toBe(first);
    }
  });

  it('returns inside a tight limit instead of overshooting it', () => {
    for (const level of ['hard', 'expert'] as const) {
      const started = performance.now();
      chooseMove(busy(), level, { limits: { maxDepth: 5, timeMs: 25 } });
      // The deadline reserve and reply-loop checks keep this close to 25 ms;
      // the old search regularly ran to 30-50 ms at p95 under server limits.
      expect(performance.now() - started).toBeLessThan(60);
    }
  });

  it('stops early when the next depth cannot fit, keeping the finished move', () => {
    const stats = newSearchStats();
    const started = performance.now();
    const token = chooseMove(busy(), 'expert', {
      limits: { maxDepth: 5, timeMs: 300 },
      stats,
    });
    const elapsed = performance.now() - started;
    expect([0, 1, 2, 3]).toContain(token);
    expect(stats.completedDepth).toBeGreaterThanOrEqual(1);
    // Either it finished every depth, predicted the next would not fit, or
    // used the budget trying. It must never run far past the cap.
    expect(elapsed).toBeLessThan(360);
    if (stats.stoppedEarly) expect(elapsed).toBeLessThan(300);
  });
});

describe('board-6 ladder', () => {
  it('expert looks two rolls ahead there, hard one: deeper measured weaker', () => {
    expect(effectiveLimits('expert', 6, { maxDepth: 5, timeMs: 300 }).maxDepth).toBe(2);
    expect(effectiveLimits('hard', 6, { maxDepth: 5, timeMs: 300 }).maxDepth).toBe(1);
    expect(effectiveLimits('expert', 4, { maxDepth: 5, timeMs: 300 }).maxDepth).toBe(5);
    expect(effectiveLimits('hard', 4, { maxDepth: 5, timeMs: 300 }).maxDepth).toBe(5);
    // A caller asking for less still gets less.
    expect(effectiveLimits('expert', 6, { maxDepth: 1, timeMs: Infinity }).maxDepth).toBe(1);
  });

  it('online hard and expert differ on the board for six', () => {
    expect(onlineBotLimits('hard', 6)).toEqual({ maxDepth: 1, timeMs: 25 });
    expect(onlineBotLimits('expert', 6)).toEqual({ maxDepth: 2, timeMs: 25 });
    expect(onlineBotLimits('expert', 4)).toEqual({ maxDepth: 2, timeMs: 25 });
    expect(onlineBotLimits('medium', 6)).toEqual({ maxDepth: 2, timeMs: 25 });
  });

  it('expert completes depth 2 and hard depth 1 on the board for six', () => {
    const state = position({ red: [10, 30], green: [5, 40], pink: [20, -1] }, 4, 6);
    const expertStats = newSearchStats();
    chooseMove(state, 'expert', { limits: { maxDepth: 5, timeMs: Infinity }, stats: expertStats });
    expect(expertStats.completedDepth).toBe(2);
    const hardStats = newSearchStats();
    chooseMove(state, 'hard', { limits: { maxDepth: 5, timeMs: Infinity }, stats: hardStats });
    expect(hardStats.completedDepth).toBe(1);
  });
});
