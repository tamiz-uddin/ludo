import type { GameState } from '@ludo/engine';
import { useEffect, useRef } from 'react';
import { selectOnlyMove, useGame } from '../lib/store.ts';

/** Long enough to see which token is about to go. */
const PAUSE_MS = 350;

/** Moves a person's token for them when it is the only one that can move. */
export function useOnlyMove() {
  const game = useGame((s) => s.game);
  const token = useGame(selectOnlyMove);
  /** Tried once per turn. If the server refuses, the player can still tap. */
  const tried = useRef<GameState | null>(null);

  useEffect(() => {
    if (token === null || tried.current === game) return;
    const timer = setTimeout(() => {
      tried.current = game;
      useGame.getState().move(token);
    }, PAUSE_MS);
    return () => clearTimeout(timer);
  }, [game, token]);
}
