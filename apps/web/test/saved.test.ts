import { createGame } from '@ludo/engine';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { keepLocalGame, validateSavedGame } from '../lib/saved.ts';
import { useGame } from '../lib/store.ts';

const names = { red: 'Ann', green: '', yellow: 'Cat', blue: '', purple: '', pink: '' };
const valid = () => ({
  game: createGame(['red', 'yellow']),
  names,
  seats: { red: 'person', yellow: 'easy' },
  photoPrefs: { red: 'none', yellow: 'actors' },
  deal: 42,
});

describe('validateSavedGame', () => {
  it('accepts a real saved game and fills in photo preferences', () => {
    const saved = validateSavedGame(valid());
    expect(saved?.photoPrefs).toMatchObject({ red: 'none', yellow: 'actors', green: 'actresses' });
    expect(saved?.deal).toBe(42);
  });

  it('migrates legacy genders', () => {
    const { photoPrefs: _, ...rest } = valid();
    const saved = validateSavedGame({ ...rest, genders: { red: 'woman', yellow: 'man' } });
    expect(saved?.photoPrefs).toMatchObject({ red: 'actors', yellow: 'actresses' });
  });

  it.each([
    null,
    'a game',
    {},
    { game: null },
    { ...valid(), game: { ...valid().game, players: ['red'] } },
    { ...valid(), game: { ...valid().game, players: ['red', 'red'] } },
    { ...valid(), game: { ...valid().game, current: 'blue' } },
    { ...valid(), game: { ...valid().game, phase: 'sideways' } },
    { ...valid(), game: { ...valid().game, phase: 'move', die: null } },
    { ...valid(), game: { ...valid().game, tokens: { red: [0, 0] } } },
    {
      ...valid(),
      game: {
        ...valid().game,
        tokens: { ...valid().game.tokens, red: [999, -1, -1, -1] },
      },
    },
    { ...valid(), names: { red: 3 } },
    { ...valid(), seats: { red: 'grandmaster' } },
    { ...valid(), photoPrefs: { red: 'everyone' } },
    { ...valid(), deal: -1 },
  ])('refuses a corrupt saved game: %j', (value) => {
    expect(validateSavedGame(value)).toBeNull();
  });
});

describe('keepLocalGame', () => {
  let data: Map<string, string>;
  beforeEach(() => {
    data = new Map();
    vi.stubGlobal('sessionStorage', {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => data.set(key, value),
      removeItem: (key: string) => data.delete(key),
    });
    useGame.getState().leave();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('clears a corrupt entry instead of crashing or retrying it', () => {
    data.set('ludo.local.v1', '{"game":{"players":"red"}}');
    const stop = keepLocalGame();
    expect(useGame.getState().game).toBeNull();
    expect(data.has('ludo.local.v1')).toBe(false);
    stop();
  });

  it('clears unparseable storage too', () => {
    data.set('ludo.local.v1', 'not json');
    const stop = keepLocalGame();
    expect(data.has('ludo.local.v1')).toBe(false);
    stop();
  });

  it('restores a valid game and saves it back with photoPrefs', () => {
    data.set('ludo.local.v1', JSON.stringify(valid()));
    const stop = keepLocalGame();
    expect(useGame.getState().game?.players).toEqual(['red', 'yellow']);
    expect(useGame.getState().photoPrefs.red).toBe('none');
    stop();
  });
});
