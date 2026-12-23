import { useThree } from '@react-three/fiber';
import { memo, useEffect, useMemo } from 'react';
import { CanvasTexture, SRGBColorSpace } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { selectLow, useSettings } from '../../lib/settings.ts';
import { PICTURE_SIZE, addPhotos, paintBoard } from './boardPicture.ts';

/** Height of the surface that tokens stand on. */
export const TOP = 0.14;
const THICKNESS = 0.45;

/** A card board with everything printed on it, so the whole top is one flat picture. */
export const Board = memo(function Board() {
  const low = useSettings(selectLow);
  const invalidate = useThree((s) => s.invalidate);
  const card = useMemo(() => new RoundedBoxGeometry(16, THICKNESS, 16, 3, 0.12), []);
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
      <mesh geometry={card} position-y={TOP - THICKNESS / 2 - 0.01}>
        <meshStandardMaterial color="#efe6d2" roughness={0.8} />
      </mesh>
      <mesh position-y={TOP} rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[PICTURE_SIZE, PICTURE_SIZE]} />
        <meshStandardMaterial map={picture} roughness={0.7} />
      </mesh>
    </>
  );
});
