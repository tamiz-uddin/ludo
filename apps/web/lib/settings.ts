import { create } from 'zustand';

export const GRAPHICS = ['auto', 'high', 'low'] as const;
export type Graphics = (typeof GRAPHICS)[number];

interface Settings {
  sound: boolean;
  graphics: Graphics;
  /** Animations have been running slowly, so 'auto' means low. */
  slow: boolean;
  /** They still were after that, so the picture is coarser too. */
  verySlow: boolean;
}

const KEY = 'ludo.settings';
/** Below this many frames a second, movement looks rough. */
const ROUGH_FPS = 35;
/** Slower than this means the tab was hidden or stalled, not that drawing is slow. */
const STALLED_FPS = 1;
/** Remember a slow device this long, then try the better graphics again. */
const SLOW_FOR_MS = 7 * 24 * 60 * 60_000;
/** Phones with no more memory than this, in GB, start with the lighter graphics. */
const LITTLE_MEMORY = 2;

export const useSettings = create<Settings>(() => ({ sound: true, graphics: 'auto', slow: false, verySlow: false }));

export const selectLow = ({ graphics, slow }: Settings) =>
  graphics === 'low' || (graphics === 'auto' && slow);

let slowSince = 0;

/** The most pixels to draw for each point of the screen, across and down. */
export function selectSharpness(settings: Settings): number {
  if (!selectLow(settings)) return 2;
  return settings.graphics === 'low' || settings.verySlow ? 1 : 1.5;
}

/** Read saved choices. Call once in the browser, after hydration. */
export function loadSettings() {
  // Only some browsers say how much memory there is.
  const { deviceMemory = Infinity } = navigator as { deviceMemory?: number };
  if (deviceMemory <= LITTLE_MEMORY) useSettings.setState({ slow: true });
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    if (typeof saved !== 'object' || saved === null) return;
    const { sound, graphics, slowSince: since } = saved as Record<string, unknown>;
    if (typeof sound === 'boolean') useSettings.setState({ sound });
    if (GRAPHICS.includes(graphics as Graphics)) {
      useSettings.setState({ graphics: graphics as Graphics });
    }
    if (typeof since === 'number' && Date.now() - since < SLOW_FOR_MS) {
      slowSince = since;
      useSettings.setState({ slow: true });
    }
  } catch {
    // Storage can be blocked or damaged. The defaults still work.
  }
}

export function changeSettings(change: Partial<Pick<Settings, 'sound' | 'graphics'>>) {
  useSettings.setState(change);
  save();
}

function save() {
  const { sound, graphics } = useSettings.getState();
  try {
    localStorage.setItem(KEY, JSON.stringify({ sound, graphics, ...(slowSince && { slowSince }) }));
  } catch {
    // The choice still applies until the page closes.
  }
}

let roughStretches = 0;

/** Report how smoothly one stretch was drawn. Two rough ones in a row lower the quality a step. */
export function reportFps(fps: number) {
  if (fps < STALLED_FPS) return;
  roughStretches = fps < ROUGH_FPS ? roughStretches + 1 : 0;
  const { graphics, slow } = useSettings.getState();
  if (roughStretches < 2) return;
  roughStretches = 0;
  // What a chosen quality cannot manage says nothing about the lighter one.
  if (slow) useSettings.setState({ verySlow: graphics !== 'high' });
  else {
    slowSince = Date.now();
    useSettings.setState({ slow: true });
    save();
  }
}
