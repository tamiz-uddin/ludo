import { LEVELS } from '@ludo/ai';
import { ALL_COLORS } from '@ludo/engine';
import type { Color, GameState } from '@ludo/engine';
import type { Names, PhotoPrefs, Seats } from './players.ts';
import { isPhotoPreference } from './profile.ts';
import { normalizePhotoPrefs, useGame } from './store.ts';

/** Kept per tab. Phones often reload a page that was in the background. */
const KEY = 'ludo.local.v1';

export interface SavedGame {
  game: GameState;
  names: Names;
  seats: Seats;
  photoPrefs?: PhotoPrefs;
  /** Games saved before photos were a preference of their own. Migrated on restore. */
  genders?: Partial<Record<Color, string>>;
  deal?: number;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isColor = (value: unknown): value is Color => ALL_COLORS.includes(value as Color);
const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;

/** A per-colour counter record, if present, holds only counts. Missing means an older save. */
function validCounters(value: unknown): boolean {
  return (
    value === undefined ||
    (isRecord(value) && Object.values(value).every((n) => n === undefined || isCount(n)))
  );
}

/**
 * Check a saved game really is one before restoring it. Storage can be damaged, half-written, or
 * left by a much older version; anything that does not fit is refused whole, so the caller can
 * clear it and start at the menu instead of crashing mid-board. Fields an older version did not
 * save (board, some rules, counters, photo preferences) are allowed to be missing.
 */
export function validateSavedGame(value: unknown): SavedGame | null {
  if (!isRecord(value) || !isRecord(value.game)) return null;
  const game = value.game;
  const { players, current, phase, tokens, die, board, rules, ranking } = game;
  if (!Array.isArray(players) || players.length < 2 || players.length > 6) return null;
  if (!players.every(isColor) || new Set(players).size !== players.length) return null;
  if (!isColor(current) || !players.includes(current)) return null;
  if (phase !== 'roll' && phase !== 'move' && phase !== 'over') return null;
  if (board !== undefined && board !== 4 && board !== 6) return null;
  if (
    die !== undefined &&
    die !== null &&
    !(typeof die === 'number' && Number.isInteger(die) && die >= 1 && die <= 6)
  ) {
    return null;
  }
  if (phase === 'move' && !(typeof die === 'number' && die >= 1 && die <= 6)) return null;
  if (rules !== undefined) {
    if (!isRecord(rules)) return null;
    if (
      rules.tokensToFinish !== undefined &&
      rules.tokensToFinish !== 2 &&
      rules.tokensToFinish !== 4
    ) {
      return null;
    }
    for (const rule of [
      'teams',
      'blocks',
      'threeSixesForfeit',
      'bonusOnCapture',
      'bonusOnHome',
      'playForPlaces',
      'livelyDice',
      'captureToGoHome',
      'headStart',
      'oneHomeWins',
    ]) {
      if (rules[rule] !== undefined && typeof rules[rule] !== 'boolean') return null;
    }
  }
  if (!isRecord(tokens)) return null;
  const home = board === 6 ? 82 : 56;
  for (const color of ALL_COLORS) {
    const list = tokens[color];
    if (list === undefined) {
      if (players.includes(color)) return null;
      continue;
    }
    if (!Array.isArray(list) || list.length > 4) return null;
    if (players.includes(color) && list.length === 0) return null;
    if (!list.every((n) => Number.isInteger(n) && n >= -1 && n <= home)) return null;
  }
  for (const counter of ['sinceSix', 'captures', 'lost', 'rolls', 'sixes']) {
    if (!validCounters(game[counter])) return null;
  }
  const { consecutiveSixes } = game;
  if (
    consecutiveSixes !== undefined &&
    !(typeof consecutiveSixes === 'number' && Number.isInteger(consecutiveSixes) && consecutiveSixes >= 0)
  ) {
    return null;
  }
  if (ranking !== undefined && !(Array.isArray(ranking) && ranking.every(isColor))) return null;

  const { names, seats, photoPrefs, genders, deal } = value;
  if (names !== undefined && !isRecord(names)) return null;
  if (isRecord(names) && !Object.values(names).every((n) => n === undefined || typeof n === 'string')) {
    return null;
  }
  if (seats !== undefined && !isRecord(seats)) return null;
  if (isRecord(seats)) {
    for (const [color, seat] of Object.entries(seats)) {
      if (!isColor(color)) return null;
      if (seat !== undefined && seat !== 'person' && !LEVELS.includes(seat as never)) return null;
    }
  }
  for (const prefs of [photoPrefs, genders]) {
    if (prefs === undefined) continue;
    if (!isRecord(prefs)) return null;
    for (const pref of Object.values(prefs)) {
      if (pref !== undefined && !isPhotoPreference(pref) && pref !== 'man' && pref !== 'woman') {
        return null;
      }
    }
  }
  if (deal !== undefined && !isCount(deal)) return null;

  return {
    game: game as unknown as GameState,
    names: (names ?? {}) as Names,
    seats: (seats ?? {}) as Seats,
    photoPrefs: normalizePhotoPrefs(
      photoPrefs as Partial<Record<Color, unknown>> | undefined,
      genders as Partial<Record<Color, unknown>> | undefined,
    ),
    ...(typeof deal === 'number' ? { deal } : {}),
  };
}

/** Bring back the local game this tab was playing, and keep it saved from here on. */
export function keepLocalGame(): () => void {
  try {
    const text = sessionStorage.getItem(KEY);
    if (text && !useGame.getState().game) {
      let saved: SavedGame | null = null;
      try {
        saved = validateSavedGame(JSON.parse(text));
      } catch {
        saved = null;
      }
      // A corrupt entry is cleared, not retried on every load.
      if (saved) useGame.getState().restore(saved);
      else sessionStorage.removeItem(KEY);
    }
  } catch {
    // Storage can be blocked. The game just is not saved.
  }
  return useGame.subscribe(({ game, pending, names, seats, photoPrefs, deal, remote }, before) => {
    if (game === before.game && pending === before.pending) return;
    try {
      if (!game || remote || game.phase === 'over') {
        sessionStorage.removeItem(KEY);
        return;
      }
      // Save the result already decided, so reloading cannot undo a bad roll.
      const latest = pending ? pending.result.state : game;
      sessionStorage.setItem(KEY, JSON.stringify({ game: latest, names, seats, photoPrefs, deal }));
    } catch {
      // As above.
    }
  });
}
