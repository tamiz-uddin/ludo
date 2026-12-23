import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  changeSettings,
  loadSettings,
  reportFps,
  selectLow,
  useSettings,
} from '../lib/settings.ts';

const low = () => selectLow(useSettings.getState());

beforeEach(() => {
  const data = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
  });
  useSettings.setState({ sound: true, graphics: 'auto', slow: false });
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
});
