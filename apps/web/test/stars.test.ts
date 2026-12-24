import { ALL_COLORS, COLORS } from '@ludo/engine';
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PHOTOS } from '../lib/photos.ts';
import { REGIONS, starFor } from '../lib/stars.ts';

describe('photos', () => {
  it.each(PHOTOS.map((p) => p.file))('%s exists', (file) => {
    expect(existsSync(new URL(`../public/board/${file}`, import.meta.url))).toBe(true);
  });

  it('name the author and licence whenever they name a person', () => {
    for (const { name, credit } of PHOTOS) {
      if (name) expect(credit).toMatchObject({ author: /./, license: /./, page: /^https:/ });
    }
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
  it('shows women to men, and men to women', () => {
    for (let captures = 0; captures < 10; captures++) {
      for (const color of COLORS) {
        expect(starFor(color, 'man', captures, 3).gender).toBe('woman');
        expect(starFor(color, 'woman', captures, 3).gender).toBe('man');
      }
    }
  });

  it.each(['red', 'pink'] as const)('starts %s in Bangladesh and tours every region', (color) => {
    for (let deal = 0; deal < 20; deal++) {
      const regions = Array.from(
        { length: REGIONS.length * 2 },
        (_, captures) => starFor(color, 'man', captures, deal).region,
      );
      const round = regions.slice(0, REGIONS.length);
      expect(round[0]).toBe('Bangladesh');
      expect(new Set(round).size).toBe(REGIONS.length);
      expect(regions.slice(REGIONS.length)).toEqual(round);
    }
  });

  it('repeats no photo for four rounds', () => {
    for (const gender of ['man', 'woman'] as const) {
      const files = Array.from(
        { length: REGIONS.length * 4 },
        (_, captures) => starFor('red', gender, captures, 5).file,
      );
      expect(new Set(files).size).toBe(files.length);
    }
  });

  it('changes the photos and the order of the regions from game to game', () => {
    const deals = Array.from({ length: 200 }, (_, deal) => deal);
    const first = new Set(deals.map((deal) => starFor('red', 'man', 0, deal).file));
    const bangladesh = PHOTOS.filter((p) => p.region === 'Bangladesh' && p.gender === 'woman');
    expect(first.size).toBe(bangladesh.length);
    const second = new Set(deals.map((deal) => starFor('red', 'man', 1, deal).region));
    expect(second.size).toBe(REGIONS.length - 1);
  });

  it('gives six players at the same step six different photos', () => {
    for (const gender of ['man', 'woman'] as const) {
      for (let captures = 0; captures < 40; captures++) {
        for (let deal = 0; deal < 20; deal++) {
          const files = ALL_COLORS.map((color) => starFor(color, gender, captures, deal).file);
          expect(new Set(files).size).toBe(6);
        }
      }
    }
  });

  it('gives four players at the same step four different photos', () => {
    for (const gender of ['man', 'woman'] as const) {
      for (let captures = 0; captures < 14; captures++) {
        for (let deal = 0; deal < 6; deal++) {
          const files = COLORS.map((color) => starFor(color, gender, captures, deal).file);
          expect(new Set(files).size).toBe(4);
        }
      }
    }
  });
});
