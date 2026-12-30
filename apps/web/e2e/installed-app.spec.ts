import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { playToEnd } from './play.ts';

test.use({ contextOptions: { reducedMotion: 'reduce' } });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('ludo.settings', JSON.stringify({ sound: false, graphics: 'low' }));
  });
});

/** Open the menu and wait until the service worker has saved the app. */
async function visit(page: Page) {
  await page.goto('/');
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated');
}

test('a saved app plays against an expert bot without a connection', async ({ page, context }) => {
  await visit(page);
  await context.setOffline(true);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.text().includes('bot worker') && errors.push(m.text()));

  // Shorten the pauses before bot turns. The bot still gets its full thinking time.
  await page.addInitScript(() => {
    const original = window.setTimeout;
    window.setTimeout = ((run: () => void, ms = 0) =>
      original(run, ms < 2000 ? ms / 20 : ms)) as typeof window.setTimeout;
  });
  await page.goto('/?room=ABCDEF'); // Links with a code open the same app.
  await page.getByRole('button', { name: 'This device' }).click();
  await page.getByLabel('Yellow player').selectOption('expert');
  await page.getByRole('button', { name: 'Start game' }).click();
  await expect(page.locator('canvas')).toBeVisible();
  // To the end, because the bot only needs its background script once it has a choice of moves.
  await playToEnd(page);
  await expect(page.getByRole('heading', { name: / wins$/ })).toBeVisible();
  expect(errors).toEqual([]);
});

test('online play still goes to the server from a saved app', async ({ page }) => {
  await visit(page);
  await page.reload();
  await page.getByRole('button', { name: 'Online' }).click();
  await page.getByRole('button', { name: 'Create a room' }).click();
  await expect(page.getByRole('heading', { name: 'Ludo' })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Leave' })).toBeVisible();
});

test('files say how long they can be kept', async ({ request }) => {
  const cached = async (path: string) => (await request.get(path)).headers()['cache-control'];
  expect(await cached('/board/red.webp')).toContain('max-age=2592000');
  expect(await cached('/sounds/cry.mp3')).toContain('max-age=2592000');
  expect(await cached('/sw.js')).toBe('no-cache');

  const manifest = await (await request.get('/manifest.webmanifest')).json();
  for (const { src } of manifest.icons) expect((await request.get(src)).ok()).toBe(true);
});
