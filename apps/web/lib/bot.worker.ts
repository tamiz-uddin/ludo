import { chooseMove, winChances } from '@ludo/ai';
import type { Chances, Level } from '@ludo/ai';
import type { GameState } from '@ludo/engine';

export interface BotRequest {
  id: number;
  state: GameState;
  /** The bot that should move. Without one, the question is everyone's chances. */
  level?: Level;
}

export interface BotReply {
  id: number;
  token?: number;
  chances?: Chances | null;
}

self.onmessage = ({ data: { id, state, level } }: MessageEvent<BotRequest>) => {
  const reply: BotReply = level
    ? { id, token: chooseMove(state, level) }
    : { id, chances: winChances(state) };
  self.postMessage(reply);
};
