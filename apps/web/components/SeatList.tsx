import { COLORS } from '@ludo/engine';
import type { Color } from '@ludo/engine';
import { Fragment } from 'react';
import type { ReactNode } from 'react';
import { TEAMS } from '../lib/players.ts';

/** Every seat in a list, or in one list for each team. */
export function SeatList({
  teams,
  children,
}: {
  teams: boolean;
  /** Draws the list item for a seat. */
  children: (color: Color) => ReactNode;
}) {
  const list = (colors: readonly Color[], label?: string) => (
    <ul aria-label={label} className="space-y-2">
      {colors.map((color) => (
        <Fragment key={color}>{children(color)}</Fragment>
      ))}
    </ul>
  );
  if (!teams) return list(COLORS);
  return (
    <div className="space-y-4">
      {TEAMS.map((colors, i) => (
        <div key={i}>
          <p aria-hidden className="mb-1.5 text-sm font-semibold text-brass">
            Team {i + 1}
          </p>
          {list(colors, `Team ${i + 1}`)}
        </div>
      ))}
    </div>
  );
}
