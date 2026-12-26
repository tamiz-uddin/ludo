/**
 * Runs in players' browsers. It keeps a copy of the app, so it opens quickly and games on one device
 * work without a connection. `serviceWorker.ts` puts these in front of it:
 *
 * BUILD: changes with every build.
 * FILES: the scripts and styles of that build.
 * MEDIA: every photo and sound.
 */
/* global BUILD, FILES, MEDIA */

/** Bump when this file's behaviour changes, so old caches are left behind on activate. */
const VERSION = 2;
const APP_CACHE = `app-${BUILD}-v${VERSION}`;
const MEDIA_CACHE = 'media';
/** Photos and sounds kept at most. The oldest go first; the current set fits well inside this. */
const MEDIA_MAX = 120;
const PAGES = ['/', '/credits'];
/** On a poor connection, open the saved page after this long. */
const PATIENCE_MS = 3000;

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(APP_CACHE);
      const wanted = [...PAGES.map((url) => new Request(url, { cache: 'reload' })), ...FILES];
      // One missing file must not fail the whole install: keep what arrived, log the rest.
      const results = await Promise.allSettled(wanted.map((request) => cache.add(request)));
      results.forEach((result, i) => {
        if (result.status === 'rejected') {
          console.warn('Could not save for offline use:', String(wanted[i].url ?? wanted[i]), result.reason);
        }
      });
    })(),
  );
  // A new version waits until the player accepts it (SKIP_WAITING) or every tab of the old one
  // is closed, so no game loses its files mid-move.
});

async function trimMedia(cache) {
  const keys = await cache.keys();
  for (const key of keys.slice(0, Math.max(0, keys.length - MEDIA_MAX))) {
    await cache.delete(key);
  }
}

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name !== APP_CACHE && name !== MEDIA_CACHE) await caches.delete(name);
      }
      await trimMedia(await caches.open(MEDIA_CACHE));
      // Lets the browser ask for the page while this worker is still starting.
      await self.registration.navigationPreload?.enable();
      await self.clients.claim();
    })(),
  );
});

async function page(event) {
  const network = (async () => (await event.preloadResponse) ?? fetch(event.request))();
  const patience = new Promise((resolve) => setTimeout(resolve, PATIENCE_MS));
  try {
    const response = await Promise.race([network, patience]);
    // A proxy answers with an error like 502 while the app is down.
    if (response && response.status < 500) return response;
  } catch {
    // No connection.
  }
  const { pathname } = new URL(event.request.url);
  const app = await caches.open(APP_CACHE);
  // An unknown route offline still opens the app shell, which can show the menu.
  const saved =
    (await app.match(pathname, { ignoreVary: true })) ??
    (await app.match('/', { ignoreVary: true }));
  if (saved) return saved;
  try {
    return await network;
  } catch {
    return new Response('You are offline, and this page has not been saved yet.', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
}

async function appFile(request) {
  const app = await caches.open(APP_CACHE);
  const saved = await app.match(request, { ignoreVary: true });
  if (!saved) return fetch(request);
  // The bot's background script reads its settings from the end of its address, after a #. A saved
  // response brings its own address without them, and a copy of it takes the one asked for.
  return new Response(saved.body, saved);
}

const savesData = () => self.navigator?.connection?.saveData === true;

/** Answer with the saved copy at once, and check for a newer one for next time. */
async function media(event) {
  const cache = await caches.open(MEDIA_CACHE);
  const { url } = event.request;
  const saved = await cache.match(url);
  // On a data-saver connection, a saved copy is good enough: skip the revalidation fetch.
  if (saved && savesData()) return saved;
  const latest = fetch(event.request).then(async (response) => {
    if (response.status === 200) {
      await cache.put(url, response.clone());
      await trimMedia(cache);
    }
    return response;
  });
  if (!saved) return latest;
  event.waitUntil(latest.catch(() => {}));
  return saved;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const { origin, pathname } = new URL(request.url);
  if (request.method !== 'GET' || origin !== self.location.origin) return;
  if (request.mode === 'navigate') event.respondWith(page(event));
  else if (pathname.startsWith('/_next/static/')) event.respondWith(appFile(request));
  else if (/^\/(board|sounds)\//.test(pathname)) event.respondWith(media(event));
});

/** Save every photo and sound. The page asks for this once the app is installed. */
async function saveMedia() {
  const cache = await caches.open(MEDIA_CACHE);
  for (const url of MEDIA) {
    // One at a time, to leave the connection free for the game.
    if (!(await cache.match(url))) await cache.add(url).catch(() => {});
  }
  await trimMedia(cache);
}

self.addEventListener('message', (event) => {
  if (event.data === 'save-media') event.waitUntil(saveMedia());
  // The player accepted the update the page offered them.
  if (event.data === 'SKIP_WAITING' || event.data?.type === 'SKIP_WAITING') {
    event.waitUntil(self.skipWaiting());
  }
});
