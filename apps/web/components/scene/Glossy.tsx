import { selectLow, useSettings } from '../../lib/settings.ts';
import { finish } from './textures.ts';

/** Lacquer and brass for the pieces. Low graphics keeps the colours and drops the reflections. */
export function Glossy() {
  const low = useSettings(selectLow);
  if (low) return <meshStandardMaterial vertexColors roughness={0.35} />;
  return (
    <meshPhysicalMaterial
      vertexColors
      roughness={1}
      roughnessMap={finish()}
      metalness={1}
      metalnessMap={finish()}
      clearcoat={1}
      clearcoatRoughness={0.12}
    />
  );
}
