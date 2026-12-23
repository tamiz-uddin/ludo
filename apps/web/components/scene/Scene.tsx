'use client';

import { legalMoves } from '@ludo/engine';
import { OrbitControls } from '@react-three/drei';
import { Canvas, useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import type { Vector3 } from 'three';
import { FOV } from '../../lib/camera.ts';
import { dieSpot, placements } from '../../lib/layout.ts';
import { selectLow, useSettings } from '../../lib/settings.ts';
import { selectCanAct, useGame } from '../../lib/store.ts';
import { DIE_REACH, tappedToken } from '../../lib/taps.ts';
import { Board, TOP } from './Board.tsx';
import { Die } from './Die.tsx';
import { FitCamera } from './FitCamera.tsx';
import { Halo } from './Halo.tsx';
import { Token } from './Token.tsx';

/** Draw a frame whenever the game changes. Otherwise nothing moves, which saves battery. */
function WakeOnChange() {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => useGame.subscribe(() => invalidate()), [invalidate]);
  return null;
}

/** The die, the tokens and the taps on them. */
function Pieces() {
  const game = useGame((s) => s.game);
  const canAct = useGame(selectCanAct);
  const places = useMemo(() => (game ? placements(game) : null), [game]);
  const movable = useMemo(
    () => new Set(game && canAct ? legalMoves(game).map((m) => m.token) : []),
    [game, canAct],
  );

  useEffect(() => {
    document.body.style.cursor = '';
    return () => {
      document.body.style.cursor = '';
    };
  }, [game, canAct]);

  if (!game || !places) return null;
  const canRoll = canAct && game.phase === 'roll';

  /** What a tap at a point on the board would do, if anything. */
  const actionAt = ({ x, z }: Vector3): (() => void) | null => {
    const { roll, move } = useGame.getState();
    if (canRoll) {
      const [dx, dz] = dieSpot(game.current);
      return Math.hypot(x - dx, z - dz) <= DIE_REACH ? () => roll() : null;
    }
    const token = tappedToken([x, z], places[game.current], movable);
    return token === null ? null : () => move(token);
  };

  return (
    <>
      {/* One surface takes every tap and picks the nearest piece, so small pieces are easy to hit. */}
      <mesh
        visible={false}
        position-y={TOP + 0.4}
        rotation-x={-Math.PI / 2}
        onClick={(event) => {
          if (event.delta <= 8) actionAt(event.point)?.(); // A drag turns the board instead.
        }}
        onPointerMove={(event) => {
          document.body.style.cursor = actionAt(event.point) ? 'pointer' : '';
        }}
        onPointerOut={() => (document.body.style.cursor = '')}
      >
        <planeGeometry args={[17, 17]} />
      </mesh>
      {canRoll && <Halo at={dieSpot(game.current)} size={1.7} />}
      <Die />
      {game.players.flatMap((color) =>
        places[color].map((placement, token) => (
          <Token
            key={`${color}${token}`}
            color={color}
            token={token}
            placement={placement}
            movable={color === game.current && movable.has(token)}
          />
        )),
      )}
    </>
  );
}

export function Scene() {
  const low = useSettings(selectLow);
  const shadowSize = window.matchMedia('(pointer: coarse)').matches ? 1024 : 2048;
  return (
    <Canvas
      flat
      shadows="percentage"
      frameloop="demand"
      dpr={low ? 1 : [1, 2]}
      camera={{ fov: FOV, position: [0, 30, 9] }}
      aria-label="Ludo board. Every move is also available as a button."
      role="img"
    >
      <FitCamera />
      <WakeOnChange />
      <hemisphereLight args={['#fff6e4', '#6d7f74', 1.5]} />
      <directionalLight
        position={[-7, 15, 6]}
        intensity={1.9}
        castShadow={!low}
        shadow-mapSize={[shadowSize, shadowSize]}
        shadow-camera-left={-12}
        shadow-camera-right={12}
        shadow-camera-top={12}
        shadow-camera-bottom={-12}
        shadow-normalBias={0.03}
      />
      <Board />
      <Pieces />
      <OrbitControls
        makeDefault
        enablePan={false}
        minPolarAngle={0.02}
        maxPolarAngle={1.1}
      />
    </Canvas>
  );
}
