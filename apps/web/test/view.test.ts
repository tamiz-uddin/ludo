import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { FOV, START_DIRECTION, dragKind, dragTurn, extentOf, fitView, homeTurn, restingTurn } from '../lib/camera.ts';
import { drop, throwHeight } from '../components/scene/motion.ts';
import { layoutFor } from '../lib/layout.ts';
import { tappedToken } from '../lib/taps.ts';

describe('fitView', () => {
  const directions = [0.02, 0.5, 1.1].flatMap((polar) =>
    [0, 0.4, 2, -2.7].map((turn) => new Vector3().setFromSphericalCoords(1, polar, turn)),
  );

  it.each([
    [4, 0.46], [4, 1], [4, 1.8], [6, 0.46], [6, 1], [6, 1.8],
  ] as const)('shows the whole board for %i from any side at aspect %s', (size, aspect) => {
    const layout = layoutFor('red', size);
    for (const direction of [START_DIRECTION, ...directions]) {
      const { target, distance } = fitView(direction, aspect, extentOf(layout));
      const camera = new PerspectiveCamera(FOV, aspect);
      camera.position.copy(direction).multiplyScalar(distance).add(target);
      camera.lookAt(target);
      camera.updateMatrixWorld();
      const seen = layout.outline(0.5).map(([x, z]) => new Vector3(x, 0, z).project(camera));
      const reach = Math.max(...seen.flatMap((p) => [Math.abs(p.x), Math.abs(p.y)]));
      expect(reach).toBeLessThan(1);
      expect(reach).toBeGreaterThan(0.8);
    }
  });
});

describe('dragging', () => {
  const near = { x: 0, z: 6 };
  const far = { x: 0, z: -6 };
  const right = { x: 6, z: 0 };
  const middle = { x: 0.5, z: 0.5 };
  const by = (from: { x: number; z: number }, x: number, z: number) => ({
    x: from.x + x,
    z: from.z + z,
  });

  it('tells turning from tilting by where the board is held', () => {
    expect(dragKind(near, by(near, 1, 0))).toBe('grab');
    expect(dragKind(right, by(right, 0, 1))).toBe('grab');
    expect(dragKind(near, by(near, 0, 1))).toBe('tilt');
    expect(dragKind(right, by(right, -1, 0))).toBe('slide');
    expect(dragKind(middle, by(middle, 1, 0))).toBe('slide');
  });

  it.each([near, far, right])('keeps the held spot under the finger at %o', (from) => {
    // Go a sixth of the way round. The board has to turn by the same angle.
    const angle = Math.atan2(from.x, from.z) + Math.PI / 3;
    const to = { x: Math.sin(angle) * 6, z: Math.cos(angle) * 6 };
    expect(dragTurn('grab', from, to, from)).toBeCloseTo(Math.PI / 3);
  });

  it('moves the near and far edges the way the finger goes', () => {
    expect(dragTurn('grab', near, by(near, -1, 0), near)).toBeLessThan(0);
    expect(dragTurn('grab', far, by(far, -1, 0), far)).toBeGreaterThan(0);
  });

  it('takes the short way round behind the board', () => {
    const turn = dragTurn('grab', { x: 0.5, z: -6 }, { x: -0.5, z: -6 }, far);
    expect(Math.abs(turn)).toBeLessThan(0.2);
  });

  it('goes back upright the short way, however far it was spun', () => {
    expect(homeTurn(1)).toBe(0);
    expect(homeTurn(Math.PI * 1.2)).toBeCloseTo(Math.PI * 2);
    expect(homeTurn(-Math.PI * 4.5)).toBeCloseTo(-Math.PI * 4);
  });

  it('comes to rest square when nearly square', () => {
    expect(restingTurn(0.1, 4)).toBe(0);
    expect(restingTurn(-Math.PI / 2 - 0.1, 4)).toBeCloseTo(-Math.PI / 2);
    expect(restingTurn(0.7, 4)).toBe(0.7);
    expect(restingTurn(Math.PI / 3 + 0.1, 6)).toBeCloseTo(Math.PI / 3);
  });
});

describe('animation curves', () => {
  it.each([
    ['throwHeight', throwHeight, 0, 0],
    ['drop', drop, 1, 0],
  ])('%s starts and ends in the right place without jumping', (_, curve, start, end) => {
    expect(curve(0)).toBeCloseTo(start);
    expect(curve(1)).toBeCloseTo(end);
    for (let t = 0; t < 1; t += 0.002) {
      expect(Math.abs(curve(t + 0.002) - curve(t))).toBeLessThan(0.08);
      expect(curve(t)).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('tappedToken', () => {
  const places = [
    { x: 0, z: 0, scale: 1 },
    { x: 1, z: 0, scale: 1 },
    { x: 5, z: 5, scale: 1 },
  ];

  it('picks the nearest token that can move', () => {
    expect(tappedToken([0.6, 0], places, new Set([0, 1, 2]))).toBe(1);
    expect(tappedToken([0.6, 0], places, new Set([0, 2]))).toBe(0);
  });

  it('ignores taps away from every movable token', () => {
    expect(tappedToken([3, 3], places, new Set([0, 1, 2]))).toBeNull();
    expect(tappedToken([5, 5], places, new Set([0, 1]))).toBeNull();
  });
});
