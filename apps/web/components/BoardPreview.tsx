import type { BoardSize, Color } from '@ludo/engine';
import { useId } from 'react';
import { layoutFor } from '../lib/layout.ts';
import type { Point } from '../lib/layout.ts';
import { PLAYER_STYLE } from '../lib/players.ts';
import { TROPHY } from '../lib/trophy.ts';

const CREAM = '#fdf6e3';
const INK = '#1b1916';

const points = (corners: readonly Point[]) => corners.map((corner) => corner.join(',')).join(' ');

/** A flat drawing of the board, turned the way this player will see it. Taken yards light up. */
export function BoardPreview({
  size,
  near,
  taken,
  photos = {},
}: {
  size: BoardSize;
  near: Color;
  taken: readonly Color[];
  /** Pictures for the yards, as in the game. */
  photos?: Partial<Record<Color, string>>;
}) {
  const id = useId();
  const layout = layoutFor(near, size);
  const { colors, start } = layout.board;
  const edge = layout.outline(0.5);
  const reach = Math.max(...edge.flat().map(Math.abs)) + 0.3;
  const square = ([x, z]: Point, tilt: number, fill: string, key: string) => (
    <rect
      key={key}
      x={-0.5}
      y={-0.5}
      width={1}
      height={1}
      fill={fill}
      transform={`translate(${x} ${z}) rotate(${(tilt * 180) / Math.PI})`}
    />
  );
  return (
    <svg
      aria-hidden
      viewBox={`${-reach} ${-reach} ${reach * 2} ${reach * 2}`}
      className="size-full drop-shadow-[0_12px_18px_rgb(0_0_0/0.45)]"
    >
      <polygon points={points(edge)} fill="#6f4327" stroke="#8f5c38" strokeWidth="0.3" strokeLinejoin="round" />
      <polygon points={points(layout.outline(0))} fill={CREAM} />
      <g stroke={INK} strokeOpacity="0.35" strokeWidth="0.05">
        {layout.ring.map((at, i) => {
          const owner = colors.find((color) => start[color] === i);
          return square(at, layout.tilts[i]!, owner ? PLAYER_STYLE[owner].hex : CREAM, `ring ${i}`);
        })}
        {colors.map((color) =>
          layout
            .homeColumn(color)
            .map((at, i) => square(at, layout.tilt(color), PLAYER_STYLE[color].hex, `${color} ${i}`)),
        )}
      </g>
      {colors.map((color) => {
        const { hex } = PLAYER_STYLE[color];
        const [x, z] = layout.yardCentre(color);
        const isTaken = taken.includes(color);
        const photo = isTaken ? photos[color] : undefined;
        const half = layout.photo.size / 2;
        return (
          <g key={color} className="transition-opacity duration-500" opacity={isTaken ? 1 : 0.3}>
            <polygon points={points(layout.yardOutline(color))} fill={hex} />
            {<circle cx={x} cy={z} r={layout.photo.size / 2.6} fill={CREAM} />}
            {isTaken && !photo && <circle cx={x} cy={z} r={layout.photo.size / 5} fill={hex} />}
            {photo && (
              <>
                <clipPath id={`${id}${color}`}>
                  <rect x={x - half} y={z - half} width={half * 2} height={half * 2} rx={layout.photo.round ? half : 0.5} />
                </clipPath>
                <rect
                  x={x - half - 0.12}
                  y={z - half - 0.12}
                  width={half * 2 + 0.24}
                  height={half * 2 + 0.24}
                  rx={layout.photo.round ? half + 0.12 : 0.6}
                  fill={CREAM}
                />
                <image
                  key={photo}
                  href={photo}
                  x={x - half}
                  y={z - half}
                  width={half * 2}
                  height={half * 2}
                  preserveAspectRatio="xMidYMid slice"
                  clipPath={`url(#${id}${color})`}
                  className="animate-fade"
                  onError={(event) => (event.currentTarget.style.display = 'none')}
                />
              </>
            )}
          </g>
        );
      })}
      <circle r={layout.homeDepth * 0.92} fill="#7a1230" stroke={CREAM} strokeWidth="0.15" />
      <g
        transform={`scale(${(layout.homeDepth * 1.15) / 48}) translate(-24 -24)`}
        fill="#f0cb7c"
      >
        <path d={TROPHY.handles} fill="none" stroke="#f0cb7c" strokeWidth="3" strokeLinecap="round" />
        <path d={TROPHY.cup} />
      </g>
    </svg>
  );
}
