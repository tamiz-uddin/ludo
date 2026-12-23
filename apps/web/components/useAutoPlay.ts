import { chooseQuickMove } from '@ludo/ai';
import { useEffect, useState } from 'react';
import { selectCanAct, useGame } from '../lib/store.ts';

/** How long a person has before their turn is played for them. */
const WAIT_MS = 10_000;

/**
 * Rolls or moves for a person on this device who takes too long. Returns when that will happen,
 * or null if nobody is being waited for. Online, the server does this.
 */
export function useAutoPlay(): number | null {
  const game = useGame((s) => s.game);
  const waiting = useGame((s) => s.remote === null && selectCanAct(s));
  const [endsAt, setEndsAt] = useState<number | null>(null);

  useEffect(() => {
    if (!game || !waiting) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Start afresh when the player comes back to the tab, so a game does not play itself unseen.
    const restart = () => {
      clearTimeout(timer);
      if (document.hidden) {
        setEndsAt(null);
        return;
      }
      setEndsAt(Date.now() + WAIT_MS);
      timer = setTimeout(() => {
        const { roll, move } = useGame.getState();
        if (game.phase === 'roll') roll();
        else move(chooseQuickMove(game));
      }, WAIT_MS);
    };
    restart();
    document.addEventListener('visibilitychange', restart);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', restart);
      setEndsAt(null);
    };
  }, [game, waiting]);

  return endsAt;
}
