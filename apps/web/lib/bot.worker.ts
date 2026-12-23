import { chooseMove } from '@ludo/ai';
import type { Level } from '@ludo/ai';
import type { GameState } from '@ludo/engine';

export interface BotRequest {
  id: number;
  state: GameState;
  level: Level;
}

export interface BotReply {
  id: number;
  token: number;
}

self.onmessage = ({ data }: MessageEvent<BotRequest>) => {
  const reply: BotReply = { id: data.id, token: chooseMove(data.state, data.level) };
  self.postMessage(reply);
};
