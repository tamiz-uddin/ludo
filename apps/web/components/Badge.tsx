import type { Color } from '@ludo/engine';
import type { ReactNode } from 'react';
import { PLAYER_STYLE } from '../lib/players.ts';

/** Drawn rather than typed, so every shape is centred and the same size. */
const SHAPES: Record<Color, ReactNode> = {
  red: <circle cx="12" cy="12" r="6" />,
  green: <path d="M12 5.5 18.5 17.5h-13z" />,
  yellow: <rect x="6.5" y="6.5" width="11" height="11" rx="1.5" />,
  blue: <path d="M12 4.5 19.5 12 12 19.5 4.5 12z" />,
  purple: <path d="M9.7 5.5h4.6v4.2h4.2v4.6h-4.2v4.2H9.7v-4.2H5.5V9.7h4.2z" />,
  pink: <path d="m12 4.5 1.9 5.2 5.5.2-4.3 3.5 1.5 5.3-4.6-3.1-4.6 3.1 1.5-5.3-4.3-3.5 5.5-.2z" />,
};

/** A colour and its shape, like a small lacquered tile. */
export function Badge({ color, className = 'size-8' }: { color: Color; className?: string }) {
  const { hex } = PLAYER_STYLE[color];
  return (
    <span
      aria-hidden
      className={`inline-grid shrink-0 place-items-center rounded-lg ${className}`}
      style={{
        background: `linear-gradient(160deg, color-mix(in srgb, ${hex} 78%, white), ${hex} 55%, color-mix(in srgb, ${hex} 72%, black))`,
        boxShadow: 'inset 0 1px 0 rgb(255 255 255 / 0.45), 0 2px 5px rgb(0 0 0 / 0.4)',
      }}
    >
      <svg viewBox="0 0 24 24" className="size-full fill-white">
        {SHAPES[color]}
      </svg>
    </span>
  );
}
