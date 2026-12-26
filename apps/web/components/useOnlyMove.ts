import type { GameState } from '@ludo/engine';
import { useEffect, useRef } from 'react';
import { onlyMoveDelayMs, useSettings } from '../lib/settings.ts';
import { selectOnlyMove, useGame } from '../lib/store.ts';


/** Moves a person's token for them when it is the only one that can move. */
export function useOnlyMove() {
  const game = useGame((s) => s.game);
  const token = useGame(selectOnlyMove);
  const turnTimer = useSettings((s) => s.turnTimer);
  /** Tried once per turn. If the server refuses, the player can still tap. */
  const tried = useRef<GameState | null>(null);

  useEffect(() => {
    void turnTimer; // A changed setting re-times the pause.
    const pauseMs = onlyMoveDelayMs();
    if (token === null || tried.current === game || pauseMs === null) return;
    const timer = setTimeout(() => {
      tried.current = game;
      useGame.getState().move(token);
    }, pauseMs);
    return () => clearTimeout(timer);
  }, [game, token, turnTimer]);
}
