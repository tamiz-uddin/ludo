import { useEffect, useLayoutEffect, useState } from 'react';

/** Whole seconds until a time on this device's clock, or null if there is none. */
export function useSecondsLeft(endsAt: number | null): number | null {
  const [now, setNow] = useState(() => Date.now());
  // Before the browser paints, or the last countdown's clock would flash up.
  useLayoutEffect(() => setNow(Date.now()), [endsAt]);
  useEffect(() => {
    if (endsAt === null) return;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [endsAt]);
  return endsAt === null ? null : Math.max(0, Math.ceil((endsAt - now) / 1000));
}
