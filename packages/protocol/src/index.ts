import { LEVELS } from '@ludo/ai';
import type { Level } from '@ludo/ai';
import { ALL_COLORS, FINISHES } from '@ludo/engine';
import type { BoardSize, Color, GameEvent, GameState, Rules } from '@ludo/engine';
import { z } from 'zod';

export { randomName } from './names.ts';

export const GENDERS = ['man', 'woman'] as const;
export type Gender = (typeof GENDERS)[number];

/** Letters and digits that are hard to confuse when read aloud or copied. */
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 5;

/**
 * How long the client's animations take. The server uses the same figures to
 * pace bots and turn timers, so nobody loses time watching a token move.
 */
export const ANIMATION_MS = { roll: 900, hold: 1100, hop: 190 } as const;

export function animationMs(events: readonly GameEvent[]): number {
  let total = 0;
  for (const event of events) {
    if (event.type === 'rolled') total += ANIMATION_MS.roll;
    if (event.type === 'noMove' || event.type === 'forfeited') total += ANIMATION_MS.hold;
    if (event.type === 'moved') total += (event.move.to - event.move.from) * ANIMATION_MS.hop;
  }
  return total;
}

// Client to server. Everything here is untrusted, so the server parses it all.

const color = z.enum(ALL_COLORS);
const board = z.literal([4, 6]) satisfies z.ZodType<BoardSize>;
const seq = z.int().nonnegative();
/** Printable text only: no control or direction-changing characters. */
const name = z
  .string()
  .max(64)
  .transform((s) => s.trim())
  .pipe(z.string().min(1).max(16).regex(/^\P{C}+$/u));
const code = z
  .string()
  .max(16)
  .transform((s) => s.trim().toUpperCase())
  .pipe(z.string().length(CODE_LENGTH).regex(new RegExp(`^[${CODE_ALPHABET}]+$`)));
const rules = z.strictObject({
  // A tab left open from before this rule does not send it.
  tokensToFinish: z.literal(FINISHES).default(4),
  teams: z.boolean(),
  blocks: z.boolean(),
  threeSixesForfeit: z.boolean(),
  bonusOnCapture: z.boolean(),
  bonusOnHome: z.boolean(),
  playForPlaces: z.boolean(),
  livelyDice: z.boolean(),
}) satisfies z.ZodType<Rules>;

const gender = z.enum(GENDERS);

/** A secret each browser makes up for itself, so the leaderboard knows a player without an account. */
export const PLAYER_ID_BYTES = 16;
const player = z
  .string()
  .regex(new RegExp(`^[0-9a-f]{${PLAYER_ID_BYTES * 2}}$`))
  .optional();

/** One tap instead of typing. */
export const REACTIONS = ['👍', '😂', '😍', '😮', '😢', '😡', '🔥', '👏'] as const;
export type Reaction = (typeof REACTIONS)[number];

export const LONGEST_MESSAGE = 120;
/**
 * What someone says to the room, on one line. Control and direction-changing characters are dropped,
 * except the two joiners that Bengali and some emoji need.
 */
const message = z
  .string()
  .max(LONGEST_MESSAGE * 4)
  .transform((s) => s.replace(/\s+/g, ' ').replace(/(?![\u200c\u200d])\p{C}/gu, '').trim())
  .pipe(z.string().min(1).max(LONGEST_MESSAGE));

const token = z.string().length(43);

/** The last seven days, or since the server began. */
export const PERIODS = ['week', 'all'] as const;
export type Period = (typeof PERIODS)[number];

/** The board for four always plays the full game, and only that one has teams. */
function fitsBoard(size: BoardSize, { teams, tokensToFinish }: Pick<Rules, 'teams' | 'tokensToFinish'>) {
  return size === 4 ? tokensToFinish === 4 : !teams && tokensToFinish >= 2;
}

export const requests = {
  /** With `listed`, strangers can find the room and join it. */
  'room:create': z
    .strictObject({
      name,
      gender,
      player,
      rules,
      board: board.default(4),
      listed: z.boolean().default(false),
    })
    .refine((room) => fitsBoard(room.board, room.rules)),
  'room:join': z.strictObject({ code, name, gender, player }),
  /** Join strangers in a public room, opening one if none is waiting. */
  'room:quick': z
    .strictObject({ name, gender, player, teams: z.boolean().default(false), board: board.default(4) })
    .refine((match) => match.board === 4 || !match.teams),
  /** Public rooms with a seat free, and public matches to watch. */
  'room:list': z.strictObject({}),
  /** Watch a match without playing. Private ones need their code, as joining does. */
  'room:watch': z.strictObject({ code }),
  /** Return to a seat after losing the connection. */
  'room:resume': z.strictObject({ token }),
  /** Whether a seat is still there to return to, without taking it. */
  'room:peek': z.strictObject({ token }),
  'room:leave': z.strictObject({}),
  /** Host only: fill an empty seat with a bot, or empty a bot's seat with null. */
  'room:bot': z.strictObject({ color, level: z.enum(LEVELS).nullable() }),
  /**
   * Move to another seat in the lobby, swapping with whoever is there. Anyone can take a free or
   * bot's seat, but only the host can swap with a person.
   */
  'room:seat': z.strictObject({ color }),
  /** Host only: show the room to strangers, or hide it again. */
  'room:listed': z.strictObject({ listed: z.boolean() }),
  /** Host only: start the first game, or another once a game is over. */
  'room:start': z.strictObject({}),
  /** Host only: go back to the lobby once a game is over, to change who is playing. */
  'room:lobby': z.strictObject({}),
  /** Host only: stop the game for everyone, or carry on. It carries on by itself in the end. */
  'room:pause': z.strictObject({ paused: z.boolean() }),
  /** Say something to everyone in the room. Viewers only read. */
  'chat:say': z.strictObject({ text: message }),
  'chat:react': z.strictObject({ reaction: z.enum(REACTIONS) }),
  /** `seq` is the last update the player saw, so late or repeated input is refused. */
  'game:roll': z.strictObject({ seq }),
  'game:move': z.strictObject({ seq, token: z.int().min(0).max(3) }),
  /** Let a bot play this player's turns from now on. */
  'game:away': z.strictObject({}),
  /** Take over again from the bot that stepped in. */
  'game:back': z.strictObject({}),
  /** The leaderboard. With `player`, it also says where they stand. */
  'leaders:list': z.strictObject({ period: z.enum(PERIODS), player }),
} as const;

export type RequestName = keyof typeof requests;
export type RequestInput<K extends RequestName> = z.input<(typeof requests)[K]>;
export type RequestData<K extends RequestName> = z.output<(typeof requests)[K]>;

export type ErrorCode =
  | 'INVALID'
  | 'NOT_FOUND'
  | 'FULL'
  | 'STARTED'
  | 'NOT_PLAYING'
  | 'NOT_IN_ROOM'
  | 'NOT_HOST'
  | 'NEED_PLAYERS'
  | 'NOT_ALLOWED'
  | 'RATE_LIMITED'
  | 'SERVER_BUSY'
  | 'INTERNAL';

// Server to client.

export interface SeatView {
  color: Color;
  name: string;
  /** Decides whose photos appear in this player's yard. */
  gender: Gender;
  /** A bot's level, or null for a person. */
  bot: Level | null;
  connected: boolean;
  /** A bot is playing this person's turns for now. */
  away: boolean;
}

export interface RoomView {
  code: string;
  host: Color;
  /** A quick match: it starts by itself, and nobody is in charge of it. */
  isPublic: boolean;
  /** Strangers can find this room in the list. Always true for a quick match. */
  listed: boolean;
  /** Time until a public room starts, or null while it needs more players. */
  startMs: number | null;
  /** Six seats have their own board. */
  board: BoardSize;
  rules: Rules;
  seats: SeatView[];
  /** How many people are watching without playing. */
  viewers: number;
  /** Null in the lobby. */
  game: GameState | null;
  /** A new random number for each game, which decides the photos on everyone's board. */
  deal: number;
  /** Goes up by one with every game change. */
  seq: number;
  /** Time left for the current turn, or null when no person is on the clock. */
  turnMs: number | null;
  /** Time until a paused game carries on by itself, or null when it is not paused. */
  pauseMs: number | null;
}

/** What strangers see of a room they could join. */
export interface OpenRoom {
  code: string;
  hostName: string;
  /** A quick match, which starts by itself. */
  quick: boolean;
  board: BoardSize;
  /** Two against two. */
  teams: boolean;
  /** Seats already taken, by people or bots. */
  taken: Color[];
}

/** What strangers see of a match they could watch. */
export interface LiveMatch {
  code: string;
  players: { color: Color; name: string }[];
  board: BoardSize;
  teams: boolean;
  viewers: number;
}

export interface RoomList {
  open: OpenRoom[];
  live: LiveMatch[];
}

export interface Leader {
  rank: number;
  name: string;
  matches: number;
  wins: number;
}

export interface Leaders {
  top: Leader[];
  /** Whoever asked, or null if they have not finished a match. */
  me: Leader | null;
}

export type Action =
  | { kind: 'roll'; value: number }
  | { kind: 'move'; token: number };

export interface GameUpdate {
  seq: number;
  action: Action;
  /** The state after the action. The client only replays the action to animate it. */
  game: GameState;
  turnMs: number | null;
}

export interface ChatMessage {
  /** Goes up by one with everything said in the room. */
  id: number;
  color: Color;
  /** The sender's name at the time, because the seat may change hands. */
  name: string;
  text: string;
}

/** Shown for a moment and not kept. */
export interface ChatReaction {
  id: number;
  color: Color;
  name: string;
  reaction: Reaction;
}

/** A seat someone could return to. */
export interface HeldSeat {
  code: string;
  /** It is open somewhere else right now, such as in another tab. */
  connected: boolean;
}

export interface Session {
  /** Secret. Whoever holds it controls the seat. */
  token: string;
  color: Color;
  room: RoomView;
}

interface Responses {
  'room:create': Session;
  'room:join': Session;
  'room:quick': Session;
  'room:list': RoomList;
  'room:watch': RoomView;
  'room:resume': Session;
  'room:peek': HeldSeat;
  'leaders:list': Leaders;
}

export type ResponseData<K extends RequestName> = K extends keyof Responses ? Responses[K] : null;
export type Reply<T> = { ok: true; data: T } | { ok: false; error: ErrorCode };

export type ClientEvents = {
  [K in RequestName]: (data: RequestInput<K>, reply: (r: Reply<ResponseData<K>>) => void) => void;
};

export interface ServerEvents {
  'room:state': (room: RoomView) => void;
  'game:update': (update: GameUpdate) => void;
  'chat:message': (message: ChatMessage) => void;
  'chat:reaction': (reaction: ChatReaction) => void;
  /** What was said lately. Sent to someone who has just come in, before anything else. */
  'chat:history': (messages: ChatMessage[]) => void;
  /** This player now has another seat. Sent before the room's new state. */
  'session:seat': (color: Color) => void;
  /** The same seat was opened somewhere else, so this connection is closing. */
  'session:replaced': () => void;
  /** To viewers: there is nothing more to watch in this room. */
  'watch:ended': () => void;
}
