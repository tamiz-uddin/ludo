import { PHOTO_PREFERENCES, PLAYER_ID_BYTES } from '@ludo/protocol';
import type { Gender, PhotoPreference } from '@ludo/protocol';

/** What this device's player last chose for themselves, so they only do it once. */
const NAME_KEY = 'ludo.name';
const PHOTOS_KEY = 'ludo.photos';
/** Before yard photos were a preference of their own, they followed a chosen gender. */
const GENDER_KEY = 'ludo.gender';
const PLAYER_KEY = 'ludo.player';
const LONGEST_NAME = 16;

export { PHOTO_PREFERENCES };

export const isPhotoPreference = (value: unknown): value is PhotoPreference =>
  PHOTO_PREFERENCES.includes(value as PhotoPreference);

/** The preference a legacy gender choice meant: men saw actresses, women saw actors. */
export const photoPreferenceForGender = (gender: Gender): PhotoPreference =>
  gender === 'man' ? 'actresses' : 'actors';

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

/**
 * Cut to a number of graphemes (what a reader sees as one character), so a Bengali conjunct or an
 * emoji with joiners is never split in half.
 */
export function truncateName(name: string, longest = LONGEST_NAME): string {
  const trimmed = name.trim();
  try {
    const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
    return [...segmenter.segment(trimmed)]
      .slice(0, longest)
      .map((part) => part.segment)
      .join('');
  } catch {
    return [...trimmed].slice(0, longest).join('');
  }
}

/** Empty if they have not chosen one. Call only in the browser, like everything here. */
export const savedName = () => truncateName(read(NAME_KEY));

/** Remember a name the player typed. Clearing the field forgets it. */
export const saveName = (name: string) => write(NAME_KEY, truncateName(name));

/**
 * Which yard photos this player wants, or null if they have not chosen. A choice made under the
 * old gender question is migrated to the new key the first time it is read.
 */
export function savedPhotoPreference(): PhotoPreference | null {
  const saved = read(PHOTOS_KEY);
  if (isPhotoPreference(saved)) return saved;
  const legacy = read(GENDER_KEY);
  if (legacy === 'man' || legacy === 'woman') {
    const migrated = photoPreferenceForGender(legacy);
    write(PHOTOS_KEY, migrated);
    write(GENDER_KEY, '');
    return migrated;
  }
  return null;
}

export function savePhotoPreference(preference: PhotoPreference) {
  write(PHOTOS_KEY, preference);
  write(GENDER_KEY, '');
}

/** @deprecated Use `savedPhotoPreference`. 'none' has no gender, so it reads as unchosen. */
export function savedGender(): Gender | null {
  const preference = savedPhotoPreference();
  return preference === 'actresses' ? 'man' : preference === 'actors' ? 'woman' : null;
}

/** @deprecated Use `savePhotoPreference`. */
export const saveGender = (gender: Gender) => savePhotoPreference(photoPreferenceForGender(gender));

let player = '';

/** The secret this browser's results are saved under, made up the first time. */
export function playerId(): string {
  player ||= read(PLAYER_KEY);
  // A damaged value (right length but not hex) would be refused by the server forever.
  if (!new RegExp(`^[0-9a-f]{${PLAYER_ID_BYTES * 2}}$`).test(player)) {
    const bytes = crypto.getRandomValues(new Uint8Array(PLAYER_ID_BYTES));
    player = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
    write(PLAYER_KEY, player);
  }
  return player;
}
