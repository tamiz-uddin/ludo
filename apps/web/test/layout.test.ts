import { COLORS, HOME, ringIndex } from '@ludo/engine';
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { RING, placements, route, spot, yardCentre } from '../lib/layout.ts';
import type { Point } from '../lib/layout.ts';
import { createGame } from '@ludo/engine';

const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

describe('board layout', () => {
  it('has 52 different squares inside the grid', () => {
    expect(new Set(RING.map(String)).size).toBe(52);
    for (const [x, z] of RING) expect(Math.max(Math.abs(x), Math.abs(z))).toBeLessThanOrEqual(7);
  });

  it('places standard start squares', () => {
    expect(COLORS.map((c) => spot(c, 0, 0))).toEqual([[-6, -1], [1, -6], [6, 1], [-1, 6]]);
  });

  it.each(COLORS)('gives %s an unbroken path from start to the home column end', (color) => {
    const path = [spot(color, 0, 0), ...route(color, 0, 0, 55)];
    expect(path).toHaveLength(56);
    path.slice(1).forEach((point, i) => {
      // Neighbours touch by a side, or by a corner at the four inner turns.
      expect(distance(point, path[i]!)).toBeLessThanOrEqual(Math.SQRT2);
      expect(distance(point, path[i]!)).toBeGreaterThanOrEqual(1);
    });
    expect(new Set(path.map(String)).size).toBe(56);
    expect(distance(path[55]!, [0, 0])).toBe(2);
  });

  it('agrees with the engine on shared squares', () => {
    for (const color of COLORS) {
      for (let p = 0; p <= 50; p++) expect(spot(color, 0, p)).toEqual(RING[ringIndex(color, p)!]);
    }
  });

  it('starts each colour next to its own yard', () => {
    for (const color of COLORS) {
      const nearest = [...COLORS].sort(
        (a, b) =>
          distance(yardCentre(a), spot(color, 0, 0)) - distance(yardCentre(b), spot(color, 0, 0)),
      )[0];
      expect(nearest).toBe(color);
    }
  });

  it('leaves room for the die between the tokens in a yard', () => {
    for (const color of COLORS) {
      for (let token = 0; token < 4; token++) {
        expect(distance(yardCentre(color), spot(color, token, -1))).toBeGreaterThan(1.2);
      }
    }
  });

  it('keeps tokens in the yard off the name plate', () => {
    for (const color of COLORS) {
      for (let token = 0; token < 4; token++) {
        // The plate starts 2.02 below the middle of the yard.
        const below = spot(color, token, -1)[1] - yardCentre(color)[1];
        expect(below + 0.45).toBeLessThan(2.02);
      }
    }
  });

  it.each(COLORS)('has a photo for the %s yard', (color) => {
    expect(existsSync(new URL(`../public/board/${color}.webp`, import.meta.url))).toBe(true);
  });

  it('releases a token in one hop', () => {
    expect(route('red', 0, -1, 0)).toHaveLength(1);
  });
});

describe('placements', () => {
  it('separates tokens that share a square', () => {
    const game = createGame(['red', 'yellow']);
    // Ring 8 is a star that both colours can occupy.
    const placed = placements({
      ...game,
      tokens: { ...game.tokens, red: [8, 8, -1, HOME], yellow: [34, -1, -1, -1] },
    });
    const together = [placed.red[0]!, placed.red[1]!, placed.yellow[0]!];
    expect(new Set(together.map((p) => `${p.x},${p.z}`)).size).toBe(3);
    for (const p of together) {
      expect(p.scale).toBeLessThan(1);
      expect(distance([p.x, p.z], RING[8]!)).toBeLessThan(0.5);
    }
    expect(placed.red[2]!.scale).toBe(1);
  });
});
