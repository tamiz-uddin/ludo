import { useFrame, useThree } from '@react-three/fiber';
import { useRef } from 'react';
import { CircleGeometry, MathUtils, Quaternion, Vector3 } from 'three';
import type { BufferGeometry, Mesh } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { reportFps } from '../../lib/settings.ts';
import { play } from '../../lib/sound.ts';
import { selectLayout, useGame } from '../../lib/store.ts';
import { TOP } from './Board.tsx';
import { Glossy } from './Glossy.tsx';
import { emit } from './events.ts';
import { joined, tinted } from './geometry.ts';
import { MAX_DELTA, STRIKES, throwHeight, timing } from './motion.ts';

const SIZE = 0.95;
const REST = TOP + 0.02 + SIZE / 2;
const UP = new Vector3(0, 1, 0);
const FORWARD = new Vector3(0, 0, 1);

/** Outward direction of each face. Opposite faces add to 7. */
const FACES: Record<number, Vector3> = {
  1: new Vector3(0, 1, 0),
  6: new Vector3(0, -1, 0),
  2: new Vector3(0, 0, 1),
  5: new Vector3(0, 0, -1),
  3: new Vector3(1, 0, 0),
  4: new Vector3(-1, 0, 0),
};

const A = 0.22;
const PIPS: Record<number, [number, number][]> = {
  1: [[0, 0]],
  2: [[-A, -A], [A, A]],
  3: [[-A, -A], [0, 0], [A, A]],
  4: [[-A, -A], [A, -A], [-A, A], [A, A]],
  5: [[-A, -A], [A, -A], [0, 0], [-A, A], [A, A]],
  6: [[-A, -A], [A, -A], [-A, 0], [A, 0], [-A, A], [A, A]],
};

/** The rotation that puts a value on top. */
function facing(value: number): Quaternion {
  return new Quaternion().setFromUnitVectors(FACES[value]!, UP);
}

let shape: BufferGeometry | null = null;

/** The die and its pips as one shape. */
export function dieShape(): BufferGeometry {
  if (shape) return shape;
  const pips = Object.entries(PIPS).flatMap(([face, spots]) => {
    const value = Number(face);
    const turn = new Quaternion().setFromUnitVectors(FORWARD, FACES[value]!);
    const pip = new CircleGeometry(value === 1 ? 0.12 : 0.085, 20);
    return spots.map(([x, y]) =>
      tinted(pip, value === 1 ? '#c22b22' : '#20201e')
        .translate(x, y, SIZE / 2 + 0.002)
        .applyQuaternion(turn),
    );
  });
  const body = new RoundedBoxGeometry(SIZE, SIZE, SIZE, 5, 0.17);
  shape = joined([tinted(body, '#fffaf0'), ...pips]);
  return shape;
}

export function Die() {
  const mesh = useRef<Mesh>(null);
  const anim = useRef({ id: 0, time: 0, frames: 0, startedAt: 0, strikes: 0, sideways: 0 });
  const invalidate = useThree((s) => s.invalidate);
  const target = useRef(new Quaternion());
  const spin = useRef(new Quaternion());
  const before = useRef(new Quaternion());
  const axis = useRef(new Vector3(1, 0, 0));

  useFrame((_, frameDelta) => {
    const delta = Math.min(frameDelta, MAX_DELTA);
    const state = useGame.getState();
    const { game, pending, face, land, settle } = state;
    if (!game) return;
    const { position, quaternion } = mesh.current!;
    const { roll, hold } = timing();

    // Keep travelling to the current player's yard even if they roll before it arrives.
    const [x, z] = selectLayout(state).yardCentre(game.current);
    position.x = roll === 0 ? x : MathUtils.damp(position.x, x, 8, delta);
    position.z = roll === 0 ? z : MathUtils.damp(position.z, z, 8, delta);

    if (pending?.kind === 'roll') {
      if (anim.current.id !== pending.id) {
        anim.current = {
          id: pending.id,
          time: 0,
          frames: 0,
          startedAt: performance.now(),
          strikes: 0,
          sideways: Math.random() - 0.5,
        };
        before.current.copy(quaternion);
        // Only for looks. The value was already decided.
        axis.current.set(1, Math.random() - 0.5, Math.random() * 2 - 1).normalize();
        play('roll');
        target.current.copy(facing(pending.value));
      }
      anim.current.time += delta;
      anim.current.frames++;
      invalidate();
      const t = roll === 0 ? 1 : Math.min(anim.current.time / roll, 1);
      // Unwind a spin that reaches zero exactly on the chosen face.
      spin.current.setFromAxisAngle(axis.current, (1 - t) ** 2 * Math.PI * 7);
      quaternion.multiplyQuaternions(spin.current, target.current);
      if (t < 0.18) quaternion.slerpQuaternions(before.current, quaternion.clone(), t / 0.18);
      position.y = REST + throwHeight(t);
      if (t < 1) position.x += Math.sin(t * Math.PI) * (1 - t) * anim.current.sideways * delta * 14;
      const strikes = STRIKES.filter((strike) => t >= strike).length;
      if (strikes > anim.current.strikes) {
        emit({ kind: 'ripple', at: [position.x, position.z], hex: '#ffffff', size: 2.4 / strikes });
        if (strikes === 1) emit({ kind: 'jolt', strength: 0.25 });
        anim.current.strikes = strikes;
      }
      if (t === 1) {
        if (!pending.landed) {
          land(pending.id);
          const seconds = (performance.now() - anim.current.startedAt) / 1000;
          if (roll > 0) reportFps(anim.current.frames / seconds);
        }
        const playable = pending.result.state.phase === 'move';
        if (anim.current.time >= roll + (playable ? 0 : hold)) settle(pending.id);
      }
      return;
    }

    if (roll === 0) {
      position.y = REST;
      quaternion.copy(facing(face));
      return;
    }
    position.y = MathUtils.damp(position.y, REST, 12, delta);
    target.current.copy(facing(face));
    quaternion.slerp(target.current, 1 - Math.exp(-14 * delta));
    const resting =
      Math.hypot(position.x - x, position.y - REST, position.z - z) < 0.003 &&
      quaternion.angleTo(target.current) < 0.003;
    if (!resting) invalidate();
  });

  return (
    <mesh ref={mesh} geometry={dieShape()} position={[0, 3, 0]} castShadow>
      <Glossy />
    </mesh>
  );
}
