import { rollFrom } from '@ludo/engine';
import type { GameState } from '@ludo/engine';

/** Roll for the current player, from the browser's secure random numbers. */
export function rollDie(game: GameState): number {
  return rollFrom(game, crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32);
}
