import { chooseQuickMove } from '@ludo/ai';
import type { Level } from '@ludo/ai';
import type { GameState } from '@ludo/engine';
import type { BotReply, BotRequest } from './bot.worker.ts';

let worker: Worker | null = null;
let broken = false;
let nextId = 1;
const waiting = new Map<number, { request: BotRequest; resolve: (token: number) => void }>();

function getWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL('./bot.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }: MessageEvent<BotReply>) => {
    waiting.get(data.id)?.resolve(data.token);
    waiting.delete(data.id);
  };
  // Without this, a worker that fails to load would leave the game waiting forever.
  // The simple bot is quick enough to run here without holding up the animation.
  worker.onerror = (event) => {
    console.warn('The bot worker failed, so bots will play at medium level.', event.message);
    broken = true;
    worker?.terminate();
    worker = null;
    for (const { request, resolve } of waiting.values()) {
      resolve(chooseQuickMove(request.state));
    }
    waiting.clear();
  };
  return worker;
}

/** Choose a bot's move in a background thread, so the board keeps moving. */
export function think(state: GameState, level: Level): Promise<number> {
  if (broken) return Promise.resolve(chooseQuickMove(state));
  const request: BotRequest = { id: nextId++, state, level };
  return new Promise((resolve) => {
    waiting.set(request.id, { request, resolve });
    getWorker().postMessage(request);
  });
}
