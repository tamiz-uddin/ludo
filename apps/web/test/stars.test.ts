import { ALL_COLORS, COLORS } from '@ludo/engine';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PHOTOS } from '../lib/photos.ts';
import { REGIONS, starFor } from '../lib/stars.ts';

const BOARD = new URL('../public/board/', import.meta.url);

/** Width and height from a WebP header (VP8, VP8L or VP8X). */
function webpSize(file: string): [number, number] {
  const data = readFileSync(new URL(file, BOARD));
  const kind = data.toString('ascii', 12, 16);
  if (kind === 'VP8X') {
    return [data.readUIntLE(24, 3) + 1, data.readUIntLE(27, 3) + 1];
  }
  if (kind === 'VP8L') {
    const bits = data.readUInt32LE(21);
    return [(bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1];
  }
  return [data.readUInt16LE(26) & 0x3fff, data.readUInt16LE(28) & 0x3fff];
}

describe('photos', () => {
  it.each(PHOTOS.map((p) => p.file))('%s exists', (file) => {
    expect(existsSync(new URL(file, BOARD))).toBe(true);
  });

  it('has no orphan files and no duplicates', () => {
    const listed = PHOTOS.map((p) => p.file);
    expect(new Set(listed).size).toBe(listed.length);
    const onDisk = readdirSync(BOARD).filter((file) => !file.startsWith('.'));
    // none.svg is the no-photos placeholder, not a star photo.
    expect(onDisk.filter((file) => file !== 'none.svg' && !listed.includes(file))).toEqual([]);
    expect(existsSync(new URL('none.svg', BOARD))).toBe(true);
  });

  it('name the author and licence whenever they name a person', () => {
    for (const { name, credit } of PHOTOS) {
      if (name) {
        expect(credit).toMatchObject({
          author: /./,
          license: /^(CC0|CC BY(-SA)? \d\.\d( \w+)?)$/,
          licenseUrl: /^https:\/\//,
          page: /^https:/,
        });
      }
      if (credit) expect(credit.licenseUrl).toMatch(/^https:\/\//);
    }
  });

  it('stay inside the size budget: square, at most 640px and 128KiB each, 5MiB in all', () => {
    let total = 0;
    for (const { file } of PHOTOS) {
      const [width, height] = webpSize(file);
      expect(width, file).toBe(height);
      expect(width, file).toBeGreaterThanOrEqual(256);
      expect(width, file).toBeLessThanOrEqual(640);
      const bytes = statSync(new URL(file, BOARD)).size;
      expect(bytes, file).toBeLessThanOrEqual(128 * 1024);
      total += bytes;
    }
    expect(total).toBeLessThanOrEqual(5 * 1024 * 1024);
  });
});

describe('regions', () => {
  it.each([...REGIONS])('%s has at least four men and four women', (region) => {
    for (const gender of ['man', 'woman'] as const) {
      const photos = PHOTOS.filter((p) => p.region === region && p.gender === gender);
      expect(photos.length).toBeGreaterThanOrEqual(4);
    }
  });
});

describe('starFor', () => {
  it('shows actresses or actors, as chosen', () => {
    for (let captures = 0; captures < 10; captures++) {
      for (const color of COLORS) {
        expect(starFor(color, 'actresses', captures, 3).gender).toBe('woman');
        expect(starFor(color, 'actors', captures, 3).gender).toBe('man');
      }
    }
  });

  it('shows a plain placeholder for no photos, whatever the captures', () => {
    for (const color of ALL_COLORS) {
      for (const captures of [0, 1, 7, 40]) {
        expect(starFor(color, 'none', captures, 9)).toMatchObject({
          file: 'none.svg',
          region: 'No photos',
        });
      }
    }
  });

  it.each(['red', 'pink'] as const)('starts %s in Bangladesh and tours every region', (color) => {
    for (let deal = 0; deal < 20; deal++) {
      const regions = Array.from(
        { length: REGIONS.length * 2 },
        (_, captures) => starFor(color, 'actresses', captures, deal).region,
      );
      const round = regions.slice(0, REGIONS.length);
      expect(round[0]).toBe('Bangladesh');
      expect(new Set(round).size).toBe(REGIONS.length);
      expect(regions.slice(REGIONS.length)).toEqual(round);
    }
  });

  it('repeats no photo for four rounds', () => {
    for (const preference of ['actresses', 'actors'] as const) {
      const files = Array.from(
        { length: REGIONS.length * 4 },
        (_, captures) => starFor('red', preference, captures, 5).file,
      );
      expect(new Set(files).size).toBe(files.length);
    }
  });

  it('changes the photos and the order of the regions from game to game', () => {
    const deals = Array.from({ length: 200 }, (_, deal) => deal);
    const first = new Set(deals.map((deal) => starFor('red', 'actresses', 0, deal).file));
    const bangladesh = PHOTOS.filter((p) => p.region === 'Bangladesh' && p.gender === 'woman');
    expect(first.size).toBe(bangladesh.length);
    const second = new Set(deals.map((deal) => starFor('red', 'actresses', 1, deal).region));
    expect(second.size).toBe(REGIONS.length - 1);
  });

  it('gives six players at the same step six different photos', () => {
    for (const preference of ['actresses', 'actors'] as const) {
      for (let captures = 0; captures < 40; captures++) {
        for (let deal = 0; deal < 20; deal++) {
          const files = ALL_COLORS.map((color) => starFor(color, preference, captures, deal).file);
          expect(new Set(files).size).toBe(6);
        }
      }
    }
  });

  it('gives four players at the same step four different photos', () => {
    for (const preference of ['actresses', 'actors'] as const) {
      for (let captures = 0; captures < 14; captures++) {
        for (let deal = 0; deal < 6; deal++) {
          const files = COLORS.map((color) => starFor(color, preference, captures, deal).file);
          expect(new Set(files).size).toBe(4);
        }
      }
    }
  });
});
