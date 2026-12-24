import { SQUARES_PER_COLOR } from '@ludo/engine';
import type { Color } from '@ludo/engine';
import type { BoardLayout, Point } from '../../lib/layout.ts';
import { PLAYER_STYLE } from '../../lib/players.ts';

/** Pixels across the board for four at each quality. Other boards are printed just as finely. */
const SQUARES_ACROSS = 15.7;
/** Card showing around the squares, before trimming. */
const MARGIN = 0.35;

const CARD = '#fffdf6';
const INK = '#3d3a35';

type Context = CanvasRenderingContext2D;

function square(ctx: Context, [x, z]: Point, tilt: number, size: number, fill: string, line = 0) {
  ctx.save();
  ctx.translate(x, z);
  ctx.rotate(tilt);
  ctx.fillStyle = fill;
  ctx.fillRect(-size / 2, -size / 2, size, size);
  if (line > 0) {
    ctx.lineWidth = line;
    ctx.strokeStyle = INK;
    ctx.strokeRect(-size / 2, -size / 2, size, size);
  }
  ctx.restore();
}

function polygon(ctx: Context, points: readonly Point[]) {
  ctx.beginPath();
  for (const [x, z] of points) ctx.lineTo(x, z);
  ctx.closePath();
}

/** Draw a filled shape at a square, turned clockwise by an angle. */
function mark(ctx: Context, [x, z]: Point, angle: number, fill: string, path: () => void) {
  ctx.save();
  ctx.translate(x, z);
  ctx.rotate(angle);
  ctx.beginPath();
  path();
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.restore();
}

function heart(ctx: Context, at: Point, tilt: number, fill: string) {
  mark(ctx, at, tilt, fill, () => {
    ctx.moveTo(0, 0.26);
    ctx.bezierCurveTo(-0.44, -0.04, -0.27, -0.36, 0, -0.14);
    ctx.bezierCurveTo(0.27, -0.36, 0.44, -0.04, 0, 0.26);
  });
}

/** Marks a stop, where tokens cannot be captured. */
function star(ctx: Context, at: Point, tilt: number, fill: string) {
  mark(ctx, at, tilt, fill, () => {
    for (let i = 0; i < 10; i++) {
      const radius = i % 2 === 0 ? 0.43 : 0.21;
      const angle = (i * Math.PI) / 5 - Math.PI / 2;
      ctx.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
    }
  });
}

/** An arrow at one square, pointing towards another. */
function arrow(ctx: Context, at: Point, towards: Point, fill: string, size = 1) {
  mark(ctx, at, Math.atan2(towards[1] - at[1], towards[0] - at[0]), fill, () => {
    ctx.scale(size, size);
    ctx.moveTo(0.34, 0);
    ctx.lineTo(0.02, -0.27);
    ctx.lineTo(0.02, -0.1);
    ctx.lineTo(-0.32, -0.1);
    ctx.lineTo(-0.32, 0.1);
    ctx.lineTo(0.02, 0.1);
    ctx.lineTo(0.02, 0.27);
  });
}

/** The colour as it looks printed thinly on white card. */
function pale(hex: string): string {
  return `color-mix(in srgb, ${hex} 24%, ${CARD})`;
}

function paintPath(ctx: Context, { board, ring, tilts, tilt, spot, homeColumn }: BoardLayout) {
  const { colors, safe, lastRing } = board;
  ring.forEach((at, i) => {
    // Each colour prints the 13 squares nearest its yard, from one before its start.
    const { hex } = PLAYER_STYLE[colors[Math.floor((i + 1) / SQUARES_PER_COLOR) % colors.length]!];
    const lean = tilts[i]!;
    square(ctx, at, lean, 1, CARD, 0.04);
    square(ctx, at, lean, 0.8, pale(hex));
    if (safe.has(i)) star(ctx, at, lean, INK);
    else heart(ctx, at, lean, hex);
  });
  for (const color of colors) {
    const { hex } = PLAYER_STYLE[color];
    const lean = tilt(color);
    const start = spot(color, 0, 0);
    square(ctx, start, lean, 1, CARD, 0.04);
    square(ctx, start, lean, 0.86, hex);
    star(ctx, start, lean, CARD);
    arrow(ctx, start, spot(color, 0, 1), hex, 0.55);

    // Where this colour leaves the shared path.
    const turn = spot(color, 0, lastRing);
    square(ctx, turn, lean, 1, CARD, 0.04);
    square(ctx, turn, lean, 0.8, pale(hex));
    arrow(ctx, turn, homeColumn(color)[0]!, hex);

    for (const at of homeColumn(color)) {
      square(ctx, at, lean, 1, CARD, 0.04);
      square(ctx, at, lean, 0.86, hex);
      heart(ctx, at, lean, CARD);
    }
  }
}

function paintHome(ctx: Context, { board, angle, homeDepth }: BoardLayout) {
  const corners: Point[] = [];
  for (const color of board.colors) {
    const turned = angle(color);
    mark(ctx, [0, 0], turned, PLAYER_STYLE[color].hex, () => {
      ctx.moveTo(-homeDepth, -1.5);
      ctx.lineTo(0, 0);
      ctx.lineTo(-homeDepth, 1.5);
    });
    corners.push([
      -homeDepth * Math.cos(turned) - 1.5 * Math.sin(turned),
      -homeDepth * Math.sin(turned) + 1.5 * Math.cos(turned),
    ]);
  }
  ctx.strokeStyle = CARD;
  ctx.lineWidth = 0.08;
  ctx.beginPath();
  for (const [x, z] of corners.slice(corners.length / 2)) {
    ctx.moveTo(x, z);
    ctx.lineTo(-x, -z);
  }
  ctx.stroke();
  polygon(ctx, corners);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.04;
  ctx.stroke();
}

function paintYard(ctx: Context, color: Color, { photo, yardCentre, yardOutline }: BoardLayout) {
  const { hex } = PLAYER_STYLE[color];
  const centre = yardCentre(color);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.04;
  polygon(ctx, yardOutline(color));
  ctx.fillStyle = hex;
  ctx.fill();
  ctx.stroke();
  if (!photo.round) {
    square(ctx, centre, 0, photo.size + 0.2, CARD);
    square(ctx, centre, 0, photo.size, pale(hex), 0.04);
    return;
  }
  const disc = (size: number, fill: string) => {
    ctx.beginPath();
    ctx.arc(centre[0], centre[1], size / 2, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
  };
  disc(photo.size + 0.2, CARD);
  disc(photo.size, pale(hex));
  ctx.stroke();
}

/** The corners of the printed area. */
export const pictureOutline = ({ outline, trim }: BoardLayout) => outline(MARGIN * trim);

/** The size of a box around the printed area, in squares. */
export function pictureSize(layout: BoardLayout): readonly [width: number, height: number] {
  const corners = pictureOutline(layout);
  return [
    2 * Math.max(...corners.map(([x]) => Math.abs(x))),
    2 * Math.max(...corners.map(([, z]) => Math.abs(z))),
  ];
}

/** Paint the board like a printed card one. `YardPhoto` lays the photos on top. */
export function paintBoard(pixels: number, layout: BoardLayout): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const [width, height] = pictureSize(layout);
  canvas.width = Math.round((pixels * width) / SQUARES_ACROSS);
  canvas.height = Math.round((pixels * height) / SQUARES_ACROSS);
  const ctx = canvas.getContext('2d')!;
  // From here on, one unit is one square and the origin is the middle of the board.
  ctx.scale(canvas.width / width, canvas.height / height);
  ctx.translate(width / 2, height / 2);
  ctx.fillStyle = CARD;
  ctx.fillRect(-width / 2, -height / 2, width, height);
  polygon(ctx, layout.outline(0.14 * layout.trim));
  ctx.strokeStyle = PLAYER_STYLE.red.hex;
  ctx.lineWidth = 0.07;
  ctx.stroke();
  paintPath(ctx, layout);
  paintHome(ctx, layout);
  for (const color of layout.board.colors) paintYard(ctx, color, layout);
  return canvas;
}
