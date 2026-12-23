import { HOME } from '@ludo/engine';
import { useEffect } from 'react';
import { play, unlockSound } from '../lib/sound.ts';
import { useGame } from '../lib/store.ts';

/** Sounds for results. The die and tokens make their own while they move. */
export function useSounds() {
  useEffect(() => {
    window.addEventListener('pointerdown', unlockSound);
    window.addEventListener('keydown', unlockSound);
    const stop = useGame.subscribe((state, before) => {
      const { game } = state;
      if (!game || !before.game) return;
      if (game.phase === 'over' && before.game.phase !== 'over') return play('win');
      const { pending } = before;
      if (pending?.kind === 'move' && game === pending.result.state) {
        if (pending.move.captures.length > 0) return play('capture');
        if (pending.move.to === HOME) return play('home');
      }
      // Online, people look away while others play.
      const myTurn = game.current !== before.game.current && game.current === state.remote?.me;
      if (myTurn && state.remote?.inControl) play('turn');
    });
    return () => {
      stop();
      window.removeEventListener('pointerdown', unlockSound);
      window.removeEventListener('keydown', unlockSound);
    };
  }, []);
}
