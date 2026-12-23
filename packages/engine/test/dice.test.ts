import { describe, expect, it } from 'vitest';
import { applyRoll, createGame, dieChances, rollFrom } from '../src/index.ts';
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

  it('favour a number that captures, most of all for whoever is behind', () => {
    // Yellow 29 is ring 3, two ahead of red's token.
    const level = setup({ red: [1, 30, -1, -1], yellow: [29, -1, -1, -1] });
    const behind = setup({ red: [1, -1, -1, -1], yellow: [29, 50, 50, -1] });
    expect(dieChances(level)[1]).toBeGreaterThan(2 * dieChances(level)[0]!);
    const boost = (s: typeof level) => dieChances(s)[1]! / dieChances(s)[0]!;
    expect(boost(behind)).toBeGreaterThan(boost(level));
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
