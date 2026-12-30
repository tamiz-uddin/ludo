import { chooseMove, onlineBotLimits } from '@ludo/ai';
import type { Level } from '@ludo/ai';
import { BOARDS, COLORS, RuleError, applyMove, applyRoll, createGame, legalMoves } from '@ludo/engine';
import type { BoardSize, Color, GameState, Rules } from '@ludo/engine';
import { animationMs, containsAbuse, isReservedName, maskAbuse, randomName } from '@ludo/protocol';
import type {
  Action,
  ChatMessage,
  ChatReaction,
  ChatSystemMessage,
  GameUpdate,
  LiveMatch,
  OpenRoom,
  PhotoPreference,
  Reaction,
  RoomSummary,
  RoomView,
} from '@ludo/protocol';
import type { Config } from './config.ts';
import { RequestError } from './errors.ts';
import type { Outcome } from './leaderboard.ts';

/** Seats fill in this order, so two players sit opposite each other. */
const SEAT_ORDER: Readonly<Record<BoardSize, readonly Color[]>> = {
  4: ['red', 'yellow', 'green', 'blue'],
  6: ['red', 'blue', 'green', 'yellow', 'pink', 'purple'],
};

/** Six seats take longer to fill than four, so a quick match for six waits this much longer. */
const SIX_WAIT = 3;

/** Pause before a bot acts, on top of the animation. */
const BOT_PAUSE_MS = 500;

/** Pause once a quick match is full, so the last player sees who is there. */
const FULL_ROOM_MS = 1500;

/** A bot takes over from someone who misses this many turns in a row. */
const MOST_MISSED = 3;

/** Viewers allowed in one room, since every change is sent to each of them. */
const MOST_VIEWERS = 50;

/** Messages kept for people who come in later. */
const MOST_MESSAGES = 50;

/** Fewer rolls than this and a match does not count for the leaderboard. */
const FEWEST_ROLLS_TO_COUNT = 20;

/** Bot search budgets live in @ludo/ai (onlineBotLimits): shallow, since every room shares one thread. */

interface Seat {
  color: Color;
  readonly name: string;
  /** Whose photos appear in this seat's yard. */
  readonly photos: PhotoPreference;
  /** The id their results are saved under, if they have one. */
  readonly player: string | undefined;
  bot: Level | null;
  connected: boolean;
  away: boolean;
  /** They asked for the bot themselves, so only they end it. A dropped connection does not. */
  handedOver: boolean;
  /** Turns in a row that ran out of time. */
  missed: number;
  /** Muted in chat after reports, for the rest of the room. */
  chatMuted: boolean;
  lobbyTimer: NodeJS.Timeout | undefined;
}

export interface RoomHooks {
  rollDie: (game: GameState) => number;
  onState: (view: RoomView) => void;
  onUpdate: (update: GameUpdate) => void;
  onMessage: (message: ChatMessage) => void;
  onReaction: (reaction: ChatReaction) => void;
  /** Two seats changed places in the lobby. Called before the new state is sent. */
  onSwapped: (a: Color, b: Color) => void;
  /** Someone lost their seat without asking to leave. */
  onRemoved: (color: Color) => void;
  /** Someone won. Says how everyone who began the match did, apart from bots. */
  onWon: (outcomes: Outcome[]) => void;
  /** The match being watched is gone, so viewers should be sent away. */
  onViewersDone: () => void;
  /** The room is finished with and should be forgotten. */
  onClosed: () => void;
  /** A notice from the server, such as a chat mute after reports. */
  onSystemMessage?: (message: ChatSystemMessage) => void;
}

export type RoomConfig = Pick<
  Config,
  | 'turnMs'
  | 'offlineTurnMs'
  | 'lobbyGraceMs'
  | 'quickStartMs'
  | 'quickGraceMs'
  | 'emptyRoomMs'
  | 'pauseMs'
  | 'maxPauses'
  | 'pauseCooldownMs'
  | 'lobbyIdleMs'
  | 'maxRoomMs'
  | 'hostTransferMs'
  | 'pace'
>;

export interface RoomOptions {
  board?: BoardSize;
  /** A quick match between strangers. */
  isPublic?: boolean;
  listed?: boolean;
}

/** One table: its seats, its game and its clock. Knows nothing about sockets. */
export class Room {
  readonly code: string;
  private readonly isPublic: boolean;
  private readonly board: BoardSize;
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
  /** The people who began this match, until it is won. Leaving does not take them off. */
  private contestants: Seat[] = [];
  /** When the current player runs out of time. */
  private deadline = 0;
  private turnTimer: NodeJS.Timeout | undefined;
  /** When a public room starts, or null while it needs more players. */
  private startAt: number | null = null;
  private startTimer: NodeJS.Timeout | undefined;
  private emptyTimer: NodeJS.Timeout | undefined;
  /** When a paused game carries on by itself, or null when it is not paused. */
  private pausedUntil: number | null = null;
  private pauseTimer: NodeJS.Timeout | undefined;
  private messages: ChatMessage[] = [];
  private lastMessage = 0;
  private closed = false;
  private listed: boolean;
  /** Who has reported each seat's chat, by the reported seat's colour. */
  private readonly reports = new Map<Color, Set<Color>>();
  private pausesUsed = 0;
  private pauseEndedAt = 0;
  private hostTimer: NodeJS.Timeout | undefined;
  private idleTimer: NodeJS.Timeout | undefined;
  private lifetimeTimer: NodeJS.Timeout | undefined;

  constructor(
    code: string,
    rules: Rules,
    config: RoomConfig,
    hooks: RoomHooks,
    { board = 4, isPublic = false, listed = isPublic }: RoomOptions = {},
  ) {
    this.code = code;
    this.isPublic = isPublic;
    this.board = board;
    this.listed = listed;
    this.rules = rules;
    this.config = config;
    this.hooks = hooks;
    // However busy it is, a room does not live forever. 0 means no limit.
    if (config.maxRoomMs > 0) {
      this.lifetimeTimer = this.later(() => this.close(), config.maxRoomMs);
    }
    this.touch();
  }

  /**
   * A timer that cannot take the process down: one room's failure is logged
   * and contained, and every other room carries on.
   */
  private later(run: () => void, ms: number): NodeJS.Timeout {
    const timer = setTimeout(() => {
      try {
        run();
      } catch (error) {
        console.error(
          JSON.stringify({ event: 'room_timer_error', code: this.code, error: String(error) }),
        );
      }
    }, ms);
    timer.unref?.();
    return timer;
  }

  /** Something happened here, so an idle lobby gets its full time again. */
  private touch() {
    clearTimeout(this.idleTimer);
    this.idleTimer = undefined;
    if (this.closed || this.game || this.config.lobbyIdleMs <= 0) return;
    this.idleTimer = this.later(() => {
      if (!this.game) this.close();
    }, this.config.lobbyIdleMs);
  }

  get isClosed(): boolean {
    return this.closed;
  }

  get viewerCount(): number {
    return this.viewers.size;
  }

  view(): RoomView {
    return {
      code: this.code,
      host: this.host,
      isPublic: this.isPublic,
      listed: this.listed,
      startMs: this.startAt === null ? null : Math.max(0, this.startAt - Date.now()),
      board: this.board,
      rules: this.rules,
      seats: this.colors.flatMap((c) => this.seats.get(c) ?? []).map(
        ({ color, name, photos, bot, connected, away }) => ({
          color,
          name,
          photos,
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
      pauseMs: this.pausedUntil === null ? null : Math.max(0, this.pausedUntil - Date.now()),
    };
  }

  private get colors(): readonly Color[] {
    return BOARDS[this.board].colors;
  }

  /** Whether a quick match of this kind can add someone here. */
  isGathering(teams: boolean, board: BoardSize = 4, tokensToFinish?: number): boolean {
    const tokens = tokensToFinish ?? (board === 6 ? 2 : 4);
    return (
      this.isPublic &&
      this.rules.teams === teams &&
      this.board === board &&
      this.rules.tokensToFinish === tokens &&
      this.hasSpace
    );
  }

  /** What someone with the code sees before deciding to join. */
  summary(): RoomSummary {
    return {
      code: this.code,
      hostName: this.seats.get(this.host)?.name ?? '',
      board: this.board,
      teams: this.rules.teams,
      rules: this.rules,
      listed: this.listed,
      phase: !this.game ? 'lobby' : this.game.phase === 'over' ? 'over' : 'playing',
      seatsTaken: this.seats.size,
      seatsTotal: this.board,
    };
  }

  private get hasSpace(): boolean {
    return !this.game && !this.closed && this.seats.size < this.board;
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
      board: this.board,
      teams: this.rules.teams,
      taken: this.colors.filter((c) => this.seats.has(c)),
    };
  }

  /** What strangers see of the match here, or null if there is none for them to watch. */
  liveMatch(): LiveMatch | null {
    if (!this.listed || this.closed || !this.game || this.game.phase === 'over') return null;
    if (!this.people().some((s) => s.connected)) return null;
    return {
      code: this.code,
      players: this.colors.flatMap((c) => this.seats.get(c) ?? []).map(({ color, name }) => ({
        color,
        name,
      })),
      board: this.board,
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

  /** What was said lately. It lives only here, and goes when the room does. */
  get history(): readonly ChatMessage[] {
    return this.messages;
  }

  say(by: Color, text: string) {
    const seat = this.seats.get(by);
    if (!seat || seat.bot !== null) throw new RequestError('NOT_IN_ROOM');
    if (seat.chatMuted) throw new RequestError('NOT_ALLOWED');
    this.touch();
    // Abusive words are starred out everywhere, private rooms included: the
    // simpler rule is the safer one, and nobody has to wonder which room they
    // are in before speaking.
    const message = { id: ++this.lastMessage, color: by, name: seat.name, text: maskAbuse(text) };
    this.messages = [...this.messages, message].slice(-MOST_MESSAGES);
    this.hooks.onMessage(message);
  }

  react(by: Color, reaction: Reaction) {
    const seat = this.seats.get(by);
    if (!seat || seat.bot !== null) throw new RequestError('NOT_IN_ROOM');
    if (seat.chatMuted) throw new RequestError('NOT_ALLOWED');
    this.touch();
    this.hooks.onReaction({ id: ++this.lastMessage, color: by, name: seat.name, reaction });
  }

  /**
   * Report a seat's chat. Two different reporters mute it for the rest of the
   * room; in a hosted room the host's report alone is enough. Reporting
   * yourself, a bot, or an empty seat does nothing.
   */
  report(by: Color, color: Color) {
    const target = this.seats.get(color);
    if (!target || target.bot !== null || by === color) throw new RequestError('NOT_ALLOWED');
    this.touch();
    if (target.chatMuted) return;
    let reporters = this.reports.get(color);
    if (!reporters) this.reports.set(color, (reporters = new Set()));
    reporters.add(by);
    const hostAlone = !this.isPublic && by === this.host;
    if (!hostAlone && reporters.size < 2) return;
    target.chatMuted = true;
    this.hooks.onSystemMessage?.({
      id: ++this.lastMessage,
      text: `${target.name} has been muted in chat after being reported.`,
    });
  }

  isConnected(color: Color): boolean {
    return this.seats.get(color)?.connected ?? false;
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
  join(name: string, photos: PhotoPreference = 'actresses', player?: string): Color {
    if (containsAbuse(name) || isReservedName(name)) throw new RequestError('INVALID');
    if (this.game) throw new RequestError('STARTED');
    const color = SEAT_ORDER[this.board].find((c) => !this.seats.has(c));
    if (!color) throw new RequestError('FULL');
    if (this.people().length === 0) this.host = color;
    this.seats.set(color, {
      color,
      name,
      photos,
      player,
      bot: null,
      connected: true,
      away: false,
      handedOver: false,
      missed: 0,
      chatMuted: false,
      lobbyTimer: undefined,
    });
    this.changed();
    return color;
  }

  setBot(by: Color, color: Color, level: Level | null) {
    this.requireHost(by);
    if (this.game) throw new RequestError('STARTED');
    if (!this.colors.includes(color)) throw new RequestError('NOT_ALLOWED');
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
      photos: seat?.photos ?? (Math.random() < 0.5 ? 'actresses' : 'actors'),
      player: undefined,
      bot: level,
      connected: true,
      away: false,
      handedOver: false,
      missed: 0,
      chatMuted: seat?.chatMuted ?? false,
      lobbyTimer: undefined,
    });
  }

  /** Move someone to another seat, swapping with whoever has it. This is how partners are chosen. */
  takeSeat(from: Color, to: Color) {
    if (this.isPublic || !this.colors.includes(to)) throw new RequestError('NOT_ALLOWED');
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

  /**
   * Stop the game for everyone, or carry on. A game may be paused only so
   * many times, for so long each, with a rest between pauses, so pausing
   * cannot be used to stall a match indefinitely.
   */
  setPaused(by: Color, paused: boolean) {
    this.requireHost(by);
    if (!this.game || this.game.phase === 'over') throw new RequestError('NOT_ALLOWED');
    if (paused === (this.pausedUntil !== null)) return;
    if (!paused) {
      this.resume();
      return;
    }
    if (this.pausesUsed >= this.config.maxPauses) throw new RequestError('NOT_ALLOWED');
    if (
      this.pausesUsed > 0 &&
      Date.now() - this.pauseEndedAt < this.config.pauseCooldownMs
    ) {
      throw new RequestError('NOT_ALLOWED');
    }
    this.pausesUsed++;
    clearTimeout(this.turnTimer);
    this.pausedUntil = Date.now() + this.config.pauseMs;
    this.pauseTimer = this.later(() => this.resume(), this.config.pauseMs);
    this.changed();
  }

  private resume() {
    clearTimeout(this.pauseTimer);
    if (this.pausedUntil !== null) this.pauseEndedAt = Date.now();
    this.pausedUntil = null;
    // A whole turn again, since nobody sits ready while the game is paused.
    this.deadline = Date.now() + this.config.turnMs;
    this.schedule();
    this.changed();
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
    this.contestants = this.people();
    this.pausesUsed = 0;
    this.pauseEndedAt = 0;
    clearTimeout(this.idleTimer);
    this.idleTimer = undefined;
    this.game = createGame([...this.seats.keys()], this.rules, this.board);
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
    this.touch();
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
    if (!game || game.current !== by || seq !== this.seq || this.pausedUntil !== null) throw new RequestError('NOT_ALLOWED');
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
      // Coming back does not take the host role back from whoever took over.
      if (this.host === color) {
        clearTimeout(this.hostTimer);
        this.hostTimer = undefined;
      }
    } else {
      if (!this.game) this.freeSeatLater(seat);
      if (this.host === color && !this.isPublic) this.hostGone();
    }
    if (this.game?.current === color) this.schedule();
    this.changed();
  }

  /**
   * The host has gone. In the lobby, or once the game is over, someone
   * present takes over at once so the room is never stranded; mid-game the
   * host keeps the role for a while in case they are only reconnecting.
   */
  private hostGone() {
    if (!this.game || this.game.phase === 'over') {
      this.transferHost();
      return;
    }
    clearTimeout(this.hostTimer);
    this.hostTimer = this.later(() => {
      this.hostTimer = undefined;
      const host = this.seats.get(this.host);
      if (host && !host.connected && host.bot === null) this.transferHost();
    }, this.config.hostTransferMs);
  }

  /** Hand the host role to the first connected person who is not the host. */
  private transferHost() {
    const next = this.colors
      .flatMap((c) => this.seats.get(c) ?? [])
      .find((s) => s.bot === null && s.connected && s.color !== this.host);
    if (!next) return;
    this.host = next.color;
    clearTimeout(this.hostTimer);
    this.hostTimer = undefined;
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
    if (this.host === color) {
      this.host = next.color;
      clearTimeout(this.hostTimer);
      this.hostTimer = undefined;
    }
    if (this.game?.current === color) this.schedule();
    this.changed();
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    clearTimeout(this.turnTimer);
    clearTimeout(this.emptyTimer);
    clearTimeout(this.startTimer);
    clearTimeout(this.pauseTimer);
    clearTimeout(this.hostTimer);
    clearTimeout(this.idleTimer);
    clearTimeout(this.lifetimeTimer);
    for (const seat of this.seats.values()) clearTimeout(seat.lobbyTimer);
    this.sendViewersAway();
    this.hooks.onClosed();
  }

  private freeSeatLater(seat: Seat) {
    clearTimeout(seat.lobbyTimer);
    seat.lobbyTimer = this.later(() => {
      // They may have come back, moved seat, or already gone.
      if (this.seats.get(seat.color) !== seat || seat.connected || seat.bot !== null) return;
      const { color } = seat;
      this.leave(color);
      this.hooks.onRemoved(color);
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
      this.emptyTimer ??= this.later(() => this.close(), this.config.emptyRoomMs);
    }
    this.touch();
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
    const wait = this.config.quickStartMs * (this.board === 6 ? SIX_WAIT : 1);
    const startAt = Date.now() + (present === this.board ? FULL_ROOM_MS : wait);
    if (this.startAt !== null && this.startAt <= startAt) return;
    this.startAt = startAt;
    clearTimeout(this.startTimer);
    this.startTimer = this.later(() => {
      if (this.closed || this.game) return;
      for (const seat of this.people().filter((s) => !s.connected)) {
        clearTimeout(seat.lobbyTimer);
        this.seats.delete(seat.color);
        this.hooks.onRemoved(seat.color);
      }
      // Everyone may have gone while the countdown ran.
      if (this.people().length === 0) {
        this.close();
        return;
      }
      this.begin();
    }, startAt - Date.now());
  }

  private turnMs(): number | null {
    if (!this.game || this.game.phase === 'over' || this.pausedUntil !== null) return null;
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
    this.reportWin();
    const animation = animationMs(result.events, this.board) * this.config.pace;
    this.deadline = Date.now() + animation + this.config.turnMs;
    this.schedule(animation);
    this.hooks.onUpdate({
      seq: this.seq,
      action,
      game: this.game,
      turnMs: this.turnMs(),
    });
  }

  /**
   * Report the result as soon as there is a winner, because people often leave before the other
   * places are decided. A win only counts for someone who was still playing for themselves.
   */
  private reportWin() {
    const { ranking, phase, rules, rolls } = this.game!;
    const winners = rules.teams ? (phase === 'over' ? ranking.slice(0, 2) : []) : ranking.slice(0, 1);
    if (winners.length === 0 || this.contestants.length === 0) return;
    const contestants = this.contestants;
    this.contestants = [];
    // A match only counts when it was a real contest between identified
    // people: at least two different identified humans began it, every human
    // who began it is identified, a winner was still playing for themselves,
    // and enough rolls were made that it was not arranged in a few moves.
    const identified = new Set(
      contestants.flatMap(({ player }) => (player === undefined ? [] : [player])),
    );
    const totalRolls = Object.values(rolls).reduce((sum, n) => sum + n, 0);
    // A winner still playing for themselves counts, and so does a seat a bot
    // took over because its person left: that person is beaten, nobody is
    // credited with the win, and the other contestants' losses stand. A
    // winner who handed their turns to a bot and stayed does not count.
    const genuineWinner = contestants.some(
      ({ color, bot, away, player }) =>
        winners.includes(color) && player !== undefined && (bot !== null || !away),
    );
    if (
      identified.size < 2 ||
      contestants.some(({ player }) => player === undefined) ||
      !genuineWinner ||
      totalRolls < FEWEST_ROLLS_TO_COUNT
    ) {
      return;
    }
    const outcomes = contestants.map(({ player, name, color, bot, away }) => ({
      player: player!,
      name,
      won: winners.includes(color) && bot === null && !away,
    }));
    try {
      this.hooks.onWon(outcomes);
    } catch (error) {
      console.error(
        JSON.stringify({ event: 'leaderboard_record_error', code: this.code, error: String(error) }),
      );
    }
  }

  /** Set the timer for whatever happens next if the current player does nothing. */
  private schedule(animation = 0) {
    clearTimeout(this.turnTimer);
    if (!this.game || this.game.phase === 'over' || this.pausedUntil !== null) return;
    const seat = this.seats.get(this.game.current)!;
    const now = Date.now();

    if (seat.bot !== null || seat.away || now >= this.deadline) {
      const delay = animation + BOT_PAUSE_MS * this.config.pace;
      this.turnTimer = this.later(() => this.playBot(seat), delay);
      return;
    }
    const left = this.deadline - now;
    const wait = seat.connected ? left : Math.min(left, animation + this.config.offlineTurnMs);
    this.turnTimer = this.later(() => {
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
    const game = this.game;
    if (!game || game.phase === 'over' || this.closed) return;
    try {
      if (game.phase === 'roll') this.act({ kind: 'roll', value: this.hooks.rollDie(game) });
      else {
        const level = seat.bot ?? 'medium';
        const token = chooseMove(game, level, { limits: onlineBotLimits(level, game.board) });
        this.act({ kind: 'move', token });
      }
    } catch (error) {
      // A bot failure must not take the room, let alone the process, down.
      // Fall back to any legal move so the game can carry on.
      console.error(
        JSON.stringify({ event: 'bot_error', code: this.code, error: String(error) }),
      );
      try {
        if (this.game && this.game.phase === 'move') {
          const [move] = legalMoves(this.game);
          if (move) this.act({ kind: 'move', token: move.token });
        } else if (this.game && this.game.phase === 'roll') {
          this.act({ kind: 'roll', value: 1 });
        }
      } catch (fallbackError) {
        console.error(
          JSON.stringify({
            event: 'bot_fallback_error',
            code: this.code,
            error: String(fallbackError),
          }),
        );
      }
    }
  }
}
