import { BOARDS, YARD, ringIndex } from '@ludo/engine';
import type { Board, BoardSize, GameState } from '@ludo/engine';
import { captureRisk } from './evaluate.ts';
import type { Scores } from './evaluate.ts';

/**
 * A small neural network that estimates each player's chance of winning. It sees the board from
 * one player's side and gives that player a rating. Comparing the ratings gives the chances.
 * Each board has its own size of network and its own weights.
 */
export const HIDDEN = 64;
export const HIDDEN_2 = 32;

/** How many inputs a board needs, and where each group of weights starts. */
export interface Shape {
  readonly board: Board;
  /** Places a token can be: the yard, every step of the path, and home. */
  readonly places: number;
  /** For each player: which places hold a token, which hold more than one, and a few totals. */
  readonly seatInputs: number;
  readonly rules: number;
  readonly inputs: number;
  /** Where each group of weights starts, ending with the total. */
  readonly sections: readonly [number, number, number, number, number, number];
}

function shapeOf(size: BoardSize): Shape {
  const board = BOARDS[size];
  const places = board.home - YARD + 1;
  const seatInputs = places * 2 + 9;
  // Six players also have a short game, so that network is told how long this one is.
  const rules = size === 6 ? 7 : 6;
  const inputs = seatInputs * size + rules;
  const bias1 = inputs * HIDDEN;
  const layer2 = bias1 + HIDDEN;
  const bias2 = layer2 + HIDDEN * HIDDEN_2;
  const layer3 = bias2 + HIDDEN_2;
  const sections = [0, bias1, layer2, bias2, layer3, layer3 + HIDDEN_2] as const;
  return { board, places, seatInputs, rules, inputs, sections };
}

export const SHAPES: Readonly<Record<BoardSize, Shape>> = { 4: shapeOf(4), 6: shapeOf(6) };

/** What finishing one place lower is worth, compared with the place above. */
const LOWER_PLACE = 0.1;

const MAX_ACTIVE = 80;

export class Network {
  readonly weights: Float32Array;
  readonly #shape: Shape;

  // The inputs that are not zero, for each colour as it would be in the viewer's own seat.
  readonly #index: readonly Int32Array[];
  readonly #value: readonly Float32Array[];
  readonly #count: number[];
  readonly #rules: Float32Array;
  readonly #hidden: readonly Float32Array[];
  readonly #hidden2: readonly Float32Array[];
  readonly #back = new Float32Array(HIDDEN);
  // Scratch for the positive hidden units, the only ones the next layer reads.
  readonly #positive = new Int32Array(HIDDEN);
  readonly #positiveValue = new Float32Array(HIDDEN);

  constructor(weights: Float32Array, size: BoardSize = 4) {
    const shape = SHAPES[size];
    if (weights.length !== shape.sections[5]) throw new Error('These weights do not fit the network');
    if (!weights.every(Number.isFinite)) throw new Error('These weights are not all finite');
    this.weights = weights;
    this.#shape = shape;
    const { colors } = shape.board;
    this.#index = colors.map(() => new Int32Array(MAX_ACTIVE));
    this.#value = colors.map(() => new Float32Array(MAX_ACTIVE));
    this.#count = colors.map(() => 0);
    this.#rules = new Float32Array(shape.rules);
    this.#hidden = colors.map(() => new Float32Array(HIDDEN));
    this.#hidden2 = colors.map(() => new Float32Array(HIDDEN_2));
  }

  /** Each player's score, in the order of the board's colours. With two players it is their chance of winning. */
  scores(state: GameState): Scores {
    const { ranking, phase, rules } = state;
    const { colors } = this.#shape.board;
    if (rules.teams) {
      return phase === 'over' ? colors.map((c) => (ranking.indexOf(c) < 2 ? 1 : 0)) : this.chances(state);
    }
    const scores =
      phase === 'over' ? colors.map(() => 0) : this.chances(state).map((p) => p * LOWER_PLACE ** ranking.length);
    ranking.forEach((color, place) => (scores[colors.indexOf(color)] = LOWER_PLACE ** place));
    return scores;
  }

  /**
   * The chance that each unfinished player is the next to finish. These add up to 1. In a team
   * game it is the chance that their pair wins, from both partners' ratings together.
   */
  chances(state: GameState): Scores {
    this.#read(state);
    const ratings = this.#count.map((active, me) => (active > 0 ? this.#rate(me) : -Infinity));
    if (state.rules.teams) {
      const chance = 1 / (1 + Math.exp(ratings[1]! + ratings[3]! - ratings[0]! - ratings[2]!));
      return [chance, 1 - chance, chance, 1 - chance];
    }
    const top = Math.max(...ratings);
    const shares = ratings.map((r) => Math.exp(r - top));
    const sum = shares.reduce((a, b) => a + b, 0);
    return shares.map((s) => s / sum);
  }

  /** Nudge the weights so that the chances for a position move towards a target. */
  learn(state: GameState, target: Scores, rate: number) {
    const chances = this.chances(state);
    for (let me = 0; me < chances.length; me++) {
      if (this.#count[me]! > 0) this.#correct(me, rate * (target[me]! - chances[me]!));
    }
  }

  #read(state: GameState) {
    const { board, places } = this.#shape;
    const { colors, home: HOME } = board;
    for (let c = 0; c < colors.length; c++) {
      const color = colors[c]!;
      this.#count[c] = 0;
      if (!state.players.includes(color)) continue;
      if (!state.rules.teams && state.ranking.includes(color)) continue;

      const index = this.#index[c]!;
      const value = this.#value[c]!;
      const tokens = state.tokens[color];
      let n = 0;
      let [progress, yard, home, risk, loss, safe] = [0, 0, 0, 0, 0, 0];
      for (let t = 0; t < tokens.length; t++) {
        const at = tokens[t]!;
        let before = 0;
        let after = 0;
        for (let o = 0; o < tokens.length; o++) {
          if (tokens[o] !== at) continue;
          if (o < t) before++;
          else if (o > t) after++;
        }
        if (before === 0) {
          index[n] = at - YARD;
          value[n++] = 1;
          if (after > 0) {
            index[n] = places + at - YARD;
            value[n++] = after;
          }
        }
        if (at === YARD) yard++;
        else progress += at;
        if (at === HOME) home++;
        if (at < 0 || at > board.lastRing) continue;
        const square = ringIndex(board, color, at)!;
        if (board.safe.has(square)) safe++;
        else {
          const chance = captureRisk(state, color, square);
          risk += chance;
          loss += (chance * (at + 10)) / HOME;
        }
      }
      const totals = [
        1,
        state.current === color ? 1 : 0,
        progress / (4 * HOME),
        yard / 4,
        home / 4,
        risk,
        loss,
        safe / 4,
        state.rules.livelyDice ? Math.min(state.sinceSix[color], 8) / 8 : 0,
      ];
      for (let i = 0; i < totals.length; i++) {
        if (totals[i] === 0) continue;
        index[n] = places * 2 + i;
        value[n++] = totals[i]!;
      }
      this.#count[c] = n;
    }
    const { rules } = state;
    this.#rules[0] = rules.blocks ? 1 : 0;
    this.#rules[1] = rules.threeSixesForfeit ? 1 : 0;
    this.#rules[2] = rules.bonusOnCapture ? 1 : 0;
    this.#rules[3] = rules.bonusOnHome ? 1 : 0;
    this.#rules[4] = state.consecutiveSixes / 2;
    this.#rules[5] = rules.livelyDice ? 1 : 0;
    if (this.#rules.length > 6) this.#rules[6] = rules.tokensToFinish === 4 ? 1 : 0;
  }

  /** Rate the position for one player, seeing the others by how far round they sit. */
  #rate(me: number): number {
    const w = this.weights;
    const hidden = this.#hidden[me]!;
    const hidden2 = this.#hidden2[me]!;
    const { seatInputs, rules, sections } = this.#shape;
    const [, bias1, layer2, bias2, layer3] = sections;
    const seats = this.#count.length;
    hidden.set(w.subarray(bias1, bias1 + HIDDEN));
    for (let c = 0; c < seats; c++) {
      const seat = ((c - me + seats) % seats) * seatInputs;
      const index = this.#index[c]!;
      const value = this.#value[c]!;
      for (let i = 0, n = this.#count[c]!; i < n; i++) {
        const row = (seat + index[i]!) * HIDDEN;
        const v = value[i]!;
        for (let h = 0; h < HIDDEN; h++) hidden[h]! += w[row + h]! * v;
      }
    }
    for (let i = 0; i < rules; i++) {
      const v = this.#rules[i]!;
      if (v === 0) continue;
      const row = (seats * seatInputs + i) * HIDDEN;
      for (let h = 0; h < HIDDEN; h++) hidden[h]! += w[row + h]! * v;
    }

    // The next layer only reads positive hidden units (ReLU). Collecting them
    // first, in index order so sums are unchanged, skips the rest per unit.
    let positives = 0;
    for (let h = 0; h < HIDDEN; h++) {
      const x = hidden[h]!;
      if (x > 0) {
        this.#positive[positives] = h;
        this.#positiveValue[positives] = x;
        positives++;
      }
    }
    let rating = 0;
    for (let j = 0; j < HIDDEN_2; j++) {
      const row = layer2 + j * HIDDEN;
      let sum = w[bias2 + j]!;
      for (let i = 0; i < positives; i++) {
        sum += w[row + this.#positive[i]!]! * this.#positiveValue[i]!;
      }
      hidden2[j] = sum;
      if (sum > 0) rating += w[layer3 + j]! * sum;
    }
    return rating;
  }

  /** Move one player's rating by adjusting every weight that contributed to it. */
  #correct(me: number, step: number) {
    const w = this.weights;
    const hidden = this.#hidden[me]!;
    const hidden2 = this.#hidden2[me]!;
    const back = this.#back.fill(0);
    const { seatInputs, rules, sections } = this.#shape;
    const [, bias1, layer2, bias2, layer3] = sections;
    const seats = this.#count.length;
    for (let j = 0; j < HIDDEN_2; j++) {
      const x = hidden2[j]!;
      if (x <= 0) continue;
      const change = step * w[layer3 + j]!;
      w[layer3 + j]! += step * x;
      w[bias2 + j]! += change;
      const row = layer2 + j * HIDDEN;
      for (let h = 0; h < HIDDEN; h++) {
        const y = hidden[h]!;
        if (y <= 0) continue;
        back[h]! += change * w[row + h]!;
        w[row + h]! += change * y;
      }
    }
    for (let h = 0; h < HIDDEN; h++) w[bias1 + h]! += back[h]!;
    for (let c = 0; c < seats; c++) {
      const seat = ((c - me + seats) % seats) * seatInputs;
      const index = this.#index[c]!;
      const value = this.#value[c]!;
      for (let i = 0, n = this.#count[c]!; i < n; i++) {
        const row = (seat + index[i]!) * HIDDEN;
        const v = value[i]!;
        for (let h = 0; h < HIDDEN; h++) w[row + h]! += back[h]! * v;
      }
    }
    for (let i = 0; i < rules; i++) {
      const v = this.#rules[i]!;
      if (v === 0) continue;
      const row = (seats * seatInputs + i) * HIDDEN;
      for (let h = 0; h < HIDDEN; h++) w[row + h]! += back[h]! * v;
    }
  }
}
