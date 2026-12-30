import { chooseQuickMove } from '@ludo/ai';
import { useEffect } from 'react';
import { prepare, think } from '../lib/bots.ts';
import { botFor, useGame } from '../lib/store.ts';

/** Shortest pause before a bot acts, so its turn can be followed. */
const PAUSE_MS = 450;

const pause = () => new Promise((resolve) => setTimeout(resolve, PAUSE_MS));

/** Plays the turns of any colour a bot controls, or is standing in for. Online, the server does this. */
export function useBots() {
  const game = useGame((s) => s.game);
  const level = useGame((s) => s.game && botFor(s, s.game.current));
  const online = useGame((s) => s.remote !== null);
  const idle = useGame((s) => s.pending === null);
  const expected = useGame(
    (s) => s.game !== null && s.remote === null && s.game.players.some((c) => botFor(s, c) !== null),
  );

  useEffect(() => {
    if (expected) prepare();
  }, [expected]);

  useEffect(() => {
    if (online || !game || !idle || game.phase === 'over') return;
    if (!level) return;

    let cancelled = false;
    const act = async () => {
      if (game.phase === 'roll') {
        await pause();
        if (!cancelled) useGame.getState().roll('bot');
        return;
      }
      let token: number;
      try {
        [token] = await Promise.all([think(game, level), pause()]);
      } catch {
        token = chooseQuickMove(game);
      }
      if (!cancelled) useGame.getState().move(token, 'bot');
    };
    void act().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [game, level, idle, online]);
}
