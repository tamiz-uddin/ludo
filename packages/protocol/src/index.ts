import { LEVELS } from '@ludo/ai';
import type { Level } from '@ludo/ai';
import { COLORS } from '@ludo/engine';
import type { Color, GameEvent, GameState, Rules } from '@ludo/engine';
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

const color = z.enum(COLORS);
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
  blocks: z.boolean(),
  threeSixesForfeit: z.boolean(),
  bonusOnCapture: z.boolean(),
  bonusOnHome: z.boolean(),
  playForPlaces: z.boolean(),
  livelyDice: z.boolean(),
}) satisfies z.ZodType<Rules>;

const gender = z.enum(GENDERS);

export const requests = {
  'room:create': z.strictObject({ name, gender, rules }),
  'room:join': z.strictObject({ code, name, gender }),
  /** Join strangers in a public room, opening one if none is waiting. */
  'room:quick': z.strictObject({ name, gender }),
  /** Return to a seat after losing the connection. */
  'room:resume': z.strictObject({ token: z.string().length(43) }),
  'room:leave': z.strictObject({}),
  /** Host only: fill an empty seat with a bot, or empty a bot's seat with null. */
  'room:bot': z.strictObject({ color, level: z.enum(LEVELS).nullable() }),
  /** Host only: start the first game, or another once a game is over. */
  'room:start': z.strictObject({}),
  /** Host only: go back to the lobby once a game is over, to change who is playing. */
  'room:lobby': z.strictObject({}),
  /** `seq` is the last update the player saw, so late or repeated input is refused. */
  'game:roll': z.strictObject({ seq }),
  'game:move': z.strictObject({ seq, token: z.int().min(0).max(3) }),
  /** Take over again from the bot that stepped in. */
  'game:back': z.strictObject({}),
} as const;

export type RequestName = keyof typeof requests;
export type RequestInput<K extends RequestName> = z.input<(typeof requests)[K]>;
export type RequestData<K extends RequestName> = z.output<(typeof requests)[K]>;

export type ErrorCode =
  | 'INVALID'
  | 'NOT_FOUND'
  | 'FULL'
  | 'STARTED'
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
  /** Time until a public room starts, or null while it needs more players. */
  startMs: number | null;
  rules: Rules;
  seats: SeatView[];
  /** Null in the lobby. */
  game: GameState | null;
  /** Goes up by one with every game change. */
  seq: number;
  /** Time left for the current turn, or null when no person is on the clock. */
  turnMs: number | null;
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
  'room:resume': Session;
}

export type ResponseData<K extends RequestName> = K extends keyof Responses ? Responses[K] : null;
export type Reply<T> = { ok: true; data: T } | { ok: false; error: ErrorCode };

export type ClientEvents = {
  [K in RequestName]: (data: RequestInput<K>, reply: (r: Reply<ResponseData<K>>) => void) => void;
};

export interface ServerEvents {
  'room:state': (room: RoomView) => void;
  'game:update': (update: GameUpdate) => void;
  /** The same seat was opened somewhere else, so this connection is closing. */
  'session:replaced': () => void;
}
