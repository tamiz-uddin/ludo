import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { DEFAULT_RULES, legalMoves } from '@ludo/engine';
import type {
  ClientEvents,
  GameUpdate,
  Reply,
  RequestInput,
  RequestName,
  ResponseData,
  RoomView,
  ServerEvents,
  Session,
} from '@ludo/protocol';
import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_CONFIG, readConfig } from '../../server/config.ts';
import type { Config } from '../../server/config.ts';
import { attachGameServer } from '../../server/game.ts';

type Client = Socket<ServerEvents, ClientEvents>;

let server: ReturnType<typeof attachGameServer>;
let port: number;
let clients: Client[];

async function boot(config: Partial<Config> = {}) {
  const http = createServer();
  server = attachGameServer(http, { ...DEFAULT_CONFIG, pace: 0, ...config });
  await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve));
  port = (http.address() as AddressInfo).port;
}

function open(
  origin: string | null = `http://127.0.0.1:${port}`,
  headers: Record<string, string> = {},
): Client {
  const client: Client = io(`http://127.0.0.1:${port}`, {
    transports: ['websocket'],
    reconnection: false,
    forceNew: true,
    extraHeaders: { ...headers, ...(origin === null ? {} : { origin }) },
  });
  clients.push(client);
  return client;
}

function ask<K extends RequestName>(
  client: Client,
  event: K,
  data: RequestInput<K>,
): Promise<Reply<ResponseData<K>>> {
  const send = client.timeout(2000).emitWithAck as (e: K, d: RequestInput<K>) => Promise<unknown>;
  return send.call(client.timeout(2000), event, data) as Promise<Reply<ResponseData<K>>>;
}

async function must<K extends RequestName>(client: Client, event: K, data: RequestInput<K>) {
  const reply = await ask(client, event, data);
  if (!reply.ok) throw new Error(`${event}: ${reply.error}`);
  return reply.data;
}

const settled = (client: Client) =>
  new Promise<string>((resolve) => {
    client.once('connect', () => resolve('connected'));
    client.once('connect_error', () => resolve('refused'));
  });

const create = (client: Client, name = 'A') =>
  must(client, 'room:create', { name, gender: 'man', rules: DEFAULT_RULES });

beforeEach(() => {
  clients = [];
});
afterEach(async () => {
  for (const client of clients) client.disconnect();
  await server.close();
});

describe('connections', () => {
  it('accepts only pages from its own address by default', async () => {
    await boot();
    expect(await settled(open())).toBe('connected');
    expect(await settled(open('http://evil.test'))).toBe('refused');
    expect(await settled(open('null'))).toBe('refused');
    expect(await settled(open(null))).toBe('refused');
  });

  it('accepts only listed origins when there is a list', async () => {
    await boot({ origins: new Set(['https://ludo.test']) });
    expect(await settled(open('https://ludo.test'))).toBe('connected');
    expect(await settled(open())).toBe('refused');
  });

  it('limits connections from one address', async () => {
    await boot({ maxConnectionsPerIp: 2 });
    expect(await settled(open())).toBe('connected');
    const second = open();
    expect(await settled(second)).toBe('connected');
    expect(await settled(open())).toBe('refused');
  });
});

describe('visitor addresses', () => {
  const from = (address: string) => open(undefined, { 'x-forwarded-for': address });

  it('come from the last entry the proxy sends, if there is one', async () => {
    await boot({ maxConnectionsPerIp: 1, trustProxy: true });
    expect(await settled(from('198.51.100.1'))).toBe('connected');
    expect(await settled(from('198.51.100.2'))).toBe('connected');
    expect(await settled(from('203.0.113.9, 198.51.100.1'))).toBe('refused');
  });

  it('cannot be faked when there is no proxy', async () => {
    await boot({ maxConnectionsPerIp: 1 });
    expect(await settled(from('198.51.100.1'))).toBe('connected');
    expect(await settled(from('198.51.100.2'))).toBe('refused');
  });
});

describe('requests', () => {
  it('refuses malformed data', async () => {
    await boot();
    const client = open();
    const bad: [RequestName, unknown][] = [
      ['room:create', null],
      ['room:create', { name: '   ', gender: 'man', rules: DEFAULT_RULES }],
      ['room:create', { name: 'x'.repeat(17), gender: 'man', rules: DEFAULT_RULES }],
      ['room:create', { name: 'a\u202Eb', gender: 'man', rules: DEFAULT_RULES }],
      ['room:create', { name: 'A', gender: 'man', rules: { ...DEFAULT_RULES, extra: 1 } }],
      ['room:create', { name: 'A', gender: 'man', rules: { ...DEFAULT_RULES, tokensToFinish: 2 } }],
      ['room:create', { name: 'A', gender: 'man', rules: { ...DEFAULT_RULES, teams: true }, board: 6 }],
      ['room:create', { name: 'A', gender: 'man', rules: { ...DEFAULT_RULES, tokensToFinish: 1 }, board: 6 }],
      ['room:create', { name: 'A', gender: 'man', rules: DEFAULT_RULES, board: 5 }],
      ['room:quick', { name: 'A', gender: 'man', teams: true, board: 6 }],
      ['room:join', { code: '../..', name: 'A', gender: 'woman' }],
      ['room:resume', { token: { $ne: null } }],
      ['room:peek', { token: 'short' }],
      ['chat:say', { text: ' \u202E ' }],
      ['chat:say', { text: 'x'.repeat(121) }],
      ['chat:react', { reaction: '<b>' }],
      ['game:move', { seq: 1, token: 9 }],
    ];
    for (const [event, data] of bad) {
      expect(await ask(client, event, data as never)).toEqual({ ok: false, error: 'INVALID' });
    }
  });

  it('refuses game requests from outside a room, and unknown codes and tokens', async () => {
    await boot();
    const client = open();
    expect(await ask(client, 'game:roll', { seq: 0 })).toMatchObject({ error: 'NOT_IN_ROOM' });
    expect(await ask(client, 'room:join', { code: 'ZZZZZ', name: 'A', gender: 'woman' })).toMatchObject({
      error: 'NOT_FOUND',
    });
    expect(await ask(client, 'room:resume', { token: 'x'.repeat(43) })).toMatchObject({
      error: 'NOT_FOUND',
    });
  });

  it('limits guesses at room codes, even across connections', async () => {
    await boot({ entriesPerMinute: 3 });
    const errors: unknown[] = [];
    for (let i = 0; i < 5; i++) {
      errors.push(await ask(open(), 'room:join', { code: 'ZZZZZ', name: 'A', gender: 'woman' }));
    }
    expect(errors.map((e) => (e as { error: string }).error)).toEqual([
      'NOT_FOUND',
      'NOT_FOUND',
      'NOT_FOUND',
      'RATE_LIMITED',
      'RATE_LIMITED',
    ]);
  });

  it('cuts off a client that floods the server', async () => {
    await boot();
    const client = open();
    await settled(client);
    const gone = new Promise((resolve) => client.once('disconnect', resolve));
    for (let i = 0; i < 200; i++) client.emit('game:roll', { seq: 0 }, () => {});
    await gone;
    expect(client.connected).toBe(false);
  });
});

describe('rooms', () => {
  it('never shows a seat token to other players', async () => {
    await boot();
    const a = open();
    const seen: RoomView[] = [];
    a.on('room:state', (view) => seen.push(view));
    const first = await create(a);
    const second = await must(open(), 'room:join', { code: first.room.code, name: 'B', gender: 'woman' });
    await expect.poll(() => seen.length).toBeGreaterThan(0);
    expect(JSON.stringify(seen)).not.toContain(second.token);
    expect(JSON.stringify(second.room)).not.toContain(first.token);
  });

  it('puts quick match players together, and never into a private room', async () => {
    await boot();
    const hidden = await create(open());
    const first = await must(open(), 'room:quick', { name: 'B', gender: 'woman' });
    const second = await must(open(), 'room:quick', { name: 'C', gender: 'woman' });
    expect(second.room.seats.map((seat) => seat.gender)).toEqual(['woman', 'woman']);
    expect(second.room.code).toBe(first.room.code);
    expect(first.room.code).not.toBe(hidden.room.code);
    expect(second.room.startMs).toBeGreaterThan(0);
  });

  it('keeps team and ordinary quick matches apart', async () => {
    await boot();
    const join = async (teams: boolean) =>
      (await must(open(), 'room:quick', { name: 'A', gender: 'man', teams })).room.code;
    const [team, solo] = [await join(true), await join(false)];
    expect(solo).not.toBe(team);
    expect(await join(true)).toBe(team);
  });

  it('pauses for the whole room, and only when the host asks', async () => {
    await boot();
    const [host, guest] = [open(), open()];
    const { room } = await must(host, 'room:create', {
      name: 'A',
      gender: 'man',
      rules: { ...DEFAULT_RULES, tokensToFinish: 2 },
      board: 6,
    });
    await must(guest, 'room:join', { code: room.code, name: 'B', gender: 'man' });
    await must(host, 'room:start', {});
    expect(await ask(guest, 'room:pause', { paused: true })).toEqual({ ok: false, error: 'NOT_HOST' });
    const seen = new Promise<RoomView>((resolve) => guest.once('room:state', resolve));
    await must(host, 'room:pause', { paused: true });
    expect(await seen).toMatchObject({ board: 6, turnMs: null, pauseMs: expect.any(Number) });
    expect(await ask(host, 'game:roll', { seq: 1 })).toEqual({ ok: false, error: 'NOT_ALLOWED' });
  });

  it('tells both players when they swap seats, and keeps their tokens working', async () => {
    await boot();
    const [host, guest] = [open(), open()];
    const { room } = await must(host, 'room:create', {
      name: 'A',
      gender: 'man',
      rules: { ...DEFAULT_RULES, teams: true },
    });
    const { token } = await must(guest, 'room:join', { code: room.code, name: 'B', gender: 'man' });
    const seats = Promise.all(
      [host, guest].map((c) => new Promise((resolve) => c.once('session:seat', resolve))),
    );
    await must(host, 'room:seat', { color: 'yellow' });
    expect(await seats).toEqual(['yellow', 'red']);
    expect((await must(open(), 'room:resume', { token })).color).toBe('red');
    await must(host, 'room:start', {});
  });

  it('lists public rooms to someone without a seat, and never private ones', async () => {
    await boot();
    await create(open(), 'Private');
    const listed = await must(open(), 'room:create', {
      name: 'Host',
      gender: 'man',
      rules: DEFAULT_RULES,
      listed: true,
    });
    const quick = await must(open(), 'room:quick', { name: 'Quick', gender: 'man' });
    const { open: rooms, live } = await must(open(), 'room:list', {});
    expect(live).toEqual([]);
    expect(rooms).toHaveLength(2);
    expect(rooms).toContainEqual({
      code: listed.room.code,
      hostName: 'Host',
      quick: false,
      board: 4,
      teams: false,
      taken: ['red'],
    });
    expect(rooms).toContainEqual(expect.objectContaining({ code: quick.room.code, quick: true, teams: false }));
    expect(JSON.stringify(rooms)).not.toContain(listed.token);
  });

  it('shows viewers the match, but lets them do nothing in it', async () => {
    await boot();
    const host = open();
    const guest = open();
    const viewer = open();
    const { room, token } = await create(host);
    const { code } = room;
    await must(guest, 'room:join', { code, name: 'B', gender: 'woman' });
    expect(await ask(viewer, 'room:watch', { code })).toMatchObject({ error: 'NOT_PLAYING' });
    await must(host, 'room:start', {});

    const told = new Promise<RoomView>((resolve) => host.once('room:state', resolve));
    const seen = await must(viewer, 'room:watch', { code });
    expect(seen).toMatchObject({ viewers: 1, seats: [{ name: 'A' }, { name: 'B' }] });
    expect(JSON.stringify(seen)).not.toContain(token);
    expect((await told).viewers).toBe(1);

    const { seq } = seen;
    for (const [event, data] of [
      ['game:roll', { seq }],
      ['game:move', { seq, token: 0 }],
      ['game:back', {}],
      ['room:start', {}],
      ['room:listed', { listed: true }],
      ['chat:say', { text: 'Hello' }],
      ['chat:react', { reaction: '👍' }],
    ] as [RequestName, never][]) {
      expect(await ask(viewer, event, data)).toMatchObject({ error: 'NOT_IN_ROOM' });
    }

    const update = new Promise<GameUpdate>((resolve) => viewer.once('game:update', resolve));
    await must(host, 'game:roll', { seq });
    expect((await update).seq).toBe(seq + 1);

    const ended = new Promise<void>((resolve) => viewer.once('watch:ended', resolve));
    await must(host, 'room:leave', {});
    await must(guest, 'room:leave', {});
    await ended;
  });

  it('forgets a viewer who goes away or takes a seat', async () => {
    await boot();
    const host = open();
    const { code } = (await create(host)).room;
    await must(host, 'room:bot', { color: 'yellow', level: 'easy' });
    await must(host, 'room:start', {});
    const count = (n: number) =>
      new Promise<void>((resolve) => {
        const check = (room: RoomView) => {
          if (room.viewers !== n) return;
          host.off('room:state', check);
          resolve();
        };
        host.on('room:state', check);
      });
    const first = open();
    await must(first, 'room:watch', { code });
    let left = count(0);
    first.disconnect();
    await left;
    const second = open();
    await must(second, 'room:watch', { code });
    left = count(0);
    await create(second, 'Own room');
    await left;
  });

  it('accepts a code in lower case', async () => {
    await boot();
    const { room } = await create(open());
    const joined = await must(open(), 'room:join', { code: ` ${room.code.toLowerCase()} `, name: 'B', gender: 'woman' });
    expect(joined.room.seats.map((seat) => seat.gender)).toEqual(['man', 'woman']);
    expect(joined.color).toBe('yellow');
  });

  it('moves a seat to a new connection and closes the old one', async () => {
    await boot();
    const old = open();
    const { token, room } = await create(old);
    const replaced = new Promise<void>((resolve) => old.once('session:replaced', resolve));
    const again = await must(open(), 'room:resume', { token });
    await replaced;
    expect(again).toMatchObject({ color: 'red', room: { code: room.code } });
    await expect.poll(() => old.connected).toBe(false);
    expect(again.room.seats[0]!.connected).toBe(true);
  });

  it('revokes the token of someone who leaves', async () => {
    await boot();
    const a = open();
    const { token } = await create(a);
    await must(a, 'room:leave', {});
    expect(server.registry.size).toBe(0);
    expect(await ask(a, 'room:resume', { token })).toMatchObject({ error: 'NOT_FOUND' });
  });
});

it('plays a whole game over sockets, with a dropped connection part way', async () => {
  await boot();

  /** Plays whenever it is this seat's turn, and records what it was sent. */
  function autoplay(client: Client, session: Session) {
    const seen: GameUpdate[] = [];
    let live = true;
    // Requests are limited to 20 a second, so act a little slower than that.
    const act = (seq: number, game: RoomView['game']) => {
      setTimeout(() => actNow(seq, game), 55);
    };
    const actNow = (seq: number, game: RoomView['game']) => {
      if (!live || !game || game.phase === 'over' || game.current !== session.color) return;
      if (game.phase === 'roll') void ask(client, 'game:roll', { seq }).catch(() => {});
      else {
        const { token } = legalMoves(game)[0]!;
        void ask(client, 'game:move', { seq, token }).catch(() => {});
      }
    };
    client.on('room:state', (view) => act(view.seq, view.game));
    client.on('game:update', (update) => {
      seen.push(update);
      act(update.seq, update.game);
    });
    act(session.room.seq, session.room.game);
    return { seen, stop: () => (live = false) };
  }

  const a = open();
  let b = open();
  const [idA, idB] = ['a'.repeat(32), 'b'.repeat(32)];
  const first = await must(a, 'room:create', { name: 'A', gender: 'man', player: idA, rules: DEFAULT_RULES });
  expect(JSON.stringify(first.room)).not.toContain(idA);
  const second = await must(b, 'room:join', { code: first.room.code, name: 'B', gender: 'woman', player: idB });
  const playerA = autoplay(a, first);
  const playerB = autoplay(b, second);
  await must(a, 'room:start', {});

  await expect.poll(() => playerA.seen.length, { timeout: 20_000 }).toBeGreaterThan(10);
  playerB.stop();
  b.disconnect();
  b = open();
  const resumed = await must(b, 'room:resume', { token: second.token });
  expect(resumed.color).toBe('yellow');
  expect(resumed.room.game).not.toBeNull();
  const again = autoplay(b, resumed);

  await expect.poll(() => playerA.seen.length, { timeout: 20_000 }).toBeGreaterThan(20);
  // A bot takes over this seat, which must not disturb the other player.
  await must(b, 'room:leave', {});
  await expect
    .poll(() => playerA.seen.at(-1)!.game.phase, { timeout: 60_000, interval: 100 })
    .toBe('over');
  expect(playerA.seen.map((u) => u.seq)).toEqual(playerA.seen.map((_, i) => i + 2));
  expect(again.seen.length).toBeGreaterThan(0);

  const { top, me } = await must(a, 'leaders:list', { period: 'week', player: idB });
  expect(top.map((leader) => leader.name).sort()).toEqual(['A', 'B']);
  expect(me).toMatchObject({ name: 'B', matches: 1, wins: 0 }); // They left.
}, 90_000);

describe('config', () => {
  it('reads the list of allowed origins', () => {
    expect(readConfig({}).origins).toBeNull();
    const { origins } = readConfig({ WEB_ORIGINS: 'https://a.test/, https://b.test' });
    expect([...origins!]).toEqual(['https://a.test', 'https://b.test']);
    expect(() => readConfig({ WEB_ORIGINS: 'not a url' })).toThrow();
    expect(readConfig({}).entriesPerMinute).toBe(20);
    expect(readConfig({}).dataFile).toMatch(/data.ludo\.db$/);
    expect(readConfig({ DATA_FILE: '/x/y.db' }).dataFile).toBe('/x/y.db');
    expect(readConfig({}).trustProxy).toBe(false);
    expect(readConfig({ TRUST_PROXY: '1' }).trustProxy).toBe(true);
    expect(() => readConfig({ TRUST_PROXY: 'yes' })).toThrow();
  });
});

describe('returning after closing the browser', () => {
  it('says whether a seat is still there, without taking it', async () => {
    await boot();
    const [host, guest] = [open(), open()];
    const { room } = await create(host);
    const { token } = await must(guest, 'room:join', { code: room.code, name: 'B', gender: 'man' });
    await must(host, 'room:start', {});
    const replaced = vi.fn();
    guest.on('session:replaced', replaced);
    const later = open();
    expect(await must(later, 'room:peek', { token })).toEqual({ code: room.code, connected: true });
    expect(replaced).not.toHaveBeenCalled();

    guest.disconnect();
    await expect
      .poll(() => must(later, 'room:peek', { token }))
      .toEqual({ code: room.code, connected: false });
    expect(await must(later, 'room:resume', { token })).toMatchObject({ color: 'yellow' });

    await must(later, 'room:leave', {});
    expect(await ask(later, 'room:peek', { token })).toEqual({ ok: false, error: 'NOT_FOUND' });
  });
});

describe('chat', () => {
  async function table() {
    await boot();
    const [host, guest] = [open(), open()];
    const { room } = await create(host);
    await must(guest, 'room:join', { code: room.code, name: 'B', gender: 'man' });
    return { host, guest, code: room.code };
  }

  it('goes to players and viewers, and to those who come in later', async () => {
    const { host, guest, code } = await table();
    await must(host, 'room:start', {});
    const viewer = open();
    await must(viewer, 'room:watch', { code });
    const heard = [host, viewer].map((c) => new Promise((resolve) => c.once('chat:message', resolve)));
    // Bengali needs the joiner in the middle. The line break and the direction mark go.
    await must(guest, 'chat:say', { text: ' \u09b0\u200d\u09cd\u09af\nhi\u202E ' });
    const message = { id: 1, color: 'yellow', name: 'B', text: '\u09b0\u200d\u09cd\u09af hi' };
    expect(await Promise.all(heard)).toEqual([message, message]);

    const late = open();
    const history = new Promise((resolve) => late.once('chat:history', resolve));
    await must(late, 'room:watch', { code });
    expect(await history).toEqual([message]);
  });

  it('sends reactions, but does not keep them', async () => {
    const { host, guest, code } = await table();
    await must(host, 'room:start', {});
    const seen = new Promise((resolve) => guest.once('chat:reaction', resolve));
    await must(host, 'chat:react', { reaction: '🔥' });
    expect(await seen).toEqual({ id: 1, color: 'red', name: 'A', reaction: '🔥' });
    const late = open();
    const history = new Promise((resolve) => late.once('chat:history', resolve));
    await must(late, 'room:watch', { code });
    expect(await history).toEqual([]);
  });

  it('stops someone who sends too much, and leaves their play alone', async () => {
    const { host } = await table();
    await must(host, 'room:start', {});
    const replies = [];
    for (let i = 0; i < 7; i++) replies.push((await ask(host, 'chat:say', { text: `${i}` })).ok);
    expect(replies).toEqual([true, true, true, true, true, false, false]);
    await must(host, 'game:roll', { seq: 1 });
  });
});
