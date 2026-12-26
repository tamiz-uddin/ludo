import type { Level } from '@ludo/ai';
import { perColor } from '@ludo/engine';
import type { BoardSize, Color, Rules } from '@ludo/engine';
import { PROTOCOL_VERSION } from '@ludo/protocol';
import type {
  ClientEvents,
  ErrorCode,
  PhotoPreference,
  Leaders,
  Period,
  Reaction,
  Reply,
  RequestInput,
  RequestName,
  ResponseData,
  RoomList,
  RoomSummary,
  RoomView,
  ServerEvents,
  Session,
} from '@ludo/protocol';
import type { Socket } from 'socket.io-client';
import { create } from 'zustand';
import { useChat } from './chat.ts';
import { dropSeat, heldSeat, holdSeat } from './heldSeat.ts';
import { PLAYER_STYLE } from './players.ts';
import type { PhotoPrefs, Seats } from './players.ts';
import { playerId } from './profile.ts';
import { DEFAULT_PHOTO_PREFS, normalizePhotoPrefs, useGame } from './store.ts';

type GameSocket = Socket<ServerEvents, ClientEvents>;
type Failure = ErrorCode | 'OFFLINE';

/** Kept per tab, so a refresh returns to the same seat. `heldSeat` is for when the tab closes. */
const SESSION_KEY = 'ludo.session';
/** The code of the room this tab is watching. */
const WATCH_KEY = 'ludo.watching';
const TIMEOUT_MS = 8000;

const FAILURE_TEXT: Record<Failure, string> = {
  INVALID: 'Check your name and the room code, then try again.',
  NOT_FOUND: "There's no room with that code.",
  FULL: 'That room is full.',
  STARTED: 'That game has already started.',
  NOT_PLAYING: 'No match is being played in that room right now.',
  NOT_IN_ROOM: "You're no longer in that room.",
  NOT_HOST: 'Only the host can do that.',
  NEED_PLAYERS: 'You need at least two players.',
  NOT_ALLOWED: "That isn't possible right now.",
  RATE_LIMITED: 'Too many tries. Wait a minute, then try again.',
  SERVER_BUSY: 'The server is full. Try again later.',
  INTERNAL: 'Something went wrong on the server. Try again.',
  OFFLINE: "Can't reach the game server. Check your connection and try again.",
};

interface OnlineStore {
  room: RoomView | null;
  /** This player's colour, or null when watching or not in a room. */
  me: Color | null;
  watching: boolean;
  connected: boolean;
  /** Waiting on a request made from a menu. */
  busy: boolean;
  /** Something the player should know, such as why joining failed. */
  notice: string;
  /** A room that could not be joined because its match is on, but can be watched. */
  watchable: string | null;
  /** The code of a room where this browser still has a seat, for the menu to offer. */
  held: string | null;
  /** When the current turn runs out, by this device's clock. */
  turnEndsAt: number | null;
  /** When a quick match starts, by this device's clock. */
  startsAt: number | null;
  /** When a paused game carries on by itself, by this device's clock. Null when it is not paused. */
  pausedUntil: number | null;
  create: (
    name: string,
    photos: PhotoPreference,
    rules: Rules,
    options: { board: BoardSize; listed: boolean },
  ) => Promise<void>;
  join: (code: string, name: string, photos: PhotoPreference) => Promise<void>;
  /** Play with strangers. */
  quick: (
    name: string,
    photos: PhotoPreference,
    kind: { board: BoardSize; teams: boolean; tokensToFinish?: Rules['tokensToFinish'] },
  ) => Promise<void>;
  /** Watch a match without playing. */
  watch: (code: string) => Promise<void>;
  /**
   * Go back to the seat or match this tab already had, or the seat this browser had before it was
   * closed. `invite` is the room code in the page's link, if any.
   */
  restore: (invite: string) => void;
  /** Take the seat in `held`. */
  rejoin: () => void;
  /** Stop offering it for now. The seat stays theirs. */
  dismissHeld: () => void;
  leave: () => void;
  /** Let strangers find this room, or hide it. */
  setListed: (listed: boolean) => void;
  setBot: (color: Color, level: Level | null) => void;
  /** Move to another seat in the lobby, swapping with whoever has it. */
  takeSeat: (color: Color) => void;
  start: () => void;
  toLobby: () => void;
  /** Stop the game for everyone, or carry on. Only the host can. */
  setPaused: (paused: boolean) => void;
  /** Let a bot play this player's turns until `back`. */
  handOver: () => void;
  back: () => void;
  /** Say something to the room. Gives what went wrong, or an empty string. */
  say: (text: string) => Promise<string>;
  react: (reaction: Reaction) => Promise<string>;
  /** Report the player in a seat to the server. */
  report: (color: Color) => Promise<void>;
  /** Delete this browser's leaderboard entry. */
  deleteLeaderboard: () => Promise<void>;
  /** What a room code leads to, or null if there is no such room or it cannot be reached. */
  roomSummary: (code: string) => Promise<RoomSummary | null>;
}

let socket: GameSocket | null = null;

async function getSocket(): Promise<GameSocket> {
  const { io } = await import('socket.io-client');
  if (socket) return socket;
  const created: GameSocket = io({
    transports: ['websocket'],
    reconnectionDelayMax: 4000,
  });
  socket = created;

  created.on('connect', () => {
    const token = sessionStorage.getItem(SESSION_KEY);
    const code = sessionStorage.getItem(WATCH_KEY);
    if (token) void resume(token);
    else if (code) void watchAgain(code);
  });
  created.on('disconnect', () => {
    useOnline.setState({ connected: false });
    refresh();
  });
  created.on('room:state', (room) => {
    if (isInRoom()) showRoom(room);
  });
  created.on('game:update', (update) => {
    const { room } = useOnline.getState();
    if (!room || !isInRoom()) return;
    useOnline.setState({
      room: { ...room, game: update.game, seq: update.seq },
      turnEndsAt: endsAt(update.turnMs),
    });
    useGame.getState().receive(update);
  });
  created.on('session:seat', (me) => useOnline.setState({ me }));
  created.on('session:replaced', () => {
    // The other tab has the seat now, so the browser should go on holding it.
    sessionStorage.removeItem(SESSION_KEY);
    forget('This seat was opened in another tab.');
  });
  created.on('chat:history', (messages) => useChat.getState().load(messages));
  created.on('chat:message', (message) => {
    if (isInRoom()) useChat.getState().hear(message, message.color === useOnline.getState().me);
  });
  created.on('chat:reaction', (reaction) => {
    if (isInRoom()) useChat.getState().see(reaction);
  });
  created.on('watch:ended', () => {
    if (useOnline.getState().watching) forget(MATCH_OVER);
  });
  // The seat was taken away (expired, room closed, server stopping): it is gone, so do not
  // offer it back. Clear the held seat and go home with a notice.
  created.on('room:removed', () => forget('You were removed from that room.'));
  created.on('chat:system', (message) => {
    if (isInRoom()) useOnline.setState({ notice: message.text });
  });
  created.on('server:draining', () => {
    useOnline.setState({
      notice: 'The server is restarting soon. Finish this game; new rooms are paused.',
    });
  });
  return created;
}

const MATCH_OVER = 'That match is over.';

/** Whether this tab is playing or watching, as opposed to still at the menu. */
function isInRoom(): boolean {
  const { me, watching } = useOnline.getState();
  return me !== null || watching;
}

async function request<K extends RequestName>(
  event: K,
  data: RequestInput<K>,
): Promise<{ ok: true; data: ResponseData<K> } | { ok: false; error: Failure }> {
  try {
    const target = (await getSocket()).timeout(TIMEOUT_MS);
    const send = target.emitWithAck as unknown as (
      e: K,
      d: RequestInput<K>,
    ) => Promise<Reply<ResponseData<K>>>;
    return await send.call(target, event, { v: PROTOCOL_VERSION, ...data });
  } catch {
    return { ok: false, error: 'OFFLINE' };
  }
}

/** Report the player in a seat to the server. */
export async function report(color: Color): Promise<void> {
  await request('chat:report', { color });
}

/** Delete this browser's leaderboard entry. */
export async function deleteLeaderboard(): Promise<void> {
  await request('leaders:delete', { player: playerId() });
}

/** What a room code leads to, or null if there is no such room or it cannot be reached. */
export async function roomSummary(code: string): Promise<RoomSummary | null> {
  const reply = await request('room:summary', { code });
  return reply.ok ? reply.data : null;
}

const endsAt = (turnMs: number | null) => (turnMs === null ? null : Date.now() + turnMs);

/** Pass the room on to the board. */
function refresh() {
  const { room, me, connected } = useOnline.getState();
  if (!isInRoom()) return;
  if (!room?.game) {
    if (useGame.getState().remote) useGame.getState().leave();
    return;
  }
  const names = perColor((c) => PLAYER_STYLE[c].label);
  const seats: Seats = {};
  const sent: Partial<Record<Color, unknown>> = {};
  for (const seat of room.seats) {
    names[seat.color] = seat.name;
    sent[seat.color] = seat.photos;
    seats[seat.color] = seat.bot ?? 'person';
  }
  const photoPrefs: PhotoPrefs = normalizePhotoPrefs({ ...DEFAULT_PHOTO_PREFS, ...sent });
  useGame.getState().sync({
    me,
    seq: room.seq,
    game: room.game,
    names,
    seats,
    photoPrefs,
    deal: room.deal,
    inControl:
      me !== null &&
      connected &&
      room.pauseMs === null &&
      !room.seats.find((s) => s.color === me)?.away,
    request: {
      roll: (seq) => request('game:roll', { seq }),
      move: (seq, token) => request('game:move', { seq, token }),
    },
  });
}

function showRoom(room: RoomView) {
  useOnline.setState({
    room,
    turnEndsAt: endsAt(room.turnMs),
    startsAt: endsAt(room.startMs),
    pausedUntil: endsAt(room.pauseMs),
  });
  refresh();
}

function enter({ token, color, room }: Session) {
  sessionStorage.setItem(SESSION_KEY, token);
  holdSeat(token);
  useOnline.setState({ me: color, connected: true, notice: '', held: null });
  showRoom(room);
}

function enterAsViewer(room: RoomView) {
  sessionStorage.setItem(WATCH_KEY, room.code);
  useOnline.setState({ watching: true, connected: true, notice: '' });
  showRoom(room);
}

/** Drop everything about the room and go back to the menu. */
function forget(notice: string) {
  dropSeat(sessionStorage.getItem(SESSION_KEY));
  useChat.getState().clear();
  sessionStorage.removeItem(SESSION_KEY);
  sessionStorage.removeItem(WATCH_KEY);
  socket?.disconnect();
  socket = null;
  if (useGame.getState().remote) useGame.getState().leave();
  useOnline.setState({
    room: null,
    me: null,
    watching: false,
    connected: false,
    busy: false,
    notice,
    watchable: null,
    held: heldSeat() === null ? null : useOnline.getState().held,
    turnEndsAt: null,
    startsAt: null,
    pausedUntil: null,
  });
}

async function resume(token: string) {
  const reply = await request('room:resume', { token });
  if (sessionStorage.getItem(SESSION_KEY) !== token) return; // Left while waiting.
  if (reply.ok) enter(reply.data);
  else if (reply.error === 'NOT_FOUND') forget('That room has closed, or your seat was given up.');
  else {
    useOnline.setState({ notice: FAILURE_TEXT[reply.error] });
    // Still holding a seat, so keep trying. A dropped connection retries by itself.
    if (socket?.connected) setTimeout(() => void resume(token), 5000);
  }
  useOnline.setState({ busy: false });
}

/** How often to look for a seat again while the server cannot be reached. */
const LOOK_AGAIN_MS = 5000;

/**
 * Look for the seat this browser had when it was closed. Goes straight back to it, unless that would
 * take it from another tab or interrupt something. Then the menu offers it.
 */
async function findHeldSeat(invite: string) {
  const token = heldSeat();
  if (token === null) return;
  lookers++;
  const reply = await request('room:peek', { token });
  const isBusy = isInRoom() || useOnline.getState().busy;
  if (reply.ok && !isBusy) {
    const { code, connected } = reply.data;
    const invitedElsewhere = invite !== '' && invite.trim().toUpperCase() !== code;
    useOnline.setState({ held: code });
    if (!connected && !invitedElsewhere && !useGame.getState().game) useOnline.getState().rejoin();
  } else if (!reply.ok && reply.error === 'NOT_FOUND') dropSeat(token);
  else if (!reply.ok && !isBusy) setTimeout(() => void findHeldSeat(invite), LOOK_AGAIN_MS);
  doneLooking();
}

/** Return to a match after a refresh or a lost connection. */
async function watchAgain(code: string) {
  const reply = await request('room:watch', { code });
  if (sessionStorage.getItem(WATCH_KEY) !== code) return; // Left while waiting.
  if (reply.ok) enterAsViewer(reply.data);
  else if (reply.error === 'NOT_FOUND' || reply.error === 'NOT_PLAYING') forget(MATCH_OVER);
  else if (reply.error === 'FULL') forget(TOO_MANY_VIEWERS);
  // A dropped connection retries by itself.
  else if (socket?.connected) setTimeout(() => void watchAgain(code), 5000);
  useOnline.setState({ busy: false });
}

const TOO_MANY_VIEWERS = 'Too many people are watching that match.';

async function openRoom<K extends 'room:create' | 'room:join' | 'room:quick'>(
  event: K,
  data: RequestInput<K>,
) {
  if (useOnline.getState().busy) return;
  useOnline.setState({ busy: true, notice: '', watchable: null });
  const reply = await request(event, { ...data, player: playerId() });
  if (reply.ok) {
    enter(reply.data as Session);
    useOnline.setState({ busy: false });
    return;
  }
  forget(FAILURE_TEXT[reply.error]);
  if (reply.error === 'STARTED' && 'code' in data) useOnline.setState({ watchable: data.code });
}

async function openMatch(code: string) {
  if (useOnline.getState().busy) return;
  useOnline.setState({ busy: true, notice: '', watchable: null });
  const reply = await request('room:watch', { code });
  if (reply.ok) {
    enterAsViewer(reply.data);
    useOnline.setState({ busy: false });
  } else forget(reply.error === 'FULL' ? TOO_MANY_VIEWERS : FAILURE_TEXT[reply.error]);
}

const hasRoomToRestore = () =>
  sessionStorage.getItem(SESSION_KEY) !== null || sessionStorage.getItem(WATCH_KEY) !== null;

/** How often to look for new rooms. */
const LIST_EVERY_MS = 4000;

/**
 * Keep the lists of open rooms and live matches up to date until the returned function is called.
 * `onRooms` gets null while the server cannot be reached.
 */
export function watchRooms(onRooms: (rooms: RoomList | null) => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  lookers++;
  async function look() {
    // Nobody is reading the list in a hidden tab.
    if (!document.hidden) {
      const reply = await request('room:list', {});
      if (stopped) return;
      if (reply.ok || reply.error === 'OFFLINE') onRooms(reply.ok ? reply.data : null);
    }
    timer = setTimeout(() => void look(), LIST_EVERY_MS);
  }
  const lookNow = () => {
    if (document.hidden) return;
    clearTimeout(timer);
    timer = setTimeout(() => void look(), 0);
  };
  document.addEventListener('visibilitychange', lookNow);
  void look();
  return () => {
    stopped = true;
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', lookNow);
    doneLooking();
  };
}

/** Load the leaderboard once. Gives null if the server cannot be reached, and nothing once stopped. */
export function loadLeaders(period: Period, onLeaders: (leaders: Leaders | null) => void): () => void {
  let stopped = false;
  lookers++;
  void request('leaders:list', { period, player: playerId() }).then((reply) => {
    if (!stopped) onLeaders(reply.ok ? reply.data : null);
  });
  return () => {
    stopped = true;
    doneLooking();
  };
}

/** Lists on screen that need the connection. */
let lookers = 0;

/** Leave nothing connected behind, unless another list, a seat or a match being watched needs it. */
function doneLooking() {
  lookers--;
  if (lookers > 0 || isInRoom() || useOnline.getState().busy || hasRoomToRestore()) return;
  socket?.disconnect();
  socket = null;
}

async function command<K extends RequestName>(event: K, data: RequestInput<K>) {
  const reply = await request(event, data);
  useOnline.setState({ notice: reply.ok ? '' : FAILURE_TEXT[reply.error] });
}

async function speak<K extends 'chat:say' | 'chat:react'>(event: K, data: RequestInput<K>) {
  const reply = await request(event, data);
  if (reply.ok) return '';
  if (reply.error === 'RATE_LIMITED') return 'That was a lot at once. Wait a few seconds.';
  return reply.error === 'INVALID' ? "That message can't be sent." : FAILURE_TEXT[reply.error];
}

export const useOnline = create<OnlineStore>(() => ({
  room: null,
  me: null,
  watching: false,
  connected: false,
  busy: false,
  notice: '',
  watchable: null,
  held: null,
  turnEndsAt: null,
  startsAt: null,
  pausedUntil: null,

  create: (name, photos, rules, options) =>
    openRoom('room:create', { name, photos, rules, ...options }),
  join: (code, name, photos) =>
    openRoom('room:join', { code, name, photos }),
  quick: (name, photos, kind) =>
    openRoom('room:quick', { name, photos, ...kind }),
  watch: openMatch,
  restore: (invite) => {
    if (socket) return;
    if (!hasRoomToRestore()) {
      void findHeldSeat(invite);
      return;
    }
    useOnline.setState({ busy: true });
    void getSocket();
  },
  rejoin: () => {
    const token = heldSeat();
    if (token === null || useOnline.getState().busy) return;
    useOnline.setState({ busy: true, notice: '' });
    sessionStorage.setItem(SESSION_KEY, token);
    // Without a connection yet, connecting is what resumes.
    if (socket?.connected) void resume(token);
    else void getSocket();
  },
  dismissHeld: () => useOnline.setState({ held: null }),
  leave: () => {
    // Wait for the answer so the seat is given up before the connection closes.
    const leaving = request('room:leave', {});
    dropSeat(sessionStorage.getItem(SESSION_KEY));
    sessionStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(WATCH_KEY);
    void Promise.race([leaving, new Promise((r) => setTimeout(r, 1000))]).then(() => forget(''));
  },
  setListed: (listed) => void command('room:listed', { listed }),
  setBot: (color, level) => void command('room:bot', { color, level }),
  takeSeat: (color) => void command('room:seat', { color }),
  start: () => void command('room:start', {}),
  toLobby: () => void command('room:lobby', {}),
  setPaused: (paused) => void command('room:pause', { paused }),
  handOver: () => void command('game:away', {}),
  back: () => void command('game:back', {}),
  say: (text) => speak('chat:say', { text }),
  react: (reaction) => speak('chat:react', { reaction }),
  report,
  deleteLeaderboard,
  roomSummary,
}));
