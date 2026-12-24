'use client';

import { COLORS, legalMoves, moverOf } from '@ludo/engine';
import { Canvas, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import type { Group, Vector3 } from 'three';
import { FOV } from '../../lib/camera.ts';
import { selectLow, useSettings } from '../../lib/settings.ts';
import { selectCanAct, selectLayout, useGame } from '../../lib/store.ts';
import { DIE_REACH, tappedToken } from '../../lib/taps.ts';
import { Board, TOP } from './Board.tsx';
import { BoardCamera } from './BoardCamera.tsx';
import { NamePlate } from './NamePlate.tsx';
import { Die } from './Die.tsx';
import { Effects } from './Effects.tsx';
import { Halo } from './Halo.tsx';
import { Lighting } from './Lighting.tsx';
import { Token } from './Token.tsx';
import { TurnGlow } from './TurnGlow.tsx';
import { YardPhoto } from './YardPhoto.tsx';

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
  const layout = useGame(selectLayout);
  const places = useMemo(() => (game ? layout.placements(game) : null), [game, layout]);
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
  const mover = moverOf(game);
  const canRoll = canAct && game.phase === 'roll';

  /** What a tap at a point on the board would do, if anything. */
  const actionAt = ({ x, z }: Vector3): (() => void) | null => {
    const { roll, move } = useGame.getState();
    if (canRoll) {
      const [dx, dz] = layout.yardCentre(game.current);
      return Math.hypot(x - dx, z - dz) <= DIE_REACH ? () => roll() : null;
    }
    const token = tappedToken([x, z], places[mover], movable);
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
      {canRoll && <Halo color={game.current} at={layout.yardCentre(game.current)} size={1.55} />}
      {game.players.map((color) => (
        <NamePlate key={color} color={color} />
      ))}
      <Die />
      {game.players.flatMap((color) =>
        places[color].map((placement, token) => (
          <Token
            key={`${color}${token}`}
            color={color}
            token={token}
            placement={placement}
            movable={color === mover && movable.has(token)}
          />
        )),
      )}
    </>
  );
}

export function Scene() {
  const low = useSettings(selectLow);
  const stage = useRef<Group>(null);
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
      <BoardCamera />
      <WakeOnChange />
      <Lighting />
      <group ref={stage}>
        <Board />
        {COLORS.map((color) => (
          <YardPhoto key={color} color={color} />
        ))}
        <TurnGlow />
        <Pieces />
        <Effects stage={stage} />
      </group>
    </Canvas>
  );
}
