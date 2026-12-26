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
  /** Set instead of a result when the question could not be answered. */
  error?: string;
}

self.onmessage = ({ data: { id, state, level } }: MessageEvent<BotRequest>) => {
  try {
    const reply: BotReply = level
      ? { id, token: chooseMove(state, level) }
      : { id, chances: winChances(state) };
    self.postMessage(reply);
  } catch (error) {
    // Answer with the failure, so the game can fall back instead of waiting forever.
    const reply: BotReply = { id, error: error instanceof Error ? error.message : String(error) };
    self.postMessage(reply);
  }
};
