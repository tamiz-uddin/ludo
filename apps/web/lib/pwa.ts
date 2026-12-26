import { create } from 'zustand';

/** What Chrome and Edge send when the app can be installed. It is not in TypeScript's own list. */
interface InstallPrompt extends Event {
  prompt(): Promise<unknown>;
  userChoice?: Promise<{ outcome: 'accepted' | 'dismissed' }>;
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
  if (!offer) return;
  try {
    // Each offer works once, but only clear it once the player has answered: clearing it
    // first would hide the button while the prompt is still up, and lose it on a rejection.
    await offer.prompt();
    await offer.userChoice?.catch(() => undefined);
    if (useInstall.getState().offer === offer) useInstall.setState({ offer: null });
  } catch {
    // The prompt could not be shown. Keep the offer so the button can try again.
  }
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

// --- Updates ---------------------------------------------------------------------------------

/** A newer service worker is waiting to take over. The player chooses when, via `applyUpdate`. */
export const useUpdate = create<{ available: boolean }>(() => ({ available: false }));

let registration: ServiceWorkerRegistration | null = null;
let waitingWorker: ServiceWorker | null = null;
let reloading = false;
const updateListeners = new Set<() => void>();

function setWaiting(worker: ServiceWorker | null) {
  waitingWorker = worker;
  const available = worker !== null;
  if (useUpdate.getState().available === available) return;
  useUpdate.setState({ available });
  for (const listener of updateListeners) listener();
}

export const updateAvailable = (): boolean => useUpdate.getState().available;

/** Called when an update becomes available (and when it stops being). Returns an unsubscribe. */
export function subscribeUpdate(listener: () => void): () => void {
  updateListeners.add(listener);
  return () => updateListeners.delete(listener);
}

/** Let the waiting version take over, then reload onto it. No-op if there is none. */
export function applyUpdate(): void {
  const worker = waitingWorker ?? registration?.waiting ?? null;
  if (!worker || !('serviceWorker' in navigator)) return;
  if (!reloading) {
    reloading = true;
    navigator.serviceWorker.addEventListener(
      'controllerchange',
      () => window.location.reload(),
      { once: true },
    );
    // If the new worker never takes over, do not leave the button dead forever.
    setTimeout(() => {
      reloading = false;
    }, 10_000);
  }
  worker.postMessage({ type: 'SKIP_WAITING' });
}

const UPDATE_EVERY_MS = 60 * 60_000;
let watchingForUpdates = false;

/** Notice a waiting update, and look for one hourly and whenever the tab comes back. */
function watchForUpdates(reg: ServiceWorkerRegistration) {
  registration = reg;
  const checkWaiting = () => {
    // A waiting worker with no controller is the first install, not an update.
    if (reg.waiting && navigator.serviceWorker.controller) setWaiting(reg.waiting);
  };
  checkWaiting();
  reg.addEventListener('updatefound', () => {
    const installing = reg.installing;
    installing?.addEventListener('statechange', () => {
      if (installing.state === 'installed') checkWaiting();
    });
  });
  if (watchingForUpdates) return;
  watchingForUpdates = true;
  const look = () => void registration?.update().catch(() => {});
  setInterval(look, UPDATE_EVERY_MS);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) look();
  });
}

/** Keep a copy of the app, so it opens quickly and works offline. Needs HTTPS or localhost. */
async function keepOffline() {
  if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' });
    watchForUpdates(reg);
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
