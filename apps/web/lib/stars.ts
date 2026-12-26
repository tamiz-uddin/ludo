import type { Color } from '@ludo/engine';
import type { Gender, PhotoPreference } from '@ludo/protocol';
import { PHOTOS } from './photos.ts';

/** Where the photos come from. Each capture moves a player to another one. See `starFor`. */
export const REGIONS = [
  'Bangladesh',
  'India',
  'Pakistan',
  'Tamil',
  'Turkey',
  'Hollywood',
  'Spain',
  'Russia',
  'Norway',
  'Italy',
  'Brazil',
  'Korea',
] as const;
export type Region = (typeof REGIONS)[number];

export interface Photo {
  /** A square picture under `public/board`. */
  readonly file: string;
  /** Where the photo comes from, or 'No photos' for the plain placeholder. */
  readonly region: Region | 'No photos';
  /** Who the photo shows. */
  readonly gender: Gender;
  readonly name?: string;
  /** Where a freely licensed photo came from. */
  readonly credit?: {
    readonly author: string;
    readonly license: string;
    readonly licenseUrl: string;
    readonly page: string;
  };
}

/** Players who sit opposite each other come first, so that they never share a photo. */
const ORDER: Record<Color, number> = { red: 0, yellow: 1, green: 2, blue: 3, pink: 4, purple: 5 };
/** Most regions have four stars to show. Later players go round the regions half a tour apart. */
const PER_REGION = 4;

/** The same shuffle for the same seed, so everyone in a room sees the same photos. */
function shuffled<T>(items: readonly T[], seed: number): T[] {
  const result = [...items];
  let state = seed;
  for (let i = result.length - 1; i > 0; i--) {
    // Mulberry32, a small random number generator.
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    const j = ((t ^ (t >>> 14)) >>> 0) % (i + 1);
    [result[i], result[j]] = [result[j]!, result[i]!];
  }
  return result;
}

/** The plain yard for a player who wants no photos. Shape-compatible with a real photo. */
export const NO_PHOTO: Photo = { file: 'none.svg', region: 'No photos', gender: 'woman' };

/** Recent answers, so a board redraw does not reshuffle the same yard again and again. */
const remembered = new Map<string, Photo>();
const REMEMBERED_MAX = 512;

/**
 * The photo in a player's yard. 'actresses' shows women, 'actors' shows men, 'none' shows a plain
 * placeholder. Everyone starts in Bangladesh. `deal` is new for each game, and decides which stars
 * are in it and the order of the other regions. After the last region they start again at the
 * first, with another photo.
 */
export function starFor(
  color: Color,
  preference: PhotoPreference,
  captures: number,
  deal: number,
): Photo {
  if (preference === 'none') return NO_PHOTO;
  const key = `${color}|${preference}|${captures}|${deal}`;
  const cached = remembered.get(key);
  if (cached) return cached;
  const shown: Gender = preference === 'actresses' ? 'woman' : 'man';
  const [first, ...others] = REGIONS;
  // A region without photos is skipped, so the game still works if some are removed.
  const stages = [first, ...shuffled(others, deal)]
    .map((region) => PHOTOS.filter((photo) => photo.region === region && photo.gender === shown))
    .filter((photos) => photos.length > 0);
  let photo: Photo;
  if (stages.length === 0) {
    photo = PHOTOS[ORDER[color] % PHOTOS.length]!;
  } else {
    const step = captures % stages.length;
    const apart = ORDER[color] < PER_REGION ? 0 : Math.floor((stages.length - 1) / 2);
    // Everyone starts in the first region, which has enough stars for six.
    const stage = step === 0 ? 0 : ((step - 1 + apart) % (stages.length - 1)) + 1;
    const round = Math.floor(captures / stages.length);
    const photos = shuffled(stages[stage]!, deal * 31 + stage);
    photo = photos[(ORDER[color] + round) % photos.length]!;
  }
  if (remembered.size >= REMEMBERED_MAX) remembered.clear();
  remembered.set(key, photo);
  return photo;
}
