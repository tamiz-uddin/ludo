import { applyRoll, createGame } from '@ludo/engine';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BotReady, BotReply, BotRequest } from '../lib/bot.worker.ts';

/** Stands in for the browser's Worker. Tests decide when it loads, answers and fails. */
class FakeWorker {
  static all: FakeWorker[] = [];
  onmessage: ((event: { data: BotReply | BotReady }) => void) | null = null;
  onmessageerror: (() => void) | null = null;
  onerror: ((event: { message: string }) => void) | null = null;
  sent: BotRequest[] = [];
  stopped = false;
  constructor() {
    FakeWorker.all.push(this);
  }
  postMessage(request: BotRequest) {
    this.sent.push(request);
  }
  terminate() {
    this.stopped = true;
  }
  load() {
    this.onmessage?.({ data: { ready: true } });
  }
  answer(token: number) {
    this.onmessage?.({ data: { id: this.sent.at(-1)!.id, token } });
  }
}

/** Red can move token 0 or 1. The quick bot never answers 3, so that has to come from the worker. */
const game = createGame(['red', 'yellow']);
const state = applyRoll({ ...game, tokens: { ...game.tokens, red: [1, 20, -1, -1] } }, 3).state;

let bots: typeof import('../lib/bots.ts');

beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubGlobal('Worker', FakeWorker);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  FakeWorker.all = [];
  vi.resetModules();
  bots = await import('../lib/bots.ts');
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the bot worker', () => {
  it('answers once it has loaded', async () => {
    const move = bots.think(state, 'expert');
    const [worker] = FakeWorker.all;
    expect(worker!.sent).toEqual([]);
    worker!.load();
    worker!.answer(3);
    expect(await move).toBe(3);
  });

  it('is left to load on a slow connection, while the quick bot plays', async () => {
    for (let turn = 0; turn < 5; turn++) {
      const move = bots.think(state, 'expert');
      await vi.advanceTimersByTimeAsync(2000);
      expect([0, 1]).toContain(await move);
    }
    expect(FakeWorker.all).toHaveLength(1);
    const [worker] = FakeWorker.all;
    expect(worker!.stopped).toBe(false);

    // None of the turns that have passed are sent to it.
    worker!.load();
    expect(worker!.sent).toEqual([]);
    const move = bots.think(state, 'expert');
    worker!.answer(3);
    expect(await move).toBe(3);
    expect(console.warn).not.toHaveBeenCalled();
  });

  it('is replaced when it is stuck, and what the old one says is ignored', async () => {
    const stuck = bots.think(state, 'expert');
    const [old] = FakeWorker.all;
    const { onerror } = old!;
    old!.load();
    await vi.advanceTimersByTimeAsync(2000);
    expect([0, 1]).toContain(await stuck);
    expect(old!.stopped).toBe(true);
    expect(onerror).not.toBeNull();
    expect(old!.onerror).toBeNull();

    const move = bots.think(state, 'expert');
    const fresh = FakeWorker.all[1]!;
    fresh.load();
    fresh.answer(3);
    expect(await move).toBe(3);
    expect(console.warn).not.toHaveBeenCalled();
  });

  it('is tried again once if it fails or never loads, and then left', async () => {
    const first = bots.think(state, 'expert');
    FakeWorker.all[0]!.onerror?.({ message: 'broken' });
    expect([0, 1]).toContain(await first);
    const second = bots.think(state, 'expert');
    await vi.advanceTimersByTimeAsync(30_000);
    expect([0, 1]).toContain(await second);
    expect(FakeWorker.all.map((w) => w.stopped)).toEqual([true, true]);
    expect([0, 1]).toContain(await bots.think(state, 'expert'));
    expect(FakeWorker.all).toHaveLength(2);
    expect(console.warn).toHaveBeenCalledTimes(2);
  });

  it('can start loading before the first move', () => {
    bots.prepare();
    bots.prepare();
    expect(FakeWorker.all).toHaveLength(1);
  });
});
