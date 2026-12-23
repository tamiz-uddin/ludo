import type { GameState } from '@ludo/engine';
import type { Genders, Names, Seats } from './players.ts';
import { useGame } from './store.ts';

/** Kept per tab. Phones often reload a page that was in the background. */
const KEY = 'ludo.local.v1';

export interface SavedGame {
  game: GameState;
  names: Names;
  seats: Seats;
  /** Missing from games saved before photos depended on these. */
  genders?: Genders;
  deal?: number;
}

/** Bring back the local game this tab was playing, and keep it saved from here on. */
export function keepLocalGame(): () => void {
  try {
    const text = sessionStorage.getItem(KEY);
    if (text && !useGame.getState().game) useGame.getState().restore(JSON.parse(text) as SavedGame);
  } catch {
    // Storage can be blocked. The game just is not saved.
  }
  return useGame.subscribe(({ game, pending, names, seats, genders, deal, remote }, before) => {
    if (game === before.game && pending === before.pending) return;
    try {
      if (!game || remote || game.phase === 'over') {
        sessionStorage.removeItem(KEY);
        return;
      }
      // Save the result already decided, so reloading cannot undo a bad roll.
      const latest = pending ? pending.result.state : game;
      sessionStorage.setItem(KEY, JSON.stringify({ game: latest, names, seats, genders, deal }));
    } catch {
      // As above.
    }
  });
}
