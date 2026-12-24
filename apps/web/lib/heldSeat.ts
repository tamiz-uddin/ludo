/**
 * The secret for this browser's online seat, kept after its tab closes. Each tab also has its own copy
 * for a refresh, so one tab never takes the seat from another without asking.
 */
const KEY = 'ludo.seat';

export function heldSeat(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null; // Storage can be blocked. A refresh still works.
  }
}

export function holdSeat(token: string) {
  try {
    localStorage.setItem(KEY, token);
  } catch {
    // As above.
  }
}

/** Forget this seat, unless the browser has taken another one since. */
export function dropSeat(token: string | null) {
  try {
    if (token !== null && localStorage.getItem(KEY) === token) localStorage.removeItem(KEY);
  } catch {
    // As above.
  }
}
