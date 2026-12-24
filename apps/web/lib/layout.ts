import { COLORS, HOME, LAST_RING_PROGRESS, RING_SIZE, YARD, ringIndex } from '@ludo/engine';
import type { Color, GameState } from '@ludo/engine';

/**
 * Board geometry on a 15 x 15 grid of unit squares centred on the origin.
 * Only the top left quarter is written out. The rest is that quarter turned clockwise.
 */
export type Point = readonly [x: number, z: number];

export interface Placement {
  readonly x: number;
  readonly z: number;
  readonly scale: number;
}

function rotate([x, z]: Point, quarterTurns: number): Point {
  let point: Point = [x, z];
  // Subtracting from 0 avoids producing -0.
  for (let i = 0; i < quarterTurns; i++) point = [0 - point[1], point[0]];
  return point;
}

const FIRST_QUARTER: readonly Point[] = [
  ...[-6, -5, -4, -3, -2].map((x): Point => [x, -1]),
  ...[-2, -3, -4, -5, -6, -7].map((z): Point => [-1, z]),
  [0, -7],
  [1, -7],
];

/** Near the corners, which leaves the middle clear for the die. */
const YARD_OFFSET = 1.95;
/** The front two stand further back, clear of the name plate on the photo's lower edge. */
const NAME_ROOM = 0.45;
const YARD_SPOTS: readonly Point[] = [
  [-4.5 - YARD_OFFSET, -4.5 - YARD_OFFSET],
  [-4.5 + YARD_OFFSET, -4.5 - YARD_OFFSET],
  [-4.5 - YARD_OFFSET, -4.5 + YARD_OFFSET],
  [-4.5 + YARD_OFFSET, -4.5 + YARD_OFFSET],
];
const HOME_SPOTS: readonly Point[] = [
  [-1.2, -0.62],
  [-1.2, 0],
  [-1.2, 0.62],
  [-0.62, 0],
];
const HOME_SCALE = 0.7;

export interface BoardLayout {
  /** Centre of each shared square, by ring index. */
  readonly ring: readonly Point[];
  /** Quarter turns clockwise from the top left corner to a colour's yard. */
  turns(color: Color): number;
  homeColumn(color: Color): Point[];
  /** The middle of a yard, where the die rests on that colour's turn. */
  yardCentre(color: Color): Point;
  /** Where a token stands at a given progress, ignoring any others on the square. */
  spot(color: Color, token: number, progress: number): Point;
  /** The squares a move passes through, ending at its destination. */
  route(color: Color, token: number, from: number, to: number): Point[];
  /** Where every token stands, with tokens that share a square shrunk to fit side by side. */
  placements(state: GameState): Record<Color, Placement[]>;
}

/** Quarter turns from the top left corner to the bottom left one. */
const BOTTOM_LEFT = 3;

function createLayout(near: Color): BoardLayout {
  const turns = (color: Color) =>
    (COLORS.indexOf(color) - COLORS.indexOf(near) + BOTTOM_LEFT + COLORS.length) % COLORS.length;

  // The ring starts at red, and each colour has the 13 squares from its own start.
  const ring = Array.from({ length: RING_SIZE }, (_, i) =>
    rotate(FIRST_QUARTER[i % 13]!, turns(COLORS[Math.floor(i / 13)]!)),
  );

  const homeColumn = (color: Color) =>
    [-6, -5, -4, -3, -2].map((x) => rotate([x, 0], turns(color)));

  const yardCentre = (color: Color) => rotate([-4.5, -4.5], turns(color));

  function spot(color: Color, token: number, progress: number): Point {
    if (progress === YARD) {
      const [x, z] = rotate(YARD_SPOTS[token]!, turns(color));
      return [x, z > yardCentre(color)[1] ? z - NAME_ROOM : z];
    }
    if (progress === HOME) return rotate(HOME_SPOTS[token]!, turns(color));
    const square = ringIndex(color, progress);
    if (square !== null) return ring[square]!;
    return homeColumn(color)[progress - LAST_RING_PROGRESS - 1]!;
  }

  const route = (color: Color, token: number, from: number, to: number) =>
    Array.from({ length: to - from }, (_, i) => spot(color, token, from + i + 1));

  function placements(state: GameState): Record<Color, Placement[]> {
    const result: Record<Color, Placement[]> = { red: [], green: [], yellow: [], blue: [] };
    const shared = new Map<string, { color: Color; token: number }[]>();

    for (const color of state.players) {
      state.tokens[color].forEach((progress, token) => {
        const [x, z] = spot(color, token, progress);
        result[color][token] = { x, z, scale: progress === HOME ? HOME_SCALE : 1 };
        if (progress === YARD || progress === HOME) return;
        const key = `${x},${z}`;
        shared.set(key, [...(shared.get(key) ?? []), { color, token }]);
      });
    }

    for (const group of shared.values()) {
      if (group.length === 1) continue;
      const side = Math.ceil(Math.sqrt(group.length));
      const rows = Math.ceil(group.length / side);
      group.forEach(({ color, token }, i) => {
        const at = result[color][token]!;
        result[color][token] = {
          x: at.x + ((i % side) - (side - 1) / 2) * (0.9 / side),
          z: at.z + (Math.floor(i / side) - (rows - 1) / 2) * (0.9 / side),
          scale: 1.3 / side,
        };
      });
    }
    return result;
  }

  return { ring, turns, homeColumn, yardCentre, spot, route, placements };
}

const layouts = Object.fromEntries(COLORS.map((color) => [color, createLayout(color)])) as Record<
  Color,
  BoardLayout
>;

/** The board turned so that this colour's yard is in the bottom left corner. */
export function layoutFor(near: Color): BoardLayout {
  return layouts[near];
}
