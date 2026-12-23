import type { Point } from '../../lib/layout.ts';
import { timing } from './motion.ts';

/** Short decorative effects. They never affect the game. */
export type Effect =
  | { kind: 'ripple'; at: Point; hex: string; size: number }
  | { kind: 'burst'; at: Point; hexes: string[]; count: number; power: number }
  | { kind: 'confetti'; hexes: string[] }
  | { kind: 'jolt'; strength: number };

type Listener = (effect: Effect) => void;
const listeners = new Set<Listener>();

export function onEffect(listener: Listener): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Show an effect, unless the player prefers reduced motion. */
export function emit(effect: Effect) {
  if (timing().hop === 0) return;
  for (const listener of listeners) listener(effect);
}
