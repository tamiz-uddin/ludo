import { memo, useEffect, useMemo } from 'react';
import { CanvasTexture, ExtrudeGeometry, Path, SRGBColorSpace, Shape, ShapeGeometry, Vector2 } from 'three';
import type { BufferGeometry } from 'three';
import type { BoardLayout, Point } from '../../lib/layout.ts';
import { selectLow, useSettings } from '../../lib/settings.ts';
import { selectLayout, useGame } from '../../lib/store.ts';
import { paintBoard, pictureOutline, pictureSize } from './boardPicture.ts';
import { tableShadow, wood } from './textures.ts';

/** Height of the surface that tokens stand on. */
export const TOP = 0.14;
/** Height of the frame's rim above that surface. */
const RIM = 0.2;
const FRAME_DEPTH = 0.75;
const BEVEL = 0.08;

/** Join the corners up, cutting each one off in a curve. */
function rounded<T extends Path>(path: T, corners: readonly Point[], radius: number): T {
  // Shapes are drawn facing up and then laid flat, so away from the player is up.
  const points = corners.map(([x, z]) => new Vector2(x, -z));
  const towards = (from: Vector2, to: Vector2) =>
    to.clone().sub(from).setLength(radius).add(from);
  const [first] = points;
  const start = towards(first!, points[1]!);
  path.moveTo(start.x, start.y);
  points.forEach((point, i) => {
    const next = points[(i + 1) % points.length]!;
    const after = points[(i + 2) % points.length]!;
    const before = towards(next, point);
    const past = towards(next, after);
    path.lineTo(before.x, before.y);
    path.quadraticCurveTo(next.x, next.y, past.x, past.y);
  });
  return path;
}

/** A band around the board between two margins, which are thinner on boards with less room. */
function band({ outline, trim }: BoardLayout, outer: number, inner: number, radius: number): Shape {
  const shape = rounded(new Shape(), outline(outer * trim), radius);
  const cut = Math.max(radius - (outer - inner), 0.02);
  shape.holes.push(rounded(new Path(), outline(inner * trim), cut));
  return shape;
}

function frameShape(layout: BoardLayout): BufferGeometry {
  return new ExtrudeGeometry(band(layout, 1.05, 0.42, 0.5), {
    depth: FRAME_DEPTH,
    bevelSize: BEVEL,
    bevelThickness: BEVEL,
    bevelSegments: 4,
    curveSegments: 10,
  }).rotateX(-Math.PI / 2);
}

function inlayShape(layout: BoardLayout): BufferGeometry {
  return new ShapeGeometry(band(layout, 0.79, 0.7, 0.34), 10).rotateX(-Math.PI / 2);
}

/** The printed area, cut to the board's outline. */
function printShape(layout: BoardLayout): BufferGeometry {
  const corners = pictureOutline(layout).map(([x, z]) => new Vector2(x, -z));
  const shape = new ShapeGeometry(new Shape(corners));
  const [width, height] = pictureSize(layout);
  const { position, uv } = shape.attributes;
  for (let i = 0; i < position!.count; i++) {
    uv!.setXY(i, position!.getX(i) / width + 0.5, position!.getY(i) / height + 0.5);
  }
  return shape.rotateX(-Math.PI / 2);
}

/** Sharp enough to zoom into, without filling a phone's memory. */
function pixelsAcross(low: boolean): number {
  if (low) return 1024;
  return window.matchMedia('(pointer: coarse)').matches ? 1536 : 2048;
}

/** The printed board in a walnut frame with a brass inlay. The print is one flat picture. */
export const Board = memo(function Board() {
  const low = useSettings(selectLow);
  const layout = useGame(selectLayout);
  const frame = useMemo(() => frameShape(layout), [layout]);
  const inlay = useMemo(() => inlayShape(layout), [layout]);
  const print = useMemo(() => printShape(layout), [layout]);
  const picture = useMemo(() => {
    const texture = new CanvasTexture(paintBoard(pixelsAcross(low), layout));
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = low ? 2 : 8;
    return texture;
  }, [low, layout]);

  useEffect(() => () => picture.dispose(), [picture]);
  useEffect(() => () => [frame, inlay, print].forEach((shape) => shape.dispose()), [frame, inlay, print]);

  const shadow = tableShadow(layout.board.size);

  return (
    <>
      <mesh position={[0.5, TOP - FRAME_DEPTH, -0.3]} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[shadow.width, shadow.width]} />
        <meshBasicMaterial map={shadow.texture} transparent depthWrite={false} />
      </mesh>
      <mesh geometry={frame} position-y={TOP + RIM - BEVEL - FRAME_DEPTH} castShadow receiveShadow>
        <meshStandardMaterial map={wood()} roughness={0.42} />
      </mesh>
      <mesh geometry={inlay} position-y={TOP + RIM + 0.004}>
        <meshStandardMaterial color="#e0b45f" roughness={0.28} metalness={low ? 0 : 0.85} />
      </mesh>
      <mesh geometry={print} position-y={TOP} receiveShadow>
        <meshLambertMaterial map={picture} />
      </mesh>
    </>
  );
});
