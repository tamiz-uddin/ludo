import { BOARDS, DEFAULT_RULES, SIX_PLAYER_RULES } from '@ludo/engine';
import type { Color, GameState } from '@ludo/engine';
import type { ChatMessage, GameUpdate, RoomView } from '@ludo/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_CONFIG } from '../../server/config.ts';
import { RequestError } from '../../server/errors.ts';
import { Room } from '../../server/room.ts';
import type { RoomOptions } from '../../server/room.ts';

const { turnMs, offlineTurnMs, lobbyGraceMs, emptyRoomMs, pauseMs } = DEFAULT_CONFIG;

function setup(...dice: number[]) {
  const updates: GameUpdate[] = [];
  const removed: Color[] = [];
  const said: ChatMessage[] = [];
  const system: string[] = [];
  let last: RoomView | undefined;
  const onClosed = vi.fn();
  const onViewersDone = vi.fn();
  const onWon = vi.fn();
  const room = new Room('ABCDE', DEFAULT_RULES, DEFAULT_CONFIG, {
    rollDie: () => dice.shift() ?? 1,
    onState: (view) => (last = view),
    onUpdate: (update) => updates.push(update),
    onMessage: (message) => said.push(message),
    onReaction: () => {},
    onSwapped: () => {},
    onRemoved: (color) => removed.push(color),
    onViewersDone,
    onWon,
    onClosed,
    onSystemMessage: (message) => system.push(message.text),
  });
  room.join('A');
  room.join('B');
  const seat = (color: Color) => room.view().seats.find((s) => s.color === color);
  return { room, updates, removed, said, system, onClosed, onViewersDone, onWon, seat, lastState: () => last! };
}

function refused(code: string, run: () => void) {
  expect(run).toThrow(RequestError);
  expect(run).toThrow(code);
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('lobby', () => {
  it('seats two players opposite each other, and makes the first the host', () => {
    const { room } = setup();
    expect(room.view()).toMatchObject({ host: 'red', game: null });
    expect(room.view().seats.map((s) => s.color)).toEqual(['red', 'yellow']);
  });

  it('picks new photos for each game, the same for everyone in the room', () => {
    const deals = [0.25, 0.75].map((random) => {
      const { room, lastState } = setup();
      const spy = vi.spyOn(Math, 'random').mockReturnValue(random);
      room.start('red');
      spy.mockRestore();
      expect(lastState().deal).toBe(room.view().deal);
      return room.view().deal;
    });
    expect(deals).toEqual([25_000, 75_000]);
  });

  it('refuses a fifth player, and anyone once the game has started', () => {
    const { room } = setup();
    room.join('C');
    room.join('D');
    refused('FULL', () => room.join('E'));
    room.start('red');
    refused('STARTED', () => room.join('E'));
  });

  it('lets only the host start and manage bots, and never replace a person', () => {
    const { room } = setup();
    refused('NOT_HOST', () => room.start('yellow'));
    refused('NOT_HOST', () => room.setBot('yellow', 'blue', 'easy'));
    refused('NOT_ALLOWED', () => room.setBot('red', 'yellow', null));
    room.setBot('red', 'blue', 'expert');
    expect(room.view().seats).toHaveLength(3);
    expect(room.view().seats[2]!.name).not.toBe('');
    room.setBot('red', 'blue', null);
    expect(room.view().seats).toHaveLength(2);
  });

  it('needs two players', () => {
    const { room } = setup();
    room.leave('yellow');
    refused('NEED_PLAYERS', () => room.start('red'));
  });

  it('passes the host role on, and closes when the last person leaves', () => {
    const { room, onClosed } = setup();
    room.setBot('red', 'blue', 'easy');
    room.leave('red');
    expect(room.view().host).toBe('yellow');
    room.leave('yellow');
    expect(onClosed).toHaveBeenCalledOnce();
  });

  it('frees the seat of someone who stays offline', () => {
    const { room, seat, removed } = setup();
    room.setConnected('yellow', false);
    vi.advanceTimersByTime(lobbyGraceMs - 1);
    expect(seat('yellow')).toBeDefined();
    vi.advanceTimersByTime(1);
    expect(seat('yellow')).toBeUndefined();
    expect(removed).toEqual(['yellow']);
  });
});

describe('team games', () => {
  function teamRoom(options = {}) {
    const swaps: [Color, Color][] = [];
    const hooks = {
      rollDie: () => 1,
      onState: () => {},
      onUpdate: () => {},
      onMessage: () => {},
      onReaction: () => {},
      onSwapped: (a: Color, b: Color) => void swaps.push([a, b]),
      onRemoved: () => {},
      onViewersDone: () => {},
      onWon: () => {},
      onClosed: () => {},
    };
    const room = new Room('ABCDE', { ...DEFAULT_RULES, teams: true }, DEFAULT_CONFIG, hooks, options);
    room.join('A');
    room.join('B');
    const names = () => Object.fromEntries(room.view().seats.map((s) => [s.color, s.name]));
    return { room, swaps, names };
  }

  it('fill the empty seats with bots', () => {
    const { room } = teamRoom();
    room.start('red');
    expect(room.view().game?.players).toHaveLength(4);
    expect(room.view().seats.map((s) => s.bot)).toEqual([null, 'medium', null, 'medium']);
  });

  it('let players change seats, but only the host swap with a person', () => {
    const { room, swaps, names } = teamRoom();
    refused('NOT_HOST', () => room.takeSeat('yellow', 'red'));
    room.takeSeat('yellow', 'blue');
    expect(names()).toEqual({ red: 'A', blue: 'B' });
    room.takeSeat('red', 'blue');
    expect(names()).toEqual({ red: 'B', blue: 'A' });
    expect(room.view().host).toBe('blue');
    room.setBot('blue', 'yellow', 'easy');
    room.takeSeat('red', 'yellow');
    expect(room.view().seats.map((s) => [s.color, s.bot])).toEqual([
      ['red', 'easy'],
      ['yellow', null],
      ['blue', null],
    ]);
    expect(swaps).toEqual([['yellow', 'blue'], ['red', 'blue'], ['red', 'yellow']]);
    room.start('blue');
    refused('STARTED', () => room.takeSeat('blue', 'green'));
  });

  it('free the right seat when someone who moved goes offline', () => {
    const { room, names } = teamRoom();
    room.setConnected('yellow', false);
    room.takeSeat('red', 'yellow');
    vi.advanceTimersByTime(lobbyGraceMs);
    expect(names()).toEqual({ yellow: 'A' });
  });

  it('do not let strangers in a quick match move', () => {
    const { room } = teamRoom({ isPublic: true });
    refused('NOT_ALLOWED', () => room.takeSeat('yellow', 'blue'));
    vi.advanceTimersByTime(DEFAULT_CONFIG.quickStartMs);
    expect(room.view().seats).toHaveLength(4);
  });
});

describe('quick match', () => {
  const { quickStartMs, quickGraceMs } = DEFAULT_CONFIG;

  function gather() {
    const removed: Color[] = [];
    const hooks = {
      rollDie: () => 1,
      onState: () => {},
      onUpdate: () => {},
      onMessage: () => {},
      onReaction: () => {},
      onSwapped: () => {},
      onRemoved: (color: Color) => removed.push(color),
      onViewersDone: () => {},
      onWon: () => {},
      onClosed: () => {},
    };
    const room = new Room('ABCDE', DEFAULT_RULES, DEFAULT_CONFIG, hooks, { isPublic: true });
    room.join('A');
    return { room, removed };
  }

  it('waits for a second person, then starts by itself', () => {
    const { room } = gather();
    vi.advanceTimersByTime(quickStartMs * 3);
    expect(room.view()).toMatchObject({ isPublic: true, startMs: null, game: null });
    room.join('B');
    expect(room.view().startMs).toBe(quickStartMs);
    vi.advanceTimersByTime(4000);
    room.join('C'); // Joining late does not hold everyone up.
    expect(room.view().startMs).toBe(quickStartMs - 4000);
    vi.advanceTimersByTime(quickStartMs - 4000);
    expect(room.view().game!.players).toEqual(['red', 'green', 'yellow']);
    expect(room.view().startMs).toBeNull();
    expect(room.isGathering(false)).toBe(false);
  });

  it('starts sooner when full', () => {
    const { room } = gather();
    for (const name of ['B', 'C', 'D']) room.join(name);
    expect(room.isGathering(false)).toBe(false);
    vi.advanceTimersByTime(2000);
    expect(room.view().game).not.toBeNull();
  });

  it('stops the countdown when someone drops out, and gives up their seat', () => {
    const { room, removed } = gather();
    room.join('B');
    room.setConnected('yellow', false);
    expect(room.view().startMs).toBeNull();
    vi.advanceTimersByTime(quickGraceMs);
    expect(removed).toEqual(['yellow']);
    vi.advanceTimersByTime(quickStartMs);
    expect(room.view().game).toBeNull();
  });

  it('starts without anyone who is offline', () => {
    const { room, removed } = gather();
    room.join('B');
    room.join('C');
    vi.advanceTimersByTime(quickStartMs - 1000);
    room.setConnected('red', false);
    vi.advanceTimersByTime(1000);
    expect(removed).toEqual(['red']);
    expect(room.view().game!.players).toEqual(['green', 'yellow']);
  });

  it('gives nobody control over it', () => {
    const { room } = gather();
    room.join('B');
    refused('NOT_ALLOWED', () => room.start('red'));
    refused('NOT_ALLOWED', () => room.setBot('red', 'blue', 'easy'));
  });
});

describe('play', () => {
  it('rolls on the server and numbers each update', () => {
    const { room, updates } = setup(6);
    room.start('red');
    const { seq } = room.view();
    room.play('red', seq, { kind: 'roll' });
    room.play('red', seq + 1, { kind: 'move', token: 2 });
    expect(updates.map((u) => [u.seq, u.action])).toEqual([
      [seq + 1, { kind: 'roll', value: 6 }],
      [seq + 2, { kind: 'move', token: 2 }],
    ]);
    expect(updates[1]!.game.tokens.red[2]).toBe(0);
  });

  it('refuses the wrong player, stale or repeated input, and illegal moves', () => {
    const { room, updates } = setup(6);
    refused('NOT_ALLOWED', () => room.play('red', 0, { kind: 'roll' }));
    room.start('red');
    const { seq } = room.view();
    refused('NOT_ALLOWED', () => room.play('yellow', seq, { kind: 'roll' }));
    refused('NOT_ALLOWED', () => room.play('red', seq, { kind: 'move', token: 0 }));
    room.play('red', seq, { kind: 'roll' });
    refused('NOT_ALLOWED', () => room.play('red', seq, { kind: 'roll' }));
    refused('NOT_ALLOWED', () => room.play('red', seq + 1, { kind: 'roll' }));
    expect(updates).toHaveLength(1);
  });

  it('plays one step for someone who runs out of time, and leaves them in control', () => {
    const { room, updates, seat } = setup(6);
    room.start('red');
    vi.advanceTimersByTime(turnMs - 1);
    expect(updates).toHaveLength(0);
    vi.advanceTimersByTime(1);
    expect(updates).toHaveLength(1);
    expect(seat('red')!.away).toBe(false);
    room.play('red', room.view().seq, { kind: 'move', token: 0 });
    expect(updates).toHaveLength(2);
  });

  it('hands over to a bot after three misses in a row, until the player is back', () => {
    const { room, updates, seat } = setup(6, 6, 6);
    room.start('red');
    // A roll, a move and another roll, each after its animation and the full wait.
    while (!seat('red')!.away) vi.advanceTimersByTime(100);
    expect(updates).toHaveLength(3);
    refused('NOT_ALLOWED', () => room.play('red', room.view().seq, { kind: 'move', token: 0 }));
    vi.advanceTimersByTime(2000);
    expect(updates.length).toBeGreaterThan(1);
    room.back('red');
    expect(seat('red')!.away).toBe(false);
  });

  it('hands over to a bot at once when asked, until the player says they are back', () => {
    const { room, seat, updates } = setup();
    refused('NOT_ALLOWED', () => room.handOver('red'));
    room.start('red');
    room.handOver('red');
    expect(room.view().turnMs).toBeNull();
    expect(seat('red')!.away).toBe(true);
    vi.advanceTimersByTime(1000);
    expect(updates).toHaveLength(1);
    // A dropped connection does not take the turns back.
    room.setConnected('red', false);
    room.setConnected('red', true);
    expect(seat('red')!.away).toBe(true);
    room.back('red');
    expect(seat('red')!.away).toBe(false);
  });

  it('gives an offline player less time, and restores the clock without extending it', () => {
    const { room, seat, updates } = setup();
    room.start('red');
    vi.advanceTimersByTime(2000);
    // Dropping and returning over and over must not add time.
    for (let i = 0; i < 5; i++) {
      room.setConnected('red', false);
      vi.advanceTimersByTime(500);
      room.setConnected('red', true);
    }
    expect(room.view().turnMs).toBe(turnMs - 4500);
    room.setConnected('red', false);
    vi.advanceTimersByTime(offlineTurnMs);
    expect(seat('red')!.away).toBe(true);
    expect(updates).toHaveLength(1);
    room.setConnected('red', true);
    expect(seat('red')!.away).toBe(false);
  });

  it('replaces someone who leaves mid-game with a bot', () => {
    const { room, seat, updates } = setup();
    room.start('red');
    room.leave('red');
    expect(seat('red')).toMatchObject({ bot: 'medium' });
    expect(room.view().host).toBe('yellow');
    vi.advanceTimersByTime(1000);
    expect(updates).toHaveLength(1);
  });

  it('closes after nobody has been connected for a while', () => {
    const { room, onClosed } = setup();
    room.start('red');
    room.setConnected('red', false);
    room.setConnected('yellow', false);
    vi.advanceTimersByTime(emptyRoomMs - 1000);
    room.setConnected('red', true);
    vi.advanceTimersByTime(emptyRoomMs);
    expect(onClosed).not.toHaveBeenCalled();
    room.setConnected('red', false);
    vi.advanceTimersByTime(emptyRoomMs);
    expect(onClosed).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('plays a bot game to the end, then allows another', () => {
    let next = 0;
    const cycle = [6, 3, 5, 1, 6, 2, 4, 6, 5, 3, 1, 2, 4];
    const { room, updates, lastState } = setup();
    // Refill the dice with a fixed cycle that does not favour either player.
    (room as unknown as { hooks: { rollDie: () => number } }).hooks.rollDie = () =>
      cycle[next++ % cycle.length]!;
    room.start('red');
    refused('STARTED', () => room.start('red'));
    for (let i = 0; i < 5000 && room.view().game!.phase !== 'over'; i++) {
      vi.advanceTimersByTime(turnMs);
    }
    expect(room.view()).toMatchObject({ turnMs: null, game: { phase: 'over' } });
    expect(updates.map((u) => u.seq)).toEqual(updates.map((_, i) => i + 2));
    refused('NOT_HOST', () => room.toLobby('yellow'));
    room.setConnected('yellow', false);
    room.toLobby('red');
    expect(room.view()).toMatchObject({ game: null, seats: [{ color: 'red' }, {}] });
    vi.advanceTimersByTime(lobbyGraceMs);
    expect(room.view().seats).toHaveLength(1);
    room.join('C');
    room.start('red');
    refused('NOT_ALLOWED', () => room.toLobby('red'));
    expect(lastState().game!.phase).toBe('roll');
    expect(lastState().seq).toBe(updates.at(-1)!.seq + 2);
  });
});

describe('open rooms', () => {
  it('shows a room only once its host lists it', () => {
    const { room } = setup();
    expect(room.openRoom()).toBeNull();
    refused('NOT_HOST', () => room.setListed('yellow', true));
    room.setListed('red', true);
    expect(room.openRoom()).toEqual({
      code: 'ABCDE',
      hostName: 'A',
      quick: false,
      board: 4,
      teams: false,
      taken: ['red', 'yellow'],
    });
    room.setListed('red', false);
    expect(room.openRoom()).toBeNull();
  });

  it('hides a room that is full, playing or without its host', () => {
    const { room } = setup();
    room.setListed('red', true);
    // The host going away hands the room to someone present, so it stays open.
    room.setConnected('red', false);
    expect(room.openRoom()).toMatchObject({ hostName: 'B' });
    room.setConnected('red', true);
    room.setBot('yellow', 'green', 'easy');
    room.setBot('yellow', 'blue', 'easy');
    expect(room.openRoom()).toBeNull();
    room.setBot('yellow', 'blue', null);
    expect(room.openRoom()).not.toBeNull();
    room.start('yellow');
    expect(room.openRoom()).toBeNull();
    room.close();
  });
});

describe('viewers', () => {
  it('can watch only while there is a match, and never keep the room open', () => {
    const { room, onClosed, onViewersDone } = setup();
    refused('NOT_PLAYING', () => room.addViewer('v'));
    room.start('red');
    room.addViewer('v');
    room.addViewer('v');
    expect(room.view().viewers).toBe(1);
    room.removeViewer('v');
    expect(room.view().viewers).toBe(0);
    room.addViewer('w');
    room.leave('red');
    room.leave('yellow');
    expect(onViewersDone).toHaveBeenCalledOnce();
    expect(onClosed).toHaveBeenCalledOnce();
    refused('NOT_FOUND', () => room.addViewer('v'));
  });

  it('are limited in number', () => {
    const { room } = setup();
    room.start('red');
    for (let i = 0; i < 50; i++) room.addViewer(`v${i}`);
    refused('FULL', () => room.addViewer('one more'));
    room.close();
  });

  it('find only matches the host has listed', () => {
    const { room } = setup();
    room.setListed('red', true);
    expect(room.liveMatch()).toBeNull();
    room.start('red');
    expect(room.liveMatch()).toEqual({
      code: 'ABCDE',
      players: [
        { color: 'red', name: 'A' },
        { color: 'yellow', name: 'B' },
      ],
      board: 4,
      viewers: 0,
      teams: false,
    });
    room.setListed('red', false);
    expect(room.liveMatch()).toBeNull();
    room.close();
  });
});

describe('six seats', () => {
  function roomForSix(options: RoomOptions = {}) {
    const hooks = {
      rollDie: () => 1,
      onState: () => {},
      onUpdate: () => {},
      onMessage: () => {},
      onReaction: () => {},
      onSwapped: () => {},
      onRemoved: () => {},
      onViewersDone: () => {},
      onWon: () => {},
      onClosed: () => {},
    };
    const room = new Room('ABCDE', SIX_PLAYER_RULES, DEFAULT_CONFIG, hooks, { board: 6, ...options });
    room.join('A');
    room.join('B');
    return room;
  }

  it('fill from opposite sides, and hold six people', () => {
    const room = roomForSix();
    expect(room.view().seats.map((s) => s.color)).toEqual(['red', 'blue']);
    for (const name of ['C', 'D', 'E', 'F']) room.join(name);
    refused('FULL', () => room.join('G'));
    room.start('red');
    expect(room.view().game).toMatchObject({
      board: 6,
      players: ['red', 'green', 'pink', 'blue', 'yellow', 'purple'],
    });
  });

  it('take bots, and a room for four has no pink or purple', () => {
    const six = roomForSix();
    six.setBot('red', 'pink', 'expert');
    expect(six.view().seats.find((s) => s.color === 'pink')?.bot).toBe('expert');
    const { room } = setup();
    refused('NOT_ALLOWED', () => room.setBot('red', 'pink', 'hard'));
    refused('NOT_ALLOWED', () => room.takeSeat('red', 'purple'));
  });

  it('are kept apart from four in a quick match, and wait longer to fill', () => {
    const room = roomForSix({ isPublic: true });
    expect(room.isGathering(false)).toBe(false);
    expect(room.isGathering(false, 6)).toBe(true);
    expect(room.view().startMs).toBe(DEFAULT_CONFIG.quickStartMs * 3);
  });
});

describe('pausing', () => {
  it('stops the clock and every move, then gives a whole turn again', () => {
    const { room, updates } = setup();
    refused('NOT_ALLOWED', () => room.setPaused('red', true));
    room.start('red');
    vi.advanceTimersByTime(turnMs - 1000);
    refused('NOT_HOST', () => room.setPaused('yellow', true));
    room.setPaused('red', true);
    expect(room.view()).toMatchObject({ turnMs: null, pauseMs });
    vi.advanceTimersByTime(turnMs * 5);
    refused('NOT_ALLOWED', () => room.play('red', room.view().seq, { kind: 'roll' }));
    // Nothing that happens to a player starts the clock again.
    room.handOver('red');
    room.back('red');
    room.setConnected('red', false);
    room.setConnected('red', true);
    vi.advanceTimersByTime(turnMs * 5);
    expect(updates).toHaveLength(0);

    refused('NOT_HOST', () => room.setPaused('yellow', false));
    room.setPaused('red', false);
    expect(room.view()).toMatchObject({ turnMs, pauseMs: null });
    room.play('red', room.view().seq, { kind: 'roll' });
    expect(updates).toHaveLength(1);
  });

  it('holds bots still too', () => {
    const { room, updates } = setup();
    room.setBot('red', 'blue', 'easy');
    room.start('red');
    room.handOver('red');
    room.setPaused('red', true);
    vi.advanceTimersByTime(turnMs * 5);
    expect(updates).toHaveLength(0);
    room.setPaused('red', false);
    vi.advanceTimersByTime(turnMs);
    expect(updates.length).toBeGreaterThan(0);
  });

  it('ends by itself, and passes to the next host', () => {
    const { room } = setup();
    room.start('red');
    room.setPaused('red', true);
    room.leave('red');
    expect(room.view()).toMatchObject({ host: 'yellow', pauseMs });
    vi.advanceTimersByTime(1000);
    room.setPaused('yellow', false);
    vi.advanceTimersByTime(DEFAULT_CONFIG.pauseCooldownMs);
    room.setPaused('yellow', true);
    vi.advanceTimersByTime(pauseMs);
    expect(room.view().pauseMs).toBeNull();
  });

  it('is not for strangers in a quick match', () => {
    const { room } = setup();
    room.start('red');
    (room as unknown as { isPublic: boolean }).isPublic = true;
    refused('NOT_ALLOWED', () => room.setPaused('red', true));
  });
});

describe('results for the leaderboard', () => {
  /** A game where everyone's tokens are home but red's last, which needs a 1. */
  function nearlyWon(teams = false) {
    const onWon = vi.fn();
    const hooks = {
      rollDie: () => 1,
      onState: () => {},
      onUpdate: () => {},
      onMessage: () => {},
      onReaction: () => {},
      onSwapped: () => {},
      onRemoved: () => {},
      onViewersDone: () => {},
      onWon,
      onClosed: () => {},
    };
    const room = new Room('ABCDE', { ...DEFAULT_RULES, teams }, DEFAULT_CONFIG, hooks);
    for (const name of ['A', 'B', 'C']) room.join(name, 'actresses', `id-${name}`);
    room.setBot('red', 'blue', 'easy');
    room.start('red');
    const inside = room as unknown as { game: GameState };
    const { home } = BOARDS[4];
    const { tokens } = inside.game;
    inside.game = {
      ...inside.game,
      tokens: {
        ...tokens,
        red: [home, home, home, home - 1],
        yellow: teams ? [home, home, home, home] : tokens.yellow,
      },
      ranking: teams ? ['yellow'] : [],
      rolls: { ...inside.game.rolls, red: 12, yellow: 11 },
    };
    const win = () => {
      room.play('red', room.view().seq, { kind: 'roll' });
      room.play('red', room.view().seq, { kind: 'move', token: 3 });
    };
    return { room, onWon, win };
  }
  const outcome = (name: string, won: boolean) => ({ name, player: `id-${name}`, won });

  it('are sent once, as soon as someone wins, without bots', () => {
    const { room, onWon, win } = nearlyWon();
    win();
    expect(room.view().game!.phase).not.toBe('over'); // Still playing for second place.
    expect(onWon).toHaveBeenCalledExactlyOnceWith([
      outcome('A', true),
      outcome('B', false),
      outcome('C', false),
    ]);
    vi.advanceTimersByTime(turnMs * 20);
    expect(onWon).toHaveBeenCalledOnce();
  });

  it('count someone who left early as beaten', () => {
    const { room, onWon, win } = nearlyWon();
    room.leave('yellow');
    win();
    expect(onWon.mock.calls[0]![0]).toContainEqual(outcome('B', false));
  });

  it('do not count a match a bot finished for the winner', () => {
    const { room, onWon } = nearlyWon();
    room.handOver('red');
    vi.advanceTimersByTime(turnMs);
    expect(onWon).not.toHaveBeenCalled();
  });

  it('give both partners the win', () => {
    const { onWon, win } = nearlyWon(true);
    win();
    expect(onWon).toHaveBeenCalledExactlyOnceWith([
      outcome('A', true),
      outcome('B', true),
      outcome('C', false),
    ]);
  });
});

describe('chat', () => {
  it('reaches everyone, and keeps the latest for people who come later', () => {
    const { room, said } = setup();
    for (let i = 1; i <= 60; i++) room.say('red', `Message ${i}`);
    room.react('yellow', '🔥');
    expect(said).toHaveLength(60);
    expect(room.history).toHaveLength(50);
    expect(room.history.at(-1)).toEqual({ id: 60, color: 'red', name: 'A', text: 'Message 60' });
  });
});

describe('host transfer', () => {
  it('passes the host role on at once in the lobby, and returning does not reclaim it', () => {
    const { room } = setup();
    room.setConnected('red', false);
    expect(room.view().host).toBe('yellow');
    room.setConnected('red', true);
    expect(room.view().host).toBe('yellow');
    refused('NOT_HOST', () => room.start('red'));
    room.start('yellow');
  });

  it('passes the host role on at once when the game is over', () => {
    const { room } = setup();
    room.start('red');
    const inside = room as unknown as { game: GameState };
    inside.game = { ...inside.game, phase: 'over', ranking: ['red', 'yellow'] };
    room.setConnected('red', false);
    expect(room.view().host).toBe('yellow');
    room.toLobby('yellow');
    expect(room.view().game).toBeNull();
  });

  it('waits a while mid-game, in case the host is only reconnecting', () => {
    const { room } = setup();
    room.start('red');
    room.setConnected('red', false);
    vi.advanceTimersByTime(DEFAULT_CONFIG.hostTransferMs - 1);
    expect(room.view().host).toBe('red');
    room.setConnected('red', true);
    vi.advanceTimersByTime(DEFAULT_CONFIG.hostTransferMs);
    expect(room.view().host).toBe('red');
    room.setConnected('red', false);
    vi.advanceTimersByTime(DEFAULT_CONFIG.hostTransferMs);
    expect(room.view().host).toBe('yellow');
  });
});

describe('pause budget', () => {
  it('allows only so many pauses, with a rest between them', () => {
    const { room } = setup();
    room.start('red');
    for (let i = 0; i < DEFAULT_CONFIG.maxPauses; i++) {
      room.setPaused('red', true);
      room.setPaused('red', false);
      if (i === 0) refused('NOT_ALLOWED', () => room.setPaused('red', true));
      vi.advanceTimersByTime(DEFAULT_CONFIG.pauseCooldownMs);
    }
    refused('NOT_ALLOWED', () => room.setPaused('red', true));
  });
});

describe('chat safety', () => {
  it('stars out abusive words, in any room', () => {
    const { room, said } = setup();
    room.say('red', 'well played, you khanki');
    expect(said[0]!.text).toBe('well played, you ******');
    room.say('yellow', 'a classy move');
    expect(said[1]!.text).toBe('a classy move');
  });

  it('mutes a seat after two different reporters, and tells the room', () => {
    const { room, system } = setup();
    room.join('C');
    room.join('D');
    room.report('yellow', 'green');
    room.say('green', 'still here');
    room.report('yellow', 'green'); // The same reporter twice is still one.
    room.say('green', 'still here');
    room.report('blue', 'green');
    refused('NOT_ALLOWED', () => room.say('green', 'hello?'));
    refused('NOT_ALLOWED', () => room.react('green', '🔥'));
    expect(system).toEqual(['C has been muted in chat after being reported.']);
  });

  it('lets the host mute alone, and refuses self and bot reports', () => {
    const { room } = setup();
    room.setBot('red', 'blue', 'easy');
    refused('NOT_ALLOWED', () => room.report('red', 'red'));
    refused('NOT_ALLOWED', () => room.report('red', 'blue'));
    refused('NOT_ALLOWED', () => room.report('red', 'green'));
    room.report('red', 'yellow');
    refused('NOT_ALLOWED', () => room.say('yellow', 'hello?'));
  });

  it('refuses abusive and reserved names', () => {
    const { room } = setup();
    refused('INVALID', () => room.join('fuckface'));
    refused('INVALID', () => room.join('Admin'));
    refused('INVALID', () => room.join('ludo official'));
    room.join('Modesto');
  });
});

describe('counted matches', () => {
  /** Red is one step from winning; `identified` says who has a leaderboard id. */
  function nearlyWon(identified: boolean[], rolls = 23) {
    const onWon = vi.fn();
    const room = new Room('ABCDE', DEFAULT_RULES, DEFAULT_CONFIG, {
      rollDie: () => 1,
      onState: () => {},
      onUpdate: () => {},
      onMessage: () => {},
      onReaction: () => {},
      onSwapped: () => {},
      onRemoved: () => {},
      onViewersDone: () => {},
      onWon,
      onClosed: () => {},
    });
    room.join('A', 'actresses', identified[0] ? 'id-A' : undefined);
    room.join('B', 'actors', identified[1] ? 'id-B' : undefined);
    room.start('red');
    const inside = room as unknown as { game: GameState };
    const { home } = BOARDS[4];
    inside.game = {
      ...inside.game,
      tokens: { ...inside.game.tokens, red: [home, home, home, home - 1] },
      rolls: { ...inside.game.rolls, red: rolls },
    };
    const win = () => {
      room.play('red', room.view().seq, { kind: 'roll' });
      room.play('red', room.view().seq, { kind: 'move', token: 3 });
    };
    return { room, onWon, win };
  }

  it('need every human identified', () => {
    const { onWon, win } = nearlyWon([true, false]);
    win();
    expect(onWon).not.toHaveBeenCalled();
  });

  it('need enough rolls to be a real contest', () => {
    const { onWon, win } = nearlyWon([true, true], 5);
    win();
    expect(onWon).not.toHaveBeenCalled();
  });

  it('count when everyone is identified and the game was real', () => {
    const { onWon, win } = nearlyWon([true, true]);
    win();
    expect(onWon).toHaveBeenCalledExactlyOnceWith([
      { player: 'id-A', name: 'A', won: true },
      { player: 'id-B', name: 'B', won: false },
    ]);
  });
});

describe('room lifetime', () => {
  it('closes a lobby nobody is using', () => {
    const { room, onClosed } = setup();
    vi.advanceTimersByTime(DEFAULT_CONFIG.lobbyIdleMs - 1);
    expect(onClosed).not.toHaveBeenCalled();
    room.say('red', 'anyone there?');
    vi.advanceTimersByTime(DEFAULT_CONFIG.lobbyIdleMs - 1);
    expect(onClosed).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onClosed).toHaveBeenCalledOnce();
  });

  it('summarises itself for someone deciding whether to join', () => {
    const { room } = setup();
    expect(room.summary()).toMatchObject({
      code: 'ABCDE',
      hostName: 'A',
      board: 4,
      teams: false,
      listed: false,
      phase: 'lobby',
      seatsTaken: 2,
      seatsTotal: 4,
    });
    room.start('red');
    expect(room.summary().phase).toBe('playing');
  });
});
