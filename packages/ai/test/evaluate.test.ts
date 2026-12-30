import { MODES, createGame } from '@ludo/engine';
import type { Color, GameState, Rules } from '@ludo/engine';
import { describe, expect, it } from 'vitest';
import { captureRisk } from '../src/evaluate.ts';

// Red's token stands on ring 3 unless a test says otherwise. Yellow 27 is
// ring 1, two behind it; yellow 28 is ring 2, one behind.
function position(
  tokens: Partial<Record<Color, number[]>>,
  rules: Partial<Rules> = {},
  players: Color[] = ['red', 'yellow'],
): GameState {
  const game = createGame(players, rules);
  return { ...game, tokens: { ...game.tokens, ...tokens } };
}

const risk = (state: GameState, square = 3) => captureRisk(state, 'red', square);

describe('capture risk', () => {
  it('is zero on a safe square', () => {
    expect(risk(position({ red: [8, -1, -1, -1], yellow: [27, -1, -1, -1] }), 8)).toBe(0);
  });

  it('sees attackers coming round again while their home column is shut', () => {
    // Yellow 48 is ring 22. Ring 28, six ahead, is past yellow's own start on ring 26.
    const tokens = { red: [28, -1, -1, -1], yellow: [48, 56, 56, 56] };
    const master = position(tokens, MODES.master);
    expect(risk(position(tokens), 28)).toBe(0);
    expect(risk(master, 28)).toBeGreaterThan(0);
    const opened = { ...master, captures: { ...master.captures, yellow: 1 } };
    expect(risk(opened, 28)).toBe(0);
  });

  it('makes a pair safer than a lone token against a lone attacker', () => {
    const lone = risk(position({ red: [3, -1, -1, -1], yellow: [27, -1, -1, -1] }));
    const pair = risk(position({ red: [3, 3, -1, -1], yellow: [27, -1, -1, -1] }));
    expect(lone).toBeGreaterThan(0);
    expect(pair).toBe(0);
    expect(pair).toBeLessThan(lone);
  });

  it('sees that a lone attacker can take a pair where another of theirs waits', () => {
    // Yellow 29 waits on ring 3, and yellow 27 is two behind.
    const pair = risk(position({ red: [3, 3, -1, -1], yellow: [29, 27, 56, 56] }));
    expect(pair).toBeGreaterThan(0);
  });

  it('does not call a pair safe against an opposing pair', () => {
    // Yellow's pair two squares behind needs a roll of 4 to move half as far.
    const pair = risk(position({ red: [3, 3, -1, -1], yellow: [27, 27, -1, -1] }));
    expect(pair).toBeGreaterThan(0);
    expect(pair).toBeLessThan(0.45);
  });

  it('counts a pair attacker by its half move, and a third token as free', () => {
    // Yellow 33 is ring 7, three behind ring 10. A pair there needs a six to
    // move half as far; three tokens there also have a free token that
    // captures with a three, so the risk is higher.
    const pair = risk(position({ red: [10, -1, -1, -1], yellow: [33, 33, -1, -1] }), 10);
    const three = risk(position({ red: [10, -1, -1, -1], yellow: [33, 33, 33, -1] }), 10);
    expect(pair).toBeGreaterThan(0);
    expect(three).toBeGreaterThan(pair);
  });

  it('is higher the closer the attacker stands', () => {
    const close = risk(position({ red: [3, -1, -1, -1], yellow: [28, -1, -1, -1] }));
    const far = risk(position({ red: [3, -1, -1, -1], yellow: [23, -1, -1, -1] }));
    const outOfReach = risk(position({ red: [3, -1, -1, -1], yellow: [20, -1, -1, -1] }));
    expect(close).toBeGreaterThan(outOfReach);
    expect(far).toBeGreaterThan(outOfReach);
    expect(outOfReach).toBeLessThan(0.1);
  });

  it('follows the lively dice: a capture face is likelier than one in six', () => {
    const tokens = { red: [3, 50, 50, 50], yellow: [27, -1, -1, -1] };
    const lively = risk(position(tokens));
    const even = risk(position(tokens, { livelyDice: false }));
    expect(even).toBeCloseTo(1 / 6);
    // Yellow is far behind, so the capturing two is boosted well past even.
    expect(lively).toBeGreaterThan(even + 0.05);
    expect(lively).toBeLessThanOrEqual(0.45);
  });

  it('only lets a yard token threaten squares ahead of its start', () => {
    // Yellow starts on ring 26. Ring 29 is three ahead of it: a six out and a
    // three. Ring 23 is behind the start, out of reach in one turn.
    const ahead = captureRisk(
      position({ red: [29, -1, -1, -1], yellow: [-1, -1, -1, -1] }),
      'red',
      29,
    );
    const behind = captureRisk(
      position({ red: [23, -1, -1, -1], yellow: [-1, -1, -1, -1] }),
      'red',
      23,
    );
    expect(ahead).toBeGreaterThan(0);
    expect(ahead).toBeLessThan(1 / 6);
    expect(behind).toBe(0);
    // However many tokens wait in the yard, only one can come out per six.
    const oneWaiting = captureRisk(
      position({ red: [29, -1, -1, -1], yellow: [-1, 56, 56, 56] }),
      'red',
      29,
    );
    expect(ahead).toBeLessThan(oneWaiting * 2);
  });

  it('does not let a token capture past the end of its own path', () => {
    // Yellow 50 is ring 24, four behind ring 28 on the ring, but yellow turns
    // into its home column before it could land there.
    const state = position({ red: [28, -1, -1, -1], yellow: [50, 56, 56, 56] });
    expect(captureRisk(state, 'red', 28)).toBe(0);
  });

  it('never passes 1, however many opponents threaten', () => {
    const state = position(
      {
        red: [3, -1, -1, -1],
        green: [41, 42, -1, -1],
        yellow: [27, 28, -1, -1],
        blue: [14, 15, -1, -1],
      },
      {},
      ['red', 'green', 'yellow', 'blue'],
    );
    expect(risk(state)).toBeLessThanOrEqual(1);
    expect(risk(state)).toBeGreaterThan(0.5);
  });
});
