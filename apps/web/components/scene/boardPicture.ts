import { COLORS, LAST_RING_PROGRESS, SAFE_SQUARES } from '@ludo/engine';
import type { Color } from '@ludo/engine';
import { RING, homeColumn, spot, yardCentre } from '../../lib/layout.ts';
import type { Point } from '../../lib/layout.ts';
import { PLAYER_STYLE } from '../../lib/players.ts';

/** Width of the printed area, in board squares. */
export const PICTURE_SIZE = 15.7;

const CARD = '#fffdf6';
const INK = '#3d3a35';
const PHOTO_SIZE = 4.9;

type Context = CanvasRenderingContext2D;

const photoUrl = (color: Color) => `/board/${color}.webp`;

function square(ctx: Context, [x, z]: Point, size: number, fill: string, line = 0) {
  ctx.fillStyle = fill;
  ctx.fillRect(x - size / 2, z - size / 2, size, size);
  if (line === 0) return;
  ctx.lineWidth = line;
  ctx.strokeStyle = INK;
  ctx.strokeRect(x - size / 2, z - size / 2, size, size);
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

function heart(ctx: Context, at: Point, fill: string) {
  mark(ctx, at, 0, fill, () => {
    ctx.moveTo(0, 0.26);
    ctx.bezierCurveTo(-0.44, -0.04, -0.27, -0.36, 0, -0.14);
    ctx.bezierCurveTo(0.27, -0.36, 0.44, -0.04, 0, 0.26);
  });
}

/** Marks a stop, where tokens cannot be captured. */
function star(ctx: Context, at: Point, fill: string) {
  mark(ctx, at, 0, fill, () => {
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

function paintPath(ctx: Context) {
  RING.forEach((at, i) => {
    // Each colour prints the 13 squares nearest its yard, from one before its start.
    const { hex } = PLAYER_STYLE[COLORS[Math.floor((i + 1) / 13) % 4]!];
    square(ctx, at, 1, CARD, 0.04);
    square(ctx, at, 0.8, pale(hex));
    if (SAFE_SQUARES.has(i)) star(ctx, at, INK);
    else heart(ctx, at, hex);
  });
  for (const color of COLORS) {
    const { hex } = PLAYER_STYLE[color];
    const start = spot(color, 0, 0);
    square(ctx, start, 1, CARD, 0.04);
    square(ctx, start, 0.86, hex);
    star(ctx, start, CARD);
    arrow(ctx, start, spot(color, 0, 1), hex, 0.55);

    // Where this colour leaves the shared path.
    const turn = spot(color, 0, LAST_RING_PROGRESS);
    square(ctx, turn, 1, CARD, 0.04);
    square(ctx, turn, 0.8, pale(hex));
    arrow(ctx, turn, homeColumn(color)[0]!, hex);

    for (const at of homeColumn(color)) {
      square(ctx, at, 1, CARD, 0.04);
      square(ctx, at, 0.86, hex);
      heart(ctx, at, CARD);
    }
  }
}

function paintHome(ctx: Context) {
  COLORS.forEach((color, i) => {
    mark(ctx, [0, 0], (i * Math.PI) / 2, PLAYER_STYLE[color].hex, () => {
      ctx.moveTo(-1.5, -1.5);
      ctx.lineTo(0, 0);
      ctx.lineTo(-1.5, 1.5);
    });
  });
  ctx.strokeStyle = CARD;
  ctx.lineWidth = 0.08;
  ctx.beginPath();
  for (const side of [-1.5, 1.5]) {
    ctx.moveTo(-1.5, side);
    ctx.lineTo(1.5, -side);
  }
  ctx.stroke();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.04;
  ctx.strokeRect(-1.5, -1.5, 3, 3);
}

function paintYard(ctx: Context, color: Color, photo?: HTMLImageElement) {
  const centre = yardCentre(color);
  const { hex } = PLAYER_STYLE[color];
  square(ctx, centre, 6, hex, 0.04);
  square(ctx, centre, PHOTO_SIZE + 0.2, CARD);
  square(ctx, centre, PHOTO_SIZE, pale(hex), 0.04);
  if (!photo) return;
  const [x, z] = centre;
  ctx.drawImage(photo, x - PHOTO_SIZE / 2, z - PHOTO_SIZE / 2, PHOTO_SIZE, PHOTO_SIZE);
}

/** Paint the board like a printed card one. Photos are added by `addPhotos`. */
export function paintBoard(pixels: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = pixels;
  const ctx = canvas.getContext('2d')!;
  // From here on, one unit is one square and the origin is the middle of the board.
  ctx.scale(pixels / PICTURE_SIZE, pixels / PICTURE_SIZE);
  ctx.translate(PICTURE_SIZE / 2, PICTURE_SIZE / 2);
  square(ctx, [0, 0], PICTURE_SIZE, CARD);
  ctx.strokeStyle = PLAYER_STYLE.red.hex;
  ctx.lineWidth = 0.07;
  ctx.strokeRect(-7.64, -7.64, 15.28, 15.28);
  paintPath(ctx);
  paintHome(ctx);
  for (const color of COLORS) paintYard(ctx, color);
  return canvas;
}

/** Load the yard photos and paint them in. A missing photo leaves its yard plain. */
export async function addPhotos(canvas: HTMLCanvasElement): Promise<void> {
  const ctx = canvas.getContext('2d')!;
  await Promise.all(
    COLORS.map(async (color) => {
      const photo = new Image();
      photo.src = photoUrl(color);
      try {
        await photo.decode();
      } catch {
        return;
      }
      paintYard(ctx, color, photo);
    }),
  );
}
