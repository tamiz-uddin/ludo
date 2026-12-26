import type { IncomingMessage, Server as HttpServer } from 'node:http';
import { requests } from '@ludo/protocol';
import type {
  ClientEvents,
  Reply,
  RequestData,
  RequestName,
  ResponseData,
  ServerEvents,
  Session,
} from '@ludo/protocol';
import { Server } from 'socket.io';
import type { Socket } from 'socket.io';
import type { Config } from './config.ts';
import { RequestError } from './errors.ts';
import { Leaderboard } from './leaderboard.ts';
import { Bucket, KeyedBuckets } from './limits.ts';
import { Registry } from './registry.ts';
import type { Entry } from './registry.ts';
import type { Room } from './room.ts';

type GameSocket = Socket<ClientEvents, ServerEvents>;

/** Requests a socket may have refused, in a burst, before it is cut off. */
const MAX_REFUSED = 50;

const PATH = '/socket.io/';

/** What one connection can say: this many at once, then one every two seconds. */
const CHAT_BURST = 5;
const CHAT_PER_SECOND = 0.5;

/** Looking things up is cheaper to abuse than playing, so it is limited harder. */
const LOOKUP_BURST = 10;
const LOOKUP_PER_SECOND = 2;
const LEADERS_BURST = 5;
const LEADERS_PER_SECOND = 1;

export const SERVER_VERSION = '0.1.0';

/** The Socket.IO room for people watching, apart from the players' one. */
const viewersOf = (code: string) => `${code}:viewers`;

export function isGameRequest(req: IncomingMessage): boolean {
  return req.url?.startsWith(PATH) ?? false;
}

/** Health and metrics, for whoever runs the server. Both answer the same JSON. */
export function isHealthRequest(req: IncomingMessage): boolean {
  if (req.method !== 'GET' || !req.url) return false;
  const { pathname } = new URL(req.url, 'http://localhost');
  return pathname === '/healthz' || pathname === '/metrics';
}

export interface Health {
  ok: true;
  version: string;
  uptimeSeconds: number;
  rooms: number;
  connections: number;
  viewers: number;
}

/**
 * Browsers always send the page's origin, so this keeps other websites out.
 * Pages served from this same address are always allowed; `WEB_ORIGINS` adds
 * other addresses on top, it does not replace the server's own.
 */
function isAllowedOrigin(req: IncomingMessage, allowed: Config['origins']): boolean {
  const { origin, host } = req.headers;
  if (!origin || !URL.canParse(origin)) return false;
  return new URL(origin).host === host || (allowed?.has(origin) ?? false);
}

/** The visitor's address, which the limits go by. */
function addressOf(req: IncomingMessage, trustProxy: boolean): string {
  const forwarded = trustProxy ? req.headers['x-forwarded-for'] : undefined;
  // The proxy adds its entry last. Visitors can write whatever they like before it.
  const last = forwarded?.toString().split(',').at(-1)?.trim();
  return last || (req.socket.remoteAddress ?? '');
}

/** What one connection is doing: holding a seat, watching, or neither. */
interface SocketState {
  entry: Entry | null;
  watching: Room | null;
}

/** Run online games on an HTTP server that also serves the pages. */
export function attachGameServer(http: HttpServer, config: Config) {
  const startedAt = Date.now();
  const connections = new Map<string, number>();
  let totalConnections = 0;
  let draining = false;
  let closed = false;
  let drainPromise: Promise<void> | null = null;
  const entryLimit = new KeyedBuckets(config.entriesPerMinute, config.entriesPerMinute / 60);
  const pruning = setInterval(() => {
    try {
      entryLimit.prune();
    } catch (error) {
      console.error(JSON.stringify({ event: 'prune_error', error: String(error) }));
    }
  }, 60_000);
  pruning.unref();

  const io = new Server<ClientEvents, ServerEvents>(http, {
    path: PATH,
    serveClient: false,
    // Other WebSockets on this server belong to Next.js.
    destroyUpgrade: false,
    transports: ['websocket'],
    maxHttpBufferSize: 4096,
    // CORS does not cover WebSockets, so the origin has to be checked here.
    // The counts are checked again when the connection lands, because two
    // handshakes can both pass here before either is counted.
    allowRequest: (req, done) => {
      const allowed = isAllowedOrigin(req, config.origins);
      const count = connections.get(addressOf(req, config.trustProxy)) ?? 0;
      done(
        null,
        allowed && count < config.maxConnectionsPerIp && totalConnections < config.maxConnections,
      );
    },
  });

  /** The socket currently holding each seat, by token. */
  const active = new Map<string, GameSocket>();
  const states = new Map<GameSocket, SocketState>();
  const sockets = new Set<GameSocket>();

  const leaderboard = new Leaderboard(config.dataFile, config.leaderboardSecret);

  const registry = new Registry(config, {
    onSeat: (token, color) => active.get(token)?.emit('session:seat', color),
    onState: (code, view) => io.to([code, viewersOf(code)]).emit('room:state', view),
    onUpdate: (code, update) => io.to([code, viewersOf(code)]).emit('game:update', update),
    onMessage: (code, message) => io.to([code, viewersOf(code)]).emit('chat:message', message),
    onReaction: (code, reaction) => io.to([code, viewersOf(code)]).emit('chat:reaction', reaction),
    onSystemMessage: (code, message) =>
      io.to([code, viewersOf(code)]).emit('chat:system', message),
    onViewersDone: (code) => {
      io.to(viewersOf(code)).emit('watch:ended');
      io.socketsLeave(viewersOf(code));
      for (const state of states.values()) {
        if (state.watching?.code === code) state.watching = null;
      }
    },
    onRemoved: (entry) => {
      // The seat is gone: take the connection out of the room's channel at
      // once, so it hears nothing more from a room it is not in — including
      // a different room that later reuses the code.
      const socket = active.get(entry.token);
      if (!socket) return;
      active.delete(entry.token);
      const state = states.get(socket);
      if (state?.entry?.token === entry.token) state.entry = null;
      void socket.leave(entry.room.code);
      socket.emit('room:removed', { code: entry.room.code });
    },
    onWon: (outcomes) => {
      try {
        leaderboard.record(outcomes);
      } catch (error) {
        // A full disk, for example, should not stop the game.
        console.error(
          JSON.stringify({ event: 'leaderboard_record_error', error: String(error) }),
        );
      }
    },
  });

  function health(): Health {
    return {
      ok: true,
      version: SERVER_VERSION,
      uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
      rooms: registry.size,
      connections: totalConnections,
      viewers: registry.viewers,
    };
  }

  http.on('request', (req, res) => {
    if (!isHealthRequest(req) || res.writableEnded) return;
    const body = JSON.stringify(health());
    res.writeHead(200, {
      'content-type': 'application/json',
      'cache-control': 'no-store',
      'content-length': Buffer.byteLength(body),
    });
    res.end(body);
  });

  io.on('connection', (socket: GameSocket) => {
    const ip = addressOf(socket.request, config.trustProxy);
    const fromIp = (connections.get(ip) ?? 0) + 1;
    connections.set(ip, fromIp);
    totalConnections++;
    if (fromIp > config.maxConnectionsPerIp || totalConnections > config.maxConnections) {
      // The handshake check raced with another connection; this one loses.
      connections.set(ip, fromIp - 1);
      totalConnections--;
      socket.disconnect(true);
      return;
    }
    sockets.add(socket);
    const state: SocketState = { entry: null, watching: null };
    states.set(socket, state);
    const limit = new Bucket(30, 20);
    const chatLimit = new Bucket(CHAT_BURST, CHAT_PER_SECOND);
    const lookupLimit = new Bucket(LOOKUP_BURST, LOOKUP_PER_SECOND);
    const leadersLimit = new Bucket(LEADERS_BURST, LEADERS_PER_SECOND);
    let refused = 0;
    let refusedAt = 0;

    /**
     * Count a refusal towards cutting the connection off. The count decays by
     * one a second, so an honest client that had a bad moment recovers, while
     * a flood — malformed payloads included — is still cut off.
     */
    function noteRefused(): boolean {
      const now = Date.now();
      refused = Math.max(0, refused - Math.floor((now - refusedAt) / 1000));
      refusedAt = now;
      return ++refused > MAX_REFUSED;
    }

    function current(): Entry {
      // Only the connection that currently holds the seat may act for it. A
      // replaced connection's in-flight requests must not roll, chat, or leave.
      if (!state.entry || active.get(state.entry.token) !== socket) {
        throw new RequestError('NOT_IN_ROOM');
      }
      // The seat may have gone since, for example if the room closed.
      return registry.find(state.entry.token);
    }

    function enter(next: Entry): Session {
      const previous = active.get(next.token);
      active.set(next.token, socket);
      state.entry = next;
      void socket.join(next.room.code);
      if (previous && previous !== socket) {
        const previousState = states.get(previous);
        if (previousState?.entry?.token === next.token) previousState.entry = null;
        void previous.leave(next.room.code);
        previous.emit('session:replaced');
        previous.disconnect();
      }
      socket.emit('chat:history', [...next.room.history]);
      return { token: next.token, color: next.color, room: next.room.view() };
    }

    function stopWatching() {
      if (!state.watching) return;
      const room = state.watching;
      state.watching = null;
      void socket.leave(viewersOf(room.code));
      room.removeViewer(socket.id);
    }

    /** Give up the seat this connection holds, if it still holds it. */
    function exitSeat() {
      if (!state.entry) return;
      const leaving = state.entry;
      state.entry = null;
      // A replaced connection no longer holds the seat, so it cannot leave it.
      if (active.get(leaving.token) !== socket) return;
      active.delete(leaving.token);
      void socket.leave(leaving.room.code);
      registry.leave(leaving);
    }

    /** Leave whatever room this connection is in, as a player or a viewer. */
    function exit() {
      stopWatching();
      exitSeat();
    }

    /**
     * Move into a seat that has already been secured. The old seat or view is
     * only given up now, so a failed attempt to go somewhere new leaves the
     * player exactly where they were.
     */
    function moveTo(next: Entry): Session {
      if (state.entry?.token !== next.token) exit();
      else stopWatching();
      return enter(next);
    }

    function limitEntry() {
      if (!entryLimit.take(ip)) throw new RequestError('RATE_LIMITED');
    }

    function limitChat() {
      if (!chatLimit.take()) throw new RequestError('RATE_LIMITED');
    }

    function limitLookup() {
      if (!lookupLimit.take()) throw new RequestError('RATE_LIMITED');
    }

    function limitLeaders() {
      if (!leadersLimit.take()) throw new RequestError('RATE_LIMITED');
    }

    function requireNotDraining() {
      if (draining) throw new RequestError('SERVER_BUSY');
    }

    function handle<K extends RequestName>(
      event: K,
      run: (data: RequestData<K>) => ResponseData<K>,
    ) {
      const listener = (data: unknown, reply: unknown) => {
        if (typeof reply !== 'function') return;
        const respond = reply as (r: Reply<ResponseData<K>>) => void;
        if (!limit.take()) {
          if (noteRefused()) socket.disconnect();
          else respond({ ok: false, error: 'RATE_LIMITED' });
          return;
        }
        const parsed = requests[event].safeParse(data);
        if (!parsed.success) {
          if (noteRefused()) socket.disconnect();
          else respond({ ok: false, error: 'INVALID' });
          return;
        }
        try {
          respond({ ok: true, data: run(parsed.data as RequestData<K>) });
        } catch (error) {
          if (!(error instanceof RequestError)) {
            console.error(
              JSON.stringify({ event: 'request_error', request: event, error: String(error) }),
            );
          }
          respond({ ok: false, error: error instanceof RequestError ? error.code : 'INTERNAL' });
        }
      };
      socket.on(event, listener as never);
    }

    handle('room:create', ({ name, photos, player, rules, board, listed }) => {
      requireNotDraining();
      limitEntry();
      return moveTo(registry.create({ name, photos, player }, rules, { board, listed }));
    });
    handle('room:join', ({ code, name, photos, player }) => {
      limitEntry();
      return moveTo(registry.join(code, { name, photos, player }));
    });
    handle('room:quick', ({ name, photos, player, teams, board, tokensToFinish }) => {
      requireNotDraining();
      limitEntry();
      return moveTo(registry.quick({ name, photos, player }, teams, board, tokensToFinish));
    });
    handle('room:list', () => {
      limitLookup();
      return registry.publicRooms();
    });
    handle('room:summary', ({ code }) => {
      // Like joining: guessing codes to peek at rooms is limited the same way.
      limitEntry();
      limitLookup();
      return registry.summary(code);
    });
    handle('room:watch', ({ code }) => {
      limitEntry();
      const room = registry.room(code);
      if (state.watching !== room) {
        if (registry.viewers >= config.maxViewersTotal) throw new RequestError('SERVER_BUSY');
        // Secure the view before giving up the current seat or view.
        room.addViewer(socket.id);
      }
      if (state.watching && state.watching !== room) stopWatching();
      exitSeat();
      state.watching = room;
      void socket.join(viewersOf(code));
      if (room.isClosed) {
        // Leaving the seat closed the room under the new viewer.
        state.watching = null;
        void socket.leave(viewersOf(code));
        throw new RequestError('NOT_FOUND');
      }
      socket.emit('chat:history', [...room.history]);
      return room.view();
    });
    handle('room:resume', ({ token }) => {
      limitEntry();
      const next = registry.find(token);
      if (state.entry?.token === token && active.get(token) === socket) return enter(next);
      stopWatching();
      exitSeat();
      next.room.setConnected(next.color, true);
      return enter(next);
    });
    handle('room:peek', ({ token }) => {
      limitEntry();
      limitLookup();
      const { room, color } = registry.find(token);
      return { code: room.code, connected: room.isConnected(color) };
    });
    handle('room:leave', () => {
      exit();
      return null;
    });
    handle('room:bot', ({ color, level }) => {
      const { room, color: me } = current();
      room.setBot(me, color, level);
      return null;
    });
    handle('room:seat', ({ color: to }) => {
      const { room, color } = current();
      room.takeSeat(color, to);
      return null;
    });
    handle('room:listed', ({ listed }) => {
      const { room, color } = current();
      room.setListed(color, listed);
      return null;
    });
    handle('room:start', () => {
      const { room, color } = current();
      room.start(color);
      return null;
    });
    handle('room:lobby', () => {
      const { room, color } = current();
      room.toLobby(color);
      return null;
    });
    handle('room:pause', ({ paused }) => {
      const { room, color } = current();
      room.setPaused(color, paused);
      return null;
    });
    handle('chat:say', ({ text }) => {
      const { room, color } = current();
      limitChat();
      room.say(color, text);
      return null;
    });
    handle('chat:react', ({ reaction }) => {
      const { room, color } = current();
      limitChat();
      room.react(color, reaction);
      return null;
    });
    handle('chat:report', ({ color }) => {
      const { room, color: me } = current();
      limitChat();
      room.report(me, color);
      return null;
    });
    handle('game:roll', ({ seq }) => {
      const { room, color } = current();
      room.play(color, seq, { kind: 'roll' });
      return null;
    });
    handle('game:move', ({ seq, token }) => {
      const { room, color } = current();
      room.play(color, seq, { kind: 'move', token });
      return null;
    });
    handle('game:away', () => {
      const { room, color } = current();
      room.handOver(color);
      return null;
    });
    handle('game:back', () => {
      const { room, color } = current();
      room.back(color);
      return null;
    });
    handle('leaders:list', ({ period, player }) => {
      limitLeaders();
      return leaderboard.list(period, player);
    });
    handle('leaders:delete', ({ player }) => {
      limitLeaders();
      leaderboard.delete(player);
      return null;
    });

    socket.on('disconnect', () => {
      const left = (connections.get(ip) ?? 1) - 1;
      if (left > 0) connections.set(ip, left);
      else connections.delete(ip);
      totalConnections = Math.max(0, totalConnections - 1);
      sockets.delete(socket);
      states.delete(socket);
      stopWatching();
      // If the seat has moved to a newer connection, this one no longer matters.
      if (state.entry && active.get(state.entry.token) === socket) {
        active.delete(state.entry.token);
        state.entry.room.setConnected(state.entry.color, false);
      }
      state.entry = null;
    });
  });

  async function close() {
    if (closed) return;
    closed = true;
    clearInterval(pruning);
    registry.closeAll();
    await io.close();
    leaderboard.close();
  }

  /**
   * Shut down gently: no new rooms, everyone told, and games given a while to
   * finish before the server closes anyway.
   */
  function drain(): Promise<void> {
    drainPromise ??= (async () => {
      draining = true;
      for (const socket of sockets) socket.emit('server:draining');
      const deadline = Date.now() + config.drainMs;
      while (registry.size > 0 && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      await close();
    })();
    return drainPromise;
  }

  return {
    registry,
    health,
    drain,
    get draining() {
      return draining;
    },
    /** Also closes the HTTP server. */
    close,
  };
}
