import { describe, expect, it } from 'vitest';
import { applyMove, applyRoll, createGame } from '@ludo/engine';
import type { Color, GameState } from '@ludo/engine';
import { FUNNY, REACTION_SOUND } from '../lib/funny.ts';
import { captureSound, moveSound, rollSound } from '../lib/sound.ts';

it('plays the long recording after every two or three captures', () => {
  const long = Array.from({ length: 10 }, (_, i) => i + 1).filter(
    (times) => captureSound(times) === 'manushPannai',
  );
  expect(long).toEqual([2, 5, 7, 10]);
});

it('answers a heart with a chime, not a wolf-whistle', () => {
  expect(REACTION_SOUND['😍']).toBe('chime');
  expect(FUNNY).not.toContain('wolfWhistle');
});

describe('funny sounds', () => {
  const game = (tokens: Partial<Record<Color, number[]>>, more: Partial<GameState> = {}): GameState => {
    const fresh = createGame(['red', 'yellow']);
    return { ...fresh, tokens: { ...fresh.tokens, ...tokens }, ...more };
  };
  const roll = (state: GameState, die: number, luck = 0) => rollSound(state, applyRoll(state, die), luck);
  function move(state: GameState, die: number) {
    const { state: after, events } = applyMove(applyRoll(state, die).state, 0);
    const moved = events.find((e) => e.type === 'moved')!;
    return moveSound(after, moved.move);
  }

  it('cheer a six, and tease a roll that is wasted', () => {
    expect([0, 0.9].map((luck) => roll(game({}), 6, luck))).toEqual(['boing', 'whistle']);
    expect(roll(game({ red: [55, -1, -1, -1] }), 3)).toBe('womp');
    expect(roll(game({ red: [5, -1, -1, -1] }, { consecutiveSixes: 2 }), 6)).toBe('raspberry');
  });

  it('stay quiet for ordinary rolls, and while everyone waits for a first six', () => {
    expect(roll(game({ red: [5, -1, -1, -1] }), 3)).toBeNull();
    expect(roll(game({}), 3)).toBeNull();
  });

  it('follow what a move does', () => {
    expect(move(game({}), 6)).toBe('pop');
    expect(move(game({ red: [1, 3, -1, -1] }), 2)).toBe('quack');
    expect(move(game({ red: [1, -1, -1, -1], yellow: [29, 29, -1, -1] }), 2)).toBe('bonk');
    expect(move(game({ red: [1, -1, -1, -1] }), 2)).toBeNull();
    expect(move(game({ red: [6, 8, -1, -1] }), 2)).toBeNull(); // On a star.
    expect(move(game({ red: [1, 1, -1, -1] }), 2)).toBeNull(); // Already a pair.
  });
});
