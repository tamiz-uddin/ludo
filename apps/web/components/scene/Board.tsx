import { useThree } from '@react-three/fiber';
import { memo, useEffect, useMemo } from 'react';
import { CanvasTexture, ExtrudeGeometry, Path, SRGBColorSpace, Shape, ShapeGeometry } from 'three';
import type { BufferGeometry } from 'three';
import { selectLow, useSettings } from '../../lib/settings.ts';
import { PICTURE_SIZE, addPhotos, paintBoard } from './boardPicture.ts';
import { tableShadow, wood } from './textures.ts';

/** Height of the surface that tokens stand on. */
export const TOP = 0.14;
/** Height of the frame's rim above that surface. */
const RIM = 0.2;
const FRAME_DEPTH = 0.75;
const BEVEL = 0.08;

function roundedSquare<T extends Path>(path: T, half: number, radius: number): T {
  path.moveTo(-half + radius, -half);
  path.lineTo(half - radius, -half);
  path.quadraticCurveTo(half, -half, half, -half + radius);
  path.lineTo(half, half - radius);
  path.quadraticCurveTo(half, half, half - radius, half);
  path.lineTo(-half + radius, half);
  path.quadraticCurveTo(-half, half, -half, half - radius);
  path.lineTo(-half, -half + radius);
  path.quadraticCurveTo(-half, -half, -half + radius, -half);
  return path;
}

function hollowSquare(outer: number, inner: number, radius: number): Shape {
  const shape = roundedSquare(new Shape(), outer, radius);
  shape.holes.push(roundedSquare(new Path(), inner, Math.max(radius - (outer - inner), 0.02)));
  return shape;
}

function frameShape(): BufferGeometry {
  return new ExtrudeGeometry(hollowSquare(8.55, 7.92, 0.5), {
    depth: FRAME_DEPTH,
    bevelSize: BEVEL,
    bevelThickness: BEVEL,
    bevelSegments: 4,
    curveSegments: 10,
  }).rotateX(-Math.PI / 2);
}

function inlayShape(): BufferGeometry {
  return new ShapeGeometry(hollowSquare(8.29, 8.2, 0.34), 10).rotateX(-Math.PI / 2);
}

/** The printed board in a walnut frame with a brass inlay. The print is one flat picture. */
export const Board = memo(function Board() {
  const low = useSettings(selectLow);
  const invalidate = useThree((s) => s.invalidate);
  const frame = useMemo(frameShape, []);
  const inlay = useMemo(inlayShape, []);
  const picture = useMemo(() => {
    const texture = new CanvasTexture(paintBoard(low ? 1024 : 2048));
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = low ? 2 : 8;
    return texture;
  }, [low]);

  useEffect(() => {
    let current = true;
    void addPhotos(picture.image).then(() => {
      if (!current) return;
      picture.needsUpdate = true;
      invalidate();
    });
    return () => {
      current = false;
      picture.dispose();
    };
  }, [picture, invalidate]);

  return (
    <>
      <mesh position={[0.5, TOP - FRAME_DEPTH, -0.3]} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[25.5, 25.5]} />
        <meshBasicMaterial map={tableShadow()} transparent depthWrite={false} />
      </mesh>
      <mesh geometry={frame} position-y={TOP + RIM - BEVEL - FRAME_DEPTH} castShadow receiveShadow>
        <meshStandardMaterial map={wood()} roughness={0.42} />
      </mesh>
      <mesh geometry={inlay} position-y={TOP + RIM + 0.004}>
        <meshStandardMaterial color="#e0b45f" roughness={0.28} metalness={low ? 0 : 0.85} />
      </mesh>
      <mesh position-y={TOP} rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[PICTURE_SIZE, PICTURE_SIZE]} />
        <meshLambertMaterial map={picture} />
      </mesh>
    </>
  );
});
