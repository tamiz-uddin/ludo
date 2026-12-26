import { BOARDS, SIX_PLAYER_RULES, createGame } from '@ludo/engine';
import type { Color, GameState } from '@ludo/engine';
import { describe, expect, it } from 'vitest';
import { packWeights, unpackPackedWeights, unpackWeights } from '../src/expert.ts';
import { Network } from '../src/network.ts';

const network = new Network(unpackWeights());

const { home: HOME } = BOARDS[4];

function position(tokens: Partial<Record<Color, number[]>>): GameState {
  const game = createGame(Object.keys(tokens) as Color[]);
  return { ...game, tokens: { ...game.tokens, ...tokens } };
}

describe('network', () => {
  it('gives chances that add up to 1, and none to colours not playing', () => {
    const chances = network.chances(
      position({ red: [5, -1, -1, -1], green: [20, 3, -1, -1], blue: [-1, -1, -1, -1] }),
    );
    expect(chances.reduce((a, b) => a + b, 0)).toBeCloseTo(1);
    expect(chances[2]).toBe(0);
  });

  it('knows who is ahead', () => {
    const [red, , yellow] = network.chances(
      position({ red: [HOME, HOME, 50, 40], yellow: [10, -1, -1, -1] }),
    );
    // Played out many times, red wins about 84% of these.
    expect(red).toBeGreaterThan(0.7);
    expect(yellow).toBeLessThan(0.3);
    const nearlyDone = position({ red: [HOME, HOME, HOME, 55], yellow: [10, -1, -1, -1] });
    expect(network.chances(nearlyDone)[0]).toBeGreaterThan(0.97);
  });

  it('judges the same position alike from every side of the board', () => {
    const lead = [30, 12, -1, -1];
    const behind = [5, -1, -1, -1];
    const asRed = network.chances(position({ red: lead, yellow: behind }))[0]!;
    const game = position({ green: lead, blue: behind });
    const asGreen = network.chances({ ...game, current: 'green' })[1]!;
    expect(asGreen).toBeCloseTo(asRed, 5);
  });

  it('knows the board for six, and that a short game needs only two tokens', () => {
    const { home } = BOARDS[6];
    const start = createGame([...BOARDS[6].colors], SIX_PLAYER_RULES, 6);
    const six = new Network(unpackWeights('six'), 6);
    expect(six.chances(start).reduce((a, b) => a + b, 0)).toBeCloseTo(1);
    const tokens = { ...start.tokens, red: [home, home - 2], pink: [30, 25] };
    const [red, , pink] = six.chances({ ...start, tokens });
    expect(red).toBeGreaterThan(0.8);
    expect(pink).toBeLessThan(0.1);
  });

  it('gives partners the same chance, and counts a finished one', () => {
    const home = {
      red: [HOME, HOME, HOME, HOME],
      green: [3, -1, -1, -1],
      yellow: [40, 30, 5, -1],
      blue: [9, -1, -1, -1],
    };
    const start = createGame(['red', 'green', 'yellow', 'blue'], { teams: true });
    const game = { ...start, tokens: { ...start.tokens, ...home } };
    const partners = new Network(unpackWeights('team'));
    const [red, green, yellow, blue] = partners.chances({ ...game, ranking: ['red'] });
    expect(red).toBe(yellow);
    expect(green).toBe(blue);
    expect(red! + green!).toBeCloseTo(1);
    // Played out many times, they win about 80% of these.
    expect(red).toBeGreaterThan(0.7);
  });

  it('ranks finishing above every unfinished position, and by place', () => {
    const game = position({
      red: [HOME, HOME, HOME, HOME],
      green: [HOME, HOME, HOME, 55],
      yellow: [1, 1, 1, 1],
    });
    const [red, green] = network.scores({ ...game, current: 'green', ranking: ['red'] });
    expect(red).toBe(1);
    expect(green).toBeLessThan(0.11);
  });

  it('moves towards what it is taught', () => {
    const pupil = new Network(unpackWeights());
    const game = position({ red: [10, 5, -1, -1], yellow: [12, 3, -1, -1] });
    const before = pupil.chances(game)[0]!;
    pupil.learn(game, [1, 0, 0, 0], 0.001);
    expect(pupil.chances(game)[0]).toBeGreaterThan(before);
  });
});

describe('packed weights', () => {
  it('round-trip through packing unchanged', () => {
    for (const [kind, board] of [['solo', 4], ['team', 4], ['six', 6]] as const) {
      const weights = unpackWeights(kind);
      expect(unpackPackedWeights(packWeights(weights, board), board)).toEqual(weights);
    }
  });

  it('round-trip arbitrary weights to within half a step', () => {
    const weights = new Float32Array(unpackWeights().length);
    weights.forEach((_, i) => (weights[i] = Math.sin(i) / 10));
    const packed = packWeights(weights, 4);
    const back = unpackPackedWeights(packed, 4);
    back.forEach((value, i) => {
      expect(Math.abs(value - weights[i]!)).toBeLessThan(0.001);
    });
  });

  it('reject corrupt packed weights with a clear error', () => {
    const packed = packWeights(unpackWeights(), 4);
    const corrupt = (change: Partial<typeof packed>) => () =>
      unpackPackedWeights({ ...packed, ...change }, 4);
    expect(corrupt({ PACKED: packed.PACKED.slice(0, -8) })).toThrow(/Corrupt expert weights/);
    expect(corrupt({ PACKED: 'not base64!!' })).toThrow(/Corrupt expert weights/);
    expect(corrupt({ SCALES: packed.SCALES.slice(1) })).toThrow(/scales/);
    expect(corrupt({ SCALES: [Number.NaN, ...packed.SCALES.slice(1)] })).toThrow(/scale 0/);
    expect(corrupt({ SCALES: [0, ...packed.SCALES.slice(1)] })).toThrow(/scale 0/);
    expect(corrupt({ SCALES: [-1, ...packed.SCALES.slice(1)] })).toThrow(/scale 0/);
    expect(() => packWeights(new Float32Array(3), 4)).toThrow(/Corrupt expert weights/);
    const nan = unpackWeights();
    nan[0] = Number.NaN;
    expect(() => packWeights(nan, 4)).toThrow(/not finite/);
    expect(() => new Network(nan)).toThrow(/not all finite/);
  });
});
