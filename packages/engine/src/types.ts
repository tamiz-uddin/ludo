import type { BoardSize, Color } from './board.ts';

/** How many tokens a player can have. */
export const FINISHES = [2, 4] as const;

export interface Rules {
  /** How many tokens each player has, all of which have to get home. Two makes a shorter game. */
  tokensToFinish: (typeof FINISHES)[number];
  /** Partners sit opposite each other and win together. Needs the board for four, with all its colours. */
  teams: boolean;
  /**
   * A pair on an unsafe square is locked. Its two tokens move together, by half of an even roll, until
   * they reach a safe square. Opponents cannot pass it, and only another pair can capture it. A lone
   * token can land on it, but nothing happens, and it waits there until the pair has gone.
   * Without this rule, tokens always move alone and nobody can land on a pair, but anyone can pass.
   */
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
  tokensToFinish: 4,
  teams: false,
  blocks: true,
  threeSixesForfeit: true,
  bonusOnCapture: true,
  bonusOnHome: true,
  playForPlaces: true,
  livelyDice: true,
};

/**
 * The board for six uses these. With four tokens a game there lasts about two hours, because they
 * are often captured before they get home. With two it takes about 20 minutes.
 */
export const SIX_PLAYER_RULES: Readonly<Rules> = {
  ...DEFAULT_RULES,
  tokensToFinish: 2,
  playForPlaces: false,
};

export type Phase = 'roll' | 'move' | 'over';

/** Plain JSON, so it can be sent over a socket or stored as is. */
export interface GameState {
  readonly board: BoardSize;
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
  /**
   * Moves each colour has made that captured. Counted per move, not per token:
   * capturing a pair (or more) with one move still counts once here.
   */
  readonly captures: Readonly<Record<Color, number>>;
  /**
   * Tokens each colour has had sent back to its yard. Counted per token, unlike
   * captures, so one move can add 1 to the capturer's captures and 2 or more to
   * the victim's lost. The two totals are not expected to match.
   */
  readonly lost: Readonly<Record<Color, number>>;
  readonly rolls: Readonly<Record<Color, number>>;
  readonly sixes: Readonly<Record<Color, number>>;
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
  /** The other token of a locked pair, which makes the same move. Otherwise null. */
  readonly pairedWith: number | null;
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

export type RuleErrorCode =
  | 'INVALID_PLAYERS'
  | 'INVALID_RULES'
  | 'INVALID_STATE'
  | 'INVALID_DIE'
  | 'WRONG_PHASE'
  | 'ILLEGAL_MOVE';

export class RuleError extends Error {
  readonly code: RuleErrorCode;

  constructor(code: RuleErrorCode, message: string) {
    super(message);
    this.name = 'RuleError';
    this.code = code;
  }
}
