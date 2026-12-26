import { describe, expect, it } from 'vitest';
import { MAX_DIE_PROBABILITY, applyRoll, createGame, dieChances, rollFrom } from '../src/index.ts';
import { setup } from './helpers.ts';

const total = (chances: readonly number[]) => chances.reduce((a, b) => a + b, 0);

describe('even dice', () => {
  it('give every number the same chance', () => {
    const state = setup({ red: [1, -1, -1, -1], yellow: [29, -1, -1, -1] }, { rules: { livelyDice: false } });
    for (const chance of dieChances(state)) expect(chance).toBeCloseTo(1 / 6);
  });
});

describe('lively dice', () => {
  it('make a six likelier the longer a player waits', () => {
    let state = createGame(['red', 'yellow']);
    const before = dieChances(state)[5]!;
    expect(before).toBeGreaterThan(1 / 6);
    for (let i = 0; i < 6; i++) state = applyRoll(state, 1).state;
    expect(state.sinceSix).toMatchObject({ red: 3, yellow: 3 });
    expect(dieChances(state)[5]).toBeGreaterThan(before);
    expect(total(dieChances(state))).toBeCloseTo(1);
  });

  it('make a second six in a row less likely', () => {
    const state = setup({ red: [5, -1, -1, -1] });
    expect(dieChances({ ...state, consecutiveSixes: 1 })[5]).toBeLessThan(dieChances(state)[5]!);
  });

  it('make a six likelier for a player who has had few', () => {
    const state = createGame(['red', 'yellow']);
    const after = (sixes: number) =>
      dieChances({ ...state, rolls: { ...state.rolls, red: 18 }, sixes: { ...state.sixes, red: sixes } })[5]!;
    expect(after(0)).toBeGreaterThan(after(3));
    expect(after(3)).toBeGreaterThan(after(6));
  });

  it('favour a number that captures, most of all for whoever is behind', () => {
    // Yellow 29 is ring 3, two ahead of red's token.
    const level = setup({ red: [1, 30, -1, -1], yellow: [29, -1, -1, -1] });
    const behind = setup({ red: [1, -1, -1, -1], yellow: [29, 50, 50, -1] });
    const boost = (s: typeof level) => dieChances(s)[1]! / dieChances(s)[0]!;
    expect(boost(level)).toBeGreaterThan(1.5);
    expect(boost(behind)).toBeGreaterThan(boost(level));
  });

  it('help a player who has lost tokens to capture, and not one who has captured many', () => {
    const state = setup({ red: [1, 30, -1, -1], yellow: [29, -1, -1, -1] });
    const even = dieChances(state)[1]!;
    expect(dieChances({ ...state, lost: { ...state.lost, red: 3 } })[1]).toBeGreaterThan(even);
    expect(dieChances({ ...state, captures: { ...state.captures, red: 3 } })[1]).toBeLessThan(even);
  });

  it('never make a capture certain', () => {
    // Red is far behind and has lost many. One, two and three all capture.
    const one = setup({ red: [1, -1, -1, -1], yellow: [29, 50, 50, 50] });
    const three = setup({ red: [1, -1, -1, -1], yellow: [28, 29, 30, 50] });
    const unlucky = (s: typeof one) => dieChances({ ...s, lost: { ...s.lost, red: 9 } });
    expect(unlucky(one)[1]).toBeLessThan(0.45);
    expect(total(unlucky(three).slice(0, 3))).toBeLessThan(0.75);
  });

  it('treat every colour alike', () => {
    const red = setup({ red: [1, -1, -1, -1], yellow: [29, 7, -1, -1] });
    const yellow = setup({ yellow: [1, -1, -1, -1], red: [29, 7, -1, -1] }, { current: 'yellow' });
    expect(dieChances(yellow)).toEqual(dieChances(red));
  });
});

it('turns random numbers into rolls that match the chances', () => {
  const state = setup({ red: [1, -1, -1, -1], yellow: [29, -1, -1, -1] });
  const counts = [0, 0, 0, 0, 0, 0];
  const samples = 10_000;
  for (let i = 0; i < samples; i++) counts[rollFrom(state, i / samples) - 1]!++;
  dieChances(state).forEach((chance, i) => expect(counts[i]! / samples).toBeCloseTo(chance, 3));
});

describe('the cap on a single face', () => {
  it('holds a capture by six at 45%, however far behind and unlucky the roller is', () => {
    // Yellow 33 is ring 7, six ahead of red's only token out. Red has waited nine
    // rolls for a six, is owed sixes, is far behind and has lost nine tokens.
    // Before the cap this shape gave the six about 56%.
    const state = setup({ red: [1, -1, -1, -1], yellow: [33, 50, 50, 50] });
    const extreme = {
      ...state,
      sinceSix: { ...state.sinceSix, red: 9 },
      rolls: { ...state.rolls, red: 36 },
      lost: { ...state.lost, red: 9 },
    };
    const chances = dieChances(extreme);
    expect(chances[5]).toBeCloseTo(MAX_DIE_PROBABILITY);
    // The excess is shared between the other faces, which were equal here.
    for (const chance of chances.slice(0, 5)) expect(chance).toBeCloseTo(0.11);
    expect(total(chances)).toBeCloseTo(1);
  });

  it('never lets any face pass the cap, and leaves ordinary shapes alone', () => {
    const shapes = [
      createGame(['red', 'yellow']),
      setup({ red: [1, -1, -1, -1], yellow: [29, 50, 50, 50] }),
      setup({ red: [-1, -1, -1, -1], yellow: [50, 50, 50, 50] }),
    ];
    for (const shape of shapes) {
      const chances = dieChances({
        ...shape,
        sinceSix: { ...shape.sinceSix, red: 20 },
        rolls: { ...shape.rolls, red: 60 },
        lost: { ...shape.lost, red: 20 },
      });
      expect(Math.max(...chances)).toBeLessThanOrEqual(MAX_DIE_PROBABILITY + 1e-12);
      expect(total(chances)).toBeCloseTo(1);
    }
    // At the start nothing is near the cap: a six is 0.21875, as before.
    expect(dieChances(createGame(['red', 'yellow']))[5]).toBeCloseTo(0.21875);
    expect(dieChances(createGame(['red', 'yellow'], { livelyDice: false }))).toEqual([
      1 / 6, 1 / 6, 1 / 6, 1 / 6, 1 / 6, 1 / 6,
    ]);
  });

  it('rejects random numbers outside 0 up to but not including 1', () => {
    const state = createGame(['red', 'yellow']);
    for (const random of [-0.1, 1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => rollFrom(state, random)).toThrow(RangeError);
    }
    expect(rollFrom(state, 0)).toBe(1);
    expect(rollFrom(state, 0.999999)).toBe(6);
  });
});
