import { create } from 'zustand';

export const GRAPHICS = ['auto', 'high', 'low'] as const;
export type Graphics = (typeof GRAPHICS)[number];

interface Settings {
  sound: boolean;
  graphics: Graphics;
  /** Animations have been running slowly, so 'auto' means low. */
  slow: boolean;
}

const KEY = 'ludo.settings';
/** Below this many frames a second, movement looks rough. */
const ROUGH_FPS = 35;
/** Slower than this means the tab was hidden or stalled, not that drawing is slow. */
const STALLED_FPS = 1;

export const useSettings = create<Settings>(() => ({ sound: true, graphics: 'auto', slow: false }));

export const selectLow = ({ graphics, slow }: Settings) =>
  graphics === 'low' || (graphics === 'auto' && slow);

/** Read saved choices. Call once in the browser, after hydration. */
export function loadSettings() {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    if (typeof saved !== 'object' || saved === null) return;
    const { sound, graphics } = saved as Record<string, unknown>;
    if (typeof sound === 'boolean') useSettings.setState({ sound });
    if (GRAPHICS.includes(graphics as Graphics)) {
      useSettings.setState({ graphics: graphics as Graphics });
    }
  } catch {
    // Storage can be blocked or damaged. The defaults still work.
  }
}

export function changeSettings(change: Partial<Pick<Settings, 'sound' | 'graphics'>>) {
  useSettings.setState(change);
  const { sound, graphics } = useSettings.getState();
  try {
    localStorage.setItem(KEY, JSON.stringify({ sound, graphics }));
  } catch {
    // The choice still applies until the page closes.
  }
}

let roughStretches = 0;

/** Report how smoothly one stretch was drawn. Two rough ones in a row lower the quality. */
export function reportFps(fps: number) {
  if (fps < STALLED_FPS) return;
  roughStretches = fps < ROUGH_FPS ? roughStretches + 1 : 0;
  if (roughStretches >= 2) useSettings.setState({ slow: true });
}
