import type { Color } from '@ludo/engine';
import { useEffect, useMemo } from 'react';
import { CanvasTexture, ExtrudeGeometry, SRGBColorSpace, Shape } from 'three';
import { yardCentre } from '../../lib/layout.ts';
import { PLAYER_STYLE } from '../../lib/players.ts';
import { selectLow, useSettings } from '../../lib/settings.ts';
import { useGame } from '../../lib/store.ts';
import { TOP } from './Board.tsx';

/** Sizes are in board squares. */
const HEIGHT = 0.8;
/** From the middle of the yard to the middle of the plate, which sits over the photo's lower edge. */
const OFFSET = 2.42;
const NARROWEST = 2.7;
const WIDEST = 4.7;
/** Radius of the curve cut out of each corner. */
const NOTCH = 0.15;
const THICKNESS = 0.07;
const BEVEL = 0.035;
/** Width of the brass left showing around the dark face. */
const RIM = 0.05;

const TEXT = 0.44;
const GEM = 0.15;
const GAP = 0.16;
const PADDING = 0.32;
const PIXELS = 160;

interface Path {
  moveTo(x: number, y: number): unknown;
  lineTo(x: number, y: number): unknown;
  quadraticCurveTo(cx: number, cy: number, x: number, y: number): unknown;
}

/** A plaque centred on the origin, with its corners scooped out. */
function plaque<T extends Path>(path: T, width: number, height: number, notch: number): T {
  const [x, y] = [width / 2, height / 2];
  const pull = notch * 0.35;
  path.moveTo(-x + notch, -y);
  path.lineTo(x - notch, -y);
  path.quadraticCurveTo(x - notch + pull, -y + notch - pull, x, -y + notch);
  path.lineTo(x, y - notch);
  path.quadraticCurveTo(x - notch + pull, y - notch + pull, x - notch, y);
  path.lineTo(-x + notch, y);
  path.quadraticCurveTo(-x + notch - pull, y - notch + pull, -x, y - notch);
  path.lineTo(-x, -y + notch);
  path.quadraticCurveTo(-x + notch - pull, -y + notch - pull, -x + notch, -y);
  return path;
}

function shorten(ctx: CanvasRenderingContext2D, name: string, most: number): string {
  if (ctx.measureText(name).width <= most) return name;
  // Split by character, so that emoji and accents are not cut in half.
  const letters = [...new Intl.Segmenter().segment(name)].map((s) => s.segment);
  while (letters.length > 1 && ctx.measureText(`${letters.join('')}…`).width > most) letters.pop();
  return `${letters.join('').trimEnd()}…`;
}

function gold(ctx: CanvasRenderingContext2D, from: number, to: number): CanvasGradient {
  const gradient = ctx.createLinearGradient(0, from, 0, to);
  gradient.addColorStop(0, '#fff3cf');
  gradient.addColorStop(0.5, '#f0cb7c');
  gradient.addColorStop(1, '#c9963f');
  return gradient;
}

/** The dark enamel face: a jewel in the player's colour, then the name in gold. */
function paintFace(name: string, hex: string): { texture: CanvasTexture; width: number } {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const font = `700 ${TEXT * PIXELS}px Georgia, "Noto Serif", serif`;
  ctx.font = font;
  const extras = PADDING * 2 + GEM * 2 + GAP;
  const text = shorten(ctx, name, (WIDEST - extras) * PIXELS);
  const content = GEM * 2 + GAP + ctx.measureText(text).width / PIXELS;
  const width = Math.max(content + PADDING * 2, NARROWEST);

  canvas.width = Math.ceil(width * PIXELS);
  canvas.height = HEIGHT * PIXELS;
  ctx.scale(PIXELS, PIXELS);
  ctx.translate(width / 2, HEIGHT / 2);

  const face = (inset: number) => {
    ctx.beginPath();
    plaque(ctx, width - inset * 2, HEIGHT - inset * 2, NOTCH);
  };
  face(RIM);
  const enamel = ctx.createLinearGradient(0, -HEIGHT / 2, 0, HEIGHT / 2);
  enamel.addColorStop(0, '#2b3a36');
  enamel.addColorStop(0.45, '#131d1b');
  enamel.addColorStop(1, '#0a100f');
  ctx.fillStyle = enamel;
  ctx.fill();
  face(RIM + 0.055);
  ctx.strokeStyle = 'rgba(240, 203, 124, 0.55)';
  ctx.lineWidth = 0.014;
  ctx.stroke();

  const left = -content / 2;
  const jewel = ctx.createRadialGradient(left + GEM * 0.7, -GEM * 0.4, 0, left + GEM, 0, GEM);
  jewel.addColorStop(0, '#ffffff');
  jewel.addColorStop(0.35, hex);
  jewel.addColorStop(1, hex);
  ctx.beginPath();
  ctx.arc(left + GEM, 0, GEM - 0.02, 0, Math.PI * 2);
  ctx.fillStyle = jewel;
  ctx.fill();
  ctx.strokeStyle = gold(ctx, -GEM, GEM);
  ctx.lineWidth = 0.035;
  ctx.stroke();

  // Text is drawn in whole pixels, because browsers round tiny sizes.
  ctx.scale(1 / PIXELS, 1 / PIXELS);
  ctx.font = font;
  ctx.textBaseline = 'alphabetic';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
  ctx.shadowBlur = 5;
  ctx.shadowOffsetY = 3;
  ctx.fillStyle = gold(ctx, -TEXT * 0.4 * PIXELS, TEXT * 0.4 * PIXELS);
  ctx.fillText(text, (left + GEM * 2 + GAP) * PIXELS, TEXT * 0.34 * PIXELS);

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return { texture, width };
}

/** An engraved brass plate with the player's name, fixed to the lower edge of their photo. */
export function NamePlate({ color }: { color: Color }) {
  const low = useSettings(selectLow);
  const name = useGame((s) => s.names[color]);
  const { texture, width } = useMemo(
    () => paintFace(name, PLAYER_STYLE[color].hex),
    [name, color],
  );
  const plate = useMemo(
    () =>
      new ExtrudeGeometry(plaque(new Shape(), width - BEVEL * 2, HEIGHT - BEVEL * 2, NOTCH), {
        depth: THICKNESS,
        bevelSize: BEVEL,
        bevelThickness: BEVEL,
        bevelSegments: 3,
        curveSegments: 8,
      }).rotateX(-Math.PI / 2),
    [width],
  );
  useEffect(() => () => texture.dispose(), [texture]);
  useEffect(() => () => plate.dispose(), [plate]);

  const [x, z] = yardCentre(color);
  return (
    <group position={[x, TOP, z + OFFSET]}>
      <mesh geometry={plate} castShadow receiveShadow>
        <meshStandardMaterial color="#e0b45f" roughness={0.28} metalness={low ? 0 : 0.85} />
      </mesh>
      <mesh position-y={THICKNESS + BEVEL + 0.004} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[width, HEIGHT]} />
        <meshBasicMaterial map={texture} transparent depthWrite={false} />
      </mesh>
    </group>
  );
}
