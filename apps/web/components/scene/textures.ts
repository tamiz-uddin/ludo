import type { BoardSize } from '@ludo/engine';
import { CanvasTexture, DataTexture, RepeatWrapping, SRGBColorSpace } from 'three';

function painted(size: number, paint: (ctx: CanvasRenderingContext2D) => void): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  paint(canvas.getContext('2d')!);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

const cache = new Map<string, CanvasTexture>();

/** Paint a texture once and reuse it. */
function cached(key: string, make: () => CanvasTexture): CanvasTexture {
  let texture = cache.get(key);
  if (!texture) cache.set(key, (texture = make()));
  return texture;
}

/** Walnut, with long uneven grain. */
export const wood = () =>
  cached('wood', () => {
    const texture = painted(512, (ctx) => {
      ctx.fillStyle = '#6b4024';
      ctx.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 260; i++) {
        const y = Math.random() * 512;
        const bend = (Math.random() - 0.5) * 14;
        ctx.strokeStyle = Math.random() < 0.6 ? '#3a1f10' : '#94602f';
        ctx.globalAlpha = 0.05 + Math.random() * 0.16;
        ctx.lineWidth = 0.5 + Math.random() * 3;
        ctx.beginPath();
        ctx.moveTo(0, y);
        // Ends where it began, so the texture repeats without a seam.
        ctx.bezierCurveTo(170, y + bend, 340, y - bend, 512, y);
        ctx.stroke();
      }
    });
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.repeat.set(0.16, 0.16);
    texture.anisotropy = 4;
    return texture;
  });

/** The soft shadow the board casts on the table. */
export const tableShadow = (size: BoardSize) => ({
  /** How wide to lay it, in squares. */
  width: size === 4 ? 25.5 : 30,
  texture: cached(`shadow${size}`, () =>
    painted(256, (ctx) => {
      ctx.shadowColor = 'rgba(0, 0, 0, 0.75)';
      ctx.shadowBlur = 34;
      // Draw off the canvas, so only the blurred shadow lands on it.
      ctx.shadowOffsetX = 512;
      if (size === 4) {
        ctx.fillRect(40 - 512, 40, 176, 176);
        return;
      }
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const angle = ((i + 0.5) * Math.PI) / 3;
        ctx.lineTo(128 - 512 + Math.cos(angle) * 92, 128 + Math.sin(angle) * 92);
      }
      ctx.fill();
    }),
  ),
});

/** A bright ring with a glow in the player's colour, readable on any part of a photo. */
export const halo = (hex: string) =>
  cached(`halo${hex}`, () =>
    painted(192, (ctx) => {
      const glow = ctx.createRadialGradient(96, 96, 48, 96, 96, 96);
      glow.addColorStop(0, `${hex}00`);
      glow.addColorStop(0.35, hex);
      glow.addColorStop(0.55, `${hex}cc`);
      glow.addColorStop(1, `${hex}00`);
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, 192, 192);
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.75)';
      ctx.lineWidth = 15;
      ctx.beginPath();
      ctx.arc(96, 96, 62, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 8;
      ctx.stroke();
    }),
  );

/** A lit frame around the yard of whoever is playing, or a ring around a round photo. */
export const yardGlow = (round: boolean) =>
  cached(`yard${round}`, () =>
    painted(512, (ctx) => {
      ctx.strokeStyle = '#fff6da';
      ctx.shadowColor = '#ffe7a6';
      ctx.lineWidth = 7;
      for (const blur of [38, 16]) {
        ctx.shadowBlur = blur;
        if (!round) ctx.strokeRect(46, 46, 420, 420);
        else {
          ctx.lineWidth = 12;
          ctx.beginPath();
          ctx.arc(256, 256, 210, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    }),
  );

let finishes: DataTexture | undefined;

/** Lacquer on the left and brass on the right. Green holds roughness, and blue holds metalness. */
export function finish(): DataTexture {
  if (!finishes) {
    finishes = new DataTexture(new Uint8Array([0, 82, 0, 255, 0, 66, 217, 255]), 2, 1);
    finishes.needsUpdate = true;
  }
  return finishes;
}
