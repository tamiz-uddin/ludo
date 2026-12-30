import { chooseQuickMove } from '@ludo/ai';
import type { Chances, Level } from '@ludo/ai';
import { legalMoves } from '@ludo/engine';
import type { GameState } from '@ludo/engine';
import type { BotReady, BotReply, BotRequest } from './bot.worker.ts';

/** A bot move is never worth freezing a turn for longer than this. */
const THINK_TIMEOUT_MS = 2000;
const ESTIMATE_TIMEOUT_MS = 10_000;
/** The scripts can take far longer than a move on a slow connection. Past this, they never will. */
const LOAD_TIMEOUT_MS = 30_000;

let worker: Worker | null = null;
/** Whether the worker has loaded. Until then jobs wait here, and settle for the fallback in time. */
let ready = false;
let loadTimer: ReturnType<typeof setTimeout> | undefined;
let broken = false;
/** One retry after a worker failure; a second failure means the fallback plays for good. */
let failures = 0;
let nextId = 1;

interface Job {
  request: BotRequest;
  /** Moves matter now; chances are only a display. Lower goes first. */
  priority: number;
  resolve: (reply: BotReply) => void;
  giveUp: () => void;
  timer: ReturnType<typeof setTimeout>;
}

const queue: Job[] = [];
let active: Job | null = null;

function fallbackMove(state: GameState): number {
  try {
    return chooseQuickMove(state);
  } catch {
    return legalMoves(state)[0]?.token ?? 0;
  }
}

function settle(job: Job, reply: BotReply | null) {
  clearTimeout(job.timer);
  const at = queue.indexOf(job);
  if (at >= 0) queue.splice(at, 1);
  if (active === job) active = null;
  if (reply && !reply.error) job.resolve(reply);
  else job.giveUp();
  dispatch();
}

/** Stop the worker for good. Ones stopped while loading still report an error, which means nothing. */
function stopWorker() {
  clearTimeout(loadTimer);
  if (worker) {
    worker.onmessage = null;
    worker.onmessageerror = null;
    worker.onerror = null;
    worker.terminate();
  }
  worker = null;
  ready = false;
}

function failWorker(reason: string) {
  failures++;
  if (failures > 1) broken = true;
  console.warn(
    broken
      ? 'The bot worker failed again, so bots will play at medium level.'
      : 'The bot worker failed; it will be retried once.',
    reason,
  );
  stopWorker();
  const stranded = [...(active ? [active] : []), ...queue];
  active = null;
  queue.length = 0;
  for (const job of stranded) {
    clearTimeout(job.timer);
    job.giveUp();
  }
}

function getWorker(): Worker | null {
  if (worker) return worker;
  try {
    worker = new Worker(new URL('./bot.worker.ts', import.meta.url), { type: 'module' });
  } catch (error) {
    failWorker(error instanceof Error ? error.message : String(error));
    return null;
  }
  loadTimer = setTimeout(() => failWorker('It took too long to load.'), LOAD_TIMEOUT_MS);
  worker.onmessage = ({ data }: MessageEvent<BotReply | BotReady>) => {
    if ('ready' in data) {
      clearTimeout(loadTimer);
      ready = true;
      dispatch();
    } else if (active && data.id === active.request.id) settle(active, data);
    // A late reply to a job that already timed out is ignored.
  };
  worker.onmessageerror = () => failWorker('A bot reply could not be read.');
  // Without this, a worker that fails to load would leave the game waiting forever.
  // The simple bot is quick enough to run here without holding up the animation.
  worker.onerror = (event) => failWorker(event.message);
  return worker;
}

/** Send the most urgent waiting job, if the worker has loaded and is free. */
function dispatch() {
  if (active || queue.length === 0 || broken) return;
  const target = getWorker();
  // Still loading, or it could not be created and failWorker has settled every job.
  if (!target || !ready) return;
  queue.sort((a, b) => a.priority - b.priority || a.request.id - b.request.id);
  const job = queue.shift()!;
  active = job;
  try {
    target.postMessage(job.request);
  } catch (error) {
    active = null;
    failWorker(error instanceof Error ? error.message : String(error));
    clearTimeout(job.timer);
    job.giveUp();
  }
}

/** Ask the background thread, so the board keeps moving. Settles for `fallback` if it cannot run. */
function ask<T>(
  request: Omit<BotRequest, 'id'>,
  priority: number,
  timeoutMs: number,
  read: (reply: BotReply) => T | undefined,
  fallback: () => T,
): Promise<T> {
  if (broken) return Promise.resolve(fallback());
  return new Promise((resolve) => {
    const job: Job = {
      request: { ...request, id: nextId++ },
      priority,
      resolve: (reply) => resolve(read(reply) ?? fallback()),
      giveUp: () => resolve(fallback()),
      timer: setTimeout(() => {
        // A worker stuck on this job would block every later one, so replace it before
        // settling, or the next job would be sent to the stuck worker and stranded. One that is
        // still loading has no job yet, and is left to finish: starting again would never end.
        if (active === job) stopWorker();
        settle(job, null);
      }, timeoutMs),
    };
    queue.push(job);
    dispatch();
  });
}

/** Start loading the bot before its first move, so that it is there in time. */
export function prepare() {
  if (!broken) getWorker();
}

/** Choose a bot's move, within two seconds or with the quick bot here. */
export const think = (state: GameState, level: Level): Promise<number> =>
  ask({ state, level }, 0, THINK_TIMEOUT_MS, (reply) => reply.token, () => fallbackMove(state));

/** Estimate everyone's chances, or null if nothing here can. Moves are answered first. */
export const estimate = (state: GameState): Promise<Chances | null> =>
  ask({ state }, 1, ESTIMATE_TIMEOUT_MS, (reply) => reply.chances ?? null, () => null);
