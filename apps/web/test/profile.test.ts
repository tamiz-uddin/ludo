import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { saveGender, saveName, savedGender, savedName } from '../lib/profile.ts';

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

it('remembers man or woman, and ignores anything else', () => {
  expect(savedGender()).toBeNull();
  saveGender('woman');
  expect(savedGender()).toBe('woman');
  localStorage.setItem('ludo.gender', 'damaged');
  expect(savedGender()).toBeNull();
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
