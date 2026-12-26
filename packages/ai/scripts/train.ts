/**
 * Teach the expert bot by letting it play itself.
 *   pnpm --filter @ludo/ai train <weights file> [minutes] [threads] [first rate] [last rate] [lambda] [solo|team|six]
 * Continues from the file if it exists. Threads share one set of weights without locks, which is
 * a common shortcut for this kind of training, so two runs never give quite the same result.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { BOARDS, COLORS, SIX_PLAYER_RULES, applyMove, applyRoll, createGame, rollFrom } from '@ludo/engine';
import type { Color, GameState, Rules } from '@ludo/engine';
import type { Scores } from '../src/evaluate.ts';
import { EXPERTS } from '../src/expert.ts';
import type { Expertise } from '../src/expert.ts';
import { HIDDEN, HIDDEN_2, Network, SHAPES } from '../src/network.ts';
import type { Shape } from '../src/network.ts';
import { distinctMoves } from '../src/search.ts';
import { isDecided, seededRandom, winners } from './play.ts';

interface Job {
  buffer: SharedArrayBuffer;
  seed: number;
  ms: number;
  rates: [number, number];
  lambda: number;
  kind: Expertise;
}

const pick = <T>(random: () => number, from: readonly T[]) =>
  from[Math.floor(random() * from.length)]!;

/** Sometimes other rules, so the expert can play with those too. */
function oddRules(random: () => number): Partial<Rules> {
  if (random() >= 0.3) return {};
  return {
    blocks: random() < 0.5,
    threeSixesForfeit: random() < 0.5,
    bonusOnCapture: random() < 0.5,
    bonusOnHome: random() < 0.5,
  };
}

/** Mostly six players and the short game, with some empty seats and long games. */
function newSixPlayerGame(random: () => number): GameState {
  let colors = [...BOARDS[6].colors];
  if (random() < 0.4) {
    const players = 2 + Math.floor(random() * 4);
    while (colors.length > players) {
      const out = pick(random, colors);
      colors = colors.filter((c) => c !== out);
    }
  }
  const rules: Partial<Rules> = {
    ...SIX_PLAYER_RULES,
    livelyDice: random() < 0.8,
    tokensToFinish: random() < 0.85 ? 2 : 4,
    ...oddRules(random),
  };
  return { ...createGame(colors, rules, 6), current: pick(random, colors) };
}

/** Mostly the usual two-player game, with enough of the others to play them well too. */
function newGame(random: () => number, kindOfGame: Expertise): GameState {
  if (kindOfGame === 'six') return newSixPlayerGame(random);
  const teams = kindOfGame === 'team';
  const kind = random();
  let colors: Color[] = ['red', 'yellow'];
  if (teams || kind > 0.75) colors = [...COLORS];
  else if (kind > 0.5) {
    const out = pick(random, COLORS);
    colors = COLORS.filter((c) => c !== out);
    if (kind > 0.6) colors = colors.filter((c) => c !== pick(() => 0.5, colors));
  }
  const rules: Partial<Rules> = { teams, livelyDice: random() < 0.8, ...oddRules(random) };
  const game = createGame(colors, rules);
  return { ...game, current: pick(random, colors) };
}

function teach({ buffer, seed, ms, rates, lambda, kind }: Job) {
  const { board } = EXPERTS[kind];
  const network = new Network(new Float32Array(buffer), board);
  const { colors } = BOARDS[board];
  const random = seededRandom(seed);
  const started = performance.now();
  let games = 0;
  let positions = 0;
  for (;;) {
    const done = (performance.now() - started) / ms;
    if (done >= 1) break;
    const rate = rates[0] * (rates[1] / rates[0]) ** done;

    let state = newGame(random, kind);
    const seen: { state: GameState; chances: Scores }[] = [];
    while (!isDecided(state)) {
      seen.push({ state, chances: network.chances(state) });
      state = applyRoll(state, rollFrom(state, random())).state;
      if (state.phase !== 'move') continue;
      const me = colors.indexOf(state.current);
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
    let target: Scores = colors.map((c) => (winners(state).includes(c) ? 1 : 0));
    for (const { state: position, chances } of seen.reverse()) {
      network.learn(position, target, rate);
      target = target.map((t, i) => lambda * t + (1 - lambda) * chances[i]!);
    }
    games++;
    positions += seen.length;
  }
  parentPort!.postMessage({ games, positions });
}

function startingWeights(random: () => number, { inputs, sections }: Shape): Float32Array {
  const weights = new Float32Array(sections[5]);
  const fill = (from: number, to: number, size: number) => {
    for (let i = from; i < to; i++) weights[i] = (random() * 2 - 1) * size;
  };
  // About 25 inputs are active at once, however many there are.
  fill(0, inputs * HIDDEN, Math.sqrt(3 / 25));
  fill(sections[2], sections[3], Math.sqrt(6 / HIDDEN));
  fill(sections[4], sections[5], 0.1 / Math.sqrt(HIDDEN_2));
  return weights;
}

if (isMainThread) {
  const args = process.argv.slice(2);
  const [file, minutes = '1', threads = '6', from = '0.005', to = '0.0005', lambda = '0.8', kind = 'solo'] =
    args;
  const usage = 'Usage: train <weights file> [minutes] [threads] [rates] [lambda] [solo|team|six]';
  if (!file || args.length > 7 || !(kind in EXPERTS)) throw new Error(usage);
  const number = (name: string, value: string, check: (n: number) => boolean, want: string) => {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || !check(parsed)) {
      throw new Error(`${name} must be ${want}, got "${value}". ${usage}`);
    }
    return parsed;
  };
  const minutesNumber = number('minutes', minutes, (n) => n > 0, 'a positive number');
  const threadCount = number(
    'threads',
    threads,
    (n) => Number.isInteger(n) && n >= 1 && n <= 64,
    'a whole number from 1 to 64',
  );
  const firstRate = number('first rate', from, (n) => n > 0, 'a positive number');
  const lastRate = number('last rate', to, (n) => n > 0, 'a positive number');
  const lambdaNumber = number('lambda', lambda, (n) => n >= 0 && n <= 1, 'a number from 0 to 1');
  const shape = SHAPES[EXPERTS[kind as Expertise].board];

  const seed = Date.now() % 1e9;
  const buffer = new SharedArrayBuffer(shape.sections[5] * 4);
  const weights = new Float32Array(buffer);
  if (existsSync(file)) {
    const bytes = readFileSync(file);
    if (bytes.byteLength !== shape.sections[5] * 4) {
      throw new Error(
        `${file} holds ${bytes.byteLength} bytes, but ${kind} weights need ${shape.sections[5] * 4}`,
      );
    }
    const loaded = new Float32Array(new Uint8Array(bytes).buffer);
    if (!loaded.every(Number.isFinite)) throw new Error(`${file} holds weights that are not finite`);
    weights.set(loaded);
  } else weights.set(startingWeights(seededRandom(seed), shape));

  const totals = { games: 0, positions: 0 };
  await Promise.all(
    Array.from({ length: threadCount }, (_, i) => {
      const job: Job = {
        buffer,
        seed: seed + i * 7919,
        ms: minutesNumber * 60_000,
        rates: [firstRate, lastRate],
        lambda: lambdaNumber,
        kind: kind as Expertise,
      };
      return new Promise<void>((resolve, reject) => {
        const worker = new Worker(new URL(import.meta.url), { workerData: job });
        let reported = false;
        worker.on('message', (m: typeof totals) => {
          reported = true;
          totals.games += m.games;
          totals.positions += m.positions;
        });
        worker.on('error', reject);
        worker.on('exit', (code) => {
          if (code !== 0) reject(new Error(`Training worker ${i} exited with code ${code}`));
          else if (!reported) reject(new Error(`Training worker ${i} finished without reporting`));
          else resolve();
        });
      });
    }),
  );
  if (!weights.every(Number.isFinite)) throw new Error('Training went wrong, so nothing was saved');
  writeFileSync(file, new Uint8Array(weights.slice().buffer));
  console.log(`${totals.games} games, ${totals.positions} positions`);
} else teach(workerData as Job);
