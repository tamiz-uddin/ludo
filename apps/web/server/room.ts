import { chooseMove } from '@ludo/ai';
import type { Level } from '@ludo/ai';
import { COLORS, RuleError, applyMove, applyRoll, createGame } from '@ludo/engine';
import type { Color, GameState, Rules } from '@ludo/engine';
import { GENDERS, animationMs, randomName } from '@ludo/protocol';
import type { Action, GameUpdate, Gender, LiveMatch, OpenRoom, RoomView } from '@ludo/protocol';
import type { Config } from './config.ts';
import { RequestError } from './errors.ts';

/** Seats fill in this order, so two players sit opposite each other. */
const SEAT_ORDER: readonly Color[] = ['red', 'yellow', 'green', 'blue'];

/** Pause before a bot acts, on top of the animation. */
const BOT_PAUSE_MS = 500;

/** Pause once a quick match is full, so the last player sees who is there. */
const FULL_ROOM_MS = 1500;

/** A bot takes over from someone who misses this many turns in a row. */
const MOST_MISSED = 3;

/** Viewers allowed in one room, since every change is sent to each of them. */
const MOST_VIEWERS = 50;

/** Shallow enough to take a few milliseconds, since every room shares one thread. */
const BOT_LIMITS = { maxDepth: 2, timeMs: 25 };

interface Seat {
  color: Color;
  readonly name: string;
  readonly gender: Gender;
  bot: Level | null;
  connected: boolean;
  away: boolean;
  /** They asked for the bot themselves, so only they end it. A dropped connection does not. */
  handedOver: boolean;
  /** Turns in a row that ran out of time. */
  missed: number;
  lobbyTimer: NodeJS.Timeout | undefined;
}

export interface RoomHooks {
  rollDie: (game: GameState) => number;
  onState: (view: RoomView) => void;
  onUpdate: (update: GameUpdate) => void;
  /** Two seats changed places in the lobby. Called before the new state is sent. */
  onSwapped: (a: Color, b: Color) => void;
  /** Someone lost their seat without asking to leave. */
  onRemoved: (color: Color) => void;
  /** The match being watched is gone, so viewers should be sent away. */
  onViewersDone: () => void;
  /** The room is finished with and should be forgotten. */
  onClosed: () => void;
}

export type RoomConfig = Pick<
  Config,
  | 'turnMs'
  | 'offlineTurnMs'
  | 'lobbyGraceMs'
  | 'quickStartMs'
  | 'quickGraceMs'
  | 'emptyRoomMs'
  | 'pace'
>;

/** One table: its seats, its game and its clock. Knows nothing about sockets. */
export class Room {
  readonly code: string;
  private readonly isPublic: boolean;
  private readonly rules: Rules;
  private readonly config: RoomConfig;
  private readonly hooks: RoomHooks;
  private readonly seats = new Map<Color, Seat>();
  /** People watching, by an id the caller chooses. They never keep a room open. */
  private readonly viewers = new Set<string>();
  private host: Color = 'red';
  private game: GameState | null = null;
  private seq = 0;
  private deal = 0;
  /** When the current player runs out of time. */
  private deadline = 0;
  private turnTimer: NodeJS.Timeout | undefined;
  /** When a public room starts, or null while it needs more players. */
  private startAt: number | null = null;
  private startTimer: NodeJS.Timeout | undefined;
  private emptyTimer: NodeJS.Timeout | undefined;
  private closed = false;
  private listed: boolean;

  constructor(
    code: string,
    rules: Rules,
    config: RoomConfig,
    hooks: RoomHooks,
    { isPublic = false, listed = isPublic }: { isPublic?: boolean; listed?: boolean } = {},
  ) {
    this.code = code;
    this.isPublic = isPublic;
    this.listed = listed;
    this.rules = rules;
    this.config = config;
    this.hooks = hooks;
  }

  view(): RoomView {
    return {
      code: this.code,
      host: this.host,
      isPublic: this.isPublic,
      listed: this.listed,
      startMs: this.startAt === null ? null : Math.max(0, this.startAt - Date.now()),
      rules: this.rules,
      seats: COLORS.flatMap((c) => this.seats.get(c) ?? []).map(
        ({ color, name, gender, bot, connected, away }) => ({
          color,
          name,
          gender,
          bot,
          connected,
          away,
        }),
      ),
      viewers: this.viewers.size,
      game: this.game,
      deal: this.deal,
      seq: this.seq,
      turnMs: this.turnMs(),
    };
  }

  /** Whether a quick match of this kind can add someone here. */
  isGathering(teams: boolean): boolean {
    return this.isPublic && this.rules.teams === teams && this.hasSpace;
  }

  private get hasSpace(): boolean {
    return !this.game && !this.closed && this.seats.size < SEAT_ORDER.length;
  }

  /** What strangers see of this room, or null if it is not for them to join. */
  openRoom(): OpenRoom | null {
    const host = this.seats.get(this.host);
    // Without its host, a room would leave strangers waiting.
    if (!this.listed || !this.hasSpace || !host?.connected) return null;
    return {
      code: this.code,
      hostName: host.name,
      quick: this.isPublic,
      teams: this.rules.teams,
      taken: COLORS.filter((c) => this.seats.has(c)),
    };
  }

  /** What strangers see of the match here, or null if there is none for them to watch. */
  liveMatch(): LiveMatch | null {
    if (!this.listed || this.closed || !this.game || this.game.phase === 'over') return null;
    if (!this.people().some((s) => s.connected)) return null;
    return {
      code: this.code,
      players: COLORS.flatMap((c) => this.seats.get(c) ?? []).map(({ color, name }) => ({
        color,
        name,
      })),
      teams: this.rules.teams,
      viewers: this.viewers.size,
    };
  }

  addViewer(id: string) {
    if (this.closed) throw new RequestError('NOT_FOUND');
    if (!this.game) throw new RequestError('NOT_PLAYING');
    if (this.viewers.has(id)) return;
    if (this.viewers.size >= MOST_VIEWERS) throw new RequestError('FULL');
    this.viewers.add(id);
    this.changed();
  }

  removeViewer(id: string) {
    if (this.viewers.delete(id)) this.changed();
  }

  private sendViewersAway() {
    if (this.viewers.size === 0) return;
    this.viewers.clear();
    this.hooks.onViewersDone();
  }

  setListed(by: Color, listed: boolean) {
    this.requireHost(by);
    this.listed = listed;
    this.changed();
  }

  /** Seat a person, who starts out connected. */
  join(name: string, gender: Gender = 'man'): Color {
    if (this.game) throw new RequestError('STARTED');
    const color = SEAT_ORDER.find((c) => !this.seats.has(c));
    if (!color) throw new RequestError('FULL');
    if (this.people().length === 0) this.host = color;
    this.seats.set(color, {
      color,
      name,
      gender,
      bot: null,
      connected: true,
      away: false,
      handedOver: false,
      missed: 0,
      lobbyTimer: undefined,
    });
    this.changed();
    return color;
  }

  setBot(by: Color, color: Color, level: Level | null) {
    this.requireHost(by);
    if (this.game) throw new RequestError('STARTED');
    const seat = this.seats.get(color);
    if (seat && seat.bot === null) throw new RequestError('NOT_ALLOWED');
    if (level === null) this.seats.delete(color);
    else this.seatBot(color, level);
    this.changed();
  }

  /** Put a bot in a seat that is free or already a bot's. */
  private seatBot(color: Color, level: Level) {
    const seat = this.seats.get(color);
    this.seats.set(color, {
      color,
      name: seat?.name ?? randomName([...this.seats.values()].map((s) => s.name)),
      gender: seat?.gender ?? GENDERS[Math.floor(Math.random() * GENDERS.length)]!,
      bot: level,
      connected: true,
      away: false,
      handedOver: false,
      missed: 0,
      lobbyTimer: undefined,
    });
  }

  /** Move someone to another seat, swapping with whoever has it. This is how partners are chosen. */
  takeSeat(from: Color, to: Color) {
    if (this.isPublic) throw new RequestError('NOT_ALLOWED');
    if (this.game) throw new RequestError('STARTED');
    if (from === to) return;
    const seat = this.seats.get(from)!;
    const other = this.seats.get(to);
    if (other?.bot === null && from !== this.host) throw new RequestError('NOT_HOST');
    seat.color = to;
    this.seats.set(to, seat);
    if (other) {
      other.color = from;
      this.seats.set(from, other);
    } else this.seats.delete(from);
    if (this.host === from) this.host = to;
    this.hooks.onSwapped(from, to);
    this.changed();
  }

  start(by: Color) {
    this.requireHost(by);
    if (this.game && this.game.phase !== 'over') throw new RequestError('STARTED');
    if (this.seats.size < 2) throw new RequestError('NEED_PLAYERS');
    this.begin();
  }

  private begin() {
    if (this.rules.teams) {
      // Two against two needs everyone, so bots take the seats left over.
      for (const color of COLORS) if (!this.seats.has(color)) this.seatBot(color, 'medium');
    }
    for (const seat of this.seats.values()) {
      clearTimeout(seat.lobbyTimer);
      seat.away = false;
      seat.handedOver = false;
      seat.missed = 0;
    }
    this.game = createGame([...this.seats.keys()], this.rules);
    this.deal = Math.floor(Math.random() * 100_000);
    this.seq++;
    this.deadline = Date.now() + this.config.turnMs;
    this.schedule();
    this.changed();
  }

  toLobby(by: Color) {
    this.requireHost(by);
    if (this.game?.phase !== 'over') throw new RequestError('NOT_ALLOWED');
    this.game = null;
    this.seq++;
    this.sendViewersAway();
    for (const seat of this.people()) {
      seat.away = false;
      if (!seat.connected) this.freeSeatLater(seat);
    }
    this.changed();
  }

  /** Play a person's request, after checking that it is theirs to make. */
  play(by: Color, seq: number, action: { kind: 'roll' } | { kind: 'move'; token: number }) {
    const { game } = this;
    if (!game || game.current !== by || seq !== this.seq) throw new RequestError('NOT_ALLOWED');
    const seat = this.seats.get(by)!;
    // Once time is up the bot finishes this step, or a player could stall forever.
    if (seat.away || Date.now() >= this.deadline) throw new RequestError('NOT_ALLOWED');
    try {
      this.act(action.kind === 'roll' ? { kind: 'roll', value: this.hooks.rollDie(game) } : action);
      // Only rolls count, because the app moves a lone token without the player's help.
      if (action.kind === 'roll') seat.missed = 0;
    } catch (error) {
      if (error instanceof RuleError) throw new RequestError('NOT_ALLOWED');
      throw error;
    }
  }

  /** Let a bot play for someone at once, because they asked. */
  handOver(color: Color) {
    if (!this.game || this.game.phase === 'over') throw new RequestError('NOT_ALLOWED');
    const seat = this.seats.get(color)!;
    if (seat.handedOver) return;
    seat.away = true;
    seat.handedOver = true;
    if (this.game.current === color) this.schedule();
    this.changed();
  }

  back(color: Color) {
    const seat = this.seats.get(color)!;
    if (!seat.away) return;
    seat.away = false;
    seat.handedOver = false;
    seat.missed = 0;
    this.schedule();
    this.changed();
  }

  setConnected(color: Color, connected: boolean) {
    const seat = this.seats.get(color);
    if (!seat || seat.bot !== null) return;
    seat.connected = connected;
    if (connected) {
      seat.away = seat.handedOver;
      seat.missed = 0;
      clearTimeout(seat.lobbyTimer);
    } else if (!this.game) {
      this.freeSeatLater(seat);
    }
    if (this.game?.current === color) this.schedule();
    this.changed();
  }

  /** Give up a seat for good. During a game a bot plays on in its place. */
  leave(color: Color) {
    const seat = this.seats.get(color);
    if (!seat) return;
    clearTimeout(seat.lobbyTimer);
    if (this.game && this.game.phase !== 'over') {
      seat.bot = 'medium';
      seat.connected = true;
      seat.away = false;
    } else {
      this.seats.delete(color);
    }
    const next = this.people().find((s) => s.connected) ?? this.people()[0];
    if (!next) {
      this.close();
      return;
    }
    if (this.host === color) this.host = next.color;
    if (this.game?.current === color) this.schedule();
    this.changed();
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    clearTimeout(this.turnTimer);
    clearTimeout(this.emptyTimer);
    clearTimeout(this.startTimer);
    for (const seat of this.seats.values()) clearTimeout(seat.lobbyTimer);
    this.sendViewersAway();
    this.hooks.onClosed();
  }

  private freeSeatLater(seat: Seat) {
    clearTimeout(seat.lobbyTimer);
    seat.lobbyTimer = setTimeout(() => {
      this.leave(seat.color);
      this.hooks.onRemoved(seat.color);
    }, this.isPublic ? this.config.quickGraceMs : this.config.lobbyGraceMs);
  }

  private people(): Seat[] {
    return [...this.seats.values()].filter((s) => s.bot === null);
  }

  private requireHost(color: Color) {
    // Strangers should not be able to run each other's game.
    if (this.isPublic) throw new RequestError('NOT_ALLOWED');
    if (color !== this.host) throw new RequestError('NOT_HOST');
  }

  private changed() {
    if (this.people().some((s) => s.connected)) {
      clearTimeout(this.emptyTimer);
      this.emptyTimer = undefined;
    } else {
      this.emptyTimer ??= setTimeout(() => this.close(), this.config.emptyRoomMs);
    }
    if (this.isPublic) this.updateCountdown();
    this.hooks.onState(this.view());
  }

  /** Run the countdown while a public room has at least two people connected. */
  private updateCountdown() {
    const present = this.people().filter((s) => s.connected).length;
    if (this.game || present < 2) {
      clearTimeout(this.startTimer);
      this.startAt = null;
      return;
    }
    const full = present === SEAT_ORDER.length;
    const startAt = Date.now() + (full ? FULL_ROOM_MS : this.config.quickStartMs);
    if (this.startAt !== null && this.startAt <= startAt) return;
    this.startAt = startAt;
    clearTimeout(this.startTimer);
    this.startTimer = setTimeout(() => {
      for (const seat of this.people().filter((s) => !s.connected)) {
        clearTimeout(seat.lobbyTimer);
        this.seats.delete(seat.color);
        this.hooks.onRemoved(seat.color);
      }
      this.begin();
    }, startAt - Date.now());
  }

  private turnMs(): number | null {
    if (!this.game || this.game.phase === 'over') return null;
    const seat = this.seats.get(this.game.current)!;
    if (seat.bot !== null || seat.away) return null;
    return Math.max(0, this.deadline - Date.now());
  }

  private act(action: Action) {
    const game = this.game!;
    const result =
      action.kind === 'roll' ? applyRoll(game, action.value) : applyMove(game, action.token);
    this.game = result.state;
    this.seq++;
    const animation = animationMs(result.events) * this.config.pace;
    this.deadline = Date.now() + animation + this.config.turnMs;
    this.schedule(animation);
    this.hooks.onUpdate({
      seq: this.seq,
      action,
      game: this.game,
      turnMs: this.turnMs(),
    });
  }

  /** Set the timer for whatever happens next if the current player does nothing. */
  private schedule(animation = 0) {
    clearTimeout(this.turnTimer);
    if (!this.game || this.game.phase === 'over') return;
    const seat = this.seats.get(this.game.current)!;
    const now = Date.now();

    if (seat.bot !== null || seat.away || now >= this.deadline) {
      const delay = animation + BOT_PAUSE_MS * this.config.pace;
      this.turnTimer = setTimeout(() => this.playBot(seat), delay);
      return;
    }
    const left = this.deadline - now;
    const wait = seat.connected ? left : Math.min(left, animation + this.config.offlineTurnMs);
    this.turnTimer = setTimeout(() => {
      // Play this one step for them. They only lose control if they seem to have gone.
      seat.missed++;
      if (!seat.connected || seat.missed >= MOST_MISSED) {
        seat.away = true;
        this.changed();
      }
      this.playBot(seat);
    }, wait);
  }

  private playBot(seat: Seat) {
    const game = this.game!;
    if (game.phase === 'roll') this.act({ kind: 'roll', value: this.hooks.rollDie(game) });
    else {
      const token = chooseMove(game, seat.bot ?? 'medium', { limits: BOT_LIMITS });
      this.act({ kind: 'move', token });
    }
  }
}
