import { COLORS, SAFE_SQUARES } from '@ludo/engine';
import { memo, useMemo } from 'react';
import { CircleGeometry, ExtrudeGeometry, Shape } from 'three';
import type { BufferGeometry } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RING, homeColumn, spot, yardCentre } from '../../lib/layout.ts';
import { PLAYER_STYLE } from '../../lib/players.ts';
import { joined, tinted } from './geometry.ts';

/** Height of the surface that tokens stand on. */
export const TOP = 0.14;

const CREAM = '#f6ecd6';
const WOOD = '#5b3820';
const STAR = '#8a7a5c';

function tiles(): BufferGeometry[] {
  const starts = new Map(COLORS.map((c) => [String(spot(c, 0, 0)), PLAYER_STYLE[c].hex]));
  const all = [
    ...RING.map((at) => ({ at, color: starts.get(String(at)) ?? CREAM })),
    ...COLORS.flatMap((c) => homeColumn(c).map((at) => ({ at, color: PLAYER_STYLE[c].hex }))),
  ];
  const tile = new RoundedBoxGeometry(0.94, TOP, 0.94, 1, 0.04);
  return all.map(({ at, color }) => tinted(tile, color).translate(at[0], TOP / 2, at[1]));
}

function stars(): BufferGeometry[] {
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
  const star = new ExtrudeGeometry(shape, { depth: 0.02, bevelEnabled: false });
  star.rotateX(-Math.PI / 2);
  const starts = new Set(COLORS.map((c) => String(spot(c, 0, 0))));
  return [...SAFE_SQUARES]
    .map((i) => RING[i]!)
    .filter((at) => !starts.has(String(at)))
    .map(([x, z]) => tinted(star, STAR).translate(x, TOP, z));
}

function yards(): BufferGeometry[] {
  const outer = new RoundedBoxGeometry(5.9, TOP, 5.9, 3, 0.07);
  const inner = new RoundedBoxGeometry(4.6, 0.04, 4.6, 1, 0.02);
  const disc = new CircleGeometry(0.52, 32).rotateX(-Math.PI / 2);
  return COLORS.flatMap((color) => {
    const { hex } = PLAYER_STYLE[color];
    const [x, z] = yardCentre(color);
    return [
      tinted(outer, hex).translate(x, TOP / 2, z),
      tinted(inner, CREAM).translate(x, TOP, z),
      ...[0, 1, 2, 3].map((token) => {
        const [sx, sz] = spot(color, token, -1);
        return tinted(disc, hex).translate(sx, TOP + 0.022, sz);
      }),
    ];
  });
}

function homeTriangles(): BufferGeometry[] {
  const shape = new Shape();
  shape.moveTo(-1.46, -1.38);
  shape.lineTo(-1.46, 1.38);
  shape.lineTo(-0.06, 0);
  shape.closePath();
  const triangle = new ExtrudeGeometry(shape, { depth: TOP, bevelEnabled: false });
  triangle.rotateX(-Math.PI / 2);
  return COLORS.map((color, i) =>
    tinted(triangle, PLAYER_STYLE[color].hex).rotateY((-i * Math.PI) / 2),
  );
}

/** The whole board as one shape, since no part of it ever moves. */
export const Board = memo(function Board() {
  const geometry = useMemo(() => {
    const base = new RoundedBoxGeometry(16, 0.7, 16, 4, 0.25);
    return joined([
      tinted(base, WOOD).translate(0, -0.33, 0),
      ...tiles(),
      ...stars(),
      ...yards(),
      ...homeTriangles(),
    ]);
  }, []);
  return (
    <mesh geometry={geometry} receiveShadow>
      <meshStandardMaterial vertexColors roughness={0.55} />
    </mesh>
  );
});
