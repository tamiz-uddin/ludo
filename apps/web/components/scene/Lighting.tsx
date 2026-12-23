import { useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import { PMREMGenerator } from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { selectLow, useSettings } from '../../lib/settings.ts';

/** A softly lit room for glossy surfaces to reflect. Made in code, so nothing is downloaded. */
function Reflections() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    const generator = new PMREMGenerator(gl);
    const room = new RoomEnvironment();
    const target = generator.fromScene(room, 0.04);
    scene.environment = target.texture;
    scene.environmentIntensity = 0.3;
    invalidate();
    return () => {
      scene.environment = null;
      target.dispose();
      room.dispose();
      generator.dispose();
    };
  }, [gl, scene, invalidate]);
  return null;
}

export function Lighting() {
  const low = useSettings(selectLow);
  const shadowSize = window.matchMedia('(pointer: coarse)').matches ? 1024 : 2048;
  return (
    <>
      {!low && <Reflections />}
      {/* The room gives off light too, so the sky is dimmer with it. Either way the photos keep their colours. */}
      <hemisphereLight args={['#fff6e4', '#6d7f74', low ? 1.55 : 0.3]} />
      <directionalLight
        position={[-7, 15, 6]}
        color="#fff3df"
        intensity={1.7}
        castShadow={!low}
        shadow-mapSize={[shadowSize, shadowSize]}
        shadow-camera-left={-12}
        shadow-camera-right={12}
        shadow-camera-top={12}
        shadow-camera-bottom={-12}
        shadow-normalBias={0.03}
        shadow-radius={3}
      />
    </>
  );
}
