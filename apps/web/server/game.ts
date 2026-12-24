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

/** Requests a socket may ignore the limit by before it is cut off. */
const MAX_REFUSED = 50;

const PATH = '/socket.io/';

/** What one connection can say: this many at once, then one every two seconds. */
const CHAT_BURST = 5;
const CHAT_PER_SECOND = 0.5;

/** The Socket.IO room for people watching, apart from the players' one. */
const viewersOf = (code: string) => `${code}:viewers`;

export function isGameRequest(req: IncomingMessage): boolean {
  return req.url?.startsWith(PATH) ?? false;
}

/** Browsers always send the page's origin, so this keeps other websites out. */
function isAllowedOrigin(req: IncomingMessage, allowed: Config['origins']): boolean {
  const { origin, host } = req.headers;
  if (!origin || !URL.canParse(origin)) return false;
  return allowed ? allowed.has(origin) : new URL(origin).host === host;
}

/** The visitor's address, which the limits go by. */
function addressOf(req: IncomingMessage, trustProxy: boolean): string {
  const forwarded = trustProxy ? req.headers['x-forwarded-for'] : undefined;
  // The proxy adds its entry last. Visitors can write whatever they like before it.
  const last = forwarded?.toString().split(',').at(-1)?.trim();
  return last || (req.socket.remoteAddress ?? '');
}

/** Run online games on an HTTP server that also serves the pages. */
export function attachGameServer(http: HttpServer, config: Config) {
  const connections = new Map<string, number>();
  const entryLimit = new KeyedBuckets(config.entriesPerMinute, config.entriesPerMinute / 60);
  const pruning = setInterval(() => entryLimit.prune(), 60_000);
  pruning.unref();

  const io = new Server<ClientEvents, ServerEvents>(http, {
    path: PATH,
    serveClient: false,
    // Other WebSockets on this server belong to Next.js.
    destroyUpgrade: false,
    transports: ['websocket'],
    maxHttpBufferSize: 4096,
    // CORS does not cover WebSockets, so the origin has to be checked here.
    allowRequest: (req, done) => {
      const allowed = isAllowedOrigin(req, config.origins);
      const count = connections.get(addressOf(req, config.trustProxy)) ?? 0;
      done(null, allowed && count < config.maxConnectionsPerIp);
    },
  });

  /** The socket currently holding each seat, by token. */
  const active = new Map<string, GameSocket>();

  const leaderboard = new Leaderboard(config.dataFile);

  const registry = new Registry(config, {
    onSeat: (token, color) => active.get(token)?.emit('session:seat', color),
    onState: (code, view) => io.to([code, viewersOf(code)]).emit('room:state', view),
    onUpdate: (code, update) => io.to([code, viewersOf(code)]).emit('game:update', update),
    onMessage: (code, message) => io.to([code, viewersOf(code)]).emit('chat:message', message),
    onReaction: (code, reaction) => io.to([code, viewersOf(code)]).emit('chat:reaction', reaction),
    onViewersDone: (code) => {
      io.to(viewersOf(code)).emit('watch:ended');
      io.socketsLeave(viewersOf(code));
    },
    onWon: (outcomes) => {
      try {
        leaderboard.record(outcomes);
      } catch (error) {
        // A full disk, for example, should not stop the game.
        console.error('Could not save a result to the leaderboard', error);
      }
    },
  });

  io.on('connection', (socket: GameSocket) => {
    const ip = addressOf(socket.request, config.trustProxy);
    connections.set(ip, (connections.get(ip) ?? 0) + 1);
    const limit = new Bucket(30, 20);
    const chatLimit = new Bucket(CHAT_BURST, CHAT_PER_SECOND);
    let refused = 0;
    let entry: Entry | null = null;
    let watching: Room | null = null;

    function current(): Entry {
      if (!entry) throw new RequestError('NOT_IN_ROOM');
      // The seat may have gone since, for example if the room closed.
      return registry.find(entry.token);
    }

    function enter(next: Entry): Session {
      const previous = active.get(next.token);
      active.set(next.token, socket);
      entry = next;
      void socket.join(next.room.code);
      if (previous && previous !== socket) {
        previous.emit('session:replaced');
        previous.disconnect();
      }
      socket.emit('chat:history', [...next.room.history]);
      return { token: next.token, color: next.color, room: next.room.view() };
    }

    function stopWatching() {
      if (!watching) return;
      const room = watching;
      watching = null;
      void socket.leave(viewersOf(room.code));
      room.removeViewer(socket.id);
    }

    /** Leave whatever room this connection is in, as a player or a viewer. */
    function exit() {
      stopWatching();
      if (!entry) return;
      const leaving = entry;
      entry = null;
      active.delete(leaving.token);
      void socket.leave(leaving.room.code);
      registry.leave(leaving);
    }

    function limitEntry() {
      if (!entryLimit.take(ip)) throw new RequestError('RATE_LIMITED');
    }

    function limitChat() {
      if (!chatLimit.take()) throw new RequestError('RATE_LIMITED');
    }

    function handle<K extends RequestName>(
      event: K,
      run: (data: RequestData<K>) => ResponseData<K>,
    ) {
      const listener = (data: unknown, reply: unknown) => {
        if (typeof reply !== 'function') return;
        const respond = reply as (r: Reply<ResponseData<K>>) => void;
        if (!limit.take()) {
          if (++refused > MAX_REFUSED) socket.disconnect();
          else respond({ ok: false, error: 'RATE_LIMITED' });
          return;
        }
        const parsed = requests[event].safeParse(data);
        if (!parsed.success) {
          respond({ ok: false, error: 'INVALID' });
          return;
        }
        try {
          respond({ ok: true, data: run(parsed.data as RequestData<K>) });
        } catch (error) {
          if (!(error instanceof RequestError)) console.error(`Request ${event} failed`, error);
          respond({ ok: false, error: error instanceof RequestError ? error.code : 'INTERNAL' });
        }
      };
      socket.on(event, listener as never);
    }

    handle('room:create', ({ name, gender, player, rules, board, listed }) => {
      limitEntry();
      exit();
      return enter(registry.create({ name, gender, player }, rules, { board, listed }));
    });
    handle('room:join', ({ code, name, gender, player }) => {
      limitEntry();
      exit();
      return enter(registry.join(code, { name, gender, player }));
    });
    handle('room:quick', ({ name, gender, player, teams, board }) => {
      limitEntry();
      exit();
      return enter(registry.quick({ name, gender, player }, teams, board));
    });
    handle('room:list', () => registry.publicRooms());
    handle('room:watch', ({ code }) => {
      limitEntry();
      const room = registry.room(code);
      exit();
      room.addViewer(socket.id);
      watching = room;
      void socket.join(viewersOf(code));
      socket.emit('chat:history', [...room.history]);
      return room.view();
    });
    handle('room:resume', ({ token }) => {
      limitEntry();
      const next = registry.find(token);
      stopWatching();
      if (entry && entry.token !== token) exit();
      next.room.setConnected(next.color, true);
      return enter(next);
    });
    handle('room:peek', ({ token }) => {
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
    handle('leaders:list', ({ period, player }) => leaderboard.list(period, player));

    socket.on('disconnect', () => {
      const left = (connections.get(ip) ?? 1) - 1;
      if (left > 0) connections.set(ip, left);
      else connections.delete(ip);
      stopWatching();
      // If the seat has moved to a newer connection, this one no longer matters.
      if (entry && active.get(entry.token) === socket) {
        active.delete(entry.token);
        entry.room.setConnected(entry.color, false);
      }
    });
  });

  return {
    registry,
    /** Also closes the HTTP server. */
    close: async () => {
      clearInterval(pruning);
      await io.close();
      registry.closeAll();
      leaderboard.close();
    },
  };
}
