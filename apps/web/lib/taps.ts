import type { Placement, Point } from './layout.ts';

/** How far from a piece a tap still counts, in squares. Generous, for thumbs on small screens. */
export const DIE_REACH = 1.7;
const TOKEN_REACH = 1.1;

/** The movable token nearest to a tap, or null if none is close. */
export function tappedToken(
  [x, z]: Point,
  places: readonly Placement[],
  movable: ReadonlySet<number>,
): number | null {
  let nearest: number | null = null;
  let best = TOKEN_REACH;
  places.forEach((place, token) => {
    const distance = Math.hypot(place.x - x, place.z - z);
    if (!movable.has(token) || distance > best) return;
    nearest = token;
    best = distance;
  });
  return nearest;
}
