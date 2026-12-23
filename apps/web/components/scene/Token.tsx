import type { Color } from '@ludo/engine';
import { useFrame } from '@react-three/fiber';
import type { ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { LatheGeometry, MathUtils, Vector2, Vector3 } from 'three';
import type { Group, Mesh } from 'three';
import { route } from '../../lib/layout.ts';
import type { Placement } from '../../lib/layout.ts';
import { PLAYER_STYLE } from '../../lib/players.ts';
import { useGame } from '../../lib/store.ts';
import { TOP } from './Board.tsx';
import { MAX_DELTA, timing } from './motion.ts';

const PROFILE = [
  [0.3, 0.08],
  [0.28, 0.14],
  [0.17, 0.28],
  [0.12, 0.5],
  [0.17, 0.55],
  [0, 0.58],
].map(([r, y]) => new Vector2(r, y));

/** Matches the symbol shown beside each player's name. */
function Topper({ color }: { color: Color }) {
  if (color === 'red') return <sphereGeometry args={[0.2, 24, 16]} />;
  if (color === 'green') return <coneGeometry args={[0.24, 0.42, 24]} />;
  if (color === 'yellow') return <boxGeometry args={[0.32, 0.32, 0.32]} />;
  return <octahedronGeometry args={[0.26]} />;
}

interface TokenProps {
  color: Color;
  token: number;
  placement: Placement;
  movable: boolean;
}

export function Token({ color, token, placement, movable }: TokenProps) {
  const group = useRef<Group>(null);
  const ring = useRef<Mesh>(null);
  const hop = useRef({ id: 0, time: 0, start: new Vector3() });
  const body = useMemo(() => new LatheGeometry(PROFILE, 32), []);
  const initial = useRef(placement).current;
  const { hex } = PLAYER_STYLE[color];

  useEffect(() => {
    if (!movable) document.body.style.cursor = '';
    return () => {
      document.body.style.cursor = '';
    };
  }, [movable]);

  useFrame(({ clock }, frameDelta) => {
    const delta = Math.min(frameDelta, MAX_DELTA);
    const { position, scale } = group.current!;
    if (ring.current) ring.current.scale.setScalar(1 + Math.sin(clock.elapsedTime * 5) * 0.1);

    const { pending, settle } = useGame.getState();
    if (pending?.kind === 'move' && pending.move.color === color && pending.move.token === token) {
      if (hop.current.id !== pending.id) {
        hop.current = { id: pending.id, time: 0, start: position.clone().setY(TOP) };
      }
      hop.current.time += delta;

      const stops = route(color, token, pending.move.from, pending.move.to);
      const seconds = timing().hop;
      const progress = seconds === 0 ? stops.length : hop.current.time / seconds;
      const step = Math.min(Math.floor(progress), stops.length - 1);
      const t = Math.min(progress - step, 1);
      const [x, z] = stops[step]!;
      const previous = step === 0 ? hop.current.start : null;
      const [px, pz] = previous ? [previous.x, previous.z] : stops[step - 1]!;
      position.set(
        MathUtils.lerp(px, x, t),
        TOP + Math.sin(t * Math.PI) * 0.55,
        MathUtils.lerp(pz, z, t),
      );
      scale.setScalar(MathUtils.damp(scale.x, 1, 12, delta));
      if (progress >= stops.length) settle(pending.id);
      return;
    }

    // Otherwise drift to the resting place. Captured tokens arc back to the yard this way.
    if (timing().hop === 0) {
      position.set(placement.x, TOP, placement.z);
      scale.setScalar(placement.scale);
      return;
    }
    const distance = Math.hypot(placement.x - position.x, placement.z - position.z);
    position.x = MathUtils.damp(position.x, placement.x, 7, delta);
    position.z = MathUtils.damp(position.z, placement.z, 7, delta);
    position.y = MathUtils.damp(position.y, TOP + (distance > 1 ? 1.6 : 0), 9, delta);
    scale.setScalar(MathUtils.damp(scale.x, placement.scale, 10, delta));
  });

  const select = (event: ThreeEvent<MouseEvent>) => {
    if (!movable || event.delta > 8) return; // A drag turns the camera instead.
    event.stopPropagation();
    useGame.getState().move(token);
  };

  return (
    <group ref={group} position={[initial.x, TOP, initial.z]} scale={initial.scale}>
      {/* A pale foot, so a token stands out on squares of its own colour. */}
      <mesh position-y={0.045} castShadow>
        <cylinderGeometry args={[0.35, 0.37, 0.09, 32]} />
        <meshStandardMaterial color="#fffaf0" roughness={0.4} />
      </mesh>
      <mesh geometry={body} castShadow>
        <meshStandardMaterial color={hex} roughness={0.3} />
      </mesh>
      <mesh position-y={0.72} castShadow>
        <Topper color={color} />
        <meshStandardMaterial color={hex} roughness={0.3} />
      </mesh>
      {movable && (
        <>
          <mesh ref={ring} position-y={0.04} rotation-x={-Math.PI / 2}>
            <ringGeometry args={[0.38, 0.5, 40]} />
            <meshBasicMaterial color="#1a1a1a" />
          </mesh>
          {/* A larger invisible target, easier to tap. */}
          <mesh
            position-y={0.5}
            onClick={select}
            onPointerOver={() => (document.body.style.cursor = 'pointer')}
            onPointerOut={() => (document.body.style.cursor = '')}
          >
            <cylinderGeometry args={[0.5, 0.5, 1.1, 12]} />
            <meshBasicMaterial transparent opacity={0} depthWrite={false} />
          </mesh>
        </>
      )}
    </group>
  );
}
