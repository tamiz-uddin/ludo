import type { BoardSize, Color } from '@ludo/engine';
import {
  CylinderGeometry,
  ExtrudeGeometry,
  LatheGeometry,
  Shape,
  SplineCurve,
  TorusGeometry,
  Vector2,
} from 'three';
import type { BufferGeometry } from 'three';
import { PLAYER_STYLE } from '../../lib/players.ts';
import { joined, tinted } from './geometry.ts';

const IVORY = '#fffaf0';
const BRASS = '#edbd62';
/**
 * Sides of each round part. Every token is drawn twice a frame, so this is kept low. Phones get
 * fewer on the board for six, so that its 24 tokens take no more drawing than the 16 on the other.
 */
const SIDES = 26;
const FEWER_SIDES = 17;
/** Nearly fills a square, so tokens are easy to see on a phone. */
const SIZE = 1.12;

/** The outline of the waist, from the foot up to the collar. */
const WAIST = [
  [0.33, 0.1],
  [0.335, 0.15],
  [0.28, 0.215],
  [0.2, 0.3],
  [0.155, 0.4],
  [0.145, 0.5],
  [0.16, 0.55],
] as const;

const HEAD = { radius: 0.275, squash: 0.86, y: 0.74 };
const HEAD_STEPS = 11;
/** The head is cut flat here to hold the medallion, which faces the player. */
const MEDALLION = 0.19;
const CUT = Math.asin(MEDALLION / HEAD.radius);
const CROWN = HEAD.y + Math.cos(CUT) * HEAD.radius * HEAD.squash;

function waist(sides: number): BufferGeometry {
  const curve = new SplineCurve(WAIST.map(([r, y]) => new Vector2(r, y)));
  return new LatheGeometry(curve.getPoints(12), sides);
}

function head(sides: number): BufferGeometry {
  const bottom = Math.PI * 0.86;
  const points = Array.from({ length: HEAD_STEPS + 1 }, (_, i) => {
    const angle = bottom + ((CUT - bottom) * i) / HEAD_STEPS;
    return new Vector2(
      Math.sin(angle) * HEAD.radius,
      HEAD.y + Math.cos(angle) * HEAD.radius * HEAD.squash,
    );
  });
  return new LatheGeometry(points, sides);
}

function ring(sides: number, radius: number, tube: number, y: number): BufferGeometry {
  return new TorusGeometry(radius, tube, 8, sides).rotateX(Math.PI / 2).translate(0, y, 0);
}

function polygon(points: readonly (readonly [number, number])[]): Shape {
  return new Shape(points.map(([x, y]) => new Vector2(x, y)));
}

/** Matches the symbol shown beside each player's name. */
const SYMBOLS: Record<Color, () => Shape> = {
  red: () => new Shape().absarc(0, 0, 0.1, 0, Math.PI * 2) as Shape,
  green: () => polygon([[-0.115, -0.075], [0.115, -0.075], [0, 0.125]]),
  yellow: () => polygon([[-0.09, -0.09], [0.09, -0.09], [0.09, 0.09], [-0.09, 0.09]]),
  blue: () => polygon([[0, -0.13], [0.13, 0], [0, 0.13], [-0.13, 0]]),
  purple: () =>
    polygon([
      [-0.04, -0.115], [0.04, -0.115], [0.04, -0.04], [0.115, -0.04], [0.115, 0.04], [0.04, 0.04],
      [0.04, 0.115], [-0.04, 0.115], [-0.04, 0.04], [-0.115, 0.04], [-0.115, -0.04], [-0.04, -0.04],
    ]),
  pink: () =>
    polygon(
      Array.from({ length: 10 }, (_, i) => {
        const radius = i % 2 === 0 ? 0.135 : 0.062;
        const angle = Math.PI / 2 + (i * Math.PI) / 5;
        return [Math.cos(angle) * radius, Math.sin(angle) * radius] as const;
      }),
    ),
};

function build(color: Color, sides: number): BufferGeometry {
  const { hex } = PLAYER_STYLE[color];
  const symbol = new ExtrudeGeometry(SYMBOLS[color](), {
    depth: 0.012,
    bevelSize: 0.006,
    bevelThickness: 0.006,
    bevelSegments: 1,
    curveSegments: 10,
  });
  return joined([
    // A pale foot, so a token stands out on squares of its own colour.
    tinted(new CylinderGeometry(0.375, 0.39, 0.07, sides), IVORY).translate(0, 0.035, 0),
    tinted(ring(sides, 0.335, 0.034, 0.085), BRASS, true),
    tinted(waist(sides), hex),
    tinted(ring(sides, 0.165, 0.036, 0.555), BRASS, true),
    tinted(head(sides), hex),
    tinted(ring(sides, MEDALLION, 0.024, CROWN), BRASS, true),
    tinted(new CylinderGeometry(MEDALLION, MEDALLION, 0.02, sides), IVORY).translate(0, CROWN, 0),
    tinted(symbol, hex).rotateX(-Math.PI / 2).translate(0, CROWN + 0.012, 0),
  ]).scale(SIZE, SIZE, SIZE);
}

const shapes = new Map<string, BufferGeometry>();

/** A turned pawn with brass rings. One shape per colour, shared by its four tokens. */
export function tokenShape(color: Color, board: BoardSize): BufferGeometry {
  const key = `${color}${board}`;
  const light = board === 6 && window.matchMedia('(pointer: coarse)').matches;
  let shape = shapes.get(key);
  if (!shape) shapes.set(key, (shape = build(color, light ? FEWER_SIDES : SIDES)));
  return shape;
}
