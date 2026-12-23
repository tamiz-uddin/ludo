import type { Ref } from 'react';
import { RingGeometry } from 'three';
import type { BufferGeometry, Mesh } from 'three';
import type { Point } from '../../lib/layout.ts';
import { TOP } from './Board.tsx';
import { joined, tinted } from './geometry.ts';

let shape: BufferGeometry | null = null;

/** Dark and light together show up on any part of a photo. */
function haloShape(): BufferGeometry {
  shape ??= joined([
    tinted(new RingGeometry(0.38, 0.5, 40), '#1a1a1a'),
    tinted(new RingGeometry(0.5, 0.58, 40), '#ffffff'),
  ]);
  return shape;
}

interface HaloProps {
  ref?: Ref<Mesh>;
  /** A place on the board. Without one, it sits at the foot of its parent. */
  at?: Point;
  size?: number;
}

/** A ring around something the player can tap. */
export function Halo({ ref = null, at, size = 1 }: HaloProps) {
  const position: [number, number, number] = at ? [at[0], TOP + 0.02, at[1]] : [0, 0.04, 0];
  return (
    <mesh ref={ref} geometry={haloShape()} position={position} rotation-x={-Math.PI / 2} scale={size}>
      <meshBasicMaterial vertexColors />
    </mesh>
  );
}
