import { useEffect } from 'react';
import { think } from '../lib/bots.ts';
import { useGame } from '../lib/store.ts';

/** Shortest pause before a bot acts, so its turn can be followed. */
const PAUSE_MS = 450;

const pause = () => new Promise((resolve) => setTimeout(resolve, PAUSE_MS));

/** Plays the turns of any colour a bot controls. Online, the server does this. */
export function useBots() {
  const game = useGame((s) => s.game);
  const seats = useGame((s) => s.seats);
  const online = useGame((s) => s.remote !== null);
  const idle = useGame((s) => s.pending === null);

  useEffect(() => {
    if (online || !game || !idle || game.phase === 'over') return;
    const seat = seats[game.current] ?? 'person';
    if (seat === 'person') return;

    let cancelled = false;
    const act = async () => {
      if (game.phase === 'roll') {
        await pause();
        if (!cancelled) useGame.getState().roll('bot');
        return;
      }
      const [token] = await Promise.all([think(game, seat), pause()]);
      if (!cancelled) useGame.getState().move(token, 'bot');
    };
    void act();
    return () => {
      cancelled = true;
    };
  }, [game, seats, idle, online]);
}
