import { BOARDS, COLORS, YARD, ringIndex } from '@ludo/engine';
import type { GameState } from '@ludo/engine';
import { captureRisk } from './evaluate.ts';
import type { Scores } from './evaluate.ts';

/**
 * A small neural network that estimates each player's chance of winning. It sees the board from
 * one player's side and gives that player a rating. Comparing the ratings gives the chances.
 * It only knows full games on the board for four.
 */
const BOARD = BOARDS[4];
const { home: HOME } = BOARD;

/** Places a token can be: the yard, 56 steps of the path, and home. */
const PLACES = HOME - YARD + 1;
/** For each player: which places hold a token, which hold more than one, and a few totals. */
const SEAT_INPUTS = PLACES * 2 + 9;
const TOTALS = PLACES * 2;
const RULE_INPUTS = SEAT_INPUTS * 4;
const RULES = 6;
export const INPUTS = RULE_INPUTS + RULES;
export const HIDDEN = 64;
export const HIDDEN_2 = 32;

const BIAS_1 = INPUTS * HIDDEN;
const LAYER_2 = BIAS_1 + HIDDEN;
const BIAS_2 = LAYER_2 + HIDDEN * HIDDEN_2;
const LAYER_3 = BIAS_2 + HIDDEN_2;
/** Where each group of weights starts, ending with the total. */
export const SECTIONS = [0, BIAS_1, LAYER_2, BIAS_2, LAYER_3, LAYER_3 + HIDDEN_2] as const;
export const WEIGHT_COUNT = SECTIONS[5];

/** What finishing one place lower is worth, compared with the place above. */
const LOWER_PLACE = 0.1;

const MAX_ACTIVE = 80;

export class Network {
  readonly weights: Float32Array;

  // The inputs that are not zero, for each colour as it would be in the viewer's own seat.
  readonly #index = COLORS.map(() => new Int32Array(MAX_ACTIVE));
  readonly #value = COLORS.map(() => new Float32Array(MAX_ACTIVE));
  readonly #count = [0, 0, 0, 0];
  readonly #rules = new Float32Array(RULES);
  readonly #hidden = COLORS.map(() => new Float32Array(HIDDEN));
  readonly #hidden2 = COLORS.map(() => new Float32Array(HIDDEN_2));
  readonly #back = new Float32Array(HIDDEN);

  constructor(weights: Float32Array) {
    if (weights.length !== WEIGHT_COUNT) throw new Error('These weights do not fit the network');
    this.weights = weights;
  }

  /** Each player's score, in COLORS order. With two players it is their chance of winning. */
  scores(state: GameState): Scores {
    const { ranking, phase, rules } = state;
    if (rules.teams) {
      return phase === 'over' ? COLORS.map((c) => (ranking.indexOf(c) < 2 ? 1 : 0)) : this.chances(state);
    }
    const scores =
      phase === 'over' ? [0, 0, 0, 0] : this.chances(state).map((p) => p * LOWER_PLACE ** ranking.length);
    ranking.forEach((color, place) => (scores[COLORS.indexOf(color)] = LOWER_PLACE ** place));
    return scores;
  }

  /**
   * The chance that each unfinished player is the next to finish. These add up to 1. In a team
   * game it is the chance that their pair wins, from both partners' ratings together.
   */
  chances(state: GameState): Scores {
    this.#read(state);
    const ratings = [0, 1, 2, 3].map((me) => (this.#count[me]! > 0 ? this.#rate(me) : -Infinity));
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
    for (let me = 0; me < 4; me++) {
      if (this.#count[me]! > 0) this.#correct(me, rate * (target[me]! - chances[me]!));
    }
  }

  #read(state: GameState) {
    for (let c = 0; c < 4; c++) {
      const color = COLORS[c]!;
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
            index[n] = PLACES + at - YARD;
            value[n++] = after;
          }
        }
        if (at === YARD) yard++;
        else progress += at;
        if (at === HOME) home++;
        if (at < 0 || at > BOARD.lastRing) continue;
        const square = ringIndex(BOARD, color, at)!;
        if (BOARD.safe.has(square)) safe++;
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
        index[n] = TOTALS + i;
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
  }

  /** Rate the position for one player, seeing the others by how far round they sit. */
  #rate(me: number): number {
    const w = this.weights;
    const hidden = this.#hidden[me]!;
    const hidden2 = this.#hidden2[me]!;
    for (let h = 0; h < HIDDEN; h++) hidden[h] = w[BIAS_1 + h]!;
    for (let c = 0; c < 4; c++) {
      const seat = ((c - me + 4) % 4) * SEAT_INPUTS;
      const index = this.#index[c]!;
      const value = this.#value[c]!;
      for (let i = 0, n = this.#count[c]!; i < n; i++) {
        const row = (seat + index[i]!) * HIDDEN;
        const v = value[i]!;
        for (let h = 0; h < HIDDEN; h++) hidden[h]! += w[row + h]! * v;
      }
    }
    for (let i = 0; i < RULES; i++) {
      const v = this.#rules[i]!;
      if (v === 0) continue;
      const row = (RULE_INPUTS + i) * HIDDEN;
      for (let h = 0; h < HIDDEN; h++) hidden[h]! += w[row + h]! * v;
    }

    let rating = 0;
    for (let j = 0; j < HIDDEN_2; j++) {
      const row = LAYER_2 + j * HIDDEN;
      let sum = w[BIAS_2 + j]!;
      for (let h = 0; h < HIDDEN; h++) {
        const x = hidden[h]!;
        if (x > 0) sum += w[row + h]! * x;
      }
      hidden2[j] = sum;
      if (sum > 0) rating += w[LAYER_3 + j]! * sum;
    }
    return rating;
  }

  /** Move one player's rating by adjusting every weight that contributed to it. */
  #correct(me: number, step: number) {
    const w = this.weights;
    const hidden = this.#hidden[me]!;
    const hidden2 = this.#hidden2[me]!;
    const back = this.#back.fill(0);
    for (let j = 0; j < HIDDEN_2; j++) {
      const x = hidden2[j]!;
      if (x <= 0) continue;
      const change = step * w[LAYER_3 + j]!;
      w[LAYER_3 + j]! += step * x;
      w[BIAS_2 + j]! += change;
      const row = LAYER_2 + j * HIDDEN;
      for (let h = 0; h < HIDDEN; h++) {
        const y = hidden[h]!;
        if (y <= 0) continue;
        back[h]! += change * w[row + h]!;
        w[row + h]! += change * y;
      }
    }
    for (let h = 0; h < HIDDEN; h++) w[BIAS_1 + h]! += back[h]!;
    for (let c = 0; c < 4; c++) {
      const seat = ((c - me + 4) % 4) * SEAT_INPUTS;
      const index = this.#index[c]!;
      const value = this.#value[c]!;
      for (let i = 0, n = this.#count[c]!; i < n; i++) {
        const row = (seat + index[i]!) * HIDDEN;
        const v = value[i]!;
        for (let h = 0; h < HIDDEN; h++) w[row + h]! += back[h]! * v;
      }
    }
    for (let i = 0; i < RULES; i++) {
      const v = this.#rules[i]!;
      if (v === 0) continue;
      const row = (RULE_INPUTS + i) * HIDDEN;
      for (let h = 0; h < HIDDEN; h++) w[row + h]! += back[h]! * v;
    }
  }
}
