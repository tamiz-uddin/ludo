import { BOARDS, COLORS, ringIndex } from '@ludo/engine';
import { describe, expect, it } from 'vitest';
import { layoutFor } from '../lib/layout.ts';
import type { Point } from '../lib/layout.ts';
import type { Color } from '@ludo/engine';
import { createGame } from '@ludo/engine';

const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

const { home: HOME } = BOARDS[4];

describe.each(COLORS)('board layout seen by %s', (near) => {
  const { ring, route, spot, yardCentre } = layoutFor(near);

  it('puts their own yard at the bottom left', () => {
    expect(yardCentre(near)).toEqual([-4.5, 4.5]);
  });

  it('has 52 different squares inside the grid', () => {
    expect(new Set(ring.map(String)).size).toBe(52);
    for (const [x, z] of ring) expect(Math.max(Math.abs(x), Math.abs(z))).toBeLessThanOrEqual(7);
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

  it.each(COLORS)('takes %s round again square by square, past its own home column', (color) => {
    const path = [spot(color, 0, 48), ...route(color, 0, 48, 2)];
    expect(path).toHaveLength(7);
    path.slice(1).forEach((point, i) => {
      expect(distance(point, path[i]!)).toBeLessThanOrEqual(Math.SQRT2);
      expect(distance(point, path[i]!)).toBeGreaterThanOrEqual(1);
    });
    for (const point of path) expect(ring).toContainEqual(point);
    expect(path.at(-1)).toEqual(spot(color, 0, 2));
  });

  it('agrees with the engine on shared squares', () => {
    for (const color of COLORS) {
      for (let p = 0; p <= 50; p++) expect(spot(color, 0, p)).toEqual(ring[ringIndex(BOARDS[4], color, p)!]);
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

  it('releases a token in one hop', () => {
    expect(route('red', 0, -1, 0)).toHaveLength(1);
  });
});

describe('board layout', () => {
  it('has red at the top left for blue and for viewers', () => {
    const { spot } = layoutFor('blue');
    expect(COLORS.map((c) => spot(c, 0, 0))).toEqual([[-6, -1], [1, -6], [6, 1], [-1, 6]]);
  });
});

describe.each(BOARDS[6].colors)('board for six seen by %s', (near) => {
  const layout = layoutFor(near, 6);
  const { board, ring, route, spot, homeColumn, yardCentre, yardOutline, photo, plate } = layout;
  const { colors } = board;

  /** How far a point is outside a shape, or how deep inside it when negative. */
  const outside = (shape: readonly Point[], [x, z]: Point) => {
    const [mx, mz] = [0, 1].map((k) => shape.reduce((sum, p) => sum + p[k]!, 0) / shape.length);
    return Math.max(
      ...shape.map(([ax, az], i) => {
        const [bx, bz] = shape[(i + 1) % shape.length]!;
        const side = (px: number, pz: number) =>
          ((bx - ax) * (pz - az) - (bz - az) * (px - ax)) / Math.hypot(bx - ax, bz - az);
        return -side(x, z) * Math.sign(side(mx!, mz!));
      }),
    );
  };

  it('puts their own yard at the bottom', () => {
    const [x, z] = yardCentre(near);
    expect(x).toBeCloseTo(0);
    expect(z).toBeCloseTo(7.39, 1);
    for (const color of colors) expect(yardCentre(color)[1]).toBeLessThanOrEqual(z + 1e-9);
  });

  it('gives everyone an unbroken path to the home, without overlapping squares', () => {
    const all = [...ring, ...colors.flatMap(homeColumn)];
    expect(all).toHaveLength(78 + 30);
    all.forEach((a, i) => {
      for (const b of all.slice(i + 1)) expect(distance(a, b)).toBeGreaterThan(0.999);
    });
    for (const color of colors) {
      const path = [spot(color, 0, 0), ...route(color, 0, 0, board.home - 1)];
      expect(path).toHaveLength(board.home);
      // Neighbours touch by a side, or nearly by a corner where one arm meets the next.
      path.slice(1).forEach((p, i) => expect(distance(p, path[i]!)).toBeLessThan(1.42));
      expect(distance(path.at(-1)!, [0, 0])).toBeCloseTo(1.5 * Math.sqrt(3) + 0.5);
    }
  });

  it('starts each colour next to its own yard', () => {
    for (const color of colors) {
      const away = (c: Color) => distance(yardCentre(c), spot(color, 0, 0));
      expect([...colors].sort((a, b) => away(a) - away(b))[0]).toBe(color);
    }
  });

  it('fits the photo, name and tokens in each yard, clear of the path', () => {
    for (const color of colors) {
      const yard = yardOutline(color);
      const [x, z] = yardCentre(color);
      expect(outside(yard, [x, z])).toBeLessThan(-photo.size / 2 - 0.1);
      const [across, down] = [(plate.widest * plate.scale) / 2, 0.4 * plate.scale];
      for (const side of [-across, across]) {
        // It may reach over the frame, but not over a square.
        const corner: Point = [x + side, z + plate.offset + down];
        for (const at of ring) expect(distance(at, corner)).toBeGreaterThan(0.5);
      }
      const waiting = [0, 1, 2, 3].map((token) => spot(color, token, -1));
      waiting.forEach((at, token) => {
        expect(outside(yard, at)).toBeLessThan(-0.42);
        expect(distance(at, [x, z])).toBeGreaterThan(1.2);
        expect(at[1] + 0.44).toBeLessThan(z + plate.offset - down);
        for (const other of waiting.slice(token + 1)) expect(distance(at, other)).toBeGreaterThan(0.9);
      });
    }
  });

  it('keeps finished tokens apart', () => {
    const home = colors.flatMap((c) => [0, 1, 2, 3].map((token) => spot(c, token, board.home)));
    home.forEach((a, i) => {
      for (const b of home.slice(i + 1)) expect(distance(a, b)).toBeGreaterThan(0.65);
    });
  });
});

describe('placements', () => {
  const { placements, ring } = layoutFor('blue');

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
      expect(distance([p.x, p.z], ring[8]!)).toBeLessThan(0.5);
    }
    expect(placed.red[2]!.scale).toBe(1);
  });

  it('lines them up with a square that leans', () => {
    const leaning = layoutFor('red', 6);
    const game = createGame(BOARDS[6].colors, {}, 6);
    const placed = leaning.placements({ ...game, tokens: { ...game.tokens, red: [8, 8, -1, -1] } });
    const [a, b] = placed.red;
    const slope = Math.atan2(b!.z - a!.z, b!.x - a!.x);
    expect(slope).toBeCloseTo(leaning.tilts[8]!);
    expect(distance([(a!.x + b!.x) / 2, (a!.z + b!.z) / 2], leaning.ring[8]!)).toBeCloseTo(0);
  });
});
