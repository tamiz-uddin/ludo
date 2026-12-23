import { COLORS, SAFE_SQUARES } from '@ludo/engine';
import { memo, useLayoutEffect, useMemo, useRef } from 'react';
import { Color as ThreeColor, ExtrudeGeometry, Matrix4, Shape } from 'three';
import type { InstancedMesh } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RING, homeColumn, spot, yardCentre } from '../../lib/layout.ts';
import type { Point } from '../../lib/layout.ts';
import { PLAYER_STYLE } from '../../lib/players.ts';

/** Height of the surface that tokens stand on. */
export const TOP = 0.14;

const CREAM = '#f6ecd6';
const WOOD = '#5b3820';

const STARTS = new Map(COLORS.map((c) => [String(spot(c, 0, 0)), PLAYER_STYLE[c].hex]));
const STARS = [...SAFE_SQUARES].map((i) => RING[i]!).filter((p) => !STARTS.has(String(p)));

const TILES: { at: Point; color: string }[] = [
  ...RING.map((at) => ({ at, color: STARTS.get(String(at)) ?? CREAM })),
  ...COLORS.flatMap((c) => homeColumn(c).map((at) => ({ at, color: PLAYER_STYLE[c].hex }))),
];

function Tiles() {
  const mesh = useRef<InstancedMesh>(null);
  const geometry = useMemo(() => new RoundedBoxGeometry(0.94, TOP, 0.94, 2, 0.05), []);

  useLayoutEffect(() => {
    const matrix = new Matrix4();
    const tint = new ThreeColor();
    TILES.forEach(({ at, color }, i) => {
      mesh.current!.setMatrixAt(i, matrix.makeTranslation(at[0], TOP / 2, at[1]));
      mesh.current!.setColorAt(i, tint.set(color));
    });
    mesh.current!.instanceMatrix.needsUpdate = true;
    mesh.current!.instanceColor!.needsUpdate = true;
    mesh.current!.computeBoundingSphere();
  }, []);

  return (
    <instancedMesh ref={mesh} args={[geometry, undefined, TILES.length]} receiveShadow>
      <meshStandardMaterial roughness={0.55} />
    </instancedMesh>
  );
}

function starShape(): Shape {
  const shape = new Shape();
  for (let i = 0; i < 10; i++) {
    const radius = i % 2 === 0 ? 0.34 : 0.15;
    const angle = (i * Math.PI) / 5 + Math.PI / 2;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return shape;
}

function Stars() {
  const geometry = useMemo(
    () => new ExtrudeGeometry(starShape(), { depth: 0.02, bevelEnabled: false }),
    [],
  );
  return STARS.map(([x, z]) => (
    <mesh key={`${x},${z}`} geometry={geometry} position={[x, TOP, z]} rotation-x={-Math.PI / 2}>
      <meshStandardMaterial color="#8a7a5c" roughness={0.7} />
    </mesh>
  ));
}

function Yard({ color }: { color: (typeof COLORS)[number] }) {
  const { hex } = PLAYER_STYLE[color];
  const [x, z] = yardCentre(color);
  const outer = useMemo(() => new RoundedBoxGeometry(5.9, TOP, 5.9, 3, 0.07), []);
  const inner = useMemo(() => new RoundedBoxGeometry(4.6, 0.04, 4.6, 2, 0.02), []);
  return (
    <>
      <mesh geometry={outer} position={[x, TOP / 2, z]} receiveShadow>
        <meshStandardMaterial color={hex} roughness={0.5} />
      </mesh>
      <mesh geometry={inner} position={[x, TOP, z]} receiveShadow>
        <meshStandardMaterial color={CREAM} roughness={0.6} />
      </mesh>
      {[0, 1, 2, 3].map((token) => {
        const [sx, sz] = spot(color, token, -1);
        return (
          <mesh key={token} position={[sx, TOP + 0.022, sz]} rotation-x={-Math.PI / 2} receiveShadow>
            <circleGeometry args={[0.52, 40]} />
            <meshStandardMaterial color={hex} roughness={0.6} />
          </mesh>
        );
      })}
    </>
  );
}

function HomeTriangles() {
  const geometry = useMemo(() => {
    const shape = new Shape();
    shape.moveTo(-1.46, -1.38);
    shape.lineTo(-1.46, 1.38);
    shape.lineTo(-0.06, 0);
    shape.lineTo(-1.46, -1.38);
    return new ExtrudeGeometry(shape, { depth: TOP, bevelEnabled: false });
  }, []);
  return COLORS.map((color, i) => (
    <group key={color} rotation-y={(-i * Math.PI) / 2}>
      <mesh geometry={geometry} rotation-x={-Math.PI / 2} receiveShadow>
        <meshStandardMaterial color={PLAYER_STYLE[color].hex} roughness={0.5} />
      </mesh>
    </group>
  ));
}

export const Board = memo(function Board() {
  const base = useMemo(() => new RoundedBoxGeometry(16, 0.7, 16, 4, 0.25), []);
  return (
    <group>
      <mesh geometry={base} position-y={-0.33} castShadow receiveShadow>
        <meshStandardMaterial color={WOOD} roughness={0.65} />
      </mesh>
      <Tiles />
      <Stars />
      {COLORS.map((color) => (
        <Yard key={color} color={color} />
      ))}
      <HomeTriangles />
    </group>
  );
});
