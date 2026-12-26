import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  playerId,
  saveName,
  savePhotoPreference,
  savedName,
  savedPhotoPreference,
  truncateName,
} from '../lib/profile.ts';

beforeEach(() => {
  const data = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
    removeItem: (key: string) => data.delete(key),
  });
});
afterEach(() => vi.unstubAllGlobals());

it('remembers a typed name, and forgets it once cleared', () => {
  expect(savedName()).toBe('');
  saveName(' Asha ');
  expect(savedName()).toBe('Asha');
  saveName('  ');
  expect(savedName()).toBe('');
});

it('remembers a photo preference, and ignores anything else', () => {
  expect(savedPhotoPreference()).toBeNull();
  savePhotoPreference('actors');
  expect(savedPhotoPreference()).toBe('actors');
  savePhotoPreference('none');
  expect(savedPhotoPreference()).toBe('none');
  localStorage.setItem('ludo.photos', 'damaged');
  expect(savedPhotoPreference()).toBeNull();
});

it.each([
  ['man', 'actresses'],
  ['woman', 'actors'],
] as const)('migrates a legacy gender choice: %s -> %s', (gender, preference) => {
  localStorage.setItem('ludo.gender', gender);
  expect(savedPhotoPreference()).toBe(preference);
  // Migrated once, to the new key, and the old one is gone.
  expect(localStorage.getItem('ludo.photos')).toBe(preference);
  expect(localStorage.getItem('ludo.gender')).toBeNull();
  expect(savedPhotoPreference()).toBe(preference);
});

it('cuts names by grapheme, never through a conjunct or a joined emoji', () => {
  const family = '👨‍👩‍👧‍👦';
  const cut = truncateName(family.repeat(20));
  expect([...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(cut)]).toHaveLength(16);
  expect(cut).toBe(family.repeat(16));
  // A Bengali conjunct is one grapheme, so sixteen of them survive whole.
  expect(truncateName('ক্ষ'.repeat(20))).toBe('ক্ষ'.repeat(16));
  saveName(family.repeat(20));
  expect(savedName()).toBe(family.repeat(16));
});

it('replaces a damaged player id that is the right length but not hex', async () => {
  localStorage.setItem('ludo.player', 'z'.repeat(32));
  vi.resetModules();
  const fresh = await import('../lib/profile.ts');
  expect(fresh.playerId()).toMatch(/^[0-9a-f]{32}$/);
  expect(localStorage.getItem('ludo.player')).toBe(fresh.playerId());
  expect(playerId).toBeTypeOf('function');
});

it('cuts a damaged name to a length the server accepts', () => {
  localStorage.setItem('ludo.name', 'x'.repeat(500));
  expect(savedName()).toHaveLength(16);
});

it('does without storage when it is blocked', () => {
  vi.stubGlobal('localStorage', undefined);
  expect(() => saveName('Asha')).not.toThrow();
  expect(savedName()).toBe('');
});
