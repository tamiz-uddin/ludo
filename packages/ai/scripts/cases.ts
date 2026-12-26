/**
 * Write positions, and what the engine and the expert make of them, for gpu/check.py to compare.
 *   node scripts/cases.ts <file> [positions for each kind]
 */
import { writeFileSync } from 'node:fs';
import { BOARDS, applyMove, applyRoll, createGame, dieChances, legalMoves, rollFrom } from '@ludo/engine';
import type { BoardSize, Color, GameState, Rules } from '@ludo/engine';
import { unpackWeights } from '../src/expert.ts';
import { Network } from '../src/network.ts';
import { isDecided, seededRandom, winners } from './play.ts';

const [file, count = '3000'] = process.argv.slice(2);
if (!file || !Number.isInteger(Number(count)) || Number(count) < 1) {
  throw new Error('Usage: cases <file> [positions, a whole number of at least 1]');
}
const random = seededRandom(1);
const below = (n: number) => Math.floor(random() * n);
const coin = () => random() < 0.5;

function newGame(size: BoardSize, teams: boolean): GameState {
  const { colors } = BOARDS[size];
  const players = teams ? 4 : 2 + below(size - 1);
  const seats = colors.map((c) => [random(), c] as const).sort(([a], [b]) => a - b).slice(0, players);
  const rules: Partial<Rules> = {
    teams,
    tokensToFinish: size === 6 && coin() ? 2 : 4,
    blocks: random() < 0.7,
    threeSixesForfeit: coin(),
    bonusOnCapture: coin(),
    bonusOnHome: coin(),
    livelyDice: random() < 0.7,
  };
  return createGame(seats.map(([, c]) => c), rules, size);
}

/** Crowd some tokens together, because pairs that meet are rare in real games. */
function crowded(state: GameState): GameState {
  const board = BOARDS[state.board];
  const near = below(board.ringSize);
  const tokens = { ...state.tokens };
  for (const color of state.players) {
    tokens[color] = tokens[color].map((p) => {
      if (random() < 0.25) return p;
      if (random() < 0.15) return board.home - below(7);
      const progress = (near + below(7) - board.start[color]! + board.ringSize) % board.ringSize;
      return progress > board.lastRing ? 0 : progress;
    });
    if (random() < 0.4) tokens[color] = tokens[color].with(1, tokens[color][0]!);
    if (tokens[color].every((p) => p === board.home)) tokens[color] = tokens[color].with(0, 3);
  }
  const consecutiveSixes = below(3);
  return { ...state, tokens, consecutiveSixes, sinceSix: { ...state.sinceSix, [state.current]: below(12) } };
}

/** Sometimes one player of a pair is home already. */
function withOneHome(state: GameState): GameState {
  const color = state.players[below(4)]!;
  return { ...state, tokens: { ...state.tokens, [color]: Array(4).fill(BOARDS[4].home) }, ranking: [color] };
}

function pack(state: GameState) {
  const { colors } = BOARDS[state.board];
  if (isDecided(state)) return { winners: colors.map((c) => (winners(state).includes(c) ? 1 : 0)) };
  const { rules } = state;
  return {
    tokens: colors.map((c: Color) => Array.from({ length: 4 }, (_, i) => state.tokens[c][i] ?? -2)),
    current: colors.indexOf(state.current),
    sixes: state.consecutiveSixes,
    since: colors.map((c) => state.sinceSix[c]),
    rolls: colors.map((c) => state.rolls[c]),
    allSixes: colors.map((c) => state.sixes[c]),
    captures: colors.map((c) => state.captures[c]),
    lost: colors.map((c) => state.lost[c]),
    rules: [rules.blocks, rules.threeSixesForfeit, rules.bonusOnCapture, rules.bonusOnHome, rules.livelyDice],
  };
}

const kinds = [['solo', 4], ['team', 4], ['six', 6]] as const;
const cases = Object.fromEntries(
  kinds.map(([kind, size]) => {
    const network = new Network(unpackWeights(kind), size);
    const found: unknown[] = [];
    let state = newGame(size, kind === 'team');
    while (found.length < Number(count)) {
      if (isDecided(state) || random() < 0.002) state = newGame(size, kind === 'team');
      let position = state;
      if (coin()) {
        position = crowded(position);
        if (kind === 'team') position = { ...position, ranking: [] };
        if (kind === 'team' && random() < 0.3) position = withOneHome(position);
      }
      found.push({
        state: pack(position),
        dice: dieChances(position),
        chances: network.chances(position),
        rolls: [1, 2, 3, 4, 5, 6].map((die) => {
          const rolled = applyRoll(position, die).state;
          if (rolled.phase === 'roll') return { idle: pack(rolled) };
          return {
            moves: legalMoves(rolled).map(({ token }) => ({ token, after: pack(applyMove(rolled, token).state) })),
          };
        }),
      });
      // Skip ahead, so the positions differ.
      for (let i = below(8); i >= 0 && !isDecided(state); i--) {
        state = applyRoll(state, rollFrom(state, random())).state;
        const moves = legalMoves(state);
        if (moves.length > 0) state = applyMove(state, moves[below(moves.length)]!.token).state;
      }
    }
    return [kind, { weights: [...unpackWeights(kind)], cases: found }];
  }),
);
writeFileSync(file, JSON.stringify(cases));
