import { boardOf } from '@ludo/engine';
import type { Color } from '@ludo/engine';
import { useEffect } from 'react';
import { useSettings } from '../lib/settings.ts';
import {
  captureSound,
  moveSound,
  play,
  rollSound,
  stopAllSounds,
  stopClip,
  unlockSound,
} from '../lib/sound.ts';
import { useGame } from '../lib/store.ts';

/** Sounds for results. The die and tokens make their own while they move. */
export function useSounds() {
  useEffect(() => {
    window.addEventListener('pointerdown', unlockSound);
    window.addEventListener('keydown', unlockSound);
    /** How often each player has been captured this game. */
    const captured = new Map<Color, number>();
    const stopSettings = useSettings.subscribe(({ sound, volume }) => {
      // Muting stops scheduled sounds too, not just the recording that is playing.
      if (!sound || volume === 0) stopAllSounds();
    });
    const stop = useGame.subscribe((state, before) => {
      const { game } = state;
      if (!game || !before.game) return;
      const rolled = state.pending;
      if (rolled?.kind === 'roll' && rolled.landed && before.pending?.id === rolled.id) {
        const isNews = before.pending.kind === 'roll' && !before.pending.landed;
        const sound = isNews && rollSound(game, rolled.result, Math.random());
        if (sound) play(sound);
        return;
      }
      // With two players this is also the end of the game.
      if (game.ranking.length > 0 && before.game.ranking.length === 0) return play('turban');
      if (game.phase === 'over' && before.game.phase !== 'over') return play('win');
      const { pending } = before;
      if (pending?.kind === 'move' && game === pending.result.state) {
        const victims = new Set(pending.move.captures.map((c) => c.color));
        if (victims.size > 0) {
          const isFirst = Object.values(before.game.captures).every((n) => n === 0);
          if (isFirst) captured.clear();
          for (const color of victims) captured.set(color, (captured.get(color) ?? 0) + 1);
          const sounds = [...victims].map((color) => captureSound(captured.get(color)!));
          return play(sounds.includes('manushPannai') ? 'manushPannai' : 'cry');
        }
        if (pending.move.to === boardOf(game).home) return play('home');
        const sound = moveSound(game, pending.move);
        if (sound) play(sound);
      }
      // Online, people look away while others play.
      const myTurn = game.current !== before.game.current && game.current === state.remote?.me;
      if (myTurn && state.remote?.inControl) play('turn');
    });
    return () => {
      stop();
      stopSettings();
      stopClip();
      window.removeEventListener('pointerdown', unlockSound);
      window.removeEventListener('keydown', unlockSound);
    };
  }, []);
}
