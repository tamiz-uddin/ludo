import { selectLow, useSettings } from '../../lib/settings.ts';

/** Lacquer for the pieces. Low graphics keeps the colours and drops the clear coat. */
export function Glossy() {
  const low = useSettings(selectLow);
  if (low) return <meshStandardMaterial vertexColors roughness={0.35} />;
  return (
    <meshPhysicalMaterial
      vertexColors
      roughness={0.32}
      clearcoat={1}
      clearcoatRoughness={0.12}
    />
  );
}
