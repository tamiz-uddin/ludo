import type { Level } from '@ludo/ai';
import { YARD, applyMove, applyRoll, boardOf, createGame, legalMoves, perColor } from '@ludo/engine';
import type { Color, GameEvent, GameState, Move, Result, Rules } from '@ludo/engine';
import type { GameUpdate } from '@ludo/protocol';
import { create } from 'zustand';
import { rollDie } from './dice.ts';
import { layoutFor } from './layout.ts';
import type { BoardLayout } from './layout.ts';
import { PLAYER_STYLE } from './players.ts';
import type { Names, PhotoPrefs, Seats } from './players.ts';
import { isPhotoPreference, photoPreferenceForGender } from './profile.ts';
import type { SavedGame } from './saved.ts';

/**
 * A result that is decided but still being animated. `game` stays at the old
 * state until the scene calls `settle`, so what is on screen never runs ahead.
 */
export type Pending =
  | {
      readonly id: number;
      readonly kind: 'roll';
      readonly value: number;
      readonly landed: boolean;
      readonly result: Result;
    }
  | { readonly id: number; readonly kind: 'move'; readonly move: Move; readonly result: Result };

type Actor = 'person' | 'bot';

/** Set while the server runs the game. This device then only asks and animates. */
export interface Remote {
  /** Null for someone who is only watching. */
  readonly me: Color | null;
  /** Number of the last update received. Later ones in `queue` are not yet shown. */
  readonly seq: number;
  readonly queue: readonly GameUpdate[];
  /** A request is on its way, so further input would be refused. */
  readonly asking: boolean;
  /** The connection is up, the game is not paused, and no bot is standing in for this player. */
  readonly inControl: boolean;
  readonly request: RemoteRequest;
}

/** Sends a request to the server. Resolves once it is accepted or refused. */
export interface RemoteRequest {
  roll: (seq: number) => Promise<unknown>;
  move: (seq: number, token: number) => Promise<unknown>;
}

export interface RemoteSync {
  me: Color | null;
  seq: number;
  game: GameState;
  names: Names;
  seats: Seats;
  photoPrefs: PhotoPrefs;
  /** @deprecated Legacy syncs sent genders instead; they are migrated to photoPrefs. */
  genders?: Partial<Record<Color, string>>;
  /** The same for everyone in the room. See `starFor`. */
  deal: number;
  inControl: boolean;
  request: RemoteRequest;
}

/** Skip ahead instead of animating when this many updates are waiting. */
const MAX_QUEUE = 4;

interface GameStore {
  game: GameState | null;
  names: Names;
  seats: Seats;
  /** People on this device whose turns a bot is playing for now. Online, the room says who. */
  away: readonly Color[];
  photoPrefs: PhotoPrefs;
  /** Picks which photos this game uses, so they vary from game to game. */
  deal: number;
  remote: Remote | null;
  pending: Pending | null;
  /** The face the die shows at rest. */
  face: number;
  message: string;
  /** The colours in `seats` are the ones in play. */
  start: (seats: Seats, names: Names, rules: Partial<Rules>, photoPrefs?: PhotoPrefs) => void;
  rematch: () => void;
  leave: () => void;
  /** Let a bot play for a person on this device, or give them back control. */
  setAway: (color: Color, away: boolean) => void;
  /** Carry on with a local game saved earlier. */
  restore: (saved: SavedGame) => void;
  /** Ignored unless it is that kind of player's turn, so people cannot play for bots. */
  roll: (by?: Actor) => void;
  move: (token: number, by?: Actor) => void;
  /** The die has stopped and its value can be shown. */
  land: (id: number) => void;
  /** The animation is over, so make its result current. */
  settle: (id: number) => void;
  /** Take on the server's view of the room, jumping to its game if this one is behind. */
  sync: (room: RemoteSync) => void;
  /** Animate one update from the server. */
  receive: (update: GameUpdate) => void;
}

const DEFAULT_NAMES: Names = perColor((c) => PLAYER_STYLE[c].label);

/** One line describing what just happened. Places mean nothing in a team game. */
export function describe(
  events: readonly GameEvent[],
  names: Names,
  game: Pick<GameState, 'board' | 'rules'>,
): string {
  const parts: string[] = [];
  for (const event of events) {
    if (event.type === 'rolled') parts.push(`${names[event.color]} rolled ${event.value}.`);
    if (event.type === 'forfeited') parts.push('Third six in a row, so the turn is lost.');
    if (event.type === 'noMove') parts.push('No token can move.');
    if (event.type === 'moved') {
      const hit = [...new Set(event.move.captures.map((c) => names[c.color]))];
      if (hit.length > 0) parts.push(`${names[event.move.color]} captured ${hit.join(' and ')}!`);
      if (event.move.from !== YARD && event.move.to < event.move.from) {
        parts.push(`${names[event.move.color]} needs a capture before going home, so the token goes round again.`);
      }
      if (event.move.to === boardOf(game).home) parts.push(`${names[event.move.color]} brought a token home!`);
    }
    if (event.type === 'finished') {
      const name = names[event.color];
      parts.push(game.rules.teams ? `${name} has ${game.rules.oneHomeWins ? 'a' : 'every'} token home.` : `${name} finished in place ${event.place}.`);
    }
  }
  return parts.join(' ');
}

let nextId = 1;

type Players = Pick<GameStore, 'seats' | 'away'>;

/** The bot playing this colour on this device, or null if a person is. */
export function botFor({ seats, away }: Players, color: Color): Level | null {
  const seat = seats[color] ?? 'person';
  if (seat !== 'person') return seat;
  return away.includes(color) ? 'medium' : null;
}

function isTurnOf(actor: Actor, game: GameState, players: Players): boolean {
  return (botFor(players, game.current) === null) === (actor === 'person');
}

/** Whether a person on this device can act now. */
export function selectCanAct({ game, pending, seats, away, remote }: GameStore): boolean {
  if (game === null || pending !== null || game.phase === 'over') return false;
  if (!remote) return isTurnOf('person', game, { seats, away });
  return (
    game.current === remote.me &&
    remote.inControl &&
    !remote.asking &&
    remote.queue.length === 0
  );
}

/**
 * The board as this device shows it, with the player's own yard nearest them. When several
 * people share a device it is the first one's, because turning the board every turn would be
 * dizzying. Viewers have no yard, so they see it with red at the top left.
 */
export function selectLayout({ game, seats, remote }: GameStore): BoardLayout {
  const { colors, size } = boardOf(game ?? { board: 4 });
  const near = remote ? remote.me : colors.find((color) => seats[color] === 'person');
  return layoutFor(near ?? colors.at(-1)!, size);
}

/** The one token a person here can move, or either of a lone pair. Null if there is a choice to make. */
export function selectOnlyMove(state: GameStore): number | null {
  if (!selectCanAct(state) || state.game?.phase !== 'move') return null;
  const moves = legalMoves(state.game);
  const [first, second] = moves;
  const isOnePair = moves.length === 2 && first!.pairedWith === second!.token;
  return moves.length === 1 || isOnePair ? first!.token : null;
}

/** Work out the animation for a server update, or null if it does not fit this state. */
function replay(game: GameState, update: GameUpdate): Pending | null {
  const { action } = update;
  try {
    if (action.kind === 'roll') {
      const { events } = applyRoll(game, action.value);
      const result = { state: update.game, events };
      return { id: nextId++, kind: 'roll', value: action.value, landed: false, result };
    }
    const move = legalMoves(game).find((m) => m.token === action.token);
    if (!move) return null;
    const { events } = applyMove(game, action.token);
    return { id: nextId++, kind: 'move', move, result: { state: update.game, events } };
  } catch {
    return null;
  }
}

export const DEFAULT_PHOTO_PREFS: PhotoPrefs = perColor(() => 'actresses');
/** @deprecated Use `DEFAULT_PHOTO_PREFS`. */
export const DEFAULT_GENDERS: PhotoPrefs = DEFAULT_PHOTO_PREFS;

/**
 * Fill in a full set of photo preferences from whatever was saved or sent: a current preference
 * wins, a legacy gender ('man'/'woman') migrates, anything damaged falls back to the default.
 */
export function normalizePhotoPrefs(
  prefs?: Partial<Record<Color, unknown>> | null,
  legacy?: Partial<Record<Color, unknown>> | null,
): PhotoPrefs {
  return perColor((color) => {
    const pref = prefs?.[color];
    if (isPhotoPreference(pref)) return pref;
    const gender = legacy?.[color] ?? pref;
    if (gender === 'man' || gender === 'woman') return photoPreferenceForGender(gender);
    return DEFAULT_PHOTO_PREFS[color];
  });
}
const newDeal = () => Math.floor(Math.random() * 100_000);

export const useGame = create<GameStore>((set, get) => ({
  game: null,
  names: DEFAULT_NAMES,
  seats: {},
  away: [],
  photoPrefs: DEFAULT_PHOTO_PREFS,
  deal: 0,
  remote: null,
  pending: null,
  face: 1,
  message: '',

  start: (seats, names, rules, photoPrefs) =>
    set({
      game: createGame(Object.keys(seats) as Color[], rules),
      seats,
      away: [],
      names,
      photoPrefs: normalizePhotoPrefs(photoPrefs),
      deal: newDeal(),
      remote: null,
      pending: null,
      face: 1,
      message: '',
    }),

  rematch: () => {
    const { game } = get();
    if (!game) return;
    set({
      game: createGame(game.players, game.rules, game.board),
      away: [],
      deal: newDeal(),
      pending: null,
      face: 1,
      message: '',
    });
  },

  setAway: (color, away) =>
    set((s) => ({ away: [...s.away.filter((c) => c !== color), ...(away ? [color] : [])] })),

  leave: () => set({ game: null, away: [], remote: null, pending: null, message: '' }),

  restore: ({ game: saved, names, seats, photoPrefs, genders, deal = 0 }) => {
    // A game saved by an older version may lack newer fields.
    const fresh = createGame(saved.players, saved.rules, saved.board);
    const game: GameState = {
      ...fresh,
      ...saved,
      rules: fresh.rules,
      tokens: { ...fresh.tokens, ...saved.tokens },
      sinceSix: { ...fresh.sinceSix, ...saved.sinceSix },
      captures: { ...fresh.captures, ...saved.captures },
      lost: { ...fresh.lost, ...saved.lost },
      rolls: { ...fresh.rolls, ...saved.rolls },
      sixes: { ...fresh.sixes, ...saved.sixes },
    };
    set({
      game,
      names: { ...DEFAULT_NAMES, ...names },
      seats,
      away: [],
      photoPrefs: normalizePhotoPrefs(photoPrefs, genders),
      deal,
      remote: null,
      pending: null,
      message: '',
      face: game.die ?? get().face,
    });
  },

  roll: (by = 'person') => {
    const { game, pending, seats, away, remote } = get();
    if (!game || pending || game.phase !== 'roll') return;
    if (remote) {
      if (by === 'person' && selectCanAct(get())) ask(remote.request.roll(remote.seq));
      return;
    }
    if (!isTurnOf(by, game, { seats, away })) return;
    const value = rollDie(game);
    set({
      pending: { id: nextId++, kind: 'roll', value, landed: false, result: applyRoll(game, value) },
      message: '',
    });
  },

  move: (token, by = 'person') => {
    const { game, pending, seats, away, remote } = get();
    if (!game || pending) return;
    const move = legalMoves(game).find((m) => m.token === token);
    if (!move) return;
    if (remote) {
      if (by === 'person' && selectCanAct(get())) ask(remote.request.move(remote.seq, token));
      return;
    }
    if (!isTurnOf(by, game, { seats, away })) return;
    set({
      pending: { id: nextId++, kind: 'move', move, result: applyMove(game, token) },
      message: '',
    });
  },

  land: (id) => {
    const { pending, names } = get();
    if (pending?.id !== id || pending.kind !== 'roll') return;
    set({
      pending: { ...pending, landed: true },
      face: pending.value,
      message: describe(pending.result.events, names, pending.result.state),
    });
  },

  settle: (id) => {
    const { pending, names, message } = get();
    if (pending?.id !== id) return;
    set({
      game: pending.result.state,
      pending: null,
      message:
        pending.kind === 'move'
          ? describe(pending.result.events, names, pending.result.state)
          : message,
    });
    playNext();
  },

  sync: ({ me, seq, game, names, seats, photoPrefs, genders, deal, inControl, request }) => {
    const { remote, pending } = get();
    const common = { names, seats, photoPrefs: normalizePhotoPrefs(photoPrefs, genders), deal };
    if (remote && remote.me === me && seq <= remote.seq) {
      // The same seq again is a correction to the state already shown (or being animated
      // towards), not a reason to jump. An older seq is simply stale.
      if (seq === remote.seq) {
        if (pending) {
          set({
            ...common,
            remote: { ...remote, inControl, request },
            pending: { ...pending, result: { ...pending.result, state: game } },
          });
          return;
        }
        if (remote.queue.length > 0) {
          const queue = remote.queue.map((update, i) =>
            i === remote.queue.length - 1 ? { ...update, game } : update,
          );
          set({ ...common, remote: { ...remote, queue, inControl, request } });
          return;
        }
        set({
          ...common,
          remote: { ...remote, inControl, request },
          game,
          ...(game.die !== null ? { face: game.die } : {}),
        });
        return;
      }
      set({ ...common, remote: { ...remote, inControl, request } });
      return;
    }
    set({
      ...common,
      remote: { me, seq, queue: [], asking: false, inControl, request },
      game,
      pending: null,
      message: '',
      ...(game.die !== null ? { face: game.die } : {}),
    });
  },

  receive: (update) => {
    const { remote, pending } = get();
    if (!remote || update.seq <= remote.seq) return;
    const next = { ...remote, seq: update.seq, asking: false };
    const missedSome = update.seq !== remote.seq + 1;
    // A hidden tab does not animate, so without this it would fall ever further behind.
    const hidden = typeof document !== 'undefined' && document.hidden;
    if (missedSome || hidden || remote.queue.length >= MAX_QUEUE) {
      // Skipping the animation should not skip the story: narrate from a replay when this
      // update follows the shown state, and always leave the die showing the right face.
      const { game, names } = get();
      const skipped = !missedSome && game ? replay(game, update) : null;
      set({
        game: update.game,
        remote: { ...next, queue: [] },
        pending: null,
        message: skipped ? describe(skipped.result.events, names, update.game) : '',
        face:
          update.action.kind === 'roll'
            ? update.action.value
            : (update.game.die ?? get().face),
      });
      return;
    }
    set({ remote: { ...next, queue: [...remote.queue, update] } });
    if (!pending) playNext();
  },
}));

/** Start animating the oldest waiting update. */
function playNext() {
  const { game, remote } = useGame.getState();
  const update = remote?.queue[0];
  if (!game || !remote || !update) return;
  const pending = replay(game, update);
  if (!pending) {
    const latest = remote.queue.at(-1)!;
    const { names, face } = useGame.getState();
    const skipped = replay(game, latest);
    useGame.setState({
      game: latest.game,
      remote: { ...remote, queue: [] },
      pending: null,
      message: skipped ? describe(skipped.result.events, names, latest.game) : '',
      face: latest.action.kind === 'roll' ? latest.action.value : (latest.game.die ?? face),
    });
    return;
  }
  useGame.setState({
    pending,
    remote: { ...remote, queue: remote.queue.slice(1) },
    ...(pending.kind === 'roll' ? { message: '' } : {}),
  });
}

let latestAsk = 0;

/** Block further input until the server answers. An accepted request also sends an update. */
function ask(answer: Promise<unknown>) {
  const id = ++latestAsk;
  const setAsking = (asking: boolean) => {
    const { remote } = useGame.getState();
    if (remote) useGame.setState({ remote: { ...remote, asking } });
  };
  setAsking(true);
  // Only the newest request may lift the lock: an older one settling late (or rejecting)
  // must not unlock input a newer request is still waiting on.
  const settle = () => {
    if (id === latestAsk) setAsking(false);
  };
  void answer.then(settle, settle);
}
