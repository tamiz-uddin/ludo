import type { Color } from '@ludo/engine';
import { MODES, applyMove, applyRoll, createGame, dieChances, perColor } from '@ludo/engine';
import type { Action, GameUpdate } from '@ludo/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { rollDie } from '../lib/dice.ts';
import {
  DEFAULT_PHOTO_PREFS,
  selectCanAct,
  selectLayout,
  selectOnlyMove,
  useGame,
  describe as describeEvents,
} from '../lib/store.ts';

const names = { ...perColor(() => ''), red: 'Ann', green: 'Bob', yellow: 'Cat', blue: 'Dan' };
const store = () => useGame.getState();

/** Make the next secure random numbers produce these die values. */
function loadDice(...values: number[]) {
  vi.spyOn(crypto, 'getRandomValues').mockImplementation((array) => {
    const chances = dieChances(store().game!);
    const value = values.shift()!;
    const below = chances.slice(0, value - 1).reduce((a, b) => a + b, 0);
    (array as unknown as Uint32Array)[0] = (below + chances[value - 1]! / 2) * 2 ** 32;
    return array;
  });
}

function finishAnimation() {
  const id = store().pending!.id;
  store().land(id);
  store().settle(id);
}

beforeEach(() => store().start({ red: 'person', yellow: 'person' }, names, {}));
afterEach(() => vi.restoreAllMocks());

describe('turn flow', () => {
  it('keeps the old state and hides the value until the die lands', () => {
    loadDice(6);
    store().roll();
    expect(store().game!.phase).toBe('roll');
    expect(store().message).toBe('');
    store().land(store().pending!.id);
    expect(store()).toMatchObject({ face: 6, message: 'Ann rolled 6.' });
    store().settle(store().pending!.id);
    expect(store().game!.phase).toBe('move');
  });

  it('ignores input while something is animating', () => {
    loadDice(6, 5);
    store().roll();
    const { pending } = store();
    store().roll();
    store().move(0);
    expect(store().pending).toBe(pending);
  });

  it('ignores a late callback from an earlier animation or game', () => {
    loadDice(6, 6);
    store().roll();
    const old = store().pending!.id;
    store().rematch();
    store().roll();
    store().land(old);
    store().settle(old);
    expect(store().pending).toMatchObject({ landed: false });
  });

  it('ignores tokens that cannot move', () => {
    loadDice(6);
    store().move(0);
    expect(store().pending).toBeNull();
    store().roll();
    finishAnimation();
    store().move(9);
    expect(store().pending).toBeNull();
  });

  it('moves a token and hands over when nothing can move', () => {
    loadDice(6, 3, 2);
    store().roll();
    finishAnimation();
    store().move(1);
    finishAnimation();
    expect(store().game!.tokens.red).toEqual([-1, 0, -1, -1]);
    store().roll();
    finishAnimation();
    store().move(1);
    finishAnimation();
    expect(store().game!.current).toBe('yellow');
    store().roll();
    finishAnimation();
    expect(store()).toMatchObject({ message: 'Cat rolled 2. No token can move.' });
    expect(store().game!.current).toBe('red');
  });
});

describe('the only move', () => {
  const YARD = [-1, -1, -1, -1];

  function waiting(die: number, red: number[], seat: 'person' | 'easy' = 'person') {
    const base = createGame(['red', 'yellow']);
    const tokens = { ...base.tokens, red, yellow: YARD };
    const game = { ...base, tokens, phase: 'move' as const, die };
    store().restore({ game, names, seats: { red: seat, yellow: 'person' } });
    return selectOnlyMove(store());
  }

  it('is the single token out on the board', () => {
    expect(waiting(3, [-1, 10, -1, -1])).toBe(1);
  });

  it('is left to the player when a six could also release a token', () => {
    expect(waiting(6, [-1, 10, -1, -1])).toBeNull();
  });

  it('is left to the player when two tokens can move', () => {
    expect(waiting(3, [4, 10, -1, -1])).toBeNull();
  });

  it('is a pair, when nothing else can move', () => {
    expect(waiting(4, [10, 10, -1, -1])).toBe(0);
    expect(waiting(4, [10, 10, 30, -1])).toBeNull();
    // Together on a star, but free to go apart.
    expect(waiting(4, [8, 8, -1, -1])).toBeNull();
  });

  it('skips tokens that cannot use the roll', () => {
    expect(waiting(5, [54, 10, 56, -1])).toBe(1);
  });

  it('is never taken for a bot, or before the roll', () => {
    expect(waiting(3, [-1, 10, -1, -1], 'easy')).toBeNull();
    store().start({ red: 'person', yellow: 'person' }, names, {});
    expect(selectOnlyMove(store())).toBeNull();
  });
});

describe('bots', () => {
  it('lets only the right kind of player act', () => {
    store().start({ red: 'easy', yellow: 'person' }, names, {});
    loadDice(6, 3);
    store().roll();
    expect(store().pending).toBeNull();
    expect(selectCanAct(store())).toBe(false);
    store().roll('bot');
    finishAnimation();
    store().move(0);
    expect(store().pending).toBeNull();
    store().move(0, 'bot');
    finishAnimation();
    expect(store().game!.tokens.red[0]).toBe(0);
  });

  it('does not let a bot act for a person', () => {
    store().roll('bot');
    expect(store().pending).toBeNull();
    expect(selectCanAct(store())).toBe(true);
  });

  it('stands in for a person who asks, until they are back', () => {
    store().start({ red: 'person', yellow: 'person' }, names, {});
    store().setAway('red', true);
    expect(selectCanAct(store())).toBe(false);
    loadDice(1);
    store().roll();
    expect(store().pending).toBeNull();
    store().roll('bot');
    finishAnimation();
    expect(store().game!.current).toBe('yellow');
    expect(selectCanAct(store())).toBe(true);
    store().setAway('red', false);
    expect(store().away).toEqual([]);
  });

  it('keeps the same seats for a rematch', () => {
    store().start({ red: 'person', blue: 'hard' }, names, {});
    store().rematch();
    expect(store().seats).toEqual({ red: 'person', blue: 'hard' });
    expect(store().game!.players).toEqual(['red', 'blue']);
  });
});

describe('online play', () => {
  const request = { roll: vi.fn(async () => {}), move: vi.fn(async () => {}) };
  const seats = { red: 'person', yellow: 'person' } as const;

  /** The updates a server would send for these dice and tokens. */
  function serverUpdates(...actions: Action[]): GameUpdate[] {
    let game = createGame(['red', 'yellow']);
    return actions.map((action, i) => {
      game = (action.kind === 'roll' ? applyRoll(game, action.value) : applyMove(game, action.token))
        .state;
      return { seq: i + 2, action, game, turnMs: null };
    });
  }
  const join = (me: 'red' | 'yellow' = 'red', extra = {}) =>
    store().sync({
      me,
      seq: 1,
      game: createGame(['red', 'yellow']),
      names,
      seats,
      photoPrefs: DEFAULT_PHOTO_PREFS,
      deal: 0,
      inControl: true,
      request,
      ...extra,
    });

  beforeEach(() => {
    vi.clearAllMocks();
    store().leave();
  });

  it('asks the server instead of rolling, once per turn', () => {
    join();
    store().roll();
    store().roll();
    expect(request.roll).toHaveBeenCalledExactlyOnceWith(1);
    expect(store().pending).toBeNull();
  });

  it('allows input again after a refusal', async () => {
    join();
    store().roll();
    expect(selectCanAct(store())).toBe(false);
    await vi.waitFor(() => expect(selectCanAct(store())).toBe(true));
  });

  it("ignores input on someone else's turn, or while a bot stands in", () => {
    join('yellow');
    store().roll();
    store().leave();
    join('red', { inControl: false });
    store().roll();
    expect(request.roll).not.toHaveBeenCalled();
  });

  it('plays updates one after another', () => {
    join();
    const [roll, move] = serverUpdates({ kind: 'roll', value: 6 }, { kind: 'move', token: 1 });
    store().receive(roll!);
    store().receive(move!);
    expect(store().pending).toMatchObject({ kind: 'roll', value: 6 });
    finishAnimation();
    expect(store().pending).toMatchObject({ kind: 'move' });
    finishAnimation();
    expect(store().game).toEqual(move!.game);
    store().receive(roll!); // A repeat changes nothing.
    expect(store().pending).toBeNull();
  });

  it('jumps to the latest state after missing an update', () => {
    join();
    const [, move] = serverUpdates({ kind: 'roll', value: 6 }, { kind: 'move', token: 1 });
    store().receive(move!);
    expect(store()).toMatchObject({ pending: null, game: move!.game });
  });

  it('shows the right face after skipping a roll', () => {
    join();
    const [, , roll] = serverUpdates(
      { kind: 'roll', value: 6 },
      { kind: 'move', token: 1 },
      { kind: 'roll', value: 4 },
    );
    store().receive(roll!);
    expect(store()).toMatchObject({ pending: null, face: 4 });
  });

  it('applies a same-seq correction instead of ignoring it', () => {
    join();
    const corrected = {
      ...createGame(['red', 'yellow']),
      tokens: { ...createGame(['red', 'yellow']).tokens, red: [3, -1, -1, -1] },
    };
    join('red', { seq: 1, game: corrected });
    expect(store().game).toEqual(corrected);
    // An older seq is still stale and changes nothing.
    join('red', { seq: 0, game: createGame(['red', 'yellow']) });
    expect(store().game).toEqual(corrected);
  });

  it('narrates and shows the die when skipping an animation in a hidden tab', () => {
    join();
    vi.stubGlobal('document', { hidden: true });
    const [roll] = serverUpdates({ kind: 'roll', value: 6 });
    store().receive(roll!);
    expect(store()).toMatchObject({ pending: null, face: 6, message: 'Ann rolled 6.' });
    vi.unstubAllGlobals();
  });

  it('an older request settling late does not unlock a newer one, and rejection unlocks', async () => {
    let answerFirst!: () => void;
    let rejectSecond!: (error: Error) => void;
    const slow = {
      roll: vi.fn(() => new Promise<void>((resolve) => (answerFirst = resolve))),
      move: vi.fn(() => new Promise<void>((_, reject) => (rejectSecond = reject))),
    };
    join('red', { request: slow });
    store().roll();
    expect(store().remote?.asking).toBe(true);
    const [roll] = serverUpdates({ kind: 'roll', value: 6 });
    store().receive(roll!);
    finishAnimation();
    store().move(0);
    expect(store().remote?.asking).toBe(true);
    answerFirst();
    await Promise.resolve();
    await Promise.resolve();
    expect(store().remote?.asking).toBe(true); // Still waiting on the move.
    rejectSecond(new Error('refused'));
    await vi.waitFor(() => expect(store().remote?.asking).toBe(false));
  });

  it('keeps animating when only the seats change, and jumps ahead when behind', () => {
    join();
    const [roll, move] = serverUpdates({ kind: 'roll', value: 6 }, { kind: 'move', token: 1 });
    store().receive(roll!);
    join('red', { seq: 2, game: roll!.game });
    expect(store().pending).not.toBeNull();
    join('red', { seq: 3, game: move!.game });
    expect(store()).toMatchObject({ pending: null, game: move!.game });
  });
});

describe('what just happened', () => {
  it('says why a token goes round again', () => {
    const start = createGame(['red', 'yellow'], MODES.master);
    const game = { ...start, tokens: { ...start.tokens, red: [48, -1, -1, -1] } };
    const names = perColor((c) => c);
    const say = (from: typeof game) =>
      describeEvents(applyMove(applyRoll(from, 5).state, 0).events, names, from);
    expect(say(game)).toMatch(/needs a capture/);
    expect(say({ ...game, captures: { ...game.captures, red: 1 } })).not.toMatch(/needs a capture/);
  });
});

describe('rollDie', () => {
  it('produces every face', () => {
    const game = createGame(['red', 'yellow']);
    const faces = Array.from({ length: 500 }, () => rollDie(game));
    expect(new Set(faces)).toEqual(new Set([1, 2, 3, 4, 5, 6]));
  });
});

describe('restore', () => {
  it('migrates legacy genders to photo preferences', () => {
    const game = createGame(['red', 'yellow']);
    useGame.getState().restore({
      game,
      names,
      seats: { red: 'person', yellow: 'person' },
      genders: { red: 'woman', yellow: 'man' },
    });
    expect(useGame.getState().photoPrefs).toMatchObject({ red: 'actors', yellow: 'actresses' });
  });

  it('shows the roll that is waiting to be played', () => {
    const game = { ...createGame(['red', 'yellow']), phase: 'move' as const, die: 6 };
    useGame.getState().restore({ game, names: useGame.getState().names, seats: {} });
    expect(useGame.getState()).toMatchObject({ game, face: 6, pending: null, remote: null });
  });

  it('completes a game saved before there was a board for six', () => {
    const { board: _, rules, ...game } = createGame(['red', 'yellow']);
    const { tokensToFinish: __, ...oldRules } = rules;
    const four = <T,>({ red, green, yellow, blue }: Record<Color, T>) => ({ red, green, yellow, blue });
    const old = { ...game, rules: oldRules, tokens: four(game.tokens), captures: four(game.captures) };
    useGame.getState().restore({ game: old as never, names, seats: {} });
    expect(useGame.getState().game).toEqual(createGame(['red', 'yellow']));
  });
});

describe('whose yard is nearest', () => {
  const corner = (color: Color) => selectLayout(useGame.getState()).yardCentre(color);

  it('is the first person on this device, whatever their colour', () => {
    useGame.setState({ remote: null, seats: { red: 'hard', green: 'person', yellow: 'person' } });
    expect(corner('green')).toEqual([-4.5, 4.5]);
    useGame.setState({ seats: { red: 'hard', blue: 'easy' } });
    expect(corner('red')).toEqual([-4.5, -4.5]);
  });

  it('is the player online, and nobody for viewers', () => {
    const remote = {
      seq: 0,
      queue: [],
      asking: false,
      inControl: true,
      request: { roll: async () => {}, move: async () => {} },
    };
    const seats = { red: 'person', yellow: 'person' } as const;
    useGame.setState({ seats, remote: { ...remote, me: 'yellow' } });
    expect(corner('yellow')).toEqual([-4.5, 4.5]);
    useGame.setState({ remote: { ...remote, me: null } });
    expect(corner('red')).toEqual([-4.5, -4.5]);
  });
});
