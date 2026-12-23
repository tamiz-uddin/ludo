import { HOME, applyMove, applyRoll, createGame, legalMoves } from '@ludo/engine';
import type { Color, GameEvent, GameState, Move, Result, Rules } from '@ludo/engine';
import { create } from 'zustand';
import { rollDie } from './dice.ts';
import { PLAYER_STYLE } from './players.ts';
import type { Names, Seats } from './players.ts';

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

interface GameStore {
  game: GameState | null;
  names: Names;
  seats: Seats;
  pending: Pending | null;
  /** The face the die shows at rest. */
  face: number;
  message: string;
  /** The colours in `seats` are the ones in play. */
  start: (seats: Seats, names: Names, rules: Partial<Rules>) => void;
  rematch: () => void;
  leave: () => void;
  /** Ignored unless it is that kind of player's turn, so people cannot play for bots. */
  roll: (by?: Actor) => void;
  move: (token: number, by?: Actor) => void;
  /** The die has stopped and its value can be shown. */
  land: (id: number) => void;
  /** The animation is over, so make its result current. */
  settle: (id: number) => void;
}

const DEFAULT_NAMES: Names = {
  red: PLAYER_STYLE.red.label,
  green: PLAYER_STYLE.green.label,
  yellow: PLAYER_STYLE.yellow.label,
  blue: PLAYER_STYLE.blue.label,
};

/** One line describing what just happened. */
export function describe(events: readonly GameEvent[], names: Names): string {
  const parts: string[] = [];
  for (const event of events) {
    if (event.type === 'rolled') parts.push(`${names[event.color]} rolled ${event.value}.`);
    if (event.type === 'forfeited') parts.push('Third six in a row, so the turn is lost.');
    if (event.type === 'noMove') parts.push('No token can move.');
    if (event.type === 'moved') {
      const hit = [...new Set(event.move.captures.map((c) => names[c.color]))];
      if (hit.length > 0) parts.push(`${names[event.move.color]} captured ${hit.join(' and ')}!`);
      if (event.move.to === HOME) parts.push(`${names[event.move.color]} brought a token home!`);
    }
    if (event.type === 'finished') {
      parts.push(`${names[event.color]} finished in place ${event.place}.`);
    }
  }
  return parts.join(' ');
}

let nextId = 1;

function isTurnOf(actor: Actor, game: GameState, seats: Seats): boolean {
  return ((seats[game.current] ?? 'person') === 'person') === (actor === 'person');
}

/** Whether a person on this device can act now. */
export function selectCanAct({ game, pending, seats }: GameStore): boolean {
  return game !== null && pending === null && game.phase !== 'over' && isTurnOf('person', game, seats);
}

export const useGame = create<GameStore>((set, get) => ({
  game: null,
  names: DEFAULT_NAMES,
  seats: {},
  pending: null,
  face: 1,
  message: '',

  start: (seats, names, rules) =>
    set({
      game: createGame(Object.keys(seats) as Color[], rules),
      seats,
      names,
      pending: null,
      face: 1,
      message: '',
    }),

  rematch: () => {
    const { game } = get();
    if (!game) return;
    set({ game: createGame(game.players, game.rules), pending: null, face: 1, message: '' });
  },

  leave: () => set({ game: null, pending: null, message: '' }),

  roll: (by = 'person') => {
    const { game, pending, seats } = get();
    if (!game || pending || game.phase !== 'roll' || !isTurnOf(by, game, seats)) return;
    const value = rollDie();
    set({
      pending: { id: nextId++, kind: 'roll', value, landed: false, result: applyRoll(game, value) },
      message: '',
    });
  },

  move: (token, by = 'person') => {
    const { game, pending, seats } = get();
    if (!game || pending || !isTurnOf(by, game, seats)) return;
    const move = legalMoves(game).find((m) => m.token === token);
    if (!move) return;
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
      message: describe(pending.result.events, names),
    });
  },

  settle: (id) => {
    const { pending, names, message } = get();
    if (pending?.id !== id) return;
    set({
      game: pending.result.state,
      pending: null,
      message: pending.kind === 'move' ? describe(pending.result.events, names) : message,
    });
  },
}));
