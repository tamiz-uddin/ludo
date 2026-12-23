import { randomBytes, randomInt } from 'node:crypto';
import { DEFAULT_RULES, rollFrom } from '@ludo/engine';
import type { Color, Rules } from '@ludo/engine';
import { CODE_ALPHABET, CODE_LENGTH } from '@ludo/protocol';
import type { GameUpdate, Gender, RoomView } from '@ludo/protocol';
import type { Config } from './config.ts';
import { RequestError } from './errors.ts';
import { Room } from './room.ts';

/** Someone asking for a seat. */
export interface Person {
  readonly name: string;
  readonly gender: Gender;
}

export interface Entry {
  readonly token: string;
  readonly room: Room;
  readonly color: Color;
}

export interface RegistryHooks {
  onState: (code: string, view: RoomView) => void;
  onUpdate: (code: string, update: GameUpdate) => void;
}

/**
 * Every open room, and the secret token for each person's seat. Tokens are random
 * rather than signed: the rooms live in memory too, and a token can be revoked.
 */
export class Registry {
  private readonly rooms = new Map<string, Room>();
  private readonly entries = new Map<string, Entry>();
  private readonly config: Config;
  private readonly hooks: RegistryHooks;

  constructor(config: Config, hooks: RegistryHooks) {
    this.config = config;
    this.hooks = hooks;
  }

  get size(): number {
    return this.rooms.size;
  }

  /** Seat someone with strangers who are waiting, or start waiting. */
  quick(person: Person): Entry {
    const waiting = [...this.rooms.values()].find((room) => room.isGathering);
    return waiting ? this.seat(waiting, person) : this.create(person, DEFAULT_RULES, true);
  }

  create(person: Person, rules: Rules, isPublic = false): Entry {
    if (this.rooms.size >= this.config.maxRooms) throw new RequestError('SERVER_BUSY');
    const code = this.newCode();
    const room: Room = new Room(code, rules, this.config, {
      rollDie: (game) => rollFrom(game, randomInt(2 ** 32) / 2 ** 32),
      onState: (view) => this.hooks.onState(code, view),
      onUpdate: (update) => this.hooks.onUpdate(code, update),
      onRemoved: (color) => this.forget(room, color),
      onClosed: () => {
        this.rooms.delete(code);
        this.forget(room);
      },
    }, isPublic);
    this.rooms.set(code, room);
    return this.seat(room, person);
  }

  join(code: string, person: Person): Entry {
    const room = this.rooms.get(code);
    if (!room) throw new RequestError('NOT_FOUND');
    return this.seat(room, person);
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
    const color = room.join(person.name, person.gender);
    const entry = { token: randomBytes(32).toString('base64url'), room, color };
    this.entries.set(entry.token, entry);
    return entry;
  }

  private forget(room: Room, color?: Color) {
    for (const [token, entry] of this.entries) {
      if (entry.room === room && (color === undefined || entry.color === color)) {
        this.entries.delete(token);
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
