/**
 * Runs in players' browsers. It keeps a copy of the app, so it opens quickly and games on one device
 * work without a connection. `serviceWorker.ts` puts these in front of it:
 *
 * BUILD: changes with every build.
 * FILES: the scripts and styles of that build.
 * MEDIA: every photo and sound.
 */
/* global BUILD, FILES, MEDIA */

const APP_CACHE = `app-${BUILD}`;
const MEDIA_CACHE = 'media';
const PAGES = ['/', '/credits'];
/** On a poor connection, open the saved page after this long. */
const PATIENCE_MS = 3000;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(APP_CACHE)
      .then((cache) =>
        cache.addAll([...PAGES.map((url) => new Request(url, { cache: 'reload' })), ...FILES]),
      ),
  );
  // A new version waits until every tab of the old one is closed, so no game loses its files.
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name !== APP_CACHE && name !== MEDIA_CACHE) await caches.delete(name);
      }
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
  return (await app.match(pathname, { ignoreVary: true })) ?? network;
}

async function appFile(request) {
  const app = await caches.open(APP_CACHE);
  const saved = await app.match(request, { ignoreVary: true });
  if (!saved) return fetch(request);
  // The bot's background script reads its settings from the end of its address, after a #. A saved
  // response brings its own address without them, and a copy of it takes the one asked for.
  return new Response(saved.body, saved);
}

/** Answer with the saved copy at once, and check for a newer one for next time. */
async function media(event) {
  const cache = await caches.open(MEDIA_CACHE);
  const { url } = event.request;
  const saved = await cache.match(url);
  const latest = fetch(event.request).then((response) => {
    if (response.status === 200) event.waitUntil(cache.put(url, response.clone()));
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
}

self.addEventListener('message', (event) => {
  if (event.data === 'save-media') event.waitUntil(saveMedia());
});
