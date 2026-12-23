import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { FOV, START_DIRECTION, fitView } from '../lib/camera.ts';
import { tappedToken } from '../lib/taps.ts';

describe('fitView', () => {
  const directions = [0.02, 0.5, 1.1].flatMap((polar) =>
    [0, 0.4, 2, -2.7].map((turn) => new Vector3().setFromSphericalCoords(1, polar, turn)),
  );

  it.each([0.46, 1, 1.8])('shows the whole board from any side at aspect %s', (aspect) => {
    for (const direction of [START_DIRECTION, ...directions]) {
      const { target, distance } = fitView(direction, aspect);
      const camera = new PerspectiveCamera(FOV, aspect);
      camera.position.copy(direction).multiplyScalar(distance).add(target);
      camera.lookAt(target);
      camera.updateMatrixWorld();
      const seen = [-8, 8].flatMap((x) =>
        [-8, 8].map((z) => new Vector3(x, 0, z).project(camera)),
      );
      const reach = Math.max(...seen.flatMap((p) => [Math.abs(p.x), Math.abs(p.y)]));
      expect(reach).toBeLessThan(1);
      expect(reach).toBeGreaterThan(0.8);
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
