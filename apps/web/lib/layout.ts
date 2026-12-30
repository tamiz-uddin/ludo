import { BOARDS, SQUARES_PER_COLOR, YARD, perColor, ringIndex, stepsOf } from '@ludo/engine';
import type { Board, BoardSize, Color, GameState } from '@ludo/engine';

/**
 * Board geometry in unit squares, centred on the origin. Each board has arms three squares wide and
 * six long around a home in the middle, with the yards in between.
 */
export type Point = readonly [x: number, z: number];

export interface Placement {
  readonly x: number;
  readonly z: number;
  readonly scale: number;
}

export interface BoardLayout {
  readonly board: Board;
  /** Centre of each shared square, by ring index. */
  readonly ring: readonly Point[];
  /** How far each shared square leans from upright, in radians clockwise. */
  readonly tilts: readonly number[];
  /** Radians clockwise from an arm that points left to a colour's own arm. */
  angle(color: Color): number;
  /** How far the squares of a colour's arm lean from upright. */
  tilt(color: Color): number;
  homeColumn(color: Color): Point[];
  /** From the centre to the edge of the home, straight along an arm. */
  readonly homeDepth: number;
  /** The middle of a yard, where the die rests on that colour's turn. */
  yardCentre(color: Color): Point;
  yardOutline(color: Color): Point[];
  readonly photo: {
    /** Its width, or its diameter when round. */
    readonly size: number;
    readonly round: boolean;
    /** Width of the coloured band around a round one. */
    readonly band: number;
  };
  /** The name plate, which sits over the photo's lower edge. */
  readonly plate: {
    readonly scale: number;
    /** From the middle of the yard to the middle of the plate. */
    readonly offset: number;
    /** Before scaling. */
    readonly widest: number;
  };
  /** The corners of the board, with its sides moved outwards by a margin. */
  outline(margin: number): Point[];
  /** Thickness of the border and frame, compared with the board for four. */
  readonly trim: number;
  /** Where a token stands at a given progress, ignoring any others on the square. */
  spot(color: Color, token: number, progress: number): Point;
  /** The squares a move passes through, ending at its destination. */
  route(color: Color, token: number, from: number, to: number): Point[];
  /** Where every token stands, with tokens that share a square shrunk to fit side by side. */
  placements(state: GameState): Record<Color, Placement[]>;
}

/** What differs between the boards. The rest follows from these. */
interface Plan extends Omit<BoardLayout, 'spot' | 'route' | 'placements'> {
  /** Where a token waits in a yard. */
  yardSpot(color: Color, token: number): Point;
  homeSpot(color: Color, token: number): Point;
  readonly homeScale: number;
}

function createLayout({ yardSpot, homeSpot, homeScale, ...plan }: Plan): BoardLayout {
  const { board, ring, tilts, tilt, homeColumn } = plan;

  function spot(color: Color, token: number, progress: number): Point {
    if (progress === YARD) return yardSpot(color, token);
    if (progress === board.home) return homeSpot(color, token);
    const square = ringIndex(board, color, progress);
    if (square !== null) return ring[square]!;
    return homeColumn(color)[progress - board.lastRing - 1]!;
  }

  const route = (color: Color, token: number, from: number, to: number) =>
    Array.from({ length: stepsOf(board, { from, to }) }, (_, i) => {
      const progress = from + i + 1;
      if (to > from || progress <= board.lastRing) return spot(color, token, progress);
      // Going round again, past the home column and over the square before its own start.
      return ring[(board.start[color]! + progress) % board.ringSize]!;
    });

  function placements(state: GameState): Record<Color, Placement[]> {
    const result = perColor((): Placement[] => []);
    const shared = new Map<string, { color: Color; token: number; lean: number }[]>();

    for (const color of state.players) {
      state.tokens[color].forEach((progress, token) => {
        const [x, z] = spot(color, token, progress);
        result[color][token] = { x, z, scale: progress === board.home ? homeScale : 1 };
        if (progress === YARD || progress === board.home) return;
        const square = ringIndex(board, color, progress);
        const lean = square === null ? tilt(color) : tilts[square]!;
        const key = `${x},${z}`;
        shared.set(key, [...(shared.get(key) ?? []), { color, token, lean }]);
      });
    }

    for (const group of shared.values()) {
      if (group.length === 1) continue;
      const side = Math.ceil(Math.sqrt(group.length));
      const rows = Math.ceil(group.length / side);
      group.forEach(({ color, token, lean }, i) => {
        const at = result[color][token]!;
        const across = ((i % side) - (side - 1) / 2) * (0.9 / side);
        const down = (Math.floor(i / side) - (rows - 1) / 2) * (0.9 / side);
        result[color][token] = {
          x: at.x + across * Math.cos(lean) - down * Math.sin(lean),
          z: at.z + across * Math.sin(lean) + down * Math.cos(lean),
          scale: 1.3 / side,
        };
      });
    }
    return result;
  }

  return { ...plan, spot, route, placements };
}

/** Squares from the outer end of an arm to its inner end. */
const ARM = 6;

// The board for four, on a 15 x 15 grid. Only the top left quarter is written out. The rest is that
// quarter turned clockwise.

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

/** Quarter turns from the top left corner to the bottom left one. */
const BOTTOM_LEFT = 3;

const squareOf = (half: number, [x, z]: Point = [0, 0]): Point[] => [
  [x - half, z + half],
  [x + half, z + half],
  [x + half, z - half],
  [x - half, z - half],
];

/** The board turned so that one colour's yard is in the bottom left corner. */
function squareLayout(near: Color): BoardLayout {
  const board = BOARDS[4];
  const { colors } = board;
  const turns = (color: Color) =>
    (colors.indexOf(color) - colors.indexOf(near) + BOTTOM_LEFT + colors.length) % colors.length;
  const yardCentre = (color: Color) => rotate([-4.5, -4.5], turns(color));

  return createLayout({
    board,
    // The ring starts at red, and each colour has the 13 squares from its own start.
    ring: Array.from({ length: board.ringSize }, (_, i) =>
      rotate(
        FIRST_QUARTER[i % SQUARES_PER_COLOR]!,
        turns(colors[Math.floor(i / SQUARES_PER_COLOR)]!),
      ),
    ),
    tilts: Array<number>(board.ringSize).fill(0),
    angle: (color) => (turns(color) * Math.PI) / 2,
    tilt: () => 0,
    homeColumn: (color) => [-6, -5, -4, -3, -2].map((x) => rotate([x, 0], turns(color))),
    homeDepth: 1.5,
    yardCentre,
    yardOutline: (color) => squareOf(3, yardCentre(color)),
    photo: { size: 4.9, round: false, band: 0 },
    plate: { scale: 1, offset: 2.42, widest: 4.7 },
    outline: (margin) => squareOf(7.5 + margin),
    trim: 1,
    yardSpot(color, token) {
      const [x, z] = rotate(YARD_SPOTS[token]!, turns(color));
      return [x, z > yardCentre(color)[1] ? z - NAME_ROOM : z];
    },
    homeSpot: (color, token) => rotate(HOME_SPOTS[token]!, turns(color)),
    homeScale: 0.7,
  });
}

// The board for six. Its arms point at the middle of each side of a hexagon, and the yards fill the
// corners. Each yard is a kite, and what is in it fits the largest circle inside.

const SIXTH = Math.PI / 3;
/** From the centre to a side of the home, which is a hexagon with sides as long as an arm is wide. */
const HEX_HOME = 1.5 * Math.sqrt(3);
/** From the centre to a side of the board. */
const HEX_HALF = HEX_HOME + ARM;
/** From the centre to a corner of the home, where a yard begins. */
const HEX_YARD = 3;
/** From there to the middle of the yard, where the kite's four sides are equally near. */
const KITE_CENTRE = ((HEX_HALF - HEX_YARD * Math.cos(SIXTH / 2)) * 2) / (1 + Math.sqrt(3));

/** Around the die, and clear of the name plate. */
const HEX_YARD_SPOTS: readonly Point[] = [
  [-1.28, -1.15],
  [1.28, -1.15],
  [-1.66, 0.52],
  [1.66, 0.52],
];
/** Along the arm from the centre, and clockwise across it. */
const HEX_HOME_SPOTS: readonly Point[] = [
  [2.05, 0.68],
  [2.05, -0.68],
  [2.05, 0],
  [1.25, 0],
];

/** The board turned so that one colour's yard is at the bottom. */
function hexLayout(near: Color): BoardLayout {
  const board = BOARDS[6];
  const { colors } = board;
  /** The direction of an arm, clockwise from the right. The yard at the bottom follows its arm. */
  const heading = (color: Color) =>
    ((colors.indexOf(color) - colors.indexOf(near) + 1 + colors.length) % colors.length) * SIXTH;
  const place = (direction: number, along: number, across = 0): Point => [
    along * Math.cos(direction) - across * Math.sin(direction),
    along * Math.sin(direction) + across * Math.cos(direction),
  ];
  /** A square of an arm: the lane is -1, 0 or 1 clockwise, and slot 0 is the outermost. */
  const cell = (direction: number, lane: number, slot: number) =>
    place(direction, HEX_HALF - 0.5 - slot, lane);
  const tiltOf = (direction: number) =>
    direction - Math.round(direction / (Math.PI / 2)) * (Math.PI / 2);

  // Each colour's stretch goes in along its own arm and out along the next.
  const stretches = colors.map((color) => {
    const own = heading(color);
    const next = own + SIXTH;
    return [
      ...[1, 2, 3, 4, 5].map((slot) => ({ at: cell(own, 1, slot), tilt: tiltOf(own) })),
      ...[5, 4, 3, 2, 1, 0].map((slot) => ({ at: cell(next, -1, slot), tilt: tiltOf(next) })),
      { at: cell(next, 0, 0), tilt: tiltOf(next) },
      { at: cell(next, 1, 0), tilt: tiltOf(next) },
    ];
  });
  const squares = stretches.flat();
  const yardCentre = (color: Color) =>
    place(heading(color) + SIXTH / 2, HEX_YARD + KITE_CENTRE);

  return createLayout({
    board,
    ring: squares.map(({ at }) => at),
    tilts: squares.map(({ tilt }) => tilt),
    angle: (color) => heading(color) - Math.PI,
    tilt: (color) => tiltOf(heading(color)),
    homeColumn: (color) => [1, 2, 3, 4, 5].map((slot) => cell(heading(color), 0, slot)),
    homeDepth: HEX_HOME,
    yardCentre,
    yardOutline(color) {
      const own = heading(color);
      return [
        place(own + SIXTH / 2, HEX_YARD),
        place(own + SIXTH, HEX_HALF, -1.5),
        place(own + SIXTH / 2, HEX_HALF / Math.cos(SIXTH / 2)),
        place(own, HEX_HALF, 1.5),
      ];
    },
    photo: { size: 3.7, round: true, band: 0.24 },
    plate: { scale: 0.86, offset: 1.42, widest: 3.5 },
    outline: (margin) =>
      Array.from({ length: 6 }, (_, i) =>
        place(SIXTH / 2 - i * SIXTH, (HEX_HALF + margin) / Math.cos(SIXTH / 2)),
      ),
    trim: 0.75,
    yardSpot(color, token) {
      const [x, z] = yardCentre(color);
      const [dx, dz] = HEX_YARD_SPOTS[token]!;
      return [x + dx, z + dz];
    },
    homeSpot: (color, token) => place(heading(color), ...HEX_HOME_SPOTS[token]!),
    homeScale: 0.75,
  });
}

const layoutsOf = (size: BoardSize, create: (near: Color) => BoardLayout) =>
  new Map(BOARDS[size].colors.map((color) => [color, create(color)]));

const LAYOUTS = { 4: layoutsOf(4, squareLayout), 6: layoutsOf(6, hexLayout) };

/** A board turned so that this colour's yard is nearest the player. */
export function layoutFor(near: Color, size: BoardSize = 4): BoardLayout {
  return LAYOUTS[size].get(near)!;
}
