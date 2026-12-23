'use client';

import { legalMoves } from '@ludo/engine';
import { OrbitControls } from '@react-three/drei';
import { Canvas, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo } from 'react';
import { Vector3 } from 'three';
import type { PerspectiveCamera } from 'three';
import { placements } from '../../lib/layout.ts';
import { selectLow, useSettings } from '../../lib/settings.ts';
import { selectCanAct, useGame } from '../../lib/store.ts';
import { Board } from './Board.tsx';
import { Die } from './Die.tsx';
import { Token } from './Token.tsx';

const FOV = 38;
const VIEW = new Vector3(0, 1, 0.62).normalize();
/** Closer to overhead, which makes better use of a tall screen. */
const PORTRAIT_VIEW = new Vector3(0, 1, 0.3).normalize();

const HALF_BOARD = 8;
/** Points that must stay on screen: the board's corners, with headroom for tokens at the back. */
const EXTENT = [-HALF_BOARD, HALF_BOARD].flatMap((x) => [
  new Vector3(x, 1, -HALF_BOARD),
  new Vector3(x, 0, HALF_BOARD),
]);

/** Centre the board and fill the space available, whatever the screen shape. */
function FitCamera() {
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const controls = useThree((s) => s.controls) as { target: Vector3; update: () => void } | null;
  const invalidate = useThree((s) => s.invalidate);
  const aspect = useThree((s) => s.size.width / s.size.height);

  useLayoutEffect(() => {
    const halfHeight = Math.tan((FOV * Math.PI) / 360);
    const view = aspect < 1 ? PORTRAIT_VIEW : VIEW;
    const target = new Vector3();
    const point = new Vector3();
    let distance = 30;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();

    // Perspective makes the near edge larger, so approach the fit in a few steps.
    for (let i = 0; i < 12; i++) {
      camera.position.copy(view).multiplyScalar(distance).add(target);
      camera.lookAt(target);
      camera.updateMatrixWorld();
      const projected = EXTENT.map((corner) => {
        const { x, y } = point.copy(corner).project(camera);
        return { x: Math.abs(x), y };
      });
      const top = Math.max(...projected.map((p) => p.y));
      const bottom = Math.min(...projected.map((p) => p.y));
      const width = Math.max(...projected.map((p) => p.x));
      target.z -= ((top + bottom) / 2) * distance * halfHeight;
      distance *= Math.max(width, (top - bottom) / 2) / 0.95;
    }
    camera.position.copy(view).multiplyScalar(distance).add(target);
    camera.lookAt(target);
    controls?.target.copy(target);
    controls?.update();
    invalidate();
  }, [camera, controls, aspect, invalidate]);
  return null;
}

/** Draw a frame whenever the game changes. Otherwise nothing moves, which saves battery. */
function WakeOnChange() {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => useGame.subscribe(() => invalidate()), [invalidate]);
  return null;
}

function Tokens() {
  const game = useGame((s) => s.game);
  const canAct = useGame(selectCanAct);
  const places = useMemo(() => (game ? placements(game) : null), [game]);
  const movable = useMemo(
    () => new Set(game && canAct ? legalMoves(game).map((m) => m.token) : []),
    [game, canAct],
  );
  if (!game || !places) return null;
  return game.players.flatMap((color) =>
    places[color].map((placement, token) => (
      <Token
        key={`${color}${token}`}
        color={color}
        token={token}
        placement={placement}
        movable={color === game.current && movable.has(token)}
      />
    )),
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
      camera={{ fov: FOV, position: [0, 20, 12] }}
      aria-label="Ludo board. Use the buttons below to play without it."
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
      <Tokens />
      <Die />
      <OrbitControls
        makeDefault
        enablePan={false}
        minDistance={10}
        maxDistance={70}
        minPolarAngle={0}
        maxPolarAngle={1.25}
      />
    </Canvas>
  );
}
