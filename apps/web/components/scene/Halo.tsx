import type { Color } from '@ludo/engine';
import type { Ref } from 'react';
import type { Mesh } from 'three';
import type { Point } from '../../lib/layout.ts';
import { PLAYER_STYLE } from '../../lib/players.ts';
import { TOP } from './Board.tsx';
import { halo } from './textures.ts';

interface HaloProps {
  color: Color;
  ref?: Ref<Mesh>;
  /** A place on the board. Without one, it sits at the foot of its parent. */
  at?: Point;
  size?: number;
}

/** A ring around something the player can tap. */
export function Halo({ color, ref = null, at, size = 1 }: HaloProps) {
  const position: [number, number, number] = at ? [at[0], TOP + 0.02, at[1]] : [0, 0.02, 0];
  return (
    <mesh ref={ref} position={position} rotation-x={-Math.PI / 2} scale={size}>
      <planeGeometry args={[1.7, 1.7]} />
      <meshBasicMaterial map={halo(PLAYER_STYLE[color].hex)} transparent depthWrite={false} />
    </mesh>
  );
}
