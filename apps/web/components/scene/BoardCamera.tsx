import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { MathUtils, Vector3 } from 'three';
import type { PerspectiveCamera } from 'three';
import {
  START_DIRECTION,
  dragKind,
  dragTurn,
  extentOf,
  fitView,
  homeTurn,
  restingTurn,
} from '../../lib/camera.ts';
import type { DragKind, Spot } from '../../lib/camera.ts';
import { reducedMotion, reportFps, useSettings } from '../../lib/settings.ts';
import { selectLayout, useGame } from '../../lib/store.ts';
import { TOP } from './Board.tsx';
import { MAX_DELTA, easeInOut, timing } from './motion.ts';

/** A pose around the board: how far from overhead, how far round, and how close. */
interface Pose {
  polar: number;
  turn: number;
  zoom: number;
}

const START: Pose = { polar: Math.acos(START_DIRECTION.y), turn: 0, zoom: 1 };
/** The camera sweeps in from low and to one side when the board appears. */
const INTRO: Pose = { polar: 1.15, turn: -0.75, zoom: 1.35 };
const INTRO_SECONDS = 1.7;
/** Frames to skip before timing, while shaders and textures load. */
const WARM_UP_FRAMES = 6;
const TIMED_MS = 500;

const MIN_POLAR = 0.02;
const MAX_POLAR = 1.1;
/** Share of the full distance at the closest zoom. */
const CLOSEST = 0.4;
/** Movement in pixels before a press counts as a drag. Matches the limit for taps. */
const DRAG_PIXELS = 8;

/** How quickly the board catches up with a finger, and how gently it stops when let go. */
const FOLLOW = 26;
const COAST = 5;
/** How long the board stays turned or zoomed in after it is let go. */
const RETURN_MS = 3000;

interface Finger {
  x: number;
  y: number;
}

/**
 * Holds the camera, so that dragging feels like turning a real board on a table. The spot under
 * the finger stays under the finger, and the board coasts to a stop when let go.
 * The whole board stays on screen at every angle. Left alone, it turns back and zooms out again, so
 * the player's yard is never left upside down or out of sight.
 */
export function BoardCamera() {
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const canvas = useThree((s) => s.gl.domElement);
  const invalidate = useThree((s) => s.invalidate);
  const aspect = useThree((s) => s.size.width / s.size.height);
  const layout = useGame(selectLayout);
  const extent = useMemo(() => extentOf(layout), [layout]);
  const yards = layout.board.size;

  const pose = useRef<Pose>({ ...START });
  /** Where the pose is heading. */
  const goal = useRef<Pose>({ ...START });
  const rate = useRef(FOLLOW);
  /** The framing in use, which eases towards the exact fit. */
  const framing = useRef<{ target: Vector3; distance: number } | null>(null);
  // Reduced motion starts at the resting pose: no sweep, and no flash of it either.
  const intro = useRef(reducedMotion() ? INTRO_SECONDS : 0);
  const speed = useRef({ frames: -WARM_UP_FRAMES, since: 0 });

  useLayoutEffect(() => {
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    framing.current = null;
    invalidate();
  }, [camera, aspect, invalidate]);

  const motion = useSettings((s) => s.motion);
  useEffect(() => {
    void motion; // A changed setting can stop the sweep.
    if (reducedMotion()) {
      intro.current = INTRO_SECONDS;
      pose.current = { ...START };
      goal.current = { ...START };
      framing.current = null;
      invalidate();
    }
  }, [motion, invalidate]);

  useEffect(() => {
    const fingers = new Map<number, Finger>();
    let kind: DragKind | null = null;
    let start: Spot = { x: 0, z: 0 };
    let pressed: Finger = { x: 0, y: 0 };
    let last: Spot = start;
    let movedAt = 0;
    /** Turning speed in radians a second, smoothed over the last few movements. */
    let spin = 0;

    const direction = new Vector3();
    /** The spot on the board under a finger, from where the player sits. */
    const spotAt = ({ x, y }: Finger): Spot => {
      const box = canvas.getBoundingClientRect();
      direction.set(
        ((x - box.left) / box.width) * 2 - 1,
        1 - ((y - box.top) / box.height) * 2,
        0.5,
      );
      direction.unproject(camera).sub(camera.position);
      const reach = (TOP - camera.position.y) / direction.y;
      const worldX = camera.position.x + direction.x * reach;
      const worldZ = camera.position.z + direction.z * reach;
      const { turn } = pose.current;
      return {
        x: worldX * Math.cos(turn) - worldZ * Math.sin(turn),
        z: worldX * Math.sin(turn) + worldZ * Math.cos(turn),
      };
    };

    let returning: ReturnType<typeof setTimeout> | undefined;
    const returnSoon = () => {
      clearTimeout(returning);
      // Reduced motion: the board stays where the player left it, with no auto-return spin.
      if (reducedMotion()) return;
      returning = setTimeout(() => {
        goal.current.turn = homeTurn(goal.current.turn);
        goal.current.zoom = 1;
        rate.current = COAST;
        invalidate();
      }, RETURN_MS);
    };

    const zoomBy = (factor: number) => {
      goal.current.zoom = MathUtils.clamp(goal.current.zoom * factor, CLOSEST, 1);
      rate.current = FOLLOW / 2;
      invalidate();
    };

    const onDown = (event: PointerEvent) => {
      if (intro.current < INTRO_SECONDS || event.button !== 0) return;
      clearTimeout(returning);
      fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      kind = null;
      spin = 0;
      pressed = { x: event.clientX, y: event.clientY };
      // Catch a board that is still coasting.
      goal.current.turn = pose.current.turn;
      goal.current.polar = pose.current.polar;
    };

    const onMove = (event: PointerEvent) => {
      const before = fingers.get(event.pointerId);
      if (!before) return;
      const now = { x: event.clientX, y: event.clientY };
      fingers.set(event.pointerId, now);

      if (fingers.size === 2) {
        // Pinch to zoom, twist to turn.
        const other = [...fingers].find(([id]) => id !== event.pointerId)![1];
        const from = { x: before.x - other.x, y: before.y - other.y };
        const to = { x: now.x - other.x, y: now.y - other.y };
        zoomBy(Math.hypot(from.x, from.y) / Math.max(Math.hypot(to.x, to.y), 1));
        const twist = Math.atan2(to.y, to.x) - Math.atan2(from.y, from.x);
        goal.current.turn += Math.atan2(Math.sin(twist), Math.cos(twist));
        return;
      }
      if (fingers.size > 2) return;

      const spot = spotAt(now);
      if (kind === null) {
        if (Math.hypot(now.x - pressed.x, now.y - pressed.y) < DRAG_PIXELS) return;
        start = spotAt(pressed);
        kind = dragKind(start, spot);
        last = spot;
        movedAt = event.timeStamp;
        return;
      }
      rate.current = FOLLOW;
      if (kind === 'tilt') {
        const tip = ((now.y - before.y) / canvas.clientHeight) * 2.2;
        goal.current.polar = MathUtils.clamp(goal.current.polar - tip, MIN_POLAR, MAX_POLAR);
      } else {
        // Turning the board one way means moving round it the other way.
        const turn = -dragTurn(kind, last, spot, start);
        goal.current.turn += turn;
        const seconds = Math.max((event.timeStamp - movedAt) / 1000, 0.004);
        spin = MathUtils.lerp(spin, turn / seconds, 0.35);
      }
      last = spot;
      movedAt = event.timeStamp;
      invalidate();
    };

    const onUp = (event: PointerEvent) => {
      if (!fingers.delete(event.pointerId)) return;
      const [remaining] = fingers.values();
      if (remaining) {
        // One finger of two was lifted. Let the other start afresh.
        pressed = remaining;
        kind = null;
        return;
      }
      returnSoon();
      if (kind === 'grab' || kind === 'slide') {
        const held = event.timeStamp - movedAt > 70;
        // Reduced motion: no coast either; it settles where it was let go.
        const coast = held || reducedMotion() ? 0 : MathUtils.clamp(spin, -9, 9) / COAST;
        goal.current.turn = restingTurn(goal.current.turn + coast, yards);
        rate.current = COAST;
        invalidate();
      }
      kind = null;
    };

    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (intro.current < INTRO_SECONDS) return;
      const pixels = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 32 : 1;
      zoomBy(Math.exp(MathUtils.clamp(event.deltaY * pixels, -240, 240) * 0.0015));
      if (fingers.size === 0) returnSoon();
    };

    // Otherwise the browser would scroll or zoom the page instead.
    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      clearTimeout(returning);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('wheel', onWheel);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [camera, canvas, invalidate, yards]);

  const direction = useRef(new Vector3()).current;

  useFrame((_, frameDelta) => {
    const delta = Math.min(frameDelta, MAX_DELTA);
    const at = pose.current;
    let moving = false;

    if (intro.current < INTRO_SECONDS && reducedMotion()) {
      intro.current = INTRO_SECONDS;
      Object.assign(at, START);
      goal.current = { ...START };
    }
    if (intro.current < INTRO_SECONDS) {
      intro.current += delta;
      const t = easeInOut(Math.min(intro.current / INTRO_SECONDS, 1));
      for (const key of ['polar', 'turn', 'zoom'] as const) {
        at[key] = MathUtils.lerp(INTRO[key], START[key], t);
      }
      framing.current = null;
      moving = true;

      // Time the sweep, so a slow device gets lighter graphics before the first turn.
      const now = performance.now();
      const elapsed = now - speed.current.since;
      speed.current.frames++;
      if (speed.current.frames <= 0) speed.current.since = now;
      else if (elapsed >= TIMED_MS) {
        reportFps((speed.current.frames * 1000) / elapsed);
        speed.current = { frames: 0, since: now };
      }
    } else {
      const pace = timing().hop === 0 ? Infinity : rate.current;
      for (const key of ['polar', 'turn', 'zoom'] as const) {
        const next = MathUtils.damp(at[key], goal.current[key], pace, delta);
        const close = Math.abs(goal.current[key] - next) < 0.0004;
        at[key] = close ? goal.current[key] : next;
        moving ||= !close;
      }
    }

    direction.setFromSphericalCoords(1, at.polar, at.turn);
    const fit = fitView(direction, aspect, extent);
    if (framing.current && timing().hop > 0) {
      // The exact fit changes abruptly as each corner becomes the widest point, so ease into it.
      // Moving back is quicker than moving in, so no corner gets cut off on the way.
      const pace = fit.distance > framing.current.distance ? 40 : 12;
      const share = 1 - Math.exp(-pace * delta);
      framing.current.target.lerp(fit.target, share);
      framing.current.distance = MathUtils.lerp(framing.current.distance, fit.distance, share);
      const off =
        framing.current.target.distanceTo(fit.target) +
        Math.abs(framing.current.distance - fit.distance);
      if (off > 0.002) moving = true;
      else framing.current = fit;
    } else framing.current = fit;

    const { target, distance } = framing.current;
    camera.position.copy(direction).multiplyScalar(distance * at.zoom).add(target);
    camera.lookAt(target);
    if (moving) invalidate();
  });

  return null;
}
