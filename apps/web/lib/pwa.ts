import { create } from 'zustand';

/** What Chrome and Edge send when the app can be installed. It is not in TypeScript's own list. */
interface InstallPrompt extends Event {
  prompt(): Promise<unknown>;
}

/** The browser's offer to install the app, until it is used. */
export const useInstall = create<{ offer: InstallPrompt | null }>(() => ({ offer: null }));

// It can arrive before the menu is ready, so listen from the start.
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    useInstall.setState({ offer: event as InstallPrompt });
  });
  window.addEventListener('appinstalled', () => useInstall.setState({ offer: null }));
}

export async function install() {
  const { offer } = useInstall.getState();
  // Each offer works once.
  useInstall.setState({ offer: null });
  await offer?.prompt();
}

/** Whether the app was opened from the home screen, not in a browser tab. */
export function isInstalled(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as { standalone?: boolean }).standalone === true
  );
}

/** Safari on an iPhone or iPad has no offer to show, only a step in its own menu. */
export function installsFromShareMenu(): boolean {
  const { userAgent, maxTouchPoints } = navigator;
  const apple = /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
  return apple && !isInstalled();
}

function savesData(): boolean {
  return (navigator as { connection?: { saveData?: boolean } }).connection?.saveData === true;
}

/** Keep a copy of the app, so it opens quickly and works offline. Needs HTTPS or localhost. */
async function keepOffline() {
  if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
  try {
    await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' });
    if (!isInstalled() || savesData()) return;
    const { active } = await navigator.serviceWorker.ready;
    active?.postMessage('save-media');
  } catch {
    // The game works without it.
  }
}

/** Run once the page has loaded and has nothing better to do. Returns a function that cancels. */
function whenIdle(run: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Leave the opening animations alone.
  const soon = () => (timer = setTimeout(run, 1200));
  if (document.readyState === 'complete') soon();
  else window.addEventListener('load', soon, { once: true });
  return () => {
    window.removeEventListener('load', soon);
    clearTimeout(timer);
  };
}

/** While the player is on the menu, fetch what the game needs next. */
export function getReady(loadBoard: () => Promise<unknown>): () => void {
  return whenIdle(() => {
    // The board first. Saving the app afterwards then finds most of it already downloaded.
    const board = savesData() ? Promise.resolve() : loadBoard();
    void board.catch(() => {}).then(keepOffline);
  });
}
