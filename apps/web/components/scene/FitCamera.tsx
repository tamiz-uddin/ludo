import { useThree } from '@react-three/fiber';
import { useLayoutEffect, useRef } from 'react';
import { Vector3 } from 'three';
import type { PerspectiveCamera } from 'three';
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { START_DIRECTION, fitView } from '../../lib/camera.ts';

/** How much closer than the whole board a player can zoom. */
const MAX_ZOOM = 2.5;

/** Keep the whole board on screen for any screen shape, and while the player turns it. */
export function FitCamera() {
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const controls = useThree((s) => s.controls) as OrbitControls | null;
  const invalidate = useThree((s) => s.invalidate);
  const aspect = useThree((s) => s.size.width / s.size.height);
  /** The direction last fitted, its distance, and how far the player has zoomed in. */
  const view = useRef({ direction: START_DIRECTION.clone(), distance: 1, zoom: 1 });

  useLayoutEffect(() => {
    const refit = () => {
      const { direction, zoom } = view.current;
      const { target, distance } = fitView(direction, aspect);
      view.current.distance = distance;
      camera.position.copy(direction).multiplyScalar(distance * zoom).add(target);
      camera.lookAt(target);
      if (controls) {
        controls.target.copy(target);
        controls.minDistance = distance / MAX_ZOOM;
        controls.maxDistance = distance;
      }
      invalidate();
    };
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    refit();
    if (!controls) return;

    const offset = new Vector3();
    const onChange = () => {
      offset.copy(camera.position).sub(controls.target);
      const distance = offset.length();
      offset.normalize();
      view.current.zoom = Math.min(distance / view.current.distance, 1);
      if (offset.distanceTo(view.current.direction) < 1e-5) return;
      view.current.direction.copy(offset);
      refit();
    };
    controls.addEventListener('change', onChange);
    return () => controls.removeEventListener('change', onChange);
  }, [camera, controls, aspect, invalidate]);

  return null;
}
