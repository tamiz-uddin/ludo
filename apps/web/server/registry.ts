import { randomBytes, randomInt } from 'node:crypto';
import { DEFAULT_RULES, SIX_PLAYER_RULES, rollFrom } from '@ludo/engine';
import type { BoardSize, Color, Rules } from '@ludo/engine';
import { CODE_ALPHABET, CODE_LENGTH, containsAbuse, isReservedName } from '@ludo/protocol';
import type {
  ChatMessage,
  ChatReaction,
  ChatSystemMessage,
  GameUpdate,
  PhotoPreference,
  RoomList,
  RoomSummary,
  RoomView,
} from '@ludo/protocol';
import type { Config } from './config.ts';
import { RequestError } from './errors.ts';
import type { Outcome } from './leaderboard.ts';
import { Room } from './room.ts';
import type { RoomOptions } from './room.ts';

/** Most rooms shown in each list. */
const MOST_LISTED = 20;

/** How long one list of rooms is reused, since many people ask for it. */
const LIST_MS = 1000;

/** Someone asking for a seat. */
export interface Person {
  readonly name: string;
  readonly photos: PhotoPreference;
  /** See `Outcome`. Without it their matches do not count. */
  readonly player?: string | undefined;
}

export interface Entry {
  readonly token: string;
  readonly room: Room;
  /** Changes if they move to another seat in the lobby. */
  color: Color;
}

export interface RegistryHooks {
  onState: (code: string, view: RoomView) => void;
  onUpdate: (code: string, update: GameUpdate) => void;
  onMessage: (code: string, message: ChatMessage) => void;
  onReaction: (code: string, reaction: ChatReaction) => void;
  onViewersDone: (code: string) => void;
  /** The person with this token now has another seat. */
  onSeat: (token: string, color: Color) => void;
  onWon: (outcomes: Outcome[]) => void;
  /** A notice from the server for everyone in a room, such as a chat mute. */
  onSystemMessage: (code: string, message: ChatSystemMessage) => void;
  /**
   * Someone lost their seat without asking to leave, or their room closed.
   * Their connection must be taken out of the room at once.
   */
  onRemoved: (entry: Entry) => void;
}

/**
 * Every open room, and the secret token for each person's seat. Tokens are random
 * rather than signed: the rooms live in memory too, and a token can be revoked.
 */
export class Registry {
  private readonly rooms = new Map<string, Room>();
  private readonly entries = new Map<string, Entry>();
  private readonly config: Config;
  private list: RoomList = { open: [], live: [] };
  private listUntil = 0;
  private readonly hooks: RegistryHooks;

  constructor(config: Config, hooks: RegistryHooks) {
    this.config = config;
    this.hooks = hooks;
  }

  get size(): number {
    return this.rooms.size;
  }

  /** Viewers across every room. */
  get viewers(): number {
    let total = 0;
    for (const room of this.rooms.values()) total += room.viewerCount;
    return total;
  }

  /** Seat someone with strangers who are waiting, or start waiting. */
  quick(
    person: Person,
    teams = false,
    board: BoardSize = 4,
    tokensToFinish: Rules['tokensToFinish'] = board === 6 ? 2 : 4,
  ): Entry {
    checkName(person.name);
    const waiting = [...this.rooms.values()].find((room) =>
      room.isGathering(teams, board, tokensToFinish),
    );
    if (waiting) return this.seat(waiting, person);
    const standard = board === 6 ? SIX_PLAYER_RULES : DEFAULT_RULES;
    return this.create(person, { ...standard, teams, tokensToFinish }, { isPublic: true, board });
  }

  create(person: Person, rules: Rules, options: RoomOptions = {}): Entry {
    checkName(person.name);
    if (this.rooms.size >= this.config.maxRooms) throw new RequestError('SERVER_BUSY');
    const code = this.newCode();
    const room: Room = new Room(code, rules, this.config, {
      rollDie: (game) => rollFrom(game, randomInt(2 ** 32) / 2 ** 32),
      onState: (view) => this.hooks.onState(code, view),
      onUpdate: (update) => this.hooks.onUpdate(code, update),
      onMessage: (message) => this.hooks.onMessage(code, message),
      onReaction: (reaction) => this.hooks.onReaction(code, reaction),
      onSwapped: (a, b) => this.swap(room, a, b),
      onRemoved: (color) => this.forget(room, color, true),
      onViewersDone: () => this.hooks.onViewersDone(code),
      onWon: this.hooks.onWon,
      onSystemMessage: (message) => this.hooks.onSystemMessage(code, message),
      onClosed: () => {
        this.rooms.delete(code);
        this.forget(room, undefined, true);
      },
    }, options);
    this.rooms.set(code, room);
    try {
      return this.seat(room, person);
    } catch (error) {
      // Never leave an empty room behind for a seat that was refused.
      this.rooms.delete(code);
      room.close();
      throw error;
    }
  }

  join(code: string, person: Person): Entry {
    checkName(person.name);
    return this.seat(this.room(code), person);
  }

  /** What a room is, for someone deciding whether to join it. */
  summary(code: string): RoomSummary {
    return this.room(code).summary();
  }

  /** The room with this code, for someone who only wants to watch. */
  room(code: string): Room {
    const room = this.rooms.get(code);
    if (!room) throw new RequestError('NOT_FOUND');
    return room;
  }

  /** What strangers can join or watch, the fullest and most watched first. */
  publicRooms(): RoomList {
    const now = Date.now();
    if (now >= this.listUntil) {
      const rooms = [...this.rooms.values()];
      this.list = {
        open: rooms
          .flatMap((room) => room.openRoom() ?? [])
          .sort((a, b) => b.taken.length - a.taken.length)
          .slice(0, MOST_LISTED),
        live: rooms
          .flatMap((room) => room.liveMatch() ?? [])
          .sort((a, b) => b.viewers - a.viewers)
          .slice(0, MOST_LISTED),
      };
      this.listUntil = now + LIST_MS;
    }
    return this.list;
  }

  find(token: string): Entry {
    const entry = this.entries.get(token);
    if (!entry) throw new RequestError('NOT_FOUND');
    return entry;
  }

  leave(entry: Entry) {
    this.entries.delete(entry.token);
    entry.room.leave(entry.color);
  }

  closeAll() {
    for (const room of [...this.rooms.values()]) room.close();
  }

  private seat(room: Room, person: Person): Entry {
    const color = room.join(person.name, person.photos, person.player);
    const entry = { token: randomBytes(32).toString('base64url'), room, color };
    this.entries.set(entry.token, entry);
    return entry;
  }

  private swap(room: Room, a: Color, b: Color) {
    for (const entry of this.entries.values()) {
      if (entry.room !== room || (entry.color !== a && entry.color !== b)) continue;
      entry.color = entry.color === a ? b : a;
      this.hooks.onSeat(entry.token, entry.color);
    }
  }

  /**
   * Forget seat tokens, telling each holder's connection it is out of the
   * room when the seat was taken away rather than given up.
   */
  private forget(room: Room, color?: Color, notify = false) {
    for (const [token, entry] of this.entries) {
      if (entry.room === room && (color === undefined || entry.color === color)) {
        this.entries.delete(token);
        if (notify) {
          try {
            this.hooks.onRemoved(entry);
          } catch (error) {
            console.error(
              JSON.stringify({ event: 'room_removed_error', code: room.code, error: String(error) }),
            );
          }
        }
      }
    }
  }

  private newCode(): string {
    for (;;) {
      const code = Array.from(
        { length: CODE_LENGTH },
        () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)],
      ).join('');
      if (!this.rooms.has(code)) return code;
    }
  }
}

/** Names that are abusive, or claim to run the place, are refused outright. */
function checkName(name: string) {
  if (containsAbuse(name) || isReservedName(name)) throw new RequestError('INVALID');
}
