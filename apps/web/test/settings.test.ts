import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  changeSettings,
  loadSettings,
  reportFps,
  selectLow,
  selectSharpness,
  useSettings,
} from '../lib/settings.ts';

const low = () => selectLow(useSettings.getState());

beforeEach(() => {
  const data = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
  });
  useSettings.setState({ sound: true, graphics: 'auto', slow: false, verySlow: false });
  reportFps(60);
});
afterEach(() => vi.unstubAllGlobals());

describe('settings', () => {
  it('remembers choices', () => {
    changeSettings({ sound: false, graphics: 'low' });
    useSettings.setState({ sound: true, graphics: 'auto' });
    loadSettings();
    expect(useSettings.getState()).toMatchObject({ sound: false, graphics: 'low' });
  });

  it.each(['not json', 'null', '{"sound":"loud","graphics":"ultra"}'])(
    'ignores damaged storage: %s',
    (text) => {
      localStorage.setItem('ludo.settings', text);
      loadSettings();
      expect(useSettings.getState()).toMatchObject({ sound: true, graphics: 'auto' });
    },
  );

  it('ignores rolls that ran while the tab was hidden', () => {
    reportFps(0.5);
    reportFps(0.5);
    expect(low()).toBe(false);
  });

  it('lowers automatic quality only after two rough rolls in a row', () => {
    reportFps(20);
    reportFps(60);
    reportFps(20);
    expect(low()).toBe(false);
    reportFps(20);
    expect(low()).toBe(true);
    changeSettings({ graphics: 'high' });
    expect(low()).toBe(false);
  });

  it('makes the picture coarser if lighter graphics are still rough', () => {
    const sharpness = () => selectSharpness(useSettings.getState());
    const sharp = [sharpness()];
    for (let i = 0; i < 4; i++) {
      reportFps(20);
      sharp.push(sharpness());
    }
    expect(sharp).toEqual([2, 2, 1.5, 1.5, 1]);
  });

  it('remembers a slow device for a week', () => {
    vi.useFakeTimers();
    reportFps(20);
    reportFps(20);
    const reopen = () => {
      useSettings.setState({ slow: false });
      loadSettings();
      return low();
    };
    vi.advanceTimersByTime(6 * 24 * 60 * 60_000);
    expect(reopen()).toBe(true);
    vi.advanceTimersByTime(2 * 24 * 60 * 60_000);
    expect(reopen()).toBe(false);
    vi.useRealTimers();
  });

  it('starts light on a phone with little memory', () => {
    vi.stubGlobal('navigator', { deviceMemory: 2 });
    loadSettings();
    expect(low()).toBe(true);
  });
});
