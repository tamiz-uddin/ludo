import { PerspectiveCamera, Vector3 } from 'three';

export const FOV = 38;
/** Nearly overhead, so the printed board reads clearly but still looks solid. */
export const START_DIRECTION = new Vector3(0, 1, 0.3).normalize();

const HALF_BOARD = 8;
/** Share of the screen the board may fill. */
const FILL = 0.96;
/** What must stay on screen: the board's corners, with headroom for tokens. */
const EXTENT = [-HALF_BOARD, HALF_BOARD].flatMap((x) =>
  [-HALF_BOARD, HALF_BOARD].flatMap((z) => [new Vector3(x, -0.3, z), new Vector3(x, 1, z)]),
);

export interface View {
  readonly target: Vector3;
  readonly distance: number;
}

/** Where to look, and from how far, so the board fills the screen without being cut off. */
export function fitView(direction: Vector3, aspect: number): View {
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
    const projected = EXTENT.map((corner) => {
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
