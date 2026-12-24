import { useFrame, useThree } from '@react-three/fiber';
import { useRef } from 'react';
import { MathUtils } from 'three';
import type { Mesh } from 'three';
import { selectLayout, useGame } from '../../lib/store.ts';
import { TOP } from './Board.tsx';
import { MAX_DELTA, timing } from './motion.ts';
import { yardGlow } from './textures.ts';

/** The lit frame takes up 420 of the picture's 512 pixels. */
const PICTURE = 512 / 420;

/** A lit frame that glides to the yard of whoever plays next. */
export function TurnGlow() {
  const mesh = useRef<Mesh>(null);
  const placed = useRef(false);
  const invalidate = useThree((s) => s.invalidate);
  const { photo } = useGame(selectLayout);
  // Around a whole square yard, or just outside a round one's coloured band.
  const size = (photo.round ? photo.size + photo.band * 2 + 0.06 : 6) * PICTURE;

  useFrame((_, frameDelta) => {
    const state = useGame.getState();
    const { game } = state;
    if (!game || !mesh.current) return;
    const { position } = mesh.current;
    mesh.current.visible = game.phase !== 'over';
    const [x, z] = selectLayout(state).yardCentre(game.current);
    const near = Math.hypot(x - position.x, z - position.z) < 0.005;
    if (!placed.current || near || timing().hop === 0) {
      position.x = x;
      position.z = z;
      placed.current = true;
      return;
    }
    const delta = Math.min(frameDelta, MAX_DELTA);
    position.x = MathUtils.damp(position.x, x, 9, delta);
    position.z = MathUtils.damp(position.z, z, 9, delta);
    invalidate();
  });

  return (
    <mesh ref={mesh} position-y={TOP + 0.012} rotation-x={-Math.PI / 2}>
      <planeGeometry args={[size, size]} />
      <meshBasicMaterial map={yardGlow(photo.round)} transparent depthWrite={false} />
    </mesh>
  );
}
