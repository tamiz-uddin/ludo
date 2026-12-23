import type { Level } from '@ludo/ai';
import { COLORS } from '@ludo/engine';
import type { Color, Rules } from '@ludo/engine';
import type {
  ClientEvents,
  ErrorCode,
  Gender,
  Reply,
  RequestInput,
  RequestName,
  ResponseData,
  RoomView,
  ServerEvents,
  Session,
} from '@ludo/protocol';
import type { Socket } from 'socket.io-client';
import { create } from 'zustand';
import { PLAYER_STYLE } from './players.ts';
import type { Genders, Names, Seats } from './players.ts';
import { DEFAULT_GENDERS, useGame } from './store.ts';

type GameSocket = Socket<ServerEvents, ClientEvents>;
type Failure = ErrorCode | 'OFFLINE';

/** Kept per tab, so a refresh returns to the same seat. */
const SESSION_KEY = 'ludo.session';
const TIMEOUT_MS = 8000;

const FAILURE_TEXT: Record<Failure, string> = {
  INVALID: 'Check your name and the room code, then try again.',
  NOT_FOUND: "There's no room with that code.",
  FULL: 'That room is full.',
  STARTED: 'That game has already started.',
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
  me: Color | null;
  connected: boolean;
  /** Waiting on a request made from a menu. */
  busy: boolean;
  /** Something the player should know, such as why joining failed. */
  notice: string;
  /** When the current turn runs out, by this device's clock. */
  turnEndsAt: number | null;
  /** When a quick match starts, by this device's clock. */
  startsAt: number | null;
  create: (name: string, gender: Gender, rules: Rules) => Promise<void>;
  join: (code: string, name: string, gender: Gender) => Promise<void>;
  /** Play with strangers. */
  quick: (name: string, gender: Gender) => Promise<void>;
  /** Go back to a seat this tab already holds, if any. */
  restore: () => void;
  leave: () => void;
  setBot: (color: Color, level: Level | null) => void;
  start: () => void;
  toLobby: () => void;
  back: () => void;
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
    if (token) void resume(token);
  });
  created.on('disconnect', () => {
    useOnline.setState({ connected: false });
    refresh();
  });
  created.on('room:state', (room) => {
    if (useOnline.getState().me) showRoom(room);
  });
  created.on('game:update', (update) => {
    const { room, me } = useOnline.getState();
    if (!room || !me) return;
    useOnline.setState({
      room: { ...room, game: update.game, seq: update.seq },
      turnEndsAt: endsAt(update.turnMs),
    });
    useGame.getState().receive(update);
  });
  created.on('session:replaced', () => forget('This seat was opened in another tab.'));
  return created;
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
    return await send.call(target, event, data);
  } catch {
    return { ok: false, error: 'OFFLINE' };
  }
}

const endsAt = (turnMs: number | null) => (turnMs === null ? null : Date.now() + turnMs);

/** Pass the room on to the board. */
function refresh() {
  const { room, me, connected } = useOnline.getState();
  if (!me) return;
  if (!room?.game) {
    if (useGame.getState().remote) useGame.getState().leave();
    return;
  }
  const names = Object.fromEntries(COLORS.map((c) => [c, PLAYER_STYLE[c].label])) as Names;
  const seats: Seats = {};
  const genders: Genders = { ...DEFAULT_GENDERS };
  for (const seat of room.seats) {
    names[seat.color] = seat.name;
    genders[seat.color] = seat.gender;
    seats[seat.color] = seat.bot ?? 'person';
  }
  useGame.getState().sync({
    me,
    seq: room.seq,
    game: room.game,
    names,
    seats,
    genders,
    deal: [...room.code].reduce((sum, letter) => sum + letter.charCodeAt(0), 0),
    inControl: connected && !room.seats.find((s) => s.color === me)?.away,
    request: {
      roll: (seq) => request('game:roll', { seq }),
      move: (seq, token) => request('game:move', { seq, token }),
    },
  });
}

function showRoom(room: RoomView) {
  useOnline.setState({ room, turnEndsAt: endsAt(room.turnMs), startsAt: endsAt(room.startMs) });
  refresh();
}

function enter({ token, color, room }: Session) {
  sessionStorage.setItem(SESSION_KEY, token);
  useOnline.setState({ me: color, connected: true, notice: '' });
  showRoom(room);
}

/** Drop everything about the room and go back to the menu. */
function forget(notice: string) {
  sessionStorage.removeItem(SESSION_KEY);
  socket?.disconnect();
  socket = null;
  if (useGame.getState().remote) useGame.getState().leave();
  useOnline.setState({
    room: null,
    me: null,
    connected: false,
    busy: false,
    notice,
    turnEndsAt: null,
    startsAt: null,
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

async function openRoom<K extends 'room:create' | 'room:join' | 'room:quick'>(event: K, data: RequestInput<K>) {
  if (useOnline.getState().busy) return;
  useOnline.setState({ busy: true, notice: '' });
  const reply = await request(event, data);
  if (reply.ok) {
    enter(reply.data as Session);
    useOnline.setState({ busy: false });
  } else forget(FAILURE_TEXT[reply.error]);
}

async function command<K extends RequestName>(event: K, data: RequestInput<K>) {
  const reply = await request(event, data);
  useOnline.setState({ notice: reply.ok ? '' : FAILURE_TEXT[reply.error] });
}

export const useOnline = create<OnlineStore>(() => ({
  room: null,
  me: null,
  connected: false,
  busy: false,
  notice: '',
  turnEndsAt: null,
  startsAt: null,

  create: (name, gender, rules) => openRoom('room:create', { name, gender, rules }),
  join: (code, name, gender) => openRoom('room:join', { code, name, gender }),
  quick: (name, gender) => openRoom('room:quick', { name, gender }),
  restore: () => {
    if (socket || !sessionStorage.getItem(SESSION_KEY)) return;
    useOnline.setState({ busy: true });
    void getSocket();
  },
  leave: () => {
    // Wait for the answer so the seat is given up before the connection closes.
    const leaving = request('room:leave', {});
    sessionStorage.removeItem(SESSION_KEY);
    void Promise.race([leaving, new Promise((r) => setTimeout(r, 1000))]).then(() => forget(''));
  },
  setBot: (color, level) => void command('room:bot', { color, level }),
  start: () => void command('room:start', {}),
  toLobby: () => void command('room:lobby', {}),
  back: () => void command('game:back', {}),
}));
