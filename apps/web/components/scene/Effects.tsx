import { boardOf } from '@ludo/engine';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { Color, Object3D, Vector3 } from 'three';
import type { Group, InstancedMesh, Mesh, MeshBasicMaterial } from 'three';
import { PLAYER_STYLE } from '../../lib/players.ts';
import { selectLow, useSettings } from '../../lib/settings.ts';
import { selectLayout, useGame } from '../../lib/store.ts';
import { TOP } from './Board.tsx';
import { emit, onEffect } from './events.ts';
import type { Effect } from './events.ts';
import { MAX_DELTA, easeOut } from './motion.ts';

const MAX_PIECES = 240;
const RIPPLES = 10;
const RIPPLE_SECONDS = 0.55;
const JOLT_SECONDS = 0.8;
const GOLD = ['#ffd978', '#f0b13c', '#fff4d0'];

interface Piece {
  position: Vector3;
  velocity: Vector3;
  turn: Vector3;
  color: Color;
  age: number;
  life: number;
  /** Paper falls slowly and flutters. Sparks just fall. */
  paper: boolean;
}

const between = (low: number, high: number) => low + Math.random() * (high - low);
const pick = (hexes: string[]) => new Color(hexes[Math.floor(Math.random() * hexes.length)]);

function burst(effect: Extract<Effect, { kind: 'burst' }>, share: number): Piece[] {
  return Array.from({ length: Math.ceil(effect.count * share) }, () => {
    const angle = Math.random() * Math.PI * 2;
    const out = between(0.3, 1) * effect.power;
    return {
      position: new Vector3(effect.at[0], TOP + 0.3, effect.at[1]),
      velocity: new Vector3(
        Math.cos(angle) * out,
        between(0.9, 2) * effect.power,
        Math.sin(angle) * out,
      ),
      turn: new Vector3(between(-9, 9), between(-9, 9), between(-9, 9)),
      color: pick(effect.hexes),
      age: 0,
      life: between(0.6, 1.1),
      paper: false,
    };
  });
}

function confetti(hexes: string[], share: number): Piece[] {
  return Array.from({ length: Math.ceil(MAX_PIECES * share) }, () => ({
    position: new Vector3(between(-9, 9), between(7, 17), between(-9, 9)),
    velocity: new Vector3(between(-1, 1), between(-2, 0), between(-1, 1)),
    turn: new Vector3(between(-6, 6), between(-6, 6), between(-6, 6)),
    color: pick(hexes),
    age: 0,
    life: between(4, 6.5),
    paper: true,
  }));
}

/** Choose effects for what just happened in the game. */
function useGameEffects() {
  useEffect(
    () =>
      useGame.subscribe((state, before) => {
        const { game, pending } = state;
        const { spot, yardCentre } = selectLayout(state);
        if (!game || !before.game) return;
        if (pending?.kind === 'roll' && pending.landed && pending.value === 6) {
          const wasLanded = before.pending?.kind === 'roll' && before.pending.landed;
          if (!wasLanded) {
            emit({ kind: 'burst', at: yardCentre(game.current), hexes: GOLD, count: 22, power: 2.6 });
          }
        }
        if (game.phase === 'over' && before.game.phase !== 'over') {
          emit({ kind: 'confetti', hexes: [...boardOf(game).colors.map((c) => PLAYER_STYLE[c].hex), ...GOLD] });
        }
        const done = before.pending;
        if (done?.kind !== 'move' || game !== done.result.state) return;
        const { move } = done;
        const at = spot(move.color, move.token, move.to);
        if (move.captures.length > 0) {
          const hexes = move.captures.map((c) => PLAYER_STYLE[c.color].hex);
          emit({ kind: 'burst', at, hexes: [...hexes, '#ffffff'], count: 46, power: 3.6 });
          emit({ kind: 'ripple', at, hex: '#ffffff', size: 3 });
          emit({ kind: 'jolt', strength: 1 });
        }
        if (move.to === boardOf(game).home) {
          const hexes = [...GOLD, PLAYER_STYLE[move.color].hex];
          emit({ kind: 'burst', at, hexes, count: 60, power: 3.4 });
          emit({ kind: 'ripple', at, hex: GOLD[0]!, size: 3 });
        }
      }),
    [],
  );
}

/** Sparks, confetti, ripples and a jolt of the board. Draws nothing while quiet. */
export function Effects({ stage }: { stage: RefObject<Group | null> }) {
  const invalidate = useThree((s) => s.invalidate);
  const mesh = useRef<InstancedMesh>(null);
  const rings = useRef<(Mesh | null)[]>([]);
  const pieces = useRef<Piece[]>([]);
  const ripples = useRef(Array.from({ length: RIPPLES }, () => ({ age: RIPPLE_SECONDS, size: 1 })));
  const nextRipple = useRef(0);
  const jolt = useRef({ age: JOLT_SECONDS, strength: 0 });
  const dummy = useRef(new Object3D()).current;
  useGameEffects();

  useEffect(
    () =>
      onEffect((effect) => {
        const share = selectLow(useSettings.getState()) ? 0.4 : 1;
        if (effect.kind === 'ripple') {
          const index = nextRipple.current++ % RIPPLES;
          const ring = rings.current[index];
          if (!ring) return;
          ripples.current[index] = { age: 0, size: effect.size };
          ring.position.set(effect.at[0], TOP + 0.03 + index * 0.001, effect.at[1]);
          (ring.material as MeshBasicMaterial).color.set(effect.hex);
        } else if (effect.kind === 'jolt') {
          jolt.current = { age: 0, strength: effect.strength };
        } else {
          const added =
            effect.kind === 'burst' ? burst(effect, share) : confetti(effect.hexes, share);
          pieces.current = [...pieces.current, ...added].slice(-MAX_PIECES);
        }
        invalidate();
      }),
    [invalidate],
  );

  useFrame((_, frameDelta) => {
    const delta = Math.min(frameDelta, MAX_DELTA);
    let busy = false;

    ripples.current.forEach((ripple, i) => {
      const ring = rings.current[i];
      if (!ring) return;
      ring.visible = ripple.age < RIPPLE_SECONDS;
      if (!ring.visible) return;
      const t = ripple.age / RIPPLE_SECONDS;
      ring.scale.setScalar(0.3 + easeOut(t) * ripple.size);
      (ring.material as MeshBasicMaterial).opacity = (1 - t) * 0.75;
      ripple.age += delta;
      busy = true;
    });

    if (stage.current && jolt.current.age < JOLT_SECONDS) {
      const { age, strength } = jolt.current;
      jolt.current.age += delta;
      const over = jolt.current.age >= JOLT_SECONDS;
      const swing = over ? 0 : Math.exp(-6 * age) * Math.sin(26 * age) * strength;
      stage.current.position.y = -0.22 * swing;
      stage.current.rotation.x = 0.012 * swing;
      busy = true;
    }

    const { size } = selectLayout(useGame.getState()).board;
    const isOver = ({ x, z }: Vector3) =>
      size === 4 ? Math.max(Math.abs(x), Math.abs(z)) < 8.6 : Math.hypot(x, z) < 9.3;
    const instanced = mesh.current!;
    pieces.current = pieces.current.filter((p) => p.age < p.life);
    pieces.current.forEach((piece, i) => {
      const { position, velocity, turn } = piece;
      piece.age += delta;
      velocity.y -= (piece.paper ? 5 : 11) * delta;
      if (piece.paper) {
        velocity.multiplyScalar(Math.exp(-1.6 * delta));
        velocity.x += Math.sin(piece.age * 4 + turn.x) * 3 * delta;
      }
      position.addScaledVector(velocity, delta);
      if (position.y < TOP + 0.05 && isOver(position)) {
        position.y = TOP + 0.05;
        velocity.set(velocity.x * 0.5, Math.abs(velocity.y) * 0.35, velocity.z * 0.5);
        if (piece.paper) turn.multiplyScalar(0.6);
      }
      dummy.position.copy(position);
      dummy.rotation.set(turn.x * piece.age, turn.y * piece.age, turn.z * piece.age);
      dummy.scale.setScalar(Math.min((piece.life - piece.age) * 3, 1) * (piece.paper ? 1.5 : 1));
      if (piece.age >= piece.life) dummy.scale.setScalar(0);
      dummy.updateMatrix();
      instanced.setMatrixAt(i, dummy.matrix);
      instanced.setColorAt(i, piece.color);
    });
    instanced.count = pieces.current.length;
    instanced.visible = instanced.count > 0;
    if (instanced.visible) {
      instanced.instanceMatrix.needsUpdate = true;
      if (instanced.instanceColor) instanced.instanceColor.needsUpdate = true;
      busy = true;
    }
    if (busy) invalidate();
  });

  return (
    <>
      <instancedMesh
        ref={mesh}
        args={[undefined, undefined, MAX_PIECES]}
        frustumCulled={false}
        visible={false}
      >
        <boxGeometry args={[0.17, 0.02, 0.11]} />
        <meshLambertMaterial />
      </instancedMesh>
      {ripples.current.map((_, i) => (
        <mesh
          key={i}
          ref={(ring) => {
            rings.current[i] = ring;
          }}
          rotation-x={-Math.PI / 2}
          visible={false}
        >
          <ringGeometry args={[0.42, 0.5, 48]} />
          <meshBasicMaterial transparent depthWrite={false} />
        </mesh>
      ))}
    </>
  );
}
