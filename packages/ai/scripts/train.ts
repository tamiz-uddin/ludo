/**
 * Teach the expert bot by letting it play itself.
 *   pnpm --filter @ludo/ai train <weights file> [minutes] [threads] [first rate] [last rate] [lambda] [teams]
 * Continues from the file if it exists. Threads share one set of weights without locks, which is
 * a common shortcut for this kind of training, so two runs never give quite the same result.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { COLORS, applyMove, applyRoll, createGame, rollFrom } from '@ludo/engine';
import type { Color, GameState, Rules } from '@ludo/engine';
import type { Scores } from '../src/evaluate.ts';
import { HIDDEN, HIDDEN_2, INPUTS, Network, SECTIONS, WEIGHT_COUNT } from '../src/network.ts';
import { distinctMoves } from '../src/search.ts';
import { isDecided, seededRandom, winners } from './play.ts';

interface Job {
  buffer: SharedArrayBuffer;
  seed: number;
  ms: number;
  rates: [number, number];
  lambda: number;
  teams: boolean;
}

const pick = <T>(random: () => number, from: readonly T[]) =>
  from[Math.floor(random() * from.length)]!;

/** Mostly the usual two-player game, with enough of the others to play them well too. */
function newGame(random: () => number, teams: boolean): GameState {
  const kind = random();
  let colors: Color[] = ['red', 'yellow'];
  if (teams || kind > 0.75) colors = [...COLORS];
  else if (kind > 0.5) {
    const out = pick(random, COLORS);
    colors = COLORS.filter((c) => c !== out);
    if (kind > 0.6) colors = colors.filter((c) => c !== pick(() => 0.5, colors));
  }
  const rules: Partial<Rules> = { teams, livelyDice: random() < 0.8 };
  if (random() < 0.3) {
    rules.blocks = random() < 0.5;
    rules.threeSixesForfeit = random() < 0.5;
    rules.bonusOnCapture = random() < 0.5;
    rules.bonusOnHome = random() < 0.5;
  }
  const game = createGame(colors, rules);
  return { ...game, current: pick(random, colors) };
}

function teach({ buffer, seed, ms, rates, lambda, teams }: Job) {
  const network = new Network(new Float32Array(buffer));
  const random = seededRandom(seed);
  const started = performance.now();
  let games = 0;
  let positions = 0;
  for (;;) {
    const done = (performance.now() - started) / ms;
    if (done >= 1) break;
    const rate = rates[0] * (rates[1] / rates[0]) ** done;

    let state = newGame(random, teams);
    const seen: { state: GameState; chances: Scores }[] = [];
    while (!isDecided(state)) {
      seen.push({ state, chances: network.chances(state) });
      state = applyRoll(state, rollFrom(state, random())).state;
      if (state.phase !== 'move') continue;
      const me = COLORS.indexOf(state.current);
      const moves = distinctMoves(state);
      let best = -1;
      let next = state;
      for (const move of moves) {
        const after = applyMove(state, move.token).state;
        const score = moves.length === 1 ? 0 : network.scores(after)[me]!;
        if (score > best) [best, next] = [score, after];
      }
      state = next;
    }

    // Work back from the result, blending it with what the network expected along the way.
    let target: Scores = COLORS.map((c) => (winners(state).includes(c) ? 1 : 0));
    for (const { state: position, chances } of seen.reverse()) {
      network.learn(position, target, rate);
      target = target.map((t, i) => lambda * t + (1 - lambda) * chances[i]!);
    }
    games++;
    positions += seen.length;
  }
  parentPort!.postMessage({ games, positions });
}

function startingWeights(random: () => number): Float32Array {
  const weights = new Float32Array(WEIGHT_COUNT);
  const fill = (from: number, to: number, size: number) => {
    for (let i = from; i < to; i++) weights[i] = (random() * 2 - 1) * size;
  };
  // About 25 inputs are active at once, whatever INPUTS is.
  fill(0, INPUTS * HIDDEN, Math.sqrt(3 / 25));
  fill(SECTIONS[2], SECTIONS[3], Math.sqrt(6 / HIDDEN));
  fill(SECTIONS[4], SECTIONS[5], 0.1 / Math.sqrt(HIDDEN_2));
  return weights;
}

if (isMainThread) {
  const [file, minutes = '1', threads = '6', from = '0.005', to = '0.0005', lambda = '0.8', teams] =
    process.argv.slice(2);
  if (!file) throw new Error('Usage: train <weights file> [minutes] [threads] [rates] [lambda] [teams]');

  const seed = Date.now() % 1e9;
  const buffer = new SharedArrayBuffer(WEIGHT_COUNT * 4);
  const weights = new Float32Array(buffer);
  if (existsSync(file)) {
    const bytes = readFileSync(file);
    weights.set(new Float32Array(new Uint8Array(bytes).buffer));
  } else weights.set(startingWeights(seededRandom(seed)));

  const totals = { games: 0, positions: 0 };
  await Promise.all(
    Array.from({ length: Number(threads) }, (_, i) => {
      const job: Job = {
        buffer,
        seed: seed + i * 7919,
        ms: Number(minutes) * 60_000,
        rates: [Number(from), Number(to)],
        lambda: Number(lambda),
        teams: teams === 'teams',
      };
      return new Promise<void>((resolve, reject) => {
        const worker = new Worker(new URL(import.meta.url), { workerData: job });
        worker.on('message', (m: typeof totals) => {
          totals.games += m.games;
          totals.positions += m.positions;
        });
        worker.on('error', reject);
        worker.on('exit', () => resolve());
      });
    }),
  );
  if (!weights.every(Number.isFinite)) throw new Error('Training went wrong, so nothing was saved');
  writeFileSync(file, new Uint8Array(weights.slice().buffer));
  console.log(`${totals.games} games, ${totals.positions} positions`);
} else teach(workerData as Job);
