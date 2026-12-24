/** The name this device's player last typed, so they only type it once. */
const KEY = 'ludo.name';
const LONGEST = 16;

/** Empty if they have not chosen one. Call only in the browser. */
export function savedName(): string {
  try {
    return (localStorage.getItem(KEY) ?? '').trim().slice(0, LONGEST);
  } catch {
    return ''; // Storage can be blocked.
  }
}

/** Remember a name the player typed. Clearing the field forgets it. */
export function saveName(name: string) {
  try {
    if (name.trim()) localStorage.setItem(KEY, name.trim());
    else localStorage.removeItem(KEY);
  } catch {
    // It still applies until the page closes.
  }
}
