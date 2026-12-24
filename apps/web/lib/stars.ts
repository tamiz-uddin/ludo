import type { Color } from '@ludo/engine';
import type { Gender } from '@ludo/protocol';
import { PHOTOS } from './photos.ts';

/** Where a player's photos come from, in order. Each capture moves them to the next. */
export const REGIONS = ['Bangladesh', 'India', 'Tamil', 'Hollywood', 'Russia', 'Korea'] as const;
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
const ORDER: Record<Color, number> = { red: 0, yellow: 1, green: 2, blue: 3 };

/**
 * The photo in a player's yard. Men see actresses and women see actors. `deal` varies the choice
 * from game to game. After the last region they start again at the first, with another photo.
 */
export function starFor(color: Color, gender: Gender, captures: number, deal: number): Photo {
  const shown: Gender = gender === 'man' ? 'woman' : 'man';
  // A region without photos is skipped, so the game still works if some are removed.
  const stages = REGIONS.map((region) =>
    PHOTOS.filter((photo) => photo.region === region && photo.gender === shown),
  ).filter((photos) => photos.length > 0);
  if (stages.length === 0) return PHOTOS[ORDER[color] % PHOTOS.length]!;
  const photos = stages[captures % stages.length]!;
  const round = Math.floor(captures / stages.length);
  return photos[(ORDER[color] + deal + round) % photos.length]!;
}
