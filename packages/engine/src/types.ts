import type { Color } from './board.ts';

export interface Rules {
  /** Partners sit opposite each other and win together. Needs all four colours. */
  teams: boolean;
  /** Opponents cannot pass a pair on an unsafe square. They can never land on one. */
  blocks: boolean;
  /** A third consecutive six ends the turn without a move. */
  threeSixesForfeit: boolean;
  bonusOnCapture: boolean;
  bonusOnHome: boolean;
  /** Keep playing for 2nd and 3rd place after someone wins. Team games ignore this. */
  playForPlaces: boolean;
  /** Sixes and captures come up more often, depending on the game. Otherwise the dice are even. */
  livelyDice: boolean;
}

export const DEFAULT_RULES: Readonly<Rules> = {
  teams: false,
  blocks: false,
  threeSixesForfeit: true,
  bonusOnCapture: true,
  bonusOnHome: true,
  playForPlaces: true,
  livelyDice: true,
};

export type Phase = 'roll' | 'move' | 'over';

/** Plain JSON, so it can be sent over a socket or stored as is. */
export interface GameState {
  readonly rules: Readonly<Rules>;
  /** Colours in play, in turn order. */
  readonly players: readonly Color[];
  /** Progress of each token. Colours not in play have an empty list. */
  readonly tokens: Readonly<Record<Color, readonly number[]>>;
  readonly current: Color;
  readonly phase: Phase;
  /** The roll waiting to be played. Set only in the 'move' phase. */
  readonly die: number | null;
  readonly consecutiveSixes: number;
  /** Rolls each colour has made since its last six. */
  readonly sinceSix: Readonly<Record<Color, number>>;
  /** Moves each colour has made that captured. */
  readonly captures: Readonly<Record<Color, number>>;
  /** Finishing order, winner first. Once a team game is over, the winning pair comes first. */
  readonly ranking: readonly Color[];
}

export interface TokenRef {
  readonly color: Color;
  readonly token: number;
}

export interface Move extends TokenRef {
  readonly from: number;
  readonly to: number;
  readonly captures: readonly TokenRef[];
}

/** What happened, in order, for animation and logging. */
export type GameEvent =
  | { readonly type: 'rolled'; readonly color: Color; readonly value: number }
  | { readonly type: 'forfeited'; readonly color: Color }
  | { readonly type: 'noMove'; readonly color: Color }
  | { readonly type: 'moved'; readonly move: Move }
  | { readonly type: 'finished'; readonly color: Color; readonly place: number }
  | { readonly type: 'turn'; readonly color: Color; readonly bonus: boolean }
  | { readonly type: 'gameOver'; readonly ranking: readonly Color[] };

export interface Result {
  readonly state: GameState;
  readonly events: readonly GameEvent[];
}

export type RuleErrorCode = 'INVALID_PLAYERS' | 'INVALID_DIE' | 'WRONG_PHASE' | 'ILLEGAL_MOVE';

export class RuleError extends Error {
  readonly code: RuleErrorCode;

  constructor(code: RuleErrorCode, message: string) {
    super(message);
    this.name = 'RuleError';
    this.code = code;
  }
}
