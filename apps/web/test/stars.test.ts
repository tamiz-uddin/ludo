import { COLORS } from '@ludo/engine';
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
  it.each([...REGIONS])('%s has four men and four women', (region) => {
    for (const gender of ['man', 'woman'] as const) {
      const photos = PHOTOS.filter((p) => p.region === region && p.gender === gender);
      expect(photos).toHaveLength(4);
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

  it('starts in Bangladesh and moves on one region with each capture', () => {
    for (const gender of ['man', 'woman'] as const) {
      const regions = REGIONS.map((_, captures) => starFor('red', gender, captures, 0).region);
      expect(regions).toEqual([...REGIONS]);
    }
  });

  it('starts again in Bangladesh after Korea, and repeats no photo for four rounds', () => {
    for (const gender of ['man', 'woman'] as const) {
      const photos = Array.from({ length: 25 }, (_, captures) => starFor('red', gender, captures, 0));
      expect(photos.map((p) => p.region)).toEqual(
        photos.map((_, captures) => REGIONS[captures % REGIONS.length]),
      );
      expect(new Set(photos.slice(0, 24).map((p) => p.file)).size).toBe(24);
      expect(photos[24]).toBe(photos[0]);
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
