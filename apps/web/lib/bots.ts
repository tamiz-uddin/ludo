import { chooseQuickMove } from '@ludo/ai';
import type { Chances, Level } from '@ludo/ai';
import type { GameState } from '@ludo/engine';
import type { BotReply, BotRequest } from './bot.worker.ts';

let worker: Worker | null = null;
let broken = false;
let nextId = 1;
const waiting = new Map<number, { resolve: (reply: BotReply) => void; giveUp: () => void }>();

function getWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL('./bot.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }: MessageEvent<BotReply>) => {
    waiting.get(data.id)?.resolve(data);
    waiting.delete(data.id);
  };
  // Without this, a worker that fails to load would leave the game waiting forever.
  // The simple bot is quick enough to run here without holding up the animation.
  worker.onerror = (event) => {
    console.warn('The bot worker failed, so bots will play at medium level.', event.message);
    broken = true;
    worker?.terminate();
    worker = null;
    for (const { giveUp } of waiting.values()) giveUp();
    waiting.clear();
  };
  return worker;
}

/** Ask the background thread, so the board keeps moving. Settles for `fallback` if it cannot run. */
function ask<T>(
  request: Omit<BotRequest, 'id'>,
  read: (reply: BotReply) => T,
  fallback: () => T,
): Promise<T> {
  if (broken) return Promise.resolve(fallback());
  const id = nextId++;
  return new Promise((resolve) => {
    waiting.set(id, {
      resolve: (reply) => resolve(read(reply)),
      giveUp: () => resolve(fallback()),
    });
    getWorker().postMessage({ ...request, id } satisfies BotRequest);
  });
}

/** Choose a bot's move. */
export const think = (state: GameState, level: Level): Promise<number> =>
  ask({ state, level }, (reply) => reply.token!, () => chooseQuickMove(state));

/** Estimate everyone's chances, or null if nothing here can. */
export const estimate = (state: GameState): Promise<Chances | null> =>
  ask({ state }, (reply) => reply.chances ?? null, () => null);
