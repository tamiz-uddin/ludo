import { PerspectiveCamera, Vector3 } from 'three';
import type { BoardLayout } from './layout.ts';

export const FOV = 38;
/** Nearly overhead, so the printed board reads clearly but still looks solid. */
export const START_DIRECTION = new Vector3(0, 1, 0.3).normalize();

/** From the outer squares to just past the frame, before trimming. */
const FRAME = 1.15;
/** Share of the screen the board may fill. */
const FILL = 0.96;
/** What must stay on screen: the board's corners, with headroom for tokens. */
export function extentOf({ outline, trim }: BoardLayout): Vector3[] {
  return outline(FRAME * trim).flatMap(([x, z]) => [new Vector3(x, -0.6, z), new Vector3(x, 1, z)]);
}

export interface View {
  readonly target: Vector3;
  readonly distance: number;
}

/** Where to look, and from how far, so the board fills the screen without being cut off. */
export function fitView(direction: Vector3, aspect: number, extent: readonly Vector3[]): View {
  const camera = new PerspectiveCamera(FOV, aspect);
  const halfHeight = Math.tan((FOV * Math.PI) / 360);
  const target = new Vector3();
  const point = new Vector3();
  const right = new Vector3();
  const up = new Vector3();
  let distance = 30;

  // Perspective makes near parts larger, so approach the fit in a few steps.
  for (let i = 0; i < 16; i++) {
    camera.position.copy(direction).multiplyScalar(distance).add(target);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    const projected = extent.map((corner) => {
      const { x, y } = point.copy(corner).project(camera);
      return { x, y };
    });
    const xs = projected.map((p) => p.x);
    const ys = projected.map((p) => p.y);
    const [left, rightmost] = [Math.min(...xs), Math.max(...xs)];
    const [bottom, top] = [Math.min(...ys), Math.max(...ys)];

    right.setFromMatrixColumn(camera.matrixWorld, 0);
    up.setFromMatrixColumn(camera.matrixWorld, 1).setY(0).normalize();
    target.addScaledVector(right, ((left + rightmost) / 2) * distance * halfHeight * aspect);
    target.addScaledVector(up, ((bottom + top) / 2) * distance * halfHeight);
    distance *= Math.max(rightmost - left, top - bottom) / 2 / FILL;
  }
  return { target, distance };
}

/** A point on the board as the player sees it: `x` to their right, `z` towards them. */
export interface Spot {
  readonly x: number;
  readonly z: number;
}

/** Closer to the middle than this, tiny movements would turn the board wildly. */
const MIN_GRIP = 2.5;
/** How far a slide goes, in squares, to turn the board by one radian. */
const SLIDE_SQUARES = 6;

/**
 * What a drag that starts at a spot is meant to do.
 * `grab` turns the board like a tray held at that spot. `slide` turns it when there is nothing to
 * hold, such as when dragging across the middle. `tilt` tips it towards or away from the player.
 */
export type DragKind = 'grab' | 'slide' | 'tilt';

export function dragKind(from: Spot, to: Spot): DragKind {
  const move = { x: to.x - from.x, z: to.z - from.z };
  const grip = Math.hypot(from.x, from.z);
  const around = Math.abs(from.z * move.x - from.x * move.z) / (grip * Math.hypot(move.x, move.z));
  if (grip >= MIN_GRIP && around >= 0.5) return 'grab';
  return Math.abs(move.z) > Math.abs(move.x) ? 'tilt' : 'slide';
}

/** The angle to turn the board by so it follows a drag, anticlockwise from above. */
export function dragTurn(kind: DragKind, from: Spot, to: Spot, start: Spot): number {
  if (kind === 'tilt') return 0;
  if (kind === 'slide') return ((to.x - from.x) / SLIDE_SQUARES) * (start.z < 0 ? -1 : 1);
  const turn = Math.atan2(to.x, to.z) - Math.atan2(from.x, from.z);
  const shortest = Math.atan2(Math.sin(turn), Math.cos(turn));
  return shortest * Math.min(Math.hypot(from.x, from.z) / MIN_GRIP, 1);
}

const SNAP = 0.22;

/** The nearest angle at which the player's own yard is nearest again. */
export function homeTurn(turn: number): number {
  return Math.round(turn / (2 * Math.PI)) * 2 * Math.PI;
}

/** Where a turning board comes to rest: with a yard nearest if it was nearly so anyway. */
export function restingTurn(turn: number, yards: number): number {
  const step = (2 * Math.PI) / yards;
  const square = Math.round(turn / step) * step;
  return Math.abs(turn - square) < SNAP ? square : turn;
}
