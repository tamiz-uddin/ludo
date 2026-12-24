import type { Color } from '@ludo/engine';
import type { Gender } from '@ludo/protocol';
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
  readonly region: Region;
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

/**
 * The photo in a player's yard. Men see actresses and women see actors. Everyone starts in
 * Bangladesh. `deal` is new for each game, and decides which stars are in it and the order of the
 * other regions. After the last region they start again at the first, with another photo.
 */
export function starFor(color: Color, gender: Gender, captures: number, deal: number): Photo {
  const shown: Gender = gender === 'man' ? 'woman' : 'man';
  const [first, ...others] = REGIONS;
  // A region without photos is skipped, so the game still works if some are removed.
  const stages = [first, ...shuffled(others, deal)]
    .map((region) => PHOTOS.filter((photo) => photo.region === region && photo.gender === shown))
    .filter((photos) => photos.length > 0);
  if (stages.length === 0) return PHOTOS[ORDER[color] % PHOTOS.length]!;
  const step = captures % stages.length;
  const apart = ORDER[color] < PER_REGION ? 0 : Math.floor((stages.length - 1) / 2);
  // Everyone starts in the first region, which has enough stars for six.
  const stage = step === 0 ? 0 : ((step - 1 + apart) % (stages.length - 1)) + 1;
  const round = Math.floor(captures / stages.length);
  const photos = shuffled(stages[stage]!, deal * 31 + stage);
  return photos[(ORDER[color] + round) % photos.length]!;
}
