import { COLORS } from '@ludo/engine';
import type { Color } from '@ludo/engine';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import {
  ConeGeometry,
  CylinderGeometry,
  LatheGeometry,
  MathUtils,
  OctahedronGeometry,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  Vector3,
} from 'three';
import type { BufferGeometry, Group, Mesh } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { route } from '../../lib/layout.ts';
import type { Placement } from '../../lib/layout.ts';
import { PLAYER_STYLE } from '../../lib/players.ts';
import { selectLow, useSettings } from '../../lib/settings.ts';
import { play } from '../../lib/sound.ts';
import { useGame } from '../../lib/store.ts';
import { TOP } from './Board.tsx';
import { Glossy } from './Glossy.tsx';
import { Halo } from './Halo.tsx';
import { emit } from './events.ts';
import { joined, tinted } from './geometry.ts';
import { MAX_DELTA, WOBBLE_SECONDS, drop, easeInOut, timing, wobble } from './motion.ts';

/** The outline of a turned wooden pawn, from the foot up. */
const PROFILE = [
  [0.33, 0.07],
  [0.34, 0.12],
  [0.31, 0.17],
  [0.23, 0.22],
  [0.17, 0.31],
  [0.135, 0.42],
  [0.13, 0.5],
  [0.16, 0.54],
  [0, 0.6],
].map(([r, y]) => new Vector2(r, y));

const DROP_SECONDS = 0.75;
const FLIGHT_SECONDS = 0.7;

/** Matches the symbol shown beside each player's name. */
const TOPPERS: Record<Color, () => BufferGeometry> = {
  red: () => new SphereGeometry(0.21, 28, 18),
  green: () => new ConeGeometry(0.24, 0.42, 28),
  yellow: () => new RoundedBoxGeometry(0.33, 0.33, 0.33, 3, 0.05),
  blue: () => new OctahedronGeometry(0.26),
};

const shapes = new Map<Color, BufferGeometry>();

/** One shape per colour, shared by its four tokens. */
function tokenShape(color: Color): BufferGeometry {
  let shape = shapes.get(color);
  if (!shape) {
    const { hex } = PLAYER_STYLE[color];
    shape = joined([
      // A pale foot, so a token stands out on squares of its own colour.
      tinted(new CylinderGeometry(0.36, 0.38, 0.09, 36), '#fffaf0').translate(0, 0.045, 0),
      tinted(new LatheGeometry(PROFILE, 36), hex),
      tinted(new TorusGeometry(0.15, 0.035, 10, 32), '#f0c469')
        .rotateX(Math.PI / 2)
        .translate(0, 0.53, 0),
      tinted(TOPPERS[color](), hex).translate(0, 0.75, 0),
    ]);
    shapes.set(color, shape);
  }
  return shape;
}

interface TokenProps {
  color: Color;
  token: number;
  placement: Placement;
  movable: boolean;
}

/** Turn a piece about the axis that tips it towards a direction. */
const tip = new Vector3();
function lean(group: Group, dx: number, dz: number, angle: number) {
  const length = Math.hypot(dx, dz);
  if (length < 0.001) return;
  group.quaternion.setFromAxisAngle(tip.set(dz / length, 0, -dx / length), angle);
}

/** Change height while keeping volume, like something soft. */
function stretch(body: Mesh, height: number) {
  const width = 1 / Math.sqrt(height);
  body.scale.set(width, height, width);
}

export function Token({ color, token, placement, movable }: TokenProps) {
  const group = useRef<Group>(null);
  const body = useRef<Mesh>(null);
  const ring = useRef<Mesh>(null);
  const hop = useRef({ id: 0, time: 0, step: 0, start: new Vector3() });
  /** A captured token tumbling back to its yard, or null. */
  const flight = useRef<{ from: Vector3; time: number } | null>(null);
  const farFrames = useRef(0);
  /** Tokens fall into place one after another when the board appears. */
  const entry = useRef(-0.5 - (COLORS.indexOf(color) * 4 + token) * 0.04);
  const landed = useRef(WOBBLE_SECONDS);
  const initial = useRef(placement).current;
  const invalidate = useThree((s) => s.invalidate);
  const { hex } = PLAYER_STYLE[color];

  // Frames are only drawn on request, so ask for one when there is somewhere to go.
  useEffect(() => invalidate(), [invalidate, placement, movable]);

  useFrame(({ clock }, frameDelta) => {
    const delta = Math.min(frameDelta, MAX_DELTA);
    const piece = group.current!;
    const { position, scale } = piece;
    const shape = body.current!;
    const seconds = timing().hop;

    const land = (size: number) => {
      landed.current = 0;
      piece.quaternion.identity();
      emit({ kind: 'ripple', at: [position.x, position.z], hex, size });
    };

    if (landed.current < WOBBLE_SECONDS) {
      landed.current += delta;
      stretch(shape, wobble(landed.current));
      invalidate();
    }

    const idle = movable && seconds > 0 && !selectLow(useSettings.getState());
    if (idle) {
      const beat = clock.elapsedTime * 4.5;
      shape.position.y = Math.abs(Math.sin(beat)) * 0.16;
      ring.current?.scale.setScalar(1 + Math.cos(beat * 2) * 0.07);
      invalidate();
    } else if (shape.position.y > 0) {
      shape.position.y = Math.max(shape.position.y - delta, 0);
      invalidate();
    }

    const { pending, settle } = useGame.getState();
    if (pending?.kind === 'move' && pending.move.color === color && pending.move.token === token) {
      if (hop.current.id !== pending.id) {
        hop.current = { id: pending.id, time: 0, step: 0, start: position.clone().setY(TOP) };
        entry.current = DROP_SECONDS;
        flight.current = null;
      }
      hop.current.time += delta;

      const stops = route(color, token, pending.move.from, pending.move.to);
      const progress = seconds === 0 ? stops.length : hop.current.time / seconds;
      const step = Math.min(Math.floor(progress), stops.length - 1);
      const t = Math.min(progress - step, 1);
      const [x, z] = stops[step]!;
      const previous = step === 0 ? hop.current.start : null;
      const [px, pz] = previous ? [previous.x, previous.z] : stops[step - 1]!;
      const lift = Math.sin(t * Math.PI);
      position.set(MathUtils.lerp(px, x, t), TOP + lift * 0.62, MathUtils.lerp(pz, z, t));
      scale.setScalar(MathUtils.damp(scale.x, 1, 12, delta));
      lean(piece, x - px, z - pz, Math.cos(t * Math.PI) * 0.28);
      stretch(shape, 1 + lift * 0.14 - Math.max(0, 1 - t / 0.25) * 0.2);
      landed.current = WOBBLE_SECONDS;

      const done = progress >= stops.length;
      if (step > hop.current.step || done) play('hop');
      if (step > hop.current.step) emit({ kind: 'ripple', at: [px, pz], hex, size: 0.9 });
      hop.current.step = step;
      if (done) {
        land(1.7);
        settle(pending.id);
      }
      invalidate();
      return;
    }

    if (seconds === 0) {
      position.set(placement.x, TOP, placement.z);
      scale.setScalar(placement.scale);
      piece.quaternion.identity();
      stretch(shape, 1);
      return;
    }

    if (entry.current < DROP_SECONDS) {
      entry.current += delta;
      const t = MathUtils.clamp(entry.current / DROP_SECONDS, 0, 1);
      position.set(placement.x, TOP + drop(t) * 8, placement.z);
      scale.setScalar(placement.scale * Math.min(t * 5, 1));
      if (t === 1) landed.current = 0;
      invalidate();
      return;
    }

    if (flight.current) {
      const { from } = flight.current;
      flight.current.time += delta;
      const t = Math.min(flight.current.time / FLIGHT_SECONDS, 1);
      const along = easeInOut(t);
      position.set(
        MathUtils.lerp(from.x, placement.x, along),
        TOP + Math.sin(t * Math.PI) * 3,
        MathUtils.lerp(from.z, placement.z, along),
      );
      scale.setScalar(MathUtils.damp(scale.x, placement.scale, 10, delta));
      lean(piece, placement.x - from.x, placement.z - from.z, along * Math.PI * 4);
      if (t === 1) {
        flight.current = null;
        land(1.7);
      }
      invalidate();
      return;
    }

    const dx = placement.x - position.x;
    const dz = placement.z - position.z;
    const distance = Math.hypot(dx, dz);
    if (distance > 1.2) {
      // Just after a move, the new resting place can arrive a frame or two late, so be sure first.
      if (++farFrames.current > 3) flight.current = { from: position.clone(), time: 0 };
      invalidate();
      return;
    }
    farFrames.current = 0;

    // Shuffle over to share a square.
    if (distance < 0.003 && Math.abs(scale.x - placement.scale) < 0.003) {
      position.set(placement.x, TOP, placement.z);
      scale.setScalar(placement.scale);
      return;
    }
    position.x = MathUtils.damp(position.x, placement.x, 9, delta);
    position.z = MathUtils.damp(position.z, placement.z, 9, delta);
    position.y = MathUtils.damp(position.y, TOP, 9, delta);
    scale.setScalar(MathUtils.damp(scale.x, placement.scale, 10, delta));
    invalidate();
  });

  return (
    <group ref={group} position={[initial.x, TOP, initial.z]} scale={initial.scale}>
      <mesh ref={body} geometry={tokenShape(color)} castShadow>
        <Glossy />
      </mesh>
      {movable && <Halo ref={ring} color={color} />}
    </group>
  );
}
