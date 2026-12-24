import { GENDERS, PLAYER_ID_BYTES } from '@ludo/protocol';
import type { Gender } from '@ludo/protocol';

/** What this device's player last chose for themselves, so they only do it once. */
const NAME_KEY = 'ludo.name';
const GENDER_KEY = 'ludo.gender';
const PLAYER_KEY = 'ludo.player';
const LONGEST_NAME = 16;

function read(key: string): string {
  try {
    return localStorage.getItem(key) ?? '';
  } catch {
    return ''; // Storage can be blocked.
  }
}

function write(key: string, value: string) {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    // It still applies until the page closes.
  }
}

/** Empty if they have not chosen one. Call only in the browser, like everything here. */
export const savedName = () => read(NAME_KEY).trim().slice(0, LONGEST_NAME);

/** Remember a name the player typed. Clearing the field forgets it. */
export const saveName = (name: string) => write(NAME_KEY, name.trim());

/** Null if they have not chosen. */
export function savedGender(): Gender | null {
  const saved = read(GENDER_KEY);
  return GENDERS.find((gender) => gender === saved) ?? null;
}

export const saveGender = (gender: Gender) => write(GENDER_KEY, gender);

let player = '';

/** The secret this browser's results are saved under, made up the first time. */
export function playerId(): string {
  player ||= read(PLAYER_KEY);
  if (player.length !== PLAYER_ID_BYTES * 2) {
    const bytes = crypto.getRandomValues(new Uint8Array(PLAYER_ID_BYTES));
    player = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
    write(PLAYER_KEY, player);
  }
  return player;
}
