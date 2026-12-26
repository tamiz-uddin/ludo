import { create } from 'zustand';

export const GRAPHICS = ['auto', 'high', 'low'] as const;
export type Graphics = (typeof GRAPHICS)[number];

export const MOTION = ['auto', 'reduced', 'full'] as const;
export type Motion = (typeof MOTION)[number];

export const TURN_TIMERS = ['standard', 'relaxed', 'off'] as const;
export type TurnTimer = (typeof TURN_TIMERS)[number];

export interface Settings {
  sound: boolean;
  graphics: Graphics;
  /** Master volume, 0 (silent) to 1. Applies on top of `sound`. */
  volume: number;
  /** 'auto' follows the device's prefers-reduced-motion. */
  motion: Motion;
  /** How long a person on this device gets before their turn is played for them. */
  turnTimer: TurnTimer;
  /** Animations have been running slowly, so 'auto' means low. */
  slow: boolean;
  /** They still were after that, so the picture is coarser too. */
  verySlow: boolean;
}

/** The settings a player can choose. Change them with `changeSettings`, read with `useSettings`. */
export type ChosenSettings = Pick<Settings, 'sound' | 'graphics' | 'volume' | 'motion' | 'turnTimer'>;

export const DEFAULT_SETTINGS: Settings = {
  sound: true,
  graphics: 'auto',
  volume: 0.8,
  motion: 'auto',
  turnTimer: 'standard',
  slow: false,
  verySlow: false,
};

const KEY = 'ludo.settings';
/** Below this many frames a second, movement looks rough. */
const ROUGH_FPS = 35;
/** Slower than this means the tab was hidden or stalled, not that drawing is slow. */
const STALLED_FPS = 1;
/** Remember a slow device this long, then try the better graphics again. */
const SLOW_FOR_MS = 7 * 24 * 60 * 60_000;
/** Phones with no more memory than this, in GB, start with the lighter graphics. */
const LITTLE_MEMORY = 2;

export const useSettings = create<Settings>(() => ({ ...DEFAULT_SETTINGS }));

export const selectLow = ({ graphics, slow }: Settings) =>
  graphics === 'low' || (graphics === 'auto' && slow);

let slowSince = 0;

/** The most pixels to draw for each point of the screen, across and down. */
export function selectSharpness(settings: Settings): number {
  if (!selectLow(settings)) return 2;
  return settings.graphics === 'low' || settings.verySlow ? 1 : 1.5;
}

const clampVolume = (volume: number) => Math.min(1, Math.max(0, volume));

/** Keep only choices that are the right shape, so damaged storage cannot break anything. */
function validChoices(saved: Record<string, unknown>): Partial<ChosenSettings> {
  const choices: Partial<ChosenSettings> = {};
  if (typeof saved.sound === 'boolean') choices.sound = saved.sound;
  if (GRAPHICS.includes(saved.graphics as Graphics)) choices.graphics = saved.graphics as Graphics;
  if (typeof saved.volume === 'number' && Number.isFinite(saved.volume)) {
    choices.volume = clampVolume(saved.volume);
  }
  if (MOTION.includes(saved.motion as Motion)) choices.motion = saved.motion as Motion;
  if (TURN_TIMERS.includes(saved.turnTimer as TurnTimer)) {
    choices.turnTimer = saved.turnTimer as TurnTimer;
  }
  return choices;
}

/** Read saved choices. Call once in the browser, after hydration. */
export function loadSettings() {
  // Only some browsers say how much memory there is.
  const { deviceMemory = Infinity } =
    typeof navigator === 'undefined' ? {} : (navigator as { deviceMemory?: number });
  if (deviceMemory <= LITTLE_MEMORY) useSettings.setState({ slow: true });
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    if (typeof saved !== 'object' || saved === null) return;
    useSettings.setState(validChoices(saved as Record<string, unknown>));
    const { slowSince: since } = saved as Record<string, unknown>;
    if (typeof since === 'number' && Date.now() - since < SLOW_FOR_MS) {
      slowSince = since;
      useSettings.setState({ slow: true });
    }
  } catch {
    // Storage can be blocked or damaged. The defaults still work.
  }
}

export function changeSettings(change: Partial<ChosenSettings>) {
  useSettings.setState(validChoices(change as Record<string, unknown>));
  save();
}

function save() {
  const { sound, graphics, volume, motion, turnTimer } = useSettings.getState();
  try {
    localStorage.setItem(
      KEY,
      JSON.stringify({ sound, graphics, volume, motion, turnTimer, ...(slowSince && { slowSince }) }),
    );
  } catch {
    // The choice still applies until the page closes.
  }
}

/** Whether animations should be cut down, by the player's choice or their device's. */
export function reducedMotion(): boolean {
  const { motion } = useSettings.getState();
  if (motion !== 'auto') return motion === 'reduced';
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/** How long a person on this device has to act, or null if they are never hurried. */
export function turnTimerMs(): number | null {
  const { turnTimer } = useSettings.getState();
  return turnTimer === 'off' ? null : turnTimer === 'relaxed' ? 30_000 : 10_000;
}

/**
 * Pause before the only possible move is played for a person, or null if it never is.
 * A relaxed timer also means a longer look at that move; 'off' means wait for their tap.
 */
export function onlyMoveDelayMs(): number | null {
  const { turnTimer } = useSettings.getState();
  return turnTimer === 'off' ? null : turnTimer === 'relaxed' ? 1500 : 350;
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
